export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD = 64 * 1024;
const MAX_REQUEST_BYTES = MAX_IMAGE_BYTES + MAX_MULTIPART_OVERHEAD;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
};

class UploadError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function hasAscii(bytes, offset, value) {
  if (bytes.length < offset + value.length) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (bytes[offset + index] !== value.charCodeAt(index)) return false;
  }
  return true;
}

export function detectImageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    hasAscii(bytes, 1, "PNG\r\n\x1a\n")
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  if (bytes.length >= 12 && hasAscii(bytes, 0, "RIFF") && hasAscii(bytes, 8, "WEBP")) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  if (bytes.length >= 6 && (hasAscii(bytes, 0, "GIF87a") || hasAscii(bytes, 0, "GIF89a"))) {
    return { mimeType: "image/gif", extension: "gif" };
  }

  return null;
}

async function readBoundedBody(request) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    throw new UploadError(413, "Request body is too large.");
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    total += value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel();
      throw new UploadError(413, "Request body is too large.");
    }

    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function validateFormFile(request) {
  let body;
  try {
    body = await readBoundedBody(request);
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError(400, "Unable to read the upload request.");
  }

  let form;
  try {
    form = await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body,
    }).formData();
  } catch {
    throw new UploadError(400, "Expected a multipart form with one file field.");
  }

  const files = form.getAll("file");
  if (files.length !== 1 || typeof File === "undefined" || !(files[0] instanceof File)) {
    throw new UploadError(400, "Provide exactly one image file.");
  }

  const file = files[0];
  if (file.size === 0) throw new UploadError(400, "Image file is empty.");
  if (file.size > MAX_IMAGE_BYTES) {
    throw new UploadError(413, "Image must be 5 MB or smaller.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected) {
    throw new UploadError(415, "File signature is not a supported image.");
  }
  if (file.type !== detected.mimeType) {
    throw new UploadError(415, "Image MIME type does not match its file signature.");
  }

  return { bytes, ...detected };
}

export async function handleUploadRequest(
  request,
  {
    supabaseUrl,
    anonKey,
    fetchImpl = fetch,
    uuid = () => crypto.randomUUID(),
  },
) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }
  if (!supabaseUrl || !anonKey) {
    return jsonResponse(500, { error: "Upload service is not configured." });
  }

  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
    return jsonResponse(401, { error: "Authentication is required." });
  }

  let userResponse;
  try {
    userResponse = await fetchImpl(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
  } catch {
    return jsonResponse(502, { error: "Unable to verify the user session." });
  }

  if (!userResponse.ok) {
    const status = userResponse.status >= 500 ? 502 : 401;
    return jsonResponse(status, { error: "The user session is invalid or expired." });
  }

  let user;
  try {
    user = await userResponse.json();
  } catch {
    return jsonResponse(502, { error: "Unable to verify the user session." });
  }
  if (typeof user?.id !== "string" || user.id.length === 0) {
    return jsonResponse(401, { error: "Authentication is required." });
  }

  let image;
  try {
    image = await validateFormFile(request);
  } catch (error) {
    if (error instanceof UploadError) {
      return jsonResponse(error.status, { error: error.message });
    }
    return jsonResponse(400, { error: "Unable to validate the image." });
  }

  const path = `menu/${uuid()}.${image.extension}`;
  let storageResponse;
  try {
    storageResponse = await fetchImpl(
      `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/menu-images/${path}`,
      {
        method: "POST",
        headers: {
          apikey: anonKey,
          Authorization: authorization,
          "Content-Type": image.mimeType,
          "x-upsert": "false",
        },
        body: image.bytes,
      },
    );
  } catch {
    return jsonResponse(502, { error: "Image storage is unavailable." });
  }

  if (!storageResponse.ok) {
    if ([400, 401, 403].includes(storageResponse.status)) {
      return jsonResponse(403, { error: "Storage policies denied this image upload." });
    }
    return jsonResponse(502, { error: "Image storage rejected the upload." });
  }

  return jsonResponse(201, { path });
}
