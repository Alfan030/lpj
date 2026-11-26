"use client";

import { useEffect, useState } from 'react';
import { getUsersList, assignRole } from '@/actions/admin-auth';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from 'sonner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Loader2, UserCog, AlertCircle, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface UserData {
  id: string;
  email: string;
  created_at: string;
  role: 'admin' | 'finance';
}

export default function PengaturanPenggunaPage() {
  const { role: currentUserRole, loading: authLoading } = useAuth();
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && currentUserRole !== 'admin') {
      router.replace('/');
    }
  }, [authLoading, currentUserRole, router]);

  useEffect(() => {
    if (currentUserRole === 'admin') {
      loadUsers();
    }
  }, [currentUserRole]);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const res = await getUsersList(session?.access_token);
    if (res.success && res.users) {
      setUsers(res.users);
    } else {
      const msg = res.error || 'Gagal memuat daftar pengguna dari server.';
      setError(msg);
      toast.error('Gagal mengambil daftar pengguna: ' + msg);
    }
    setLoading(false);
  };

  const handleRoleChange = async (userId: string, newRole: 'admin' | 'finance') => {
    const loadingToast = toast.loading('Memperbarui peran akses...');
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const res = await assignRole(userId, newRole, session?.access_token);
    if (res.success) {
      toast.success('Hak akses pengguna diperbarui.', { id: loadingToast });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
    } else {
      toast.error('Gagal mengubah peran: ' + res.error, { id: loadingToast });
    }
  };

  if (authLoading || currentUserRole !== 'admin') {
    return (
      <div role="status" className="flex-1 flex flex-col justify-center items-center py-20 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Memeriksa otorisasi admin...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1200px] mx-auto pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Kelola Akun Pengguna
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Atur peran akses karyawan terdaftar antara Staff Finance dan Super Admin.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat daftar akun</p>
              <p className="text-xs text-muted-foreground mt-0.5">{error}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={loadUsers}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Coba Lagi
          </Button>
        </div>
      )}

      <section className="rounded-xl border border-border bg-card text-card-foreground shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-border flex items-center gap-2.5">
          <UserCog className="w-5 h-5 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-foreground">Daftar Pengguna Sistem</h2>
            <p className="text-xs text-muted-foreground">
              Seluruh akun kerja yang terdaftar pada ERP PT Lontar Pratama Jaya.
            </p>
          </div>
        </div>

        {loading ? (
          <div role="status" className="py-14 flex flex-col justify-center items-center gap-3 text-muted-foreground">
            <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
            <span className="text-sm">Memuat daftar pengguna...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Identitas Akun</TableHead>
                  <TableHead>Tanggal Terdaftar</TableHead>
                  <TableHead className="w-[210px]">Hak Akses</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center py-12 text-muted-foreground">
                      Belum ada pengguna terdaftar selain akun aktif. Karyawan baru dapat mendaftar melalui halaman masuk.
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => {
                    const isInternalUsername = /@lpj\.(internal|co\.id)$/i.test(u.email);
                    const cleanName = u.email.replace(/@lpj\.(internal|co\.id)$/i, '');
                    return (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium text-foreground">
                          <span>{cleanName}</span>
                          {isInternalUsername && (
                            <span className="ml-2 inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground border border-border">
                              Username
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(u.created_at).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </TableCell>
                        <TableCell>
                          <Select
                            value={u.role}
                            onValueChange={(val: 'admin' | 'finance' | null) => {
                              if (val) handleRoleChange(u.id, val);
                            }}
                          >
                            <SelectTrigger
                              aria-label={`Hak akses untuk ${cleanName}`}
                              className="w-[175px]"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="finance">Staff Finance</SelectItem>
                              <SelectItem value="admin">Super Admin</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
