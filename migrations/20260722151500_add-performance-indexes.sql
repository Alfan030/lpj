-- Tambahkan B-Tree Indexes untuk performa dashboard dan filter

-- Indexes untuk tabel documents
CREATE INDEX IF NOT EXISTS idx_documents_tipe_dokumen ON documents(tipe_dokumen);
CREATE INDEX IF NOT EXISTS idx_documents_client_id ON documents(client_id);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_related_invoice_id ON documents(related_invoice_id);

-- Indexes untuk tabel document_items
CREATE INDEX IF NOT EXISTS idx_document_items_document_id ON document_items(document_id);

-- Indexes untuk tabel journals
CREATE INDEX IF NOT EXISTS idx_journals_kode_akun ON journals(kode_akun);
CREATE INDEX IF NOT EXISTS idx_journals_tanggal_transaksi ON journals(tanggal_transaksi DESC);

-- Indexes untuk tabel notifications
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);
