'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { SuratJalanItem } from '@/components/forms/SuratJalanTable';
import { toSmartTitleCase } from '@/lib/docNumbering';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import '@/styles/a4-official-print.css';

interface SuratJalanA4TemplateProps {
  client: Client | null;
  items: SuratJalanItem[];
  suratNo: string;
  date: Date;
  kopUrl: string | null;
  pengirim: string;
  penerima: string;
  poNumber?: string;
  poDate?: Date | string | null;
  ttdUrl?: string | null;
}

export function SuratJalanA4Template({
  client,
  items,
  suratNo,
  date,
  penerima,
  poNumber,
  poDate,
  ttdUrl,
}: SuratJalanA4TemplateProps) {
  const companySettings = useStore((state) => state.companySettings) || DEFAULT_COMPANY_SETTINGS;
  const formattedDate = format(date, 'dd MMMM yyyy', { locale: id });
  const formattedPoDate = poDate
    ? typeof poDate === 'string'
      ? format(new Date(poDate), 'dd MMMM yyyy', { locale: id })
      : format(poDate, 'dd MMMM yyyy', { locale: id })
    : '-';

  const totalRows = Math.max(9, items.length);
  const clientDisplay = client?.nama
    ? toSmartTitleCase(client.nama).toUpperCase()
    : 'NAMA KLIEN';
  const clientAddr = client?.alamat ? toSmartTitleCase(client.alamat) : '-';
  const phoneText = companySettings.phone || '085101423118 - 081333236454';
  const emailText = companySettings.email || 'lontarpratamajaya@gmail.com';

  return (
    <div
      id="surat-jalan-a4-template"
      className="lpj-sj-page bg-white text-[#0f172a]"
      style={{ margin: '0 auto', fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      {/* Bagian Atas: Kop + Kepada Yth. (kiri) & SURAT JALAN + Order Purchase (kanan) */}
      <div className="flex justify-between items-start mb-1.5">
        <div className="w-[58%]">
          <div className="flex items-start gap-2.5 mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-lontar.png"
              alt={`Logo ${companySettings.company_name}`}
              width={46}
              height={46}
              className="w-[46px] h-[46px] object-contain shrink-0"
            />
            <div className="flex flex-col leading-tight" style={{ color: '#1c3b73' }}>
              <h2 className="text-[15px] font-extrabold uppercase leading-tight">
                {(companySettings.company_name || 'PT. LONTAR PRATAMA JAYA').toUpperCase()}
              </h2>
              <p className="text-[10px]">
                {companySettings.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya'}
              </p>
              <p className="text-[10px]">
                {phoneText.startsWith('Telp') ? phoneText : `Telp. ${phoneText}`}
              </p>
              <p className="text-[10px]">
                {emailText.startsWith('E-mail') ? emailText : `E-mail : ${emailText}`}
              </p>
            </div>
          </div>

          <div className="text-[11px] leading-snug">
            <p className="font-bold">Kepada Yth.</p>
            <p className="font-bold border-b border-[#64748b] max-w-[330px] truncate">
              {clientDisplay}
            </p>
            <p className="text-[10.5px] border-b border-[#64748b] max-w-[330px] truncate">
              {clientAddr}
            </p>
          </div>
        </div>

        <div className="w-[40%] pl-3 text-[11px] leading-snug">
          <h3 className="text-[16px] font-bold uppercase underline tracking-wide ml-5 mb-1">
            SURAT JALAN
          </h3>
          <table className="text-[11px] mb-1.5">
            <tbody>
              <tr>
                <td className="w-14">No</td>
                <td>: {suratNo || '-'}</td>
              </tr>
              <tr>
                <td>Tanggal</td>
                <td>: {formattedDate}</td>
              </tr>
            </tbody>
          </table>

          <p className="font-bold text-[11.5px]">Order Purchase</p>
          <table className="text-[11px]">
            <tbody>
              <tr>
                <td className="w-14">No</td>
                <td>: {poNumber || '-'}</td>
              </tr>
              <tr>
                <td>Tanggal</td>
                <td>: {formattedPoDate}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[10.5px] mb-1">
        Bersama ini kami kirimkan sejumlah barang berikut ini :
      </p>

      {/* Tabel 3 Kolom Fixed-Height 9 Baris Penuh untuk Kertas 3-Ply 240x140mm */}
      <div className="lpj-sj-table-wrap mb-1.5">
        <table className="w-full border-collapse text-[11px]">
          <colgroup>
            <col style={{ width: '44px' }} />
            <col style={{ width: '104px' }} />
            <col />
          </colgroup>
          <thead style={{ backgroundColor: '#d6e6f5' }}>
            <tr className="font-bold text-center border-b border-[#262e38] h-6">
              <th className="border-r border-[#262e38]">No</th>
              <th className="border-r border-[#262e38]">Qty</th>
              <th>Nama Barang</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: totalRows }).map((_, r) => {
              const it = items[r];
              const hasItem = Boolean(it && it.nama && it.nama.trim());
              return (
                <tr
                  key={r}
                  className="border-b border-[#262e38]"
                  style={{ height: `${100 / totalRows}%` }}
                >
                  <td className="border-r border-[#262e38] text-center px-1">
                    {hasItem ? r + 1 : '\u00A0'}
                  </td>
                  <td className="border-r border-[#262e38] px-2">
                    {hasItem ? `${it.qty} ${toSmartTitleCase(it.satuan || 'Pcs')}` : '\u00A0'}
                  </td>
                  <td className="px-2.5 truncate">
                    {hasItem ? toSmartTitleCase(it.nama) : '\u00A0'}
                  </td>
                </tr>
              );
            })}
            <tr className="lpj-filler-row" style={{ height: 0 }}>
              <td className="border-r border-[#262e38] p-0" />
              <td className="border-r border-[#262e38] p-0" />
              <td className="p-0" />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Footer 2 Kolom: Hormat Kami (kiri) & Penerima (kanan) */}
      <div className="flex justify-between items-start px-8 pt-0.5 text-[11px]">
        <div className="w-36 text-center">
          <p>Hormat Kami</p>
          <div className="h-10 flex items-center justify-center my-0.5">
            {ttdUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={ttdUrl}
                alt="Tanda tangan pengirim"
                width={96}
                height={40}
                className="max-h-10 w-auto object-contain mix-blend-multiply"
              />
            ) : null}
          </div>
          <div className="border-b border-[#0f172a] w-32 mx-auto" />
        </div>

        <div className="w-36 text-center">
          <p>Penerima</p>
          <div className="h-10 flex items-end justify-center my-0.5">
            {penerima ? (
              <span className="font-semibold text-[10.5px]">{toSmartTitleCase(penerima)}</span>
            ) : null}
          </div>
          <div className="border-b border-[#0f172a] w-32 mx-auto" />
        </div>
      </div>
    </div>
  );
}
