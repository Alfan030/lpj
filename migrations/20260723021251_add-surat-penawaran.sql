-- Drop old constraint
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_tipe_dokumen_check;

-- Add new constraint
ALTER TABLE public.documents ADD CONSTRAINT documents_tipe_dokumen_check CHECK (tipe_dokumen IN ('Invoice', 'Surat Jalan', 'Surat Penawaran'));

-- Add metadata column
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS metadata JSONB;
