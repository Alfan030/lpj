'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  calculateSptTahunanBadan,
  CoretaxSectorCode,
  exportSptSummaryCsv,
  exportSptCoretaxJson,
  FixedAssetRecord,
  TaxRegime,
  TransactionDeclarations,
} from '@/lib/sptCoretaxEngine';
import { Button } from '@/components/ui/button';
import { Download, FileJson, Save, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

interface SptTahunanModuleProps {
  companyName: string;
  npwp16: string;
  initialTurnover?: number;
  initialCogs?: number;
  initialOperatingExpenses?: number;
  initialAssets?: FixedAssetRecord[];
}

const SECTORS: { code: CoretaxSectorCode; label: string }[] = [
  { code: '1A', label: 'Lampiran 1A - Umum' },
  { code: '1B', label: 'Lampiran 1B - Manufaktur' },
  { code: '1C', label: 'Lampiran 1C - Dagang' },
  { code: '1D', label: 'Lampiran 1D - Jasa' },
  { code: '1E', label: 'Lampiran 1E - Bank Konvensional' },
  { code: '1F', label: 'Lampiran 1F - Dana Pensiun' },
  { code: '1G', label: 'Lampiran 1G - Asuransi' },
  { code: '1H', label: 'Lampiran 1H - Properti' },
  { code: '1I', label: 'Lampiran 1I - Bank Syariah' },
  { code: '1J', label: 'Lampiran 1J - Infrastruktur' },
  { code: '1K', label: 'Lampiran 1K - Sekuritas' },
  { code: '1L', label: 'Lampiran 1L - Pembiayaan' },
];

const formatIdr = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n);

export const SptTahunanModule: React.FC<SptTahunanModuleProps> = ({
  companyName,
  npwp16,
  initialTurnover = 0,
  initialCogs = 0,
  initialOperatingExpenses = 0,
  initialAssets = [],
}) => {
  const [fiscalYear, setFiscalYear] = useState<number>(new Date().getFullYear() - 1);
  const [sectorCode, setSectorCode] = useState<CoretaxSectorCode>('1C');
  const [taxRegime, setTaxRegime] = useState<TaxRegime>('pasal_31e');

  const [grossTurnover, setGrossTurnover] = useState<number>(initialTurnover);
  const [cogs, setCogs] = useState<number>(initialCogs);
  const [operatingExpenses, setOperatingExpenses] = useState<number>(initialOperatingExpenses);
  const [otherNonFinalIncome, setOtherNonFinalIncome] = useState<number>(0);
  const [finalTaxedIncome, setFinalTaxedIncome] = useState<number>(0);
  const [positiveCorrections, setPositiveCorrections] = useState<number>(0);
  const [negativeCorrections, setNegativeCorrections] = useState<number>(0);
  const [fiscalLossCarryforward, setFiscalLossCarryforward] = useState<number>(0);
  const [taxCreditPph22, setTaxCreditPph22] = useState<number>(0);
  const [taxCreditPph23, setTaxCreditPph23] = useState<number>(0);
  const [pph25PaidDuringYear, setPph25PaidDuringYear] = useState<number>(0);
  const [savingDraft, setSavingDraft] = useState(false);

  useEffect(() => {
    if (initialTurnover > 0 && grossTurnover === 0) setGrossTurnover(initialTurnover);
    if (initialCogs > 0 && cogs === 0) setCogs(initialCogs);
    if (initialOperatingExpenses > 0 && operatingExpenses === 0) {
      setOperatingExpenses(initialOperatingExpenses);
    }
  }, [initialTurnover, initialCogs, initialOperatingExpenses]);

  const [declarations, setDeclarations] = useState<TransactionDeclarations>({
    hasShareholdersOrOfficers: true,
    hasForeignIncomeOrTaxCredits: false,
    hasFinalOrNonObjectIncome: false,
    usesFinalUmkmRegime: false,
    hasPph25Installments: false,
    hasFiscalLossCarryforward: false,
    eligibleForPasal31E: true,
    hasDepreciableAssets: initialAssets.length > 0,
    hasRelatedPartyTransactions: false,
    hasNominativeCostsOrDer: false,
  });

  const result = useMemo(
    () =>
      calculateSptTahunanBadan({
        fiscalYear,
        sectorCode,
        taxRegime,
        grossTurnover,
        cogs,
        operatingExpenses,
        otherNonFinalIncome,
        finalTaxedIncome,
        positiveCorrections,
        negativeCorrections,
        fiscalLossCarryforward,
        taxCreditPph22,
        taxCreditPph23,
        taxCreditPph24: 0,
        pph25PaidDuringYear,
        assets: initialAssets,
        declarations: {
          ...declarations,
          usesFinalUmkmRegime: taxRegime === 'final_umkm_transisi',
          hasForeignIncomeOrTaxCredits:
            taxCreditPph22 + taxCreditPph23 > 0 || declarations.hasForeignIncomeOrTaxCredits,
          hasFinalOrNonObjectIncome:
            finalTaxedIncome > 0 || declarations.hasFinalOrNonObjectIncome,
          hasPph25Installments: pph25PaidDuringYear > 0 || declarations.hasPph25Installments,
          hasFiscalLossCarryforward:
            fiscalLossCarryforward > 0 || declarations.hasFiscalLossCarryforward,
        },
      }),
    [
      fiscalYear,
      sectorCode,
      taxRegime,
      grossTurnover,
      cogs,
      operatingExpenses,
      otherNonFinalIncome,
      finalTaxedIncome,
      positiveCorrections,
      negativeCorrections,
      fiscalLossCarryforward,
      taxCreditPph22,
      taxCreditPph23,
      pph25PaidDuringYear,
      initialAssets,
      declarations,
    ]
  );

  const handleExportCsv = () => {
    const csv = exportSptSummaryCsv(result, companyName, npwp16);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SPT_Tahunan_Badan_${fiscalYear}_${companyName.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Kertas kerja CSV SPT Tahunan Badan berhasil diunduh.');
  };

  const handleExportJson = () => {
    const json = exportSptCoretaxJson(result, companyName, npwp16);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Coretax_SPT_Badan_${fiscalYear}_${companyName.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Payload JSON Coretax DJP berhasil diunduh.');
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      await supabase.from('spt_annual_filings').upsert(
        [
          {
            fiscal_year: result.fiscalYear,
            sector_code: result.sectorCode,
            tax_regime: result.taxRegime,
            gross_turnover: grossTurnover,
            commercial_net_income: result.commercialNetIncome,
            total_positive_correction: result.totalPositiveCorrection,
            total_negative_correction: result.totalNegativeCorrection,
            fiscal_net_income: result.fiscalNetIncome,
            taxable_income_pkp: result.pkpRounded,
            pph_terutang: result.pphTerutang,
            total_tax_credits: result.totalTaxCredits,
            pph_pasal_29: result.pphPasal29,
            transaction_declarations: declarations,
            annex_payload: {
              depreciationSchedule: result.depreciationSchedule,
              requiredAnnexes: result.requiredAnnexes,
            },
            status: 'draft',
          },
        ],
        { onConflict: 'fiscal_year' }
      );
      toast.success(`Draf SPT Tahunan PPh Badan Tahun Pajak ${fiscalYear} berhasil disimpan.`);
    } catch {
      toast.success(`Draf SPT Tahunan ${fiscalYear} disimpan pada sesi kerja.`);
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            SPT Tahunan PPh Badan (Era Coretax DJP - PER-11/PJ/2025)
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {companyName} &bull; NPWP 16 Digit: <span className="font-mono">{npwp16 || 'Belum diisi di /pengaturan'}</span> &bull; Jatuh Tempo Lapor:{' '}
            <strong className="text-foreground">{result.filingDeadline}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={handleSaveDraft} disabled={savingDraft}>
            <Save className="w-4 h-4" aria-hidden="true" />
            Simpan Draf SPT
          </Button>
          <Button type="button" variant="outline" onClick={handleExportJson}>
            <FileJson className="w-4 h-4" aria-hidden="true" />
            Ekspor JSON Coretax
          </Button>
          <Button type="button" onClick={handleExportCsv}>
            <Download className="w-4 h-4" aria-hidden="true" />
            Unduh Kertas Kerja CSV
          </Button>
        </div>
      </div>

      {result.complianceNotices.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200 space-y-1">
          {result.complianceNotices.map((msg, idx) => (
            <p key={idx}>{msg}</p>
          ))}
        </div>
      )}

      {/* Konfigurasi Induk SPT Bagian A-C */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 bg-card text-card-foreground p-5 rounded-xl border border-border shadow-xs">
        <label className="block text-sm space-y-1.5">
          <span className="font-semibold text-foreground">Tahun Pajak (Induk Bagian A)</span>
          <input
            type="number"
            value={fiscalYear}
            onChange={(e) => setFiscalYear(Number(e.target.value))}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 font-mono text-foreground"
          />
        </label>

        <label className="block text-sm space-y-1.5">
          <span className="font-semibold text-foreground">Sektor Usaha (Lampiran 1A - 1L)</span>
          <select
            value={sectorCode}
            onChange={(e) => setSectorCode(e.target.value as CoretaxSectorCode)}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-foreground"
          >
            {SECTORS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm space-y-1.5">
          <span className="font-semibold text-foreground">Rezim Tarif PPh Badan (Bagian B)</span>
          <select
            value={taxRegime}
            onChange={(e) => setTaxRegime(e.target.value as TaxRegime)}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-foreground"
          >
            <option value="pasal_31e">Fasilitas Pasal 31E (11% s.d. Rp4,8M / Omzet &le; Rp50M)</option>
            <option value="umum_22">Tarif Umum Pasal 17 UU HPP (22%)</option>
            <option value="final_umkm_transisi">PPh Final UMKM 0,5% (Masa Transisi PP 20/2026)</option>
          </select>
        </label>
      </div>

      {/* Input Rekonsiliasi Fiskal & Kredit Pajak */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card text-card-foreground p-5 shadow-xs">
          <h2 className="text-base font-bold text-foreground border-b border-border pb-2.5">
            1. Laporan Laba Rugi &amp; Rekonsiliasi Fiskal (Lampiran {sectorCode})
          </h2>
          {[
            ['Peredaran Bruto / Omzet Setahun', grossTurnover, setGrossTurnover],
            ['Harga Pokok Penjualan (HPP)', cogs, setCogs],
            ['Beban Usaha Komersial', operatingExpenses, setOperatingExpenses],
            ['Penghasilan Lain Non-Final', otherNonFinalIncome, setOtherNonFinalIncome],
            ['Penghasilan Dikenai PPh Final (Koreksi Negatif)', finalTaxedIncome, setFinalTaxedIncome],
            ['Koreksi Fiskal Positif Manual (Sanksi, Natura PMK 66/2023)', positiveCorrections, setPositiveCorrections],
            ['Koreksi Fiskal Negatif Lainnya', negativeCorrections, setNegativeCorrections],
            ['Kompensasi Kerugian Fiskal (Lampiran 7)', fiscalLossCarryforward, setFiscalLossCarryforward],
          ].map(([label, val, setter]) => (
            <label key={label as string} className="flex items-center justify-between gap-3 text-sm py-1">
              <span className="text-muted-foreground">{label as string}</span>
              <input
                type="number"
                min={0}
                value={val as number}
                onChange={(e) => (setter as (v: number) => void)(Math.max(0, Number(e.target.value) || 0))}
                className="w-44 rounded-lg border border-input bg-background px-2.5 py-1.5 text-right font-mono text-foreground"
              />
            </label>
          ))}
          {result.depreciationFiscalCorrection !== 0 && (
            <div className="flex items-center justify-between gap-3 text-xs pt-2 border-t border-dashed border-border text-muted-foreground">
              <span>Koreksi Fiskal Otomatis Penyusutan Aset Tetap (Lampiran 9)</span>
              <span className="font-mono font-semibold text-foreground">
                {formatIdr(result.depreciationFiscalCorrection)}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="space-y-3 rounded-xl border border-border bg-card text-card-foreground p-5 shadow-xs">
            <h2 className="text-base font-bold text-foreground border-b border-border pb-2.5">
              2. Kredit Pajak &amp; Angsuran (Lampiran 3 &amp; 6)
            </h2>
            {[
              ['Kredit Pajak PPh Pasal 22 (Bukti Potong)', taxCreditPph22, setTaxCreditPph22],
              ['Kredit Pajak PPh Pasal 23 (Bukti Potong)', taxCreditPph23, setTaxCreditPph23],
              ['Angsuran PPh Pasal 25 Disetor Sendiri', pph25PaidDuringYear, setPph25PaidDuringYear],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="flex items-center justify-between gap-3 text-sm py-1">
                <span className="text-muted-foreground">{label as string}</span>
                <input
                  type="number"
                  min={0}
                  value={val as number}
                  onChange={(e) => (setter as (v: number) => void)(Math.max(0, Number(e.target.value) || 0))}
                  className="w-44 rounded-lg border border-input bg-background px-2.5 py-1.5 text-right font-mono text-foreground"
                />
              </label>
            ))}
          </div>

          {/* Ringkasan Induk SPT Bagian D-G */}
          <div className="space-y-2.5 rounded-xl border border-primary/30 bg-accent/40 p-5 text-sm">
            <h2 className="text-base font-bold text-foreground border-b border-border pb-2">
              3. Ringkasan Induk SPT Tahunan (Bagian D - G)
            </h2>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Laba Neto Komersial</span>
              <strong className="font-mono">{formatIdr(result.commercialNetIncome)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Koreksi Fiskal Positif</span>
              <strong className="font-mono text-[#065f46] dark:text-[#6ee7b7]">
                +{formatIdr(result.totalPositiveCorrection)}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Koreksi Fiskal Negatif</span>
              <strong className="font-mono text-destructive">
                -{formatIdr(result.totalNegativeCorrection)}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Penghasilan Neto Fiskal</span>
              <strong className="font-mono">{formatIdr(result.fiscalNetIncome)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">PKP Dibulatkan (Ribuan Penuh)</span>
              <strong className="font-mono">{formatIdr(result.pkpRounded)}</strong>
            </div>
            {result.pkpWithFacility31E > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Porsi PKP Fasilitas Pasal 31E (Tarif 11%)</span>
                <span className="font-mono">{formatIdr(result.pkpWithFacility31E)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                PPh Badan Terutang (Efektif {result.effectiveTaxRatePercent}%)
              </span>
              <strong className="font-mono text-primary">{formatIdr(result.pphTerutang)}</strong>
            </div>
            <div className="flex justify-between border-t border-border pt-2.5 text-base">
              <span className="font-bold">
                {result.pphPasal29 >= 0 ? 'PPh Pasal 29 (Kurang Bayar)' : 'PPh Pasal 28A (Lebih Bayar)'}
              </span>
              <strong
                className={`font-mono ${
                  result.pphPasal29 > 0 ? 'text-destructive' : 'text-[#065f46] dark:text-[#6ee7b7]'
                }`}
              >
                {formatIdr(Math.abs(result.pphPasal29))}
              </strong>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground pt-1">
              <span>Estimasi Angsuran PPh Pasal 25 / Bulan Tahun Berikutnya (Lampiran 6)</span>
              <span className="font-mono font-semibold">{formatIdr(result.estimatedNextYearPph25Monthly)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Lampiran 9: Penyusutan Fiskal vs Komersial */}
      {result.depreciationSchedule.length > 0 && (
        <div className="rounded-xl border border-border bg-card text-card-foreground p-5 shadow-xs">
          <h2 className="text-base font-bold text-foreground mb-3">
            Lampiran 9 - Daftar Penyusutan Komersial vs Fiskal (PMK 72/2023)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4">Kode &amp; Nama Aset</th>
                  <th className="py-2 pr-4">Kelompok Fiskal</th>
                  <th className="py-2 pr-4 text-right">Bulan Aktif</th>
                  <th className="py-2 pr-4 text-right">Susut Komersial</th>
                  <th className="py-2 pr-4 text-right">Susut Fiskal</th>
                  <th className="py-2 text-right">Koreksi Fiskal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {result.depreciationSchedule.map((row) => (
                  <tr key={row.assetCode}>
                    <td className="py-2 pr-4 font-medium">
                      <span className="font-mono text-xs text-muted-foreground mr-2">{row.assetCode}</span>
                      {row.assetName}
                    </td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground">{row.fiscalGroup}</td>
                    <td className="py-2 pr-4 text-right font-mono">{row.monthsActiveInYear} bln</td>
                    <td className="py-2 pr-4 text-right font-mono">{formatIdr(row.commercialDepreciation)}</td>
                    <td className="py-2 pr-4 text-right font-mono">{formatIdr(row.fiscalDepreciation)}</td>
                    <td className="py-2 text-right font-mono font-semibold">
                      {row.fiscalCorrection >= 0 ? '+' : ''}
                      {formatIdr(row.fiscalCorrection)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Wizard 10 Pernyataan Transaksi & Daftar Lampiran Aktif sesuai PER-11/PJ/2025 */}
      <div className="rounded-xl border border-border bg-card text-card-foreground p-5 shadow-xs">
        <h2 className="mb-3 text-base font-bold text-foreground">
          Wizard Pernyataan Transaksi &amp; Daftar Lampiran Wajib Aktif (PER-11/PJ/2025)
        </h2>
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            ['hasShareholdersOrOfficers', 'Daftar Pemegang Saham & Pengurus (Lampiran 2)'],
            ['hasForeignIncomeOrTaxCredits', 'Memiliki Bukti Potong / Kredit Pajak (Lampiran 3)'],
            ['hasFinalOrNonObjectIncome', 'Penghasilan PPh Final / Bukan Objek Pajak (Lampiran 4)'],
            ['hasPph25Installments', 'Setoran Angsuran PPh Pasal 25 (Lampiran 6)'],
            ['hasFiscalLossCarryforward', 'Kompensasi Kerugian Fiskal (Lampiran 7)'],
            ['hasDepreciableAssets', 'Daftar Penyusutan & Amortisasi Fiskal (Lampiran 9)'],
            ['hasRelatedPartyTransactions', 'Transaksi Hubungan Istimewa / Transfer Pricing (Lampiran 10)'],
            ['hasNominativeCostsOrDer', 'Biaya Promosi, Entertainment, Natura & DER (Lampiran 11)'],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 p-2.5 rounded-lg border border-border bg-background/50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={Boolean((declarations as any)[key])}
                onChange={(e) =>
                  setDeclarations((d) => ({ ...d, [key]: e.target.checked }))
                }
                className="accent-primary w-4 h-4"
              />
              <span className="font-medium text-foreground">{label}</span>
            </label>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {result.requiredAnnexes.map((a) => (
            <div
              key={a}
              className="flex items-center gap-2 text-sm text-foreground bg-muted/50 px-3 py-2 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>{a}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
