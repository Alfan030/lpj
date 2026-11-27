const UPPERCASE_ACRONYMS = new Set([
  'PT',
  'CV',
  'UD',
  'FA',
  'TBK',
  'BUMN',
  'BUMD',
  'PPN',
  'PPH',
  'NPWP',
  'NIK',
  'PIC',
  'ATK',
  'HVS',
  'A3',
  'A4',
  'A5',
  'F4',
  'BCA',
  'BRI',
  'BNI',
  'BSI',
  'LPJ',
  'PO',
  'DO',
  'SJ',
  'INV',
  'SPH',
]);

/**
 * Merapikan spasi ganda dan mengubah setiap awal kata menjadi huruf kapital (Title Case),
 * sambil mempertahankan UPPERCASE penuh pada singkatan badan usaha & istilah umum Indonesia.
 */
export function toSmartTitleCase(text: string): string {
  const collapsed = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ');

  if (!collapsed) return '';

  return collapsed.replace(/[A-Za-z0-9]+/g, (word) => {
    const upper = word.toUpperCase();
    if (UPPERCASE_ACRONYMS.has(upper)) {
      return upper;
    }
    const lower = word.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

/** Format kode dokumen / nomor bukti potong / SKU menjadi huruf besar penuh (UPPERCASE). */
export function toUpperCode(text: string): string {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}
