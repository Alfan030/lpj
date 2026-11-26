'use client';

import { useStore } from '@/store/useStore';
import { useEffect, useState, useRef } from 'react';
import { formatRupiah } from '@/utils/format';
import {
  FileText,
  CheckCircle,
  Clock,
  Upload,
  Loader2,
  X,
  Trash2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import Link from 'next/link';
import { useAuth } from '@/providers/AuthProvider';

export default function PembayaranPage() {
  const { role } = useAuth();
  const documents = useStore((state) => state.documents);
  const documentsLoading = useStore((state) => state.documentsLoading);
  const documentsError = useStore((state) => state.documentsError);
  const fetchDocuments = useStore((state) => state.fetchDocuments);
  const payInvoice = useStore((state) => state.payInvoice);
  const unpayInvoice = useStore((state) => state.unpayInvoice);

  const [loading, setLoading] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const [paymentDate, setPaymentDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const unpaidInvoices = documents.filter(
    (doc) => doc.tipe_dokumen === 'Invoice' && doc.status_pembayaran === 'Belum Dibayar'
  );
  const paidInvoices = documents.filter(
    (doc) => doc.tipe_dokumen === 'Invoice' && doc.status_pembayaran === 'Sudah Dibayar'
  );

  const handleUploadClick = (invoice: any) => {
    setSelectedInvoice(invoice);
    setFile(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
      if (!validTypes.includes(selected.type)) {
        toast.error('Format file tidak didukung. Gunakan PDF, JPG, atau PNG.');
        return;
      }
      setFile(selected);
    }
  };

  const handleSubmitPayment = async () => {
    if (!selectedInvoice) return;

    setLoading(true);
    let fileUrl = '';

    try {
      if (file) {
        const fileExt = file.name.split('.').pop();
        const fileName = `bukti_bayar_${selectedInvoice.nomor_internal.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('arsip-pdf')
          .upload(fileName, file, { upsert: true });

        if (uploadError) throw uploadError;

        const { data: publicData } = supabase.storage
          .from('arsip-pdf')
          .getPublicUrl(fileName);

        fileUrl = publicData?.publicUrl || '';
      }

      await payInvoice(
        selectedInvoice.id,
        fileUrl,
        `Pembayaran Invoice ${selectedInvoice.nomor_internal}`,
        paymentDate
      );
      toast.success('Pembayaran berhasil dikonfirmasi dan saldo kas diperbarui.');

      setSelectedInvoice(null);
      setFile(null);
    } catch (err: any) {
      console.error(err);
      toast.error('Gagal memproses pembayaran: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePayment = async (inv: any) => {
    if (confirm(`Yakin ingin membatalkan status lunas untuk Invoice ${inv.nomor_internal}?`)) {
      try {
        await unpayInvoice(inv.id);
        toast.success(`Status lunas Invoice ${inv.nomor_internal} dibatalkan.`);
      } catch (err: any) {
        toast.error('Gagal membatalkan pembayaran: ' + err.message);
      }
    }
  };

  return (
    <div className="space-y-6 max-w-[1280px] mx-auto pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Bukti Pembayaran
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Konfirmasi pelunasan invoice pelanggan dan otomatis bukukan kas masuk ke jurnal.
        </p>
      </div>

      {documentsError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat daftar tagihan</p>
              <p className="text-xs text-muted-foreground mt-0.5">{documentsError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchDocuments()}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      {documentsLoading && documents.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-border bg-card p-12 flex flex-col items-center justify-center gap-3 text-center"
        >
          <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm font-medium text-muted-foreground">Memuat daftar tagihan invoice...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-card text-card-foreground rounded-xl p-5 sm:p-6 border border-border shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#b45309] dark:text-amber-400" aria-hidden="true" />
                Menunggu Pembayaran
              </h2>
              <span className="bg-[#fef3c7] text-[#92400e] dark:bg-[#78350f] dark:text-[#fde68a] px-2.5 py-1 rounded-lg text-xs font-bold font-mono">
                {unpaidInvoices.length} Tagihan
              </span>
            </div>

            <div className="space-y-3">
              {unpaidInvoices.length === 0 ? (
                <div className="text-center py-10 px-4 border border-dashed border-border rounded-xl">
                  <FileText className="w-10 h-10 mx-auto mb-2 text-muted-foreground" aria-hidden="true" />
                  <p className="text-sm font-medium text-foreground">
                    Tidak ada invoice yang menunggu pembayaran
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 mb-3">
                    Invoice baru yang diterbitkan akan otomatis masuk ke daftar tagihan ini.
                  </p>
                  {role === 'admin' && (
                    <Link
                      href="/invoice"
                      className="inline-flex items-center justify-center min-h-10 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
                    >
                      Buat Invoice Baru
                    </Link>
                  )}
                </div>
              ) : (
                unpaidInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="border border-border p-4 rounded-xl bg-background/50 space-y-3"
                  >
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <h3 className="font-bold text-foreground font-mono text-sm truncate">
                          {inv.nomor_internal}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {inv.clients?.nama_perusahaan || 'Klien tidak diketahui'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-foreground font-mono tabular-nums text-sm">
                          {formatRupiah(inv.grand_total)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {new Date(inv.tanggal_dokumen).toLocaleDateString('id-ID')}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleUploadClick(inv)}
                      className="w-full"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      Unggah Bukti &amp; Tandai Lunas
                    </Button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-card text-card-foreground rounded-xl p-5 sm:p-6 border border-border shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-[#065f46] dark:text-[#6ee7b7]" aria-hidden="true" />
                Riwayat Pelunasan Terbaru
              </h2>
            </div>

            <div className="space-y-3">
              {paidInvoices.length === 0 ? (
                <div className="text-center py-10 px-4 border border-dashed border-border rounded-xl">
                  <p className="text-sm font-medium text-foreground">Belum ada riwayat pelunasan</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Pilih salah satu tagihan di kolom kiri lalu konfirmasi pembayaran untuk mencatat pelunasan.
                  </p>
                </div>
              ) : (
                paidInvoices.slice(0, 10).map((inv) => (
                  <div
                    key={inv.id}
                    className="border border-border p-4 rounded-xl bg-muted/30 space-y-3"
                  >
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <h3 className="font-bold text-foreground text-sm font-mono truncate">
                          {inv.nomor_internal}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {inv.clients?.nama_perusahaan}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-[#065f46] dark:text-[#6ee7b7] text-sm font-mono tabular-nums">
                          {formatRupiah(inv.grand_total)}
                        </div>
                        {inv.bukti_pembayaran_url ? (
                          <a
                            href={inv.bukti_pembayaran_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block text-xs text-primary font-medium hover:underline mt-0.5"
                          >
                            Lihat Bukti Transfer
                          </a>
                        ) : (
                          <span className="block text-xs text-muted-foreground mt-0.5">
                            Tanpa lampiran bukti
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => handleDeletePayment(inv)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Batalkan Status Lunas
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      <Dialog
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedInvoice(null);
            setFile(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">
              Konfirmasi Pelunasan Invoice
            </DialogTitle>
            <DialogDescription>
              Unggah bukti transfer (PDF/JPG/PNG) untuk Invoice{' '}
              <strong className="text-foreground font-mono">{selectedInvoice?.nomor_internal}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label htmlFor="payment-date-input" className="block text-sm font-medium text-foreground">
                Tanggal Pelunasan
              </label>
              <Input
                id="payment-date-input"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="payment-proof-input" className="block text-sm font-medium text-foreground">
                Bukti Transfer (Opsional)
              </label>
              <input
                id="payment-proof-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                ref={fileInputRef}
                onChange={handleFileChange}
              />

              {!file ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-border rounded-xl p-6 flex flex-col items-center justify-center text-center hover:border-primary hover:bg-muted/50 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
                >
                  <Upload className="w-7 h-7 text-muted-foreground mb-2" aria-hidden="true" />
                  <span className="text-sm font-semibold text-foreground">
                    Pilih file bukti transfer
                  </span>
                  <span className="text-xs text-muted-foreground mt-1">
                    Mendukung PDF, JPG, atau PNG
                  </span>
                </button>
              ) : (
                <div className="border border-border rounded-xl p-3.5 flex items-center justify-between bg-muted/40 gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-6 h-6 text-primary shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{file.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {(file.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Hapus file terpilih"
                    onClick={() => setFile(null)}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">
                Bila tidak ada lampiran file, invoice tetap ditandai Sudah Dibayar dan jurnal kas masuk tetap dibukukan.
              </p>
            </div>

            <Button
              type="button"
              onClick={handleSubmitPayment}
              disabled={loading}
              className="w-full font-semibold"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle className="w-4 h-4" aria-hidden="true" />
              )}
              Konfirmasi &amp; Tandai Lunas
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
