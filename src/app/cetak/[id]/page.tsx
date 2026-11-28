'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { InvoiceA4Template } from '@/components/templates/InvoiceA4Template';
import { SuratJalanA4Template } from '@/components/templates/SuratJalanA4Template';
import { SuratPenawaranA4Template } from '@/components/templates/SuratPenawaranA4Template';
import { Loader2, Printer, ArrowLeft, AlertCircle, Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useStore } from '@/store/useStore';
import { downloadExcelByDocId, downloadPdfByDocId } from '@/lib/downloadUnifiedPdf';
import { toast } from 'sonner';

export default function CetakPage() {
  const { id } = useParams();
  const [doc, setDoc] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [client, setClient] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const kopUrl = useStore((state) => state.kopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const fetchKopUrl = useStore((state) => state.fetchKopUrl);
  const fetchTtdUrl = useStore((state) => state.fetchTtdUrl);

  useEffect(() => {
    fetchKopUrl();
    fetchTtdUrl();
  }, [fetchKopUrl, fetchTtdUrl]);

  useEffect(() => {
    async function fetchData() {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const { data: document, error: docErr } = await supabase
          .from('documents')
          .select('*')
          .eq('id', Number(id))
          .single();

        if (docErr || !document) {
          setError('Dokumen tidak ditemukan atau telah dihapus.');
          return;
        }
        setDoc(document);

        const { data: clientData } = await supabase
          .from('clients')
          .select('*')
          .eq('id', document.client_id)
          .single();

        if (clientData) {
          setClient({
            id: clientData.id,
            nama: clientData.nama_perusahaan,
            npwp: clientData.npwp || '',
            alamat: clientData.alamat_lengkap || '',
          });
        }

        const { data: itemsData } = await supabase
          .from('document_items')
          .select('*')
          .eq('document_id', document.id);
        setItems(itemsData || []);
      } catch (err: any) {
        console.error('Error fetching document for print', err);
        setError(err?.message || 'Gagal memuat dokumen cetakan.');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id]);

  if (loading) {
    return (
      <div role="status" className="flex min-h-screen w-full flex-col items-center justify-center gap-3 bg-background text-foreground">
        <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Menyiapkan pratinjau dokumen cetak...</p>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <main id="main-content" className="min-h-screen w-full flex flex-col items-center justify-center p-6 bg-background text-foreground">
        <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-destructive mx-auto" aria-hidden="true" />
          <h1 className="text-lg font-bold">{error || 'Dokumen tidak ditemukan'}</h1>
          <Link
            href="/arsip"
            className="inline-flex items-center justify-center min-h-10 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
          >
            Kembali ke Arsip
          </Link>
        </div>
      </main>
    );
  }

  const mappedItems = items.map((item, index) => ({
    id: String(item.id || index),
    nama: item.nama_barang_jasa,
    qty: Number(item.qty),
    satuan: item.satuan,
    harga: Number(item.harga_satuan) || 0,
    diskon: Number(item.diskon_item) || 0,
    keterangan: item.keterangan || '',
  }));

  const meta = doc.metadata || {};

  return (
    <div className="bg-muted min-h-screen w-full pb-12">
      <header className="print:hidden flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4 bg-card border-b border-border sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <Link
            href="/arsip"
            className="inline-flex items-center min-h-10 px-3 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" /> Arsip
          </Link>
          <h1 className="text-sm sm:text-base font-bold text-foreground font-mono">
            {doc.tipe_dokumen} &bull; {doc.nomor_internal}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                toast.info('Menyiapkan berkas Excel...');
                await downloadExcelByDocId(
                  doc.id,
                  `${doc.nomor_internal.replace(/\//g, '-')}.xlsx`
                );
              } catch (err: any) {
                toast.error(err?.message || 'Gagal mengunduh Excel.');
              }
            }}
            className="font-semibold"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" aria-hidden="true" /> Unduh Excel (.xlsx)
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                toast.info('Menyiapkan berkas PDF...');
                await downloadPdfByDocId(
                  doc.id,
                  `${doc.nomor_internal.replace(/\//g, '-')}.pdf`
                );
              } catch (err: any) {
                toast.error(err?.message || 'Gagal mengunduh PDF.');
              }
            }}
            className="font-semibold"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Unduh PDF
          </Button>
          <Button type="button" onClick={() => window.print()} className="font-semibold">
            <Printer className="w-4 h-4" aria-hidden="true" /> Cetak Browser
          </Button>
        </div>
      </header>

      <main id="main-content" className="pt-6 sm:pt-8 overflow-x-auto px-4">
        {doc.tipe_dokumen === 'Invoice' ? (
          <InvoiceA4Template
            client={client}
            items={mappedItems}
            ppnRate={doc.ppn_rate}
            invoiceNo={doc.nomor_internal}
            poNumber={doc.po_number || ''}
            poDate={doc.po_date}
            date={new Date(doc.tanggal_dokumen)}
            kopUrl={kopUrl}
            ttdUrl={ttdUrl}
          />
        ) : doc.tipe_dokumen === 'Surat Penawaran' ? (
          <SuratPenawaranA4Template
            client={client}
            items={mappedItems}
            suratNo={doc.nomor_internal}
            date={new Date(doc.tanggal_dokumen)}
            kopUrl={kopUrl}
            ttdUrl={ttdUrl}
            pengirim="M. SOLEH"
            lampiran={meta.lampiran}
            hal={meta.hal}
            syaratPenyerahan={meta.syaratPenyerahan}
            waktuPengiriman={meta.waktuPengiriman}
            offerValidity={meta.offerValidity}
            pembayaran={meta.pembayaran}
          />
        ) : (
          <SuratJalanA4Template
            client={client}
            items={mappedItems}
            suratNo={doc.nomor_internal}
            poNumber={doc.po_number || ''}
            poDate={doc.po_date}
            date={new Date(doc.tanggal_dokumen)}
            kopUrl={kopUrl}
            ttdUrl={ttdUrl}
            pengirim="M. SOLEH"
            penerima={client?.nama || ''}
          />
        )}
      </main>
    </div>
  );
}
