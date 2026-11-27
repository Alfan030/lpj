import { terbilangRupiah } from './terbilang';

export interface InvoiceLineItem {
  description: string;
  qty: number;
  unitPrice: number;
  itemDiscount?: number;
  isLuxuryGoods?: boolean;
}

export interface InvoiceCalculationInput {
  items: InvoiceLineItem[];
  isPkp: boolean;
  /** Tarif pilihan: 0 (Non-PKP), 11 (DPP Nilai Lain 11/12 x 12%), atau 12 (BKP Mewah 12% penuh) */
  ppnMode?: 0 | 11 | 12;
  /** Diskon penjualan/komersial yang mengurangi DPP sebelum PPN */
  salesDiscount?: number;
  /** Uang muka / DP / potongan pembayaran yang mengurangi tagihan setelah PPN */
  downPaymentOrDeduction?: number;
}

export interface InvoiceCalculationResult {
  subtotal: number;
  salesDiscount: number;
  dppKomersial: number;
  dppNilaiLain: number;
  ppnRateDisplay: string;
  ppnAmount: number;
  totalBeforeDownPayment: number;
  downPaymentOrDeduction: number;
  grandTotal: number;
  terbilang: string;
  warnings: string[];
}

export function calculateInvoice(input: InvoiceCalculationInput): InvoiceCalculationResult {
  const warnings: string[] = [];

  const subtotal = input.items.reduce((acc, item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const lineGross = Math.round(qty * price);
    const itemDisc = Math.min(lineGross, Math.max(0, Math.round(Number(item.itemDiscount) || 0)));
    return acc + (lineGross - itemDisc);
  }, 0);

  let salesDiscount = Math.max(0, Math.round(Number(input.salesDiscount) || 0));
  if (salesDiscount > subtotal) {
    warnings.push('Diskon penjualan melebihi subtotal dan otomatis dibatasi sebesar subtotal.');
    salesDiscount = subtotal;
  }

  const dppKomersial = subtotal - salesDiscount;

  let dppNilaiLain = 0;
  let ppnAmount = 0;
  let ppnRateDisplay = '0% (Non-PKP)';

  const effectivePkp = input.ppnMode !== undefined ? input.ppnMode > 0 : input.isPkp;

  if (effectivePkp && dppKomersial > 0) {
    const hasLuxury = input.ppnMode === 12 || input.items.some((i) => i.isLuxuryGoods);
    if (hasLuxury) {
      dppNilaiLain = dppKomersial;
      ppnAmount = Math.round(dppKomersial * 0.12);
      ppnRateDisplay = '12% (BKP Mewah - PMK 131/2024)';
    } else {
      dppNilaiLain = Math.round((11 / 12) * dppKomersial);
      ppnAmount = Math.round(dppNilaiLain * 0.12);
      ppnRateDisplay = '12% x DPP Nilai Lain 11/12 (Efektif 11%)';
    }
  }

  const totalBeforeDownPayment = dppKomersial + ppnAmount;

  let downPaymentOrDeduction = Math.max(0, Math.round(Number(input.downPaymentOrDeduction) || 0));
  if (downPaymentOrDeduction > totalBeforeDownPayment) {
    warnings.push('Potongan akhir / uang muka melebihi total tagihan dan otomatis dibatasi agar total tidak negatif.');
    downPaymentOrDeduction = totalBeforeDownPayment;
  }

  const grandTotal = totalBeforeDownPayment - downPaymentOrDeduction;

  return {
    subtotal,
    salesDiscount,
    dppKomersial,
    dppNilaiLain,
    ppnRateDisplay,
    ppnAmount,
    totalBeforeDownPayment,
    downPaymentOrDeduction,
    grandTotal,
    terbilang: terbilangRupiah(grandTotal),
    warnings,
  };
}
