'use client';

import { useState, useEffect, useMemo } from 'react';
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
  Trash2,
  Edit3,
  TrendingUp,
  TrendingDown,
  DollarSign,
  BookOpen,
  BarChart3,
  Check,
  X,
  Package,
  Plus,
  FileText,
  Download,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { formatRupiah } from '@/utils/format';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';

interface Asset {
  id: string;
  nama: string;
  harga_beli: number;
  nilai_residu: number;
  masa_manfaat: number;
}

const ASSETS_STORAGE_KEY = 'lpj_fixed_assets_v1';

function AsetTab() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [nama, setNama] = useState('');
  const [harga, setHarga] = useState('');
  const [residu, setResidu] = useState('0');
  const [manfaat, setManfaat] = useState('4');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ASSETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setAssets(parsed);
      }
    } catch (err) {
      console.error('Gagal membaca data aset lokal:', err);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(assets));
    } catch (err) {
      console.error('Gagal menyimpan data aset lokal:', err);
    }
  }, [assets, loaded]);

  const hitungPenyusutanBulan = (hargaBeli: number, nilaiResidu: number, masaManfaatTahun: number) => {
    if (masaManfaatTahun <= 0) return 0;
    const umurBulan = masaManfaatTahun * 12;
    return (hargaBeli - nilaiResidu) / umurBulan;
  };

  const handleSimpan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama || !harga || !manfaat) {
      toast.error('Lengkapi nama aset, harga beli, dan masa manfaat.');
      return;
    }

    const newAsset: Asset = {
      id: Date.now().toString(),
      nama,
      harga_beli: Number(harga),
      nilai_residu: Number(residu) || 0,
      masa_manfaat: Number(manfaat),
    };

    setAssets((prev) => [newAsset, ...prev]);
    toast.success('Aset tetap tersimpan di perangkat ini.');
    setNama('');
    setHarga('');
    setResidu('0');
    setManfaat('4');
  };

  const handleDelete = (assetId: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
    toast.success('Data aset dihapus.');
  };

  const handleExportAssetsCsv = () => {
    if (assets.length === 0) return;
    const rows = [
      ['Nama Aset', 'Harga Beli', 'Nilai Residu', 'Masa Manfaat (Tahun)', 'Penyusutan per Bulan'],
      ...assets.map((a) => [
        `"${a.nama.replace(/"/g, '""')}"`,
        String(a.harga_beli),
        String(a.nilai_residu),
        String(a.masa_manfaat),
        String(Math.round(hitungPenyusutanBulan(a.harga_beli, a.nilai_residu, a.masa_manfaat))),
      ]),
    ];
    const csv = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Daftar_Aset_Tetap_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Daftar aset tetap berhasil diekspor ke CSV.');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs xl:col-span-1 h-fit">
        <div className="border-b border-border pb-3 mb-4">
          <h2 className="font-bold text-lg text-foreground">Kalkulator &amp; Daftar Aset Tetap</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Data simulasi penyusutan garis lurus ini disimpan di penyimpanan browser perangkat ini dan dapat diekspor ke CSV.
          </p>
        </div>

        <form onSubmit={handleSimpan} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="asset-nama" className="block text-sm font-medium text-foreground">
              Nama Aset
            </label>
            <Input
              id="asset-nama"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Misal: Mesin Potong Plat"
              required
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="asset-harga" className="block text-sm font-medium text-foreground">
              Harga Perolehan (Rp)
            </label>
            <Input
              id="asset-harga"
              type="number"
              min="0"
              placeholder="0"
              className="font-mono tabular-nums"
              value={harga}
              onChange={(e) => setHarga(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="asset-residu" className="block text-sm font-medium text-foreground">
                Nilai Residu (Rp)
              </label>
              <Input
                id="asset-residu"
                type="number"
                min="0"
                className="font-mono tabular-nums"
                value={residu}
                onChange={(e) => setResidu(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="asset-manfaat" className="block text-sm font-medium text-foreground">
                Masa Manfaat (Thn)
              </label>
              <Input
                id="asset-manfaat"
                type="number"
                min="1"
                className="font-mono tabular-nums"
                value={manfaat}
                onChange={(e) => setManfaat(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="pt-2">
            <Button type="submit" className="w-full font-semibold">
              <Plus className="w-4 h-4" aria-hidden="true" /> Simpan Aset
            </Button>
          </div>
        </form>
      </div>

      <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden xl:col-span-2 flex flex-col">
        <div className="p-5 sm:p-6 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-lg text-foreground">Daftar Penyusutan Aset</h2>
          {assets.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={handleExportAssetsCsv}>
              <Download className="w-4 h-4" aria-hidden="true" /> Ekspor CSV
            </Button>
          )}
        </div>
        <div className="overflow-x-auto flex-1">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Nama Aset</TableHead>
                <TableHead className="text-right">Harga Perolehan</TableHead>
                <TableHead className="text-right">Umur</TableHead>
                <TableHead className="text-right">Susut / Bulan</TableHead>
                <TableHead className="text-center w-24">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-40 text-center text-muted-foreground">
                    Belum ada aset tetap yang dicatat. Isi formulir di samping untuk menghitung penyusutan bulanan.
                  </TableCell>
                </TableRow>
              ) : (
                assets.map((asset) => (
                  <TableRow key={asset.id}>
                    <TableCell className="font-medium text-foreground">{asset.nama}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatRupiah(asset.harga_beli)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {asset.masa_manfaat} thn
                    </TableCell>
                    <TableCell className="text-right text-destructive font-semibold font-mono tabular-nums">
                      {formatRupiah(
                        hitungPenyusutanBulan(asset.harga_beli, asset.nilai_residu, asset.masa_manfaat)
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-destructive hover:text-destructive"
                        onClick={() => handleDelete(asset.id)}
                      >
                        Hapus
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

function LaporanTab() {
  const documents = useStore((state) => state.documents);
  const journals = useStore((state) => state.journals);
  const coas = useStore((state) => state.coas);
  const fetchDocuments = useStore((state) => state.fetchDocuments);
  const fetchJournals = useStore((state) => state.fetchJournals);
  const fetchCoas = useStore((state) => state.fetchCoas);
  const [generatingReport, setGeneratingReport] = useState<string | null>(null);

  useEffect(() => {
    fetchDocuments();
    fetchJournals();
    fetchCoas();
  }, [fetchDocuments, fetchJournals, fetchCoas]);

  const handleDownloadPDF = async (type: 'Laba Rugi' | 'Neraca') => {
    setGeneratingReport(type);
    try {
      const jspdfModule = await import('jspdf');
      const jsPDF = jspdfModule.jsPDF ?? jspdfModule.default;
      const pdf = new jsPDF('p', 'mm', 'a4');
      const todayStr = format(new Date(), 'dd MMMM yyyy', { locale: id });

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.text('PT. LONTAR PRATAMA JAYA', 20, 20);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.text('Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya', 20, 26);
      pdf.line(20, 30, 190, 30);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.text(type === 'Laba Rugi' ? 'LAPORAN LABA RUGI' : 'NERACA KEUANGAN', 20, 40);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(`Per Tanggal: ${todayStr}`, 20, 46);

      let y = 56;

      const drawRow = (label: string, val: string, bold = false) => {
        if (y > 270) {
          pdf.addPage();
          y = 20;
        }
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(10);
        pdf.text(label, 20, y);
        pdf.text(val, 190, y, { align: 'right' });
        y += 7;
      };

      const pendapatanCoas = coas.filter((c) => c.kelompok === 'Pendapatan');
      const bebanCoas = coas.filter((c) => c.kelompok === 'Beban' || c.kelompok === 'Biaya');

      let totalPendapatan = 0;
      let totalBeban = 0;

      pendapatanCoas.forEach((c) => {
        const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
        const val = mutasi.reduce(
          (acc, curr) => (curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
          0
        );
        totalPendapatan += val;
      });

      bebanCoas.forEach((c) => {
        const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
        const val = mutasi.reduce(
          (acc, curr) => (curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
          0
        );
        totalBeban += val;
      });

      const labaBersih = totalPendapatan - totalBeban;

      if (type === 'Laba Rugi') {
        drawRow('PENDAPATAN', '', true);
        pendapatanCoas.forEach((c) => {
          const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
          const val = mutasi.reduce(
            (acc, curr) => (curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
            0
          );
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Pendapatan', formatRupiah(totalPendapatan), true);
        y += 4;

        drawRow('BEBAN OPERASIONAL', '', true);
        bebanCoas.forEach((c) => {
          const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
          const val = mutasi.reduce(
            (acc, curr) => (curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
            0
          );
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Beban', formatRupiah(totalBeban), true);
        y += 4;
        pdf.line(20, y - 3, 190, y - 3);
        drawRow('LABA / (RUGI) BERSIH', formatRupiah(labaBersih), true);

        pdf.save(`Laporan_Laba_Rugi_${new Date().toISOString().split('T')[0]}.pdf`);
      } else {
        const asetCoas = coas.filter((c) => c.kelompok === 'Aset');
        const kewajibanCoas = coas.filter((c) => c.kelompok === 'Kewajiban');
        const ekuitasCoas = coas.filter((c) => c.kelompok === 'Ekuitas');

        let totalAset = 0;
        drawRow('ASET', '', true);
        asetCoas.forEach((c) => {
          const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
          const val = mutasi.reduce(
            (acc, curr) => (curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
            0
          );
          totalAset += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Aset', formatRupiah(totalAset), true);
        y += 4;

        let totalKewajiban = 0;
        drawRow('KEWAJIBAN', '', true);
        kewajibanCoas.forEach((c) => {
          const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
          const val = mutasi.reduce(
            (acc, curr) => (curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
            0
          );
          totalKewajiban += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Kewajiban', formatRupiah(totalKewajiban), true);
        y += 4;

        let totalEkuitas = labaBersih;
        drawRow('EKUITAS', '', true);
        ekuitasCoas.forEach((c) => {
          const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
          const val = mutasi.reduce(
            (acc, curr) => (curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
            0
          );
          totalEkuitas += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('  Laba / (Rugi) Periode Berjalan', formatRupiah(labaBersih));
        drawRow('Total Ekuitas', formatRupiah(totalEkuitas), true);
        y += 4;
        pdf.line(20, y - 3, 190, y - 3);
        drawRow('TOTAL KEWAJIBAN & EKUITAS', formatRupiah(totalKewajiban + totalEkuitas), true);

        pdf.save(`Neraca_Keuangan_${new Date().toISOString().split('T')[0]}.pdf`);
      }

      toast.success(`PDF ${type} berhasil dibuat dan diunduh.`);
    } catch (err: any) {
      console.error(err);
      toast.error(`Gagal membuat PDF ${type}: ` + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setGeneratingReport(null);
    }
  };

  const handleDownloadCoreTax = () => {
    const invoices = documents.filter((d) => d.tipe_dokumen === 'Invoice');

    if (invoices.length === 0) {
      toast.error('Belum ada data Invoice yang dapat diekspor ke CSV CoreTax.');
      return;
    }

    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += 'NomorFaktur,Tanggal,NPWPLawanTransaksi,NamaLawanTransaksi,DPP,PPN\n';

    invoices.forEach((inv) => {
      const row = [
        inv.nomor_faktur_pajak || inv.nomor_internal,
        inv.tanggal_dokumen,
        inv.clients?.npwp || '',
        `"${(inv.clients?.nama_perusahaan || '').replace(/"/g, '""')}"`,
        inv.dpp_amount || 0,
        inv.ppn_amount || 0,
      ].join(',');
      csvContent += row + '\n';
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `CoreTax_Export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success('File CSV CoreTax DJP berhasil diunduh.');
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden flex flex-col">
        <div className="p-5 sm:p-6 border-b border-border flex items-center gap-3">
          <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h2 className="font-bold text-lg text-foreground">Laporan Keuangan PDF</h2>
            <p className="text-xs text-muted-foreground">
              Dihitung langsung dari seluruh jurnal double-entry aktif.
            </p>
          </div>
        </div>
        <div className="p-5 sm:p-6 space-y-3 flex-1">
          <div className="flex items-center justify-between gap-3 p-4 border border-border rounded-xl bg-background/50">
            <div>
              <span className="block font-semibold text-foreground text-sm">Laporan Laba Rugi</span>
              <span className="block text-xs text-muted-foreground">Rekap pendapatan dikurangi beban usaha</span>
            </div>
            <Button
              type="button"
              onClick={() => handleDownloadPDF('Laba Rugi')}
              variant="outline"
              size="sm"
              disabled={generatingReport !== null}
            >
              {generatingReport === 'Laba Rugi' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              Unduh PDF
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 p-4 border border-border rounded-xl bg-background/50">
            <div>
              <span className="block font-semibold text-foreground text-sm">Neraca Keuangan</span>
              <span className="block text-xs text-muted-foreground">Posisi aset, kewajiban, dan ekuitas berjalan</span>
            </div>
            <Button
              type="button"
              onClick={() => handleDownloadPDF('Neraca')}
              variant="outline"
              size="sm"
              disabled={generatingReport !== null}
            >
              {generatingReport === 'Neraca' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              Unduh PDF
            </Button>
          </div>
        </div>
      </div>

      <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden flex flex-col">
        <div className="p-5 sm:p-6 border-b border-border flex items-center gap-3">
          <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h2 className="font-bold text-lg text-foreground">Ekspor Pajak CoreTax DJP</h2>
            <p className="text-xs text-muted-foreground">
              Format CSV standar pelaporan masa dari seluruh Invoice terbit.
            </p>
          </div>
        </div>
        <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Mengekspor kolom Nomor Faktur, Tanggal, NPWP Lawan Transaksi, Nama Klien, DPP, dan PPN dari data Invoice yang tercatat.
          </p>
          <Button type="button" onClick={handleDownloadCoreTax} size="lg" className="w-full font-semibold">
            <Download className="w-4 h-4" aria-hidden="true" /> Unduh CSV CoreTax DJP
          </Button>
        </div>
      </div>
    </div>
  );
}

function KeuanganForm() {
  const coas = useStore((state) => state.coas);
  const fetchCoas = useStore((state) => state.fetchCoas);
  const saveJournal = useStore((state) => state.saveJournal);
  const fetchJournals = useStore((state) => state.fetchJournals);

  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [type, setType] = useState('masuk');
  const [nominal, setNominal] = useState('');
  const [coa, setCoa] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCoas();
  }, [fetchCoas]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nominal || !coa) {
      toast.error('Isi nominal dan pilih kategori akun COA.');
      return;
    }

    setSaving(true);
    try {
      await saveJournal({
        tanggal: date,
        jenis_transaksi: type,
        nominal: Number(nominal),
        kategori_akun: coa,
        keterangan,
      });
      toast.success('Transaksi berhasil dicatat ke jurnal.');
      setNominal('');
      setKeterangan('');
      fetchJournals();
    } catch {
      toast.error('Gagal mencatat transaksi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs">
      <div className="flex items-center gap-3 border-b border-border pb-4 mb-5">
        <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
        <h2 className="font-bold text-lg text-foreground">Catat Transaksi Kas &amp; Bank</h2>
      </div>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label htmlFor="jurnal-tanggal" className="block text-sm font-medium text-foreground">
            Tanggal Transaksi
          </label>
          <Input
            id="jurnal-tanggal"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="jurnal-jenis" className="block text-sm font-medium text-foreground">
            Jenis Transaksi
          </label>
          <select
            id="jurnal-jenis"
            className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="masuk">Penerimaan / Kas Masuk</option>
            <option value="keluar">Pengeluaran / Kas Keluar</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="jurnal-nominal" className="block text-sm font-medium text-foreground">
            Nominal (Rp)
          </label>
          <Input
            id="jurnal-nominal"
            type="number"
            min="1"
            value={nominal}
            onChange={(e) => setNominal(e.target.value)}
            placeholder="Misal: 1500000"
            className="font-mono tabular-nums"
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="jurnal-coa" className="block text-sm font-medium text-foreground">
            Akun Lawan (COA)
          </label>
          <select
            id="jurnal-coa"
            className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            value={coa}
            onChange={(e) => setCoa(e.target.value)}
            required
          >
            <option value="" disabled>
              Pilih kategori akun...
            </option>
            {coas
              .filter((c) => c.kode_akun !== '1-1001')
              .map((c) => (
                <option key={c.kode_akun} value={c.kode_akun}>
                  {c.kode_akun} - {c.nama_akun}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <label htmlFor="jurnal-keterangan" className="block text-sm font-medium text-foreground">
            Keterangan Transaksi
          </label>
          <Input
            id="jurnal-keterangan"
            value={keterangan}
            onChange={(e) => setKeterangan(e.target.value)}
            placeholder="Tulis rincian keperluan atau sumber kas"
            required
          />
        </div>
        <div className="md:col-span-2 flex justify-end pt-1">
          <Button type="submit" className="font-semibold" disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Simpan ke Jurnal
          </Button>
        </div>
      </form>
    </section>
  );
}

export default function KeuanganPage() {
  const journals = useStore((state) => state.journals);
  const coas = useStore((state) => state.coas);
  const journalsLoading = useStore((state) => state.journalsLoading);
  const journalsError = useStore((state) => state.journalsError);
  const fetchJournals = useStore((state) => state.fetchJournals);
  const fetchCoas = useStore((state) => state.fetchCoas);
  const deleteJournal = useStore((state) => state.deleteJournal);
  const updateJournal = useStore((state) => state.updateJournal);
  const { role } = useAuth();

  const [activeTab, setActiveTab] = useState<'kas' | 'bukubesar' | 'labarugi' | 'aset' | 'laporan'>('kas');
  const [selectedCoa, setSelectedCoa] = useState<string>('1-1001');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newKeterangan, setNewKeterangan] = useState('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    fetchJournals();
    fetchCoas();
  }, [fetchJournals, fetchCoas]);

  const handleEditClick = (j: any) => {
    setEditingId(j.id);
    setNewKeterangan(j.keterangan);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setNewKeterangan('');
  };

  const handleSaveEdit = async (journalId: number) => {
    setUpdating(true);
    try {
      await updateJournal(journalId, { keterangan: newKeterangan });
      toast.success('Keterangan jurnal berhasil diperbarui.');
      setEditingId(null);
    } catch {
      toast.error('Gagal memperbarui jurnal.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteJournal = async (journalId: number, description: string) => {
    if (confirm(`Yakin ingin menghapus baris jurnal "${description}"?`)) {
      setDeletingId(journalId);
      try {
        await deleteJournal(journalId);
        toast.success('Baris jurnal berhasil dihapus.');
      } catch {
        toast.error('Gagal menghapus baris jurnal.');
      } finally {
        setDeletingId(null);
      }
    }
  };

  const kasMutations = useMemo(() => journals.filter((j) => j.kode_akun === '1-1001'), [journals]);

  const totalPemasukan = useMemo(
    () =>
      kasMutations
        .filter((j) => j.tipe_mutasi === 'DEBIT')
        .reduce((acc, curr) => acc + Number(curr.nominal), 0),
    [kasMutations]
  );

  const totalPengeluaran = useMemo(
    () =>
      kasMutations
        .filter((j) => j.tipe_mutasi === 'KREDIT')
        .reduce((acc, curr) => acc + Number(curr.nominal), 0),
    [kasMutations]
  );

  const saldo = totalPemasukan - totalPengeluaran;

  const { pendapatanRows, bebanRows, netIncome } = useMemo(() => {
    const pRows = coas
      .filter((c) => c.kelompok === 'Pendapatan')
      .map((c) => {
        const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) => (curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
          0
        );
        return { ...c, total };
      });

    const bRows = coas
      .filter((c) => c.kelompok === 'Beban' || c.kelompok === 'Biaya')
      .map((c) => {
        const mutasi = journals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) => (curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal)),
          0
        );
        return { ...c, total };
      });

    const sumP = pRows.reduce((a, r) => a + r.total, 0);
    const sumB = bRows.reduce((a, r) => a + r.total, 0);

    return { pendapatanRows: pRows, bebanRows: bRows, netIncome: sumP - sumB };
  }, [coas, journals]);

  const tabs: { id: 'kas' | 'bukubesar' | 'labarugi' | 'aset' | 'laporan'; label: string; icon: any }[] = [
    { id: 'kas', label: 'Kas & Bank', icon: DollarSign },
    { id: 'bukubesar', label: 'Buku Besar', icon: BookOpen },
    { id: 'labarugi', label: 'Laba / Rugi', icon: BarChart3 },
    { id: 'aset', label: 'Aset Tetap', icon: Package },
    { id: 'laporan', label: 'Ekspor Laporan', icon: FileText },
  ];

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Keuangan &amp; Akuntansi
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Pencatatan jurnal double-entry, buku besar per akun COA, dan laporan keuangan.
        </p>
      </div>

      {journalsError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat data jurnal</p>
              <p className="text-xs text-muted-foreground mt-0.5">{journalsError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchJournals()}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Submodul keuangan"
        className="flex flex-wrap bg-card rounded-xl p-1.5 gap-1.5 border border-border shadow-xs w-full sm:w-fit"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              variant={isSelected ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {tab.label}
            </Button>
          );
        })}
      </div>

      {activeTab === 'kas' && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-muted-foreground">Total Kas Masuk</p>
                <TrendingUp className="h-5 w-5 text-[#065f46] dark:text-[#6ee7b7]" aria-hidden="true" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums">
                {formatRupiah(totalPemasukan)}
              </p>
            </div>

            <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-muted-foreground">Total Kas Keluar</p>
                <TrendingDown className="h-5 w-5 text-destructive" aria-hidden="true" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums">
                {formatRupiah(totalPengeluaran)}
              </p>
            </div>

            <div className="bg-primary text-primary-foreground rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium opacity-90">Saldo Akhir Kas (1-1001)</p>
                <DollarSign className="h-5 w-5 opacity-85" aria-hidden="true" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                {formatRupiah(saldo)}
              </p>
            </div>
          </div>

          <KeuanganForm />

          <section className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-border">
              <h2 className="font-bold text-lg text-foreground">Riwayat Mutasi Jurnal</h2>
            </div>

            {journalsLoading ? (
              <div role="status" className="flex flex-col items-center justify-center py-14 text-muted-foreground">
                <Loader2 className="w-7 h-7 animate-spin text-primary mb-3" aria-hidden="true" />
                <p className="text-sm">Memuat riwayat jurnal...</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="w-[120px]">Tanggal</TableHead>
                      <TableHead>Keterangan</TableHead>
                      <TableHead>Akun COA</TableHead>
                      <TableHead className="text-right">Debit (Masuk)</TableHead>
                      <TableHead className="text-right">Kredit (Keluar)</TableHead>
                      {(role === 'admin' || role === 'finance') && (
                        <TableHead className="text-center w-28">Aksi</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {journals.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={role === 'admin' || role === 'finance' ? 6 : 5}
                          className="h-32 text-center text-muted-foreground"
                        >
                          Belum ada mutasi jurnal. Gunakan formulir di atas untuk mencatat kas masuk atau kas keluar pertama.
                        </TableCell>
                      </TableRow>
                    ) : (
                      journals.map((j: any) => (
                        <TableRow key={j.id}>
                          <TableCell className="font-medium whitespace-nowrap text-muted-foreground">
                            {format(new Date(j.tanggal_transaksi), 'dd MMM yyyy', { locale: id })}
                          </TableCell>
                          <TableCell className="text-foreground">
                            {editingId === j.id ? (
                              <div className="flex items-center gap-1.5">
                                <Input
                                  aria-label="Edit keterangan jurnal"
                                  value={newKeterangan}
                                  onChange={(e) => setNewKeterangan(e.target.value)}
                                  className="min-w-[180px]"
                                  disabled={updating}
                                />
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label="Simpan perubahan keterangan"
                                  onClick={() => handleSaveEdit(j.id)}
                                  disabled={updating}
                                >
                                  {updating ? (
                                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Check className="w-4 h-4 text-primary" aria-hidden="true" />
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label="Batalkan perubahan"
                                  onClick={handleCancelEdit}
                                  disabled={updating}
                                >
                                  <X className="w-4 h-4" aria-hidden="true" />
                                </Button>
                              </div>
                            ) : (
                              j.keterangan
                            )}
                          </TableCell>
                          <TableCell>
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-muted text-xs font-medium text-foreground font-mono">
                              {j.kode_akun} - {j.coa?.nama_akun}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-semibold font-mono tabular-nums text-[#065f46] dark:text-[#6ee7b7]">
                            {j.tipe_mutasi === 'DEBIT' ? formatRupiah(j.nominal) : '-'}
                          </TableCell>
                          <TableCell className="text-right font-semibold font-mono tabular-nums text-destructive">
                            {j.tipe_mutasi === 'KREDIT' ? formatRupiah(j.nominal) : '-'}
                          </TableCell>
                          {(role === 'admin' || role === 'finance') && (
                            <TableCell className="text-center">
                              <div className="flex justify-center gap-1">
                                {editingId !== j.id && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Ubah keterangan jurnal ${j.keterangan}`}
                                    onClick={() => handleEditClick(j)}
                                  >
                                    <Edit3 className="w-4 h-4" aria-hidden="true" />
                                  </Button>
                                )}
                                {role === 'admin' && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Hapus jurnal ${j.keterangan}`}
                                    className="text-destructive hover:text-destructive"
                                    onClick={() => handleDeleteJournal(j.id, j.keterangan)}
                                    disabled={deletingId === j.id}
                                  >
                                    {deletingId === j.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    )}
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'bukubesar' && (
        <section className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs">
          <h2 className="font-bold text-lg text-foreground mb-5 border-b border-border pb-3">
            Buku Besar per Akun (General Ledger)
          </h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
            <label htmlFor="gl-coa-select" className="text-sm font-medium text-foreground">
              Pilih Akun COA:
            </label>
            <select
              id="gl-coa-select"
              className="flex min-h-11 sm:min-h-10 w-full sm:w-72 rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              value={selectedCoa}
              onChange={(e) => setSelectedCoa(e.target.value)}
            >
              {coas.map((c) => (
                <option key={c.kode_akun} value={c.kode_akun}>
                  {c.kode_akun} - {c.nama_akun}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Keterangan</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Kredit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journals.filter((j) => j.kode_akun === selectedCoa).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                      Belum ada mutasi pada akun {selectedCoa}. Pilih akun lain atau catat transaksi di tab Kas &amp; Bank.
                    </TableCell>
                  </TableRow>
                ) : (
                  journals
                    .filter((j) => j.kode_akun === selectedCoa)
                    .map((j: any) => (
                      <TableRow key={j.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {format(new Date(j.tanggal_transaksi), 'dd MMM yyyy', { locale: id })}
                        </TableCell>
                        <TableCell className="text-foreground">{j.keterangan}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-[#065f46] dark:text-[#6ee7b7]">
                          {j.tipe_mutasi === 'DEBIT' ? formatRupiah(j.nominal) : '-'}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-destructive">
                          {j.tipe_mutasi === 'KREDIT' ? formatRupiah(j.nominal) : '-'}
                        </TableCell>
                      </TableRow>
                    ))
                )}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {activeTab === 'labarugi' && (
        <section className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs">
          <h2 className="font-bold text-lg text-foreground mb-6 border-b border-border pb-3">
            Laporan Laba / Rugi
          </h2>

          <div className="space-y-8 max-w-3xl">
            <div>
              <h3 className="text-[#065f46] dark:text-[#6ee7b7] font-bold mb-3 text-sm border-b border-border pb-2">
                Pendapatan Usaha
              </h3>
              {pendapatanRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2.5 border-b border-border border-dashed text-sm text-foreground"
                >
                  <span>
                    <span className="font-mono text-muted-foreground mr-2">{c.kode_akun}</span>
                    {c.nama_akun}
                  </span>
                  <span className="font-medium font-mono tabular-nums">{formatRupiah(c.total)}</span>
                </div>
              ))}
            </div>

            <div>
              <h3 className="text-destructive font-bold mb-3 text-sm border-b border-border pb-2">
                Beban Operasional
              </h3>
              {bebanRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2.5 border-b border-border border-dashed text-sm text-foreground"
                >
                  <span>
                    <span className="font-mono text-muted-foreground mr-2">{c.kode_akun}</span>
                    {c.nama_akun}
                  </span>
                  <span className="font-medium font-mono tabular-nums">{formatRupiah(c.total)}</span>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t-2 border-foreground flex justify-between items-center text-lg sm:text-xl font-bold text-foreground">
              <span>Laba / (Rugi) Bersih</span>
              <span
                className={`font-mono tabular-nums ${
                  netIncome >= 0 ? 'text-[#065f46] dark:text-[#6ee7b7]' : 'text-destructive'
                }`}
              >
                {formatRupiah(netIncome)}
              </span>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'aset' && <AsetTab />}
      {activeTab === 'laporan' && <LaporanTab />}
    </div>
  );
}
