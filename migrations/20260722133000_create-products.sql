-- =========================================
-- Migration: Create products (Barang/Jasa)
-- =========================================

CREATE TABLE public.products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode_barang TEXT,
  nama_barang TEXT NOT NULL,
  satuan TEXT NOT NULL DEFAULT 'Pcs',
  harga_modal NUMERIC(15,2) NOT NULL DEFAULT 0,
  harga_jual NUMERIC(15,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.products IS 'Master data barang dan jasa';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO anon, authenticated;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to products" ON public.products FOR ALL USING (true) WITH CHECK (true);
