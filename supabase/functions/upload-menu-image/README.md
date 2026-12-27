# Upload menu image Edge Function

The function accepts one multipart `file` field and validates the image signature,
declared MIME type, and 5 MB size limit. It authenticates the bearer token through
Supabase Auth, then sends the same user JWT to Storage. Storage RLS remains the
authorization boundary; the function does not use a service-role key.

## Deploy

1. Apply `supabase/migrations/20261227183000_secure_menu_image_uploads.sql`
   to a non-production project first, and verify its Storage RLS policies.
2. Initialize the Supabase CLI config if this checkout does not have
   `supabase/config.toml`, then link it to the target project:

   ```sh
   supabase init
   supabase link --project-ref YOUR_PROJECT_REF
   ```

3. Ensure the Edge Function runtime has `SUPABASE_URL` and either
   `SUPABASE_PUBLISHABLE_KEY` or `SUPABASE_ANON_KEY` (the project URL and a
   publishable/anon key). Supabase provides these for deployed functions. Do
   not configure or use `SUPABASE_SERVICE_ROLE_KEY`.
4. Deploy the function:

   ```sh
   supabase functions deploy upload-menu-image
   ```

5. Deploy the updated `admin.html` to the customer/admin web host. The function
   must be deployed before admins can upload menu images.
6. Run the integration tests against a non-production project using short-lived
   access tokens for admin, manager, cashier, and customer test accounts:

   ```sh
   export SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   export SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   export SUPABASE_ADMIN_ACCESS_TOKEN=...
   export SUPABASE_MANAGER_ACCESS_TOKEN=...
   export SUPABASE_CASHIER_ACCESS_TOKEN=...
   export SUPABASE_CUSTOMER_ACCESS_TOKEN=...

   node --test supabase/functions/upload-menu-image/handler.test.mjs
   node supabase/tests/menu_image_storage_rls.mjs
   ```

   The integration test also calls the deployed Edge Function, so deploy it to
   the non-production project before running that test. Use temporary test
   accounts/tokens and do not commit the values.

The migration and function are not applied or deployed automatically by this
change. Storage policies must allow only admins to insert, update, and delete
objects in `menu-images`; authenticated users are verified here, but admin role
authorization is deliberately left to Storage RLS.
