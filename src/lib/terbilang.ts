const SATUAN = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan',
  'Sepuluh',
  'Sebelas',
];

function terbilangRekursif(n: number): string {
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilangRekursif(n - 10)} Belas`;
  if (n < 100) {
    const puluhan = Math.floor(n / 10);
    const sisa = n % 10;
    return sisa > 0
      ? `${SATUAN[puluhan]} Puluh ${terbilangRekursif(sisa)}`
      : `${SATUAN[puluhan]} Puluh`;
  }
  if (n < 200) {
    const sisa = n - 100;
    return sisa > 0 ? `Seratus ${terbilangRekursif(sisa)}` : 'Seratus';
  }
  if (n < 1000) {
    const ratusan = Math.floor(n / 100);
    const sisa = n % 100;
    return sisa > 0
      ? `${SATUAN[ratusan]} Ratus ${terbilangRekursif(sisa)}`
      : `${SATUAN[ratusan]} Ratus`;
  }
  if (n < 2000) {
    const sisa = n - 1000;
    return sisa > 0 ? `Seribu ${terbilangRekursif(sisa)}` : 'Seribu';
  }
  if (n < 1_000_000) {
    const ribuan = Math.floor(n / 1000);
    const sisa = n % 1000;
    return sisa > 0
      ? `${terbilangRekursif(ribuan)} Ribu ${terbilangRekursif(sisa)}`
      : `${terbilangRekursif(ribuan)} Ribu`;
  }
  if (n < 1_000_000_000) {
    const jutaan = Math.floor(n / 1_000_000);
    const sisa = n % 1_000_000;
    return sisa > 0
      ? `${terbilangRekursif(jutaan)} Juta ${terbilangRekursif(sisa)}`
      : `${terbilangRekursif(jutaan)} Juta`;
  }
  if (n < 1_000_000_000_000) {
    const miliaran = Math.floor(n / 1_000_000_000);
    const sisa = n % 1_000_000_000;
    return sisa > 0
      ? `${terbilangRekursif(miliaran)} Miliar ${terbilangRekursif(sisa)}`
      : `${terbilangRekursif(miliaran)} Miliar`;
  }
  const triliunan = Math.floor(n / 1_000_000_000_000);
  const sisa = n % 1_000_000_000_000;
  return sisa > 0
    ? `${terbilangRekursif(triliunan)} Triliun ${terbilangRekursif(sisa)}`
    : `${terbilangRekursif(triliunan)} Triliun`;
}

export function terbilang(n: number): string {
  if (!Number.isFinite(n) || Math.round(n) === 0) return 'Nol';
  return terbilangRekursif(Math.abs(Math.round(n))).replace(/\s+/g, ' ').trim();
}

export function terbilangRupiah(amount: number): string {
  if (!Number.isFinite(amount)) return 'Nol Rupiah';
  const rounded = Math.round(amount);
  if (rounded === 0) return 'Nol Rupiah';

  const prefix = rounded < 0 ? 'Minus ' : '';
  const absVal = Math.abs(rounded);
  const words = terbilangRekursif(absVal).replace(/\s+/g, ' ').trim();
  return `${prefix}${words} Rupiah`;
}
