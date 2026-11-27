'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';

interface SuratPenawaranA4TemplateProps {
  client: Client | null;
  items: InvoiceItem[];
  suratNo: string;
  date: Date;
  kopUrl: string | null;
  pengirim: string;
  ppnRate?: number;
  lampiran?: string;
  hal?: string;
  syaratPenyerahan?: string;
  waktuPengiriman?: string;
  offerValidity?: string;
  pembayaran?: string;
  ttdUrl?: string | null;
}

export function SuratPenawaranA4Template({
  client,
  items,
  suratNo,
  date,
  pengirim,
  ppnRate = 11,
  lampiran,
  hal,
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

  return (
    <div
      id="surat-penawaran-a4-template"
      className="bg-white text-black flex flex-col relative"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '12mm 15mm',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      <div className="flex items-start gap-4 mb-4 border-b-2 border-black pb-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-lontar.png"
          alt={`Logo ${companySettings.company_name}`}
          width={84}
          height={79}
          className="w-[84px] h-[79px] object-contain shrink-0"
        />
        <div className="flex flex-col pt-1">
          <h2 className="text-2xl font-extrabold tracking-wide mb-1 uppercase" style={{ color: '#002B5B' }}>
            {companySettings.company_name}
          </h2>
          <p className="text-sm font-semibold text-slate-800">{companySettings.address}</p>
          <p className="text-sm font-semibold text-slate-800">Telp. {companySettings.phone}</p>
          <p className="text-sm font-semibold text-slate-800">E-mail : {companySettings.email}</p>
        </div>
      </div>

      <div className="mb-6">
        <h2 className="text-lg font-bold underline text-center">SURAT PENAWARAN</h2>
        <div className="flex justify-between items-start mt-4 text-sm font-semibold">
          <div>No : {suratNo || '-'}</div>
          <div>Surabaya, {formattedDate}</div>
        </div>
      </div>

      <div className="flex justify-between items-start mb-6 text-sm">
        <div className="w-1/2">
          <p>Kepada Yth.</p>
          <p className="font-bold">{client?.nama || 'NAMA KLIEN'}</p>
          <div className="whitespace-pre-line mt-1">{client?.alamat || 'Alamat Klien'}</div>
        </div>
        <div className="w-1/3">
          <table className="w-full">
            <tbody>
              <tr>
                <td className="w-20 font-semibold italic">Lampiran</td>
                <td>: {lampiran || '-'}</td>
              </tr>
              <tr>
                <td className="font-semibold">Hal</td>
                <td>: {hal || 'Penawaran Harga'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="text-sm mb-2">
        <p>Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :</p>
      </div>

      <table className="w-full border-collapse border-2 border-black mb-1 text-sm">
        <thead className="bg-gray-100 font-bold">
          <tr>
            <th className="border border-black p-1 w-8 text-center">NO</th>
            <th className="border border-black p-1 w-16 text-center" colSpan={2}>
              QTY
            </th>
            <th className="border border-black p-1 text-center">URAIAN</th>
            <th className="border border-black p-1 w-32 text-center">HARGA SATUAN</th>
            <th className="border border-black p-1 w-36 text-center">TOTAL HARGA</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={item.id} className="align-top">
              <td className="border border-black p-1 px-2 text-center">{index + 1}</td>
              <td className="border-b border-black p-1 px-2 text-right border-r-0 w-8">{item.qty}</td>
              <td className="border-b border-black border-r border-black p-1 px-1 text-left w-8">
                {item.satuan}
              </td>
              <td className="border border-black p-1 px-2">{item.nama}</td>
              <td className="border border-black p-1 px-2">
                <div className="flex justify-between">
                  <span>Rp</span>
                  <span>{item.harga.toLocaleString('id-ID')}</span>
                </div>
              </td>
              <td className="border border-black p-1 px-2">
                <div className="flex justify-between">
                  <span>Rp</span>
                  <span>{Math.max(0, item.qty * item.harga - item.diskon).toLocaleString('id-ID')}</span>
                </div>
              </td>
            </tr>
          ))}
          <tr className="h-24 align-top">
            <td className="border-x border-black border-b-2 border-black"></td>
            <td className="border-b-2 border-black border-r-0"></td>
            <td className="border-r border-black border-b-2 border-black"></td>
            <td className="border-x border-black border-b-2 border-black"></td>
            <td className="border-x border-black border-b-2 border-black"></td>
            <td className="border-x border-black border-b-2 border-black"></td>
          </tr>
          <tr className="font-semibold bg-gray-50 italic">
            <td className="border border-black p-1 px-2 text-right" colSpan={5}>
              Sub Total (DPP)
            </td>
            <td className="border border-black p-1 px-2">
              <div className="flex justify-between font-bold">
                <span>Rp</span>
                <span>{calc.dppKomersial.toLocaleString('id-ID')}</span>
              </div>
            </td>
          </tr>
          {ppnRate > 0 && (
            <tr className="font-semibold bg-gray-50 italic">
              <td className="border border-black p-1 px-2 text-right" colSpan={5}>
                {ppnRate === 11 ? 'PPN 12% × DPP Nilai Lain (Efektif 11%)' : `PPN ${ppnRate}%`}
              </td>
              <td className="border border-black p-1 px-2">
                <div className="flex justify-between font-bold">
                  <span>Rp</span>
                  <span>{calc.ppnAmount.toLocaleString('id-ID')}</span>
                </div>
              </td>
            </tr>
          )}
          <tr className="font-bold bg-gray-100">
            <td className="border border-black p-1 px-2 text-right" colSpan={5}>
              Grand Total Penawaran
            </td>
            <td className="border border-black p-1 px-2">
              <div className="flex justify-between font-bold">
                <span>Rp</span>
                <span>{calc.grandTotal.toLocaleString('id-ID')}</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <div className="border-2 border-black border-t-0 p-2 text-sm font-semibold mb-0 flex flex-col gap-0.5">
        <div className="flex">
          <div className="w-56">Keterangan Pajak (PPN)</div>
          <div>
            :{' '}
            {ppnRate === 0
              ? 'Harga Non-PPN (0%)'
              : ppnRate === 11
              ? 'Termasuk PPN 12% × DPP Nilai Lain 11/12 (Efektif 11%)'
              : 'Termasuk PPN 12%'}
          </div>
        </div>
        <div className="flex">
          <div className="w-56">Syarat penyerahan barang</div>
          <div>: {syaratPenyerahan || '-'}</div>
        </div>
        <div className="flex">
          <div className="w-56">Waktu pengiriman barang</div>
          <div>: {waktuPengiriman || '-'}</div>
        </div>
        <div className="flex">
          <div className="w-56">Masa berlaku penawaran</div>
          <div>: {offerValidity || '-'}</div>
        </div>
        <div className="flex">
          <div className="w-56">Pembayaran</div>
          <div>: {pembayaran || '-'}</div>
        </div>
      </div>

      <div className="border-2 border-black border-t-0 p-2 px-6 pb-6 text-sm relative flex-1 min-h-[160px]">
        <div className="absolute left-6 top-4 font-bold text-center flex flex-col items-center">
          <p className="mb-1">Hormat Kami</p>
          <div className="h-24 w-40 flex items-center justify-center relative">
            {ttdUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={ttdUrl}
                alt="Tanda tangan pimpinan"
                width={160}
                height={96}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 max-h-28 w-auto object-contain mix-blend-multiply opacity-90 z-10"
                style={{ maxWidth: '140%' }}
              />
            )}
          </div>
          <p className="font-bold">( {companySettings.director_name || pengirim || 'M. SOLEH'} )</p>
          <p className="font-bold">Direktur</p>
        </div>
      </div>
    </div>
  );
}
