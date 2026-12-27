BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.pos_my_role()') IS NULL THEN
    RAISE EXCEPTION
      'Required admin role checker public.pos_my_role() was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'menu-images'
  ) THEN
    RAISE EXCEPTION
      'Required Supabase Storage bucket menu-images was not found';
  END IF;
END;
$$;

CREATE FUNCTION public.canteen_menu_images_is_admin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  role_value jsonb;
  role_name text;
  role_is_set boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' THEN
    RETURN false;
  END IF;

  SELECT proretset
  INTO role_is_set
  FROM pg_catalog.pg_proc
  WHERE oid = 'public.pos_my_role()'::regprocedure;

  IF role_is_set THEN
    EXECUTE
      'SELECT pg_catalog.to_jsonb(role_row) ' ||
      'FROM public.pos_my_role() AS role_row LIMIT 1'
    INTO role_value;
  ELSE
    EXECUTE
      'SELECT pg_catalog.to_jsonb(public.pos_my_role())'
    INTO role_value;
  END IF;

  CASE jsonb_typeof(role_value)
    WHEN 'string' THEN
      role_name := role_value #>> '{}';
    WHEN 'object' THEN
      role_name := coalesce(
        role_value ->> 'role',
        role_value ->> 'pos_my_role',
        role_value ->> 'my_role'
      );
    WHEN 'array' THEN
      IF jsonb_typeof(role_value -> 0) = 'string' THEN
        role_name := role_value ->> 0;
      ELSE
        role_name := coalesce(
          role_value -> 0 ->> 'role',
          role_value -> 0 ->> 'pos_my_role',
          role_value -> 0 ->> 'my_role'
        );
      END IF;
    ELSE
      role_name := NULL;
  END CASE;

  RETURN lower(btrim(coalesce(role_name, ''))) = 'admin';
END;
$$;

REVOKE ALL
ON FUNCTION public.canteen_menu_images_is_admin()
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.canteen_menu_images_is_admin()
TO anon, authenticated;

UPDATE storage.buckets
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif'
    ]::text[]
WHERE id = 'menu-images';

CREATE POLICY canteen_menu_images_public_read
ON storage.objects
AS PERMISSIVE
FOR SELECT
TO public
USING (
  bucket_id = 'menu-images'
  AND name LIKE 'menu/%'
);

CREATE POLICY canteen_menu_images_admin_insert
ON storage.objects
AS PERMISSIVE
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'menu-images'
  AND name LIKE 'menu/%'
  AND public.canteen_menu_images_is_admin()
);

CREATE POLICY canteen_menu_images_admin_update
ON storage.objects
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'menu-images'
  AND name LIKE 'menu/%'
  AND public.canteen_menu_images_is_admin()
)
WITH CHECK (
  bucket_id = 'menu-images'
  AND name LIKE 'menu/%'
  AND public.canteen_menu_images_is_admin()
);

CREATE POLICY canteen_menu_images_admin_delete
ON storage.objects
AS PERMISSIVE
FOR DELETE
TO authenticated
USING (
  bucket_id = 'menu-images'
  AND name LIKE 'menu/%'
  AND public.canteen_menu_images_is_admin()
);

CREATE POLICY canteen_menu_images_insert_guard
ON storage.objects
AS RESTRICTIVE
FOR INSERT
TO public
WITH CHECK (
  CASE
    WHEN bucket_id = 'menu-images' THEN
      name LIKE 'menu/%'
      AND auth.role() = 'authenticated'
      AND public.canteen_menu_images_is_admin()
    ELSE true
  END
);

CREATE POLICY canteen_menu_images_update_guard
ON storage.objects
AS RESTRICTIVE
FOR UPDATE
TO public
USING (
  CASE
    WHEN bucket_id = 'menu-images' THEN
      name LIKE 'menu/%'
      AND auth.role() = 'authenticated'
      AND public.canteen_menu_images_is_admin()
    ELSE true
  END
)
WITH CHECK (
  CASE
    WHEN bucket_id = 'menu-images' THEN
      name LIKE 'menu/%'
      AND auth.role() = 'authenticated'
      AND public.canteen_menu_images_is_admin()
    ELSE true
  END
);

CREATE POLICY canteen_menu_images_delete_guard
ON storage.objects
AS RESTRICTIVE
FOR DELETE
TO public
USING (
  CASE
    WHEN bucket_id = 'menu-images' THEN
      name LIKE 'menu/%'
      AND auth.role() = 'authenticated'
      AND public.canteen_menu_images_is_admin()
    ELSE true
  END
);

COMMIT;
