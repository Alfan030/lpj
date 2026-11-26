-- =========================================
-- Migration: Create core tables for ERP
-- Tables: clients, coa, documents, document_items, journals
-- =========================================

-- 1. CLIENTS
CREATE TABLE public.clients (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama_perusahaan TEXT NOT NULL,
  npwp TEXT,
  alamat_lengkap TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.clients IS 'Daftar klien/perusahaan pelanggan';

-- 2. COA (Chart of Accounts)
CREATE TABLE public.coa (
  kode_akun TEXT PRIMARY KEY,
  nama_akun TEXT NOT NULL,
  kelompok TEXT NOT NULL CHECK (kelompok IN ('Aset', 'Kewajiban', 'Ekuitas', 'Pendapatan', 'Beban'))
);

COMMENT ON TABLE public.coa IS 'Bagan akun keuangan perusahaan';

-- Seed default COA entries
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
  ('5-1004', 'Beban Lain-lain', 'Beban');

-- 3. DOCUMENTS (Invoice / Surat Jalan header)
CREATE TABLE public.documents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor_internal TEXT NOT NULL UNIQUE,
  nomor_faktur_pajak TEXT,
  tanggal_dokumen DATE NOT NULL DEFAULT CURRENT_DATE,
  tipe_dokumen TEXT NOT NULL CHECK (tipe_dokumen IN ('Invoice', 'Surat Jalan')),
  client_id BIGINT NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  dpp_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ppn_rate INTEGER NOT NULL DEFAULT 0,
  ppn_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.documents IS 'Header dokumen Invoice dan Surat Jalan';

CREATE INDEX idx_documents_client ON public.documents(client_id);
CREATE INDEX idx_documents_tipe ON public.documents(tipe_dokumen);
CREATE INDEX idx_documents_tanggal ON public.documents(tanggal_dokumen);

-- 4. DOCUMENT_ITEMS (line items per document)
CREATE TABLE public.document_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  nama_barang_jasa TEXT NOT NULL,
  qty NUMERIC(12,2) NOT NULL DEFAULT 1,
  satuan TEXT NOT NULL DEFAULT 'Pcs',
  harga_satuan NUMERIC(15,2) NOT NULL DEFAULT 0,
  diskon_item NUMERIC(15,2) NOT NULL DEFAULT 0
);

COMMENT ON TABLE public.document_items IS 'Baris item per dokumen';

CREATE INDEX idx_document_items_doc ON public.document_items(document_id);

-- 5. JOURNALS (Double-entry bookkeeping)
CREATE TABLE public.journals (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode_akun TEXT NOT NULL REFERENCES public.coa(kode_akun) ON DELETE RESTRICT,
  tipe_mutasi TEXT NOT NULL CHECK (tipe_mutasi IN ('DEBIT', 'KREDIT')),
  nominal NUMERIC(15,2) NOT NULL,
  keterangan TEXT,
  tanggal_transaksi DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.journals IS 'Jurnal keuangan double-entry';

CREATE INDEX idx_journals_akun ON public.journals(kode_akun);
CREATE INDEX idx_journals_tanggal ON public.journals(tanggal_transaksi);

-- =========================================
-- GRANTS: Allow runtime roles full DML on public tables
-- =========================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coa TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_items TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journals TO anon, authenticated;

-- =========================================
-- RLS: Enable but allow all for MVP (no auth yet)
-- =========================================
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journals ENABLE ROW LEVEL SECURITY;

-- MVP: Open access policies (will be tightened when auth is added)
CREATE POLICY "Allow all access to clients" ON public.clients FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to coa" ON public.coa FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to documents" ON public.documents FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to document_items" ON public.document_items FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to journals" ON public.journals FOR ALL USING (true) WITH CHECK (true);
