/** Username Telegram: huruf kecil tanpa "@", 5-32 karakter a-z 0-9 _. Mengembalikan '' bila tidak valid. */
export function normalizeTelegramUsername(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^@+/, '')
    .toLowerCase();
  return /^[a-z0-9_]{5,32}$/.test(s) ? s : '';
}

/** Nomor HP Indonesia ke format 628xxxxxxxxxx. Mengembalikan '' bila tidak valid. */
export function normalizePhone(raw: unknown): string {
  let d = String(raw ?? '').replace(/[^\d]/g, '');
  if (!d) return '';
  if (d.startsWith('620')) d = `62${d.slice(3)}`;
  else if (d.startsWith('0')) d = `62${d.slice(1)}`;
  else if (d.startsWith('8')) d = `62${d}`;
  return /^62\d{8,13}$/.test(d) ? d : '';
}

export function newActivationToken(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}
