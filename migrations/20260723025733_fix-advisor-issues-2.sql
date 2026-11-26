-- Issue 1: Fix dangerous function is_admin
ALTER FUNCTION public.is_admin() SET search_path = '';

-- Issue 2: Fix dangerous function get_users_with_roles
REVOKE EXECUTE ON FUNCTION public.get_users_with_roles() FROM authenticated;
ALTER FUNCTION public.get_users_with_roles() SET search_path = '';

-- Issue 3: Fix overly permissive RLS on admin_verification_codes
DROP POLICY IF EXISTS "allow_authenticated" ON public.admin_verification_codes;
CREATE POLICY "allow_authenticated" ON public.admin_verification_codes 
FOR ALL TO authenticated 
USING ((SELECT auth.jwt() ->> 'email') = email) 
WITH CHECK ((SELECT auth.jwt() ->> 'email') = email);

-- Issue 4: Fix overly permissive RLS on products
DROP POLICY IF EXISTS "Allow authenticated access to products" ON public.products;
CREATE POLICY "Allow authenticated read products" ON public.products 
FOR SELECT TO authenticated 
USING (true);

CREATE POLICY "Allow admin write products" ON public.products 
FOR ALL TO authenticated 
USING (is_admin()) 
WITH CHECK (is_admin());
