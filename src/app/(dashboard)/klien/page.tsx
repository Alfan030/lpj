'use client';

import { useState, useEffect, useRef } from 'react';
import { useStore, Client } from '@/store/useStore';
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
import { ClientForm } from '@/components/forms/ClientForm';
import {
  Plus,
  Trash2,
  Loader2,
  Edit3,
  Search,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/providers/AuthProvider';

export default function KlienPage() {
  const { role } = useAuth();
  const clients = useStore((state) => state.clients);
  const clientsLoading = useStore((state) => state.clientsLoading);
  const clientsError = useStore((state) => state.clientsError);
  const fetchClients = useStore((state) => state.fetchClients);
  const deleteClient = useStore((state) => state.deleteClient);
  const bulkAddClients = useStore((state) => state.bulkAddClients);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingId, setDeletingId] = useState<string | number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const excelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const filteredClients = clients.filter(
    (c) =>
      c.nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.npwp || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.alamat || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.pic_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleDelete = async (clientId: string | number, name: string) => {
    if (confirm(`Yakin ingin menghapus klien "${name}"?`)) {
      setDeletingId(clientId);
      try {
        await deleteClient(clientId);
        toast.success(`Klien "${name}" telah dihapus.`);
      } catch (err: any) {
        toast.error(
          err?.message ||
            'Gagal menghapus klien. Pastikan seluruh dokumen terkait klien ini sudah dihapus terlebih dahulu.'
        );
      } finally {
        setDeletingId(null);
      }
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows: any[] = XLSX.utils.sheet_to_json(sheet);

      const parsed = rows
        .map((r) => ({
          nama: String(r['Nama Perusahaan'] || r['nama_perusahaan'] || r['Nama'] || '').trim(),
          npwp: String(r['NPWP'] || r['npwp'] || '').trim(),
          alamat: String(r['Alamat'] || r['alamat_lengkap'] || r['Alamat Lengkap'] || '-').trim(),
          pic_name: String(r['PIC'] || r['pic_name'] || '').trim(),
          phone_wa: String(r['Telepon'] || r['WhatsApp'] || r['phone_wa'] || '').trim(),
          email: String(r['Email'] || r['email'] || '').trim(),
        }))
        .filter((c) => c.nama.length > 0);

      if (parsed.length === 0) {
        toast.error('Tidak ditemukan baris klien valid pada file Excel.');
        return;
      }

      await bulkAddClients(parsed);
      toast.success(`Berhasil mengimpor ${parsed.length} data klien dari Excel.`);
    } catch (err: any) {
      toast.error('Gagal mengimpor file Excel: ' + (err?.message || 'Format tidak sesuai'));
    } finally {
      setImporting(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Database Klien
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Daftar perusahaan pelanggan beserta NPWP, PIC, WhatsApp, email, dan alamat pengiriman.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleImportExcel}
          />
          <Button
            type="button"
            variant="outline"
            disabled={importing}
            onClick={() => excelInputRef.current?.click()}
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            Impor Excel
          </Button>

          <Dialog
            open={isDialogOpen}
            onOpenChange={(open) => {
              setIsDialogOpen(open);
              if (!open) setEditingClient(null);
            }}
          >
            <Button
              type="button"
              onClick={() => {
                setEditingClient(null);
                setIsDialogOpen(true);
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Klien
            </Button>
            <DialogContent className="sm:max-w-[460px] rounded-xl p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-foreground">
                  {editingClient ? 'Edit Data Klien' : 'Tambah Klien Baru'}
                </DialogTitle>
              </DialogHeader>
              <ClientForm
                onSuccess={() => {
                  setIsDialogOpen(false);
                  setEditingClient(null);
                }}
                onSwitchToEdit={(existing) => setEditingClient(existing)}
                initialData={editingClient || undefined}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {clientsError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat daftar klien</p>
              <p className="text-xs text-muted-foreground mt-0.5">{clientsError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchClients()}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      <section className="bg-card text-card-foreground rounded-xl border border-border shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border">
          <div className="relative max-w-md">
            <label htmlFor="search-klien" className="sr-only">
              Cari nama klien, NPWP, PIC, atau alamat
            </label>
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="search-klien"
              type="search"
              placeholder="Cari nama perusahaan, NPWP, PIC, atau alamat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {clientsLoading ? (
          <div role="status" className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="w-7 h-7 animate-spin text-primary mb-3" aria-hidden="true" />
            <span className="text-sm">Memuat database klien...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Nama Perusahaan</TableHead>
                  <TableHead>NPWP</TableHead>
                  <TableHead>PIC &amp; Kontak</TableHead>
                  <TableHead>Alamat Lengkap</TableHead>
                  {role === 'admin' && <TableHead className="w-[110px] text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClients.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={role === 'admin' ? 5 : 4} className="py-12 text-center">
                      <p className="text-sm font-medium text-foreground">
                        {searchQuery ? 'Klien yang dicari tidak ditemukan' : 'Belum ada perusahaan klien terdaftar'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {searchQuery
                          ? 'Gunakan kata kunci nama atau NPWP yang berbeda.'
                          : 'Tambahkan data klien terlebih dahulu sebelum menerbitkan Invoice atau Surat Jalan.'}
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredClients.map((client) => (
                    <TableRow key={client.id}>
                      <TableCell className="font-semibold text-foreground">{client.nama}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {client.npwp || '-'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {client.pic_name || client.phone_wa || client.email ? (
                          <div className="space-y-0.5">
                            {client.pic_name && <div className="font-medium text-foreground">{client.pic_name}</div>}
                            {client.phone_wa && <div>WA: {client.phone_wa}</div>}
                            {client.email && <div>{client.email}</div>}
                          </div>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-normal max-w-md">
                        {client.alamat}
                      </TableCell>
                      {role === 'admin' && (
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Edit klien ${client.nama}`}
                              onClick={() => {
                                setEditingClient(client);
                                setIsDialogOpen(true);
                              }}
                            >
                              <Edit3 className="w-4 h-4" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Hapus klien ${client.nama}`}
                              className="text-destructive hover:text-destructive"
                              onClick={() => handleDelete(client.id, client.nama)}
                              disabled={deletingId === client.id}
                            >
                              {deletingId === client.id ? (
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
