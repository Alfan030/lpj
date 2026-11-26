-- =========================================
-- Migration: Add kategori_akun to documents
-- =========================================

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS kategori_akun TEXT;
