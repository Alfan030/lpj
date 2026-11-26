-- Create table for admin verification codes
CREATE TABLE IF NOT EXISTS public.admin_verification_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL,
    email TEXT NOT NULL,
    is_used BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now(),
    expires_at TIMESTAMPTZ DEFAULT now() + interval '24 hours'
);

-- Protect admin_verification_codes
ALTER TABLE public.admin_verification_codes ENABLE ROW LEVEL SECURITY;

-- Helper function to check if the current user is an admin
-- Uses SECURITY DEFINER to bypass RLS recursion on user_roles
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (SELECT auth.uid()) AND role = 'admin'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp;

-- ==========================================
-- Fix RLS for user_roles
-- ==========================================
-- Drop old permissive policies if they exist
DROP POLICY IF EXISTS "Users can read own role" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can read own role or admins can read all" ON public.user_roles;

-- New secure policies
CREATE POLICY "Users can read own role or admins can read all" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY "Admins can insert roles" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete roles" ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ==========================================
-- Fix RLS for main data tables
-- ==========================================
-- Function to fix RLS for a specific table
CREATE OR REPLACE FUNCTION public.fix_table_rls(table_name text) 
RETURNS void AS $$
BEGIN
  -- Drop existing permissive policies
  EXECUTE format('DROP POLICY IF EXISTS "Allow all access to %I" ON public.%I', table_name, table_name);
  
  -- Create secure policy (Authenticated Users Only)
  EXECUTE format('CREATE POLICY "Auth access %I" ON public.%I FOR ALL TO authenticated USING ((SELECT auth.uid()) IS NOT NULL) WITH CHECK ((SELECT auth.uid()) IS NOT NULL)', table_name, table_name);
END;
$$ LANGUAGE plpgsql;

-- Apply to tables
SELECT public.fix_table_rls('documents');
SELECT public.fix_table_rls('coa');
SELECT public.fix_table_rls('document_items');
SELECT public.fix_table_rls('clients');
SELECT public.fix_table_rls('journals');

-- Drop helper
DROP FUNCTION public.fix_table_rls(text);

-- Grant privileges securely
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
