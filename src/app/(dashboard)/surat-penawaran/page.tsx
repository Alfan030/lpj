'use client';

import { useState, useEffect } from 'react';
import { useStore, Client } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ClientSelector } from '@/components/forms/ClientSelector';
import { DynamicInvoiceTable, InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { SuratPenawaranA4Template } from '@/components/templates/SuratPenawaranA4Template';
import { AutoScalePreview } from '@/components/AutoScalePreview';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { Download, Save, Loader2, Printer, FileCheck2, Eye, Edit3 } from 'lucide-react';
import { toast } from 'sonner';

export default function SuratPenawaranPage() {
  const kopUrl = useStore((state) => state.kopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const fetchClients = useStore((state) => state.fetchClients);
  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const saveDocument = useStore((state) => state.saveDocument);
  const getNextDocumentNumber = useStore((state) => state.getNextDocumentNumber);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [suratNo, setSuratNo] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [lampiran, setLampiran] = useState('');
  const [hal, setHal] = useState('');
  const [syaratPenyerahan, setSyaratPenyerahan] = useState('');
  const [waktuPengiriman, setWaktuPengiriman] = useState('');
  const [offerValidity, setOfferValidity] = useState('');
  const [pembayaran, setPembayaran] = useState('');
  const [ppnRate, setPpnRate] = useState<number>(11);

  const [pengirim] = useState('M. Soleh');
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [items, setItems] = useState<InvoiceItem[]>([
    { id: '1', nama: '', qty: 1, satuan: 'Rol', harga: 0, diskon: 0 },
  ]);
  const [showPreview, setShowPreview] = useState(true);
  const [activeViewTab, setActiveViewTab] = useState<'editor' | 'preview'>('editor');

  useEffect(() => {
    setMounted(true);
    fetchClients();
    fetchCompanySettings();
    getNextDocumentNumber('Surat Penawaran').then(setSuratNo);
  }, [fetchClients, fetchCompanySettings, getNextDocumentNumber]);

  useEffect(() => {
    if (selectedClient) {
      getNextDocumentNumber('Surat Penawaran', selectedClient.nama).then(setSuratNo);
    }
  }, [selectedClient, getNextDocumentNumber]);

  if (!mounted) return null;

  const calc = calculateInvoice({
    items: items.map((i) => ({
      description: i.nama,
      qty: i.qty,
      unitPrice: i.harga,
      itemDiscount: i.diskon,
      isLuxuryGoods: ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
  });

  const handleSaveToBackend = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }
    if (items.length === 0 || !items.some((i) => i.nama.trim())) {
      toast.error('Tambahkan minimal 1 item barang penawaran.');
      return;
    }

    setSaving(true);
    let fileUrl = null;

    try {
      const element = document.getElementById('surat-penawaran-a4-template');
      if (element) {
        toast.info('Mengarsipkan berkas PDF Surat Penawaran...');
        const { toJpeg } = await import('html-to-image');
        const jspdfModule = await import('jspdf');
        const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default;

        const dataUrl = await toJpeg(element, {
          quality: 0.85,
          backgroundColor: '#ffffff',
          pixelRatio: 1.5,
        });
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = element.offsetWidth;
        const imgHeight = element.offsetHeight;
        const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
        const imgX = (pdfWidth - imgWidth * ratio) / 2;

        pdf.addImage(dataUrl, 'JPEG', imgX, 0, imgWidth * ratio, imgHeight * ratio);
        const pdfBlob = pdf.output('blob');

        const fileName = `SuratPenawaran-${suratNo.replace(/\//g, '_')}-${Date.now()}.pdf`;
        const { supabase } = await import('@/lib/supabase');

        const { error: uploadError } = await supabase.storage
          .from('arsip-pdf')
          .upload(fileName, pdfBlob, { contentType: 'application/pdf', upsert: true });

        if (uploadError) {
          console.error('Upload PDF Error:', uploadError);
          toast.error('Gagal mengunggah PDF, menyimpan catatan tanpa lampiran...');
        } else {
          const { data: publicData } = supabase.storage.from('arsip-pdf').getPublicUrl(fileName);
          fileUrl = publicData?.publicUrl || null;
        }
      }

      await saveDocument({
        nomor_internal: suratNo,
        tanggal_dokumen: date,
        tipe_dokumen: 'Surat Penawaran',
        client_id: selectedClient.id,
        dpp_amount: calc.dppKomersial,
        ppn_rate: ppnRate,
        ppn_amount: calc.ppnAmount,
        grand_total: calc.grandTotal,
        file_url: fileUrl,
        metadata: {
          lampiran,
          hal,
          syaratPenyerahan,
          waktuPengiriman,
          offerValidity,
          pembayaran,
          ppnRate,
        },
        items: items
          .filter((i) => i.nama.trim())
          .map((i) => ({
            nama: i.nama,
            qty: i.qty,
            satuan: i.satuan || 'Pcs',
            harga: i.harga || 0,
            diskon: i.diskon || 0,
          })),
      });
      toast.success('Surat Penawaran dan arsip PDF berhasil disimpan.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal menyimpan surat penawaran ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    const element = document.getElementById('surat-penawaran-a4-template');
    if (!element) return;

    toast.info('Menyiapkan berkas PDF Surat Penawaran...');

    try {
      const { toJpeg } = await import('html-to-image');
      const jspdfModule = await import('jspdf');
      const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default;

      const dataUrl = await toJpeg(element, {
        quality: 0.85,
        backgroundColor: '#ffffff',
        pixelRatio: 1.5,
      });

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const imgWidth = element.offsetWidth;
      const imgHeight = element.offsetHeight;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;

      pdf.addImage(dataUrl, 'JPEG', imgX, 0, imgWidth * ratio, imgHeight * ratio);
      pdf.save(`SuratPenawaran-${suratNo.replace(/\//g, '_')}.pdf`);

      toast.success('Berkas PDF Surat Penawaran berhasil diunduh.');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Gagal membuat PDF: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handlePrint = () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    const element = document.getElementById('surat-penawaran-a4-template');
    if (!element) return;

    const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((el) => el.outerHTML)
      .join('\n');

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Jendela cetak diblokir oleh browser. Izinkan pop-up lalu coba lagi.');
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="id"><head><title>SuratPenawaran-${suratNo}</title>
      <base href="${window.location.origin}" />
      ${stylesheets}
      <style>
        @media print {
          @page { size: A4 portrait; margin: 0; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      </style>
      </head><body>${element.outerHTML}</body></html>
    `);
    printWindow.document.close();
    setTimeout(() => {
      printWindow.print();
    }, 600);
  };

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Buat Surat Penawaran
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Susun surat penawaran harga (SPH) dengan kalkulasi PPN dinamis beserta ketentuan pengiriman.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowPreview(!showPreview)}
            className="hidden 2xl:inline-flex"
          >
            {showPreview ? 'Sembunyikan Pratinjau' : 'Tampilkan Pratinjau'}
          </Button>
          <Button type="button" onClick={handleSaveToBackend} variant="outline" disabled={saving}>
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            Simpan ke Arsip
          </Button>
          <Button type="button" onClick={handlePrint} variant="outline">
            <Printer className="w-4 h-4" aria-hidden="true" /> Cetak
          </Button>
          <Button type="button" onClick={handleDownloadPDF}>
            <Download className="w-4 h-4" aria-hidden="true" /> Unduh PDF
          </Button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Mode tampilan editor atau pratinjau"
        className="flex 2xl:hidden bg-card rounded-xl p-1.5 gap-1.5 border border-border shadow-xs w-full sm:w-fit"
      >
        <Button
          type="button"
          role="tab"
          aria-selected={activeViewTab === 'editor'}
          variant={activeViewTab === 'editor' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveViewTab('editor')}
        >
          <Edit3 className="w-4 h-4" aria-hidden="true" /> Editor Formulir
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeViewTab === 'preview'}
          variant={activeViewTab === 'preview' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveViewTab('preview')}
        >
          <Eye className="w-4 h-4" aria-hidden="true" /> Pratinjau Dokumen A4
        </Button>
      </div>

      <div className={`grid grid-cols-1 ${showPreview ? '2xl:grid-cols-2' : '2xl:grid-cols-1'} gap-6`}>
        <section
          className={`space-y-6 bg-card text-card-foreground p-5 sm:p-6 rounded-xl border border-border shadow-xs ${
            activeViewTab === 'preview' ? 'hidden 2xl:block' : 'block'
          }`}
        >
          <div className="flex items-center gap-2.5 border-b border-border pb-3">
            <FileCheck2 className="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 className="font-bold text-lg text-foreground">Informasi Surat Penawaran</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sph-no" className="block text-sm font-medium text-foreground">
                Nomor Surat
              </label>
              <Input
                id="sph-no"
                value={suratNo}
                onChange={(e) => setSuratNo(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-date" className="block text-sm font-medium text-foreground">
                Tanggal Surat
              </label>
              <Input
                id="sph-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sph-client" className="block text-sm font-medium text-foreground">
                Klien Tujuan
              </label>
              <ClientSelector
                id="sph-client"
                value={selectedClient ? String(selectedClient.id) : undefined}
                onChange={setSelectedClient}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-lampiran" className="block text-sm font-medium text-foreground">
                Lampiran
              </label>
              <Input
                id="sph-lampiran"
                placeholder="Misal: 1 Lembar"
                value={lampiran}
                onChange={(e) => setLampiran(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-hal" className="block text-sm font-medium text-foreground">
                Perihal
              </label>
              <Input
                id="sph-hal"
                placeholder="Misal: Penawaran Harga"
                value={hal}
                onChange={(e) => setHal(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sph-penyerahan" className="block text-sm font-medium text-foreground">
                Syarat Penyerahan Barang
              </label>
              <Input
                id="sph-penyerahan"
                placeholder="Misal: Franco gudang penerima"
                value={syaratPenyerahan}
                onChange={(e) => setSyaratPenyerahan(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sph-waktu" className="block text-sm font-medium text-foreground">
                Waktu Pengiriman Barang
              </label>
              <Input
                id="sph-waktu"
                placeholder="Misal: 2 sampai 4 minggu setelah PO terbit"
                value={waktuPengiriman}
                onChange={(e) => setWaktuPengiriman(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-validity" className="block text-sm font-medium text-foreground">
                Masa Berlaku Penawaran
              </label>
              <Input
                id="sph-validity"
                placeholder="Misal: 4 Minggu"
                value={offerValidity}
                onChange={(e) => setOfferValidity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-pembayaran" className="block text-sm font-medium text-foreground">
                Termin Pembayaran
              </label>
              <Input
                id="sph-pembayaran"
                placeholder="Misal: 30 Hari setelah barang diterima"
                value={pembayaran}
                onChange={(e) => setPembayaran(e.target.value)}
              />
            </div>
          </div>

          <div className="pt-2">
            <h2 className="font-bold text-base text-foreground border-b border-border pb-3 mb-4">
              Daftar Barang yang Ditawarkan
            </h2>
            <DynamicInvoiceTable
              items={items}
              onChange={setItems}
              ppnRate={ppnRate}
              onPpnRateChange={setPpnRate}
            />
          </div>
        </section>

        <section
          aria-label="Pratinjau cetakan Surat Penawaran"
          className={`bg-muted p-4 sm:p-6 rounded-xl overflow-hidden border border-border ${
            !showPreview ? '2xl:hidden' : ''
          } ${activeViewTab === 'editor' ? 'hidden 2xl:block' : 'block'}`}
        >
          <AutoScalePreview documentWidthPx={794} documentHeightPx={1123}>
            <div className="shadow-md ring-1 ring-black/10">
              <SuratPenawaranA4Template
                client={selectedClient}
                items={items}
                suratNo={suratNo}
                date={date && !isNaN(new Date(date).getTime()) ? new Date(date) : new Date()}
                kopUrl={kopUrl}
                pengirim={pengirim}
                ppnRate={ppnRate}
                lampiran={lampiran}
                hal={hal}
                syaratPenyerahan={syaratPenyerahan}
                waktuPengiriman={waktuPengiriman}
                offerValidity={offerValidity}
                pembayaran={pembayaran}
                ttdUrl={ttdUrl}
              />
            </div>
          </AutoScalePreview>
        </section>
      </div>
    </div>
  );
}
