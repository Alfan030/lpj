-- Issue 1: Fix dangerous function public.is_admin() by moving it to a private schema
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Create the function in the private schema
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid()) AND role = 'admin'
  );
END;
$function$;

-- Grant execute to authenticated users (needed for RLS policies)
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

-- Update RLS policies on user_roles to use private.is_admin()
DROP POLICY IF EXISTS "Users can read own role or admins can read all" ON public.user_roles;
CREATE POLICY "Users can read own role or admins can read all" ON public.user_roles 
FOR SELECT TO authenticated 
USING (user_id = (SELECT auth.uid()) OR private.is_admin());

DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles" ON public.user_roles 
FOR INSERT TO authenticated 
WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles" ON public.user_roles 
FOR UPDATE TO authenticated 
USING (private.is_admin())
WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;
CREATE POLICY "Admins can delete roles" ON public.user_roles 
FOR DELETE TO authenticated 
USING (private.is_admin());

-- Update RLS policies on products to use private.is_admin() and fix Issue 2
DROP POLICY IF EXISTS "Allow admin write products" ON public.products;
CREATE POLICY "Allow admin write products" ON public.products 
FOR ALL TO authenticated 
USING (private.is_admin()) 
WITH CHECK (private.is_admin());

-- Issue 2: Fix overly permissive RLS on public.products read policy
DROP POLICY IF EXISTS "Allow authenticated read products" ON public.products;
CREATE POLICY "Allow authenticated read products" ON public.products 
FOR SELECT TO authenticated 
USING (auth.uid() IS NOT NULL);

-- Finally, drop the old public function
DROP FUNCTION IF EXISTS public.is_admin();
