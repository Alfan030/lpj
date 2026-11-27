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
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';
import { formatRupiah } from '@/utils/format';

export default function BarangPage() {
  const { role } = useAuth();
  const products = useStore((state) => state.products);
  const productsLoading = useStore((state) => state.productsLoading);
  const productsError = useStore((state) => state.productsError);
  const fetchProducts = useStore((state) => state.fetchProducts);
  const deleteProduct = useStore((state) => state.deleteProduct);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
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

        <div className="flex flex-wrap gap-2.5">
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
                onSuccess={() => {
                  setIsDialogOpen(false);
                  setEditingProduct(null);
                }}
                initialData={editingProduct || undefined}
              />
            </DialogContent>
          </Dialog>
        </div>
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
                  {role === 'admin' && <TableHead className="w-[110px] text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={role === 'admin' ? 7 : 6} className="py-12 text-center">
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
                      {role === 'admin' && (
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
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
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
