export {
  toSmartTitleCase,
  formatItemDescription,
  extractSequenceFromDocNumber,
  splitAddressForUnderline,
} from '@/lib/docNumbering';

/** Format kode dokumen / nomor bukti potong / SKU menjadi huruf besar penuh (UPPERCASE). */
export function toUpperCode(text: string): string {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}
