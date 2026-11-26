export const formatNumber = (number: number): string => {
  if (isNaN(number) || number === null || number === undefined) return '0';
  const rounded = Math.round(number);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

export const formatRupiah = (number: number) => {
  if (isNaN(number) || number === null || number === undefined) return 'Rp 0';
  return 'Rp ' + formatNumber(number);
};
