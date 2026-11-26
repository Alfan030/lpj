"use client";

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lock, Loader2, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      toast.error('Password baru dan konfirmasi password tidak cocok.');
      return;
    }
    if (password.length < 6) {
      toast.error('Password minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        toast.error('Gagal memperbarui password: ' + error.message);
      } else {
        toast.success('Password berhasil diperbarui.');
        router.push('/');
      }
    } catch (err: any) {
      toast.error('Terjadi kesalahan: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-background text-foreground px-4 py-6">
      <header className="max-w-md w-full mx-auto">
        <Link
          href="/"
          className="inline-flex items-center min-h-11 px-2 -ml-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
        >
          <ArrowLeft className="w-4 h-4 mr-2" aria-hidden="true" />
          Kembali ke Dashboard
        </Link>
      </header>

      <main id="main-content" tabIndex={-1} className="max-w-md w-full mx-auto my-8 outline-none">
        <div className="bg-card text-card-foreground p-6 sm:p-8 rounded-xl shadow-xs border border-border">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Ganti Password</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Perbarui password akun kerja Anda minimal 6 karakter.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleUpdate}>
            <div className="space-y-1.5">
              <label htmlFor="new-password" className="block text-sm font-medium text-foreground">
                Password Baru
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Minimal 6 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-password" className="block text-sm font-medium text-foreground">
                Konfirmasi Password Baru
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Ulangi password baru"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div className="pt-2">
              <Button type="submit" size="lg" className="w-full font-semibold" disabled={loading}>
                {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
              </Button>
            </div>
          </form>
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-xs text-muted-foreground">
        PT Lontar Pratama Jaya &bull; Surabaya
      </footer>
    </div>
  );
}
