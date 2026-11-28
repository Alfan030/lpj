/**
 * Helper Penomoran Resmi LontarERP (`YYMMNN/LPJ-<3HURUF>/YYYY`) & Smart Title Case
 */

const STRIP_PREFIXES = /^(PT\.?|CV\.?|UD\.?|FA\.?|PD\.?|TOKO|BAPAK|BPK\.?|IBU|SDR\.?)\s+/i;

const UPPERCASE_TOKENS = new Set([
  'PT', 'CV', 'UD', 'FA', 'PD', 'TBK', 'BUMN', 'BUMD',
  'PPN', 'PPH', 'NPWP', 'NIK', 'PIC', 'ATK', 'HVS',
  'A3', 'A4', 'A5', 'F4', 'BCA', 'BRI', 'BNI', 'BSI',
  'LPJ', 'PO', 'DO', 'SJ', 'INV', 'SPH', 'PCS', 'QTY', 'HR',
]);

/** Mengambil 3 huruf kapital pertama dari nama inti perusahaan tujuan */
export function getClientCode3(clientName: string): string {
  const cleaned = (clientName || '')
    .trim()
    .replace(STRIP_PREFIXES, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  if (cleaned.length >= 3) return cleaned.slice(0, 3);
  return (cleaned + 'UMM').slice(0, 3);
}

/** Format nomor resmi: contoh `261101/LPJ-OTS/2026` */
export function formatOfficialDocNumber(params: {
  date?: Date | string;
  sequence: number;
  clientName: string;
}): string {
  const d = params.date ? new Date(params.date) : new Date();
  const yyyy = d.getFullYear();
  const yy = String(yyyy).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const seq = String(Math.max(1, params.sequence)).padStart(2, '0');
  const code3 = getClientCode3(params.clientName);
  return `${yy}${mm}${seq}/LPJ-${code3}/${yyyy}`;
}

/** Mengunci teks ke Huruf Kapital di Setiap Kata (Smart Title Case) */
export function toSmartTitleCase(text: string): string {
  const normalized = (text || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  return normalized
    .split(' ')
    .map((word) => {
      const bare = word.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (UPPERCASE_TOKENS.has(bare)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}
