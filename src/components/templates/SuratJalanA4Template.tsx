'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { SuratJalanItem } from '@/components/forms/SuratJalanTable';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';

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
  pengirim,
  penerima,
  poNumber,
  poDate,
  ttdUrl,
}: SuratJalanA4TemplateProps) {
  const companySettings = useStore((state) => state.companySettings) || DEFAULT_COMPANY_SETTINGS;
  const formattedDate = format(date, 'dd MMMM yyyy', { locale: id });

  return (
    <div
      id="surat-jalan-a4-template"
      className="bg-white text-black flex flex-col"
      style={{
        width: '240mm',
        minHeight: '140mm',
        padding: '8mm 12mm',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      <div className="flex justify-between items-start mb-6">
        <div className="flex flex-col w-[55%]">
          <div className="flex items-start gap-3 mb-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-lontar.png"
              alt={`Logo ${companySettings.company_name}`}
              width={72}
              height={68}
              className="w-[72px] h-[68px] object-contain shrink-0"
            />
            <div className="flex flex-col pt-1">
              <h2 className="text-xl md:text-2xl font-extrabold tracking-wide mb-1 uppercase" style={{ color: '#002B5B' }}>
                {companySettings.company_name}
              </h2>
              <p className="text-xs text-slate-800">{companySettings.address}</p>
              <p className="text-xs text-slate-800">Telp. {companySettings.phone}</p>
              <p className="text-xs text-slate-800">E-mail: {companySettings.email}</p>
            </div>
          </div>

          <div className="text-sm">
            <p className="font-bold mb-1">Kepada Yth.</p>
            <p className="font-bold text-base">{client?.nama || 'NAMA KLIEN'}</p>
            <div className="whitespace-pre-line mt-1 max-w-[85%]">{client?.alamat || 'Alamat Klien'}</div>
            {client?.npwp && <p className="mt-1">NPWP: {client.npwp}</p>}
          </div>
        </div>

        <div className="flex flex-col w-[45%] pl-8 pt-2">
          <h2 className="text-2xl font-bold uppercase tracking-widest underline mb-4">SURAT JALAN</h2>
          <table className="text-sm font-semibold mb-6">
            <tbody>
              <tr>
                <td className="w-16 pb-1">No</td>
                <td className="pb-1">: {suratNo || '-'}</td>
              </tr>
              <tr>
                <td>Tanggal</td>
                <td>: {formattedDate}</td>
              </tr>
            </tbody>
          </table>

          <h3 className="font-bold text-lg mb-2">Purchase Order</h3>
          <table className="text-sm font-semibold">
            <tbody>
              <tr>
                <td className="w-16 pb-1">No</td>
                <td className="pb-1">: {poNumber || '-'}</td>
              </tr>
              <tr>
                <td>Tanggal</td>
                <td>
                  :{' '}
                  {poDate
                    ? typeof poDate === 'string'
                      ? format(new Date(poDate), 'dd MMMM yyyy', { locale: id })
                      : format(poDate, 'dd MMMM yyyy', { locale: id })
                    : '-'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="mb-4 text-sm">
        <p>Bersama ini kami kirimkan sejumlah barang berikut ini :</p>
      </div>

      <table className="w-full border-collapse border border-black mb-12 text-sm">
        <thead className="bg-gray-100 font-bold">
          <tr>
            <th className="border border-black p-2 w-10 text-center">NO</th>
            <th className="border border-black p-2 w-20 text-center">QTY</th>
            <th className="border border-black p-2 w-24 text-center">SATUAN</th>
            <th className="border border-black p-2 text-left">NAMA BARANG</th>
            <th className="border border-black p-2 w-48 text-left">KETERANGAN</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={item.id}>
              <td className="border border-black p-2 text-center">{index + 1}</td>
              <td className="border border-black p-2 text-center">{item.qty}</td>
              <td className="border border-black p-2 text-center">{item.satuan}</td>
              <td className="border border-black p-2">{item.nama}</td>
              <td className="border border-black p-2">{item.keterangan || '-'}</td>
            </tr>
          ))}
          {Array.from({ length: 2 }).map((_, i) => (
            <tr key={`empty-${i}`}>
              <td className="border border-black p-2 text-center text-transparent h-8">-</td>
              <td className="border border-black p-2 text-transparent">-</td>
              <td className="border border-black p-2 text-transparent">-</td>
              <td className="border border-black p-2 text-transparent">-</td>
              <td className="border border-black p-2 text-transparent">-</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-between text-sm mt-8 px-10">
        <div className="w-1/3 text-center flex flex-col items-center">
          <p className="mb-2">Penerima / Toko,</p>
          <div className="h-16"></div>
          <p className="font-bold border-b border-black min-w-[128px] text-center">
            {penerima || '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          </p>
        </div>

        <div className="w-1/3 text-center flex flex-col items-center">
          <p className="mb-2">Sopir / Pengirim,</p>
          <div className="h-16"></div>
          <p className="font-bold border-b border-black min-w-[128px]">
            {'\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          </p>
        </div>

        <div className="w-1/3 text-center flex flex-col items-center">
          <p className="mb-2">Hormat Kami,</p>
          <div className="h-16 flex items-center justify-center">
            {ttdUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={ttdUrl}
                alt="Tanda tangan pengirim"
                width={160}
                height={64}
                className="max-h-16 w-auto object-contain mix-blend-multiply"
              />
            ) : (
              <div className="h-16"></div>
            )}
          </div>
          <p className="font-bold underline mt-2">
            {companySettings.director_name || pengirim || 'M. SOLEH'}
          </p>
        </div>
      </div>
    </div>
  );
}
