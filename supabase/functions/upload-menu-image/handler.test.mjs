import assert from "node:assert/strict";
import test from "node:test";
import {
  detectImageType,
  handleUploadRequest,
  MAX_IMAGE_BYTES,
} from "./handler.mjs";

const SUPABASE_URL = "https://example.supabase.co";
const ANON_KEY = "test-publishable-key";
const USER_TOKEN = "test-user-jwt";
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const fixtures = [
  {
    mimeType: "image/jpeg",
    extension: "jpg",
    bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  },
  {
    mimeType: "image/png",
    extension: "png",
    bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    mimeType: "image/webp",
    extension: "webp",
    bytes: Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50,
    ]),
  },
  {
    mimeType: "image/gif",
    extension: "gif",
    bytes: new TextEncoder().encode("GIF89a"),
  },
];

function imageRequest({
  bytes = fixtures[0].bytes,
  fileType = "image/jpeg",
  token = USER_TOKEN,
  fileName = "client-controlled-name.jpg",
} = {}) {
  const form = new FormData();
  form.append("file", new File([bytes], fileName, { type: fileType }));
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return new Request("https://function.example/upload-menu-image", {
    method: "POST",
    headers,
    body: form,
  });
}

function successfulFetch(calls = []) {
  return async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_ID });
    }
    return Response.json({ Key: "menu/test.jpg" }, { status: 200 });
  };
}

for (const fixture of fixtures) {
  test(`detects ${fixture.mimeType} by its signature`, () => {
    assert.deepEqual(detectImageType(fixture.bytes), {
      mimeType: fixture.mimeType,
      extension: fixture.extension,
    });
  });
}

test("rejects file contents without a supported signature", async () => {
  const response = await handleUploadRequest(
    imageRequest({ bytes: new TextEncoder().encode("not an image") }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: successfulFetch(),
    },
  );
  assert.equal(response.status, 415);
});

test("rejects a MIME type that does not match the detected signature", async () => {
  const response = await handleUploadRequest(
    imageRequest({ fileType: "image/png" }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: successfulFetch(),
    },
  );
  assert.equal(response.status, 415);
});

test("rejects an empty file", async () => {
  const response = await handleUploadRequest(
    imageRequest({ bytes: new Uint8Array() }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: successfulFetch(),
    },
  );
  assert.equal(response.status, 400);
});

test("rejects files larger than 5 MB", async () => {
  const bytes = new Uint8Array(MAX_IMAGE_BYTES + 1);
  bytes.set(fixtures[0].bytes);
  const response = await handleUploadRequest(
    imageRequest({ bytes }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: successfulFetch(),
    },
  );
  assert.equal(response.status, 413);
});

test("accepts a file exactly at the 5 MB limit", async () => {
  const bytes = new Uint8Array(MAX_IMAGE_BYTES);
  bytes.set(fixtures[0].bytes);
  const response = await handleUploadRequest(
    imageRequest({ bytes }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: successfulFetch(),
    },
  );
  assert.equal(response.status, 201);
});

test("rejects unauthenticated requests before contacting Supabase", async () => {
  let fetchCount = 0;
  const response = await handleUploadRequest(
    imageRequest({ token: null }),
    {
      supabaseUrl: SUPABASE_URL,
      anonKey: ANON_KEY,
      fetchImpl: async () => {
        fetchCount += 1;
        return Response.json({});
      },
    },
  );
  assert.equal(response.status, 401);
  assert.equal(fetchCount, 0);
});

test("uses the user's JWT for upload and lets Storage RLS deny non-admins", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/auth/v1/user")) {
      return Response.json({ id: USER_ID });
    }
    return Response.json(
      { message: "new row violates row-level security policy" },
      { status: 403 },
    );
  };

  const response = await handleUploadRequest(imageRequest(), {
    supabaseUrl: SUPABASE_URL,
    anonKey: ANON_KEY,
    uuid: () => UUID,
    fetchImpl,
  });

  assert.equal(response.status, 403);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.headers.Authorization, `Bearer ${USER_TOKEN}`);
  assert.equal(calls[1].options.headers.apikey, ANON_KEY);
  assert.equal(
    calls[1].url,
    `${SUPABASE_URL}/storage/v1/object/menu-images/menu/${UUID}.jpg`,
  );
  assert.equal(calls[1].options.headers["x-upsert"], "false");
});

test("uploads valid files under a generated menu path", async () => {
  const calls = [];
  const response = await handleUploadRequest(imageRequest(), {
    supabaseUrl: SUPABASE_URL,
    anonKey: ANON_KEY,
    uuid: () => UUID,
    fetchImpl: successfulFetch(calls),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { path: `menu/${UUID}.jpg` });
  assert.equal(calls[1].options.headers["Content-Type"], "image/jpeg");
  assert.deepEqual(
    new Uint8Array(calls[1].options.body),
    fixtures[0].bytes,
  );
});
