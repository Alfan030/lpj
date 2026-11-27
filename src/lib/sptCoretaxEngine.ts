export type CoretaxSectorCode =
  | '1A' // Umum
  | '1B' // Manufaktur
  | '1C' // Dagang
  | '1D' // Jasa
  | '1E' // Bank Konvensional
  | '1F' // Dana Pensiun
  | '1G' // Asuransi
  | '1H' // Properti
  | '1I' // Bank Syariah
  | '1J' // Infrastruktur
  | '1K' // Sekuritas
  | '1L'; // Pembiayaan

export type TaxRegime = 'pasal_31e' | 'umum_22' | 'final_umkm_transisi';

export type FiscalAssetGroup =
  | 'kelompok_1'
  | 'kelompok_2'
  | 'kelompok_3'
  | 'kelompok_4'
  | 'bangunan_permanen'
  | 'bangunan_non_permanen';

export interface FixedAssetRecord {
  assetCode: string;
  assetName: string;
  acquisitionDate: string;
  acquisitionCost: number;
  residualValue: number;
  commercialLifeYears: number;
  fiscalGroup: FiscalAssetGroup;
}

export interface AssetDepreciationRow {
  assetCode: string;
  assetName: string;
  fiscalGroup: FiscalAssetGroup;
  monthsActiveInYear: number;
  commercialDepreciation: number;
  fiscalDepreciation: number;
  fiscalCorrection: number;
}

export interface TransactionDeclarations {
  hasShareholdersOrOfficers: boolean;
  hasForeignIncomeOrTaxCredits: boolean;
  hasFinalOrNonObjectIncome: boolean;
  usesFinalUmkmRegime: boolean;
  hasPph25Installments: boolean;
  hasFiscalLossCarryforward: boolean;
  eligibleForPasal31E: boolean;
  hasDepreciableAssets: boolean;
  hasRelatedPartyTransactions: boolean;
  hasNominativeCostsOrDer: boolean;
}

export interface SptCalculationInput {
  fiscalYear: number;
  sectorCode: CoretaxSectorCode;
  taxRegime: TaxRegime;
  grossTurnover: number;
  cogs: number;
  operatingExpenses: number;
  otherNonFinalIncome: number;
  finalTaxedIncome: number;
  positiveCorrections: number;
  negativeCorrections: number;
  fiscalLossCarryforward: number;
  taxCreditPph22: number;
  taxCreditPph23: number;
  taxCreditPph24: number;
  pph25PaidDuringYear: number;
  pphFinalUmkmPaidDuringYear?: number;
  assets?: FixedAssetRecord[];
  declarations: TransactionDeclarations;
}

export interface SptCalculationResult {
  fiscalYear: number;
  sectorCode: CoretaxSectorCode;
  taxRegime: TaxRegime;
  filingDeadline: string;
  commercialNetIncome: number;
  depreciationSchedule: AssetDepreciationRow[];
  depreciationFiscalCorrection: number;
  totalPositiveCorrection: number;
  totalNegativeCorrection: number;
  fiscalNetIncome: number;
  lossCompensationApplied: number;
  pkpBeforeRounding: number;
  pkpRounded: number;
  pkpWithFacility31E: number;
  pkpWithoutFacility: number;
  pphTerutang: number;
  effectiveTaxRatePercent: number;
  totalTaxCredits: number;
  pphPasal29: number;
  estimatedNextYearPph25Monthly: number;
  requiredAnnexes: string[];
  complianceNotices: string[];
}

const FISCAL_LIFE_PMK_72: Record<FiscalAssetGroup, number> = {
  kelompok_1: 4,
  kelompok_2: 8,
  kelompok_3: 16,
  kelompok_4: 20,
  bangunan_permanen: 20,
  bangunan_non_permanen: 10,
};

export function calculateFiscalDepreciation(
  assets: FixedAssetRecord[],
  fiscalYear: number
): { rows: AssetDepreciationRow[]; netCorrection: number } {
  const rows: AssetDepreciationRow[] = [];
  let netCorrection = 0;

  for (const asset of assets) {
    const acq = new Date(asset.acquisitionDate);
    if (Number.isNaN(acq.getTime())) continue;
    const acqYear = acq.getFullYear();
    const acqMonth = acq.getMonth() + 1;

    if (acqYear > fiscalYear) continue;

    const monthsActiveInYear = acqYear === fiscalYear ? 13 - acqMonth : 12;

    const commAnnual =
      (asset.acquisitionCost - (asset.residualValue || 0)) / Math.max(1, asset.commercialLifeYears);
    const fiscalLife = FISCAL_LIFE_PMK_72[asset.fiscalGroup];
    const fiscalAnnual = asset.acquisitionCost / fiscalLife;

    const commercialDepreciation = Math.round((commAnnual * monthsActiveInYear) / 12);
    const fiscalDepreciation = Math.round((fiscalAnnual * monthsActiveInYear) / 12);
    const fiscalCorrection = commercialDepreciation - fiscalDepreciation;

    netCorrection += fiscalCorrection;
    rows.push({
      assetCode: asset.assetCode,
      assetName: asset.assetName,
      fiscalGroup: asset.fiscalGroup,
      monthsActiveInYear,
      commercialDepreciation,
      fiscalDepreciation,
      fiscalCorrection,
    });
  }

  return { rows, netCorrection };
}

export function resolveRequiredAnnexes(
  sectorCode: CoretaxSectorCode,
  d: TransactionDeclarations
): string[] {
  const annexes: string[] = [`Lampiran ${sectorCode} (Rekonsiliasi Laporan Keuangan)`];
  if (d.hasShareholdersOrOfficers) annexes.push('Lampiran 2 (Pemegang Saham & Pengurus)');
  if (d.hasForeignIncomeOrTaxCredits) annexes.push('Lampiran 3 (Kredit Pajak / Bukti Potong)');
  if (d.hasFinalOrNonObjectIncome) annexes.push('Lampiran 4 (PPh Final & Bukan Objek)');
  if (d.usesFinalUmkmRegime) annexes.push('Lampiran 5 (Rekap Peredaran Bruto PPh Final UMKM)');
  if (d.hasPph25Installments) annexes.push('Lampiran 6 (Angsuran PPh Pasal 25)');
  if (d.hasFiscalLossCarryforward) annexes.push('Lampiran 7 (Kompensasi Kerugian Fiskal)');
  if (d.eligibleForPasal31E) annexes.push('Lampiran 8 (Fasilitas Pengurangan Tarif Pasal 31E)');
  if (d.hasDepreciableAssets) annexes.push('Lampiran 9 (Daftar Penyusutan & Amortisasi Fiskal)');
  if (d.hasRelatedPartyTransactions) annexes.push('Lampiran 10A-10D (Transaksi Hubungan Istimewa)');
  if (d.hasNominativeCostsOrDer) annexes.push('Lampiran 11A-11B (Daftar Nominatif, Natura & DER)');
  return annexes;
}

export function calculateSptTahunanBadan(input: SptCalculationInput): SptCalculationResult {
  const complianceNotices: string[] = [];
  const grossTurnover = Math.max(0, Math.round(input.grossTurnover));

  const grossProfit = grossTurnover - Math.round(input.cogs);
  const commercialNetIncome =
    grossProfit -
    Math.round(input.operatingExpenses) +
    Math.round(input.otherNonFinalIncome) +
    Math.round(input.finalTaxedIncome);

  const { rows: depreciationSchedule, netCorrection: depreciationFiscalCorrection } =
    calculateFiscalDepreciation(input.assets || [], input.fiscalYear);

  const depPos = depreciationFiscalCorrection > 0 ? depreciationFiscalCorrection : 0;
  const depNeg = depreciationFiscalCorrection < 0 ? Math.abs(depreciationFiscalCorrection) : 0;

  const totalPositiveCorrection = Math.round(input.positiveCorrections) + depPos;
  const totalNegativeCorrection =
    Math.round(input.negativeCorrections) + Math.round(input.finalTaxedIncome) + depNeg;

  const fiscalNetIncome = commercialNetIncome + totalPositiveCorrection - totalNegativeCorrection;

  const lossCompensationApplied =
    fiscalNetIncome > 0
      ? Math.min(fiscalNetIncome, Math.max(0, Math.round(input.fiscalLossCarryforward)))
      : 0;

  const pkpBeforeRounding = Math.max(0, fiscalNetIncome - lossCompensationApplied);
  const pkpRounded = Math.floor(pkpBeforeRounding / 1000) * 1000;

  let pkpWithFacility31E = 0;
  let pkpWithoutFacility = 0;
  let pphTerutang = 0;

  if (input.taxRegime === 'final_umkm_transisi') {
    complianceNotices.push(
      'PP 20/2026 (berlaku 22 April 2026): PT non-perorangan tidak lagi menjadi penerima baru PPh Final 0,5%. Pastikan PT masih berada dalam masa transisi 3 tahun sejak terdaftar sebelum beralih ke Pasal 31E.'
    );
    if (grossTurnover > 4_800_000_000) {
      complianceNotices.push(
        'Omzet melebihi Rp4,8 miliar - tahun pajak berikutnya wajib beralih ke tarif umum / Pasal 31E.'
      );
    }
    pphTerutang = Math.round(grossTurnover * 0.005);
  } else if (input.taxRegime === 'pasal_31e' && grossTurnover <= 50_000_000_000) {
    if (grossTurnover <= 4_800_000_000) {
      pkpWithFacility31E = pkpRounded;
      pkpWithoutFacility = 0;
    } else {
      pkpWithFacility31E = Math.round((4_800_000_000 / grossTurnover) * pkpRounded);
      pkpWithoutFacility = pkpRounded - pkpWithFacility31E;
    }
    pphTerutang = Math.round(pkpWithFacility31E * 0.11 + pkpWithoutFacility * 0.22);
  } else {
    if (input.taxRegime === 'pasal_31e' && grossTurnover > 50_000_000_000) {
      complianceNotices.push(
        'Omzet melebihi Rp50 miliar - fasilitas Pasal 31E gugur dan otomatis dikenakan tarif penuh 22%.'
      );
    }
    pkpWithoutFacility = pkpRounded;
    pphTerutang = Math.round(pkpRounded * 0.22);
  }

  const totalTaxCredits =
    input.taxRegime === 'final_umkm_transisi'
      ? Math.round(input.pphFinalUmkmPaidDuringYear || 0)
      : Math.round(
          input.taxCreditPph22 +
            input.taxCreditPph23 +
            input.taxCreditPph24 +
            input.pph25PaidDuringYear
        );

  const pphPasal29 = pphTerutang - totalTaxCredits;

  const pphAfterThirdPartyCredits = Math.max(
    0,
    pphTerutang - Math.round(input.taxCreditPph22 + input.taxCreditPph23 + input.taxCreditPph24)
  );
  const estimatedNextYearPph25Monthly =
    input.taxRegime === 'final_umkm_transisi' ? 0 : Math.round(pphAfterThirdPartyCredits / 12);

  const effectiveTaxRatePercent =
    pkpRounded > 0 ? Number(((pphTerutang / pkpRounded) * 100).toFixed(2)) : 0;

  const requiredAnnexes = resolveRequiredAnnexes(input.sectorCode, {
    ...input.declarations,
    eligibleForPasal31E: input.taxRegime === 'pasal_31e' && grossTurnover <= 50_000_000_000,
    hasDepreciableAssets:
      depreciationSchedule.length > 0 || input.declarations.hasDepreciableAssets,
  });

  return {
    fiscalYear: input.fiscalYear,
    sectorCode: input.sectorCode,
    taxRegime: input.taxRegime,
    filingDeadline: `30 April ${input.fiscalYear + 1}`,
    commercialNetIncome,
    depreciationSchedule,
    depreciationFiscalCorrection,
    totalPositiveCorrection,
    totalNegativeCorrection,
    fiscalNetIncome,
    lossCompensationApplied,
    pkpBeforeRounding,
    pkpRounded,
    pkpWithFacility31E,
    pkpWithoutFacility,
    pphTerutang,
    effectiveTaxRatePercent,
    totalTaxCredits,
    pphPasal29,
    estimatedNextYearPph25Monthly,
    requiredAnnexes,
    complianceNotices,
  };
}

export function exportSptSummaryCsv(
  result: SptCalculationResult,
  companyName: string,
  npwp16: string
): string {
  const rows: [string, string | number][] = [
    ['Nama Wajib Pajak', companyName],
    ['NPWP 16 Digit', npwp16],
    ['Tahun Pajak', result.fiscalYear],
    ['Sektor Usaha (Lampiran 1)', `Lampiran ${result.sectorCode}`],
    ['Rezim Tarif PPh Badan', result.taxRegime],
    ['Batas Waktu Pelaporan (UU KUP)', result.filingDeadline],
    ['Laba (Rugi) Neto Komersial', result.commercialNetIncome],
    ['Total Koreksi Fiskal Positif', result.totalPositiveCorrection],
    ['Total Koreksi Fiskal Negatif', result.totalNegativeCorrection],
    ['Penghasilan Neto Fiskal', result.fiscalNetIncome],
    ['Kompensasi Kerugian Fiskal (Lampiran 7)', result.lossCompensationApplied],
    ['Penghasilan Kena Pajak (PKP Dibulatkan)', result.pkpRounded],
    ['PKP Fasilitas Pasal 31E (11%)', result.pkpWithFacility31E],
    ['PKP Tarif Umum (22%)', result.pkpWithoutFacility],
    ['PPh Badan Terutang', result.pphTerutang],
    ['Tarif Efektif (%)', `${result.effectiveTaxRatePercent}%`],
    ['Total Kredit Pajak (PPh 22/23/24/25)', result.totalTaxCredits],
    ['PPh Pasal 29 (Kurang / Lebih Bayar)', result.pphPasal29],
    ['Estimasi Angsuran PPh 25 / Bulan Tahun Berikutnya', result.estimatedNextYearPph25Monthly],
  ];

  const header = 'Pos_SPT_Coretax,Nilai';
  const body = rows.map(([k, v]) => `"${k}","${v}"`).join('\n');
  return `${header}\n${body}\n`;
}

export function exportSptCoretaxJson(
  result: SptCalculationResult,
  companyName: string,
  npwp16: string
): string {
  return JSON.stringify(
    {
      schemaVersion: 'PER-11/PJ/2025-CORETAX-1.0',
      wajibPajak: {
        nama: companyName,
        npwp16,
      },
      indukSpt: {
        tahunPajak: result.fiscalYear,
        lampiranSektor: result.sectorCode,
        rezimTarif: result.taxRegime,
        batasWaktuLapor: result.filingDeadline,
        labaNetoKomersial: result.commercialNetIncome,
        koreksiFiskalPositif: result.totalPositiveCorrection,
        koreksiFiskalNegatif: result.totalNegativeCorrection,
        penghasilanNetoFiskal: result.fiscalNetIncome,
        kompensasiRugiFiskal: result.lossCompensationApplied,
        pkpDibulatkan: result.pkpRounded,
        pkpFasilitas31E: result.pkpWithFacility31E,
        pkpNonFasilitas: result.pkpWithoutFacility,
        pphTerutang: result.pphTerutang,
        kreditPajak: result.totalTaxCredits,
        pphPasal29KurangLebihBayar: result.pphPasal29,
        angsuranPph25TahunBerikutnya: result.estimatedNextYearPph25Monthly,
      },
      lampiran9Penyusutan: result.depreciationSchedule,
      lampiranWajibAktif: result.requiredAnnexes,
    },
    null,
    2
  );
}
