import { readFileSync, promises as fs } from 'fs';
import path from 'path';
import React from 'react';
import { ImageResponse } from '@vercel/og';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';
import {
  formatDateIndo,
  generateOfficialA4Pdf,
  resolveCompanyBrandingAssets,
  toOfficialDocPayload,
  type CompanyBrandingAssets,
} from '@/lib/unifiedPdfGenerator';

export interface RenderDocPayload {
  docType: 'invoice' | 'surat_jalan' | 'penawaran';
  docNumber: string;
  docDate: string;
  companyName: string;
  companyAddress: string;
  clientName: string;
  clientAddress?: string;
  clientNpwp?: string;
  poNumber?: string;
  poDate?: string;
  items: { description: string; qty: number; unit?: string; unitPrice: number; notes?: string }[];
  subtotal: number;
  salesDiscount: number;
  dppNilaiLain: number;
  ppnAmount: number;
  grandTotal: number;
  terbilang: string;
  penawaranMeta?: {
    sphModel?: 'model_1' | 'model_2';
    permintaanNo?: string;
    permintaanDate?: string;
    permintaanBagian?: string;
    lampiran?: string;
    hal?: string;
    syaratPenyerahan?: string;
    waktuPengiriman?: string;
    offerValidity?: string;
    pembayaran?: string;
  };
}

const fmtNum2 = (n: number) =>
  Math.round(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function renderRpSplit(n: number, isDash = false) {
  return React.createElement(
    'div',
    { style: { display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' } },
    React.createElement('span', null, 'Rp.'),
    React.createElement('span', null, isDash ? '-' : fmtNum2(n))
  );
}

export async function generateApprovedPdfBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  const officialPayload = await toOfficialDocPayload({
    docType: doc.docType,
    docNumber: doc.docNumber,
    docDate: doc.docDate,
    poNumber: doc.poNumber,
    poDate: doc.poDate,
    client: {
      name: doc.clientName,
      address: doc.clientAddress || '-',
      npwp: doc.clientNpwp || '',
    },
    items: doc.items.map((it) => ({
      description: it.description,
      qty: it.qty,
      unit: it.unit || 'Pcs',
      unitPrice: it.unitPrice,
      notes: it.notes || '',
    })),
    ppnRate: doc.ppnAmount > 0 ? 11 : 0,
    salesDiscount: doc.salesDiscount,
    subtotal: doc.subtotal,
    dppNilaiLain: doc.dppNilaiLain,
    ppnAmount: doc.ppnAmount,
    grandTotal: doc.grandTotal,
    terbilang: doc.terbilang,
    penawaranMeta: doc.penawaranMeta,
  });
  return generateOfficialA4Pdf(officialPayload);
}

type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' };
let cachedSerifFonts: OgFont[] | null = null;

function getSerifFonts(): OgFont[] {
  if (cachedSerifFonts) return cachedSerifFonts;
  const loaded: OgFont[] = [];
  const loadOne = (fileName: string, weight: 400 | 700) => {
    try {
      const buf = readFileSync(path.join(process.cwd(), 'public', 'fonts', fileName));
      if (buf.byteLength > 0) {
        loaded.push({
          name: 'Times New Roman',
          data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
          weight,
          style: 'normal',
        });
      }
    } catch {
      // Fallback jika font lokal tidak tersedia
    }
  };
  loadOne('Tinos-Regular.ttf', 400);
  loadOne('Tinos-Bold.ttf', 700);
  cachedSerifFonts = loaded;
  return loaded;
}

/**
 * Render Preview A4 800x1131 yang 100% mengikuti susunan `generateOfficialA4Pdf()`.
 */
export function createDocumentImageResponse(
  doc: RenderDocPayload,
  branding?: CompanyBrandingAssets
): ImageResponse {
  const serifFonts = getSerifFonts();
  const isSj = doc.docType === 'surat_jalan';
  const isSp = doc.docType === 'penawaran';
  const isSpModel2 = isSp && doc.penawaranMeta?.sphModel === 'model_2';
  const formattedDate = formatDateIndo(doc.docDate);

  const compName = (branding?.companyName || doc.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const compAddr = branding?.address || doc.companyAddress || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya';
  const compPhone = branding?.phone || '085101423118 - 081333236454';
  const compEmail = branding?.email || 'lontarpratamajaya@gmail.com';
  const directorName = branding?.directorName || 'M. SOLEH';
  const bankName = branding?.bankName || 'BCA';
  const bankHolder = branding?.bankAccountHolder || 'PT LONTAR PRATAMA JAYA';
  const bankNo = branding?.bankAccountNumber || '4540308492';

  const logoSrc = branding?.logoDataUri || null;
  const sigSrc = branding?.signatureDataUri || null;
  const clientUpper = toSmartTitleCase(doc.clientName || 'NAMA KLIEN').toUpperCase();
  const clientAddr = doc.clientAddress ? toSmartTitleCase(doc.clientAddress) : '-';
  const addrParts = splitAddressForUnderline(clientAddr);

  const kopHeader = React.createElement(
    'div',
    {
      style: {
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        borderBottom: isSj ? 'none' : '2.5px solid #0f172a',
        paddingBottom: isSj ? 4 : 12,
        marginBottom: 12,
      },
    },
    logoSrc
      ? React.createElement('img', {
          src: logoSrc,
          style: { width: isSj ? 62 : 76, height: isSj ? 62 : 76, objectFit: 'contain', marginRight: 16 },
        })
      : null,
    React.createElement(
      'div',
      { style: { flex: 1, display: 'flex', flexDirection: 'column', color: '#1c3b73' } },
      React.createElement('div', { style: { fontSize: isSj ? 20 : 25, fontWeight: 800, letterSpacing: 0.6, display: 'flex' } }, compName),
      React.createElement('div', { style: { fontSize: isSj ? 11.5 : 13, display: 'flex' } }, compAddr),
      React.createElement('div', { style: { fontSize: isSj ? 11.5 : 13, display: 'flex' } }, `Telp. ${compPhone}`),
      React.createElement('div', { style: { fontSize: isSj ? 11.5 : 13, display: 'flex' } }, `E-mail : ${compEmail}`)
    )
  );

  if (isSj) {
    const sjRows = Math.max(9, doc.items.length);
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
            padding: '24px 28px',
            fontFamily: '"Times New Roman", Times, serif',
            color: '#0f172a',
            position: 'relative',
          },
        },
        React.createElement(
          'div',
          {
            style: {
              position: 'absolute',
              top: '38%',
              left: '24%',
              fontSize: 48,
              fontWeight: 800,
              color: 'rgba(15, 23, 42, 0.06)',
              transform: 'rotate(-14deg)',
              letterSpacing: '6px',
              display: 'flex',
            },
          },
          'DRAFT PREVIEW'
        ),
        // Baris atas SJ Landscape 240x140mm
        React.createElement(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', marginBottom: 6 } },
          React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', width: '58%' } },
            React.createElement(
              'div',
              { style: { display: 'flex', alignItems: 'center', marginBottom: 6 } },
              logoSrc
                ? React.createElement('img', {
                    src: logoSrc,
                    style: { width: 44, height: 44, objectFit: 'contain', marginRight: 10 },
                  })
                : null,
              React.createElement(
                'div',
                { style: { display: 'flex', flexDirection: 'column', color: '#1c3b73' } },
                React.createElement('div', { style: { fontSize: 17, fontWeight: 700, display: 'flex' } }, compName),
                React.createElement('div', { style: { fontSize: 10, display: 'flex' } }, compAddr),
                React.createElement('div', { style: { fontSize: 10, display: 'flex' } }, compPhone.startsWith('Telp') ? compPhone : `Telp. ${compPhone}`),
                React.createElement('div', { style: { fontSize: 10, display: 'flex' } }, compEmail.startsWith('E-mail') ? compEmail : `E-mail : ${compEmail}`)
              )
            ),
            React.createElement('div', { style: { fontSize: 11, fontWeight: 700, display: 'flex' } }, 'Kepada Yth.'),
            React.createElement(
              'div',
              { style: { fontSize: 11, fontWeight: 700, maxWidth: 340, display: 'flex' } },
              clientUpper
            ),
            React.createElement(
              'div',
              { style: { fontSize: 10.5, marginTop: 2, maxWidth: 340, display: 'flex', flexDirection: 'column' } },
              addrParts.streetLine ? React.createElement('span', null, addrParts.streetLine) : null,
              React.createElement('span', { style: { textDecoration: 'underline' } }, addrParts.cityAndAboveLine)
            )
          ),
          React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', width: '39%', fontSize: 11 } },
            React.createElement(
              'div',
              { style: { fontSize: 20, fontWeight: 700, textDecoration: 'underline', marginLeft: 18, marginBottom: 4, display: 'flex' } },
              'SURAT JALAN'
            ),
            React.createElement(
              'div',
              { style: { display: 'flex' } },
              React.createElement('span', { style: { width: 52, display: 'flex' } }, 'No'),
              React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
              React.createElement('span', { style: { display: 'flex' } }, doc.docNumber)
            ),
            React.createElement(
              'div',
              { style: { marginBottom: 6, display: 'flex' } },
              React.createElement('span', { style: { width: 52, display: 'flex' } }, 'Tanggal'),
              React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
              React.createElement('span', { style: { display: 'flex' } }, formattedDate)
            ),
            React.createElement('div', { style: { fontWeight: 700, display: 'flex' } }, 'Order Purchase'),
            React.createElement(
              'div',
              { style: { display: 'flex' } },
              React.createElement('span', { style: { width: 52, display: 'flex' } }, 'No'),
              React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
              React.createElement('span', { style: { display: 'flex' } }, doc.poNumber || '-')
            ),
            React.createElement(
              'div',
              { style: { display: 'flex' } },
              React.createElement('span', { style: { width: 52, display: 'flex' } }, 'Tanggal'),
              React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
              React.createElement('span', { style: { display: 'flex' } }, doc.poDate ? formatDateIndo(doc.poDate) : '-')
            )
          )
        ),
        React.createElement(
          'div',
          { style: { fontSize: 10.5, marginBottom: 4, display: 'flex' } },
          'Bersama ini kami kirimkan sejumlah barang berikut ini :'
        ),
        // Tabel 3 Kolom 9 Baris Fixed Height
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column', flex: 1, border: '1px solid #262e38' } },
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                backgroundColor: '#d6e6f5',
                borderBottom: '1px solid #262e38',
                fontWeight: 700,
                fontSize: 11,
                height: 24,
                alignItems: 'center',
              },
            },
            React.createElement('div', { style: { width: 44, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, 'No'),
            React.createElement('div', { style: { width: 108, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, 'Qty'),
            React.createElement('div', { style: { flex: 1, justifyContent: 'center', display: 'flex' } }, 'Nama Barang')
          ),
          ...Array.from({ length: sjRows }).map((_, idx) => {
            const it = doc.items[idx];
            return React.createElement(
              'div',
              {
                key: String(idx),
                style: {
                  display: 'flex',
                  flex: 1,
                  borderBottom: idx < sjRows - 1 ? '1px solid #262e38' : 'none',
                  fontSize: 10.5,
                  alignItems: 'center',
                },
              },
              React.createElement('div', { style: { width: 44, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, it ? String(idx + 1) : ''),
              React.createElement('div', { style: { width: 108, paddingLeft: 8, borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, it ? `${it.qty} ${String(it.unit || 'PCS').trim().toUpperCase()}` : ''),
              React.createElement('div', { style: { flex: 1, paddingLeft: 10, display: 'flex' } }, it ? formatItemDescription(it.description) : '')
            );
          })
        ),
        // Footer SJ: Hormat Kami (kiri) & Penerima (kanan)
        React.createElement(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', padding: '8px 40px 2px', fontSize: 11 } },
          React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 140 } },
            React.createElement('div', { style: { display: 'flex' } }, 'Hormat Kami'),
            sigSrc
              ? React.createElement('img', { src: sigSrc, style: { height: 34, objectFit: 'contain', marginTop: 2 } })
              : React.createElement('div', { style: { height: 36, display: 'flex' } }),
            React.createElement('div', { style: { borderBottom: '1px solid #0f172a', width: 125, marginTop: 2, display: 'flex' } })
          ),
          React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 140 } },
            React.createElement('div', { style: { display: 'flex' } }, 'Penerima'),
            React.createElement('div', { style: { height: 36, display: 'flex' } }),
            React.createElement('div', { style: { borderBottom: '1px solid #0f172a', width: 125, marginTop: 2, display: 'flex' } })
          )
        )
      ),
      { width: 907, height: 529, ...(serifFonts.length ? { fonts: serifFonts } : {}) }
    );
  }

  // Layout Invoice & Surat Penawaran (1 Halaman A4 Penuh)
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
          padding: '38px 44px',
          fontFamily: '"Times New Roman", Times, serif',
          color: '#0f172a',
          position: 'relative',
        },
      },
      React.createElement(
        'div',
        {
          style: {
            position: 'absolute',
            top: '42%',
            left: '17%',
            fontSize: 56,
            fontWeight: 800,
            color: 'rgba(15, 23, 42, 0.06)',
            transform: 'rotate(-18deg)',
            letterSpacing: '6px',
            display: 'flex',
          },
        },
        'DRAFT PREVIEW'
      ),
      kopHeader,
      // No & Surabaya, Tanggal
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 8 } },
        React.createElement(
          'div',
          { style: { display: 'flex' } },
          isSp && !isSpModel2 ? doc.docNumber : `No : ${doc.docNumber}`
        ),
        React.createElement('div', { style: { display: 'flex' } }, `Surabaya, ${formattedDate}`)
      ),
      // Judul Tengah
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'center', marginBottom: 12 } },
        React.createElement(
          'div',
          { style: { fontSize: 17, fontWeight: 800, textDecoration: 'underline', display: 'flex' } },
          isSp ? 'SURAT PENAWARAN' : 'FAKTUR PENJUALAN'
        )
      ),
      // Quote To & PO
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 12 } },
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column', width: '55%' } },
          React.createElement('div', { style: { display: 'flex' } }, 'Quote To :'),
          React.createElement('div', { style: { fontWeight: 700, marginTop: 2, display: 'flex' } }, clientUpper),
          React.createElement(
            'div',
            { style: { marginTop: 2, maxWidth: 290, display: 'flex', flexDirection: 'column' } },
            ...addrParts.streetLines.map((ln, idx) =>
              React.createElement('div', { key: String(idx), style: { display: 'flex' } }, ln)
            ),
            React.createElement(
              'div',
              { style: { display: 'flex' } },
              React.createElement('span', { style: { textDecoration: 'underline' } }, addrParts.cityAndAboveLine)
            )
          )
        ),
        !isSp
          ? React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', width: '38%' } },
              React.createElement('div', { style: { fontWeight: 700, display: 'flex' } }, 'Purchase Order'),
              React.createElement(
                'div',
                { style: { marginTop: 2, display: 'flex' } },
                React.createElement('span', { style: { width: 52, display: 'flex' } }, 'No'),
                React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
                React.createElement('span', { style: { display: 'flex' } }, doc.poNumber || '-')
              ),
              React.createElement(
                'div',
                { style: { marginTop: 2, display: 'flex' } },
                React.createElement('span', { style: { width: 52, display: 'flex' } }, 'Tanggal'),
                React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
                React.createElement('span', { style: { display: 'flex' } }, doc.poDate ? formatDateIndo(doc.poDate) : '-')
              )
            )
          : isSpModel2
          ? React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', width: '38%' } },
              React.createElement('div', { style: { fontWeight: 700, display: 'flex' } }, 'Permintaan'),
              ...[
                ['No.', doc.penawaranMeta?.permintaanNo || '-'],
                [
                  'Tanggal',
                  doc.penawaranMeta?.permintaanDate ? formatDateIndo(doc.penawaranMeta.permintaanDate) : '-',
                ],
                ['Bagian', doc.penawaranMeta?.permintaanBagian || '-'],
              ].map(([lbl, val]) =>
                React.createElement(
                  'div',
                  { key: lbl, style: { marginTop: 2, display: 'flex' } },
                  React.createElement('span', { style: { width: 54, display: 'flex' } }, lbl),
                  React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
                  React.createElement('span', { style: { display: 'flex' } }, val)
                )
              )
            )
          : null
      ),
      isSp
        ? React.createElement(
            'div',
            { style: { fontSize: 12, marginBottom: 6, display: 'flex' } },
            isSpModel2
              ? 'Dengan ini kami memberikan penawaran sebagai berikut :'
              : 'Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :'
          )
        : null,
      // Tabel Fixed Height
      React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', flex: 1, border: '1px solid #262e38' } },
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              backgroundColor: '#d6e6f5',
              borderBottom: '1px solid #262e38',
              fontWeight: 700,
              fontSize: 11.5,
              height: 28,
              alignItems: 'center',
            },
          },
          React.createElement('div', { style: { width: 38, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, isSp ? 'NO.' : 'NO'),
          React.createElement('div', { style: { width: 92, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, 'QTY'),
          React.createElement('div', { style: { flex: 1, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, 'URAIAN'),
          React.createElement('div', { style: { width: 124, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, 'HARGA SATUAN'),
          React.createElement('div', { style: { width: 124, justifyContent: 'center', height: '100%', alignItems: 'center', display: 'flex' } }, 'TOTAL HARGA')
        ),
        !isSp
          ? React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  backgroundColor: '#d6e6f5',
                  borderBottom: '1px solid #262e38',
                  fontSize: 10.5,
                  height: 20,
                  alignItems: 'center',
                },
              },
              React.createElement('div', { style: { width: 38, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, '1'),
              React.createElement('div', { style: { width: 92, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, '2'),
              React.createElement('div', { style: { flex: 1, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, '3'),
              React.createElement('div', { style: { width: 124, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, '4'),
              React.createElement('div', { style: { width: 124, justifyContent: 'center', height: '100%', alignItems: 'center', display: 'flex' } }, '5')
            )
          : null,
        ...doc.items.slice(0, 12).map((it, idx) =>
          React.createElement(
            'div',
            { key: String(idx), style: { display: 'flex', fontSize: 11.5, height: 24, alignItems: 'center' } },
            React.createElement('div', { style: { width: 38, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, String(idx + 1)),
            React.createElement('div', { style: { width: 44, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, String(it.qty)),
            React.createElement('div', { style: { width: 48, justifyContent: 'center', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, String(it.unit || 'PCS').trim().toUpperCase()),
            React.createElement('div', { style: { flex: 1, paddingLeft: 8, borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, formatItemDescription(it.description)),
            React.createElement('div', { style: { width: 124, padding: '0 6px', borderRight: '1px solid #262e38', height: '100%', alignItems: 'center', display: 'flex' } }, renderRpSplit(it.unitPrice)),
            React.createElement('div', { style: { width: 124, padding: '0 6px', height: '100%', alignItems: 'center', display: 'flex' } }, renderRpSplit(it.qty * it.unitPrice))
          )
        ),
        // Filler ruang sisa tabel
        React.createElement(
          'div',
          { style: { display: 'flex', flex: 1 } },
          React.createElement('div', { style: { width: 38, borderRight: '1px solid #262e38', display: 'flex' } }),
          React.createElement('div', { style: { width: 44, borderRight: '1px solid #262e38', display: 'flex' } }),
          React.createElement('div', { style: { width: 48, borderRight: '1px solid #262e38', display: 'flex' } }),
          React.createElement('div', { style: { flex: 1, borderRight: '1px solid #262e38', display: 'flex' } }),
          React.createElement('div', { style: { width: 124, borderRight: '1px solid #262e38', display: 'flex' } }),
          React.createElement('div', { style: { width: 124, display: 'flex' } })
        )
      ),
      // Ringkasan & Blok Bawah
      isSp
        ? React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', border: '1px solid #262e38', borderTop: 'none', fontSize: 11.5 } },
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  borderBottom: isSpModel2 ? '3px double #262e38' : '1px solid #262e38',
                  fontWeight: 700,
                },
              },
              React.createElement(
                'div',
                {
                  style: {
                    flex: 1,
                    padding: '5px 12px',
                    justifyContent: isSpModel2 ? 'center' : 'flex-end',
                    fontStyle: isSpModel2 ? 'normal' : 'italic',
                    borderRight: '1px solid #262e38',
                    display: 'flex',
                  },
                },
                isSpModel2 ? 'Total' : 'Sub Total'
              ),
              React.createElement(
                'div',
                {
                  style: {
                    width: 124,
                    padding: '5px 6px',
                    fontStyle: isSpModel2 ? 'italic' : 'normal',
                    display: 'flex',
                  },
                },
                renderRpSplit(doc.subtotal)
              )
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', padding: '8px 10px', borderBottom: '1px solid #262e38', gap: 3 } },
              ...(isSpModel2
                ? [
                    ['Harga belum termasuk', 'PPN 11%'],
                    ['Franco', doc.penawaranMeta?.syaratPenyerahan || 'Surabaya'],
                    ['Time', doc.penawaranMeta?.waktuPengiriman || '1 - 4 Minggu'],
                    ['Pembayaran', doc.penawaranMeta?.pembayaran || '30 hari'],
                    ['Offer Validity', doc.penawaranMeta?.offerValidity || '2 Minggu'],
                  ]
                : [
                    ['Syarat Pengiriman', doc.penawaranMeta?.syaratPenyerahan || 'Harga franco Surabaya'],
                    ['Waktu Pengiriman', doc.penawaranMeta?.waktuPengiriman || '1-2 Minggu'],
                    ['Pembayaran', doc.penawaranMeta?.pembayaran || '30 Hr'],
                    ['Batas Penawaran', doc.penawaranMeta?.offerValidity || '2 Minggu'],
                    ['Exclude', 'PPN 11%'],
                  ]
              ).map(([label, val]) =>
                React.createElement(
                  'div',
                  { key: label, style: { display: 'flex', alignItems: 'flex-start' } },
                  React.createElement('div', { style: { width: 136, display: 'flex' } }, label),
                  React.createElement('div', { style: { width: 12, display: 'flex' } }, ':'),
                  React.createElement('div', { style: { flex: 1, display: 'flex' } }, val)
                )
              )
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 170, padding: '12px 16px' } },
              React.createElement('div', { style: { fontWeight: isSpModel2 ? 700 : 400, display: 'flex' } }, isSpModel2 ? 'Direktur' : 'Hormat Kami'),
              sigSrc
                ? React.createElement('img', { src: sigSrc, style: { height: 48, objectFit: 'contain', marginTop: 4 } })
                : React.createElement('div', { style: { height: 48, display: 'flex' } }),
              React.createElement('div', { style: { fontWeight: 700, marginTop: 4, display: 'flex' } }, `( ${directorName} )`),
              !isSpModel2 ? React.createElement('div', { style: { fontSize: 11, display: 'flex' } }, 'Pimpinan') : null
            )
          )
        : React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', border: '1px solid #262e38', borderTop: 'none', fontSize: 11.5 } },
            React.createElement(
              'div',
              { style: { display: 'flex', borderBottom: '1px solid #262e38' } },
              React.createElement(
                'div',
                { style: { flex: 1, padding: '8px 10px', borderRight: '1px solid #262e38', display: 'flex', flexDirection: 'column' } },
                React.createElement('div', { style: { fontStyle: 'italic', display: 'flex' } }, 'TERBILANG :'),
                React.createElement('div', { style: { fontWeight: 700, fontStyle: 'italic', marginTop: 4, display: 'flex' } }, doc.terbilang || 'Nol Rupiah')
              ),
              React.createElement(
                'div',
                { style: { width: 248, display: 'flex', flexDirection: 'column' } },
                React.createElement(
                  'div',
                  { style: { display: 'flex', borderBottom: '1px solid #262e38' } },
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', fontStyle: 'italic', borderRight: '1px solid #262e38', display: 'flex' } }, 'Sub - Total'),
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', display: 'flex' } }, renderRpSplit(doc.subtotal))
                ),
                React.createElement(
                  'div',
                  { style: { display: 'flex', borderBottom: '1px solid #262e38' } },
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', fontStyle: 'italic', borderRight: '1px solid #262e38', display: 'flex' } }, 'PPN 11%'),
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', display: 'flex' } }, renderRpSplit(doc.ppnAmount))
                ),
                React.createElement(
                  'div',
                  { style: { display: 'flex', borderBottom: '1px solid #262e38' } },
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', fontStyle: 'italic', borderRight: '1px solid #262e38', display: 'flex' } }, 'Discount'),
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', display: 'flex' } }, renderRpSplit(doc.salesDiscount || 0, !(doc.salesDiscount > 0)))
                ),
                React.createElement(
                  'div',
                  { style: { display: 'flex', fontWeight: 700 } },
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', borderRight: '1px solid #262e38', display: 'flex' } }, 'Total'),
                  React.createElement('div', { style: { width: 124, padding: '4px 6px', display: 'flex' } }, renderRpSplit(doc.grandTotal))
                )
              )
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', padding: '10px 24px', borderBottom: '1px solid #262e38' } },
              React.createElement('div', { style: { display: 'flex' } }, 'Pembayaran ditransfer ke Rekening :'),
              React.createElement(
                'div',
                { style: { display: 'flex', marginTop: 2 } },
                React.createElement('span', { style: { fontWeight: 700, fontStyle: 'italic', width: 52, display: 'flex' } }, bankName),
                React.createElement('span', { style: { width: 88, display: 'flex' } }, 'Atas Nama'),
                React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
                React.createElement('span', { style: { display: 'flex' } }, bankHolder)
              ),
              React.createElement(
                'div',
                { style: { display: 'flex', marginLeft: 52 } },
                React.createElement('span', { style: { width: 88, display: 'flex' } }, 'No Rekening'),
                React.createElement('span', { style: { width: 10, display: 'flex' } }, ':'),
                React.createElement('span', { style: { display: 'flex' } }, bankNo)
              )
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', padding: '12px 24px 14px' } },
              React.createElement(
                'div',
                { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 160 } },
                React.createElement('div', { style: { display: 'flex' } }, 'Hormat Kami'),
                sigSrc
                  ? React.createElement('img', { src: sigSrc, style: { height: 48, objectFit: 'contain', marginTop: 4 } })
                  : React.createElement('div', { style: { height: 48, display: 'flex' } }),
                React.createElement(
                  'div',
                  { style: { fontWeight: 700, borderBottom: '1px solid #0f172a', padding: '0 8px', marginTop: 4, display: 'flex' } },
                  `( ${directorName} )`
                ),
                React.createElement('div', { style: { fontSize: 11, marginTop: 2, display: 'flex' } }, 'President Director')
              )
            )
          )
    ),
    { width: 800, height: 1131, ...(serifFonts.length ? { fonts: serifFonts } : {}) }
  );
}

export async function renderPreviewPngBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  const branding = await resolveCompanyBrandingAssets();
  const response = createDocumentImageResponse(doc, branding);
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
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
