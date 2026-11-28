import * as XLSX from 'xlsx';
import { toSmartTitleCase } from '@/lib/docNumbering';
import {
  toOfficialDocPayload,
  type OfficialDocPayload,
  type UnifiedDocumentPayload,
} from '@/lib/unifiedPdfGenerator';

/**
 * Generator Excel (.xlsx) resmi PT. Lontar Pratama Jaya (dipakai bersama oleh Web & Bot Telegram)
 * untuk Faktur Penjualan (Invoice), Surat Penawaran, dan Surat Jalan.
 */
export function generateOfficialExcelBytes(d: OfficialDocPayload): Uint8Array {
  const co = d.company || {};
  const compName = (co.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const compAddr = co.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya';
  const compPhone = co.phone || '085101423118 - 081333236454';
  const compEmail = co.email || 'lontarpratamajaya@gmail.com';
  const directorName = co.directorName || 'M. SOLEH';

  const rows: (string | number)[][] = [];
  const merges: XLSX.Range[] = [];

  if (d.docType === 'surat_jalan') {
    rows.push([compName, '', '', 'SURAT JALAN']);
    rows.push([compAddr, '', '', `No : ${d.docNumber}`]);
    rows.push([
      compPhone.startsWith('Telp') ? compPhone : `Telp. ${compPhone}`,
      '',
      '',
      `Tanggal : ${d.docDateText}`,
    ]);
    rows.push([
      compEmail.startsWith('E-mail') ? compEmail : `E-mail : ${compEmail}`,
      '',
      '',
      '',
    ]);
    rows.push(['', '', '', 'Order Purchase']);
    rows.push(['Kepada Yth.', '', '', `No : ${d.poNumber || '-'}`]);
    rows.push([toSmartTitleCase(d.clientName).toUpperCase(), '', '', `Tanggal : ${d.poDateText || '-'}`]);
    rows.push([d.clientAddress || '-', '', '', '']);
    rows.push([]);
    rows.push(['Bersama ini kami kirimkan sejumlah barang berikut ini :']);
    rows.push(['No', 'Qty', 'Satuan', 'Nama Barang']);

    const totalRows = Math.max(9, d.items.length);
    for (let r = 0; r < totalRows; r++) {
      const it = d.items[r];
      if (it) {
        rows.push([
          r + 1,
          it.qty,
          toSmartTitleCase(it.unit || 'Pcs'),
          toSmartTitleCase(it.description),
        ]);
      } else {
        rows.push(['', '', '', '']);
      }
    }

    rows.push([]);
    rows.push(['Hormat Kami,', '', '', 'Penerima,']);
    rows.push([]);
    rows.push([]);
    rows.push([`( ${directorName} )`, '', '', '( .................... )']);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 52 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Surat Jalan');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    return new Uint8Array(out);
  }

  const isSp = d.docType === 'penawaran';
  const docTitle = isSp ? 'SURAT PENAWARAN' : 'FAKTUR PENJUALAN';

  rows.push([compName, '', '', '', '', '']);
  rows.push([compAddr, '', '', '', '', '']);
  rows.push([compPhone.startsWith('Telp') ? compPhone : `Telp. ${compPhone}`, '', '', '', '', '']);
  rows.push([
    compEmail.startsWith('E-mail') ? compEmail : `E-mail : ${compEmail}`,
    '',
    '',
    '',
    '',
    '',
  ]);
  rows.push([]);
  rows.push([isSp ? d.docNumber : `No : ${d.docNumber}`, '', '', '', `Surabaya, ${d.docDateText}`, '']);
  rows.push([docTitle, '', '', '', '', '']);
  merges.push({ s: { r: 6, c: 0 }, e: { r: 6, c: 5 } });

  rows.push([
    'Quote To :',
    '',
    '',
    '',
    isSp ? '' : 'Purchase Order',
    '',
  ]);
  rows.push([
    toSmartTitleCase(d.clientName).toUpperCase(),
    '',
    '',
    '',
    isSp ? '' : `No : ${d.poNumber || '-'}`,
    '',
  ]);
  rows.push([
    d.clientAddress || '-',
    '',
    '',
    '',
    isSp ? '' : `Tanggal : ${d.poDateText || '-'}`,
    '',
  ]);
  rows.push([]);

  if (isSp) {
    rows.push(['Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :']);
  }

  rows.push(['NO', 'QTY', 'SATUAN', 'URAIAN', 'HARGA SATUAN', 'TOTAL HARGA']);
  if (!isSp) {
    rows.push(['1', '2', '', '3', '4', '5']);
  }

  d.items.forEach((it, idx) => {
    const total = Math.round(it.qty * it.unitPrice);
    rows.push([
      idx + 1,
      it.qty,
      toSmartTitleCase(it.unit || 'Pcs'),
      toSmartTitleCase(it.description),
      Math.round(it.unitPrice),
      total,
    ]);
  });

  rows.push([]);

  if (isSp) {
    rows.push(['', '', '', '', 'Sub Total', Math.round(d.subtotal)]);
    rows.push([]);
    rows.push(['Syarat Pengiriman', '', `: ${d.deliveryTerms || 'Harga franco Surabaya'}`]);
    rows.push(['Waktu Pengiriman', '', `: ${d.deliveryTime || '1-2 Minggu'}`]);
    rows.push(['Pembayaran', '', `: ${d.paymentTerms || '30 Hr'}`]);
    rows.push(['Batas Penawaran', '', `: ${d.validityTerms || '2 Minggu'}`]);
    rows.push(['Exclude', '', `: ${d.taxExcludeNote || 'PPN 11%'}`]);
    rows.push([]);
    rows.push(['Hormat Kami']);
    rows.push([]);
    rows.push([]);
    rows.push([`( ${directorName} )`]);
    rows.push(['Pimpinan']);
  } else {
    rows.push(['TERBILANG :', '', '', '', 'Sub - Total', Math.round(d.subtotal)]);
    rows.push([
      d.terbilang || 'Nol Rupiah',
      '',
      '',
      '',
      'PPN 11%',
      Math.round(d.ppnAmount),
    ]);
    rows.push(['', '', '', '', 'Discount', Math.round(d.discount || 0)]);
    rows.push(['', '', '', '', 'Total', Math.round(d.grandTotal)]);
    rows.push([]);
    rows.push(['Pembayaran ditransfer ke Rekening :']);
    rows.push([
      co.bankName || 'BCA',
      `Atas Nama : ${co.bankAccountHolder || 'PT LONTAR PRATAMA JAYA'}`,
    ]);
    rows.push(['', `No Rekening : ${co.bankAccountNumber || '4540308492'}`]);
    rows.push([]);
    rows.push(['Hormat Kami']);
    rows.push([]);
    rows.push([]);
    rows.push([`( ${directorName} )`]);
    rows.push(['President Director']);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 11 },
    { wch: 44 },
    { wch: 18 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, isSp ? 'Surat Penawaran' : 'Invoice');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(out);
}

export async function generateUnifiedExcelBytes(
  payload: UnifiedDocumentPayload
): Promise<Uint8Array> {
  const officialPayload = await toOfficialDocPayload(payload);
  return generateOfficialExcelBytes(officialPayload);
}
