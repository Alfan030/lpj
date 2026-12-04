import { promises as fs } from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';
import {
  toOfficialDocPayload,
  type OfficialDocPayload,
  type UnifiedDocumentPayload,
} from '@/lib/unifiedPdfGenerator';

const NAVY_ARGB = 'FF1E3A8A';
const INK_ARGB = 'FF0F172A';
const BORDER_ARGB = 'FF1E293B';
const HEADER_FILL_ARGB = 'FFD6E6F5';
const RP_FORMAT = '"Rp. "* #,##0.00;"Rp. "* (#,##0.00);"Rp. "* "-"';
const FONT_NAME = 'Times New Roman';

const THIN_BORDER: Partial<ExcelJS.Border> = {
  style: 'thin',
  color: { argb: BORDER_ARGB },
};

const MEDIUM_BORDER: Partial<ExcelJS.Border> = {
  style: 'medium',
  color: { argb: BORDER_ARGB },
};

interface LoadedExcelImage {
  base64: string;
  extension: 'png' | 'jpeg';
  width?: number;
  height?: number;
}

function parseImageDimensions(bytes: Uint8Array, ext: 'png' | 'jpeg'): { width?: number; height?: number } {
  try {
    if (ext === 'png' && bytes.byteLength >= 24) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
    }
    if (ext === 'jpeg') {
      let i = 2;
      while (i + 8 < bytes.byteLength) {
        if (bytes[i] !== 0xff) { i++; continue; }
        const marker = bytes[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          const height = (bytes[i + 5] << 8) | bytes[i + 6];
          const width = (bytes[i + 7] << 8) | bytes[i + 8];
          return { width, height };
        }
        const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // Abaikan jika gagal membaca dimensi
  }
  return {};
}

async function fetchImageBytesForExcel(source?: string | null): Promise<Uint8Array | null> {
  const url = (source || '').trim();
  if (!url) return null;
  try {
    if (url.startsWith('data:image/')) {
      const b64 = url.split(',')[1];
      return b64 ? Uint8Array.from(Buffer.from(b64, 'base64')) : null;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    }
    const cleanRel = url.replace(/^\/+/, '').split('?')[0];
    const localPath = path.join(process.cwd(), 'public', cleanRel);
    const buf = await fs.readFile(localPath);
    return buf.byteLength > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

async function loadExcelImage(source?: string | null): Promise<LoadedExcelImage | null> {
  const bytes = await fetchImageBytesForExcel(source);
  if (!bytes || bytes.byteLength < 4) return null;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const extension: 'png' | 'jpeg' | null = isPng ? 'png' : isJpg ? 'jpeg' : null;
  if (!extension) return null;
  const dims = parseImageDimensions(bytes, extension);
  return {
    base64: Buffer.from(bytes).toString('base64'),
    extension,
    width: dims.width,
    height: dims.height,
  };
}

function applyRangeBorder(
  ws: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  border: Partial<ExcelJS.Borders>
) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c);
      cell.border = { ...cell.border, ...border };
    }
  }
}

function applyBoxBorder(
  ws: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  style: Partial<ExcelJS.Border> = THIN_BORDER
) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c);
      const next: Partial<ExcelJS.Borders> = { ...cell.border };
      if (r === r1) next.top = style;
      if (r === r2) next.bottom = style;
      if (c === c1) next.left = style;
      if (c === c2) next.right = style;
      cell.border = next;
    }
  }
}

async function buildSuratJalanSheet(
  wb: ExcelJS.Workbook,
  d: OfficialDocPayload,
  logoImg: LoadedExcelImage | null,
  signImg: LoadedExcelImage | null,
  stampImg: LoadedExcelImage | null
) {
  const co = d.company || {};
  const compName = (co.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const compAddr = co.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya';
  const compPhone = co.phone || '085101423118 - 081333236454';
  const compEmail = co.email || 'lontarpratamajaya@gmail.com';
  const directorName = co.directorName || 'M. SOLEH';

  const ws = wb.addWorksheet('Surat Jalan', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.35, right: 0.35, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
    },
  });

  ws.columns = [
    { width: 7 },
    { width: 9 },
    { width: 32 },
    { width: 12 },
    { width: 34 },
  ];

  ws.getRow(1).height = 22;
  ws.getRow(2).height = 16;
  ws.getRow(3).height = 14;
  ws.getRow(4).height = 15;

  if (logoImg) {
    const id = wb.addImage({ base64: logoImg.base64, extension: logoImg.extension });
    const ratio = logoImg.width && logoImg.height ? logoImg.width / Math.max(1, logoImg.height) : 1;
    const drawH = 64;
    const drawW = ratio > 1.2 ? Math.min(115, Math.round(drawH * ratio)) : Math.min(82, Math.round(drawH * ratio));
    ws.addImage(id, {
      tl: { col: 0.1, row: 0.1 },
      ext: { width: drawW, height: drawH },
    });
  }

  ws.getCell('C1').value = compName;
  ws.getCell('C1').font = { name: FONT_NAME, size: 15, bold: true, color: { argb: NAVY_ARGB } };

  ws.getCell('C2').value = compAddr;
  ws.getCell('C2').font = { name: FONT_NAME, size: 9, color: { argb: NAVY_ARGB } };
  ws.getCell('C2').alignment = { wrapText: true, vertical: 'top' };

  ws.getCell('C3').value = compPhone.startsWith('Telp') ? compPhone : `Telp. ${compPhone}`;
  ws.getCell('C3').font = { name: FONT_NAME, size: 9, color: { argb: NAVY_ARGB } };

  ws.getCell('C4').value = compEmail.startsWith('E-mail') ? compEmail : `E-mail : ${compEmail}`;
  ws.getCell('C4').font = { name: FONT_NAME, size: 9, color: { argb: NAVY_ARGB } };

  ws.mergeCells('D1:E1');
  ws.getCell('D1').value = 'SURAT JALAN';
  ws.getCell('D1').font = { name: FONT_NAME, size: 16, bold: true, underline: true, color: { argb: INK_ARGB } };
  ws.getCell('D1').alignment = { horizontal: 'right' };

  ws.getCell('D2').value = 'No';
  ws.getCell('D2').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell('E2').value = `: ${d.docNumber}`;
  ws.getCell('E2').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  ws.getCell('D3').value = 'Tanggal';
  ws.getCell('D3').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell('E3').value = `: ${d.docDateText}`;
  ws.getCell('E3').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  applyRangeBorder(ws, 4, 1, 4, 5, { bottom: MEDIUM_BORDER });

  ws.getCell('A5').value = 'Kepada Yth.';
  ws.getCell('A5').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: INK_ARGB } };
  ws.mergeCells('D5:E5');
  ws.getCell('D5').value = 'Order Purchase';
  ws.getCell('D5').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: INK_ARGB } };

  ws.mergeCells('A6:C6');
  ws.getCell('A6').value = toSmartTitleCase(d.clientName).toUpperCase();
  ws.getCell('A6').font = { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_ARGB } };
  ws.getCell('D6').value = 'No';
  ws.getCell('D6').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell('E6').value = `: ${d.poNumber || '-'}`;
  ws.getCell('E6').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  const sjClientAddr = d.clientAddress || '-';
  const sjAddrParts = splitAddressForUnderline(sjClientAddr);
  const sjStreetJoined = sjAddrParts.streetLines.join('\n');
  ws.mergeCells('A7:C7');
  ws.getCell('A7').value = sjStreetJoined
    ? {
        richText: [
          {
            text: `${sjStreetJoined}\n`,
            font: { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } },
          },
          {
            text: sjAddrParts.cityAndAboveLine,
            font: { name: FONT_NAME, size: 9.5, underline: true, color: { argb: INK_ARGB } },
          },
        ],
      }
    : sjAddrParts.cityAndAboveLine;
  if (!sjStreetJoined) {
    ws.getCell('A7').font = { name: FONT_NAME, size: 9.5, underline: true, color: { argb: INK_ARGB } };
  }
  ws.getCell('A7').alignment = { wrapText: true, vertical: 'top' };
  if (sjClientAddr.length > 36 || sjAddrParts.streetLine) {
    ws.getRow(7).height = Math.max(28, Math.ceil(sjClientAddr.length / 38) * 14);
  }
  ws.getCell('D7').value = 'Tanggal';
  ws.getCell('D7').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell('E7').value = `: ${d.poDateText || '-'}`;
  ws.getCell('E7').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  ws.getRow(8).height = 8;

  ws.mergeCells('A9:E9');
  ws.getCell('A9').value = 'Bersama ini kami kirimkan sejumlah barang berikut ini :';
  ws.getCell('A9').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  const hdrRow = 10;
  ws.getRow(hdrRow).height = 22;
  const setSjHdr = (col: number, val: string) => {
    const cell = ws.getCell(hdrRow, col);
    cell.value = val;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_ARGB } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_ARGB } };
    cell.border = { top: MEDIUM_BORDER, bottom: MEDIUM_BORDER, left: THIN_BORDER, right: THIN_BORDER };
  };
  setSjHdr(1, 'No');
  setSjHdr(2, 'Qty');
  setSjHdr(3, 'Satuan');
  ws.mergeCells(hdrRow, 4, hdrRow, 5);
  setSjHdr(4, 'Nama Barang');
  ws.getCell(hdrRow, 5).border = { top: MEDIUM_BORDER, bottom: MEDIUM_BORDER, left: THIN_BORDER, right: THIN_BORDER };
  ws.getCell(hdrRow, 5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_ARGB } };

  const bodyCount = Math.max(10, d.items.length);
  const bodyStart = hdrRow + 1;
  for (let i = 0; i < bodyCount; i++) {
    const r = bodyStart + i;
    ws.getRow(r).height = 19;
    const it = d.items[i];
    const isLast = i === bodyCount - 1;
    const rowBorder: Partial<ExcelJS.Borders> = {
      left: THIN_BORDER,
      right: THIN_BORDER,
      bottom: isLast ? MEDIUM_BORDER : THIN_BORDER,
    };

    const cNo = ws.getCell(r, 1);
    const cQty = ws.getCell(r, 2);
    const cUnit = ws.getCell(r, 3);
    ws.mergeCells(r, 4, r, 5);
    const cDesc = ws.getCell(r, 4);

    if (it) {
      cNo.value = i + 1;
      cQty.value = it.qty;
      cUnit.value = String(it.unit || 'PCS').trim().toUpperCase();
      cDesc.value = formatItemDescription(it.description);
    }

    cNo.alignment = { horizontal: 'center', vertical: 'middle' };
    cQty.alignment = { horizontal: 'center', vertical: 'middle' };
    cUnit.alignment = { horizontal: 'center', vertical: 'middle' };
    cDesc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    [cNo, cQty, cUnit, cDesc, ws.getCell(r, 5)].forEach((c) => {
      c.font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
      c.border = rowBorder;
    });
  }

  const sigHdrRow = bodyStart + bodyCount + 1;
  ws.mergeCells(sigHdrRow, 1, sigHdrRow, 2);
  ws.getCell(sigHdrRow, 1).value = 'Hormat Kami';
  ws.getCell(sigHdrRow, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell(sigHdrRow, 1).alignment = { horizontal: 'center' };

  ws.getCell(sigHdrRow, 5).value = 'Penerima';
  ws.getCell(sigHdrRow, 5).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell(sigHdrRow, 5).alignment = { horizontal: 'right' };

  const sigImgRow = sigHdrRow + 1;
  ws.getRow(sigImgRow).height = 48;
  if (stampImg) {
    const id = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
    ws.addImage(id, {
      tl: { col: 0.25, row: sigImgRow - 0.95 },
      ext: { width: 52, height: 52 },
    });
  }
  if (signImg) {
    const id = wb.addImage({ base64: signImg.base64, extension: signImg.extension });
    ws.addImage(id, {
      tl: { col: 0.45, row: sigImgRow - 0.9 },
      ext: { width: 88, height: 48 },
    });
  }

  const sigNameRow = sigImgRow + 1;
  ws.mergeCells(sigNameRow, 1, sigNameRow, 2);
  ws.getCell(sigNameRow, 1).value = `( ${directorName} )`;
  ws.getCell(sigNameRow, 1).font = { name: FONT_NAME, size: 9.5, bold: true, underline: true, color: { argb: INK_ARGB } };
  ws.getCell(sigNameRow, 1).alignment = { horizontal: 'center' };

  ws.getCell(sigNameRow, 5).value = '( ............................ )';
  ws.getCell(sigNameRow, 5).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell(sigNameRow, 5).alignment = { horizontal: 'right' };
}

async function buildInvoiceOrPenawaranSheet(
  wb: ExcelJS.Workbook,
  d: OfficialDocPayload,
  logoImg: LoadedExcelImage | null,
  signImg: LoadedExcelImage | null,
  stampImg: LoadedExcelImage | null
) {
  const isSp = d.docType === 'penawaran';
  const isSpModel2 = isSp && d.sphModel === 'model_2';
  const co = d.company || {};
  const compName = (co.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const compAddr = co.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya';
  const compPhone = co.phone || '085101423118 - 081333236454';
  const compEmail = co.email || 'lontarpratamajaya@gmail.com';
  const directorName = co.directorName || 'M. SOLEH';

  const ws = wb.addWorksheet(isSp ? 'Surat Penawaran' : 'Invoice', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.15 },
    },
  });

  ws.columns = [
    { width: 6 },
    { width: 8 },
    { width: 10 },
    { width: 42 },
    { width: 18 },
    { width: 20 },
  ];

  // Kop Surat lebih besar & hampir penuh lebar kertas (persis PDF)
  const logoRatio =
    logoImg?.width && logoImg?.height ? logoImg.width / Math.max(1, logoImg.height) : 1;
  const isWideBanner = Boolean(logoImg && logoRatio >= 2.6);

  if (logoImg && isWideBanner) {
    const id = wb.addImage({ base64: logoImg.base64, extension: logoImg.extension });
    const drawW = 700;
    const drawH = Math.min(92, Math.round(drawW / logoRatio));
    const perRowH = Math.max(18, Math.ceil((drawH + 6) / 4));
    ws.getRow(1).height = perRowH;
    ws.getRow(2).height = perRowH;
    ws.getRow(3).height = perRowH;
    ws.getRow(4).height = perRowH;
    ws.addImage(id, {
      tl: { col: 0.05, row: 0.05 },
      ext: { width: drawW, height: drawH },
    });
    applyRangeBorder(ws, 4, 1, 4, 6, { bottom: MEDIUM_BORDER });
  } else {
    ws.getRow(1).height = 26;
    ws.getRow(2).height = 16;
    ws.getRow(3).height = 16;
    ws.getRow(4).height = 16;

    if (logoImg) {
      const id = wb.addImage({ base64: logoImg.base64, extension: logoImg.extension });
      const drawH = 74;
      const drawW =
        logoRatio > 1.2
          ? Math.min(130, Math.round(drawH * logoRatio))
          : Math.min(92, Math.round(drawH * logoRatio));
      ws.addImage(id, {
        tl: { col: 0.1, row: 0.1 },
        ext: { width: drawW, height: drawH },
      });
    }

    ws.mergeCells('C1:F1');
    ws.getCell('C1').value = compName;
    ws.getCell('C1').font = { name: FONT_NAME, size: 20, bold: true, color: { argb: NAVY_ARGB } };

    ws.mergeCells('C2:F2');
    ws.getCell('C2').value = compAddr;
    ws.getCell('C2').font = { name: FONT_NAME, size: 10.5, color: { argb: NAVY_ARGB } };

    ws.mergeCells('C3:F3');
    ws.getCell('C3').value = compPhone.startsWith('Telp') ? compPhone : `Telp. ${compPhone}`;
    ws.getCell('C3').font = { name: FONT_NAME, size: 10.5, color: { argb: NAVY_ARGB } };

    ws.mergeCells('C4:F4');
    ws.getCell('C4').value = compEmail.startsWith('E-mail') ? compEmail : `E-mail : ${compEmail}`;
    ws.getCell('C4').font = { name: FONT_NAME, size: 10.5, color: { argb: NAVY_ARGB } };
    applyRangeBorder(ws, 4, 1, 4, 6, { bottom: MEDIUM_BORDER });
  }

  ws.getRow(5).height = 8;

  // Baris 6: Nomor & Tanggal (merge A6:D6 agar nomor surat tidak terpotong)
  ws.mergeCells('A6:D6');
  ws.getCell('A6').value = isSp && !isSpModel2 ? d.docNumber : `No : ${d.docNumber}`;
  ws.getCell('A6').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  ws.mergeCells('E6:F6');
  ws.getCell('E6').value = `Surabaya, ${d.docDateText}`;
  ws.getCell('E6').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell('E6').alignment = { horizontal: 'right' };

  // Baris 7: Judul Tengah Bergaris Bawah
  ws.mergeCells('A7:F7');
  ws.getRow(7).height = 24;
  ws.getCell('A7').value = isSp ? 'SURAT PENAWARAN' : 'FAKTUR PENJUALAN';
  ws.getCell('A7').font = { name: FONT_NAME, size: 13, bold: true, underline: true, color: { argb: INK_ARGB } };
  ws.getCell('A7').alignment = { horizontal: 'center', vertical: 'middle' };

  // Baris 8-10: Quote To & Purchase Order (titik dua sejajar vertikal)
  ws.mergeCells('A8:D8');
  ws.getCell('A8').value = 'Quote To :';
  ws.getCell('A8').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  ws.mergeCells('A9:D9');
  ws.getCell('A9').value = toSmartTitleCase(d.clientName).toUpperCase();
  ws.getCell('A9').font = { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_ARGB } };

  const invClientAddr = d.clientAddress || '-';
  const invAddrParts = splitAddressForUnderline(invClientAddr);
  const invStreetJoined = invAddrParts.streetLines.join('\n');
  ws.mergeCells('A10:D10');
  ws.getCell('A10').value = invStreetJoined
    ? {
        richText: [
          {
            text: `${invStreetJoined}\n`,
            font: { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } },
          },
          {
            text: invAddrParts.cityAndAboveLine,
            font: { name: FONT_NAME, size: 9.5, underline: true, color: { argb: INK_ARGB } },
          },
        ],
      }
    : invAddrParts.cityAndAboveLine;
  if (!invStreetJoined) {
    ws.getCell('A10').font = { name: FONT_NAME, size: 9.5, underline: true, color: { argb: INK_ARGB } };
  }
  ws.getCell('A10').alignment = { wrapText: true, vertical: 'top' };
  if (invClientAddr.length > 36 || invAddrParts.streetLine) {
    ws.getRow(10).height = Math.max(28, Math.ceil(invClientAddr.length / 44) * 14);
  }

  if (!isSp) {
    ws.mergeCells('E8:F8');
    ws.getCell('E8').value = 'Purchase Order';
    ws.getCell('E8').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: INK_ARGB } };

    ws.getCell('E9').value = 'No';
    ws.getCell('E9').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    ws.getCell('F9').value = `: ${d.poNumber || '-'}`;
    ws.getCell('F9').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

    ws.getCell('E10').value = 'Tanggal';
    ws.getCell('E10').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    ws.getCell('F10').value = `: ${d.poDateText || '-'}`;
    ws.getCell('F10').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  } else if (isSpModel2) {
    ws.mergeCells('E8:F8');
    ws.getCell('E8').value = 'Permintaan';
    ws.getCell('E8').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: INK_ARGB } };

    ws.getCell('E9').value = 'No.';
    ws.getCell('E9').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    ws.getCell('F9').value = `: ${d.permintaanNo || '-'}`;
    ws.getCell('F9').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

    ws.getCell('E10').value = 'Tanggal';
    ws.getCell('E10').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    ws.getCell('F10').value = `: ${d.permintaanDateText || '-'}`;
    ws.getCell('F10').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

    ws.getCell('E11').value = 'Bagian';
    ws.getCell('E11').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    ws.getCell('F11').value = `: ${d.permintaanBagian || '-'}`;
    ws.getCell('F11').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  }

  if (isSpModel2) {
    ws.mergeCells('A12:F12');
    ws.getCell('A12').value = 'Dengan ini kami memberikan penawaran sebagai berikut :';
    ws.getCell('A12').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  } else if (isSp) {
    ws.mergeCells('A11:F11');
    ws.getCell('A11').value = 'Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :';
    ws.getCell('A11').font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  } else {
    ws.getRow(11).height = 8;
  }

  // Header Tabel
  const hdrRow1 = isSpModel2 ? 13 : 12;
  ws.getRow(hdrRow1).height = 22;
  ws.getCell(hdrRow1, 1).value = isSp ? 'NO.' : 'NO';
  ws.mergeCells(hdrRow1, 2, hdrRow1, 3);
  ws.getCell(hdrRow1, 2).value = 'QTY';
  ws.getCell(hdrRow1, 4).value = 'URAIAN';
  ws.getCell(hdrRow1, 5).value = 'HARGA SATUAN';
  ws.getCell(hdrRow1, 6).value = 'TOTAL HARGA';

  for (let c = 1; c <= 6; c++) {
    const cell = ws.getCell(hdrRow1, c);
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: INK_ARGB } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_ARGB } };
    cell.border = { top: MEDIUM_BORDER, bottom: isSp ? MEDIUM_BORDER : THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER };
  }

  let bodyStart = hdrRow1 + 1;
  if (!isSp) {
    const hdrRow2 = hdrRow1 + 1;
    ws.getRow(hdrRow2).height = 16;
    ws.getCell(hdrRow2, 1).value = '1';
    ws.mergeCells(hdrRow2, 2, hdrRow2, 3);
    ws.getCell(hdrRow2, 2).value = '2';
    ws.getCell(hdrRow2, 4).value = '3';
    ws.getCell(hdrRow2, 5).value = '4';
    ws.getCell(hdrRow2, 6).value = '5';
    for (let c = 1; c <= 6; c++) {
      const cell = ws.getCell(hdrRow2, c);
      cell.font = { name: FONT_NAME, size: 8.5, color: { argb: INK_ARGB } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_ARGB } };
      cell.border = { top: THIN_BORDER, bottom: MEDIUM_BORDER, left: THIN_BORDER, right: THIN_BORDER };
    }
    bodyStart = hdrRow2 + 1;
  }

  // Body Tabel Fixed-Height (minimal 14 baris)
  const bodyCount = Math.max(14, d.items.length);
  const bodyEnd = bodyStart + bodyCount - 1;
  for (let i = 0; i < bodyCount; i++) {
    const r = bodyStart + i;
    ws.getRow(r).height = 18;
    const it = d.items[i];
    const isLast = i === bodyCount - 1;

    for (let c = 1; c <= 6; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
      cell.border = {
        left: THIN_BORDER,
        right: THIN_BORDER,
        bottom: isLast ? MEDIUM_BORDER : undefined,
      };
    }

    if (it) {
      const cNo = ws.getCell(r, 1);
      const cQty = ws.getCell(r, 2);
      const cUnit = ws.getCell(r, 3);
      const cDesc = ws.getCell(r, 4);
      const cPrice = ws.getCell(r, 5);
      const cTotal = ws.getCell(r, 6);

      cNo.value = i + 1;
      cNo.alignment = { horizontal: 'center', vertical: 'middle' };

      cQty.value = it.qty;
      cQty.alignment = { horizontal: 'right', vertical: 'middle' };

      cUnit.value = String(it.unit || 'PCS').trim().toUpperCase();
      cUnit.alignment = { horizontal: 'center', vertical: 'middle' };

      cDesc.value = formatItemDescription(it.description);
      cDesc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      cPrice.value = Math.round(it.unitPrice);
      cPrice.numFmt = RP_FORMAT;
      cPrice.alignment = { horizontal: 'right', vertical: 'middle' };

      cTotal.value = { formula: `B${r}*E${r}`, result: Math.round(it.qty * it.unitPrice) };
      cTotal.numFmt = RP_FORMAT;
      cTotal.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  if (isSp) {
    const subRow = bodyEnd + 1;
    ws.getRow(subRow).height = 20;
    ws.mergeCells(subRow, 1, subRow, 5);
    ws.getCell(subRow, 1).value = isSpModel2 ? 'Total' : 'Sub Total';
    ws.getCell(subRow, 1).font = isSpModel2
      ? { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_ARGB } }
      : { name: FONT_NAME, size: 10, bold: true, italic: true, color: { argb: INK_ARGB } };
    ws.getCell(subRow, 1).alignment = {
      horizontal: isSpModel2 ? 'center' : 'right',
      vertical: 'middle',
    };

    const subVal = ws.getCell(subRow, 6);
    subVal.value = { formula: `SUM(F${bodyStart}:F${bodyEnd})`, result: Math.round(d.subtotal) };
    subVal.numFmt = RP_FORMAT;
    subVal.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      italic: isSpModel2,
      color: { argb: INK_ARGB },
    };
    subVal.alignment = { horizontal: 'right', vertical: 'middle' };
    applyBoxBorder(ws, subRow, 1, subRow, 6, THIN_BORDER);
    if (isSpModel2) {
      applyRangeBorder(ws, subRow, 1, subRow, 6, {
        bottom: { style: 'double', color: { argb: BORDER_ARGB } },
      });
    }

    const terms: [string, string][] = isSpModel2
      ? [
          ['Harga belum termasuk', d.taxExcludeNote || 'PPN 11%'],
          ['Franco', d.deliveryTerms || 'Surabaya'],
          ['Time', d.deliveryTime || '1 - 4 Minggu'],
          ['Pembayaran', d.paymentTerms || '30 hari'],
          ['Offer Validity', d.validityTerms || '2 Minggu'],
        ]
      : [
          ['Syarat Pengiriman', d.deliveryTerms || 'Harga franco Surabaya'],
          ['Waktu Pengiriman', d.deliveryTime || '1-2 Minggu'],
          ['Pembayaran', d.paymentTerms || '30 Hr'],
          ['Batas Penawaran', d.validityTerms || '2 Minggu'],
          ['Exclude', d.taxExcludeNote || 'PPN 11%'],
        ];

    const boxTop = subRow + 1;
    terms.forEach(([k, v], idx) => {
      const tr = boxTop + idx;
      ws.mergeCells(tr, 1, tr, 3);
      ws.getCell(tr, 1).value = k;
      ws.getCell(tr, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
      ws.mergeCells(tr, 4, tr, 6);
      ws.getCell(tr, 4).value = `: ${v}`;
      ws.getCell(tr, 4).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
    });

    const termBottom = boxTop + terms.length - 1;
    applyRangeBorder(ws, termBottom, 1, termBottom, 6, { bottom: THIN_BORDER });

    const sigHdrRow = termBottom + 1;
    ws.mergeCells(sigHdrRow, 1, sigHdrRow, 3);
    ws.getCell(sigHdrRow, 1).value = isSpModel2 ? 'Direktur' : 'Hormat Kami';
    ws.getCell(sigHdrRow, 1).font = {
      name: FONT_NAME,
      size: 9.5,
      bold: isSpModel2,
      color: { argb: INK_ARGB },
    };
    ws.getCell(sigHdrRow, 1).alignment = { horizontal: 'center' };

    const sigImgRow = sigHdrRow + 1;
    ws.getRow(sigImgRow).height = 54;
    if (stampImg) {
      const id = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
      ws.addImage(id, {
        tl: { col: 0.7, row: sigImgRow - 0.95 },
        ext: { width: 58, height: 58 },
      });
    }
    if (signImg) {
      const id = wb.addImage({ base64: signImg.base64, extension: signImg.extension });
      ws.addImage(id, {
        tl: { col: 1.0, row: sigImgRow - 0.9 },
        ext: { width: 92, height: 52 },
      });
    }

    const sigNameRow = sigImgRow + 1;
    ws.mergeCells(sigNameRow, 1, sigNameRow, 3);
    ws.getCell(sigNameRow, 1).value = `( ${directorName} )`;
    ws.getCell(sigNameRow, 1).font = { name: FONT_NAME, size: 9.5, bold: true, underline: true, color: { argb: INK_ARGB } };
    ws.getCell(sigNameRow, 1).alignment = { horizontal: 'center' };

    let boxEndRow = sigNameRow;
    if (!isSpModel2) {
      const sigRoleRow = sigNameRow + 1;
      ws.mergeCells(sigRoleRow, 1, sigRoleRow, 3);
      ws.getCell(sigRoleRow, 1).value = 'Pimpinan';
      ws.getCell(sigRoleRow, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
      ws.getCell(sigRoleRow, 1).alignment = { horizontal: 'center' };
      boxEndRow = sigRoleRow;
    }

    applyBoxBorder(ws, boxTop, 1, boxEndRow, 6, THIN_BORDER);
    return;
  }

  // Footer Invoice: Terbilang (kiri) + Ringkasan Rumus Aktif (kanan)
  const sumStart = bodyEnd + 1;
  const ppnRate = d.ppnAmount > 0 ? 11 : 0;

  ws.mergeCells(sumStart, 1, sumStart, 4);
  ws.getCell(sumStart, 1).value = 'TERBILANG :';
  ws.getCell(sumStart, 1).font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: INK_ARGB } };

  ws.mergeCells(sumStart + 1, 1, sumStart + 3, 4);
  ws.getCell(sumStart + 1, 1).value = d.terbilang || 'Nol Rupiah';
  ws.getCell(sumStart + 1, 1).font = { name: FONT_NAME, size: 9.5, bold: true, italic: true, color: { argb: INK_ARGB } };
  ws.getCell(sumStart + 1, 1).alignment = { vertical: 'top', wrapText: true };
  applyBoxBorder(ws, sumStart, 1, sumStart + 3, 4, THIN_BORDER);

  const subRow = sumStart;
  const ppnRow = sumStart + 1;
  const discRow = sumStart + 2;
  const totRow = sumStart + 3;

  const summaryDefs: {
    row: number;
    label: string;
    value: ExcelJS.CellValue;
    bold: boolean;
  }[] = [
    {
      row: subRow,
      label: 'Sub - Total',
      value: { formula: `SUM(F${bodyStart}:F${bodyEnd})`, result: Math.round(d.subtotal) },
      bold: false,
    },
    {
      row: ppnRow,
      label: 'PPN 11%',
      value: {
        formula: `ROUND((F${subRow}-F${discRow})*${ppnRate}/100,0)`,
        result: Math.round(d.ppnAmount),
      },
      bold: false,
    },
    {
      row: discRow,
      label: 'Discount',
      value: Math.round(d.discount || 0),
      bold: false,
    },
    {
      row: totRow,
      label: 'Total',
      value: {
        formula: `F${subRow}+F${ppnRow}-F${discRow}`,
        result: Math.round(d.grandTotal),
      },
      bold: true,
    },
  ];

  summaryDefs.forEach((s) => {
    ws.getRow(s.row).height = 18;
    const cLbl = ws.getCell(s.row, 5);
    const cVal = ws.getCell(s.row, 6);
    cLbl.value = s.label;
    cLbl.font = { name: FONT_NAME, size: 9.5, bold: s.bold, italic: !s.bold, color: { argb: INK_ARGB } };
    cLbl.border = { top: THIN_BORDER, bottom: THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER };

    cVal.value = s.value;
    cVal.numFmt = RP_FORMAT;
    cVal.font = { name: FONT_NAME, size: 9.5, bold: s.bold, color: { argb: INK_ARGB } };
    cVal.alignment = { horizontal: 'right', vertical: 'middle' };
    cVal.border = { top: THIN_BORDER, bottom: THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER };
  });

  // Kotak Rekening Bank + Garis Horizontal di bawah No Rekening
  const bankTop = totRow + 1;
  ws.mergeCells(bankTop, 1, bankTop, 6);
  ws.getCell(bankTop, 1).value = 'Pembayaran ditransfer ke Rekening :';
  ws.getCell(bankTop, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  const bankRow1 = bankTop + 1;
  ws.getCell(bankRow1, 1).value = co.bankName || 'BCA';
  ws.getCell(bankRow1, 1).font = { name: FONT_NAME, size: 10, bold: true, italic: true, color: { argb: INK_ARGB } };
  ws.mergeCells(bankRow1, 2, bankRow1, 3);
  ws.getCell(bankRow1, 2).value = 'Atas Nama';
  ws.getCell(bankRow1, 2).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.mergeCells(bankRow1, 4, bankRow1, 6);
  ws.getCell(bankRow1, 4).value = `: ${co.bankAccountHolder || 'PT LONTAR PRATAMA JAYA'}`;
  ws.getCell(bankRow1, 4).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };

  const bankRow2 = bankTop + 2;
  ws.mergeCells(bankRow2, 2, bankRow2, 3);
  ws.getCell(bankRow2, 2).value = 'No Rekening';
  ws.getCell(bankRow2, 2).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.mergeCells(bankRow2, 4, bankRow2, 6);
  ws.getCell(bankRow2, 4).value = `: ${co.bankAccountNumber || '4540308492'}`;
  ws.getCell(bankRow2, 4).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  applyRangeBorder(ws, bankRow2, 1, bankRow2, 6, { bottom: THIN_BORDER });

  // Area Tanda Tangan Direktur + Stempel & TTD
  const sigHdrRow = bankRow2 + 1;
  ws.mergeCells(sigHdrRow, 1, sigHdrRow, 3);
  ws.getCell(sigHdrRow, 1).value = 'Hormat Kami';
  ws.getCell(sigHdrRow, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell(sigHdrRow, 1).alignment = { horizontal: 'center' };

  const sigImgRow = sigHdrRow + 1;
  ws.getRow(sigImgRow).height = 54;
  if (stampImg) {
    const id = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
    ws.addImage(id, {
      tl: { col: 0.7, row: sigImgRow - 0.95 },
      ext: { width: 58, height: 58 },
    });
  }
  if (signImg) {
    const id = wb.addImage({ base64: signImg.base64, extension: signImg.extension });
    ws.addImage(id, {
      tl: { col: 1.0, row: sigImgRow - 0.9 },
      ext: { width: 92, height: 52 },
    });
  }

  const sigNameRow = sigImgRow + 1;
  ws.mergeCells(sigNameRow, 1, sigNameRow, 3);
  ws.getCell(sigNameRow, 1).value = `( ${directorName} )`;
  ws.getCell(sigNameRow, 1).font = { name: FONT_NAME, size: 9.5, bold: true, underline: true, color: { argb: INK_ARGB } };
  ws.getCell(sigNameRow, 1).alignment = { horizontal: 'center' };

  const sigRoleRow = sigNameRow + 1;
  ws.mergeCells(sigRoleRow, 1, sigRoleRow, 3);
  ws.getCell(sigRoleRow, 1).value = 'President Director';
  ws.getCell(sigRoleRow, 1).font = { name: FONT_NAME, size: 9.5, color: { argb: INK_ARGB } };
  ws.getCell(sigRoleRow, 1).alignment = { horizontal: 'center' };

  applyBoxBorder(ws, bankTop, 1, sigRoleRow, 6, THIN_BORDER);
}

/**
 * Generator Excel (.xlsx) resmi PT. Lontar Pratama Jaya memakai ExcelJS
 * (persis layout PDF: kop surat + logo, tabel fixed-height, rumus aktif, terbilang, rekening, stempel + TTD).
 */
export async function generateOfficialExcelBytes(d: OfficialDocPayload): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LontarERP';
  wb.created = new Date();

  const co = d.company || {};
  const [logoImg, signImg, stampImg] = await Promise.all([
    loadExcelImage(co.letterheadUrl || '/logo-lontar.png'),
    loadExcelImage(co.signatureUrl),
    loadExcelImage(co.stampUrl),
  ]);

  if (d.docType === 'surat_jalan') {
    await buildSuratJalanSheet(wb, d, logoImg, signImg, stampImg);
  } else {
    await buildInvoiceOrPenawaranSheet(wb, d, logoImg, signImg, stampImg);
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

export async function generateUnifiedExcelBytes(
  payload: UnifiedDocumentPayload
): Promise<Uint8Array> {
  const officialPayload = await toOfficialDocPayload(payload);
  return generateOfficialExcelBytes(officialPayload);
}
