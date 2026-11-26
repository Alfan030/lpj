-- Issue 1: Fix permissive RLS on public.products
DROP POLICY IF EXISTS "Allow all access to products" ON public.products;
CREATE POLICY "Allow authenticated access to products" ON public.products FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Issue 2: Add RLS policy to public.admin_verification_codes
DROP POLICY IF EXISTS "allow_authenticated" ON public.admin_verification_codes;
CREATE POLICY "allow_authenticated" ON public.admin_verification_codes FOR ALL TO authenticated USING (true);

-- Issue 3 & 4: Revoke EXECUTE on SECURITY DEFINER functions from public
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM public;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_users_with_roles() FROM public;
GRANT EXECUTE ON FUNCTION public.get_users_with_roles() TO authenticated;


