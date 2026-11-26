CREATE OR REPLACE FUNCTION public.get_users_with_roles()
RETURNS TABLE(user_id uuid, email text, created_at timestamptz, role text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ur.user_id, au.email::text, au.created_at, ur.role
  FROM public.user_roles ur
  JOIN auth.users au ON au.id = ur.user_id
  ORDER BY au.created_at DESC;
$$;
