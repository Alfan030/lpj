'use client';

import { useState } from 'react';
import { useStore, Product } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ProductFormProps {
  onSuccess: () => void;
  initialData?: Product;
}

export function ProductForm({ onSuccess, initialData }: ProductFormProps) {
  const addProduct = useStore((state) => state.addProduct);
  const updateProduct = useStore((state) => state.updateProduct);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    kode_barang: initialData?.kode_barang || '',
    nama_barang: initialData?.nama_barang || '',
    satuan: initialData?.satuan || 'Pcs',
    harga_modal: initialData?.harga_modal || 0,
    harga_jual: initialData?.harga_jual || 0,
    stock_qty: initialData?.stock_qty ?? 0,
    min_stock: initialData?.min_stock ?? 0,
    is_luxury_goods: Boolean(initialData?.is_luxury_goods),
  });

  const [margin, setMargin] = useState<number>(() => {
    if (initialData && initialData.harga_modal > 0) {
      return Math.round(((initialData.harga_jual - initialData.harga_modal) / initialData.harga_modal) * 100);
    }
    return 10;
  });

  const handleMarginChange = (m: number) => {
    setMargin(m);
    const newJual = Math.round(formData.harga_modal + (formData.harga_modal * m) / 100);
    setFormData((prev) => ({ ...prev, harga_jual: newJual }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (initialData) {
        await updateProduct(initialData.id, formData);
        toast.success('Data barang berhasil diperbarui.');
      } else {
        await addProduct(formData);
        toast.success('Barang baru berhasil ditambahkan.');
      }
      onSuccess();
    } catch (err) {
      console.error(err);
      toast.error('Gagal menyimpan data barang.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="prod-kode" className="block text-sm font-medium text-foreground">
            Kode Barang (SKU)
          </label>
          <Input
            id="prod-kode"
            value={formData.kode_barang}
            onChange={(e) => setFormData({ ...formData, kode_barang: e.target.value })}
            placeholder="Misal: BRG-001"
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="prod-satuan" className="block text-sm font-medium text-foreground">
            Satuan
          </label>
          <Input
            id="prod-satuan"
            value={formData.satuan}
            onChange={(e) => setFormData({ ...formData, satuan: e.target.value })}
            placeholder="Pcs, Kg, Rol, Unit"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="prod-nama" className="block text-sm font-medium text-foreground">
          Nama Barang / Jasa <span className="text-destructive">*</span>
        </label>
        <Input
          id="prod-nama"
          required
          value={formData.nama_barang}
          onChange={(e) => setFormData({ ...formData, nama_barang: e.target.value })}
          placeholder="Masukkan nama barang atau jasa"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="prod-stock" className="block text-sm font-medium text-foreground">
            Stok Gudang Saat Ini
          </label>
          <Input
            id="prod-stock"
            type="number"
            min="0"
            className="font-mono tabular-nums"
            value={formData.stock_qty}
            onChange={(e) => setFormData({ ...formData, stock_qty: Math.max(0, Number(e.target.value) || 0) })}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="prod-min-stock" className="block text-sm font-medium text-foreground">
            Batas Stok Minimum
          </label>
          <Input
            id="prod-min-stock"
            type="number"
            min="0"
            className="font-mono tabular-nums"
            value={formData.min_stock}
            onChange={(e) => setFormData({ ...formData, min_stock: Math.max(0, Number(e.target.value) || 0) })}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="prod-modal" className="block text-sm font-medium text-foreground">
            Harga Modal (Rp)
          </label>
          <Input
            id="prod-modal"
            type="text"
            inputMode="numeric"
            placeholder="0"
            className="font-mono tabular-nums"
            value={formData.harga_modal ? formData.harga_modal.toLocaleString('id-ID') : ''}
            onChange={(e) => {
              const rawValue = e.target.value.replace(/[^0-9]/g, '');
              const modal = rawValue ? parseInt(rawValue, 10) : 0;
              const newJual = Math.round(modal + (modal * margin) / 100);
              setFormData({ ...formData, harga_modal: modal, harga_jual: newJual });
            }}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="prod-jual" className="block text-sm font-medium text-foreground">
            Harga Jual (Rp)
          </label>
          <Input
            id="prod-jual"
            type="text"
            inputMode="numeric"
            placeholder="0"
            className="font-mono tabular-nums"
            value={formData.harga_jual ? formData.harga_jual.toLocaleString('id-ID') : ''}
            onChange={(e) => {
              const rawValue = e.target.value.replace(/[^0-9]/g, '');
              const jual = rawValue ? parseInt(rawValue, 10) : 0;
              setFormData({ ...formData, harga_jual: jual });
              if (formData.harga_modal > 0) {
                setMargin(Math.round(((jual - formData.harga_modal) / formData.harga_modal) * 100));
              }
            }}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="prod-margin-num" className="block text-sm font-medium text-foreground">
            Margin Keuntungan (%)
          </label>
          <div className="flex items-center gap-4">
            <input
              id="prod-margin-range"
              aria-label="Penggeser persentase margin keuntungan"
              type="range"
              min="0"
              max="500"
              value={margin}
              onChange={(e) => handleMarginChange(Number(e.target.value))}
              className="flex-1 accent-primary h-6"
            />
            <div className="flex items-center gap-1.5">
              <Input
                id="prod-margin-num"
                type="number"
                min="0"
                max="1000"
                value={margin}
                onChange={(e) => handleMarginChange(Number(e.target.value))}
                className="w-20 text-center font-mono tabular-nums"
              />
              <span className="text-sm font-medium text-muted-foreground">%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="pt-3 flex justify-end">
        <Button type="submit" disabled={loading} className="w-full sm:w-auto">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
          {initialData ? 'Simpan Perubahan' : 'Tambah Barang'}
        </Button>
      </div>
    </form>
  );
}
