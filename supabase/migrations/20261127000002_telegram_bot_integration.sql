-- =============================================================================
-- LontarERP Migration 002: Integrasi Bot Telegram (Webhook Stateless,
-- Draft Preview PNG -> Approve PDF -> Sinkronisasi Web, Unpaid Query & Soft Delete)
-- =============================================================================

-- 1. Hubungkan user_profiles dengan Telegram Chat ID untuk Whitelist RBAC
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT UNIQUE;

-- Tambahkan kolom status persetujuan & soft-delete pada tabel documents utama web
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('draft_telegram', 'approved')),
  ADD COLUMN IF NOT EXISTS source_channel TEXT NOT NULL DEFAULT 'web'
    CHECK (source_channel IN ('web', 'telegram')),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID NULL;

CREATE INDEX IF NOT EXISTS idx_documents_active_approved
  ON public.documents (tipe_dokumen, approval_status, status_pembayaran)
  WHERE deleted_at IS NULL;

-- 2. Tabel Sesi Wizard Telegram (Wajib karena Vercel Serverless bersifat stateless)
CREATE TABLE IF NOT EXISTS public.telegram_sessions (
  chat_id BIGINT PRIMARY KEY,
  user_id UUID NULL,
  current_flow TEXT NOT NULL DEFAULT 'idle',
  step TEXT NOT NULL DEFAULT 'start',
  draft_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Terpadu Dokumen Transaksi (Sinkron otomatis antara Telegram Bot & Web)
CREATE TABLE IF NOT EXISTS public.transaction_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type TEXT NOT NULL CHECK (doc_type IN ('invoice', 'surat_jalan', 'penawaran')),
  doc_number TEXT UNIQUE NOT NULL,
  doc_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NULL,
  client_id BIGINT NULL REFERENCES public.clients(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  client_npwp TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(18,2) NOT NULL DEFAULT 0,
  sales_discount NUMERIC(18,2) NOT NULL DEFAULT 0,
  dpp_nilai_lain NUMERIC(18,2) NOT NULL DEFAULT 0,
  ppn_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  approval_status TEXT NOT NULL DEFAULT 'draft_telegram'
    CHECK (approval_status IN ('draft_telegram', 'approved')),
  source_channel TEXT NOT NULL DEFAULT 'web' CHECK (source_channel IN ('web', 'telegram')),
  pdf_url TEXT DEFAULT '',
  web_document_id BIGINT NULL REFERENCES public.documents(id) ON DELETE SET NULL,
  created_by UUID NULL,
  approved_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  deleted_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tx_docs_unpaid
  ON public.transaction_documents (doc_type, approval_status, payment_status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tx_docs_number_client
  ON public.transaction_documents (LOWER(doc_number), LOWER(client_name))
  WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW public.v_unpaid_invoices AS
SELECT
  id,
  doc_number,
  doc_date,
  due_date,
  client_name,
  grand_total,
  paid_amount,
  (grand_total - paid_amount) AS outstanding_amount,
  payment_status
FROM public.transaction_documents
WHERE doc_type = 'invoice'
  AND approval_status = 'approved'
  AND payment_status IN ('unpaid', 'partial')
  AND deleted_at IS NULL
ORDER BY doc_date ASC;

ALTER TABLE public.telegram_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_documents ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.user_profiles TO anon, authenticated, service_role;
GRANT ALL ON public.telegram_sessions TO anon, authenticated, service_role;
GRANT ALL ON public.transaction_documents TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Allow bot & app access user_profiles" ON public.user_profiles;
CREATE POLICY "Allow bot & app access user_profiles" ON public.user_profiles
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow bot access telegram_sessions" ON public.telegram_sessions;
CREATE POLICY "Allow bot access telegram_sessions" ON public.telegram_sessions
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow bot & app access transaction_documents" ON public.transaction_documents;
CREATE POLICY "Allow bot & app access transaction_documents" ON public.transaction_documents
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);
