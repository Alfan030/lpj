'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useStore } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Loader2,
  FileText,
  Truck,
  Archive,
  Edit3,
  Check,
  X,
  Search,
  ExternalLink,
  Upload,
  Trash2,
  Clock,
  FileCheck2,
  AlertCircle,
  RefreshCw,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { formatRupiah } from '@/utils/format';
import { downloadExcelByDocId, downloadPdfByDocId } from '@/lib/downloadUnifiedPdf';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';

export default function ArsipPage() {
  const router = useRouter();
  const documents = useStore((state) => state.documents);
  const documentsLoading = useStore((state) => state.documentsLoading);
  const documentsError = useStore((state) => state.documentsError);
  const fetchDocuments = useStore((state) => state.fetchDocuments);
  const updateDocument = useStore((state) => state.updateDocument);
  const deleteDocument = useStore((state) => state.deleteDocument);
  const { role } = useAuth();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [newFpNumber, setNewFpNumber] = useState('');
  const [updating, setUpdating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [filterType, setFilterType] = useState('Semua');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('Semua');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  const handleDeleteDoc = async (docId: number, number: string) => {
    if (confirm(`Yakin ingin menghapus dokumen ${number}?`)) {
      setDeletingId(docId);
      try {
        await deleteDocument(docId);
        toast.success(`Dokumen ${number} berhasil dihapus.`);
      } catch {
        toast.error('Gagal menghapus dokumen.');
      } finally {
        setDeletingId(null);
      }
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const filteredDocuments = documents.filter((doc: any) => {
    const q = searchQuery.toLowerCase();
    const nomor = (doc.nomor_internal || '').toLowerCase();
    const klien = (doc.clients?.nama_perusahaan || '').toLowerCase();
    const tipe = (doc.tipe_dokumen || '').toLowerCase();
    const tanggal = doc.tanggal_dokumen
      ? format(new Date(doc.tanggal_dokumen), 'dd MMM yyyy', { locale: id }).toLowerCase()
      : '';
    const matchSearch =
      !searchQuery.trim() ||
      nomor.includes(q) ||
      klien.includes(q) ||
      tipe.includes(q) ||
      tanggal.includes(q);

    const matchType = filterType === 'Semua' || doc.tipe_dokumen === filterType;
    const matchPayment =
      filterPaymentStatus === 'Semua' ||
      (doc.tipe_dokumen === 'Invoice' && (doc.status_pembayaran || 'Belum Dibayar') === filterPaymentStatus);

    let matchDate = true;
    if (startDate && endDate) {
      const docDate = new Date(doc.tanggal_dokumen);
      docDate.setHours(0, 0, 0, 0);
      const sDate = new Date(startDate);
      sDate.setHours(0, 0, 0, 0);
      const eDate = new Date(endDate);
      eDate.setHours(23, 59, 59, 999);
      matchDate = docDate >= sDate && docDate <= eDate;
    }

    return matchSearch && matchType && matchPayment && matchDate;
  });

  const handleEditClick = (doc: any) => {
    setEditingId(doc.id);
    setNewFpNumber(doc.nomor_internal);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setNewFpNumber('');
  };

  const handleDownloadZip = async () => {
    if (!startDate || !endDate) {
      toast.error('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.');
      return;
    }

    const sDate = new Date(startDate);
    const eDate = new Date(endDate);
    const diffTime = Math.abs(eDate.getTime() - sDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays > 31) {
      toast.error('Rentang waktu unduhan ZIP maksimal 31 hari.');
      return;
    }

    const docsToDownload = filteredDocuments;
    if (docsToDownload.length === 0) {
      toast.error('Tidak ada dokumen pada rentang tanggal tersebut.');
      return;
    }

    setIsDownloadingZip(true);
    toast.info(`Memproses ${docsToDownload.length} dokumen ke dalam ZIP...`);

    try {
      const { default: JSZip } = await import('jszip');
      const { saveAs } = await import('file-saver');
      const zip = new JSZip();
      const folderName = `Arsip_${format(sDate, 'dd-MM-yyyy')}_sd_${format(eDate, 'dd-MM-yyyy')}`;
      const folder = zip.folder(folderName);

      for (const doc of docsToDownload) {
        try {
          const response = await fetch(`/api/documents/${doc.id}/pdf`);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const blob = await response.blob();
          const filename = `${doc.nomor_internal.replace(/\//g, '_')}_${doc.tipe_dokumen}.pdf`;
          folder?.file(filename, blob);
        } catch (err) {
          console.error(`Gagal mengunduh PDF ${doc.nomor_internal}:`, err);
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      saveAs(zipBlob, `${folderName}.zip`);
      toast.success('File ZIP arsip berhasil diunduh.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal membuat file ZIP.');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const canManageDocNumber = role === 'admin' || role === 'owner' || role === 'finance';

  const handleSaveFp = async (docId: number) => {
    const cleaned = newFpNumber.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!cleaned) {
      toast.error('Nomor surat tidak boleh kosong.');
      return;
    }

    setUpdating(true);
    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docNumber: cleaned }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `Gagal memperbarui nomor surat (${res.status})`);
      }

      await fetchDocuments();
      toast.success(`Nomor surat diperbarui ke ${json.docNumber || cleaned} (otomatis sinkron ke PDF & Excel).`);
      setEditingId(null);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyimpan nomor surat.');
    } finally {
      setUpdating(false);
    }
  };

  const handleUploadFp = async (docId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUpdating(true);
    try {
      const fileName = `FP-${docId}-${Date.now()}.${file.name.split('.').pop()}`;

      const { supabase } = await import('@/lib/supabase');
      const { error: uploadError } = await supabase.storage
        .from('arsip-pdf')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('arsip-pdf').getPublicUrl(fileName);
      const fileUrl = publicData?.publicUrl;
      if (!fileUrl) throw new Error('Gagal mendapatkan tautan publik berkas.');

      toast.info('Mengekstrak nomor Faktur Pajak dari berkas...', { duration: 5000 });

      const ocrResponse = await fetch('/api/ocr-faktur', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicUrl: fileUrl }),
      });

      if (!ocrResponse.ok) {
        const errData = await ocrResponse.json().catch(() => ({}));
        throw new Error(errData.error || 'Gagal membaca teks Faktur Pajak.');
      }
      const ocrData = await ocrResponse.json();
      const nomorFaktur = ocrData.data?.nomor;

      if (!nomorFaktur) {
        toast.error('Nomor Faktur Pajak tidak ditemukan pada berkas.');
        return;
      }

      const patchRes = await fetch(`/api/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docNumber: nomorFaktur }),
      });
      if (!patchRes.ok) {
        const pErr = await patchRes.json().catch(() => ({}));
        throw new Error(pErr?.error || 'Gagal menyinkronkan nomor Faktur Pajak.');
      }
      await updateDocument(docId, { faktur_pajak_url: fileUrl });
      await fetchDocuments();
      toast.success(`Nomor Faktur Pajak terekam: ${nomorFaktur}`);
      setEditingId(null);
    } catch (err: any) {
      toast.error('Gagal memproses berkas: ' + err.message);
    } finally {
      setUpdating(false);
      if (e.target) e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Arsip Dokumen
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Riwayat seluruh Invoice, Surat Jalan, dan Surat Penawaran yang telah diterbitkan.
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
              <p className="text-sm font-semibold text-foreground">Gagal memuat arsip dokumen</p>
              <p className="text-xs text-muted-foreground mt-0.5">{documentsError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchDocuments()}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      <section className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Archive className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
            <h2 className="font-bold text-lg text-foreground">Daftar Dokumen Terbit</h2>
          </div>
          <div className="relative w-full sm:w-80">
            <label htmlFor="search-arsip" className="sr-only">
              Cari nomor, klien, tipe, atau tanggal
            </label>
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="search-arsip"
              type="search"
              placeholder="Cari nomor, klien, tipe, atau tanggal..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-muted/40 border-b border-border flex flex-wrap gap-4 items-end">
          <div className="flex flex-col gap-1.5 w-full sm:w-auto">
            <label htmlFor="filter-tipe-arsip" className="text-xs font-semibold text-muted-foreground">
              Tipe Dokumen
            </label>
            <select
              id="filter-tipe-arsip"
              className="min-h-11 sm:min-h-10 px-3 rounded-lg border border-input text-sm bg-card text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="Semua">Semua Tipe</option>
              <option value="Invoice">Invoice</option>
              <option value="Surat Jalan">Surat Jalan</option>
              <option value="Surat Penawaran">Surat Penawaran</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5 w-full sm:w-auto">
            <label htmlFor="filter-payment-arsip" className="text-xs font-semibold text-muted-foreground">
              Status Bayar
            </label>
            <select
              id="filter-payment-arsip"
              className="flex min-h-11 sm:min-h-10 w-full sm:w-44 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              value={filterPaymentStatus}
              onChange={(e) => setFilterPaymentStatus(e.target.value)}
            >
              <option value="Semua">Semua Status</option>
              <option value="Belum Dibayar">Belum Dibayar</option>
              <option value="Sudah Dibayar">Sudah Dibayar</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5 w-full sm:w-44">
            <label htmlFor="arsip-start-date" className="text-xs font-semibold text-muted-foreground">
              Dari Tanggal
            </label>
            <Input
              id="arsip-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 w-full sm:w-44">
            <label htmlFor="arsip-end-date" className="text-xs font-semibold text-muted-foreground">
              Sampai Tanggal
            </label>
            <Input
              id="arsip-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-auto sm:ml-auto">
            <Button
              type="button"
              onClick={handleDownloadZip}
              disabled={isDownloadingZip || filteredDocuments.length === 0}
              className="w-full sm:w-auto font-semibold whitespace-nowrap"
            >
              {isDownloadingZip ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Archive className="w-4 h-4" aria-hidden="true" />
              )}
              Unduh Arsip ZIP
            </Button>
          </div>
        </div>

        {documentsLoading ? (
          <div role="status" className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="w-7 h-7 animate-spin text-primary mb-3" aria-hidden="true" />
            <p className="text-sm">Memuat arsip dokumen...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="w-[120px]">Tanggal</TableHead>
                  <TableHead>Nomor Dokumen / FP</TableHead>
                  <TableHead>Tipe</TableHead>
                  <TableHead>Status Bayar</TableHead>
                  <TableHead>Klien</TableHead>
                  <TableHead className="text-right">Total Tagihan</TableHead>
                  <TableHead className="text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredDocuments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center">
                      <p className="text-sm font-medium text-foreground">
                        {searchQuery.trim() || filterType !== 'Semua' || (startDate && endDate)
                          ? 'Tidak ada dokumen yang cocok dengan filter pencarian'
                          : 'Belum ada dokumen yang tersimpan di arsip'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {searchQuery.trim() || filterType !== 'Semua' || (startDate && endDate)
                          ? 'Ubah kata kunci atau rentang tanggal untuk melihat dokumen lainnya.'
                          : 'Terbitkan Invoice, Surat Jalan, atau Surat Penawaran terlebih dahulu.'}
                      </p>
                      {!searchQuery.trim() && filterType === 'Semua' && role === 'admin' && (
                        <div className="mt-3">
                          <Link
                            href="/invoice"
                            className="inline-flex items-center justify-center min-h-10 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
                          >
                            Buat Invoice Pertama
                          </Link>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredDocuments.map((doc: any) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium whitespace-nowrap text-muted-foreground">
                        {format(new Date(doc.tanggal_dokumen), 'dd MMM yyyy', { locale: id })}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground font-mono">
                        {editingId === doc.id ? (
                          <div className="flex items-center gap-1.5">
                            <Input
                              aria-label="Edit Nomor Surat"
                              value={newFpNumber}
                              onChange={(e) => setNewFpNumber(e.target.value)}
                              className="w-44 text-xs font-mono uppercase"
                              placeholder="Nomor Surat..."
                              disabled={updating}
                            />
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label="Simpan Nomor Surat"
                              onClick={() => handleSaveFp(doc.id)}
                              disabled={updating}
                            >
                              {updating ? (
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="w-4 h-4 text-primary" aria-hidden="true" />
                              )}
                            </Button>
                            {doc.tipe_dokumen === 'Invoice' && (
                              <label
                                htmlFor={`fp-upload-${doc.id}`}
                                className="inline-flex items-center justify-center size-11 sm:size-9 rounded-lg hover:bg-muted text-foreground focus-within:ring-2 focus-within:ring-ring"
                                title="Unggah berkas Faktur Pajak untuk OCR"
                              >
                                <span className="sr-only">Unggah berkas Faktur Pajak</span>
                                <Upload className="w-4 h-4" aria-hidden="true" />
                                <input
                                  id={`fp-upload-${doc.id}`}
                                  type="file"
                                  accept="image/*,application/pdf"
                                  className="sr-only"
                                  onChange={(e) => handleUploadFp(doc.id, e)}
                                  disabled={updating}
                                />
                              </label>
                            )}
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label="Batalkan edit Nomor Surat"
                              onClick={handleCancelEdit}
                              disabled={updating}
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span>{doc.nomor_internal}</span>
                            {canManageDocNumber && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                title="Edit Nomor Surat"
                                aria-label={`Edit nomor surat ${doc.nomor_internal}`}
                                onClick={() => handleEditClick(doc)}
                              >
                                <Edit3 className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-muted text-foreground border border-border">
                          {doc.tipe_dokumen === 'Invoice' ? (
                            <FileText className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          ) : doc.tipe_dokumen === 'Surat Penawaran' ? (
                            <FileCheck2 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          ) : (
                            <Truck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          )}
                          {doc.tipe_dokumen}
                        </span>
                      </TableCell>
                      <TableCell>
                        {doc.tipe_dokumen === 'Invoice' ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                              doc.status_pembayaran === 'Sudah Dibayar'
                                ? 'bg-[#d1fae5] text-[#065f46] dark:bg-[#064e3b] dark:text-[#6ee7b7]'
                                : 'bg-[#fef3c7] text-[#92400e] dark:bg-[#78350f] dark:text-[#fde68a]'
                            }`}
                          >
                            {doc.status_pembayaran === 'Sudah Dibayar' ? (
                              <Check className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Clock className="w-3 h-3" aria-hidden="true" />
                            )}
                            {doc.status_pembayaran || 'Belum Dibayar'}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-foreground">
                        {doc.clients?.nama_perusahaan || '-'}
                      </TableCell>
                      <TableCell className="text-right font-bold text-foreground font-mono tabular-nums">
                        {doc.tipe_dokumen === 'Invoice' || doc.tipe_dokumen === 'Surat Penawaran'
                          ? formatRupiah(doc.grand_total)
                          : '-'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={async () => {
                              try {
                                toast.info(`Menyiapkan PDF ${doc.nomor_internal}...`);
                                await downloadPdfByDocId(
                                  doc.id,
                                  `${doc.nomor_internal.replace(/\//g, '-')}.pdf`
                                );
                              } catch (err: any) {
                                toast.error(err?.message || 'Gagal mengunduh PDF.');
                              }
                            }}
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" /> PDF
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={async () => {
                              try {
                                toast.info(`Menyiapkan Excel ${doc.nomor_internal}...`);
                                await downloadExcelByDocId(
                                  doc.id,
                                  `${doc.nomor_internal.replace(/\//g, '-')}.xlsx`
                                );
                              } catch (err: any) {
                                toast.error(err?.message || 'Gagal mengunduh Excel.');
                              }
                            }}
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" /> Excel
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => window.open(`/cetak/${doc.id}`, '_blank')}
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Cetak
                          </Button>
                          {doc.tipe_dokumen !== 'Surat Jalan' && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => router.push(`/surat-jalan?copyFrom=${doc.id}`)}
                            >
                              <Truck className="w-3.5 h-3.5" aria-hidden="true" /> Buat SJ
                            </Button>
                          )}
                          {doc.tipe_dokumen !== 'Invoice' && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => router.push(`/invoice?copyFrom=${doc.id}`)}
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" /> Buat INV
                            </Button>
                          )}
                          {doc.faktur_pajak_url && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => window.open(doc.faktur_pajak_url, '_blank')}
                            >
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> FP
                            </Button>
                          )}
                          {canManageDocNumber && editingId !== doc.id && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => handleEditClick(doc)}
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" /> Edit No
                            </Button>
                          )}
                          {(role === 'admin' || role === 'finance') && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="text-destructive hover:text-destructive"
                              onClick={() => handleDeleteDoc(doc.id, doc.nomor_internal)}
                              disabled={deletingId === doc.id}
                            >
                              {deletingId === doc.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              Hapus
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
