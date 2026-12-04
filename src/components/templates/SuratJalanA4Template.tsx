'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { SuratJalanItem } from '@/components/forms/SuratJalanTable';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';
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
      style={{ margin: '0 auto', fontFamily: '"Times New Roman", Times, serif' }}
    >
      {/* Bagian Atas: Kop + Kepada Yth. (kiri) & SURAT JALAN (+3pt) + Order Purchase (kanan) */}
      <div className="w-full flex justify-between items-start mb-1.5">
        <div className="w-[60%] pr-3">
          <div className="w-full flex items-center gap-3 mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-lontar.png"
              alt={`Logo ${companySettings.company_name}`}
              width={56}
              height={56}
              className="w-14 h-14 object-contain shrink-0"
            />
            <div className="flex-1 flex flex-col leading-tight" style={{ color: '#1c3b73' }}>
              <h2 className="text-[17.5px] font-extrabold uppercase tracking-wide leading-tight">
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
            <p className="font-bold max-w-[350px] truncate">
              {clientDisplay}
            </p>
            <div className="text-[10.5px] max-w-[350px] leading-snug">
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
        </div>

        <div className="w-[38%] pl-3 text-[11px] leading-snug">
          <h3 className="text-[20px] font-bold uppercase underline tracking-wide ml-4 mb-1">
            SURAT JALAN
          </h3>
          <table className="text-[11px] mb-1.5 border-collapse">
            <tbody>
              <tr>
                <td className="w-14 pr-1">No</td>
                <td className="pr-1.5">:</td>
                <td>{suratNo || '-'}</td>
              </tr>
              <tr>
                <td className="pr-1">Tanggal</td>
                <td className="pr-1.5">:</td>
                <td>{formattedDate}</td>
              </tr>
            </tbody>
          </table>

          <p className="font-bold text-[11.5px]">Order Purchase</p>
          <table className="text-[11px] border-collapse">
            <tbody>
              <tr>
                <td className="w-14 pr-1">No</td>
                <td className="pr-1.5">:</td>
                <td>{poNumber || '-'}</td>
              </tr>
              <tr>
                <td className="pr-1">Tanggal</td>
                <td className="pr-1.5">:</td>
                <td>{formattedPoDate}</td>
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
                    {hasItem ? `${it.qty} ${(it.satuan || 'PCS').trim().toUpperCase()}` : '\u00A0'}
                  </td>
                  <td className="px-2.5 truncate">
                    {hasItem ? formatItemDescription(it.nama) : '\u00A0'}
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
