-- Tambah pilihan Model SPH (model_1 | model_2) dan metadata Permintaan pada transaction_documents
ALTER TABLE public.transaction_documents
  ADD COLUMN IF NOT EXISTS sph_model TEXT NOT NULL DEFAULT 'model_1',
  ADD COLUMN IF NOT EXISTS doc_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
