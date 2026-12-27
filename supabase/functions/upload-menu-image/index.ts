import { handleUploadRequest } from "./handler.mjs";

Deno.serve((request) =>
  handleUploadRequest(request, {
    supabaseUrl: Deno.env.get("SUPABASE_URL"),
    anonKey:
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
      Deno.env.get("SUPABASE_ANON_KEY"),
  })
);
