'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import '@/styles/a4-official-print.css';

interface SuratPenawaranA4TemplateProps {
  client: Client | null;
  items: InvoiceItem[];
  suratNo: string;
  date: Date;
  kopUrl: string | null;
  pengirim: string;
  ppnRate?: number;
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
  ttdUrl?: string | null;
}

const fmtNum2 = (n: number) =>
  Math.round(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function RpCell({ amount }: { amount: number }) {
  return (
    <div className="flex justify-between items-center w-full whitespace-nowrap">
      <span>Rp.</span>
      <span>{fmtNum2(amount)}</span>
    </div>
  );
}

export function SuratPenawaranA4Template({
  client,
  items,
  suratNo,
  date,
  pengirim,
  ppnRate = 11,
  sphModel = 'model_1',
  permintaanNo,
  permintaanDate,
  permintaanBagian,
  syaratPenyerahan,
  waktuPengiriman,
  offerValidity,
  pembayaran,
  ttdUrl,
}: SuratPenawaranA4TemplateProps) {
  const companySettings = useStore((state) => state.companySettings) || DEFAULT_COMPANY_SETTINGS;
  const formattedDate = format(date, 'dd MMMM yyyy', { locale: id });

  const calc = calculateInvoice({
    items: items.map((i) => ({
      description: i.nama,
      qty: i.qty,
      unitPrice: i.harga,
      itemDiscount: i.diskon,
      isLuxuryGoods: ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
  });

  const clientDisplay = client?.nama
    ? toSmartTitleCase(client.nama).toUpperCase()
    : 'NAMA KLIEN';
  const clientAddr = client?.alamat ? toSmartTitleCase(client.alamat) : '-';
  const phoneText = companySettings.phone || '085101423118 - 081333236454';
  const emailText = companySettings.email || 'lontarpratamajaya@gmail.com';

  const isModel2 = sphModel === 'model_2';
  const formattedPermintaanDate = permintaanDate
    ? (() => {
        const d = new Date(permintaanDate);
        return Number.isNaN(d.getTime()) ? permintaanDate : format(d, 'dd MMMM yyyy', { locale: id });
      })()
    : '-';

  const terms: [string, string][] = isModel2
    ? [
        ['Harga belum termasuk', ppnRate > 0 ? `PPN ${ppnRate}%` : 'Non-PPN (0%)'],
        ['Franco', syaratPenyerahan || 'Surabaya'],
        ['Time', waktuPengiriman || '1 - 4 Minggu'],
        ['Pembayaran', pembayaran || '30 hari'],
        ['Offer Validity', offerValidity || '2 Minggu'],
      ]
    : [
        ['Syarat Pengiriman', syaratPenyerahan || 'Harga franco Surabaya'],
        ['Waktu Pengiriman', waktuPengiriman || '1-2 Minggu'],
        ['Pembayaran', pembayaran || '30 Hr'],
        ['Batas Penawaran', offerValidity || '2 Minggu'],
        ['Exclude', ppnRate > 0 ? `PPN ${ppnRate}%` : 'Non-PPN (0%)'],
      ];

  return (
    <div
      id="surat-penawaran-a4-template"
      className="lpj-a4-page bg-white text-[#0f172a]"
      style={{ margin: '0 auto', fontFamily: '"Times New Roman", Times, serif' }}
    >
      {/* Kop Surat Resmi (lebar penuh 100%) */}
      <div className="w-full flex items-center gap-4 border-b-[2.5px] border-[#0f172a] pb-3 mb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-lontar.png"
          alt={`Logo ${companySettings.company_name}`}
          width={80}
          height={80}
          className="w-20 h-20 object-contain shrink-0"
        />
        <div className="flex-1 flex flex-col leading-snug" style={{ color: '#1c3b73' }}>
          <h2 className="text-[24px] font-extrabold uppercase tracking-wider leading-tight">
            {(companySettings.company_name || 'PT. LONTAR PRATAMA JAYA').toUpperCase()}
          </h2>
          <p className="text-[12px]">
            {companySettings.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya'}
          </p>
          <p className="text-[12px]">
            {phoneText.startsWith('Telp') ? phoneText : `Telp. ${phoneText}`}
          </p>
          <p className="text-[12px]">
            {emailText.startsWith('E-mail') ? emailText : `E-mail : ${emailText}`}
          </p>
        </div>
      </div>

      {/* Nomor & Tanggal */}
      <div className="flex justify-between items-center text-[12px] mb-2">
        <div>{isModel2 ? `No : ${suratNo || '-'}` : suratNo || '-'}</div>
        <div>Surabaya, {formattedDate}</div>
      </div>

      {/* Judul Tengah */}
      <div className="text-center mb-3">
        <h3 className="text-[16px] font-bold uppercase underline tracking-wide">
          SURAT PENAWARAN
        </h3>
      </div>

      {/* Quote To (+ Permintaan untuk Model 2) */}
      <div className="flex justify-between items-start text-[12px] mb-3 gap-4">
        <div className={isModel2 ? 'w-[56%]' : 'w-full'}>
          <p>Quote To :</p>
          <p className="font-bold mt-0.5">{clientDisplay}</p>
          <div className="text-[11px] mt-0.5 max-w-[300px] leading-snug">
            {(() => {
              const addr = splitAddressForUnderline(clientAddr);
              return (
                <>
                  {addr.streetLines.map((ln, idx) => (
                    <div key={idx}>{ln}</div>
                  ))}
                  <div>
                    <span className="underline underline-offset-2">{addr.cityAndAboveLine}</span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
        {isModel2 && (
          <div className="w-[38%] text-[11.5px]">
            <p className="font-bold mb-0.5">Permintaan</p>
            <table className="border-collapse w-full">
              <tbody>
                <tr>
                  <td className="w-16 py-0.5">No.</td>
                  <td className="w-3 text-center py-0.5">:</td>
                  <td className="py-0.5">{permintaanNo || '-'}</td>
                </tr>
                <tr>
                  <td className="w-16 py-0.5">Tanggal</td>
                  <td className="w-3 text-center py-0.5">:</td>
                  <td className="py-0.5">{formattedPermintaanDate}</td>
                </tr>
                <tr>
                  <td className="w-16 py-0.5">Bagian</td>
                  <td className="w-3 text-center py-0.5">:</td>
                  <td className="py-0.5">{permintaanBagian || '-'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[11.5px] mb-1.5">
        {isModel2
          ? 'Dengan ini kami memberikan penawaran sebagai berikut :'
          : 'Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :'}
      </p>

      {/* Tabel Fixed Height */}
      <div className="lpj-fixed-table-wrap">
        <table className="w-full border-collapse text-[11.5px]">
          <colgroup>
            <col style={{ width: '36px' }} />
            <col style={{ width: '42px' }} />
            <col style={{ width: '48px' }} />
            <col />
            <col style={{ width: '118px' }} />
            <col style={{ width: '118px' }} />
          </colgroup>
          <thead style={{ backgroundColor: '#d6e6f5' }}>
            <tr className="font-bold text-center border-b border-[#262e38]">
              <th className="border-r border-[#262e38] py-1.5">NO.</th>
              <th colSpan={2} className="border-r border-[#262e38] py-1.5">
                QTY
              </th>
              <th className="border-r border-[#262e38] py-1.5">URAIAN</th>
              <th className="border-r border-[#262e38] py-1.5">HARGA SATUAN</th>
              <th className="py-1.5">TOTAL HARGA</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const lineTotal = Math.max(0, item.qty * item.harga - (item.diskon || 0));
              return (
                <tr key={item.id} className="align-top h-6">
                  <td className="border-r border-[#262e38] px-1 py-1 text-center">{idx + 1}</td>
                  <td className="border-r border-[#262e38] px-1.5 py-1 text-center">{item.qty}</td>
                  <td className="border-r border-[#262e38] px-1.5 py-1 text-center">
                    {(item.satuan || 'PCS').trim().toUpperCase()}
                  </td>
                  <td className="border-r border-[#262e38] px-2 py-1">
                    {item.nama ? formatItemDescription(item.nama) : ''}
                  </td>
                  <td className="border-r border-[#262e38] px-2 py-1">
                    <RpCell amount={item.harga} />
                  </td>
                  <td className="px-2 py-1">
                    <RpCell amount={lineTotal} />
                  </td>
                </tr>
              );
            })}
            <tr className="lpj-filler-row">
              <td className="border-r border-[#262e38]">&nbsp;</td>
              <td className="border-r border-[#262e38]">&nbsp;</td>
              <td className="border-r border-[#262e38]">&nbsp;</td>
              <td className="border-r border-[#262e38]">&nbsp;</td>
              <td className="border-r border-[#262e38]">&nbsp;</td>
              <td>&nbsp;</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Baris Sub Total / Total */}
      <div
        className={`flex border border-t-0 border-[#262e38] text-[12px] ${
          isModel2 ? 'border-b-[3px] border-b-double' : ''
        }`}
      >
        <div
          className={`flex-1 px-4 py-1 font-bold border-r border-[#262e38] ${
            isModel2 ? 'text-center' : 'text-right italic'
          }`}
        >
          {isModel2 ? 'Total' : 'Sub Total'}
        </div>
        <div className={`w-[118px] px-2 py-1 font-bold ${isModel2 ? 'italic' : ''}`}>
          <RpCell amount={calc.dppKomersial} />
        </div>
      </div>

      {/* Kotak 5 Ketentuan + Tanda Tangan Pimpinan */}
      <div className="border border-t-0 border-[#262e38] text-[11.5px] flex flex-col">
        <div className="px-3 py-2.5 border-b border-[#262e38]">
          <table className="border-collapse">
            <tbody>
              {terms.map(([k, v]) => (
                <tr key={k} className="align-top">
                  <td className="w-40 py-0.5">{k}</td>
                  <td className="w-4 text-center py-0.5">:</td>
                  <td className="py-0.5">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3 min-h-[145px] flex items-center">
          <div className="w-40 text-center">
            <p className={isModel2 ? 'font-bold' : ''}>{isModel2 ? 'Direktur' : 'Hormat Kami'}</p>
            <div className="h-16 flex items-center justify-center my-1">
              {ttdUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={ttdUrl}
                  alt="Tanda tangan pimpinan"
                  width={120}
                  height={64}
                  className="max-h-16 w-auto object-contain mix-blend-multiply"
                />
              ) : null}
            </div>
            <p className="font-bold">( {companySettings.director_name || pengirim || 'M. SOLEH'} )</p>
            {!isModel2 && <p className="text-[11px]">Pimpinan</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
