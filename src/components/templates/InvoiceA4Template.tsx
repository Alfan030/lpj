'use client';

import { Client, useStore, DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { InvoiceItem } from '@/components/forms/DynamicInvoiceTable';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import '@/styles/a4-official-print.css';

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

const fmtNum2 = (n: number) =>
  Math.round(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function RpCell({ amount, isDash = false }: { amount: number; isDash?: boolean }) {
  return (
    <div className="flex justify-between items-center w-full whitespace-nowrap">
      <span>Rp.</span>
      <span>{isDash ? '-' : fmtNum2(amount)}</span>
    </div>
  );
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
  const formattedPoDate = poDate
    ? typeof poDate === 'string'
      ? format(new Date(poDate), 'dd MMMM yyyy', { locale: id })
      : format(poDate, 'dd MMMM yyyy', { locale: id })
    : '-';

  const totalDiscount = (calc.salesDiscount || 0) + (calc.downPaymentOrDeduction || 0);
  const clientDisplay = client?.nama
    ? toSmartTitleCase(client.nama).toUpperCase()
    : 'NAMA KLIEN';
  const clientAddr = client?.alamat ? toSmartTitleCase(client.alamat) : '-';
  const phoneText = companySettings.phone || '085101423118 - 081333236454';
  const emailText = companySettings.email || 'lontarpratamajaya@gmail.com';

  return (
    <div
      id="invoice-a4-template"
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

      {/* Baris Nomor & Surabaya, Tanggal */}
      <div className="flex justify-between items-center text-[12px] mb-2">
        <div>No : {invoiceNo || '-'}</div>
        <div>Surabaya, {formattedDate}</div>
      </div>

      {/* Judul Tengah */}
      <div className="text-center mb-3">
        <h3 className="text-[16px] font-bold uppercase underline tracking-wide">
          FAKTUR PENJUALAN
        </h3>
      </div>

      {/* Quote To (kiri) & Purchase Order (kanan) */}
      <div className="flex justify-between items-start text-[12px] mb-3">
        <div className="w-[54%]">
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
        <div className="w-[42%] pl-4">
          <p className="font-bold">Purchase Order</p>
          <table className="text-[11.5px] mt-0.5 border-collapse">
            <tbody>
              <tr>
                <td className="pr-2">No</td>
                <td className="pr-1.5">:</td>
                <td>{poNumber || '-'}</td>
              </tr>
              <tr>
                <td className="pr-2">Tanggal</td>
                <td className="pr-1.5">:</td>
                <td>{formattedPoDate}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabel Utama Fixed Height */}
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
              <th className="border-r border-[#262e38] py-1">NO</th>
              <th colSpan={2} className="border-r border-[#262e38] py-1">
                QTY
              </th>
              <th className="border-r border-[#262e38] py-1">URAIAN</th>
              <th className="border-r border-[#262e38] py-1">HARGA SATUAN</th>
              <th className="py-1">TOTAL HARGA</th>
            </tr>
            <tr className="text-center text-[10px] border-b border-[#262e38]">
              <th className="border-r border-[#262e38] py-0.5 font-normal">1</th>
              <th colSpan={2} className="border-r border-[#262e38] py-0.5 font-normal">
                2
              </th>
              <th className="border-r border-[#262e38] py-0.5 font-normal">3</th>
              <th className="border-r border-[#262e38] py-0.5 font-normal">4</th>
              <th className="py-0.5 font-normal">5</th>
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

      {/* Footer Tabel: Terbilang (kiri) & 4 Baris Ringkasan (kanan) */}
      <div className="flex border border-t-0 border-[#262e38] text-[11.5px]">
        <div className="flex-1 p-2 border-r border-[#262e38]">
          <p className="italic">TERBILANG :</p>
          <p className="font-bold italic mt-1">{calc.terbilang || 'Nol Rupiah'}</p>
        </div>
        <div className="w-[236px] flex flex-col">
          <div className="flex border-b border-[#262e38]">
            <div className="w-[118px] px-2 py-1 italic border-r border-[#262e38]">Sub - Total</div>
            <div className="w-[118px] px-2 py-1">
              <RpCell amount={calc.subtotal} />
            </div>
          </div>
          <div className="flex border-b border-[#262e38]">
            <div className="w-[118px] px-2 py-1 italic border-r border-[#262e38]">
              {ppnRate > 0 ? `PPN ${ppnRate}%` : 'PPN 0%'}
            </div>
            <div className="w-[118px] px-2 py-1">
              <RpCell amount={calc.ppnAmount} />
            </div>
          </div>
          <div className="flex border-b border-[#262e38]">
            <div className="w-[118px] px-2 py-1 italic border-r border-[#262e38]">Discount</div>
            <div className="w-[118px] px-2 py-1">
              <RpCell amount={totalDiscount} isDash={totalDiscount <= 0} />
            </div>
          </div>
          <div className="flex font-bold">
            <div className="w-[118px] px-2 py-1 border-r border-[#262e38]">Total</div>
            <div className="w-[118px] px-2 py-1">
              <RpCell amount={calc.grandTotal} />
            </div>
          </div>
        </div>
      </div>

      {/* Kotak Bawah Menyatu: Rekening Bank (dengan garis horizontal penuh) + Tanda Tangan President Director */}
      <div className="border border-t-0 border-[#262e38] text-[11.5px] flex flex-col justify-between min-h-[190px]">
        <div className="px-6 py-2.5 border-b border-[#262e38]">
          <p>Pembayaran ditransfer ke Rekening :</p>
          <div className="flex items-start mt-0.5">
            <span className="w-14 font-bold italic">
              {companySettings.bank_name || 'BCA'}
            </span>
            <table className="border-collapse">
              <tbody>
                <tr>
                  <td className="w-24 pr-1">Atas Nama</td>
                  <td className="pr-1.5">:</td>
                  <td>{companySettings.bank_account_holder || 'PT LONTAR PRATAMA JAYA'}</td>
                </tr>
                <tr>
                  <td className="w-24 pr-1">No Rekening</td>
                  <td className="pr-1.5">:</td>
                  <td>{companySettings.bank_account_number || '4540308492'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-6 py-3">
          <div className="w-44 text-center">
            <p>Hormat Kami</p>
            <div className="h-16 flex items-center justify-center my-1">
              {ttdUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={ttdUrl}
                  alt="Tanda tangan Direktur"
                  width={120}
                  height={64}
                  className="max-h-16 w-auto object-contain mix-blend-multiply"
                />
              ) : null}
            </div>
            <p className="font-bold border-b border-[#0f172a] inline-block px-3">
              ( {companySettings.director_name || 'M. SOLEH'} )
            </p>
            <p className="text-[11px] mt-0.5">President Director</p>
          </div>
        </div>
      </div>
    </div>
  );
}
