-- Issue 1: Fix dangerous SECURITY DEFINER function private.is_admin()
-- Replace all usages with direct RLS subqueries and drop the function.

DROP POLICY IF EXISTS "Users can read own role or admins can read all" ON public.user_roles;
CREATE POLICY "Users can read own role" ON public.user_roles 
FOR SELECT TO authenticated 
USING (user_id = (SELECT auth.uid()));

-- Drop the write policies for user_roles since they are managed by the server action (service_role)
DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;

-- Update products admin write policy to use a direct subquery
DROP POLICY IF EXISTS "Allow admin write products" ON public.products;
CREATE POLICY "Allow admin write products" ON public.products 
FOR ALL TO authenticated 
USING (
  EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid()) AND role = 'admin')
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid()) AND role = 'admin')
);

-- Drop the dangerous function
DROP FUNCTION IF EXISTS private.is_admin();

-- Issue 2: Fix performance issue with auth.uid() per row
DROP POLICY IF EXISTS "Allow authenticated read products" ON public.products;
CREATE POLICY "Allow authenticated read products" ON public.products 
FOR SELECT TO authenticated 
USING ((SELECT auth.uid()) IS NOT NULL);
