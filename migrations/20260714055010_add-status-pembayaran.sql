ALTER TABLE documents
ADD COLUMN IF NOT EXISTS status_pembayaran VARCHAR(50) DEFAULT 'Belum Dibayar',
ADD COLUMN IF NOT EXISTS bukti_pembayaran_url TEXT;
