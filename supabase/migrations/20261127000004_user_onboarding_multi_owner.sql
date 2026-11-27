-- =============================================================================
-- LontarERP Migration 004: Onboarding user via Bot Telegram, multi-owner,
-- dan pengaman anti-lockout Owner terakhir
-- =============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS telegram_username TEXT,
  ADD COLUMN IF NOT EXISTS phone_number TEXT,
  ADD COLUMN IF NOT EXISTS activation_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_telegram_username
  ON public.user_profiles (LOWER(telegram_username))
  WHERE telegram_username IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_phone_number
  ON public.user_profiles (phone_number)
  WHERE phone_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_activation_token
  ON public.user_profiles (activation_token)
  WHERE activation_token IS NOT NULL;

-- Multi-owner: tidak ada constraint "satu owner". Setiap Owner adalah baris terpisah.

-- Anti-lockout: Owner aktif terakhir tidak boleh dihapus, dinonaktifkan, atau diturunkan perannya.
CREATE OR REPLACE FUNCTION public.prevent_last_owner_lockout()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  other_owners INT;
BEGIN
  IF OLD.role::text = 'owner' AND OLD.is_active IS TRUE THEN
    IF TG_OP = 'DELETE'
       OR NEW.role::text <> 'owner'
       OR NEW.is_active IS NOT TRUE THEN
      SELECT COUNT(*) INTO other_owners
      FROM public.user_profiles
      WHERE role::text = 'owner' AND is_active IS TRUE AND id <> OLD.id;

      IF other_owners = 0 THEN
        RAISE EXCEPTION 'Tidak dapat menghapus, menonaktifkan, atau menurunkan peran Owner aktif terakhir.';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_last_owner_lockout ON public.user_profiles;
CREATE TRIGGER trg_prevent_last_owner_lockout
  BEFORE UPDATE OR DELETE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_last_owner_lockout();
