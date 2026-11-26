'use client';

import { useState, useRef } from 'react';
import { useStore, Product } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Download, Upload, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';

interface ProductImportDialogProps {
  onSuccess: () => void;
}

export function ProductImportDialog({ onSuccess }: ProductImportDialogProps) {
  const bulkAddProducts = useStore((state) => state.bulkAddProducts);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const generateInitials = (name: string) => {
    return name
      .split(' ')
      .filter((word) => word.length > 0)
      .map((word) => word[0].toUpperCase())
      .join('')
      .substring(0, 4);
  };

  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        'Nama Barang': 'Contoh Besi Plat',
        Satuan: 'Pcs',
        'Harga Modal': 50000,
        'Margin (%)': 25,
        'Kode Barang': '',
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'template_barang.xlsx');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(ws) as any[];

      if (jsonData.length === 0) {
        toast.error('File Excel kosong.');
        setLoading(false);
        return;
      }

      const newProducts: Omit<Product, 'id'>[] = [];

      for (const row of jsonData) {
        if (!row['Nama Barang']) continue;

        const nama_barang = String(row['Nama Barang']);
        const satuan = row['Satuan'] ? String(row['Satuan']) : 'Pcs';
        const harga_modal = Number(row['Harga Modal']) || 0;
        const margin = Number(row['Margin (%)']) || 0;
        const harga_jual = harga_modal + (harga_modal * margin) / 100;

        let kode_barang = row['Kode Barang'] ? String(row['Kode Barang']) : '';
        if (!kode_barang) {
          const initials = generateInitials(nama_barang);
          const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
          kode_barang = `${initials}-${randomStr}`;
        }

        newProducts.push({
          nama_barang,
          satuan,
          harga_modal,
          harga_jual,
          kode_barang,
        });
      }

      if (newProducts.length === 0) {
        toast.error('Tidak ada data valid yang bisa diimpor.');
        setLoading(false);
        return;
      }

      await bulkAddProducts(newProducts);
      toast.success(`Berhasil mengimpor ${newProducts.length} barang.`);
      onSuccess();
    } catch (err) {
      console.error(err);
      toast.error('Gagal memproses file Excel.');
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-4 bg-muted rounded-xl text-sm leading-relaxed border border-border text-foreground">
        <p className="font-semibold mb-2">Panduan Impor Excel:</p>
        <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
          <li>Unduh template terlebih dahulu agar format kolom sesuai.</li>
          <li>Kolom <strong className="text-foreground">Nama Barang</strong> wajib diisi.</li>
          <li>Isi <strong className="text-foreground">Harga Modal</strong> dan <strong className="text-foreground">Margin (%)</strong> untuk menghitung Harga Jual otomatis.</li>
          <li>Kosongkan kolom <strong className="text-foreground">Kode Barang</strong> bila ingin dibuat otomatis dari inisial nama barang.</li>
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={handleDownloadTemplate}
          className="flex-1"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Unduh Template
        </Button>

        <div className="flex-1">
          <label htmlFor="excel-upload-input" className="sr-only">
            Pilih file Excel untuk diunggah
          </label>
          <input
            id="excel-upload-input"
            type="file"
            accept=".xlsx, .xls, .csv"
            className="hidden"
            ref={fileInputRef}
            onChange={handleFileUpload}
          />
          <Button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="w-full"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-4 h-4" aria-hidden="true" />
            )}
            {loading ? 'Memproses...' : 'Unggah File Excel'}
          </Button>
        </div>
      </div>
    </div>
  );
}
