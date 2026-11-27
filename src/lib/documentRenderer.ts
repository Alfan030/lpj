import React from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { ImageResponse } from '@vercel/og';
import sharp from 'sharp';

export interface RenderDocPayload {
  docType: 'invoice' | 'surat_jalan' | 'penawaran';
  docNumber: string;
  docDate: string;
  companyName: string;
  companyAddress: string;
  clientName: string;
  items: { description: string; qty: number; unitPrice: number }[];
  subtotal: number;
  salesDiscount: number;
  dppNilaiLain: number;
  ppnAmount: number;
  grandTotal: number;
  terbilang: string;
}

const DOC_TITLES: Record<RenderDocPayload['docType'], string> = {
  invoice: 'INVOICE PENAGIHAN',
  surat_jalan: 'SURAT JALAN PENGIRIMAN',
  penawaran: 'SURAT PENAWARAN HARGA',
};

const fmtRp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

export async function generateApprovedPdfBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4 portrait
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const { height } = page.getSize();
  let y = height - 54;

  page.drawText(doc.companyName.toUpperCase(), {
    x: 48,
    y,
    size: 15,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 16;
  page.drawText(doc.companyAddress, {
    x: 48,
    y,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.28, 0.33, 0.41),
  });
  y -= 18;
  page.drawLine({
    start: { x: 48, y },
    end: { x: 547, y },
    thickness: 1.5,
    color: rgb(0.11, 0.3, 0.85),
  });

  y -= 28;
  page.drawText(DOC_TITLES[doc.docType], {
    x: 48,
    y,
    size: 14,
    font: fontBold,
    color: rgb(0.11, 0.3, 0.85),
  });
  y -= 20;
  page.drawText(`No. Dokumen : ${doc.docNumber}`, { x: 48, y, size: 10, font: fontBold });
  page.drawText(`Tanggal : ${doc.docDate}`, { x: 380, y, size: 10, font: fontRegular });
  y -= 16;
  page.drawText(`Kepada Yth. : ${doc.clientName}`, { x: 48, y, size: 10, font: fontRegular });

  y -= 28;
  page.drawRectangle({
    x: 48,
    y: y - 4,
    width: 499,
    height: 20,
    color: rgb(0.94, 0.96, 0.98),
  });
  page.drawText('No', { x: 54, y: y + 2, size: 9.5, font: fontBold });
  page.drawText('Uraian Barang / Jasa', { x: 84, y: y + 2, size: 9.5, font: fontBold });
  page.drawText('Qty', { x: 320, y: y + 2, size: 9.5, font: fontBold });
  if (doc.docType !== 'surat_jalan') {
    page.drawText('Harga Satuan', { x: 370, y: y + 2, size: 9.5, font: fontBold });
    page.drawText('Jumlah', { x: 465, y: y + 2, size: 9.5, font: fontBold });
  }

  y -= 22;
  doc.items.forEach((item, idx) => {
    const lineTotal = item.qty * item.unitPrice;
    page.drawText(String(idx + 1), { x: 54, y, size: 9.5, font: fontRegular });
    page.drawText(item.description.slice(0, 42), { x: 84, y, size: 9.5, font: fontRegular });
    page.drawText(String(item.qty), { x: 320, y, size: 9.5, font: fontRegular });
    if (doc.docType !== 'surat_jalan') {
      page.drawText(fmtRp(item.unitPrice), { x: 370, y, size: 9.5, font: fontRegular });
      page.drawText(fmtRp(lineTotal), { x: 465, y, size: 9.5, font: fontRegular });
    }
    y -= 18;
  });

  if (doc.docType !== 'surat_jalan') {
    y -= 12;
    page.drawLine({
      start: { x: 310, y: y + 10 },
      end: { x: 547, y: y + 10 },
      thickness: 0.8,
      color: rgb(0.8, 0.84, 0.88),
    });
    const summaryRows: [string, string][] = [
      ['Subtotal', fmtRp(doc.subtotal)],
      ['Diskon Penjualan', `- ${fmtRp(doc.salesDiscount)}`],
      ['DPP Nilai Lain (11/12)', fmtRp(doc.dppNilaiLain)],
      ['PPN 12% (Efektif 11%)', fmtRp(doc.ppnAmount)],
    ];
    for (const [label, val] of summaryRows) {
      page.drawText(label, { x: 315, y, size: 9.5, font: fontRegular });
      page.drawText(val, { x: 455, y, size: 9.5, font: fontRegular });
      y -= 16;
    }
    page.drawText('TOTAL TAGIHAN', {
      x: 315,
      y,
      size: 10.5,
      font: fontBold,
      color: rgb(0.11, 0.3, 0.85),
    });
    page.drawText(fmtRp(doc.grandTotal), {
      x: 455,
      y,
      size: 10.5,
      font: fontBold,
      color: rgb(0.11, 0.3, 0.85),
    });
    y -= 24;
    page.drawText(`Terbilang: ${doc.terbilang}`, {
      x: 48,
      y,
      size: 9.5,
      font: fontBold,
      color: rgb(0.15, 0.2, 0.28),
    });
  }

  y -= 44;
  page.drawText('Disetujui & dicetak otomatis melalui LontarERP Bot (Tersinkronisasi ke Web)', {
    x: 48,
    y,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.45, 0.5, 0.58),
  });

  return pdf.save();
}

export function createDocumentImageResponse(doc: RenderDocPayload): ImageResponse {
  const isSj = doc.docType === 'surat_jalan';

  return new ImageResponse(
    React.createElement(
      'div',
      {
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          padding: '44px 48px',
          fontFamily: 'sans-serif',
          color: '#0f172a',
          position: 'relative',
        },
      },
      // Watermark DRAFT PREVIEW
      React.createElement(
        'div',
        {
          style: {
            position: 'absolute',
            top: '38%',
            left: '16%',
            fontSize: 64,
            fontWeight: 800,
            color: 'rgba(29, 78, 216, 0.08)',
            transform: 'rotate(-20deg)',
            letterSpacing: '6px',
            display: 'flex',
          },
        },
        'DRAFT PREVIEW'
      ),
      // Header Kop
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            borderBottom: '3px solid #1d4ed8',
            paddingBottom: 14,
            marginBottom: 20,
          },
        },
        React.createElement(
          'div',
          { style: { fontSize: 24, fontWeight: 800, color: '#0f172a', display: 'flex' } },
          doc.companyName.toUpperCase()
        ),
        React.createElement(
          'div',
          { style: { fontSize: 13, color: '#1e293b', marginTop: 4, display: 'flex' } },
          doc.companyAddress
        )
      ),
      // Title + Meta
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 20,
          },
        },
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column' } },
          React.createElement(
            'div',
            { style: { fontSize: 20, fontWeight: 800, color: '#1d4ed8', display: 'flex' } },
            DOC_TITLES[doc.docType]
          ),
          React.createElement(
            'div',
            { style: { fontSize: 14, marginTop: 6, fontWeight: 700, display: 'flex' } },
            `No: ${doc.docNumber}`
          ),
          React.createElement(
            'div',
            { style: { fontSize: 14, marginTop: 4, display: 'flex' } },
            `Kepada Yth: ${doc.clientName}`
          )
        ),
        React.createElement(
          'div',
          { style: { fontSize: 14, color: '#334155', display: 'flex' } },
          `Tanggal: ${doc.docDate}`
        )
      ),
      // Table Header
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            backgroundColor: '#f1f5f9',
            padding: '10px 12px',
            fontWeight: 700,
            fontSize: 13,
            borderTop: '1px solid #cbd5e1',
            borderBottom: '1px solid #cbd5e1',
          },
        },
        React.createElement('div', { style: { width: '40px', display: 'flex' } }, 'No'),
        React.createElement('div', { style: { flex: 1, display: 'flex' } }, 'Uraian Barang / Jasa'),
        React.createElement('div', { style: { width: '70px', textAlign: 'right', display: 'flex', justifyContent: 'flex-end' } }, 'Qty'),
        !isSj
          ? React.createElement('div', { style: { width: '130px', textAlign: 'right', display: 'flex', justifyContent: 'flex-end' } }, 'Harga Satuan')
          : null,
        !isSj
          ? React.createElement('div', { style: { width: '140px', textAlign: 'right', display: 'flex', justifyContent: 'flex-end' } }, 'Jumlah')
          : null
      ),
      // Table Rows
      React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', marginBottom: 20 } },
        ...doc.items.slice(0, 10).map((it, idx) =>
          React.createElement(
            'div',
            {
              key: String(idx),
              style: {
                display: 'flex',
                padding: '9px 12px',
                fontSize: 13,
                borderBottom: '1px solid #e2e8f0',
              },
            },
            React.createElement('div', { style: { width: '40px', display: 'flex' } }, String(idx + 1)),
            React.createElement('div', { style: { flex: 1, display: 'flex' } }, it.description),
            React.createElement('div', { style: { width: '70px', display: 'flex', justifyContent: 'flex-end' } }, String(it.qty)),
            !isSj
              ? React.createElement('div', { style: { width: '130px', display: 'flex', justifyContent: 'flex-end' } }, fmtRp(it.unitPrice))
              : null,
            !isSj
              ? React.createElement('div', { style: { width: '140px', fontWeight: 700, display: 'flex', justifyContent: 'flex-end' } }, fmtRp(it.qty * it.unitPrice))
              : null
          )
        )
      ),
      // Summary
      !isSj
        ? React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 6,
                fontSize: 13,
                marginTop: 8,
              },
            },
            React.createElement(
              'div',
              { style: { display: 'flex', width: '320px', justifyContent: 'space-between' } },
              React.createElement('span', null, 'Subtotal:'),
              React.createElement('span', { style: { fontWeight: 600 } }, fmtRp(doc.subtotal))
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', width: '320px', justifyContent: 'space-between' } },
              React.createElement('span', null, 'DPP Nilai Lain (11/12):'),
              React.createElement('span', null, fmtRp(doc.dppNilaiLain))
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', width: '320px', justifyContent: 'space-between' } },
              React.createElement('span', null, 'PPN 12% (Efektif 11%):'),
              React.createElement('span', null, fmtRp(doc.ppnAmount))
            ),
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  width: '320px',
                  justifyContent: 'space-between',
                  fontSize: 16,
                  fontWeight: 800,
                  color: '#1d4ed8',
                  borderTop: '2px solid #cbd5e1',
                  paddingTop: 8,
                },
              },
              React.createElement('span', null, 'TOTAL TAGIHAN:'),
              React.createElement('span', null, fmtRp(doc.grandTotal))
            ),
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  width: '100%',
                  fontSize: 12,
                  fontStyle: 'italic',
                  color: '#334155',
                  marginTop: 8,
                },
              },
              `Terbilang: ${doc.terbilang}`
            )
          )
        : null
    ),
    {
      width: 800,
      height: 920,
    }
  );
}

export async function renderPreviewPngBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  const response = createDocumentImageResponse(doc);
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

/** JPEG ringan (~40-90 KB): PNG 800px dari ImageResponse dikompres mozjpeg kualitas 72. */
export async function renderPreviewJpgBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  const png = await renderPreviewPngBytes(doc);
  const jpg = await sharp(png)
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer();
  return new Uint8Array(jpg);
}

export async function fetchPreviewPngBytes(
  baseUrl: string,
  draftId: string,
  secret: string
): Promise<Uint8Array> {
  const res = await fetch(
    `${baseUrl}/api/documents/preview-png?draftId=${encodeURIComponent(draftId)}`,
    {
      headers: { 'x-internal-preview-secret': secret },
    }
  );
  if (!res.ok) {
    throw new Error(`Gagal merender preview PNG (${res.status})`);
  }
  return new Uint8Array(await res.arrayBuffer());
}
