'use client';

import { useState, useEffect } from 'react';
import { useStore, Client } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ClientFormProps {
  onSuccess?: (createdClient?: Client) => void;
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
    pic_name: initialData?.pic_name || '',
    phone_wa: initialData?.phone_wa || '',
    email: initialData?.email || '',
  });

  useEffect(() => {
    if (initialData) {
      setFormData({
        nama: initialData.nama || '',
        npwp: initialData.npwp || '',
        alamat: initialData.alamat || '',
        pic_name: initialData.pic_name || '',
        phone_wa: initialData.phone_wa || '',
        email: initialData.email || '',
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
      let created: Client | undefined;
      if (initialData) {
        await updateClient(initialData.id, formData);
        toast.success('Data klien berhasil diperbarui.');
      } else {
        created = await addClient(formData);
        toast.success('Klien baru berhasil ditambahkan.');
      }
      setFormData({ nama: '', npwp: '', alamat: '', pic_name: '', phone_wa: '', email: '' });
      if (onSuccess) onSuccess(created);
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="client-npwp" className="block text-sm font-medium text-foreground">
            NPWP 16 Digit
          </label>
          <Input
            id="client-npwp"
            placeholder="0000000000000000"
            value={formData.npwp}
            onChange={(e) => setFormData({ ...formData, npwp: e.target.value })}
            disabled={saving}
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="client-pic" className="block text-sm font-medium text-foreground">
            Nama PIC / Kontak
          </label>
          <Input
            id="client-pic"
            placeholder="Nama penanggung jawab"
            value={formData.pic_name}
            onChange={(e) => setFormData({ ...formData, pic_name: e.target.value })}
            disabled={saving}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="client-wa" className="block text-sm font-medium text-foreground">
            No. Telepon / WhatsApp
          </label>
          <Input
            id="client-wa"
            placeholder="0812xxxxxxxx"
            value={formData.phone_wa}
            onChange={(e) => setFormData({ ...formData, phone_wa: e.target.value })}
            disabled={saving}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="client-email" className="block text-sm font-medium text-foreground">
            Email Klien
          </label>
          <Input
            id="client-email"
            type="email"
            placeholder="purchasing@klien.co.id"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            disabled={saving}
          />
        </div>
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
