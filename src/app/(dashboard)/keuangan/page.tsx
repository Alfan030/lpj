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
  Stamp,
} from 'lucide-react';
import { formatRupiah } from '@/utils/format';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';
import type { FiscalAssetGroup } from '@/lib/sptCoretaxEngine';

const FISCAL_GROUP_LABELS: Record<FiscalAssetGroup, string> = {
  kelompok_1: 'Kelompok 1 - 4 Tahun (25% Garis Lurus)',
  kelompok_2: 'Kelompok 2 - 8 Tahun (12,5% Garis Lurus)',
  kelompok_3: 'Kelompok 3 - 16 Tahun (6,25% Garis Lurus)',
  kelompok_4: 'Kelompok 4 - 20 Tahun (5% Garis Lurus)',
  bangunan_permanen: 'Bangunan Permanen - 20 Tahun (5%)',
  bangunan_non_permanen: 'Bangunan Non-Permanen - 10 Tahun (10%)',
};

const FISCAL_LIFE_YEARS: Record<FiscalAssetGroup, number> = {
  kelompok_1: 4,
  kelompok_2: 8,
  kelompok_3: 16,
  kelompok_4: 20,
  bangunan_permanen: 20,
  bangunan_non_permanen: 10,
};

function AsetTab() {
  const fixedAssets = useStore((state) => state.fixedAssets);
  const fixedAssetsLoading = useStore((state) => state.fixedAssetsLoading);
  const fetchFixedAssets = useStore((state) => state.fetchFixedAssets);
  const addFixedAsset = useStore((state) => state.addFixedAsset);
  const deleteFixedAsset = useStore((state) => state.deleteFixedAsset);
  const postMonthlyDepreciationJournal = useStore((state) => state.postMonthlyDepreciationJournal);

  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [tanggalPerolehan, setTanggalPerolehan] = useState(() => new Date().toISOString().split('T')[0]);
  const [harga, setHarga] = useState('');
  const [residu, setResidu] = useState('0');
  const [manfaat, setManfaat] = useState('4');
  const [fiscalGroup, setFiscalGroup] = useState<FiscalAssetGroup>('kelompok_1');
  const [saving, setSaving] = useState(false);
  const [postingDep, setPostingDep] = useState(false);

  useEffect(() => {
    fetchFixedAssets();
  }, [fetchFixedAssets]);

  const hitungPenyusutanKomersialBulan = (hargaBeli: number, nilaiResidu: number, masaManfaatTahun: number) => {
    if (masaManfaatTahun <= 0) return 0;
    return Math.max(0, (hargaBeli - nilaiResidu) / (masaManfaatTahun * 12));
  };

  const hitungPenyusutanFiskalBulan = (hargaBeli: number, group: FiscalAssetGroup) => {
    const years = FISCAL_LIFE_YEARS[group] || 4;
    return Math.max(0, hargaBeli / (years * 12));
  };

  const handleSimpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const costNum = Number(harga);
    const lifeNum = Number(manfaat);
    if (!nama.trim() || !tanggalPerolehan || costNum <= 0 || lifeNum <= 0) {
      toast.error('Lengkapi nama aset, tanggal perolehan, harga perolehan (> 0), dan masa manfaat.');
      return;
    }

    setSaving(true);
    try {
      const nextCode =
        kode.trim() || `AST-${String(fixedAssets.length + 1).padStart(3, '0')}`;
      await addFixedAsset({
        asset_code: nextCode,
        asset_name: nama.trim(),
        acquisition_date: tanggalPerolehan,
        acquisition_cost: costNum,
        residual_value: Math.max(0, Number(residu) || 0),
        commercial_life_years: lifeNum,
        fiscal_group: fiscalGroup,
        depreciation_method: 'straight_line',
      });
      toast.success('Aset tetap berhasil disimpan ke database fixed_assets.');
      setKode('');
      setNama('');
      setHarga('');
      setResidu('0');
      setManfaat('4');
    } catch (err: any) {
      toast.error('Gagal menyimpan aset: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setSaving(false);
    }
  };

  const handlePostingJurnalPenyusutan = async () => {
    if (postingDep) return;
    setPostingDep(true);
    try {
      const totalPosted = await postMonthlyDepreciationJournal();
      toast.success(
        `Jurnal penyusutan bulanan (${formatRupiah(totalPosted)}) berhasil diposting ke Buku Besar.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Gagal memposting jurnal penyusutan.');
    } finally {
      setPostingDep(false);
    }
  };

  const handleExportAssetsCsv = () => {
    if (fixedAssets.length === 0) return;
    const rows = [
      [
        'Kode Aset',
        'Nama Aset',
        'Tanggal Perolehan',
        'Kelompok Fiskal PMK 72/2023',
        'Harga Perolehan',
        'Nilai Residu',
        'Umur Komersial (Thn)',
        'Penyusutan Komersial/Bulan',
        'Penyusutan Fiskal/Bulan',
      ],
      ...fixedAssets.map((a) => [
        `"${a.asset_code}"`,
        `"${a.asset_name.replace(/"/g, '""')}"`,
        a.acquisition_date,
        a.fiscal_group,
        String(a.acquisition_cost),
        String(a.residual_value),
        String(a.commercial_life_years),
        String(
          Math.round(
            hitungPenyusutanKomersialBulan(
              a.acquisition_cost,
              a.residual_value,
              a.commercial_life_years
            )
          )
        ),
        String(Math.round(hitungPenyusutanFiskalBulan(a.acquisition_cost, a.fiscal_group))),
      ]),
    ];
    const csv = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Lampiran_9_Aset_Tetap_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Daftar aset tetap (Lampiran 9) berhasil diekspor ke CSV.');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs xl:col-span-1 h-fit">
        <div className="border-b border-border pb-3 mb-4">
          <h2 className="font-bold text-lg text-foreground">Registrasi Aset Tetap (PMK 72/2023)</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Tersimpan di tabel database <code className="font-mono">fixed_assets</code> dan terintegrasi langsung dengan Lampiran 9 SPT Tahunan Badan.
          </p>
        </div>

        <form onSubmit={handleSimpan} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="asset-kode" className="block text-sm font-medium text-foreground">
                Kode Aset
              </label>
              <Input
                id="asset-kode"
                value={kode}
                onChange={(e) => setKode(e.target.value)}
                placeholder="AST-001"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="asset-tgl" className="block text-sm font-medium text-foreground">
                Tanggal Perolehan <span className="text-destructive">*</span>
              </label>
              <Input
                id="asset-tgl"
                type="date"
                value={tanggalPerolehan}
                onChange={(e) => setTanggalPerolehan(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="asset-nama" className="block text-sm font-medium text-foreground">
              Nama Aset <span className="text-destructive">*</span>
            </label>
            <Input
              id="asset-nama"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Misal: Mesin Potong Plat / Kendaraan Operasional"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="asset-kelompok" className="block text-sm font-medium text-foreground">
              Kelompok Harta Fiskal (PMK 72/2023) <span className="text-destructive">*</span>
            </label>
            <select
              id="asset-kelompok"
              value={fiscalGroup}
              onChange={(e) => {
                const grp = e.target.value as FiscalAssetGroup;
                setFiscalGroup(grp);
                setManfaat(String(FISCAL_LIFE_YEARS[grp] || 4));
              }}
              className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              {Object.entries(FISCAL_GROUP_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="asset-harga" className="block text-sm font-medium text-foreground">
              Harga Perolehan (Rp) <span className="text-destructive">*</span>
            </label>
            <Input
              id="asset-harga"
              type="number"
              min="1"
              placeholder="0"
              className="font-mono tabular-nums"
              value={harga}
              onChange={(e) => setHarga(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="asset-residu" className="block text-sm font-medium text-foreground">
                Nilai Residu Komersial (Rp)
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
                Umur Komersial (Thn) <span className="text-destructive">*</span>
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
            <Button type="submit" className="w-full font-semibold" disabled={saving}>
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              Simpan Aset Tetap
            </Button>
          </div>
        </form>
      </div>

      <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden xl:col-span-2 flex flex-col">
        <div className="p-5 sm:p-6 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-lg text-foreground">Daftar Penyusutan Aset Tetap (Komersial vs Fiskal)</h2>
            <p className="text-xs text-muted-foreground">
              Selisih penyusutan komersial dan fiskal otomatis dihitung pada rekonsiliasi SPT Tahunan.
            </p>
          </div>
          {fixedAssets.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handlePostingJurnalPenyusutan}
                disabled={postingDep}
              >
                {postingDep ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Stamp className="w-4 h-4" aria-hidden="true" />
                )}
                Posting Jurnal Penyusutan Bulanan
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleExportAssetsCsv}>
                <Download className="w-4 h-4" aria-hidden="true" /> Ekspor CSV
              </Button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto flex-1">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Aset &amp; Tgl Perolehan</TableHead>
                <TableHead>Kelompok Fiskal</TableHead>
                <TableHead className="text-right">Harga Perolehan</TableHead>
                <TableHead className="text-right">Susut Komersial/Bln</TableHead>
                <TableHead className="text-right">Susut Fiskal/Bln</TableHead>
                <TableHead className="text-center w-20">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fixedAssetsLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-40 text-center text-muted-foreground">
                    Memuat daftar aset tetap...
                  </TableCell>
                </TableRow>
              ) : fixedAssets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-40 text-center text-muted-foreground whitespace-normal">
                    Belum ada aset tetap yang dicatat. Isi formulir di samping untuk menghitung penyusutan bulanan komersial &amp; fiskal PMK 72/2023.
                  </TableCell>
                </TableRow>
              ) : (
                fixedAssets.map((asset) => {
                  const commMonthly = hitungPenyusutanKomersialBulan(
                    asset.acquisition_cost,
                    asset.residual_value,
                    asset.commercial_life_years
                  );
                  const fiscMonthly = hitungPenyusutanFiskalBulan(
                    asset.acquisition_cost,
                    asset.fiscal_group
                  );
                  return (
                    <TableRow key={asset.id}>
                      <TableCell className="font-medium text-foreground">
                        <div>{asset.asset_name}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {asset.asset_code} &bull; {asset.acquisition_date} ({asset.commercial_life_years} thn)
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {FISCAL_GROUP_LABELS[asset.fiscal_group] || asset.fiscal_group}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatRupiah(asset.acquisition_cost)}
                      </TableCell>
                      <TableCell className="text-right text-destructive font-semibold font-mono tabular-nums">
                        {formatRupiah(commMonthly)}
                      </TableCell>
                      <TableCell className="text-right text-primary font-semibold font-mono tabular-nums">
                        {formatRupiah(fiscMonthly)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-destructive hover:text-destructive"
                          onClick={() => deleteFixedAsset(asset.id)}
                        >
                          Hapus
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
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
  const [coretaxMonth, setCoretaxMonth] = useState<string>('ALL');
  const [coretaxYear, setCoretaxYear] = useState<string>(() => String(new Date().getFullYear()));

  useEffect(() => {
    fetchDocuments();
    fetchJournals();
    fetchCoas();
  }, [fetchDocuments, fetchJournals, fetchCoas]);

  const neracaSummary = useMemo(() => {
    const getAccountBalance = (code: string, kelompok: string) => {
      const mutasi = journals.filter((j) => j.kode_akun === code);
      const isCreditNormal =
        kelompok === 'Kewajiban' ||
        kelompok === 'Ekuitas' ||
        kelompok === 'Pendapatan' ||
        code === '1-2002';
      return mutasi.reduce(
        (acc, curr) =>
          isCreditNormal
            ? curr.tipe_mutasi === 'KREDIT'
              ? acc + Number(curr.nominal)
              : acc - Number(curr.nominal)
            : curr.tipe_mutasi === 'DEBIT'
            ? acc + Number(curr.nominal)
            : acc - Number(curr.nominal),
        0
      );
    };

    const asetRows = coas
      .filter((c) => c.kelompok === 'Aset')
      .map((c) => {
        const raw = getAccountBalance(c.kode_akun, c.kelompok);
        const signed = c.kode_akun === '1-2002' ? -Math.abs(raw) : raw;
        return { ...c, balance: signed };
      });

    const kewajibanRows = coas
      .filter((c) => c.kelompok === 'Kewajiban')
      .map((c) => ({ ...c, balance: getAccountBalance(c.kode_akun, c.kelompok) }));

    const ekuitasRows = coas
      .filter((c) => c.kelompok === 'Ekuitas')
      .map((c) => ({ ...c, balance: getAccountBalance(c.kode_akun, c.kelompok) }));

    const totalPendapatan = coas
      .filter((c) => c.kelompok === 'Pendapatan')
      .reduce((acc, c) => acc + getAccountBalance(c.kode_akun, c.kelompok), 0);

    const totalBebanAndHpp = coas
      .filter((c) => c.kelompok === 'Beban' || c.kelompok === 'Biaya' || c.kelompok === 'HPP' || c.kelompok === 'Pajak')
      .reduce((acc, c) => acc + getAccountBalance(c.kode_akun, c.kelompok), 0);

    const labaBerjalan = totalPendapatan - totalBebanAndHpp;
    const totalAset = asetRows.reduce((a, r) => a + r.balance, 0);
    const totalKewajiban = kewajibanRows.reduce((a, r) => a + r.balance, 0);
    const totalEkuitas = ekuitasRows.reduce((a, r) => a + r.balance, 0) + labaBerjalan;

    return {
      asetRows,
      kewajibanRows,
      ekuitasRows,
      labaBerjalan,
      totalAset,
      totalKewajiban,
      totalEkuitas,
    };
  }, [coas, journals]);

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

      if (type === 'Laba Rugi') {
        const pendapatanCoas = coas.filter((c) => c.kelompok === 'Pendapatan');
        const hppCoas = coas.filter((c) => c.kelompok === 'HPP' || c.kode_akun === '5-0001');
        const bebanCoas = coas.filter(
          (c) => (c.kelompok === 'Beban' || c.kelompok === 'Biaya') && c.kode_akun !== '5-0001' && c.kode_akun !== '5-9001'
        );

        let totalPendapatan = 0;
        drawRow('PENDAPATAN USAHA', '', true);
        pendapatanCoas.forEach((c) => {
          const val = journals
            .filter((j) => j.kode_akun === c.kode_akun)
            .reduce((a, curr) => (curr.tipe_mutasi === 'KREDIT' ? a + Number(curr.nominal) : a - Number(curr.nominal)), 0);
          totalPendapatan += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Pendapatan', formatRupiah(totalPendapatan), true);
        y += 3;

        let totalHpp = 0;
        drawRow('HARGA POKOK PENJUALAN (HPP)', '', true);
        hppCoas.forEach((c) => {
          const val = journals
            .filter((j) => j.kode_akun === c.kode_akun)
            .reduce((a, curr) => (curr.tipe_mutasi === 'DEBIT' ? a + Number(curr.nominal) : a - Number(curr.nominal)), 0);
          totalHpp += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('LABA KOTOR', formatRupiah(totalPendapatan - totalHpp), true);
        y += 3;

        let totalBeban = 0;
        drawRow('BEBAN OPERASIONAL', '', true);
        bebanCoas.forEach((c) => {
          const val = journals
            .filter((j) => j.kode_akun === c.kode_akun)
            .reduce((a, curr) => (curr.tipe_mutasi === 'DEBIT' ? a + Number(curr.nominal) : a - Number(curr.nominal)), 0);
          totalBeban += val;
          drawRow(`  ${c.kode_akun} - ${c.nama_akun}`, formatRupiah(val));
        });
        drawRow('Total Beban Operasional', formatRupiah(totalBeban), true);
        y += 3;
        pdf.line(20, y - 3, 190, y - 3);
        drawRow('LABA / (RUGI) BERSIH', formatRupiah(totalPendapatan - totalHpp - totalBeban), true);
        pdf.save(`Laporan_Laba_Rugi_${new Date().toISOString().split('T')[0]}.pdf`);
      } else {
        drawRow('ASET', '', true);
        neracaSummary.asetRows.forEach((r) => {
          drawRow(`  ${r.kode_akun} - ${r.nama_akun}`, formatRupiah(r.balance));
        });
        drawRow('Total Aset', formatRupiah(neracaSummary.totalAset), true);
        y += 4;

        drawRow('KEWAJIBAN', '', true);
        neracaSummary.kewajibanRows.forEach((r) => {
          drawRow(`  ${r.kode_akun} - ${r.nama_akun}`, formatRupiah(r.balance));
        });
        drawRow('Total Kewajiban', formatRupiah(neracaSummary.totalKewajiban), true);
        y += 4;

        drawRow('EKUITAS', '', true);
        neracaSummary.ekuitasRows.forEach((r) => {
          drawRow(`  ${r.kode_akun} - ${r.nama_akun}`, formatRupiah(r.balance));
        });
        drawRow('  Laba / (Rugi) Periode Berjalan', formatRupiah(neracaSummary.labaBerjalan));
        drawRow('Total Ekuitas', formatRupiah(neracaSummary.totalEkuitas), true);
        y += 4;
        pdf.line(20, y - 3, 190, y - 3);
        drawRow(
          'TOTAL KEWAJIBAN & EKUITAS',
          formatRupiah(neracaSummary.totalKewajiban + neracaSummary.totalEkuitas),
          true
        );
        pdf.save(`Neraca_Keuangan_${new Date().toISOString().split('T')[0]}.pdf`);
      }

      toast.success(`PDF ${type} berhasil dibuat dan diunduh.`);
    } catch (err: any) {
      toast.error(`Gagal membuat PDF ${type}: ` + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setGeneratingReport(null);
    }
  };

  const handleDownloadCoreTax = () => {
    const invoices = documents.filter((d) => {
      if (d.tipe_dokumen !== 'Invoice') return false;
      if (!d.tanggal_dokumen) return true;
      const dt = new Date(d.tanggal_dokumen);
      const matchYear = !coretaxYear || String(dt.getFullYear()) === coretaxYear;
      const matchMonth =
        coretaxMonth === 'ALL' || String(dt.getMonth() + 1).padStart(2, '0') === coretaxMonth;
      return matchYear && matchMonth;
    });

    if (invoices.length === 0) {
      toast.error('Tidak ada data Invoice pada Masa Pajak yang dipilih.');
      return;
    }

    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += 'MasaPajak,TahunPajak,NomorFaktur,Tanggal,NPWPLawanTransaksi,NamaLawanTransaksi,DPP,DPPNilaiLain,PPN\n';

    invoices.forEach((inv) => {
      const dt = new Date(inv.tanggal_dokumen);
      const masa = String(dt.getMonth() + 1).padStart(2, '0');
      const tahun = dt.getFullYear();
      const dpp = Number(inv.dpp_amount) || 0;
      const dppNilaiLain = Math.round((11 / 12) * dpp);
      const row = [
        masa,
        tahun,
        inv.nomor_faktur_pajak || inv.nomor_internal,
        inv.tanggal_dokumen,
        inv.clients?.npwp || '',
        `"${(inv.clients?.nama_perusahaan || '').replace(/"/g, '""')}"`,
        dpp,
        dppNilaiLain,
        inv.ppn_amount || 0,
      ].join(',');
      csvContent += row + '\n';
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `CoreTax_Export_${coretaxYear}_${coretaxMonth}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success(`File CSV CoreTax DJP (${invoices.length} faktur) berhasil diunduh.`);
  };

  return (
    <div className="space-y-6">
      {/* Tabel Neraca langsung di UI sebelum tombol unduh PDF */}
      <section className="bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 mb-5">
          <div>
            <h2 className="font-bold text-lg text-foreground">Neraca Keuangan (Balance Sheet)</h2>
            <p className="text-xs text-muted-foreground">
              Posisi Aset, Kewajiban, dan Ekuitas secara real-time sebelum diunduh ke PDF.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => handleDownloadPDF('Neraca')}
            variant="default"
            size="sm"
            disabled={generatingReport !== null}
          >
            {generatingReport === 'Neraca' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            Unduh PDF Neraca
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-border rounded-xl p-4 space-y-2">
            <h3 className="font-bold text-sm text-primary border-b border-border pb-2">
              ASET (AKTIVA)
            </h3>
            {neracaSummary.asetRows.map((r) => (
              <div key={r.kode_akun} className="flex justify-between text-sm py-1 border-b border-dashed border-border">
                <span>
                  <span className="font-mono text-xs text-muted-foreground mr-2">{r.kode_akun}</span>
                  {r.nama_akun}
                </span>
                <span className="font-mono tabular-nums font-medium">{formatRupiah(r.balance)}</span>
              </div>
            ))}
            <div className="flex justify-between font-bold text-sm pt-2">
              <span>TOTAL ASET</span>
              <span className="font-mono tabular-nums text-primary">{formatRupiah(neracaSummary.totalAset)}</span>
            </div>
          </div>

          <div className="border border-border rounded-xl p-4 space-y-4">
            <div className="space-y-2">
              <h3 className="font-bold text-sm text-destructive border-b border-border pb-2">
                KEWAJIBAN (LIABILITAS)
              </h3>
              {neracaSummary.kewajibanRows.map((r) => (
                <div key={r.kode_akun} className="flex justify-between text-sm py-1 border-b border-dashed border-border">
                  <span>
                    <span className="font-mono text-xs text-muted-foreground mr-2">{r.kode_akun}</span>
                    {r.nama_akun}
                  </span>
                  <span className="font-mono tabular-nums font-medium">{formatRupiah(r.balance)}</span>
                </div>
              ))}
              <div className="flex justify-between font-semibold text-sm pt-1">
                <span>Subtotal Kewajiban</span>
                <span className="font-mono tabular-nums">{formatRupiah(neracaSummary.totalKewajiban)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-bold text-sm text-[#065f46] dark:text-[#6ee7b7] border-b border-border pb-2">
                EKUITAS (MODAL)
              </h3>
              {neracaSummary.ekuitasRows.map((r) => (
                <div key={r.kode_akun} className="flex justify-between text-sm py-1 border-b border-dashed border-border">
                  <span>
                    <span className="font-mono text-xs text-muted-foreground mr-2">{r.kode_akun}</span>
                    {r.nama_akun}
                  </span>
                  <span className="font-mono tabular-nums font-medium">{formatRupiah(r.balance)}</span>
                </div>
              ))}
              <div className="flex justify-between text-sm py-1 border-b border-dashed border-border">
                <span>Laba / (Rugi) Periode Berjalan</span>
                <span className="font-mono tabular-nums font-medium">
                  {formatRupiah(neracaSummary.labaBerjalan)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-sm pt-2">
                <span>TOTAL KEWAJIBAN &amp; EKUITAS</span>
                <span className="font-mono tabular-nums text-[#065f46] dark:text-[#6ee7b7]">
                  {formatRupiah(neracaSummary.totalKewajiban + neracaSummary.totalEkuitas)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-border flex items-center gap-3">
            <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
            <div>
              <h2 className="font-bold text-lg text-foreground">Unduh PDF Laporan Keuangan</h2>
              <p className="text-xs text-muted-foreground">
                Cetakan resmi Laba Rugi dan Neraca dari jurnal double-entry aktif.
              </p>
            </div>
          </div>
          <div className="p-5 sm:p-6 space-y-3 flex-1">
            <div className="flex items-center justify-between gap-3 p-4 border border-border rounded-xl bg-background/50">
              <div>
                <span className="block font-semibold text-foreground text-sm">Laporan Laba Rugi</span>
                <span className="block text-xs text-muted-foreground">Rekap pendapatan, HPP, dan beban usaha</span>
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
              <h2 className="font-bold text-lg text-foreground">Ekspor Pajak CoreTax DJP (e-Faktur CSV)</h2>
              <p className="text-xs text-muted-foreground">
                Filter berdasarkan Masa Pajak (Bulan &amp; Tahun) beserta DPP Nilai Lain 11/12.
              </p>
            </div>
          </div>
          <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="coretax-month" className="text-xs font-semibold text-muted-foreground">
                  Masa Pajak (Bulan)
                </label>
                <select
                  id="coretax-month"
                  value={coretaxMonth}
                  onChange={(e) => setCoretaxMonth(e.target.value)}
                  className="flex min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
                >
                  <option value="ALL">Semua Masa (1 - 12)</option>
                  {Array.from({ length: 12 }).map((_, idx) => {
                    const m = String(idx + 1).padStart(2, '0');
                    return (
                      <option key={m} value={m}>
                        Masa {m}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="coretax-year" className="text-xs font-semibold text-muted-foreground">
                  Tahun Pajak
                </label>
                <Input
                  id="coretax-year"
                  type="number"
                  value={coretaxYear}
                  onChange={(e) => setCoretaxYear(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>

            <Button type="button" onClick={handleDownloadCoreTax} size="lg" className="w-full font-semibold">
              <Download className="w-4 h-4" aria-hidden="true" /> Unduh CSV CoreTax DJP
            </Button>
          </div>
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
    if (saving) return;

    const nominalValue = Number(nominal);
    if (!Number.isFinite(nominalValue) || nominalValue <= 0) {
      toast.error('Nominal transaksi wajib lebih besar dari Rp0.');
      return;
    }
    if (!coa) {
      toast.error('Pilih kategori akun lawan (COA) terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      await saveJournal({
        tanggal: date,
        jenis_transaksi: type,
        nominal: nominalValue,
        kategori_akun: coa,
        keterangan,
      });
      toast.success('Transaksi berhasil dicatat ke jurnal.');
      setNominal('');
      setKeterangan('');
      fetchJournals();
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mencatat transaksi.');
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
            Nominal (Rp) <span className="text-destructive">*</span>
          </label>
          <Input
            id="jurnal-nominal"
            type="number"
            min="1"
            step="any"
            value={nominal}
            onChange={(e) => setNominal(e.target.value)}
            placeholder="Misal: 1500000"
            className="font-mono tabular-nums"
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="jurnal-coa" className="block text-sm font-medium text-foreground">
            Akun Lawan (COA) <span className="text-destructive">*</span>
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
  const [glStartDate, setGlStartDate] = useState<string>('');
  const [glEndDate, setGlEndDate] = useState<string>('');
  const [lrMonth, setLrMonth] = useState<string>('ALL');
  const [lrYear, setLrYear] = useState<string>('ALL');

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

  // Buku Besar dengan Saldo Berjalan (Running Balance) & Filter Tanggal
  const generalLedgerRows = useMemo(() => {
    const selectedAccount = coas.find((c) => c.kode_akun === selectedCoa);
    const isCreditNormal =
      selectedAccount?.kelompok === 'Kewajiban' ||
      selectedAccount?.kelompok === 'Ekuitas' ||
      selectedAccount?.kelompok === 'Pendapatan' ||
      selectedCoa === '1-2002';

    const accountJournals = [...journals]
      .filter((j) => j.kode_akun === selectedCoa)
      .sort((a, b) => {
        const dDiff =
          new Date(a.tanggal_transaksi).getTime() - new Date(b.tanggal_transaksi).getTime();
        return dDiff !== 0 ? dDiff : Number(a.id) - Number(b.id);
      });

    let running = 0;
    const withBalance = accountJournals.map((j) => {
      const amount = Number(j.nominal) || 0;
      const delta = isCreditNormal
        ? j.tipe_mutasi === 'KREDIT'
          ? amount
          : -amount
        : j.tipe_mutasi === 'DEBIT'
        ? amount
        : -amount;
      running += delta;
      return { ...j, running_balance: running };
    });

    return withBalance
      .filter((j) => {
        if (glStartDate && j.tanggal_transaksi < glStartDate) return false;
        if (glEndDate && j.tanggal_transaksi > glEndDate) return false;
        return true;
      })
      .reverse();
  }, [journals, coas, selectedCoa, glStartDate, glEndDate]);

  // Laba / Rugi dengan Filter Periode, HPP (COGS), Laba Kotor, Laba Usaha, dan Pajak Kini
  const labaRugiData = useMemo(() => {
    const filteredJournals = journals.filter((j) => {
      if (!j.tanggal_transaksi) return true;
      const dt = new Date(j.tanggal_transaksi);
      const matchYear = lrYear === 'ALL' || String(dt.getFullYear()) === lrYear;
      const matchMonth =
        lrMonth === 'ALL' || String(dt.getMonth() + 1).padStart(2, '0') === lrMonth;
      return matchYear && matchMonth;
    });

    const pRows = coas
      .filter((c) => c.kelompok === 'Pendapatan')
      .map((c) => {
        const mutasi = filteredJournals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) =>
            curr.tipe_mutasi === 'KREDIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal),
          0
        );
        return { ...c, total };
      });

    const hppRows = coas
      .filter((c) => c.kelompok === 'HPP' || c.kode_akun === '5-0001')
      .map((c) => {
        const mutasi = filteredJournals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) =>
            curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal),
          0
        );
        return { ...c, total };
      });

    const bRows = coas
      .filter(
        (c) =>
          (c.kelompok === 'Beban' || c.kelompok === 'Biaya') &&
          c.kode_akun !== '5-0001' &&
          c.kode_akun !== '5-9001'
      )
      .map((c) => {
        const mutasi = filteredJournals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) =>
            curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal),
          0
        );
        return { ...c, total };
      });

    const pajakRows = coas
      .filter((c) => c.kelompok === 'Pajak' || c.kode_akun === '5-9001')
      .map((c) => {
        const mutasi = filteredJournals.filter((j) => j.kode_akun === c.kode_akun);
        const total = mutasi.reduce(
          (acc, curr) =>
            curr.tipe_mutasi === 'DEBIT' ? acc + Number(curr.nominal) : acc - Number(curr.nominal),
          0
        );
        return { ...c, total };
      });

    const totalPendapatan = pRows.reduce((a, r) => a + r.total, 0);
    const totalHpp = hppRows.reduce((a, r) => a + r.total, 0);
    const labaKotor = totalPendapatan - totalHpp;
    const totalBebanUsaha = bRows.reduce((a, r) => a + r.total, 0);
    const labaUsaha = labaKotor - totalBebanUsaha;
    const totalPajakKini = pajakRows.reduce((a, r) => a + r.total, 0);
    const netIncome = labaUsaha - totalPajakKini;

    return {
      pendapatanRows: pRows,
      hppRows,
      bebanRows: bRows,
      pajakRows,
      totalPendapatan,
      totalHpp,
      labaKotor,
      totalBebanUsaha,
      labaUsaha,
      totalPajakKini,
      netIncome,
    };
  }, [coas, journals, lrMonth, lrYear]);

  const tabs: { id: 'kas' | 'bukubesar' | 'labarugi' | 'aset' | 'laporan'; label: string; icon: any }[] = [
    { id: 'kas', label: 'Kas & Bank', icon: DollarSign },
    { id: 'bukubesar', label: 'Buku Besar', icon: BookOpen },
    { id: 'labarugi', label: 'Laba / Rugi', icon: BarChart3 },
    { id: 'aset', label: 'Aset Tetap', icon: Package },
    { id: 'laporan', label: 'Neraca & Ekspor', icon: FileText },
  ];

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Keuangan &amp; Akuntansi
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Pencatatan jurnal double-entry, buku besar dengan saldo berjalan, aset tetap PMK 72/2023, dan laporan keuangan.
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
                <p className="text-sm font-medium opacity-90">Kas &amp; Bank (1-1001)</p>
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
                              {j.kode_akun} - {j.coa?.nama_akun || coas.find((c) => c.kode_akun === j.kode_akun)?.nama_akun}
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
            Buku Besar per Akun dengan Saldo Berjalan (General Ledger)
          </h2>
          <div className="flex flex-wrap items-end gap-4 mb-5">
            <div className="space-y-1.5 w-full sm:w-80">
              <label htmlFor="gl-coa-select" className="text-xs font-semibold text-muted-foreground">
                Pilih Akun COA
              </label>
              <select
                id="gl-coa-select"
                className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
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
            <div className="space-y-1.5 w-full sm:w-44">
              <label htmlFor="gl-start-date" className="text-xs font-semibold text-muted-foreground">
                Dari Tanggal
              </label>
              <Input
                id="gl-start-date"
                type="date"
                value={glStartDate}
                onChange={(e) => setGlStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 w-full sm:w-44">
              <label htmlFor="gl-end-date" className="text-xs font-semibold text-muted-foreground">
                Sampai Tanggal
              </label>
              <Input
                id="gl-end-date"
                type="date"
                value={glEndDate}
                onChange={(e) => setGlEndDate(e.target.value)}
              />
            </div>
            {(glStartDate || glEndDate) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setGlStartDate('');
                  setGlEndDate('');
                }}
              >
                Reset Tanggal
              </Button>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Keterangan</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Kredit</TableHead>
                  <TableHead className="text-right">Saldo Berjalan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {generalLedgerRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                      Belum ada mutasi pada akun {selectedCoa} untuk rentang tanggal yang dipilih.
                    </TableCell>
                  </TableRow>
                ) : (
                  generalLedgerRows.map((j: any) => (
                    <TableRow key={j.id}>
                      <TableCell className="font-medium text-muted-foreground whitespace-nowrap">
                        {format(new Date(j.tanggal_transaksi), 'dd MMM yyyy', { locale: id })}
                      </TableCell>
                      <TableCell className="text-foreground">{j.keterangan}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-[#065f46] dark:text-[#6ee7b7]">
                        {j.tipe_mutasi === 'DEBIT' ? formatRupiah(j.nominal) : '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-destructive">
                        {j.tipe_mutasi === 'KREDIT' ? formatRupiah(j.nominal) : '-'}
                      </TableCell>
                      <TableCell className="text-right font-bold font-mono tabular-nums text-foreground">
                        {formatRupiah(j.running_balance)}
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
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b border-border pb-4">
            <div>
              <h2 className="font-bold text-lg text-foreground">
                Laporan Laba / Rugi Komersial
              </h2>
              <p className="text-xs text-muted-foreground">
                Pemisahan Pendapatan, HPP (COGS), Laba Kotor, Beban Operasional, Laba Usaha, dan Pajak Kini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter bulan Laba Rugi"
                value={lrMonth}
                onChange={(e) => setLrMonth(e.target.value)}
                className="flex min-h-10 rounded-lg border border-input bg-card px-3 py-1.5 text-sm text-foreground"
              >
                <option value="ALL">Semua Bulan</option>
                {Array.from({ length: 12 }).map((_, i) => {
                  const m = String(i + 1).padStart(2, '0');
                  return (
                    <option key={m} value={m}>
                      Bulan {m}
                    </option>
                  );
                })}
              </select>
              <select
                aria-label="Filter tahun Laba Rugi"
                value={lrYear}
                onChange={(e) => setLrYear(e.target.value)}
                className="flex min-h-10 rounded-lg border border-input bg-card px-3 py-1.5 text-sm text-foreground"
              >
                <option value="ALL">Semua Tahun</option>
                {[new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2].map((y) => (
                  <option key={y} value={String(y)}>
                    Tahun {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-6 max-w-3xl">
            <div>
              <h3 className="text-[#065f46] dark:text-[#6ee7b7] font-bold mb-2 text-sm border-b border-border pb-2">
                1. Pendapatan Usaha
              </h3>
              {labaRugiData.pendapatanRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2 border-b border-border border-dashed text-sm text-foreground"
                >
                  <span>
                    <span className="font-mono text-muted-foreground mr-2">{c.kode_akun}</span>
                    {c.nama_akun}
                  </span>
                  <span className="font-medium font-mono tabular-nums">{formatRupiah(c.total)}</span>
                </div>
              ))}
              <div className="flex justify-between py-2 font-semibold text-sm">
                <span>Total Pendapatan Usaha</span>
                <span className="font-mono tabular-nums">{formatRupiah(labaRugiData.totalPendapatan)}</span>
              </div>
            </div>

            <div>
              <h3 className="text-amber-700 dark:text-amber-400 font-bold mb-2 text-sm border-b border-border pb-2">
                2. Harga Pokok Penjualan (HPP / COGS)
              </h3>
              {labaRugiData.hppRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2 border-b border-border border-dashed text-sm text-foreground"
                >
                  <span>
                    <span className="font-mono text-muted-foreground mr-2">{c.kode_akun}</span>
                    {c.nama_akun}
                  </span>
                  <span className="font-medium font-mono tabular-nums">{formatRupiah(c.total)}</span>
                </div>
              ))}
              <div className="flex justify-between py-2.5 px-3 mt-2 rounded-lg bg-muted/60 font-bold text-sm">
                <span>LABA KOTOR (GROSS PROFIT)</span>
                <span className="font-mono tabular-nums">{formatRupiah(labaRugiData.labaKotor)}</span>
              </div>
            </div>

            <div>
              <h3 className="text-destructive font-bold mb-2 text-sm border-b border-border pb-2">
                3. Beban Operasional &amp; Umum
              </h3>
              {labaRugiData.bebanRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2 border-b border-border border-dashed text-sm text-foreground"
                >
                  <span>
                    <span className="font-mono text-muted-foreground mr-2">{c.kode_akun}</span>
                    {c.nama_akun}
                  </span>
                  <span className="font-medium font-mono tabular-nums">{formatRupiah(c.total)}</span>
                </div>
              ))}
              <div className="flex justify-between py-2.5 px-3 mt-2 rounded-lg bg-muted/60 font-bold text-sm">
                <span>LABA USAHA (OPERATING INCOME)</span>
                <span className="font-mono tabular-nums">{formatRupiah(labaRugiData.labaUsaha)}</span>
              </div>
            </div>

            <div>
              <h3 className="text-muted-foreground font-bold mb-2 text-sm border-b border-border pb-2">
                4. Beban Pajak Penghasilan Kini
              </h3>
              {labaRugiData.pajakRows.map((c) => (
                <div
                  key={c.kode_akun}
                  className="flex justify-between py-2 border-b border-border border-dashed text-sm text-foreground"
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
              <span>Laba / (Rugi) Bersih Setelah Pajak</span>
              <span
                className={`font-mono tabular-nums ${
                  labaRugiData.netIncome >= 0 ? 'text-[#065f46] dark:text-[#6ee7b7]' : 'text-destructive'
                }`}
              >
                {formatRupiah(labaRugiData.netIncome)}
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
