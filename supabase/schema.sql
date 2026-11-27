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
