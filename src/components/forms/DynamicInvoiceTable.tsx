'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useStore } from '@/store/useStore';
import { Plus, Trash2 } from 'lucide-react';
import { formatRupiah } from '@/utils/format';

export interface InvoiceItem {
  id: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  diskon: number;
}

interface DynamicInvoiceTableProps {
  items: InvoiceItem[];
  onChange: (items: InvoiceItem[]) => void;
  ppnRate: number;
  onPpnRateChange: (rate: number) => void;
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
                Kode: {p.kode_barang || '-'} | Modal: {formatRupiah(p.harga_modal)}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DynamicInvoiceTable({
  items,
  onChange,
  ppnRate,
  onPpnRateChange,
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

  const subtotal = items.reduce((acc, item) => acc + (item.qty * item.harga - item.diskon), 0);
  const ppnAmount = subtotal * (ppnRate / 100);
  const grandTotal = subtotal + ppnAmount - globalDiscount;

  return (
    <div className="space-y-4">
      <div className="border border-border rounded-xl bg-card overflow-x-auto">
        <Table className="min-w-[680px]">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead>Deskripsi Barang / Jasa</TableHead>
              <TableHead className="w-[88px]">Qty</TableHead>
              <TableHead className="w-[100px]">Satuan</TableHead>
              <TableHead className="w-[160px]">Harga Satuan</TableHead>
              <TableHead className="w-[130px]">Potongan</TableHead>
              <TableHead className="w-[150px] text-right">Subtotal</TableHead>
              <TableHead className="w-[56px]">
                <span className="sr-only">Hapus</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => {
              const matchedProd = products.find((p) => p.nama_barang === item.nama);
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
                        Modal internal: {formatRupiah(matchedProd.harga_modal)}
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
                      value={item.satuan}
                      onChange={(e) => updateItem(item.id, 'satuan', e.target.value)}
                      placeholder="Pcs"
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
                        updateItem(item.id, 'diskon', rawValue ? parseInt(rawValue, 10) : 0);
                      }}
                      autoComplete="off"
                    />
                  </TableCell>
                  <TableCell className="text-right font-semibold font-mono tabular-nums align-top pt-5">
                    {formatRupiah(item.qty * item.harga - item.diskon)}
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

      <div className="flex justify-end pt-2">
        <div className="w-full lg:w-3/5 space-y-2.5 text-sm">
          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="font-medium text-muted-foreground">Subtotal (DPP)</span>
            <span className="font-semibold font-mono tabular-nums">{formatRupiah(subtotal)}</span>
          </div>

          {!hideTaxAndDiscountSummary && (
            <>
              <div className="flex flex-wrap justify-between items-center gap-2 py-2 border-b border-border">
                <fieldset className="flex items-center gap-4">
                  <legend className="sr-only">Tarif PPN</legend>
                  <span className="font-medium text-muted-foreground">PPN</span>
                  <div className="flex items-center gap-3">
                    {[0, 11, 12].map((rate) => (
                      <label
                        key={rate}
                        htmlFor={`ppn-rate-${rate}`}
                        className="inline-flex items-center gap-1.5 min-h-9 px-1 text-foreground"
                      >
                        <input
                          id={`ppn-rate-${rate}`}
                          type="radio"
                          name="ppn"
                          className="accent-primary w-4 h-4"
                          checked={ppnRate === rate}
                          onChange={() => onPpnRateChange(rate)}
                        />
                        <span>{rate}%</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <span className="font-semibold font-mono tabular-nums">{formatRupiah(ppnAmount)}</span>
              </div>

              <div className="flex justify-between items-center py-2 border-b border-border">
                <label htmlFor="global-discount-input" className="font-medium text-muted-foreground">
                  Potongan Akhir (Rp)
                </label>
                <Input
                  id="global-discount-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={globalDiscount ? globalDiscount.toLocaleString('id-ID') : ''}
                  onChange={(e) => {
                    const rawValue = e.target.value.replace(/[^0-9]/g, '');
                    onGlobalDiscountChange?.(rawValue ? parseInt(rawValue, 10) : 0);
                  }}
                  className="w-36 text-right font-semibold font-mono tabular-nums"
                />
              </div>

              <div className="flex justify-between items-center pt-2 text-base">
                <span className="font-bold text-foreground">Total Tagihan</span>
                <span className="font-bold text-primary font-mono tabular-nums text-lg">
                  {formatRupiah(grandTotal)}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
