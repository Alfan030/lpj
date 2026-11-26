'use client';

import { useState, useRef } from 'react';
import { useStore } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Upload, Trash2, Image as ImageIcon, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

export function TtdUploader() {
  const [saving, setSaving] = useState(false);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const setTtdUrl = useStore((state) => state.setTtdUrl);
  const ttdInputRef = useRef<HTMLInputElement>(null);

  const handleTtdChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran gambar terlalu besar. Maksimal 2 MB.');
      return;
    }

    setSaving(true);
    try {
      const { error: uploadError } = await supabase.storage
        .from('arsip-pdf')
        .upload('ttd.jpg', file, { upsert: true });
      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from('arsip-pdf')
        .getPublicUrl('ttd.jpg');
      if (publicData) {
        setTtdUrl(`${publicData.publicUrl}?t=${new Date().getTime()}`);
      }
      toast.success('Gambar tanda tangan berhasil diperbarui.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal mengunggah tanda tangan ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTtd = async () => {
    if (!confirm('Yakin ingin menghapus tanda tangan permanen?')) return;

    setSaving(true);
    try {
      await supabase.storage.from('arsip-pdf').remove(['ttd.jpg']);
      setTtdUrl('');
      if (ttdInputRef.current) {
        ttdInputRef.current.value = '';
      }
      toast.info('Gambar tanda tangan telah dihapus.');
    } catch {
      toast.error('Gagal menghapus tanda tangan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 sm:col-span-2">
      <label htmlFor="inline-ttd-input" className="block text-sm font-medium text-foreground">
        Tanda Tangan (M. SOLEH)
      </label>
      {ttdUrl ? (
        <div className="space-y-2">
          <div className="border border-border rounded-lg p-2 bg-white flex justify-center h-20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ttdUrl}
              alt="Pratinjau TTD"
              width={160}
              height={64}
              className="h-full w-auto object-contain mix-blend-multiply"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => ttdInputRef.current?.click()}
              disabled={saving}
              className="w-1/2"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
              Ganti TTD
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleRemoveTtd}
              disabled={saving}
              className="w-1/2"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              )}
              Hapus
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="w-full border-2 border-dashed border-border rounded-lg p-4 flex flex-col items-center justify-center text-center hover:border-primary hover:bg-muted/50 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
          onClick={() => ttdInputRef.current?.click()}
          disabled={saving}
        >
          <ImageIcon className="w-6 h-6 text-muted-foreground mb-1.5" aria-hidden="true" />
          <span className="text-xs font-medium text-foreground">Pilih gambar tanda tangan</span>
        </button>
      )}

      <input
        id="inline-ttd-input"
        type="file"
        ref={ttdInputRef}
        className="hidden"
        accept="image/png, image/jpeg, image/jpg"
        onChange={handleTtdChange}
      />
    </div>
  );
}
