DO $$
DECLARE
  helper_oid oid;
  helper_is_security_definer boolean;
  helper_acl aclitem[];
  bucket_is_public boolean;
  bucket_file_size_limit bigint;
  bucket_mime_types text[];
BEGIN
  SELECT oid, prosecdef, proacl
  INTO helper_oid, helper_is_security_definer, helper_acl
  FROM pg_catalog.pg_proc
  WHERE oid = 'public.canteen_menu_images_is_admin()'::regprocedure;

  IF helper_is_security_definer THEN
    RAISE EXCEPTION 'Admin helper must run as SECURITY INVOKER';
  END IF;

  IF NOT has_function_privilege('anon', helper_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must be able to evaluate the restrictive RLS guard';
  END IF;

  IF NOT has_function_privilege('authenticated', helper_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must be able to evaluate the admin RLS policy';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(helper_acl) AS privilege
    WHERE privilege.grantee = 0
      AND privilege.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Admin helper EXECUTE must not be granted to PUBLIC';
  END IF;

  SELECT public, file_size_limit, allowed_mime_types
  INTO bucket_is_public, bucket_file_size_limit, bucket_mime_types
  FROM storage.buckets
  WHERE id = 'menu-images';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'menu-images bucket is missing';
  END IF;

  IF NOT bucket_is_public
     OR bucket_file_size_limit <> 5242880
     OR bucket_mime_types IS DISTINCT FROM ARRAY[
       'image/jpeg',
       'image/png',
       'image/webp',
       'image/gif'
     ]::text[] THEN
    RAISE EXCEPTION 'menu-images bucket restrictions do not match expected values';
  END IF;
END;
$$;
