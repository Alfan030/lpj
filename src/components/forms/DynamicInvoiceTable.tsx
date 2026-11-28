'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useStore } from '@/store/useStore';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import { formatRupiah } from '@/utils/format';
import { calculateInvoice } from '@/lib/invoiceCalculator';

export interface InvoiceItem {
  id: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  diskon: number;
  isLuxuryGoods?: boolean;
}

interface DynamicInvoiceTableProps {
  items: InvoiceItem[];
  onChange: (items: InvoiceItem[]) => void;
  ppnRate: number;
  onPpnRateChange: (rate: number) => void;
  salesDiscount?: number;
  onSalesDiscountChange?: (discount: number) => void;
  globalDiscount?: number;
  onGlobalDiscountChange?: (discount: number) => void;
  hideTaxAndDiscountSummary?: boolean;
}

function AutocompleteInput({
  id,
  value,
  onChange,
  onSelectProduct,
  products,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  onSelectProduct: (p: any) => void;
  products: any[];
  placeholder: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });

  useEffect(() => {
    setSearch(value);
  }, [value]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const updatePosition = () => {
    if (wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom,
        left: rect.left,
        width: rect.width,
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      window.addEventListener('scroll', updatePosition, true);
      window.addEventListener('resize', updatePosition);
      return () => {
        window.removeEventListener('scroll', updatePosition, true);
        window.removeEventListener('resize', updatePosition);
      };
    }
  }, [isOpen]);

  const filtered = products.filter((p) =>
    p.nama_barang.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="relative" ref={wrapperRef}>
      <Input
        id={id}
        aria-label="Deskripsi barang atau jasa"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => {
          updatePosition();
          setIsOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setIsOpen(false);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
      />
      {isOpen && filtered.length > 0 && (
        <div
          ref={dropdownRef}
          role="listbox"
          aria-label="Saran barang dari master data"
          className="fixed z-[9999] mt-1 bg-popover text-popover-foreground border border-border rounded-xl shadow-lg max-h-60 overflow-auto py-1"
          style={{ top: coords.top, left: coords.left, width: coords.width }}
        >
          {filtered.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                setSearch(p.nama_barang);
                onSelectProduct(p);
                setIsOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-muted focus-visible:bg-muted outline-none transition-colors border-b border-border last:border-0"
            >
              <div className="font-semibold text-foreground text-sm">{p.nama_barang}</div>
              <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                Kode: {p.kode_barang || '-'} | Jual: {formatRupiah(p.harga_jual)} | Stok: {p.stock_qty ?? 0} {p.satuan}
              </div>
            </button>
          ))}
        </div>
      )}
      <datalist id="satuan-options">
        <option value="PCS" />
        <option value="PAKET" />
        <option value="CTN" />
        <option value="RIM" />
        <option value="DUS" />
        <option value="BOX" />
        <option value="ROL" />
        <option value="SET" />
        <option value="UNIT" />
        <option value="KG" />
      </datalist>
    </div>
  );
}

export function DynamicInvoiceTable({
  items,
  onChange,
  ppnRate,
  onPpnRateChange,
  salesDiscount = 0,
  onSalesDiscountChange,
  globalDiscount = 0,
  onGlobalDiscountChange,
  hideTaxAndDiscountSummary = false,
}: DynamicInvoiceTableProps) {
  const products = useStore((state) => state.products);
  const fetchProducts = useStore((state) => state.fetchProducts);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const addItem = () => {
    onChange([
      ...items,
      { id: Math.random().toString(36).slice(2, 11), nama: '', qty: 1, satuan: 'Pcs', harga: 0, diskon: 0 },
    ]);
  };

  const removeItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const updateItem = (id: string, field: keyof InvoiceItem, value: string | number) => {
    onChange(items.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  };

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

  return (
    <div className="space-y-4">
      <div className="border border-border rounded-xl bg-card overflow-x-auto">
        <Table className="min-w-[660px]">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead>Deskripsi Barang / Jasa</TableHead>
              <TableHead className="w-[84px]">Qty</TableHead>
              <TableHead className="w-[96px]">Satuan</TableHead>
              <TableHead className="w-[148px]">Harga Satuan</TableHead>
              <TableHead className="w-[124px]">Potongan Item</TableHead>
              <TableHead className="w-[144px] text-right">Subtotal</TableHead>
              <TableHead className="w-[52px]">
                <span className="sr-only">Hapus</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => {
              const matchedProd = products.find((p) => p.nama_barang === item.nama);
              const lineSubtotal = Math.max(0, item.qty * item.harga - item.diskon);
              return (
                <TableRow key={item.id}>
                  <TableCell className="relative align-top pt-3">
                    <AutocompleteInput
                      id={`item-nama-${item.id}`}
                      value={item.nama}
                      onChange={(val) => updateItem(item.id, 'nama', val)}
                      onSelectProduct={(matchedProduct) => {
                        onChange(
                          items.map((i) =>
                            i.id === item.id
                              ? {
                                  ...i,
                                  nama: matchedProduct.nama_barang,
                                  harga: matchedProduct.harga_jual,
                                  satuan: matchedProduct.satuan,
                                  isLuxuryGoods: Boolean(matchedProduct.is_luxury_goods),
                                }
                              : i
                          )
                        );
                      }}
                      products={products}
                      placeholder="Ketik nama barang atau jasa"
                    />
                    {matchedProd && (
                      <div className="text-xs text-muted-foreground font-mono mt-1 ml-1">
                        Modal: {formatRupiah(matchedProd.harga_modal)} | Stok: {matchedProd.stock_qty ?? 0}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="align-top pt-3">
                    <Input
                      aria-label={`Jumlah baris ${idx + 1}`}
                      type="text"
                      inputMode="numeric"
                      className="font-mono tabular-nums"
                      value={item.qty ? item.qty.toLocaleString('id-ID') : ''}
                      onChange={(e) => {
                        const rawValue = e.target.value.replace(/[^0-9]/g, '');
                        updateItem(item.id, 'qty', rawValue ? parseInt(rawValue, 10) : 0);
                      }}
                      autoComplete="off"
                    />
                  </TableCell>
                  <TableCell className="align-top pt-3">
                    <Input
                      aria-label={`Satuan baris ${idx + 1}`}
                      list="satuan-options"
                      value={item.satuan}
                      onChange={(e) => updateItem(item.id, 'satuan', e.target.value.toUpperCase())}
                      placeholder="PCS"
                      autoComplete="off"
                    />
                  </TableCell>
                  <TableCell className="align-top pt-3">
                    <Input
                      aria-label={`Harga satuan baris ${idx + 1}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      className="font-mono tabular-nums"
                      value={item.harga ? item.harga.toLocaleString('id-ID') : ''}
                      onChange={(e) => {
                        const rawValue = e.target.value.replace(/[^0-9]/g, '');
                        updateItem(item.id, 'harga', rawValue ? parseInt(rawValue, 10) : 0);
                      }}
                      autoComplete="off"
                    />
                  </TableCell>
                  <TableCell className="align-top pt-3">
                    <Input
                      aria-label={`Potongan baris ${idx + 1}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      className="font-mono tabular-nums"
                      value={item.diskon ? item.diskon.toLocaleString('id-ID') : ''}
                      onChange={(e) => {
                        const rawValue = e.target.value.replace(/[^0-9]/g, '');
                        const maxLine = Math.max(0, item.qty * item.harga);
                        const parsed = rawValue ? parseInt(rawValue, 10) : 0;
                        updateItem(item.id, 'diskon', Math.min(maxLine, parsed));
                      }}
                      autoComplete="off"
                    />
                  </TableCell>
                  <TableCell className="text-right font-semibold font-mono tabular-nums align-top pt-5">
                    {formatRupiah(lineSubtotal)}
                  </TableCell>
                  <TableCell className="align-top pt-3">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Hapus baris ${idx + 1}`}
                      className="text-destructive hover:text-destructive"
                      onClick={() => removeItem(item.id)}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Button type="button" variant="outline" onClick={addItem} className="w-full border-dashed">
        <Plus className="w-4 h-4" aria-hidden="true" /> Tambah Baris Barang / Jasa
      </Button>

      {calc.warnings.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            {calc.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end pt-2">
        <div className="w-full lg:w-4/5 space-y-2.5 text-sm">
          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="font-medium text-muted-foreground">Subtotal Bruto</span>
            <span className="font-semibold font-mono tabular-nums">{formatRupiah(calc.subtotal)}</span>
          </div>

          {!hideTaxAndDiscountSummary && (
            <>
              {onSalesDiscountChange && (
                <div className="flex justify-between items-center py-2 border-b border-border gap-3">
                  <label htmlFor="sales-discount-input" className="font-medium text-muted-foreground">
                    Diskon Penjualan (Mengurangi DPP sebelum PPN)
                  </label>
                  <Input
                    id="sales-discount-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={salesDiscount ? salesDiscount.toLocaleString('id-ID') : ''}
                    onChange={(e) => {
                      const rawValue = e.target.value.replace(/[^0-9]/g, '');
                      const parsed = rawValue ? parseInt(rawValue, 10) : 0;
                      onSalesDiscountChange(Math.min(calc.subtotal, Math.max(0, parsed)));
                    }}
                    className="w-36 text-right font-semibold font-mono tabular-nums"
                  />
                </div>
              )}

              <div className="flex justify-between items-center py-2 border-b border-border">
                <span className="font-medium text-muted-foreground">DPP Komersial</span>
                <span className="font-semibold font-mono tabular-nums">{formatRupiah(calc.dppKomersial)}</span>
              </div>

              {ppnRate === 11 && calc.dppKomersial > 0 && (
                <div className="flex justify-between items-center py-2 border-b border-border text-xs">
                  <span className="font-medium text-muted-foreground">
                    DPP Nilai Lain (11/12 &times; DPP - PMK 131/2024)
                  </span>
                  <span className="font-semibold font-mono tabular-nums text-foreground">
                    {formatRupiah(calc.dppNilaiLain)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap justify-between items-center gap-2 py-2 border-b border-border">
                <fieldset className="flex flex-wrap items-center gap-3">
                  <legend className="sr-only">Tarif PPN PMK 131/2024</legend>
                  <span className="font-medium text-muted-foreground">Skema PPN</span>
                  <div className="flex flex-wrap items-center gap-3">
                    {[
                      { rate: 0, label: '0% (Non-PKP)' },
                      { rate: 11, label: '12% × 11/12 (Efektif 11%)' },
                      { rate: 12, label: '12% (BKP Mewah)' },
                    ].map((opt) => (
                      <label
                        key={opt.rate}
                        htmlFor={`ppn-rate-${opt.rate}`}
                        className="inline-flex items-center gap-1.5 min-h-9 px-1 text-foreground text-xs sm:text-sm"
                      >
                        <input
                          id={`ppn-rate-${opt.rate}`}
                          type="radio"
                          name="ppn"
                          className="accent-primary w-4 h-4"
                          checked={ppnRate === opt.rate}
                          onChange={() => onPpnRateChange(opt.rate)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <span className="font-semibold font-mono tabular-nums">{formatRupiah(calc.ppnAmount)}</span>
              </div>

              {onGlobalDiscountChange && (
                <div className="flex justify-between items-center py-2 border-b border-border gap-3">
                  <label htmlFor="global-discount-input" className="font-medium text-muted-foreground">
                    Uang Muka / Potongan Akhir (Setelah PPN)
                  </label>
                  <Input
                    id="global-discount-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={globalDiscount ? globalDiscount.toLocaleString('id-ID') : ''}
                    onChange={(e) => {
                      const rawValue = e.target.value.replace(/[^0-9]/g, '');
                      const parsed = rawValue ? parseInt(rawValue, 10) : 0;
                      onGlobalDiscountChange(Math.min(calc.totalBeforeDownPayment, Math.max(0, parsed)));
                    }}
                    className="w-36 text-right font-semibold font-mono tabular-nums"
                  />
                </div>
              )}

              <div className="flex justify-between items-center pt-2 text-base">
                <span className="font-bold text-foreground">Total Tagihan Bersih</span>
                <span className="font-bold text-primary font-mono tabular-nums text-lg">
                  {formatRupiah(calc.grandTotal)}
                </span>
              </div>
              <div className="text-right text-xs italic text-muted-foreground">
                Terbilang: {calc.terbilang}
              </div>
            </>
          )}
        </div>
      </div>
      <datalist id="satuan-options">
        <option value="PCS" />
        <option value="PAKET" />
        <option value="CTN" />
        <option value="RIM" />
        <option value="DUS" />
        <option value="BOX" />
        <option value="ROL" />
        <option value="SET" />
        <option value="UNIT" />
        <option value="KG" />
      </datalist>
    </div>
  );
}
