/**
 * Helper Penomoran Resmi LontarERP (`<PREFIX>/<URUT4>/LPJ-<KODE3>/<BULAN_ROMAWI>/<TAHUN>`) & Smart Title Case
 */

const STRIP_PREFIXES = /^(PT\.?|CV\.?|UD\.?|FA\.?|PD\.?|TOKO|BAPAK|BPK\.?|IBU|SDR\.?)\s+/i;

const UPPERCASE_TOKENS = new Set([
  'PT', 'CV', 'UD', 'FA', 'PD', 'TBK', 'BUMN', 'BUMD',
  'PPN', 'PPH', 'NPWP', 'NIK', 'PIC', 'ATK', 'HVS',
  'A3', 'A4', 'A5', 'F4', 'BCA', 'BRI', 'BNI', 'BSI',
  'LPJ', 'PO', 'DO', 'SJ', 'INV', 'SPH', 'PCS', 'QTY', 'HR',
]);

const ROMAN_MONTHS = [
  'I', 'II', 'III', 'IV', 'V', 'VI',
  'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
];

/** Mengonversi bulan 1..12 menjadi angka Romawi I..XII */
export function toRomanMonth(month1to12: number): string {
  const idx = Math.max(1, Math.min(12, Math.floor(month1to12 || 1))) - 1;
  return ROMAN_MONTHS[idx] || 'I';
}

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

function resolveDocPrefix(
  docType?: string,
  customPrefix?: string
): string {
  if (customPrefix && customPrefix.trim()) {
    return customPrefix.trim().toUpperCase();
  }
  const t = (docType || 'invoice').toLowerCase();
  if (t.includes('penawaran') || t === 'sph') return 'SPH';
  if (t.includes('jalan') || t === 'sj') return 'SJ';
  return 'INV';
}

/**
 * Format nomor resmi: `<PREFIX>/<URUT4>/LPJ-<KODE3>/<BULAN_ROMAWI>/<TAHUN>`
 * Contoh: `INV/0001/LPJ-GDH/XI/2026`, `SPH/0001/LPJ-GDH/XI/2026`, `SJ/0001/LPJ-GDH/XI/2026`
 */
export function formatOfficialDocNumber(params: {
  date?: Date | string;
  sequence: number;
  clientName: string;
  docType?: 'invoice' | 'penawaran' | 'surat_jalan' | 'Invoice' | 'Surat Penawaran' | 'Surat Jalan' | string;
  prefix?: string;
  clientCode3?: string;
}): string {
  const d = params.date ? new Date(params.date) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const yyyy = validDate.getFullYear();
  const romanMonth = toRomanMonth(validDate.getMonth() + 1);
  const seq4 = String(Math.max(1, params.sequence)).padStart(4, '0');
  const prefix = resolveDocPrefix(params.docType, params.prefix);
  const customCode = (params.clientCode3 || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const code3 = customCode.length >= 3 ? customCode.slice(0, 3) : getClientCode3(params.clientName);
  return `${prefix}/${seq4}/LPJ-${code3}/${romanMonth}/${yyyy}`;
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

/**
 * Format uraian barang/jasa:
 * - Kata yang sudah ditulis HURUF KAPITAL SEMUA dipertahankan tetap HURUF KAPITAL.
 * - Kata huruf kecil/campuran otomatis diubah ke Smart Title Case.
 */
export function formatItemDescription(text: string): string {
  const normalized = (text || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  return normalized
    .split(' ')
    .map((word) => {
      const hasLetter = /[a-zA-Z]/.test(word);
      if (hasLetter && word === word.toUpperCase()) {
        return word;
      }
      const bare = word.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (UPPERCASE_TOKENS.has(bare)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}
