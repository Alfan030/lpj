export function formatRupiah(angka: number): string {
  const num = Number(angka) || 0;
  const formatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(Math.round(num)));
  return num < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatNumber(angka: number): string {
  return new Intl.NumberFormat('id-ID').format(Number(angka) || 0);
}
