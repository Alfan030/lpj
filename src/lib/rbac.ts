export type CanonicalRole = 'owner' | 'finance' | 'staff';

export function normalizeRole(raw?: string | null): CanonicalRole {
  const r = String(raw || '').trim().toLowerCase();
  if (r === 'owner' || r === 'admin') return 'owner';
  if (r === 'finance') return 'finance';
  return 'staff';
}

/**
 * Matriks akses halaman Web berdasarkan peran:
 * - owner: akses penuh seluruh halaman
 * - finance: semua operasional + keuangan + pajak + arsip, tanpa /pengaturan & /pengaturan-pengguna
 * - staff: /, /invoice, /surat-jalan, /surat-penawaran, /arsip (view/download), /barang (view/cek harga), /klien (view/add), /cetak
 */
export function canAccessWebRoute(role: CanonicalRole, pathname: string): boolean {
  if (pathname.startsWith('/pengaturan-pengguna') || pathname.startsWith('/pengaturan')) {
    return role === 'owner';
  }
  if (
    pathname.startsWith('/keuangan') ||
    pathname.startsWith('/pajak') ||
    pathname.startsWith('/pembayaran')
  ) {
    return role === 'owner' || role === 'finance';
  }
  return true;
}

export function canManageDocNumber(role: CanonicalRole): boolean {
  return role === 'owner' || role === 'finance';
}

export function canDeleteDocument(role: CanonicalRole): boolean {
  return role === 'owner' || role === 'finance';
}

export function canManageInventoryPrices(role: CanonicalRole): boolean {
  return role === 'owner' || role === 'finance';
}
