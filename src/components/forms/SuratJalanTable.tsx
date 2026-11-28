'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Trash2 } from 'lucide-react';

export interface SuratJalanItem {
  id: string;
  nama: string;
  qty: number;
  satuan: string;
  keterangan: string;
}

interface SuratJalanTableProps {
  items: SuratJalanItem[];
  onChange: (items: SuratJalanItem[]) => void;
}

export function SuratJalanTable({ items, onChange }: SuratJalanTableProps) {
  const addItem = () => {
    onChange([
      ...items,
      { id: Math.random().toString(36).slice(2, 11), nama: '', qty: 1, satuan: 'Pcs', keterangan: '' },
    ]);
  };

  const removeItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const updateItem = (id: string, field: keyof SuratJalanItem, value: any) => {
    onChange(items.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  };

  return (
    <div className="space-y-4">
      <div className="border border-border rounded-xl bg-card overflow-x-auto">
        <Table className="min-w-[580px]">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-[96px]">Qty</TableHead>
              <TableHead className="w-[110px]">Satuan</TableHead>
              <TableHead>Nama Barang</TableHead>
              <TableHead>Keterangan</TableHead>
              <TableHead className="w-[56px]">
                <span className="sr-only">Hapus</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => (
              <TableRow key={item.id}>
                <TableCell>
                  <Input
                    aria-label={`Jumlah barang baris ${idx + 1}`}
                    type="number"
                    min="1"
                    className="font-mono tabular-nums"
                    value={item.qty}
                    onChange={(e) => updateItem(item.id, 'qty', parseInt(e.target.value, 10) || 0)}
                    autoComplete="off"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Satuan barang baris ${idx + 1}`}
                    list="sj-satuan-options"
                    value={item.satuan}
                    onChange={(e) => updateItem(item.id, 'satuan', e.target.value.toUpperCase())}
                    placeholder="PCS/UNIT"
                    autoComplete="off"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Nama barang baris ${idx + 1}`}
                    value={item.nama}
                    onChange={(e) => updateItem(item.id, 'nama', e.target.value)}
                    placeholder="Ketik nama barang"
                    autoComplete="off"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Keterangan baris ${idx + 1}`}
                    value={item.keterangan}
                    onChange={(e) => updateItem(item.id, 'keterangan', e.target.value)}
                    placeholder="Catatan pengiriman (opsional)"
                    autoComplete="off"
                  />
                </TableCell>
                <TableCell>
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
            ))}
          </TableBody>
        </Table>
      </div>

      <Button type="button" variant="outline" onClick={addItem} className="w-full border-dashed">
        <Plus className="w-4 h-4" aria-hidden="true" /> Tambah Baris Barang
      </Button>
      <datalist id="sj-satuan-options">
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
