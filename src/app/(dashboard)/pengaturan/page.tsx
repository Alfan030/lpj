'use client';

import { useState, useRef, useEffect } from 'react';
import { useStore } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Upload, Trash2, Image as ImageIcon, Loader2, Save, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { AI_MODELS, DEFAULT_AI_MODEL } from '@/lib/aiModels';

export default function PengaturanPage() {
  const [mounted, setMounted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const kopUrl = useStore((state) => state.kopUrl);
  const setKopUrl = useStore((state) => state.setKopUrl);
  const fetchKopUrl = useStore((state) => state.fetchKopUrl);
  const ttdUrl = useStore((state) => state.ttdUrl);
  const setTtdUrl = useStore((state) => state.setTtdUrl);
  const fetchTtdUrl = useStore((state) => state.fetchTtdUrl);

  const companySettings = useStore((state) => state.companySettings);
  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const updateCompanySettings = useStore((state) => state.updateCompanySettings);

  const [profileForm, setProfileForm] = useState(companySettings);
  const [stampUrl, setStampUrl] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ttdInputRef = useRef<HTMLInputElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
    fetchKopUrl();
    fetchTtdUrl();
    fetchCompanySettings();
  }, [fetchKopUrl, fetchTtdUrl, fetchCompanySettings]);

  useEffect(() => {
    setProfileForm(companySettings);
    const dbKop = (companySettings as any)?.letterhead_url;
    const dbTtd = (companySettings as any)?.signature_url;
    const dbStamp = (companySettings as any)?.stamp_url;
    if (typeof dbKop === 'string' && dbKop.trim()) {
      setKopUrl(dbKop.startsWith('data:') ? dbKop : `${dbKop.split('?')[0]}?t=${Date.now()}`);
    }
    if (typeof dbTtd === 'string' && dbTtd.trim()) {
      setTtdUrl(dbTtd.startsWith('data:') ? dbTtd : `${dbTtd.split('?')[0]}?t=${Date.now()}`);
    }
    if (typeof dbStamp === 'string' && dbStamp.trim()) {
      setStampUrl(dbStamp.startsWith('data:') ? dbStamp : `${dbStamp.split('?')[0]}?t=${Date.now()}`);
    }
  }, [companySettings, setKopUrl, setTtdUrl]);

  const fileToDataUri = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      reader.readAsDataURL(file);
    });

  const uploadBrandingImage = async (
    file: File,
    storageName: string
  ): Promise<{ dbUrl: string; previewUrl: string }> => {
    try {
      const { error: uploadError } = await supabase.storage
        .from('arsip-pdf')
        .upload(storageName, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage
        .from('arsip-pdf')
        .getPublicUrl(storageName);
      if (publicData?.publicUrl) {
        return {
          dbUrl: publicData.publicUrl,
          previewUrl: `${publicData.publicUrl}?t=${Date.now()}`,
        };
      }
    } catch {
      // Fallback ke data-URI agar tetap tersimpan permanen di kolom company_settings database
    }
    const dataUri = await fileToDataUri(file);
    return { dbUrl: dataUri, previewUrl: dataUri };
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateCompanySettings(profileForm);
      toast.success('Profil perusahaan, rekening bank, dan pengaturan pajak berhasil disimpan.');
    } catch {
      toast.error('Gagal menyimpan profil perusahaan.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran gambar terlalu besar. Maksimal 2 MB.');
      return;
    }

    setSaving(true);
    try {
      const { dbUrl, previewUrl } = await uploadBrandingImage(file, 'kop_surat.jpg');
      setKopUrl(previewUrl);
      await updateCompanySettings({ letterhead_url: dbUrl } as any);
      toast.success('Kop surat perusahaan berhasil diperbarui.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal mengunggah kop surat ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!confirm('Yakin ingin menghapus kop surat kustom dan kembali ke kop default?')) return;

    setSaving(true);
    try {
      await supabase.storage.from('arsip-pdf').remove(['kop_surat.jpg']);
      setKopUrl('');
      await updateCompanySettings({ letterhead_url: '' } as any);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      toast.info('Kop surat kustom telah dihapus.');
    } catch {
      toast.error('Gagal menghapus kop surat.');
    } finally {
      setSaving(false);
    }
  };

  const handleTtdChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran gambar terlalu besar. Maksimal 2 MB.');
      return;
    }

    setSaving(true);
    try {
      const { dbUrl, previewUrl } = await uploadBrandingImage(file, 'ttd.jpg');
      setTtdUrl(previewUrl);
      await updateCompanySettings({ signature_url: dbUrl } as any);
      toast.success('Gambar tanda tangan berhasil diperbarui.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal mengunggah tanda tangan ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTtd = async () => {
    if (!confirm('Yakin ingin menghapus gambar tanda tangan dari dokumen cetakan?')) return;

    setSaving(true);
    try {
      await supabase.storage.from('arsip-pdf').remove(['ttd.jpg']);
      setTtdUrl('');
      await updateCompanySettings({ signature_url: '' } as any);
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

  const handleStampChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran gambar terlalu besar. Maksimal 2 MB.');
      return;
    }

    setSaving(true);
    try {
      const { dbUrl, previewUrl } = await uploadBrandingImage(file, 'stempel.png');
      setStampUrl(previewUrl);
      await updateCompanySettings({ stamp_url: dbUrl } as any);
      toast.success('Gambar stempel perusahaan berhasil diperbarui.');
    } catch (err) {
      console.error(err);
      toast.error('Gagal mengunggah stempel ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveStamp = async () => {
    if (!confirm('Yakin ingin menghapus gambar stempel dari dokumen cetakan?')) return;

    setSaving(true);
    try {
      await supabase.storage.from('arsip-pdf').remove(['stempel.png', 'stamp.png']);
      setStampUrl('');
      await updateCompanySettings({ stamp_url: '' } as any);
      if (stampInputRef.current) {
        stampInputRef.current.value = '';
      }
      toast.info('Gambar stempel telah dihapus.');
    } catch {
      toast.error('Gagal menghapus stempel.');
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) return null;

  return (
    <div className="space-y-6 max-w-4xl pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Pengaturan Perusahaan, Kop &amp; Tanda Tangan
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Kelola identitas dinamis perusahaan, NPWP 16 digit, NITKU, rekening bank, penomoran dokumen, serta gambar kop surat dan tanda tangan direktur.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Building2 className="w-5 h-5 text-primary" aria-hidden="true" />
            Profil &amp; Identitas Perusahaan (Database company_settings)
          </CardTitle>
          <CardDescription>
            Perubahan di bawah ini langsung diterapkan pada cetakan Invoice, Surat Jalan, Surat Penawaran, dan SPT Tahunan Badan Coretax.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="comp-name" className="block text-sm font-medium text-foreground">
                  Nama Perusahaan
                </label>
                <Input
                  id="comp-name"
                  value={profileForm.company_name}
                  onChange={(e) => setProfileForm({ ...profileForm, company_name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-director" className="block text-sm font-medium text-foreground">
                  Nama Direktur Penanda Tangan
                </label>
                <Input
                  id="comp-director"
                  value={profileForm.director_name}
                  onChange={(e) => setProfileForm({ ...profileForm, director_name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-npwp" className="block text-sm font-medium text-foreground">
                  NPWP 16 Digit Perusahaan
                </label>
                <Input
                  id="comp-npwp"
                  value={profileForm.npwp_16}
                  onChange={(e) => setProfileForm({ ...profileForm, npwp_16: e.target.value })}
                  placeholder="0000000000000000"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-nitku" className="block text-sm font-medium text-foreground">
                  NITKU (22 Digit Coretax)
                </label>
                <Input
                  id="comp-nitku"
                  value={profileForm.nitku}
                  onChange={(e) => setProfileForm({ ...profileForm, nitku: e.target.value })}
                  placeholder="0000000000000000000000"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="comp-address" className="block text-sm font-medium text-foreground">
                  Alamat Perusahaan
                </label>
                <Input
                  id="comp-address"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-phone" className="block text-sm font-medium text-foreground">
                  Telepon Resmi
                </label>
                <Input
                  id="comp-phone"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-email" className="block text-sm font-medium text-foreground">
                  Email Resmi
                </label>
                <Input
                  id="comp-email"
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
              <div className="space-y-1.5">
                <label htmlFor="comp-bank" className="block text-sm font-medium text-foreground">
                  Nama Bank
                </label>
                <Input
                  id="comp-bank"
                  value={profileForm.bank_name}
                  onChange={(e) => setProfileForm({ ...profileForm, bank_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-rek" className="block text-sm font-medium text-foreground">
                  Nomor Rekening
                </label>
                <Input
                  id="comp-rek"
                  value={profileForm.bank_account_number}
                  onChange={(e) => setProfileForm({ ...profileForm, bank_account_number: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="comp-holder" className="block text-sm font-medium text-foreground">
                  Atas Nama Rekening
                </label>
                <Input
                  id="comp-holder"
                  value={profileForm.bank_account_holder}
                  onChange={(e) => setProfileForm({ ...profileForm, bank_account_holder: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
              <div className="space-y-1.5">
                <label htmlFor="pref-inv" className="block text-sm font-medium text-foreground">
                  Prefix Nomor Invoice
                </label>
                <Input
                  id="pref-inv"
                  value={profileForm.invoice_prefix}
                  onChange={(e) => setProfileForm({ ...profileForm, invoice_prefix: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-sj" className="block text-sm font-medium text-foreground">
                  Prefix Nomor Surat Jalan
                </label>
                <Input
                  id="pref-sj"
                  value={profileForm.surat_jalan_prefix}
                  onChange={(e) => setProfileForm({ ...profileForm, surat_jalan_prefix: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-sph" className="block text-sm font-medium text-foreground">
                  Prefix Surat Penawaran
                </label>
                <Input
                  id="pref-sph"
                  value={profileForm.penawaran_prefix}
                  onChange={(e) => setProfileForm({ ...profileForm, penawaran_prefix: e.target.value })}
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border">
              <label htmlFor="ai-model" className="block text-sm font-medium text-foreground">
                Model AI Bot Telegram
              </label>
              <select
                id="ai-model"
                value={profileForm.ai_model || DEFAULT_AI_MODEL}
                onChange={(e) => setProfileForm({ ...profileForm, ai_model: e.target.value })}
                className="h-10 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {AI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Dipakai @doklpj_bot untuk memahami perintah bebas. Bisa juga diganti lewat perintah /model di Telegram.
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={savingProfile} className="font-semibold">
                {savingProfile ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-4 h-4" aria-hidden="true" />
                )}
                Simpan Pengaturan Perusahaan
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold">Kop Surat Perusahaan</CardTitle>
          <CardDescription>
            Ditampilkan di bagian atas cetakan Faktur Penjualan. Disarankan rasio memanjang (sekitar 800-1000 px), format JPG/PNG maksimal 2 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {kopUrl ? (
            <div className="space-y-4">
              <div className="border border-border rounded-xl p-4 bg-white flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={kopUrl}
                  alt="Pratinjau Kop Surat Perusahaan"
                  width={647}
                  height={108}
                  className="max-h-32 w-auto object-contain"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  Ganti Kop Surat
                </Button>
                <Button type="button" variant="destructive" onClick={handleRemove} disabled={saving}>
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  Hapus Kop Kustom
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="w-full border-2 border-dashed border-border rounded-xl p-8 flex flex-col items-center justify-center text-center hover:border-primary hover:bg-muted/50 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
            >
              <div className="w-11 h-11 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-3">
                <ImageIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="font-semibold text-base text-foreground mb-1">
                Pilih gambar kop surat untuk diunggah
              </span>
              <span className="text-xs text-muted-foreground max-w-sm">
                Bila belum diunggah, sistem otomatis memakai kop surat default PT Lontar Pratama Jaya.
              </span>
            </button>
          )}

          <label htmlFor="kop-file-input" className="sr-only">
            Unggah berkas gambar kop surat
          </label>
          <input
            id="kop-file-input"
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept="image/png, image/jpeg"
            onChange={handleFileChange}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold">
            Tanda Tangan Direktur ({profileForm.director_name || 'M. SOLEH'})
          </CardTitle>
          <CardDescription>
            Ditampilkan di atas nama penanda tangan pada cetakan Invoice, Surat Jalan, dan Surat Penawaran. Gunakan latar putih bersih atau PNG transparan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {ttdUrl ? (
            <div className="space-y-4">
              <div className="border border-border rounded-xl p-4 bg-white flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ttdUrl}
                  alt="Pratinjau Tanda Tangan Direktur"
                  width={200}
                  height={96}
                  className="max-h-24 w-auto object-contain mix-blend-multiply"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => ttdInputRef.current?.click()}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  Ganti Tanda Tangan
                </Button>
                <Button type="button" variant="destructive" onClick={handleRemoveTtd} disabled={saving}>
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  Hapus Tanda Tangan
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="w-full border-2 border-dashed border-border rounded-xl p-8 flex flex-col items-center justify-center text-center hover:border-primary hover:bg-muted/50 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
              onClick={() => ttdInputRef.current?.click()}
              disabled={saving}
            >
              <div className="w-11 h-11 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-3">
                <ImageIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="font-semibold text-base text-foreground mb-1">
                Pilih gambar tanda tangan untuk diunggah
              </span>
              <span className="text-xs text-muted-foreground max-w-sm">
                Format PNG transparan atau JPG berlatar putih (maksimal 2 MB).
              </span>
            </button>
          )}

          <label htmlFor="ttd-file-input" className="sr-only">
            Unggah berkas gambar tanda tangan
          </label>
          <input
            id="ttd-file-input"
            type="file"
            ref={ttdInputRef}
            className="hidden"
            accept="image/png, image/jpeg, image/jpg"
            onChange={handleTtdChange}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold">Stempel Perusahaan</CardTitle>
          <CardDescription>
            Ditampilkan di atas tanda tangan direktur pada PDF dan Excel resmi. Disarankan PNG transparan maksimal 2 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {stampUrl ? (
            <div className="space-y-4">
              <div className="border border-border rounded-xl p-4 bg-white flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stampUrl}
                  alt="Pratinjau Stempel Perusahaan"
                  width={120}
                  height={120}
                  className="max-h-24 w-auto object-contain"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => stampInputRef.current?.click()}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  Ganti Stempel
                </Button>
                <Button type="button" variant="destructive" onClick={handleRemoveStamp} disabled={saving}>
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  Hapus Stempel
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="w-full border-2 border-dashed border-border rounded-xl p-8 flex flex-col items-center justify-center text-center hover:border-primary hover:bg-muted/50 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
              onClick={() => stampInputRef.current?.click()}
              disabled={saving}
            >
              <div className="w-11 h-11 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-3">
                <ImageIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="font-semibold text-base text-foreground mb-1">
                Pilih gambar stempel untuk diunggah
              </span>
              <span className="text-xs text-muted-foreground max-w-sm">
                Format PNG transparan atau JPG berlatar putih (maksimal 2 MB).
              </span>
            </button>
          )}

          <label htmlFor="stamp-file-input" className="sr-only">
            Unggah berkas gambar stempel perusahaan
          </label>
          <input
            id="stamp-file-input"
            type="file"
            ref={stampInputRef}
            className="hidden"
            accept="image/png, image/jpeg, image/jpg"
            onChange={handleStampChange}
          />
        </CardContent>
      </Card>
    </div>
  );
}
