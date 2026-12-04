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
import {
  archivePdfForDocId,
  downloadDraftExcel,
  downloadDraftPdf,
} from '@/lib/downloadUnifiedPdf';
import {
  Download,
  FileSpreadsheet,
  Save,
  Loader2,
  Printer,
  FileCheck2,
  Eye,
  Edit3,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

export default function SuratPenawaranPage() {
  const kopUrl = useStore((state) => state.kopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const documents = useStore((state) => state.documents);
  const fetchClients = useStore((state) => state.fetchClients);
  const fetchDocuments = useStore((state) => state.fetchDocuments);
  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const saveDocument = useStore((state) => state.saveDocument);
  const getNextDocumentNumber = useStore((state) => state.getNextDocumentNumber);

  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientAddress, setClientAddress] = useState('');
  const [clientNpwp, setClientNpwp] = useState('');
  const [suratNo, setSuratNo] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [sphModel, setSphModel] = useState<'model_1' | 'model_2'>('model_1');
  const [permintaanNo, setPermintaanNo] = useState('');
  const [permintaanDate, setPermintaanDate] = useState('');
  const [permintaanBagian, setPermintaanBagian] = useState('');
  const [lampiran, setLampiran] = useState('');
  const [hal, setHal] = useState('');
  const [syaratPenyerahan, setSyaratPenyerahan] = useState('');
  const [waktuPengiriman, setWaktuPengiriman] = useState('');
  const [offerValidity, setOfferValidity] = useState('');
  const [pembayaran, setPembayaran] = useState('');
  const [ppnRate, setPpnRate] = useState<number>(11);

  const [pengirim] = useState('M. Soleh');
  const [saving, setSaving] = useState(false);
  const [copyQuery, setCopyQuery] = useState('');
  const [copyingDoc, setCopyingDoc] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [items, setItems] = useState<InvoiceItem[]>([
    { id: '1', nama: '', qty: 1, satuan: 'Rol', harga: 0, diskon: 0 },
  ]);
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
    getNextDocumentNumber('Surat Penawaran').then(setSuratNo);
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
      getNextDocumentNumber('Surat Penawaran', selectedClient.nama).then(setSuratNo);
    }
  }, [selectedClient, getNextDocumentNumber]);

  const effectiveClient: Client | null = selectedClient
    ? {
        ...selectedClient,
        alamat: clientAddress || selectedClient.alamat || '',
        npwp: clientNpwp || selectedClient.npwp || '',
      }
    : null;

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

    try {
      const savedDoc = await saveDocument({
        nomor_internal: suratNo,
        tanggal_dokumen: date,
        tipe_dokumen: 'Surat Penawaran',
        client_id: selectedClient.id,
        dpp_amount: calc.dppKomersial,
        ppn_rate: ppnRate,
        ppn_amount: calc.ppnAmount,
        grand_total: calc.grandTotal,
        file_url: null,
        metadata: {
          sphModel,
          permintaanNo: sphModel === 'model_2' ? permintaanNo : undefined,
          permintaanDate: sphModel === 'model_2' ? permintaanDate : undefined,
          permintaanBagian: sphModel === 'model_2' ? permintaanBagian : undefined,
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
            satuan: (i.satuan || 'PCS').trim().toUpperCase(),
            harga: i.harga || 0,
            diskon: i.diskon || 0,
          })),
      });

      if (savedDoc?.id) {
        toast.info('Mengarsipkan berkas PDF resmi Surat Penawaran...');
        await archivePdfForDocId(savedDoc.id);
      }
      toast.success('Surat Penawaran dan arsip PDF berhasil disimpan.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal menyimpan surat penawaran ke server.');
    } finally {
      setSaving(false);
    }
  };

  const buildCurrentPayload = () => ({
    docType: 'penawaran' as const,
    docNumber: suratNo,
    docDate: date,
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
        unitPrice: i.harga || 0,
        itemDiscount: i.diskon || 0,
        isLuxuryGoods: ppnRate === 12,
      })),
    ppnRate,
    subtotal: calc.dppKomersial,
    dppNilaiLain: calc.dppNilaiLain,
    ppnAmount: calc.ppnAmount,
    grandTotal: calc.grandTotal,
    terbilang: calc.terbilang,
    penawaranMeta: {
      sphModel,
      permintaanNo: sphModel === 'model_2' ? permintaanNo : undefined,
      permintaanDate: sphModel === 'model_2' ? permintaanDate : undefined,
      permintaanBagian: sphModel === 'model_2' ? permintaanBagian : undefined,
      lampiran,
      hal,
      syaratPenyerahan,
      waktuPengiriman,
      offerValidity,
      pembayaran,
    },
  });

  const handleDownloadPDF = async () => {
    if (!selectedClient) {
      toast.error('Pilih klien tujuan terlebih dahulu.');
      return;
    }

    toast.info('Menyiapkan berkas PDF Surat Penawaran...');

    try {
      await downloadDraftPdf(
        buildCurrentPayload(),
        `${suratNo.replace(/\//g, '-')}.pdf`
      );

      toast.success('Berkas PDF Surat Penawaran berhasil diunduh.');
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

    toast.info('Menyiapkan berkas Excel Surat Penawaran...');

    try {
      await downloadDraftExcel(
        buildCurrentPayload(),
        `${suratNo.replace(/\//g, '-')}.xlsx`
      );
      toast.success('Berkas Excel Surat Penawaran berhasil diunduh.');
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
          <Button type="button" variant="outline" onClick={handleDownloadExcel}>
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" aria-hidden="true" /> Unduh Excel (.xlsx)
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

          <div className="p-3.5 rounded-lg border border-border bg-muted/30 space-y-2">
            <span className="block text-sm font-semibold text-foreground">Pilih Model SPH</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant={sphModel === 'model_1' ? 'default' : 'outline'}
                className="justify-start h-auto py-2.5 px-3 text-left"
                onClick={() => setSphModel('model_1')}
              >
                <div>
                  <div className="font-semibold text-xs sm:text-sm">Model 1 (Standar)</div>
                  <div className="text-[11px] opacity-80">Sub Total, Syarat Pengiriman &amp; Pimpinan</div>
                </div>
              </Button>
              <Button
                type="button"
                variant={sphModel === 'model_2' ? 'default' : 'outline'}
                className="justify-start h-auto py-2.5 px-3 text-left"
                onClick={() => setSphModel('model_2')}
              >
                <div>
                  <div className="font-semibold text-xs sm:text-sm">Model 2 (Dengan Permintaan)</div>
                  <div className="text-[11px] opacity-80">Blok Permintaan, Total Garis Ganda &amp; Direktur</div>
                </div>
              </Button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg border border-border bg-muted/40">
            <Input
              aria-label="Salin dari nomor dokumen atau nama klien"
              list="sph-copy-docs"
              placeholder="Salin dari No. Dokumen / Klien (cth: INV/0001/LPJ-...)"
              value={copyQuery}
              onChange={(e) => setCopyQuery(e.target.value)}
            />
            <datalist id="sph-copy-docs">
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
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sph-client-addr" className="block text-sm font-medium text-foreground">
                Alamat Klien (Otomatis dari Database)
              </label>
              <Input
                id="sph-client-addr"
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="Terisi otomatis saat memilih klien"
              />
            </div>
            {sphModel === 'model_2' && (
              <div className="sm:col-span-2 p-3.5 rounded-lg border border-border bg-muted/20 space-y-3">
                <p className="text-sm font-semibold text-foreground">Blok Permintaan (Model 2)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="sph-permintaan-no" className="block text-xs font-medium text-foreground">
                      No. Permintaan
                    </label>
                    <Input
                      id="sph-permintaan-no"
                      placeholder="Misal: PR-001/XI/2026"
                      value={permintaanNo}
                      onChange={(e) => setPermintaanNo(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="sph-permintaan-date" className="block text-xs font-medium text-foreground">
                      Tanggal Permintaan
                    </label>
                    <Input
                      id="sph-permintaan-date"
                      type="date"
                      value={permintaanDate}
                      onChange={(e) => setPermintaanDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="sph-permintaan-bagian" className="block text-xs font-medium text-foreground">
                      Bagian
                    </label>
                    <Input
                      id="sph-permintaan-bagian"
                      placeholder="Misal: Teknik / Pengadaan"
                      value={permintaanBagian}
                      onChange={(e) => setPermintaanBagian(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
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
                {sphModel === 'model_2' ? 'Franco' : 'Syarat Penyerahan Barang'}
              </label>
              <Input
                id="sph-penyerahan"
                placeholder={sphModel === 'model_2' ? 'Misal: Surabaya' : 'Misal: Franco gudang penerima'}
                value={syaratPenyerahan}
                onChange={(e) => setSyaratPenyerahan(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="sph-waktu" className="block text-sm font-medium text-foreground">
                {sphModel === 'model_2' ? 'Time' : 'Waktu Pengiriman Barang'}
              </label>
              <Input
                id="sph-waktu"
                placeholder={sphModel === 'model_2' ? 'Misal: 1 - 4 Minggu' : 'Misal: 2 sampai 4 minggu setelah PO terbit'}
                value={waktuPengiriman}
                onChange={(e) => setWaktuPengiriman(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-validity" className="block text-sm font-medium text-foreground">
                {sphModel === 'model_2' ? 'Offer Validity' : 'Masa Berlaku Penawaran'}
              </label>
              <Input
                id="sph-validity"
                placeholder={sphModel === 'model_2' ? 'Misal: 2 Minggu' : 'Misal: 4 Minggu'}
                value={offerValidity}
                onChange={(e) => setOfferValidity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sph-pembayaran" className="block text-sm font-medium text-foreground">
                {sphModel === 'model_2' ? 'Pembayaran' : 'Termin Pembayaran'}
              </label>
              <Input
                id="sph-pembayaran"
                placeholder={sphModel === 'model_2' ? 'Misal: 30 hari' : 'Misal: 30 Hari setelah barang diterima'}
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
                client={effectiveClient}
                items={items}
                suratNo={suratNo}
                date={date && !isNaN(new Date(date).getTime()) ? new Date(date) : new Date()}
                kopUrl={kopUrl}
                pengirim={pengirim}
                ppnRate={ppnRate}
                sphModel={sphModel}
                permintaanNo={permintaanNo}
                permintaanDate={permintaanDate}
                permintaanBagian={permintaanBagian}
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
