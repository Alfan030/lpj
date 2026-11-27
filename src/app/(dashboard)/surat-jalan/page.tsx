'use client';

import { useState, useEffect } from 'react';
import { useStore, Client } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ClientSelector } from '@/components/forms/ClientSelector';
import { SuratJalanTable, SuratJalanItem } from '@/components/forms/SuratJalanTable';
import { SuratJalanA4Template } from '@/components/templates/SuratJalanA4Template';
import { AutoScalePreview } from '@/components/AutoScalePreview';
import { Download, Truck, Save, Loader2, Printer, FileText, Eye, Edit3 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

export default function SuratJalanPage() {
  const kopUrl = useStore((state) => state.kopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const fetchClients = useStore((state) => state.fetchClients);
  const fetchProducts = useStore((state) => state.fetchProducts);
  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const saveDocument = useStore((state) => state.saveDocument);
  const getNextDocumentNumber = useStore((state) => state.getNextDocumentNumber);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [suratNo, setSuratNo] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [pengirim] = useState('M. Soleh');
  const [penerima, setPenerima] = useState('');
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [items, setItems] = useState<SuratJalanItem[]>([
    { id: '1', nama: '', qty: 1, satuan: 'Pcs', keterangan: '' },
  ]);
  const [showPreview, setShowPreview] = useState(true);
  const [activeViewTab, setActiveViewTab] = useState<'editor' | 'preview'>('editor');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
    fetchClients();
    fetchProducts();
    fetchCompanySettings();
    getNextDocumentNumber('Surat Jalan').then(setSuratNo);

    async function fetchInvoices() {
      const { data: invoiceData } = await supabase
        .from('documents')
        .select('id, nomor_internal, client_id, po_number, po_date, items:document_items(*), client:clients(*)')
        .eq('tipe_dokumen', 'Invoice')
        .order('created_at', { ascending: false });

      const { data: sjData } = await supabase
        .from('documents')
        .select('related_invoice_id')
        .eq('tipe_dokumen', 'Surat Jalan')
        .not('related_invoice_id', 'is', null);

      if (invoiceData) {
        const usedInvoiceIds = new Set(sjData?.map((sj) => String(sj.related_invoice_id)) || []);
        const availableInvoices = invoiceData.filter((inv) => !usedInvoiceIds.has(String(inv.id)));
        setInvoices(availableInvoices);
      }
    }
    fetchInvoices();
  }, [fetchClients, fetchProducts, fetchCompanySettings, getNextDocumentNumber]);

  useEffect(() => {
    if (selectedClient) {
      getNextDocumentNumber('Surat Jalan', selectedClient.nama).then(setSuratNo);
    }
  }, [selectedClient, getNextDocumentNumber]);

  if (!mounted) return null;

  const handleSaveToBackend = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }
    if (items.length === 0 || !items.some((i) => i.nama.trim())) {
      toast.error('Tambahkan minimal 1 item barang.');
      return;
    }

    setSaving(true);
    let fileUrl = null;

    try {
      const element = document.getElementById('surat-jalan-a4-template');
      if (element) {
        toast.info('Mengarsipkan berkas PDF Surat Jalan...');
        const { toJpeg } = await import('html-to-image');
        const jspdfModule = await import('jspdf');
        const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default;

        const dataUrl = await toJpeg(element, {
          quality: 0.85,
          backgroundColor: '#ffffff',
          pixelRatio: 1.5,
        });
        const pdf = new jsPDF('l', 'mm', [240, 140]);
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = element.offsetWidth;
        const imgHeight = element.offsetHeight;
        const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
        const imgX = (pdfWidth - imgWidth * ratio) / 2;

        pdf.addImage(dataUrl, 'JPEG', imgX, 0, imgWidth * ratio, imgHeight * ratio);
        const pdfBlob = pdf.output('blob');

        const fileName = `SuratJalan-${suratNo.replace(/\//g, '_')}-${Date.now()}.pdf`;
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
        tipe_dokumen: 'Surat Jalan',
        po_number: poNumber || null,
        po_date: poDate || null,
        client_id: selectedClient.id,
        dpp_amount: 0,
        ppn_rate: 0,
        ppn_amount: 0,
        grand_total: 0,
        file_url: fileUrl,
        related_invoice_id: selectedInvoiceId,
        items: items
          .filter((i) => i.nama.trim())
          .map((i) => ({
            nama: i.nama,
            qty: i.qty,
            satuan: i.satuan || 'Pcs',
            keterangan: i.keterangan || null,
            harga: 0,
            diskon: 0,
          })),
      });
      toast.success('Surat Jalan disimpan dan stok barang otomatis diperbarui.');
      setSelectedInvoiceId(null);

      const { data: invoiceData } = await supabase
        .from('documents')
        .select('id, nomor_internal, client_id, po_number, po_date, items:document_items(*), client:clients(*)')
        .eq('tipe_dokumen', 'Invoice')
        .order('created_at', { ascending: false });
      const { data: sjData } = await supabase
        .from('documents')
        .select('related_invoice_id')
        .eq('tipe_dokumen', 'Surat Jalan')
        .not('related_invoice_id', 'is', null);
      if (invoiceData) {
        const usedInvoiceIds = new Set(sjData?.map((sj) => String(sj.related_invoice_id)) || []);
        setInvoices(invoiceData.filter((inv) => !usedInvoiceIds.has(String(inv.id))));
      }
    } catch (err) {
      console.error(err);
      toast.error('Gagal menyimpan surat jalan ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    const element = document.getElementById('surat-jalan-a4-template');
    if (!element) return;

    toast.info('Menyiapkan berkas PDF Surat Jalan...');

    try {
      const { toJpeg } = await import('html-to-image');
      const jspdfModule = await import('jspdf');
      const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default;

      const dataUrl = await toJpeg(element, {
        quality: 0.85,
        backgroundColor: '#ffffff',
        pixelRatio: 1.5,
      });

      const pdf = new jsPDF('l', 'mm', [240, 140]);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const imgWidth = element.offsetWidth;
      const imgHeight = element.offsetHeight;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;

      pdf.addImage(dataUrl, 'JPEG', imgX, 0, imgWidth * ratio, imgHeight * ratio);
      pdf.save(`SuratJalan-${suratNo.replace(/\//g, '_')}.pdf`);

      toast.success('Berkas PDF Surat Jalan berhasil diunduh.');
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

    const element = document.getElementById('surat-jalan-a4-template');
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
      <html lang="id"><head><title>SuratJalan-${suratNo}</title>
      <base href="${window.location.origin}" />
      ${stylesheets}
      <style>
        @media print {
          @page { size: 240mm 140mm landscape; margin: 0; }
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
            Buat Surat Jalan
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Dokumen pengantar pengiriman barang ukuran continuous form (240x140mm).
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

      {/* Mode Tab Editor / Pratinjau pada layar < 1440px */}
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
          <Eye className="w-4 h-4" aria-hidden="true" /> Pratinjau Continuous Form
        </Button>
      </div>

      <div className={`grid grid-cols-1 ${showPreview ? '2xl:grid-cols-2' : '2xl:grid-cols-1'} gap-6`}>
        <section
          className={`space-y-6 bg-card text-card-foreground p-5 sm:p-6 rounded-xl border border-border shadow-xs ${
            activeViewTab === 'preview' ? 'hidden 2xl:block' : 'block'
          }`}
        >
          <div className="flex items-center gap-2.5 border-b border-border pb-3">
            <Truck className="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 className="font-bold text-lg text-foreground">Informasi Pengiriman</h2>
          </div>

          <div className="space-y-2 border border-border bg-muted/40 p-4 rounded-xl">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" aria-hidden="true" />
              <label htmlFor="sj-autofill" className="text-sm font-semibold text-foreground">
                Isi Otomatis dari Invoice (Opsional)
              </label>
            </div>
            <select
              id="sj-autofill"
              className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              value={selectedInvoiceId ? String(selectedInvoiceId) : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  setSelectedInvoiceId(null);
                  return;
                }
                const inv = invoices.find((i) => String(i.id) === val);
                if (inv) {
                  setSelectedInvoiceId(inv.id);
                  if (inv.client) {
                    setSelectedClient({
                      id: inv.client.id,
                      nama: inv.client.nama_perusahaan || inv.client.nama,
                      npwp: inv.client.npwp || '',
                      alamat: inv.client.alamat_lengkap || inv.client.alamat || '',
                    });
                  }
                  if (inv.po_number) setPoNumber(inv.po_number);
                  if (inv.po_date) setPoDate(inv.po_date);

                  if (inv.items && inv.items.length > 0) {
                    setItems(
                      inv.items.map((i: any) => ({
                        id: Math.random().toString(36).slice(2, 11),
                        nama: i.nama_barang_jasa || i.nama || '',
                        qty: i.qty,
                        satuan: i.satuan || 'Pcs',
                        keterangan: i.keterangan || '',
                      }))
                    );
                  }
                  toast.success(`Data pengiriman dimuat dari Invoice ${inv.nomor_internal}.`);
                }
              }}
            >
              <option value="">Pilih invoice yang belum memiliki Surat Jalan...</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.nomor_internal} - {inv.client?.nama_perusahaan || inv.client?.nama || 'Tanpa Klien'}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Memilih invoice akan mengisi tujuan klien, nomor PO, dan daftar barang secara otomatis.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sj-no" className="block text-sm font-medium text-foreground">
                Nomor Surat Jalan
              </label>
              <Input
                id="sj-no"
                value={suratNo}
                onChange={(e) => setSuratNo(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sj-date" className="block text-sm font-medium text-foreground">
                Tanggal Pengiriman
              </label>
              <Input
                id="sj-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sj-client" className="block text-sm font-medium text-foreground">
                Klien Tujuan
              </label>
              <ClientSelector
                id="sj-client"
                value={selectedClient ? String(selectedClient.id) : undefined}
                onChange={setSelectedClient}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sj-po-no" className="block text-sm font-medium text-foreground">
                Nomor PO (Opsional)
              </label>
              <Input
                id="sj-po-no"
                placeholder="Masukkan nomor Purchase Order"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sj-po-date" className="block text-sm font-medium text-foreground">
                Tanggal PO (Opsional)
              </label>
              <Input
                id="sj-po-date"
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sj-penerima" className="block text-sm font-medium text-foreground">
                Nama Penerima di Lokasi (Opsional)
              </label>
              <Input
                id="sj-penerima"
                placeholder="Kosongkan bila ditandatangani langsung saat barang tiba"
                value={penerima}
                onChange={(e) => setPenerima(e.target.value)}
              />
            </div>
          </div>

          <div className="pt-2">
            <h2 className="font-bold text-base text-foreground border-b border-border pb-3 mb-4">
              Daftar Barang Dikirim
            </h2>
            <SuratJalanTable items={items} onChange={setItems} />
          </div>
        </section>

        <section
          aria-label="Pratinjau cetakan Surat Jalan"
          className={`bg-muted p-4 sm:p-6 rounded-xl overflow-hidden border border-border ${
            !showPreview ? '2xl:hidden' : ''
          } ${activeViewTab === 'editor' ? 'hidden 2xl:block' : 'block'}`}
        >
          <AutoScalePreview documentWidthPx={907} documentHeightPx={529}>
            <div className="shadow-md ring-1 ring-black/10">
              <SuratJalanA4Template
                client={selectedClient}
                items={items}
                suratNo={suratNo}
                date={date && !isNaN(new Date(date).getTime()) ? new Date(date) : new Date()}
                kopUrl={kopUrl}
                pengirim={pengirim}
                penerima={penerima}
                poNumber={poNumber}
                poDate={poDate && !isNaN(new Date(poDate).getTime()) ? new Date(poDate) : null}
                ttdUrl={ttdUrl}
              />
            </div>
          </AutoScalePreview>
        </section>
      </div>
    </div>
  );
}
