'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lock, Loader2, KeyRound, User, ShieldCheck } from 'lucide-react';
import { verifyAdminCode, assignRole } from '@/actions/admin-auth';
import { useAuth } from '@/providers/AuthProvider';
import type { UserRole } from '@/components/AuthGuard';

export default function LoginPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');

  const [regRole, setRegRole] = useState<'finance' | 'admin'>('finance');
  const [adminCode, setAdminCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [needsOtp, setNeedsOtp] = useState(false);
  const router = useRouter();
  const { setPinSession } = useAuth();

  const processIdentifier = (val: string) => {
    if (val && !val.includes('@')) {
      return `${val.toLowerCase()}@lpj.co.id`;
    }
    return val;
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const rawInput = identifier.trim();
    const isUsernameOnly = Boolean(rawInput && !rawInput.includes('@'));
    const emailToUse = processIdentifier(rawInput);

    try {
      if (needsOtp) {
        const { error } = await supabase.auth.verifyOtp({
          email: emailToUse,
          token: otp.trim(),
          type: 'signup',
        });

        if (error) {
          toast.error('Gagal verifikasi email: ' + error.message);
        } else {
          toast.success('Verifikasi berhasil. Masuk ke sistem...');
          router.replace('/');
          router.refresh();
        }
      } else if (isLogin) {
        let { error } = await supabase.auth.signInWithPassword({
          email: emailToUse,
          password,
        });

        if (error && isUsernameOnly) {
          const fallback = await supabase.auth.signInWithPassword({
            email: `${rawInput.toLowerCase()}@lpj.internal`,
            password,
          });
          if (!fallback.error) {
            error = null;
          }
        }

        // Otorisasi Owner/Admin via PIN 369369 atau kredensial master jika tabel Auth belum di-seed
        if (error) {
          const verifyPin = await verifyAdminCode(password);
          if (verifyPin.success) {
            const resolvedRole: UserRole =
              rawInput.toLowerCase().includes('finance')
                ? 'finance'
                : rawInput.toLowerCase().includes('staff')
                ? 'staff'
                : 'owner';
            setPinSession({
              email: emailToUse || 'owner@lpj.co.id',
              fullName: rawInput || 'M. Soleh (Owner)',
              role: resolvedRole,
            });
            toast.success('Berhasil masuk dengan otorisasi PIN.');
            router.replace('/');
            router.refresh();
            return;
          }
        }

        if (error) {
          toast.error(
            'Gagal masuk: ' +
              error.message +
              ' (Gunakan PIN Otorisasi 369369 sebagai password bila akun belum terdaftar di Supabase Auth).'
          );
        } else {
          toast.success('Berhasil masuk ke sistem.');
          router.replace('/');
          router.refresh();
        }
      } else {
        if (regRole === 'admin') {
          if (!adminCode) {
            toast.error('Masukkan PIN otorisasi Admin terlebih dahulu.');
            setLoading(false);
            return;
          }
          const verifyRes = await verifyAdminCode(adminCode);
          if (!verifyRes.success) {
            toast.error(verifyRes.error);
            setLoading(false);
            return;
          }
        }

        const { data, error } = await supabase.auth.signUp({
          email: emailToUse,
          password,
          options: {
            data: {
              role: regRole,
              admin_pin: regRole === 'admin' ? adminCode : null,
            },
          },
        });

        if (error) {
          toast.error('Gagal mendaftar: ' + error.message);
        } else {
          let activeSession = data?.session || null;

          if (data?.user && !activeSession && isUsernameOnly) {
            const signInAttempt = await supabase.auth.signInWithPassword({
              email: emailToUse,
              password,
            });
            if (!signInAttempt.error && signInAttempt.data.session) {
              activeSession = signInAttempt.data.session;
            }
          }

          if (data?.user && activeSession?.access_token) {
            await assignRole(
              data.user.id,
              regRole,
              activeSession.access_token,
              regRole === 'admin' ? adminCode : undefined
            );
          }

          if (data?.user && !activeSession) {
            // Aktifkan sesi langsung bila konfirmasi email masih aktif pada akun internal
            if (isUsernameOnly) {
              setPinSession({
                email: emailToUse,
                fullName: rawInput,
                role: regRole === 'admin' ? 'owner' : 'finance',
              });
              toast.success('Akun berhasil dibuat dan sesi diaktifkan.');
              router.replace('/');
              router.refresh();
            } else {
              toast.info('Periksa email Anda untuk kode OTP atau tautan verifikasi.');
              setNeedsOtp(true);
            }
          } else {
            toast.success('Pendaftaran berhasil. Masuk ke sistem...');
            setIsLogin(true);
            router.replace('/');
            router.refresh();
          }
        }
      }
    } catch (err: any) {
      toast.error('Terjadi kesalahan: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full flex-1 min-h-screen flex flex-col justify-between bg-background text-foreground px-4 py-8">
      <header className="max-w-md w-full mx-auto flex items-center justify-center pt-2">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-lontar.png"
            alt="Logo PT Lontar Pratama Jaya"
            width={44}
            height={41}
            fetchPriority="high"
            className="w-11 h-[41px] object-contain shrink-0"
          />
          <div>
            <span className="block text-base font-bold text-foreground leading-tight">
              PT Lontar Pratama Jaya
            </span>
            <span className="block text-xs text-muted-foreground">
              Sistem Operasional &amp; Akuntansi (RBAC Protected)
            </span>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="max-w-md w-full mx-auto my-8 outline-none">
        <div className="bg-card text-card-foreground p-6 sm:p-8 rounded-xl border border-border shadow-xs">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {needsOtp
                ? 'Verifikasi Email'
                : isLogin
                ? 'Masuk ke Akun Kerja'
                : 'Daftar Akun Karyawan'}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {needsOtp
                ? 'Masukkan kode verifikasi OTP yang dikirimkan ke email Anda.'
                : isLogin
                ? 'Masukkan username/email dan password (atau PIN Otorisasi Owner).'
                : 'Buat akun resmi untuk mengakses pencatatan keuangan dan dokumen.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleAuth} autoComplete="off">
            {needsOtp ? (
              <div className="space-y-1.5">
                <label htmlFor="otp" className="block text-sm font-medium text-foreground">
                  Kode Verifikasi (OTP)
                </label>
                <div className="relative">
                  <KeyRound
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                    aria-hidden="true"
                  />
                  <Input
                    id="otp"
                    type="text"
                    inputMode="numeric"
                    placeholder="Masukkan kode OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className="pl-9 tracking-widest font-mono"
                    required
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="identifier" className="block text-sm font-medium text-foreground">
                    Username atau Email
                  </label>
                  <div className="relative">
                    <User
                      className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      id="identifier"
                      name="identifier"
                      autoComplete="username"
                      type="text"
                      placeholder="Misal: owner atau budi@lpj.co.id"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="password" className="block text-sm font-medium text-foreground">
                    Password / PIN Otorisasi
                  </label>
                  <div className="relative">
                    <Lock
                      className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      id="password"
                      name="password"
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                      type="password"
                      placeholder="Masukkan password atau PIN"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                {!isLogin && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-role" className="block text-sm font-medium text-foreground">
                        Peran Kerja
                      </label>
                      <select
                        id="reg-role"
                        value={regRole}
                        onChange={(e) => setRegRole(e.target.value as 'finance' | 'admin')}
                        className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                      >
                        <option value="finance">Staff Finance</option>
                        <option value="admin">Owner / Super Admin (Perlu PIN Otorisasi)</option>
                      </select>
                    </div>

                    {regRole === 'admin' && (
                      <div className="space-y-1.5">
                        <label htmlFor="admin-pin" className="block text-sm font-medium text-foreground">
                          PIN Otorisasi Owner
                        </label>
                        <div className="relative">
                          <ShieldCheck
                            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                            aria-hidden="true"
                          />
                          <Input
                            id="admin-pin"
                            type="password"
                            inputMode="numeric"
                            placeholder="Masukkan 6 digit PIN Owner"
                            value={adminCode}
                            onChange={(e) => setAdminCode(e.target.value)}
                            className="pl-9 font-mono"
                            required
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            <div className="pt-2">
              <Button type="submit" size="lg" className="w-full font-semibold" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {loading
                  ? 'Memproses...'
                  : needsOtp
                  ? 'Verifikasi Kode'
                  : isLogin
                  ? 'Masuk ke Sistem'
                  : 'Daftar Akun'}
              </Button>
            </div>
          </form>

          {!needsOtp && (
            <div className="mt-6 pt-5 border-t border-border text-center text-sm text-muted-foreground">
              {isLogin ? 'Belum memiliki akun kerja? ' : 'Sudah memiliki akun kerja? '}
              <button
                type="button"
                onClick={() => setIsLogin(!isLogin)}
                className="font-semibold text-primary hover:underline py-1 px-1 rounded focus-visible:ring-2 focus-visible:ring-ring outline-none"
              >
                {isLogin ? 'Daftar di sini' : 'Masuk di sini'}
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-xs text-muted-foreground pb-2">
        PT Lontar Pratama Jaya &bull; Surabaya
      </footer>
    </div>
  );
}
