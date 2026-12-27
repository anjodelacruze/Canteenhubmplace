// Run with Node against a non-production project after applying the migration.
// Provide short-lived user tokens through the environment; never commit them.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
const anonKey = process.env.SUPABASE_ANON_KEY;
const tokens = {
  admin: process.env.SUPABASE_ADMIN_ACCESS_TOKEN,
  manager: process.env.SUPABASE_MANAGER_ACCESS_TOKEN,
  cashier: process.env.SUPABASE_CASHIER_ACCESS_TOKEN,
  customer: process.env.SUPABASE_CUSTOMER_ACCESS_TOKEN,
};

if (!supabaseUrl || !anonKey || Object.values(tokens).some((token) => !token)) {
  throw new Error(
    "Set SUPABASE_URL, SUPABASE_ANON_KEY, and access-token environment " +
      "variables for admin, manager, cashier, and customer test accounts.",
  );
}

const bucket = "menu-images";
const prefix = `menu/rls-test-${randomUUID()}`;
const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const createdPaths = new Set();
const api = `${supabaseUrl}/storage/v1`;

function headers(token, extra = {}) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${token ?? anonKey}`,
    ...extra,
  };
}

async function upload(
  token,
  path,
  body = imageBytes,
  contentType = "image/jpeg",
  upsert = false,
) {
  return fetch(`${api}/object/${bucket}/${path}`, {
    method: "POST",
    headers: headers(token, {
      "Content-Type": contentType,
      "x-upsert": String(upsert),
    }),
    body,
  });
}

async function remove(token, paths) {
  return fetch(`${api}/object/${bucket}`, {
    method: "DELETE",
    headers: headers(token, { "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: paths }),
  });
}

async function uploadViaFunction(token) {
  const form = new FormData();
  form.append(
    "file",
    new File([imageBytes], "image.jpg", { type: "image/jpeg" }),
  );
  return fetch(`${supabaseUrl}/functions/v1/upload-menu-image`, {
    method: "POST",
    headers: headers(token),
    body: form,
  });
}

async function expectDenied(response, description) {
  assert.equal(response.ok, false, `${description} unexpectedly succeeded`);
}

async function expectAllowed(response, description) {
  assert.equal(response.ok, true, `${description} failed with HTTP ${response.status}`);
}

async function expectObjectMissing(path, description) {
  const response = await fetch(
    `${api}/object/public/${bucket}/${path}`,
    { headers: { apikey: anonKey } },
  );
  assert.equal(response.ok, false, `${description} unexpectedly created an object`);
}

async function expectObjectBytes(path, expectedBytes, description) {
  const response = await fetch(
    `${api}/object/public/${bucket}/${path}`,
    { headers: { apikey: anonKey } },
  );
  await expectAllowed(response, description);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expectedBytes, description);
}

async function expectAuthenticatedUser(role, token) {
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: headers(token),
  });
  await expectAllowed(response, `${role} test account authentication`);
  const user = await response.json();
  assert.match(
    user.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
}

for (const [role, token] of Object.entries(tokens)) {
  await expectAuthenticatedUser(role, token);
}

const adminToken = tokens.admin;
const seedPath = `${prefix}-seed.jpg`;
const adminContents = Buffer.from("admin overwrite");
createdPaths.add(seedPath);

try {
  await expectAllowed(
    await upload(adminToken, seedPath),
    "admin upload",
  );

  const functionUpload = await uploadViaFunction(adminToken);
  await expectAllowed(functionUpload, "admin Edge Function upload");
  const functionResult = await functionUpload.json();
  if (typeof functionResult.path === "string") {
    createdPaths.add(functionResult.path);
  }
  assert.match(functionResult.path, /^menu\/[0-9a-f-]+\.jpg$/i);

  const publicRead = await fetch(
    `${api}/object/public/${bucket}/${seedPath}`,
    { headers: { apikey: anonKey } },
  );
  await expectAllowed(publicRead, "anonymous public image read");

  await expectAllowed(
    await upload(adminToken, seedPath, adminContents, "image/jpeg", true),
    "admin overwrite",
  );

  const adminDeletePath = `${prefix}-admin-delete.jpg`;
  createdPaths.add(adminDeletePath);
  await expectAllowed(
    await upload(adminToken, adminDeletePath),
    "admin delete fixture upload",
  );

  for (const [role, token] of Object.entries(tokens)) {
    if (role === "admin") continue;

    const functionAttempt = await uploadViaFunction(token);
    if (functionAttempt.ok) {
      const result = await functionAttempt.json();
      if (typeof result.path === "string") createdPaths.add(result.path);
    }
    await expectDenied(functionAttempt, `${role} Edge Function upload`);

    const newPath = `${prefix}-${role}.jpg`;
    createdPaths.add(newPath);
    await upload(token, newPath);
    await expectObjectMissing(newPath, `${role} upload`);
    await upload(token, seedPath, Buffer.from("overwrite"), "image/jpeg", true);
    await expectObjectBytes(seedPath, adminContents, `${role} overwrite`);
    await remove(token, [seedPath]);
    await expectObjectBytes(seedPath, adminContents, `${role} delete`);
  }

  await expectAllowed(
    await remove(adminToken, [adminDeletePath]),
    "admin delete",
  );
  createdPaths.delete(adminDeletePath);

  const anonymousPath = `${prefix}-anonymous.jpg`;
  createdPaths.add(anonymousPath);
  const anonymousFunctionAttempt = await uploadViaFunction(null);
  if (anonymousFunctionAttempt.ok) {
    const result = await anonymousFunctionAttempt.json();
    if (typeof result.path === "string") createdPaths.add(result.path);
  }
  await expectDenied(anonymousFunctionAttempt, "anonymous Edge Function upload");
  await upload(null, anonymousPath);
  await expectObjectMissing(anonymousPath, "anonymous upload");
  await upload(null, seedPath, Buffer.from("overwrite"), "image/jpeg", true);
  await expectObjectBytes(seedPath, adminContents, "anonymous overwrite");
  await remove(null, [seedPath]);
  await expectObjectBytes(seedPath, adminContents, "anonymous delete");

  await expectDenied(
    await upload(adminToken, `outside/${prefix}.jpg`),
    "admin upload outside menu/",
  );
  await expectDenied(
    await upload(adminToken, `${prefix}-empty.jpg`, Buffer.alloc(0)),
    "empty image upload",
  );
  await expectDenied(
    await upload(adminToken, `${prefix}-type.svg`, imageBytes, "image/svg+xml"),
    "disallowed MIME type upload",
  );
  for (const [contentType, extension] of [
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["image/gif", "gif"],
  ]) {
    const allowedPath = `${prefix}-${extension}.${extension}`;
    createdPaths.add(allowedPath);
    await expectAllowed(
      await upload(adminToken, allowedPath, imageBytes, contentType),
      `admin ${contentType} upload`,
    );
  }
  const maximumSizePath = `${prefix}-max-size.jpg`;
  createdPaths.add(maximumSizePath);
  await expectAllowed(
    await upload(
      adminToken,
      maximumSizePath,
      Buffer.alloc(5 * 1024 * 1024),
    ),
    "admin upload at the 5 MB limit",
  );
  await expectDenied(
    await upload(
      adminToken,
      `${prefix}-oversize.jpg`,
      Buffer.alloc(5 * 1024 * 1024 + 1),
    ),
    "oversized image upload",
  );

  console.log(
    "Passed: admin, manager, cashier, customer, anonymous, public read, path, size, and MIME checks.",
  );
} finally {
  if (createdPaths.size > 0) {
    const cleanup = await remove(adminToken, [...createdPaths]);
    if (!cleanup.ok) {
      throw new Error(
        `Admin cleanup failed with HTTP ${cleanup.status}: ${await cleanup.text()}`,
      );
    }
  }
}
