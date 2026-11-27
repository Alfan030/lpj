'use client';

import { useEffect, useState } from 'react';
import { useStore, Client } from '@/store/useStore';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ClientForm } from '@/components/forms/ClientForm';
import { Plus } from 'lucide-react';

interface ClientSelectorProps {
  id?: string;
  value?: string;
  onChange: (client: Client) => void;
}

export function ClientSelector({ id, value, onChange }: ClientSelectorProps) {
  const clients = useStore((state) => state.clients);
  const clientsLoading = useStore((state) => state.clientsLoading);
  const fetchClients = useStore((state) => state.fetchClients);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  useEffect(() => {
    if (clients.length === 0) {
      fetchClients();
    }
  }, [clients.length, fetchClients]);

  const isReady = clients.length > 0;
  const displayValue =
    isReady && value && clients.some((c) => String(c.id) === value) ? value : undefined;

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-0">
        <Select
          value={displayValue}
          onValueChange={(val) => {
            const client = clients.find((c) => String(c.id) === val);
            if (client) onChange(client);
          }}
        >
          <SelectTrigger id={id} className="w-full" aria-label="Pilih klien">
            <SelectValue
              placeholder={
                clientsLoading
                  ? 'Memuat daftar klien...'
                  : isReady
                  ? 'Pilih klien tujuan...'
                  : 'Belum ada klien terdaftar'
              }
            />
          </SelectTrigger>
          <SelectContent>
            {!isReady ? (
              <div className="p-2.5 text-sm text-muted-foreground">
                {clientsLoading
                  ? 'Memuat data klien...'
                  : 'Klik tombol + Klien Baru di samping untuk menambahkan klien.'}
              </div>
            ) : (
              clients.map((client) => (
                <SelectItem key={String(client.id)} value={String(client.id)}>
                  {client.nama}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>

      <Dialog open={quickAddOpen} onOpenChange={setQuickAddOpen}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setQuickAddOpen(true)}
          className="shrink-0 whitespace-nowrap"
          title="Tambah Klien Baru Cepat"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Klien Baru
        </Button>
        <DialogContent className="sm:max-w-[460px] rounded-xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">
              Tambah Klien Baru Cepat
            </DialogTitle>
          </DialogHeader>
          <ClientForm
            onSuccess={(created) => {
              setQuickAddOpen(false);
              if (created) {
                onChange(created);
              }
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
