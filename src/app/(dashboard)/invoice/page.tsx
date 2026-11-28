'use client';

import { useState, useEffect, useRef } from 'react';
import { useStore, Client } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ClientSelector } from '@/components/forms/ClientSelector';
import { DynamicInvoiceTable, InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { InvoiceA4Template } from '@/components/templates/InvoiceA4Template';
import { AutoScalePreview } from '@/components/AutoScalePreview';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { matchClientInList } from '@/lib/clientLookup';
import {
  archivePdfForDocId,
  downloadDraftExcel,
  downloadDraftPdf,
  uploadPoFileForExtract,
} from '@/lib/downloadUnifiedPdf';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  Save,
  Loader2,
  Printer,
  Eye,
  Edit3,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

export default function InvoicePage() {
  const kopUrl = useStore((state) => state.kopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const clients = useStore((state) => state.clients);
  const documents = useStore((state) => state.documents);
  const fetchClients = useStore((state) => state.fetchClients);
  const fetchDocuments = useStore((state) => state.fetchDocuments);
  const addClient = useStore((state) => state.addClient);
  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const saveDocument = useStore((state) => state.saveDocument);
  const getNextDocumentNumber = useStore((state) => state.getNextDocumentNumber);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientAddress, setClientAddress] = useState('');
  const [clientNpwp, setClientNpwp] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [kategoriAkun, setKategoriAkun] = useState('4-1002');
  const [saving, setSaving] = useState(false);
  const [importingPo, setImportingPo] = useState(false);
  const [copyQuery, setCopyQuery] = useState('');
  const [copyingDoc, setCopyingDoc] = useState(false);
  const [mounted, setMounted] = useState(false);
  const poFileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<InvoiceItem[]>([
    { id: '1', nama: '', qty: 1, satuan: 'Pcs', harga: 0, diskon: 0 },
  ]);
  const [ppnRate, setPpnRate] = useState<number>(11);
  const [salesDiscount, setSalesDiscount] = useState<number>(0);
  const [globalDiscount, setGlobalDiscount] = useState<number>(0);
  const [showPreview, setShowPreview] = useState(true);
  const [activeViewTab, setActiveViewTab] = useState<'editor' | 'preview'>('editor');

  const handleCopyFromDocument = async (queryOrId: string) => {
    const q = queryOrId.trim();
    if (!q) return;
    setCopyingDoc(true);
    try {
      const isNum = /^\d+$/.test(q);
      let docRow: any = null;
      if (isNum) {
        const { data } = await supabase
          .from('documents')
          .select('*, items:document_items(*), client:clients(*)')
          .eq('id', Number(q))
          .maybeSingle();
        docRow = data;
      } else {
        const { data } = await supabase
          .from('documents')
          .select('*, items:document_items(*), client:clients(*)')
          .ilike('nomor_internal', `%${q}%`)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        docRow = data;
      }

      if (!docRow) {
        const localMatch = documents.find((d: any) =>
          String(d.clients?.nama_perusahaan || '').toLowerCase().includes(q.toLowerCase())
        );
        if (localMatch) {
          const { data } = await supabase
            .from('documents')
            .select('*, items:document_items(*), client:clients(*)')
            .eq('id', localMatch.id)
            .maybeSingle();
          docRow = data;
        }
      }

      if (!docRow) {
        toast.error(`Dokumen "${q}" tidak ditemukan.`);
        return;
      }

      if (docRow.client) {
        const mappedClient: Client = {
          id: docRow.client.id,
          nama: docRow.client.nama_perusahaan || '',
          npwp: docRow.client.npwp || '',
          alamat: docRow.client.alamat_lengkap || '',
          email: docRow.client.email || '',
          phone_wa: docRow.client.phone_wa || '',
          pic_name: docRow.client.pic_name || '',
        };
        setSelectedClient(mappedClient);
        setClientAddress(mappedClient.alamat || '');
        setClientNpwp(mappedClient.npwp || '');
      }
      if (docRow.po_number) setPoNumber(docRow.po_number);
      if (docRow.po_date) setPoDate(docRow.po_date);
      if (Array.isArray(docRow.items) && docRow.items.length > 0) {
        setItems(
          docRow.items.map((it: any, idx: number) => ({
            id: String(Date.now() + idx),
            nama: it.nama_barang_jasa || '',
            qty: Number(it.qty) || 1,
            satuan: String(it.satuan || 'PCS').trim().toUpperCase(),
            harga: Number(it.harga_satuan) || 0,
            diskon: Number(it.diskon_item) || 0,
          }))
        );
      }
      toast.success(`Data berhasil disalin dari ${docRow.nomor_internal}.`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyalin data dokumen.');
    } finally {
      setCopyingDoc(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    fetchClients();
    fetchDocuments();
    fetchCompanySettings();
    getNextDocumentNumber('Invoice').then(setInvoiceNo);
    if (typeof window !== 'undefined') {
      const copyFrom = new URLSearchParams(window.location.search).get('copyFrom');
      if (copyFrom) {
        handleCopyFromDocument(copyFrom);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchClients, fetchDocuments, fetchCompanySettings, getNextDocumentNumber]);

  useEffect(() => {
    if (selectedClient) {
      setClientAddress(selectedClient.alamat || '');
      setClientNpwp(selectedClient.npwp || '');
      getNextDocumentNumber('Invoice', selectedClient.nama).then(setInvoiceNo);
    }
  }, [selectedClient, getNextDocumentNumber]);

  const effectiveClient: Client | null = selectedClient
    ? {
        ...selectedClient,
        alamat: clientAddress || selectedClient.alamat || '',
        npwp: clientNpwp || selectedClient.npwp || '',
      }
    : null;

  const handleImportPoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingPo(true);
    const toastId = toast.loading('Membaca & mengekstrak data Purchase Order...');
    try {
      const po = await uploadPoFileForExtract(file);
      let matched =
        (po.clientId ? clients.find((c) => Number(c.id) === Number(po.clientId)) : null) ||
        matchClientInList(po.clientName, clients);

      if (!matched && po.clientName) {
        matched = await addClient({
          nama: po.clientName,
          alamat: po.clientAddress && po.clientAddress !== '-' ? po.clientAddress : '-',
          npwp: po.clientNpwp || '',
        });
      }

      if (matched) {
        setSelectedClient(matched);
        setClientAddress(
          po.clientAddress && po.clientAddress !== '-' ? po.clientAddress : matched.alamat || ''
        );
        setClientNpwp(po.clientNpwp || matched.npwp || '');
      }
      if (po.poNumber) setPoNumber(po.poNumber);
      if (po.poDate) setPoDate(po.poDate);
      if (po.items.length > 0) {
        setItems(
          po.items.map((it, idx) => ({
            id: String(Date.now() + idx),
            nama: it.description,
            qty: it.qty,
            satuan: it.unit || 'Pcs',
            harga: it.unitPrice || 0,
            diskon: 0,
          }))
        );
      }
      toast.success(`PO ${po.poNumber || po.clientName} berhasil diekstrak (${po.items.length} item).`, {
        id: toastId,
      });
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengimpor berkas PO.', { id: toastId });
    } finally {
      setImportingPo(false);
      if (e.target) e.target.value = '';
    }
  };

  if (!mounted) return null;

  const calc = calculateInvoice({
    items: items.map((i) => ({
      description: i.nama,
      qty: i.qty,
      unitPrice: i.harga,
      itemDiscount: i.diskon,
      isLuxuryGoods: i.isLuxuryGoods || ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
    salesDiscount,
    downPaymentOrDeduction: globalDiscount,
  });

  const handleSaveToBackend = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }
    if (items.length === 0 || !items.some((i) => i.nama.trim())) {
      toast.error('Tambahkan minimal 1 item barang atau jasa.');
      return;
    }
    if (calc.grandTotal < 0) {
      toast.error('Total tagihan tidak boleh bernilai negatif.');
      return;
    }

    setSaving(true);

    try {
      const savedDoc = await saveDocument({
        nomor_internal: invoiceNo,
        tanggal_dokumen: date,
        tipe_dokumen: 'Invoice',
        po_number: poNumber || null,
        po_date: poDate || null,
        client_id: selectedClient.id,
        dpp_amount: calc.dppKomersial,
        ppn_rate: ppnRate,
        ppn_amount: calc.ppnAmount,
        grand_total: calc.grandTotal,
        file_url: null,
        kategori_akun: kategoriAkun,
        metadata: {
          salesDiscount: calc.salesDiscount,
          dppNilaiLain: calc.dppNilaiLain,
          downPaymentOrDeduction: calc.downPaymentOrDeduction,
        },
        items: items
          .filter((i) => i.nama.trim())
          .map((i) => ({
            nama: i.nama,
            qty: i.qty,
            satuan: (i.satuan || 'PCS').trim().toUpperCase(),
            harga: i.harga,
            diskon: i.diskon,
          })),
      });

      if (savedDoc?.id) {
        toast.info('Mengarsipkan berkas PDF resmi ke penyimpanan cloud...');
        await archivePdfForDocId(savedDoc.id);
      }
      toast.success('Invoice dan arsip PDF berhasil disimpan.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal menyimpan invoice ke server.');
    } finally {
      setSaving(false);
    }
  };

  const buildCurrentPayload = () => ({
    docType: 'invoice' as const,
    docNumber: invoiceNo,
    docDate: date,
    poNumber: poNumber || null,
    poDate: poDate || null,
    client: {
      name: effectiveClient?.nama || 'Klien',
      address: effectiveClient?.alamat || '-',
      npwp: effectiveClient?.npwp || '',
    },
    items: items
      .filter((i) => i.nama.trim())
      .map((i) => ({
        description: i.nama,
        qty: i.qty,
        unit: (i.satuan || 'PCS').trim().toUpperCase(),
        unitPrice: i.harga,
        itemDiscount: i.diskon,
        isLuxuryGoods: i.isLuxuryGoods || ppnRate === 12,
      })),
    ppnRate,
    salesDiscount,
    downPaymentOrDeduction: globalDiscount,
    subtotal: calc.subtotal,
    dppNilaiLain: calc.dppNilaiLain,
    ppnAmount: calc.ppnAmount,
    grandTotal: calc.grandTotal,
    terbilang: calc.terbilang,
  });

  const handleDownloadPDF = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    toast.info('Menyiapkan berkas PDF Invoice...');

    try {
      await downloadDraftPdf(
        buildCurrentPayload(),
        `${invoiceNo.replace(/\//g, '-')}.pdf`
      );

      toast.success('Berkas PDF Invoice berhasil diunduh.');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error('Gagal membuat PDF: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleDownloadExcel = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    toast.info('Menyiapkan berkas Excel Invoice...');

    try {
      await downloadDraftExcel(
        buildCurrentPayload(),
        `${invoiceNo.replace(/\//g, '-')}.xlsx`
      );
      toast.success('Berkas Excel Invoice berhasil diunduh.');
    } catch (err) {
      console.error('Excel generation error:', err);
      toast.error('Gagal membuat Excel: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handlePrint = () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    const element = document.getElementById('invoice-a4-template');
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
      <html lang="id"><head><title>Invoice-${invoiceNo}</title>
      <base href="${window.location.origin}" />
      ${stylesheets}
      <style>
        @media print { @page { size: A4; margin: 0; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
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
            Buat Invoice Baru
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Faktur penjualan A4 sesuai perhitungan DPP Nilai Lain (PMK 131/2024 &amp; PMK 11/2025).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={poFileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv"
            className="hidden"
            onChange={handleImportPoFile}
          />
          <Button
            type="button"
            variant="outline"
            disabled={importingPo}
            onClick={() => poFileInputRef.current?.click()}
          >
            {importingPo ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileUp className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            Impor PO (PDF/JPG/Excel)
          </Button>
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
          <Button type="button" variant="outline" onClick={handleDownloadExcel}>
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" aria-hidden="true" /> Unduh Excel (.xlsx)
          </Button>
          <Button type="button" onClick={handleDownloadPDF}>
            <Download className="w-4 h-4" aria-hidden="true" /> Unduh PDF
          </Button>
        </div>
      </div>

      {/* Mode Tab Editor / Pratinjau otomatis pada viewport < 1440px (2xl) */}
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
            <FileText className="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 className="font-bold text-lg text-foreground">Informasi Faktur</h2>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg border border-border bg-muted/40">
            <Input
              aria-label="Salin dari nomor dokumen atau nama klien"
              list="inv-copy-docs"
              placeholder="Salin dari No. Dokumen / Klien (cth: SPH/0001/LPJ-...)"
              value={copyQuery}
              onChange={(e) => setCopyQuery(e.target.value)}
            />
            <datalist id="inv-copy-docs">
              {documents.slice(0, 40).map((d: any) => (
                <option key={d.id} value={d.nomor_internal}>
                  {d.clients?.nama_perusahaan || ''} ({d.tipe_dokumen})
                </option>
              ))}
            </datalist>
            <Button
              type="button"
              variant="outline"
              disabled={copyingDoc || !copyQuery.trim()}
              onClick={() => handleCopyFromDocument(copyQuery)}
            >
              {copyingDoc ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
              Salin
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="inv-no" className="block text-sm font-medium text-foreground">
                Nomor Invoice
              </label>
              <Input
                id="inv-no"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-date" className="block text-sm font-medium text-foreground">
                Tanggal Invoice
              </label>
              <Input
                id="inv-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-po-no" className="block text-sm font-medium text-foreground">
                Nomor PO (Opsional)
              </label>
              <Input
                id="inv-po-no"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                placeholder="Masukkan nomor Purchase Order"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-po-date" className="block text-sm font-medium text-foreground">
                Tanggal PO (Opsional)
              </label>
              <Input
                id="inv-po-date"
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="inv-client" className="block text-sm font-medium text-foreground">
                Klien Tujuan
              </label>
              <ClientSelector
                id="inv-client"
                value={selectedClient ? String(selectedClient.id) : undefined}
                onChange={setSelectedClient}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-client-addr" className="block text-sm font-medium text-foreground">
                Alamat Klien (Otomatis dari Database)
              </label>
              <Input
                id="inv-client-addr"
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="Terisi otomatis saat memilih klien"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-client-npwp" className="block text-sm font-medium text-foreground">
                NPWP Klien (Otomatis)
              </label>
              <Input
                id="inv-client-npwp"
                value={clientNpwp}
                onChange={(e) => setClientNpwp(e.target.value)}
                placeholder="Terisi otomatis bila tersedia"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="inv-akun" className="block text-sm font-medium text-foreground">
                Akun Pendapatan (Jurnal Saat Lunas)
              </label>
              <select
                id="inv-akun"
                className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                value={kategoriAkun}
                onChange={(e) => setKategoriAkun(e.target.value)}
              >
                <option value="4-1002">4-1002 - Pendapatan Penjualan Barang</option>
                <option value="4-1001">4-1001 - Pendapatan Jasa</option>
              </select>
            </div>
          </div>

          <div className="pt-2">
            <h2 className="font-bold text-base text-foreground border-b border-border pb-3 mb-4">
              Rincian Barang / Jasa
            </h2>
            <DynamicInvoiceTable
              items={items}
              onChange={setItems}
              ppnRate={ppnRate}
              onPpnRateChange={setPpnRate}
              salesDiscount={salesDiscount}
              onSalesDiscountChange={setSalesDiscount}
              globalDiscount={globalDiscount}
              onGlobalDiscountChange={setGlobalDiscount}
            />
          </div>
        </section>

        <section
          aria-label="Pratinjau cetakan A4"
          className={`bg-muted p-4 sm:p-6 rounded-xl overflow-hidden border border-border ${
            !showPreview ? '2xl:hidden' : ''
          } ${activeViewTab === 'editor' ? 'hidden 2xl:block' : 'block'}`}
        >
          <AutoScalePreview documentWidthPx={794} documentHeightPx={1123}>
            <div className="shadow-md ring-1 ring-black/10">
              <InvoiceA4Template
                client={effectiveClient}
                items={items}
                ppnRate={ppnRate}
                invoiceNo={invoiceNo}
                poNumber={poNumber}
                poDate={poDate && !isNaN(new Date(poDate).getTime()) ? new Date(poDate) : null}
                salesDiscount={salesDiscount}
                globalDiscount={globalDiscount}
                date={date && !isNaN(new Date(date).getTime()) ? new Date(date) : new Date()}
                kopUrl={kopUrl}
                ttdUrl={ttdUrl}
              />
            </div>
          </AutoScalePreview>
        </section>
      </div>
    </div>
  );
}
