'use client';

import { useState, useEffect } from 'react';
import { useStore, Client } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ClientFormProps {
  onSuccess?: () => void;
  initialData?: Client;
}

export function ClientForm({ onSuccess, initialData }: ClientFormProps) {
  const addClient = useStore((state) => state.addClient);
  const updateClient = useStore((state) => state.updateClient);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    nama: initialData?.nama || '',
    npwp: initialData?.npwp || '',
    alamat: initialData?.alamat || '',
  });

  useEffect(() => {
    if (initialData) {
      setFormData({
        nama: initialData.nama || '',
        npwp: initialData.npwp || '',
        alamat: initialData.alamat || '',
      });
    }
  }, [initialData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama || !formData.alamat) {
      toast.error('Nama dan alamat klien wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      if (initialData) {
        await updateClient(initialData.id, formData);
        toast.success('Data klien berhasil diperbarui.');
      } else {
        await addClient(formData);
        toast.success('Klien baru berhasil ditambahkan.');
      }
      setFormData({ nama: '', npwp: '', alamat: '' });
      if (onSuccess) onSuccess();
    } catch {
      toast.error('Gagal menyimpan klien ke server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 py-2">
      <div className="space-y-1.5">
        <label htmlFor="client-nama" className="block text-sm font-medium text-foreground">
          Nama Klien / Perusahaan <span className="text-destructive">*</span>
        </label>
        <Input
          id="client-nama"
          placeholder="Masukkan nama perusahaan"
          value={formData.nama}
          onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
          disabled={saving}
          required
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="client-npwp" className="block text-sm font-medium text-foreground">
          NPWP (Opsional)
        </label>
        <Input
          id="client-npwp"
          placeholder="00.000.000.0-000.000"
          value={formData.npwp}
          onChange={(e) => setFormData({ ...formData, npwp: e.target.value })}
          disabled={saving}
          className="font-mono"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="client-alamat" className="block text-sm font-medium text-foreground">
          Alamat Lengkap <span className="text-destructive">*</span>
        </label>
        <Input
          id="client-alamat"
          placeholder="Masukkan alamat lengkap perusahaan"
          value={formData.alamat}
          onChange={(e) => setFormData({ ...formData, alamat: e.target.value })}
          disabled={saving}
          required
        />
      </div>
      <div className="pt-3 flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Simpan Klien
        </Button>
      </div>
    </form>
  );
}
