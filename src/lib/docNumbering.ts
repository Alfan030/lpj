/**
 * Helper Penomoran Resmi LontarERP (`<PREFIX>/<URUT4>/LPJ-<KODE3>/<BULAN_ROMAWI>/<TAHUN>`) & Smart Title Case
 */

const STRIP_PREFIXES = /^(PT\.?|CV\.?|UD\.?|FA\.?|PD\.?|TOKO|BAPAK|BPK\.?|IBU|SDR\.?)\s+/i;

const UPPERCASE_TOKENS = new Set([
  'PT', 'CV', 'UD', 'FA', 'PD', 'TBK', 'BUMN', 'BUMD',
  'PPN', 'PPH', 'NPWP', 'NIK', 'PIC', 'ATK', 'HVS',
  'A3', 'A4', 'A5', 'F4', 'BCA', 'BRI', 'BNI', 'BSI',
  'LPJ', 'PO', 'DO', 'SJ', 'INV', 'SPH', 'PCS', 'QTY', 'HR',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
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

/** Normalisasi nama barang untuk pengecekan anti-duplikat */
export function normalizeProductName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

/**
 * Ekstrak nomor urut (1..9999) dari nomor dokumen resmi maupun format lama.
 * Mengabaikan angka tahun (>= 2000 pada segmen akhir) atau angka tidak valid > 9999.
 */
export function extractSequenceFromDocNumber(docNumber: string): number {
  const raw = String(docNumber || '').trim();
  if (!raw) return 0;
  const parts = raw.split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 4 && /^\d{1,4}$/.test(parts[1])) {
    const n = parseInt(parts[1], 10);
    return n >= 1 && n < 2000 ? n : 0;
  }
  const head = parts[0] || '';
  if (/^\d{6,}$/.test(head)) {
    const n = parseInt(head.slice(4), 10);
    return n >= 1 && n < 2000 ? n : 0;
  }
  return 0;
}

const CITY_OR_REGION_RE =
  /^(?:kota|kab\.?|kabupaten|prov\.?|provinsi|surabaya|sidoarjo|mojokerto|malang|gresik|pasuruan|probolinggo|kediri|blitar|madiun|jember|banyuwangi|lamongan|tuban|bojonegoro|jakarta(?:\s+(?:pusat|utara|barat|selatan|timur))?|bogor|depok|tangerang(?:\s+selatan)?|bekasi|bandung|semarang|yogyakarta|solo|surakarta|denpasar|bali|medan|makassar|palembang|balikpapan|samarinda|batam|jawa\s+(?:timur|tengah|barat)|banten|dki\s+jakarta|diy|indonesia)\b/i;

/**
 * Memisahkan alamat menjadi:
 * - `streetLine`: jalan / blok / kelurahan / kecamatan (TANPA underline)
 * - `cityAndAboveLine`: Kota/Kabupaten, Provinsi, Negara (DIBERI underline tepat sepanjang teks)
 */
const CITY_OR_REGION_INLINE_RE =
  /\b(?:Kota|Kab\.?|Kabupaten|Surabaya|Sidoarjo|Gresik|Mojokerto|Malang|Madiun|Kediri|Pasuruan|Probolinggo|Jombang|Lamongan|Tuban|Bojonegoro|Banyuwangi|Jakarta(?:\s+(?:Pusat|Utara|Barat|Selatan|Timur))?|Bandung|Semarang|Yogyakarta|Solo|Surakarta|Denpasar|Medan|Makassar|Balikpapan|Jawa\s+(?:Timur|Tengah|Barat)|DKI\s+Jakarta|DI\s+Yogyakarta|Banten|Bali|Indonesia)\b/i;

export function splitAddressForUnderline(address: string): {
  streetLines: string[];
  streetLine: string;
  cityAndAboveLine: string;
} {
  const raw = String(address || '').trim();
  if (!raw || raw === '-') {
    return { streetLines: [], streetLine: '', cityAndAboveLine: '-' };
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    const streetLines = lines.slice(0, -1);
    return {
      streetLines,
      streetLine: streetLines.join(', '),
      cityAndAboveLine: lines[lines.length - 1],
    };
  }

  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const regionIdx = parts.findIndex((seg, idx) => idx > 0 && CITY_OR_REGION_RE.test(seg));
    const splitAt = regionIdx > 0 ? regionIdx : parts.length - 1;
    const streetLines = [parts.slice(0, splitAt).join(', ')].filter(Boolean);
    return {
      streetLines,
      streetLine: streetLines.join(', '),
      cityAndAboveLine: parts.slice(splitAt).join(', '),
    };
  }

  // Tanpa koma (contoh: "Jl. Yos Sudarso Madiun")
  const inlineMatch = CITY_OR_REGION_INLINE_RE.exec(raw);
  if (inlineMatch && inlineMatch.index > 0) {
    const streetPart = raw.slice(0, inlineMatch.index).replace(/[,\s]+$/, '').trim();
    const cityPart = raw.slice(inlineMatch.index).trim();
    const streetLines = streetPart ? [streetPart] : [];
    return {
      streetLines,
      streetLine: streetPart,
      cityAndAboveLine: cityPart || raw,
    };
  }

  return { streetLines: [], streetLine: '', cityAndAboveLine: raw };
}
