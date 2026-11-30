'use client';

import { useState, useEffect } from 'react';
import { useStore, Product } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ProductForm } from '@/components/forms/ProductForm';
import { ProductImportDialog } from '@/components/forms/ProductImportDialog';
import {
  Plus,
  Trash2,
  Loader2,
  Edit3,
  FileSpreadsheet,
  Search,
  AlertCircle,
  RefreshCw,
  ShoppingBag,
  History,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';
import { formatRupiah } from '@/utils/format';
import { supabase } from '@/lib/supabase';
import { normalizeProductName } from '@/lib/docNumbering';

export default function BarangPage() {
  const { role, authUser } = useAuth();
  const canEditBarang = role === 'admin' || role === 'finance';
  const products = useStore((state) => state.products);
  const productsLoading = useStore((state) => state.productsLoading);
  const productsError = useStore((state) => state.productsError);
  const fetchProducts = useStore((state) => state.fetchProducts);
  const addProduct = useStore((state) => state.addProduct);
  const updateProduct = useStore((state) => state.updateProduct);
  const deleteProduct = useStore((state) => state.deleteProduct);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    productId: '',
    newProductName: '',
    unit: 'PCS',
    supplierName: '',
    qty: 1,
    buyPrice: 0,
    purchaseDate: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingId, setDeletingId] = useState<string | number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProducts = products.filter(
    (p) =>
      p.nama_barang.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.kode_barang && p.kode_barang.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleOpenHistory = async (product: Product) => {
    setHistoryProduct(product);
    setHistoryLoading(true);
    setHistoryRows([]);
    try {
      const { data } = await supabase
        .from('product_price_history')
        .select('*')
        .eq('product_id', Number(product.id))
        .order('created_at', { ascending: false })
        .limit(5);
      setHistoryRows(data || []);
    } catch {
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Number(purchaseForm.qty) || 1);
    const buyPrice = Math.max(0, Number(purchaseForm.buyPrice) || 0);
    setSavingPurchase(true);
    try {
      let targetProduct = products.find((p) => String(p.id) === purchaseForm.productId);
      if (!targetProduct) {
        const rawName = purchaseForm.newProductName.trim();
        if (!rawName) {
          toast.error('Pilih barang atau ketik nama barang baru.');
          return;
        }
        const existing = products.find(
          (p) => normalizeProductName(p.nama_barang) === normalizeProductName(rawName)
        );
        if (existing) {
          targetProduct = existing;
        } else {
          await addProduct({
            kode_barang: '',
            nama_barang: rawName,
            satuan: (purchaseForm.unit || 'PCS').trim().toUpperCase() || 'PCS',
            harga_modal: buyPrice,
            harga_jual: 0,
            stock_qty: qty,
            min_stock: 0,
          });
          await fetchProducts();
          const refreshed = useStore
            .getState()
            .products.find((p) => normalizeProductName(p.nama_barang) === normalizeProductName(rawName));
          if (refreshed) targetProduct = refreshed;
        }
      } else {
        const nextStock = (targetProduct.stock_qty ?? 0) + qty;
        const nextBuy = buyPrice > 0 ? buyPrice : targetProduct.harga_modal || 0;
        const oldBuy = Number(targetProduct.harga_modal) || 0;
        await updateProduct(targetProduct.id, {
          stock_qty: nextStock,
          harga_modal: nextBuy,
        });
        if (buyPrice > 0 && buyPrice !== oldBuy) {
          try {
            await supabase.from('product_price_history').insert([
              {
                product_id: Number(targetProduct.id),
                product_name: targetProduct.nama_barang,
                old_buy_price: oldBuy,
                new_buy_price: nextBuy,
                old_sell_price: Number(targetProduct.harga_jual) || 0,
                new_sell_price: Number(targetProduct.harga_jual) || 0,
                source: 'purchase',
              },
            ]);
          } catch {
            // Abaikan jika tabel history belum tersedia
          }
        }
      }

      try {
        await supabase.from('purchase_records').insert([
          {
            product_id: targetProduct ? Number(targetProduct.id) : null,
            product_name: targetProduct?.nama_barang || purchaseForm.newProductName.trim(),
            supplier_name: purchaseForm.supplierName.trim() || null,
            qty,
            unit: targetProduct?.satuan || (purchaseForm.unit || 'PCS').trim().toUpperCase(),
            buy_price: buyPrice,
            total_amount: qty * buyPrice,
            purchase_date: purchaseForm.purchaseDate,
            notes: purchaseForm.notes.trim() || null,
            source_channel: 'web',
            created_by: authUser?.fullName || authUser?.email || 'Web User',
          },
        ]);
      } catch {
        // Abaikan jika tabel purchase_records belum dimigrasikan
      }

      toast.success('Pembelian barang tersimpan dan stok diperbarui.');
      setIsPurchaseOpen(false);
      setPurchaseForm({
        productId: '',
        newProductName: '',
        unit: 'PCS',
        supplierName: '',
        qty: 1,
        buyPrice: 0,
        purchaseDate: new Date().toISOString().split('T')[0],
        notes: '',
      });
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mencatat pembelian barang.');
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleDelete = async (productId: string | number, name: string) => {
    if (confirm(`Yakin ingin menghapus barang "${name}"?`)) {
      setDeletingId(productId);
      try {
        await deleteProduct(productId);
        toast.success(`Barang "${name}" telah dihapus.`);
      } catch {
        toast.error('Gagal menghapus barang. Pastikan barang belum dipakai pada dokumen aktif.');
      } finally {
        setDeletingId(null);
      }
    }
  };

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Master Data Barang &amp; Jasa
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Daftar barang, satuan, harga modal internal, dan harga jual pelanggan.
          </p>
        </div>

        {canEditBarang && (
          <div className="flex flex-wrap gap-2.5">
          <Dialog open={isPurchaseOpen} onOpenChange={setIsPurchaseOpen}>
            <Button type="button" variant="outline" onClick={() => setIsPurchaseOpen(true)}>
              <ShoppingBag className="w-4 h-4 text-primary" aria-hidden="true" />
              Input Pembelian
            </Button>
            <DialogContent className="sm:max-w-[460px] rounded-xl p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-foreground">
                  Input Pembelian Barang (Tambah Stok)
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSavePurchase} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="pur-prod" className="block text-sm font-medium text-foreground">
                    Pilih Barang Existing (atau kosongkan untuk barang baru)
                  </label>
                  <select
                    id="pur-prod"
                    value={purchaseForm.productId}
                    onChange={(e) => {
                      const chosen = products.find((p) => String(p.id) === e.target.value);
                      setPurchaseForm({
                        ...purchaseForm,
                        productId: e.target.value,
                        unit: chosen?.satuan || purchaseForm.unit,
                        buyPrice: chosen?.harga_modal || purchaseForm.buyPrice,
                      });
                    }}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">-- Barang Baru --</option>
                    {products.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.nama_barang} (Stok: {p.stock_qty ?? 0} {p.satuan})
                      </option>
                    ))}
                  </select>
                </div>
                {!purchaseForm.productId && (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="col-span-2 space-y-1.5">
                      <label htmlFor="pur-new-name" className="block text-sm font-medium">
                        Nama Barang Baru <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="pur-new-name"
                        required
                        value={purchaseForm.newProductName}
                        onChange={(e) => setPurchaseForm({ ...purchaseForm, newProductName: e.target.value })}
                        placeholder="Nama barang"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="pur-unit" className="block text-sm font-medium">
                        Satuan
                      </label>
                      <Input
                        id="pur-unit"
                        value={purchaseForm.unit}
                        onChange={(e) => setPurchaseForm({ ...purchaseForm, unit: e.target.value.toUpperCase() })}
                      />
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label htmlFor="pur-qty" className="block text-sm font-medium">
                      Qty Beli
                    </label>
                    <Input
                      id="pur-qty"
                      type="number"
                      min="1"
                      required
                      value={purchaseForm.qty}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, qty: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pur-price" className="block text-sm font-medium">
                      Harga Beli Satuan (Rp)
                    </label>
                    <Input
                      id="pur-price"
                      type="number"
                      min="0"
                      value={purchaseForm.buyPrice}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, buyPrice: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label htmlFor="pur-supplier" className="block text-sm font-medium">
                      Supplier (Opsional)
                    </label>
                    <Input
                      id="pur-supplier"
                      value={purchaseForm.supplierName}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, supplierName: e.target.value })}
                      placeholder="Nama supplier"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pur-date" className="block text-sm font-medium">
                      Tanggal
                    </label>
                    <Input
                      id="pur-date"
                      type="date"
                      value={purchaseForm.purchaseDate}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, purchaseDate: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={savingPurchase}>
                    {savingPurchase && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    Simpan Pembelian
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
            <Button type="button" variant="outline" onClick={() => setIsImportOpen(true)}>
              <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
              Impor Excel
            </Button>
            <DialogContent className="sm:max-w-[500px] rounded-xl p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-foreground">
                  Impor Master Data Barang
                </DialogTitle>
              </DialogHeader>
              <ProductImportDialog onSuccess={() => setIsImportOpen(false)} />
            </DialogContent>
          </Dialog>

          <Dialog
            open={isDialogOpen}
            onOpenChange={(open) => {
              setIsDialogOpen(open);
              if (!open) setEditingProduct(null);
            }}
          >
            <Button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setIsDialogOpen(true);
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Barang
            </Button>
            <DialogContent className="sm:max-w-[440px] rounded-xl p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-foreground">
                  {editingProduct ? 'Edit Data Barang' : 'Tambah Barang Baru'}
                </DialogTitle>
              </DialogHeader>
              <ProductForm
                key={editingProduct ? String(editingProduct.id) : 'new'}
                onSuccess={() => {
                  setIsDialogOpen(false);
                  setEditingProduct(null);
                }}
                onSwitchToEdit={(existing) => setEditingProduct(existing)}
                initialData={editingProduct || undefined}
              />
            </DialogContent>
          </Dialog>
        </div>
        )}
      </div>

      {productsError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat daftar barang</p>
              <p className="text-xs text-muted-foreground mt-0.5">{productsError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchProducts()}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      <section className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border">
          <div className="relative max-w-md">
            <label htmlFor="search-barang" className="sr-only">
              Cari nama atau kode barang
            </label>
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="search-barang"
              type="search"
              placeholder="Cari nama atau kode barang..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {productsLoading ? (
          <div role="status" className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="w-7 h-7 animate-spin text-primary mb-3" aria-hidden="true" />
            <span className="text-sm">Memuat master data barang...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Kode</TableHead>
                  <TableHead>Nama Barang / Jasa</TableHead>
                  <TableHead>Satuan</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">Harga Modal</TableHead>
                  <TableHead className="text-right">Harga Jual</TableHead>
                  <TableHead className="w-[140px] text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center">
                      <p className="text-sm font-medium text-foreground">
                        {searchQuery ? 'Barang yang dicari tidak ditemukan' : 'Belum ada data barang atau jasa'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {searchQuery
                          ? 'Periksa kembali kata kunci kode atau nama barang.'
                          : 'Tambahkan barang satu per satu atau impor sekaligus dari file Excel.'}
                      </p>
                      {!searchQuery && (
                        <div className="mt-3">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setEditingProduct(null);
                              setIsDialogOpen(true);
                            }}
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" /> Tambah Barang Pertama
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProducts.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {product.kode_barang || '-'}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">
                        {product.nama_barang}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{product.satuan}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                            (product.stock_qty ?? 0) <= (product.min_stock ?? 0) && (product.min_stock ?? 0) > 0
                              ? 'bg-destructive/15 text-destructive'
                              : 'bg-muted text-foreground'
                          }`}
                        >
                          {product.stock_qty ?? 0}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground font-mono tabular-nums">
                        {formatRupiah(product.harga_modal || 0)}
                      </TableCell>
                      <TableCell className="text-right text-[#065f46] dark:text-[#6ee7b7] font-semibold font-mono tabular-nums">
                        {formatRupiah(product.harga_jual || 0)}
                      </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Riwayat harga ${product.nama_barang}`}
                              onClick={() => handleOpenHistory(product)}
                            >
                              <History className="w-4 h-4" aria-hidden="true" />
                            </Button>
                            {canEditBarang && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${product.nama_barang}`}
                                  onClick={() => {
                                    setEditingProduct(product);
                                    setIsDialogOpen(true);
                                  }}
                                >
                                  <Edit3 className="w-4 h-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Hapus ${product.nama_barang}`}
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => handleDelete(product.id, product.nama_barang)}
                                  disabled={deletingId === product.id}
                                >
                                  {deletingId === product.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  )}
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <Dialog open={Boolean(historyProduct)} onOpenChange={(open) => !open && setHistoryProduct(null)}>
        <DialogContent className="sm:max-w-[520px] rounded-xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">
              Riwayat Harga (Maks. 5) - {historyProduct?.nama_barang}
            </DialogTitle>
          </DialogHeader>
          {historyProduct && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-border bg-muted/40 p-3 flex justify-between">
                <span>Harga Modal Saat Ini: <b>{formatRupiah(historyProduct.harga_modal || 0)}</b></span>
                <span>Harga Jual Saat Ini: <b>{formatRupiah(historyProduct.harga_jual || 0)}</b></span>
              </div>
              {historyLoading ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-primary" aria-hidden="true" />
                </div>
              ) : historyRows.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  Belum ada riwayat perubahan harga yang tercatat.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {historyRows.map((h: any, idx: number) => (
                    <div key={h.id || idx} className="rounded-lg border border-border p-2.5 text-xs space-y-1">
                      <div className="flex justify-between text-muted-foreground">
                        <span>{new Date(h.created_at).toLocaleString('id-ID')}</span>
                        <span className="uppercase font-mono">{h.source || 'web'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Modal: {formatRupiah(h.old_buy_price || 0)} -&gt; <b>{formatRupiah(h.new_buy_price || 0)}</b></span>
                        <span>Jual: {formatRupiah(h.old_sell_price || 0)} -&gt; <b>{formatRupiah(h.new_sell_price || 0)}</b></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
