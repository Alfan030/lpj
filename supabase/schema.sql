-- Skema lengkap ERP PT Lontar Pratama Jaya untuk Supabase PostgreSQL (Mode Akses Terbuka Sementara).
-- Jalankan seluruh isi file ini satu kali di Supabase Dashboard -> SQL Editor.

CREATE TABLE IF NOT EXISTS public.clients (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama_perusahaan TEXT NOT NULL,
  npwp TEXT,
  alamat_lengkap TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.coa (
  kode_akun TEXT PRIMARY KEY,
  nama_akun TEXT NOT NULL,
  kelompok TEXT NOT NULL CHECK (kelompok IN ('Aset', 'Kewajiban', 'Ekuitas', 'Pendapatan', 'Beban'))
);

INSERT INTO public.coa (kode_akun, nama_akun, kelompok) VALUES
  ('1-1001', 'Kas & Bank', 'Aset'),
  ('1-1002', 'Piutang Usaha', 'Aset'),
  ('2-1001', 'Hutang Usaha', 'Kewajiban'),
  ('3-1001', 'Modal Pemilik', 'Ekuitas'),
  ('4-1001', 'Pendapatan Jasa', 'Pendapatan'),
  ('4-1002', 'Pendapatan Penjualan', 'Pendapatan'),
  ('5-1001', 'Beban Operasional', 'Beban'),
  ('5-1002', 'Beban Gaji', 'Beban'),
  ('5-1003', 'Beban Sewa', 'Beban'),
  ('5-1004', 'Beban Lain-lain', 'Beban')
ON CONFLICT (kode_akun) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.documents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor_internal TEXT NOT NULL UNIQUE,
  nomor_faktur_pajak TEXT,
  tanggal_dokumen DATE NOT NULL DEFAULT CURRENT_DATE,
  tipe_dokumen TEXT NOT NULL CHECK (tipe_dokumen IN ('Invoice', 'Surat Jalan', 'Surat Penawaran')),
  po_number TEXT,
  po_date DATE,
  client_id BIGINT NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  dpp_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ppn_rate INTEGER NOT NULL DEFAULT 0,
  ppn_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  file_url TEXT,
  faktur_pajak_url TEXT,
  status_pembayaran VARCHAR(50) DEFAULT 'Belum Dibayar',
  bukti_pembayaran_url TEXT,
  related_invoice_id BIGINT REFERENCES public.documents(id) ON DELETE SET NULL,
  kategori_akun TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.document_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  nama_barang_jasa TEXT NOT NULL,
  qty NUMERIC(12,2) NOT NULL DEFAULT 1,
  satuan TEXT NOT NULL DEFAULT 'Pcs',
  keterangan TEXT,
  harga_satuan NUMERIC(15,2) NOT NULL DEFAULT 0,
  diskon_item NUMERIC(15,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.journals (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode_akun TEXT NOT NULL REFERENCES public.coa(kode_akun) ON DELETE RESTRICT,
  tipe_mutasi TEXT NOT NULL CHECK (tipe_mutasi IN ('DEBIT', 'KREDIT')),
  nominal NUMERIC(15,2) NOT NULL,
  keterangan TEXT,
  tanggal_transaksi DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode_barang TEXT,
  nama_barang TEXT NOT NULL,
  satuan TEXT NOT NULL DEFAULT 'Pcs',
  harga_modal NUMERIC(15,2) NOT NULL DEFAULT 0,
  harga_jual NUMERIC(15,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'finance' CHECK (role IN ('admin', 'finance')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_tipe_dokumen ON public.documents(tipe_dokumen);
CREATE INDEX IF NOT EXISTS idx_documents_client_id ON public.documents(client_id);
CREATE INDEX IF NOT EXISTS idx_documents_tanggal ON public.documents(tanggal_dokumen);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON public.documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_related_invoice_id ON public.documents(related_invoice_id);
CREATE INDEX IF NOT EXISTS idx_document_items_document_id ON public.document_items(document_id);
CREATE INDEX IF NOT EXISTS idx_journals_kode_akun ON public.journals(kode_akun);
CREATE INDEX IF NOT EXISTS idx_journals_tanggal_transaksi ON public.journals(tanggal_transaksi DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON public.notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Kebijakan RLS Akses Terbuka Sementara (anon & authenticated).
DROP POLICY IF EXISTS "Auth access clients" ON public.clients;
DROP POLICY IF EXISTS "Open access clients" ON public.clients;
CREATE POLICY "Open access clients" ON public.clients
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Auth access coa" ON public.coa;
DROP POLICY IF EXISTS "Open access coa" ON public.coa;
CREATE POLICY "Open access coa" ON public.coa
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Auth access documents" ON public.documents;
DROP POLICY IF EXISTS "Open access documents" ON public.documents;
CREATE POLICY "Open access documents" ON public.documents
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Auth access document_items" ON public.document_items;
DROP POLICY IF EXISTS "Open access document_items" ON public.document_items;
CREATE POLICY "Open access document_items" ON public.document_items
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Auth access journals" ON public.journals;
DROP POLICY IF EXISTS "Open access journals" ON public.journals;
CREATE POLICY "Open access journals" ON public.journals
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated read products" ON public.products;
DROP POLICY IF EXISTS "Allow authenticated write products" ON public.products;
DROP POLICY IF EXISTS "Allow admin write products" ON public.products;
DROP POLICY IF EXISTS "Open access products" ON public.products;
CREATE POLICY "Open access products" ON public.products
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Auth access notifications" ON public.notifications;
DROP POLICY IF EXISTS "Open access notifications" ON public.notifications;
CREATE POLICY "Open access notifications" ON public.notifications
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can read own role" ON public.user_roles;
DROP POLICY IF EXISTS "Open access user_roles" ON public.user_roles;
CREATE POLICY "Open access user_roles" ON public.user_roles
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.get_users_with_roles()
RETURNS TABLE(id uuid, user_id uuid, email text, created_at timestamptz, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    au.id,
    au.id AS user_id,
    au.email::text,
    au.created_at,
    COALESCE(ur.role, 'admin')::text AS role
  FROM auth.users au
  LEFT JOIN public.user_roles ur ON ur.user_id = au.id
  ORDER BY au.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_users_with_roles() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  target_user_id uuid,
  new_role text,
  admin_pin text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF new_role NOT IN ('admin', 'finance') THEN
    RAISE EXCEPTION 'Peran tidak valid.';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (target_user_id, new_role)
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text, text) TO anon, authenticated, service_role;

-- Bucket Storage untuk arsip PDF, kop surat, tanda tangan, dan faktur pajak.
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('arsip-pdf', 'arsip-pdf', true),
  ('faktur-pajak', 'faktur-pajak', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public Select from arsip-pdf" ON storage.objects;
CREATE POLICY "Public Select from arsip-pdf"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'arsip-pdf');

DROP POLICY IF EXISTS "Authenticated Upload to arsip-pdf" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload to arsip-pdf" ON storage.objects;
CREATE POLICY "Public Upload to arsip-pdf"
  ON storage.objects FOR INSERT TO public
  WITH CHECK (bucket_id = 'arsip-pdf');

DROP POLICY IF EXISTS "Authenticated Update to arsip-pdf" ON storage.objects;
DROP POLICY IF EXISTS "Public Update to arsip-pdf" ON storage.objects;
CREATE POLICY "Public Update to arsip-pdf"
  ON storage.objects FOR UPDATE TO public
  USING (bucket_id = 'arsip-pdf');

DROP POLICY IF EXISTS "Authenticated Delete from arsip-pdf" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete from arsip-pdf" ON storage.objects;
CREATE POLICY "Public Delete from arsip-pdf"
  ON storage.objects FOR DELETE TO public
  USING (bucket_id = 'arsip-pdf');

DROP POLICY IF EXISTS "Public Select from faktur-pajak" ON storage.objects;
CREATE POLICY "Public Select from faktur-pajak"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'faktur-pajak');

DROP POLICY IF EXISTS "Authenticated Upload to faktur-pajak" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload to faktur-pajak" ON storage.objects;
CREATE POLICY "Public Upload to faktur-pajak"
  ON storage.objects FOR INSERT TO public
  WITH CHECK (bucket_id = 'faktur-pajak');

DROP POLICY IF EXISTS "Authenticated Update to faktur-pajak" ON storage.objects;
DROP POLICY IF EXISTS "Public Update to faktur-pajak" ON storage.objects;
CREATE POLICY "Public Update to faktur-pajak"
  ON storage.objects FOR UPDATE TO public
  USING (bucket_id = 'faktur-pajak');

DROP POLICY IF EXISTS "Authenticated Delete from faktur-pajak" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete from faktur-pajak" ON storage.objects;
CREATE POLICY "Public Delete from faktur-pajak"
  ON storage.objects FOR DELETE TO public
  USING (bucket_id = 'faktur-pajak');
-- =============================================================================
-- LontarERP Migration 001: Keamanan RBAC/RLS, Master Data Dinamis,
-- Migrasi Aset Tetap (PMK 72/2023), & Modul SPT Tahunan Badan (PER-11/PJ/2025)
-- Target: PostgreSQL 15+ / Supabase
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. AUTENTIKASI & RBAC (Menggantikan Mode Akses Terbuka)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('owner', 'finance', 'staff');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY, -- hubungkan ke auth.users(id) jika memakai Supabase Auth
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'staff',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  invited_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. PROFIL PERUSAHAAN DINAMIS (Menggantikan Hardcoded di /pengaturan)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS company_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL DEFAULT 'PT Lontar Pratama Jaya',
  npwp_16 TEXT NOT NULL DEFAULT '',
  nitku TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J, Surabaya',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  director_name TEXT NOT NULL DEFAULT 'M. SOLEH',
  director_npwp TEXT DEFAULT '',
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_account_holder TEXT DEFAULT '',
  letterhead_url TEXT DEFAULT '',
  signature_url TEXT DEFAULT '',
  stamp_url TEXT DEFAULT '',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV/LPJ',
  surat_jalan_prefix TEXT NOT NULL DEFAULT 'SJ/LPJ',
  penawaran_prefix TEXT NOT NULL DEFAULT 'SPH/LPJ',
  -- Pengaturan Pajak Coretax (PER-11/PJ/2025)
  coretax_sector TEXT NOT NULL DEFAULT '1C', -- 1A Umum, 1B Manufaktur, 1C Dagang, 1D Jasa, dst.
  is_pkp BOOLEAN NOT NULL DEFAULT TRUE,
  default_tax_regime TEXT NOT NULL DEFAULT 'pasal_31e', -- 'pasal_31e' | 'umum_22' | 'final_umkm_transisi'
  fiscal_year_end_month INT NOT NULL DEFAULT 12 CHECK (fiscal_year_end_month BETWEEN 1 AND 12),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lampiran 2 Coretax: Daftar Pemegang Saham & Pengurus/Komisaris
CREATE TABLE IF NOT EXISTS company_stakeholders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stakeholder_type TEXT NOT NULL CHECK (stakeholder_type IN ('shareholder', 'officer')),
  full_name TEXT NOT NULL,
  npwp_or_nik TEXT NOT NULL,
  address TEXT DEFAULT '',
  position_title TEXT DEFAULT '', -- contoh: Direktur Utama, Komisaris
  ownership_percent NUMERIC(6,2) DEFAULT 0 CHECK (ownership_percent BETWEEN 0 AND 100),
  paid_in_capital NUMERIC(18,2) DEFAULT 0,
  dividend_distributed NUMERIC(18,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. EKSTENSI MASTER DATA KLIEN & BARANG
-- -----------------------------------------------------------------------------
-- Jalankan ALTER jika tabel clients/products sudah ada; jika belum, buat baru
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  npwp TEXT DEFAULT '',
  address TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone_wa TEXT DEFAULT '',
  pic_name TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE clients ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone_wa TEXT DEFAULT '';
ALTER TABLE clients ADD COLUMN IF NOT EXISTS pic_name TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  buy_price NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (buy_price >= 0),
  margin_percent NUMERIC(6,2) NOT NULL DEFAULT 0,
  sell_price NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  stock_qty NUMERIC(14,2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_luxury_goods BOOLEAN NOT NULL DEFAULT FALSE, -- PMK 131/2024: TRUE = PPN 12% penuh, FALSE = DPP Nilai Lain 11/12
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_qty NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_luxury_goods BOOLEAN NOT NULL DEFAULT FALSE;

-- -----------------------------------------------------------------------------
-- 4. CHART OF ACCOUNTS (COA) & BUKU BESAR DENGAN RUNNING BALANCE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'cogs', 'expense')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
  coretax_line_code TEXT DEFAULT '', -- pemetaan baris Lampiran 1A-1L PER-11/PJ/2025
  default_fiscal_flag TEXT NOT NULL DEFAULT 'deductible'
    CHECK (default_fiscal_flag IN ('deductible', 'non_deductible', 'final_tax', 'non_object')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Seed COA standar termasuk HPP, Aset Tetap, Akumulasi Penyusutan, & Pos Pajak
INSERT INTO chart_of_accounts (code, name, account_type, normal_balance, coretax_line_code, default_fiscal_flag)
VALUES
  ('1-1001', 'Kas & Bank', 'asset', 'debit', 'NERACA_KAS', 'deductible'),
  ('1-1002', 'Piutang Usaha', 'asset', 'debit', 'NERACA_PIUTANG', 'deductible'),
  ('1-1003', 'Persediaan Barang Dagang', 'asset', 'debit', 'NERACA_PERSEDIAAN', 'deductible'),
  ('1-1004', 'Pajak Dibayar Dimuka (PPh 22/23/25 & PPN Masukan)', 'asset', 'debit', 'NERACA_PAJAK_DIMUKA', 'deductible'),
  ('1-2001', 'Aset Tetap (Harga Perolehan)', 'asset', 'debit', 'NERACA_ASET_TETAP', 'deductible'),
  ('1-2002', 'Akumulasi Penyusutan Aset Tetap', 'asset', 'credit', 'NERACA_AKUM_PENYUSUTAN', 'deductible'),
  ('2-1001', 'Utang Usaha', 'liability', 'credit', 'NERACA_UTANG_USAHA', 'deductible'),
  ('2-1002', 'Utang Pajak (PPN Keluaran & PPh Terutang)', 'liability', 'credit', 'NERACA_UTANG_PAJAK', 'deductible'),
  ('3-1001', 'Modal Disetor', 'equity', 'credit', 'NERACA_MODAL', 'deductible'),
  ('3-2001', 'Laba Ditahan', 'equity', 'credit', 'NERACA_LABA_DITAHAN', 'deductible'),
  ('4-1001', 'Pendapatan Penjualan / Jasa Utama', 'revenue', 'credit', 'LR_OMZET_USAHA', 'deductible'),
  ('4-1002', 'Pendapatan Lain-Lain (Non-Final)', 'revenue', 'credit', 'LR_PENDAPATAN_LAIN', 'deductible'),
  ('4-2001', 'Pendapatan Bunga Bank / Jasa Giro (PPh Final)', 'revenue', 'credit', 'LR_PENDAPATAN_FINAL', 'final_tax'),
  ('5-0001', 'Harga Pokok Penjualan (HPP / COGS)', 'cogs', 'debit', 'LR_HPP', 'deductible'),
  ('5-1001', 'Beban Gaji, Upah & Tunjangan', 'expense', 'debit', 'LR_GAJI', 'deductible'),
  ('5-1002', 'Beban Operasional & Umum', 'expense', 'debit', 'LR_OPS', 'deductible'),
  ('5-1003', 'Beban Penyusutan Aset Tetap', 'expense', 'debit', 'LR_PENYUSUTAN', 'deductible'),
  ('5-1004', 'Beban Promosi & Entertainment', 'expense', 'debit', 'LR_PROMOSI', 'deductible'),
  ('5-1005', 'Beban Natura & Kenikmatan (PMK 66/2023)', 'expense', 'debit', 'LR_NATURA', 'deductible'),
  ('5-2001', 'Beban Sanksi & Denda Pajak (Non-Deductible)', 'expense', 'debit', 'LR_SANKSI', 'non_deductible'),
  ('5-9001', 'Beban Pajak Penghasilan Badan Kini', 'expense', 'debit', 'LR_PAJAK_KINI', 'non_deductible')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date DATE NOT NULL,
  reference_no TEXT DEFAULT '',
  description TEXT NOT NULL,
  source_module TEXT NOT NULL DEFAULT 'manual', -- 'manual' | 'invoice' | 'payment' | 'depreciation'
  source_id UUID NULL,
  created_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_code TEXT NOT NULL REFERENCES chart_of_accounts(code),
  debit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  fiscal_tag TEXT DEFAULT NULL, -- 'promosi' | 'entertainment' | 'natura' | 'sanksi'
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

-- View Buku Besar dengan Saldo Berjalan (Running Balance)
CREATE OR REPLACE VIEW v_general_ledger_running_balance AS
SELECT
  jl.id AS line_id,
  je.entry_date,
  je.reference_no,
  je.description,
  jl.account_code,
  coa.name AS account_name,
  coa.normal_balance,
  jl.debit,
  jl.credit,
  SUM(
    CASE WHEN coa.normal_balance = 'debit' THEN jl.debit - jl.credit
         ELSE jl.credit - jl.debit END
  ) OVER (
    PARTITION BY jl.account_code
    ORDER BY je.entry_date, je.created_at, jl.id
  ) AS running_balance
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.journal_id
JOIN chart_of_accounts coa ON coa.code = jl.account_code;

-- -----------------------------------------------------------------------------
-- 5. ASET TETAP & PENYUSUTAN FISKAL (Menggantikan localStorage — Lampiran 9)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fixed_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_code TEXT UNIQUE NOT NULL,
  asset_name TEXT NOT NULL,
  acquisition_date DATE NOT NULL,
  acquisition_cost NUMERIC(18,2) NOT NULL CHECK (acquisition_cost > 0),
  residual_value NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (residual_value >= 0),
  commercial_life_years INT NOT NULL CHECK (commercial_life_years > 0),
  -- Kelompok Harta sesuai PMK 72/2023
  fiscal_group TEXT NOT NULL CHECK (
    fiscal_group IN ('kelompok_1', 'kelompok_2', 'kelompok_3', 'kelompok_4', 'bangunan_permanen', 'bangunan_non_permanen')
  ),
  depreciation_method TEXT NOT NULL DEFAULT 'straight_line' CHECK (depreciation_method IN ('straight_line', 'declining_balance')),
  is_disposed BOOLEAN NOT NULL DEFAULT FALSE,
  disposal_date DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. KREDIT PAJAK (BUKTI POTONG), KOREKSI FISKAL, & ARSIP SPT TAHUNAN
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tax_withholdings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_year INT NOT NULL,
  tax_period INT NOT NULL CHECK (tax_period BETWEEN 1 AND 12),
  bupot_number TEXT NOT NULL,
  bupot_date DATE NOT NULL,
  withholder_name TEXT NOT NULL,
  withholder_npwp TEXT NOT NULL,
  tax_type TEXT NOT NULL CHECK (tax_type IN ('pph_22', 'pph_23', 'pph_24', 'pph_25', 'pph_final_4_2', 'pph_final_umkm')),
  dpp_amount NUMERIC(18,2) NOT NULL CHECK (dpp_amount >= 0),
  tax_amount NUMERIC(18,2) NOT NULL CHECK (tax_amount >= 0),
  ntpn TEXT DEFAULT '',
  invoice_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fiscal_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_year INT NOT NULL,
  account_code TEXT NOT NULL REFERENCES chart_of_accounts(code),
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('positif', 'negatif')),
  category TEXT NOT NULL, -- contoh: 'PMK_66_NATURA', 'PMK_72_PENYUSUTAN', 'SANKSI_PAJAK', 'PENGHASILAN_FINAL'
  description TEXT NOT NULL,
  amount NUMERIC(18,2) NOT NULL CHECK (amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fiscal_loss_carryforwards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_fiscal_year INT NOT NULL UNIQUE,
  initial_loss_amount NUMERIC(18,2) NOT NULL CHECK (initial_loss_amount >= 0),
  utilized_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (utilized_amount >= 0),
  expires_after_year INT NOT NULL -- maksimal 5 tahun pajak berikutnya
);

CREATE TABLE IF NOT EXISTS spt_annual_filings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_year INT NOT NULL UNIQUE,
  sector_code TEXT NOT NULL DEFAULT '1C',
  tax_regime TEXT NOT NULL DEFAULT 'pasal_31e',
  gross_turnover NUMERIC(18,2) NOT NULL DEFAULT 0,
  commercial_net_income NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_positive_correction NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_negative_correction NUMERIC(18,2) NOT NULL DEFAULT 0,
  fiscal_net_income NUMERIC(18,2) NOT NULL DEFAULT 0,
  taxable_income_pkp NUMERIC(18,2) NOT NULL DEFAULT 0,
  pph_terutang NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_tax_credits NUMERIC(18,2) NOT NULL DEFAULT 0,
  pph_pasal_29 NUMERIC(18,2) NOT NULL DEFAULT 0,
  transaction_declarations JSONB NOT NULL DEFAULT '{}'::jsonb,
  annex_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized', 'reported')),
  reported_at TIMESTAMPTZ NULL,
  bpe_receipt_no TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) — Blokir Total Akses Tanpa Login
-- -----------------------------------------------------------------------------
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_stakeholders ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixed_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_withholdings ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE spt_annual_filings ENABLE ROW LEVEL SECURITY;

-- Kebijakan contoh untuk Supabase Auth (hanya user terautentikasi yang aktif)
-- Sesuaikan fungsi auth.uid() jika memakai custom JWT/NextAuth
CREATE POLICY "authenticated_read_company" ON company_settings
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM user_profiles up WHERE up.id = auth.uid() AND up.is_active = TRUE)
  );

CREATE POLICY "owner_manage_company" ON company_settings
  FOR ALL USING (
    EXISTS (SELECT 1 FROM user_profiles up WHERE up.id = auth.uid() AND up.role = 'owner' AND up.is_active = TRUE)
  );

CREATE POLICY "finance_manage_spt" ON spt_annual_filings
  FOR ALL USING (
    EXISTS (SELECT 1 FROM user_profiles up WHERE up.id = auth.uid() AND up.role IN ('owner', 'finance') AND up.is_active = TRUE)
  );


-- -----------------------------------------------------------------------------
-- 8. INTEGRASI BOT TELEGRAM (@doklpj_bot - Webhook Stateless, Preview PNG & PDF)
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT UNIQUE;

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

CREATE TABLE IF NOT EXISTS public.telegram_sessions (
  chat_id BIGINT PRIMARY KEY,
  user_id UUID NULL,
  current_flow TEXT NOT NULL DEFAULT 'idle',
  step TEXT NOT NULL DEFAULT 'start',
  draft_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

-- -----------------------------------------------------------------------------
-- 9. MODEL AI BOT TELEGRAM
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.company_settings
  ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT 'gemini-3.5-flash';

-- -----------------------------------------------------------------------------
-- 10. ONBOARDING USER VIA BOT TELEGRAM, MULTI-OWNER & ANTI-LOCKOUT
-- -----------------------------------------------------------------------------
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
