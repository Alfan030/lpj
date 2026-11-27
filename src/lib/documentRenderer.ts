import React from 'react';
import { ImageResponse } from '@vercel/og';
import {
  formatDateIndo,
  generateUnifiedPdfBytes,
  resolveCompanyBrandingAssets,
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
    lampiran?: string;
    hal?: string;
    syaratPenyerahan?: string;
    waktuPengiriman?: string;
    offerValidity?: string;
    pembayaran?: string;
  };
}

const fmtNum = (n: number) => Math.round(n || 0).toLocaleString('id-ID');

/**
 * Delegasikan pembuatan PDF final ke unifiedPdfGenerator agar 100% identik antara Bot Telegram & Web.
 */
export async function generateApprovedPdfBytes(doc: RenderDocPayload): Promise<Uint8Array> {
  return generateUnifiedPdfBytes({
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
}

/**
 * Render Preview 800px yang mereplikasi tata letak, warna header (#b8d1e0 / #f3f4f6),
 * Kop Surat asli, Terbilang, Rekening Bank, dan TTD Direktur sesuai PDF final Web.
 */
export function createDocumentImageResponse(
  doc: RenderDocPayload,
  branding?: CompanyBrandingAssets
): ImageResponse {
  const isSj = doc.docType === 'surat_jalan';
  const isSp = doc.docType === 'penawaran';
  const formattedDate = formatDateIndo(doc.docDate);

  const compName = branding?.companyName || doc.companyName;
  const compAddr = branding?.address || doc.companyAddress;
  const compPhone = branding?.phone || '085101423118';
  const compEmail = branding?.email || 'lontarpratamajaya@gmail.com';
  const directorName = branding?.directorName || 'M. SOLEH';
  const bankName = branding?.bankName || 'BCA';
  const bankHolder = branding?.bankAccountHolder || compName.toUpperCase();
  const bankNo = branding?.bankAccountNumber || '4540308492';

  const kopSrc = branding?.letterheadDataUri || null;
  const logoSrc = branding?.logoDataUri || null;
  const sigSrc = branding?.signatureDataUri || null;

  const docTitle = isSj ? 'SURAT JALAN' : isSp ? 'SURAT PENAWARAN' : 'FAKTUR PENJUALAN';
  const tableHeaderBg = doc.docType === 'invoice' ? '#b8d1e0' : '#f3f4f6';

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
          padding: isSj ? '28px 36px' : '36px 44px',
          fontFamily: 'sans-serif',
          color: '#000000',
          position: 'relative',
        },
      },
      // Watermark halus DRAFT PREVIEW
      React.createElement(
        'div',
        {
          style: {
            position: 'absolute',
            top: isSj ? '34%' : '42%',
            left: '17%',
            fontSize: 58,
            fontWeight: 800,
            color: 'rgba(15, 23, 42, 0.06)',
            transform: 'rotate(-18deg)',
            letterSpacing: '6px',
            display: 'flex',
          },
        },
        'DRAFT PREVIEW'
      ),
      // Header Kop Surat (Invoice memakai Kop penuh; SJ & Penawaran memakai Logo + #002B5B)
      doc.docType === 'invoice' && kopSrc
        ? React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                justifyContent: 'center',
                borderBottom: '2px solid #000000',
                paddingBottom: 10,
                marginBottom: 16,
              },
            },
            React.createElement('img', {
              src: kopSrc,
              style: { height: 78, objectFit: 'contain' },
            })
          )
        : React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                borderBottom: isSj ? 'none' : '2px solid #000000',
                paddingBottom: isSj ? 6 : 10,
                marginBottom: 14,
              },
            },
            logoSrc
              ? React.createElement('img', {
                  src: logoSrc,
                  style: { width: 64, height: 60, objectFit: 'contain', marginRight: 12 },
                })
              : null,
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column' } },
              React.createElement(
                'div',
                { style: { fontSize: 21, fontWeight: 800, color: '#002B5B', display: 'flex' } },
                compName.toUpperCase()
              ),
              React.createElement(
                'div',
                { style: { fontSize: 12, color: '#1e293b', display: 'flex' } },
                compAddr
              ),
              React.createElement(
                'div',
                { style: { fontSize: 11.5, color: '#1e293b', display: 'flex' } },
                `Telp. ${compPhone}  |  E-mail: ${compEmail}`
              )
            )
          ),
      // Judul Dokumen
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'center',
            marginBottom: 12,
          },
        },
        React.createElement(
          'div',
          {
            style: {
              fontSize: 18,
              fontWeight: 800,
              textDecoration: 'underline',
              display: 'flex',
            },
          },
          docTitle
        )
      ),
      // Baris Nomor & Tanggal
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 13,
            marginBottom: 12,
          },
        },
        React.createElement(
          'div',
          { style: { fontWeight: 700, display: 'flex' } },
          `${doc.docType === 'invoice' ? 'Invoice' : 'No'} : ${doc.docNumber}`
        ),
        React.createElement(
          'div',
          { style: { fontWeight: isSp ? 700 : 400, display: 'flex' } },
          isSp ? `Surabaya, ${formattedDate}` : `Tanggal: ${formattedDate}`
        )
      ),
      // Kotak Kepada Yth
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            border: doc.docType === 'invoice' ? '1px solid #000000' : 'none',
            padding: doc.docType === 'invoice' ? '8px 10px' : '0',
            width: '320px',
            fontSize: 12.5,
            marginBottom: 14,
          },
        },
        React.createElement('div', { style: { fontWeight: 700, display: 'flex' } }, 'Kepada Yth.'),
        React.createElement(
          'div',
          { style: { fontWeight: 700, marginTop: 2, display: 'flex' } },
          doc.clientName
        ),
        doc.clientAddress && doc.clientAddress !== '-'
          ? React.createElement(
              'div',
              { style: { marginTop: 2, display: 'flex' } },
              doc.clientAddress
            )
          : null
      ),
      // Tabel Header
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            backgroundColor: tableHeaderBg,
            border: '1px solid #000000',
            fontWeight: 700,
            fontSize: 12,
            padding: '6px 8px',
          },
        },
        React.createElement('div', { style: { width: '36px', display: 'flex' } }, 'NO.'),
        React.createElement('div', { style: { width: '74px', display: 'flex' } }, 'QTY'),
        React.createElement('div', { style: { flex: 1, display: 'flex' } }, isSj ? 'NAMA BARANG' : 'URAIAN'),
        !isSj
          ? React.createElement(
              'div',
              { style: { width: '126px', display: 'flex', justifyContent: 'flex-end' } },
              'HARGA SATUAN'
            )
          : null,
        !isSj
          ? React.createElement(
              'div',
              { style: { width: '132px', display: 'flex', justifyContent: 'flex-end' } },
              'TOTAL HARGA'
            )
          : React.createElement(
              'div',
              { style: { width: '150px', display: 'flex' } },
              'KETERANGAN'
            )
      ),
      // Baris Item
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            borderLeft: '1px solid #000000',
            borderRight: '1px solid #000000',
            borderBottom: '1px solid #000000',
          },
        },
        ...doc.items.slice(0, 8).map((it, idx) =>
          React.createElement(
            'div',
            {
              key: String(idx),
              style: {
                display: 'flex',
                padding: '6px 8px',
                fontSize: 12.5,
                borderBottom: isSj || isSp ? '1px solid #cbd5e1' : 'none',
              },
            },
            React.createElement('div', { style: { width: '36px', display: 'flex' } }, String(idx + 1)),
            React.createElement(
              'div',
              { style: { width: '74px', display: 'flex' } },
              `${it.qty} ${it.unit || 'Pcs'}`
            ),
            React.createElement('div', { style: { flex: 1, display: 'flex' } }, it.description),
            !isSj
              ? React.createElement(
                  'div',
                  { style: { width: '126px', display: 'flex', justifyContent: 'space-between', paddingLeft: 8 } },
                  React.createElement('span', null, 'Rp'),
                  React.createElement('span', null, fmtNum(it.unitPrice))
                )
              : null,
            !isSj
              ? React.createElement(
                  'div',
                  { style: { width: '132px', display: 'flex', justifyContent: 'space-between', paddingLeft: 8, fontWeight: 700 } },
                  React.createElement('span', null, 'Rp'),
                  React.createElement('span', null, fmtNum(it.qty * it.unitPrice))
                )
              : React.createElement(
                  'div',
                  { style: { width: '150px', display: 'flex' } },
                  it.notes || '-'
                )
          )
        )
      ),
      // Ringkasan Terbilang & Total (untuk Invoice & Penawaran)
      !isSj
        ? React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                borderLeft: '1px solid #000000',
                borderRight: '1px solid #000000',
                borderBottom: '1px solid #000000',
                fontSize: 12,
              },
            },
            React.createElement(
              'div',
              {
                style: {
                  flex: 1,
                  padding: '8px 10px',
                  fontStyle: 'italic',
                  borderRight: '1px solid #000000',
                  display: 'flex',
                  flexDirection: 'column',
                },
              },
              React.createElement('div', { style: { fontWeight: 700, display: 'flex' } }, 'TERBILANG :'),
              React.createElement('div', { style: { marginTop: 4, display: 'flex' } }, doc.terbilang)
            ),
            React.createElement(
              'div',
              { style: { width: '258px', display: 'flex', flexDirection: 'column' } },
              React.createElement(
                'div',
                { style: { display: 'flex', justifyContent: 'space-between', padding: '5px 8px', borderBottom: '1px solid #000000' } },
                React.createElement('span', { style: { fontStyle: 'italic' } }, 'Sub Total'),
                React.createElement('span', null, `Rp ${fmtNum(doc.subtotal)}`)
              ),
              doc.dppNilaiLain > 0
                ? React.createElement(
                    'div',
                    { style: { display: 'flex', justifyContent: 'space-between', padding: '5px 8px', borderBottom: '1px solid #000000', fontSize: 11 } },
                    React.createElement('span', { style: { fontStyle: 'italic' } }, 'DPP Nilai Lain (11/12)'),
                    React.createElement('span', null, `Rp ${fmtNum(doc.dppNilaiLain)}`)
                  )
                : null,
              React.createElement(
                'div',
                { style: { display: 'flex', justifyContent: 'space-between', padding: '5px 8px', borderBottom: '1px solid #000000' } },
                React.createElement('span', { style: { fontStyle: 'italic' } }, 'PPN 12% (Efektif 11%)'),
                React.createElement('span', null, doc.ppnAmount > 0 ? `Rp ${fmtNum(doc.ppnAmount)}` : '-')
              ),
              React.createElement(
                'div',
                { style: { display: 'flex', justifyContent: 'space-between', padding: '6px 8px', fontWeight: 800, backgroundColor: '#f8fafc' } },
                React.createElement('span', null, 'Total'),
                React.createElement('span', null, `Rp ${fmtNum(doc.grandTotal)}`)
              )
            )
          )
        : null,
      // Kotak Rekening Bank (khusus Invoice)
      doc.docType === 'invoice'
        ? React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                border: '1px solid #000000',
                borderTop: 'none',
                padding: '8px 10px',
                fontSize: 11.5,
              },
            },
            React.createElement('div', { style: { display: 'flex' } }, 'Pembayaran ditransfer ke Rekening :'),
            React.createElement(
              'div',
              { style: { display: 'flex', marginTop: 2 } },
              React.createElement('span', { style: { fontWeight: 700, textDecoration: 'underline', marginRight: 14 } }, bankName),
              React.createElement('span', null, `Atas Nama : ${bankHolder}   |   No Rekening : ${bankNo}`)
            )
          )
        : null,
      // Blok Tanda Tangan
      isSj
        ? React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 22,
                padding: '0 24px',
                fontSize: 12,
              },
            },
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } },
              React.createElement('div', { style: { display: 'flex' } }, 'Penerima / Toko,'),
              React.createElement('div', { style: { height: 48, display: 'flex' } }),
              React.createElement('div', { style: { borderBottom: '1px solid #000', width: 110, display: 'flex' } })
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } },
              React.createElement('div', { style: { display: 'flex' } }, 'Sopir / Pengirim,'),
              React.createElement('div', { style: { height: 48, display: 'flex' } }),
              React.createElement('div', { style: { borderBottom: '1px solid #000', width: 110, display: 'flex' } })
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } },
              React.createElement('div', { style: { display: 'flex' } }, 'Hormat Kami,'),
              sigSrc
                ? React.createElement('img', { src: sigSrc, style: { height: 48, objectFit: 'contain' } })
                : React.createElement('div', { style: { height: 48, display: 'flex' } }),
              React.createElement(
                'div',
                { style: { fontWeight: 700, textDecoration: 'underline', display: 'flex' } },
                directorName
              )
            )
          )
        : React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                width: '170px',
                marginTop: 20,
                marginLeft: 16,
                fontSize: 12,
              },
            },
            React.createElement('div', { style: { display: 'flex' } }, 'Hormat Kami,'),
            sigSrc
              ? React.createElement('img', {
                  src: sigSrc,
                  style: { height: 52, objectFit: 'contain', marginTop: 4 },
                })
              : React.createElement('div', { style: { height: 52, display: 'flex' } }),
            React.createElement(
              'div',
              {
                style: {
                  fontWeight: 700,
                  borderBottom: '1px solid #000000',
                  padding: '0 10px',
                  marginTop: 4,
                  display: 'flex',
                },
              },
              `( ${directorName} )`
            ),
            React.createElement('div', { style: { fontStyle: 'italic', marginTop: 2, display: 'flex' } }, 'Direktur')
          )
    ),
    {
      width: 800,
      height: isSj ? 540 : 980,
    }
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
