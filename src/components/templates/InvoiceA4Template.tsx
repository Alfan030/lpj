'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { formatNumber } from '@/utils/format';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';

interface InvoiceA4TemplateProps {
  client: Client | null;
  items: InvoiceItem[];
  ppnRate: number;
  invoiceNo: string;
  poNumber?: string;
  poDate?: Date | string | null;
  salesDiscount?: number;
  globalDiscount?: number;
  date: Date;
  kopUrl: string | null;
  ttdUrl?: string | null;
}

export function InvoiceA4Template({
  client,
  items,
  ppnRate,
  invoiceNo,
  poNumber,
  poDate,
  salesDiscount = 0,
  globalDiscount = 0,
  date,
  kopUrl,
  ttdUrl,
}: InvoiceA4TemplateProps) {
  const companySettings = useStore((state) => state.companySettings) || DEFAULT_COMPANY_SETTINGS;

  const calc = calculateInvoice({
    items: items.map((i) => ({
      description: i.nama,
      qty: i.qty,
      unitPrice: i.harga,
      itemDiscount: i.diskon,
      isLuxuryGoods: i.isLuxuryGoods || ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
    salesDiscount,
    downPaymentOrDeduction: globalDiscount,
  });

  const formattedDate = format(date, 'dd MMMM yyyy', { locale: id });
  const showDppNilaiLain = ppnRate === 11 && calc.dppKomersial > 0;
  const footerRowCount = 4 + (salesDiscount > 0 ? 1 : 0) + (showDppNilaiLain ? 1 : 0);

  return (
    <div
      id="invoice-a4-template"
      className="bg-white text-black"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '15mm 20mm',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      <div className="w-full mb-6 text-center border-b-2 border-black pb-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={kopUrl || '/kop-default.png'}
          alt={`Kop Surat ${companySettings.company_name}`}
          width={647}
          height={108}
          className="max-h-24 w-auto mx-auto object-contain"
        />
      </div>

      <div className="w-full text-center mb-6">
        <h2 className="text-xl font-bold uppercase underline">FAKTUR PENJUALAN</h2>
      </div>

      <div className="flex justify-between items-start mb-2">
        <div className="w-1/2">
          <table className="text-sm">
            <tbody>
              <tr>
                <td className="pr-4 py-1 font-semibold">Invoice</td>
                <td>: {invoiceNo || '-'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="w-1/2 flex justify-end">
          <p className="text-sm">Tanggal: {formattedDate}</p>
        </div>
      </div>

      <div className="flex justify-between items-start mb-8">
        <div className="w-1/2 pr-4">
          <div className="text-sm border p-3 border-black w-full max-w-xs">
            <p className="font-bold mb-1">Kepada Yth.</p>
            <p className="font-bold">{client?.nama || 'NAMA KLIEN'}</p>
            <p className="mt-1">{client?.alamat || 'Alamat Klien'}</p>
            {client?.npwp && <p className="mt-1">NPWP: {client.npwp}</p>}
          </div>
        </div>

        <div className="w-1/2 max-w-sm flex justify-end">
          {(poNumber || poDate) && (
            <div className="text-sm text-right">
              {poNumber && (
                <p>
                  No. Purchase Order : <span className="font-semibold">{poNumber}</span>
                </p>
              )}
              {poDate && (
                <p className={poNumber ? 'mt-1' : ''}>
                  Tanggal PO :{' '}
                  <span className="font-semibold">
                    {typeof poDate === 'string'
                      ? format(new Date(poDate), 'dd MMMM yyyy', { locale: id })
                      : format(poDate, 'dd MMMM yyyy', { locale: id })}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <table className="w-full border-collapse border border-black text-sm">
        <thead className="bg-[#b8d1e0] font-bold text-center">
          <tr>
            <th className="border border-black p-1 w-10">NO.</th>
            <th className="border border-black p-1 w-16">QTY</th>
            <th className="border border-black p-1">URAIAN</th>
            <th className="border border-black p-1 w-32">HARGA SATUAN</th>
            <th className="border border-black p-1 w-32">TOTAL HARGA</th>
          </tr>
          <tr>
            <th className="border border-black py-0.5 text-xs font-normal">1</th>
            <th className="border border-black py-0.5 text-xs font-normal">2</th>
            <th className="border border-black py-0.5 text-xs font-normal">3</th>
            <th className="border border-black py-0.5 text-xs font-normal">4</th>
            <th className="border border-black py-0.5 text-xs font-normal">5</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => {
            const itemTotal = Math.max(0, item.qty * item.harga - item.diskon);
            return (
              <tr key={item.id}>
                <td className="border-x border-black p-1 text-center align-top">{index + 1}</td>
                <td className="border-x border-black p-1 text-center align-top">
                  {item.qty} {item.satuan}
                </td>
                <td className="border-x border-black p-1 align-top">{item.nama}</td>
                <td className="border-x border-black p-1 align-top relative">
                  <span className="absolute left-2">Rp</span>
                  <span className="float-right">{formatNumber(item.harga)}</span>
                </td>
                <td className="border-x border-black p-1 align-top relative">
                  <span className="absolute left-2">Rp</span>
                  <span className="float-right">{formatNumber(itemTotal)}</span>
                </td>
              </tr>
            );
          })}
          {Array.from({ length: 2 }).map((_, i) => (
            <tr key={`empty-${i}`}>
              <td className="border-x border-black p-1 text-center text-transparent h-6">-</td>
              <td className="border-x border-black p-1 text-transparent h-6">-</td>
              <td className="border-x border-black p-1 text-transparent h-6">-</td>
              <td className="border-x border-black p-1 text-transparent h-6">-</td>
              <td className="border-x border-black p-1 text-transparent h-6">-</td>
            </tr>
          ))}
          <tr className="border-t border-black">
            <td colSpan={5} className="p-0 border-0 h-0"></td>
          </tr>
        </tbody>
        <tfoot className="bg-white">
          <tr>
            <td colSpan={3} rowSpan={footerRowCount} className="border border-black p-2 align-top italic text-left">
              TERBILANG :<br />
              <span className="font-normal capitalize">{calc.terbilang}</span>
            </td>
            <td className="border border-black px-2 py-1 text-left italic">Sub Total</td>
            <td className="border border-black px-2 py-1 relative">
              <span className="absolute left-2">Rp</span>
              <span className="float-right">{calc.subtotal ? formatNumber(calc.subtotal) : '-'}</span>
            </td>
          </tr>
          {salesDiscount > 0 && (
            <tr>
              <td className="border border-black px-2 py-1 text-left italic">Diskon Penjualan</td>
              <td className="border border-black px-2 py-1 relative">
                <span className="absolute left-2">Rp</span>
                <span className="float-right">{formatNumber(calc.salesDiscount)}</span>
              </td>
            </tr>
          )}
          {showDppNilaiLain && (
            <tr>
              <td className="border border-black px-2 py-1 text-left italic text-xs">
                DPP Nilai Lain (11/12)
              </td>
              <td className="border border-black px-2 py-1 relative">
                <span className="absolute left-2">Rp</span>
                <span className="float-right">{formatNumber(calc.dppNilaiLain)}</span>
              </td>
            </tr>
          )}
          <tr>
            <td className="border border-black px-2 py-1 text-left italic">
              {ppnRate === 11 ? 'PPN 12% (Efektif 11%)' : `PPN ${ppnRate}%`}
            </td>
            <td className="border border-black px-2 py-1 relative">
              <span className="absolute left-2">Rp</span>
              <span className="float-right">{calc.ppnAmount ? formatNumber(calc.ppnAmount) : '-'}</span>
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1 text-left italic">Uang Muka / Potongan</td>
            <td className="border border-black px-2 py-1 relative">
              <span className="absolute left-2">Rp</span>
              <span className="float-right">
                {calc.downPaymentOrDeduction > 0 ? formatNumber(calc.downPaymentOrDeduction) : '-'}
              </span>
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1 text-left italic font-bold">Total</td>
            <td className="border border-black px-2 py-1 relative font-bold">
              <span className="absolute left-2">Rp</span>
              <span className="float-right">{calc.grandTotal ? formatNumber(calc.grandTotal) : '-'}</span>
            </td>
          </tr>

          <tr>
            <td colSpan={5} className="border border-black p-0 h-2"></td>
          </tr>
          <tr>
            <td colSpan={5} className="border border-black p-3 text-left">
              <div className="flex flex-col text-sm">
                <span className="mb-1">Pembayaran ditransfer ke Rekening :</span>
                <div className="flex items-center">
                  <span className="w-16 font-bold underline italic">{companySettings.bank_name || 'BCA'}</span>
                  <span className="w-24">Atas Nama</span>
                  <span>: {companySettings.bank_account_holder || companySettings.company_name.toUpperCase()}</span>
                </div>
                <div className="flex items-center">
                  <span className="w-16"></span>
                  <span className="w-24">No Rekening</span>
                  <span>: {companySettings.bank_account_number || '4540308492'}</span>
                </div>
              </div>
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="flex justify-start text-sm mt-8">
        <div className="text-center flex flex-col items-center ml-8">
          <p className="mb-2">Hormat Kami,</p>
          <div className="h-16 flex items-center justify-center">
            {ttdUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={ttdUrl}
                alt="Tanda tangan Direktur"
                width={160}
                height={64}
                className="max-h-16 w-auto object-contain mix-blend-multiply"
              />
            ) : (
              <div className="h-16"></div>
            )}
          </div>
          <p className="font-bold border-b border-black px-4 mt-2">
            ( {companySettings.director_name || 'M. SOLEH'} )
          </p>
          <p className="italic mt-1">Direktur</p>
        </div>
      </div>
    </div>
  );
}
