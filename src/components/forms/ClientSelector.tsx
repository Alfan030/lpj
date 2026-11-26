'use client';

import { useEffect } from 'react';
import { useStore, Client } from '@/store/useStore';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface ClientSelectorProps {
  id?: string;
  value?: string;
  onChange: (client: Client) => void;
}

export function ClientSelector({ id, value, onChange }: ClientSelectorProps) {
  const clients = useStore((state) => state.clients);
  const clientsLoading = useStore((state) => state.clientsLoading);
  const fetchClients = useStore((state) => state.fetchClients);

  useEffect(() => {
    if (clients.length === 0) {
      fetchClients();
    }
  }, [clients.length, fetchClients]);

  const isReady = clients.length > 0;
  const displayValue = isReady && value && clients.some((c) => String(c.id) === value) ? value : undefined;

  return (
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
            {clientsLoading ? 'Memuat data klien...' : 'Tambahkan klien terlebih dahulu di menu Database Klien.'}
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
  );
}
