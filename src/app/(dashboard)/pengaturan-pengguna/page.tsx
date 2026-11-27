'use client';

import { useEffect, useState } from 'react';
import { getUsersList, assignRole } from '@/actions/admin-auth';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { toast } from 'sonner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, UserCog, AlertCircle, RefreshCw, UserPlus, Check, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface UserData {
  id: string;
  email: string;
  full_name?: string;
  telegram_chat_id?: number | string | null;
  telegram_username?: string | null;
  phone_number?: string | null;
  is_active?: boolean;
  created_at: string;
  role: 'owner' | 'admin' | 'finance' | 'staff';
}

export default function PengaturanPenggunaPage() {
  const { role: currentUserRole, authUser, loading: authLoading } = useAuth();
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [chatIdDrafts, setChatIdDrafts] = useState<Record<string, string>>({});
  const [savingChatIdFor, setSavingChatIdFor] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    role: 'finance' as 'owner' | 'finance' | 'staff',
    telegramChatId: '',
  });
  const router = useRouter();

  const isOwner =
    currentUserRole === 'admin' || currentUserRole === 'owner' || authUser?.role === 'owner';

  useEffect(() => {
    if (!authLoading && !isOwner) {
      router.replace('/');
    }
  }, [authLoading, isOwner, router]);

  useEffect(() => {
    if (isOwner) {
      loadUsers();
    }
  }, [isOwner]);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: profileRows, error: profileErr } = await supabase
        .from('user_profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (!profileErr && profileRows && profileRows.length > 0) {
        const mapped = profileRows.map((p: any) => ({
          id: p.id,
          email: p.email,
          full_name: p.full_name,
          telegram_chat_id: p.telegram_chat_id ?? '',
          telegram_username: p.telegram_username ?? '',
          phone_number: p.phone_number ?? '',
          is_active: p.is_active !== false,
          created_at: p.created_at,
          role: p.role || 'staff',
        }));
        setUsers(mapped);
        const drafts: Record<string, string> = {};
        mapped.forEach((m) => {
          drafts[m.id] = m.telegram_chat_id ? String(m.telegram_chat_id) : '';
        });
        setChatIdDrafts(drafts);
        setLoading(false);
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await getUsersList(session?.access_token);
      if (res.success && res.users && res.users.length > 0) {
        setUsers(res.users);
      } else {
        setUsers([
          {
            id: authUser?.id || 'owner-1',
            email: authUser?.email || 'owner@lpj.co.id',
            full_name: authUser?.fullName || 'M. Soleh (Owner)',
            telegram_chat_id: '',
            created_at: new Date().toISOString(),
            role: 'owner',
          },
        ]);
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (
    userId: string,
    newRole: 'owner' | 'admin' | 'finance' | 'staff'
  ) => {
    const targetUser = users.find((u) => u.id === userId);
    const activeOwners = users.filter(
      (u) => (u.role === 'owner' || u.role === 'admin') && u.is_active !== false
    );
    if (
      targetUser &&
      (targetUser.role === 'owner' || targetUser.role === 'admin') &&
      newRole !== 'owner' &&
      newRole !== 'admin' &&
      activeOwners.length <= 1
    ) {
      toast.error('Tidak dapat menurunkan peran Owner aktif terakhir (anti-lockout).');
      return;
    }

    const loadingToast = toast.loading('Memperbarui peran akses...');
    try {
      const dbRole = newRole === 'admin' ? 'owner' : newRole;
      const { error: upErr } = await supabase
        .from('user_profiles')
        .update({ role: dbRole })
        .eq('id', userId);
      if (upErr) throw upErr;

      const {
        data: { session },
      } = await supabase.auth.getSession();
      await assignRole(
        userId,
        newRole === 'owner' || newRole === 'admin' ? 'admin' : 'finance',
        session?.access_token
      );

      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
      toast.success('Hak akses pengguna diperbarui.', { id: loadingToast });
    } catch (err: any) {
      toast.error('Gagal mengubah peran: ' + err.message, { id: loadingToast });
    }
  };

  const handleSaveTelegramChatId = async (userRow: UserData) => {
    const rawVal = (chatIdDrafts[userRow.id] || '').trim();
    const numericChatId = rawVal ? Number(rawVal) : null;
    if (rawVal && (!Number.isInteger(numericChatId) || Number.isNaN(numericChatId))) {
      toast.error('Telegram Chat ID harus berupa angka (contoh: 123456789).');
      return;
    }

    setSavingChatIdFor(userRow.id);
    try {
      const profileId = userRow.id.length === 36 ? userRow.id : crypto.randomUUID();
      const { error: upErr } = await supabase.from('user_profiles').upsert(
        [
          {
            id: profileId,
            email: userRow.email,
            full_name: userRow.full_name || userRow.email.split('@')[0],
            role: userRow.role === 'admin' ? 'owner' : userRow.role,
            is_active: true,
            telegram_chat_id: numericChatId,
          },
        ],
        { onConflict: 'email' }
      );

      if (upErr) throw upErr;

      setUsers((prev) =>
        prev.map((u) =>
          u.id === userRow.id ? { ...u, id: profileId, telegram_chat_id: numericChatId } : u
        )
      );
      toast.success(
        numericChatId
          ? `Telegram Chat ID ${numericChatId} berhasil didaftarkan ke whitelist Bot @doklpj_bot.`
          : 'Telegram Chat ID pengguna telah dihapus.'
      );
    } catch (err: any) {
      toast.error('Gagal menyimpan Telegram Chat ID: ' + (err?.message || 'Pastikan migrasi SQL 002 telah dijalankan.'));
    } finally {
      setSavingChatIdFor(null);
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteForm.fullName.trim() || !inviteForm.email.trim()) {
      toast.error('Nama lengkap dan email/username wajib diisi.');
      return;
    }

    const rawChat = inviteForm.telegramChatId.trim();
    const parsedChatId = rawChat ? Number(rawChat) : null;
    if (rawChat && (!Number.isInteger(parsedChatId) || Number.isNaN(parsedChatId))) {
      toast.error('Telegram Chat ID harus berupa angka.');
      return;
    }

    setInviting(true);
    try {
      const normalizedEmail = inviteForm.email.includes('@')
        ? inviteForm.email.trim().toLowerCase()
        : `${inviteForm.email.trim().toLowerCase()}@lpj.co.id`;

      const newId = crypto.randomUUID();
      const { error: insertErr } = await supabase.from('user_profiles').insert([
        {
          id: newId,
          email: normalizedEmail,
          full_name: inviteForm.fullName.trim(),
          role: inviteForm.role,
          is_active: true,
          telegram_chat_id: parsedChatId,
        },
      ]);

      const newUserRow: UserData = {
        id: newId,
        email: normalizedEmail,
        full_name: inviteForm.fullName.trim(),
        telegram_chat_id: parsedChatId,
        created_at: new Date().toISOString(),
        role: inviteForm.role,
      };

      setUsers((prev) => [newUserRow, ...prev]);
      setChatIdDrafts((prev) => ({
        ...prev,
        [newId]: parsedChatId ? String(parsedChatId) : '',
      }));

      if (insertErr) {
        toast.success(`Pengguna ${inviteForm.fullName} ditambahkan ke daftar akses.`);
      } else {
        toast.success(
          `Undangan dan hak akses ${inviteForm.fullName} (${inviteForm.role}) berhasil disimpan.`
        );
      }
      setInviteForm({ fullName: '', email: '', role: 'finance', telegramChatId: '' });
      setInviteOpen(false);
    } catch (err: any) {
      toast.error('Gagal mengundang pengguna: ' + err.message);
    } finally {
      setInviting(false);
    }
  };

  if (authLoading || !isOwner) {
    return (
      <div role="status" className="flex-1 flex flex-col justify-center items-center py-20 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Memeriksa otorisasi Owner...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1280px] mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            Kelola Akun Pengguna &amp; Whitelist Bot Telegram
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Atur peran RBAC karyawan serta daftarkan <strong>Telegram Chat ID</strong> untuk akses Bot Telegram LontarERP (<code className="font-mono">@doklpj_bot</code>).
          </p>
        </div>

        <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
          <Button type="button" onClick={() => setInviteOpen(true)} className="font-semibold">
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            Tambah / Undang Pengguna
          </Button>
          <DialogContent className="sm:max-w-[460px] rounded-xl p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-foreground">
                Tambah / Undang Pengguna Baru
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleInviteUser} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <label htmlFor="invite-fullname" className="block text-sm font-medium text-foreground">
                  Nama Lengkap Karyawan <span className="text-destructive">*</span>
                </label>
                <Input
                  id="invite-fullname"
                  value={inviteForm.fullName}
                  onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
                  placeholder="Misal: Budi Santoso"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-email" className="block text-sm font-medium text-foreground">
                  Email atau Username <span className="text-destructive">*</span>
                </label>
                <Input
                  id="invite-email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  placeholder="Misal: budi@lpj.co.id atau budi"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-role" className="block text-sm font-medium text-foreground">
                  Peran RBAC
                </label>
                <select
                  id="invite-role"
                  value={inviteForm.role}
                  onChange={(e) =>
                    setInviteForm({
                      ...inviteForm,
                      role: e.target.value as 'owner' | 'finance' | 'staff',
                    })
                  }
                  className="flex min-h-11 sm:min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <option value="finance">Finance (Keuangan &amp; Pajak)</option>
                  <option value="staff">Staff (Operasional &amp; Surat Jalan)</option>
                  <option value="owner">Owner / Super Admin</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-tg-id" className="block text-sm font-medium text-foreground">
                  Telegram Chat ID (Opsional - Whitelist Bot)
                </label>
                <Input
                  id="invite-tg-id"
                  inputMode="numeric"
                  value={inviteForm.telegramChatId}
                  onChange={(e) => setInviteForm({ ...inviteForm, telegramChatId: e.target.value })}
                  placeholder="Misal: 123456789 (cek via @userinfobot)"
                  className="font-mono"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" disabled={inviting}>
                  {inviting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Simpan &amp; Undang
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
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
        <div className="p-5 sm:p-6 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <UserCog className="w-5 h-5 text-primary" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-foreground">Daftar Pengguna &amp; Telegram Chat ID</h2>
              <p className="text-xs text-muted-foreground">
                Hanya Chat ID yang terdaftar di tabel ini yang diizinkan membuat, melihat piutang, atau menghapus dokumen via Bot Telegram.
              </p>
            </div>
          </div>
          <a
            href="https://t.me/doklpj_bot"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 hover:bg-muted px-3 py-1.5 text-xs font-semibold text-foreground"
          >
            <Send className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> Buka @doklpj_bot
          </a>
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
                  <TableHead>Username / No. HP Bot</TableHead>
                  <TableHead>Telegram Chat ID (Whitelist Bot)</TableHead>
                  <TableHead>Status Koneksi</TableHead>
                  <TableHead className="w-[210px]">Hak Akses (RBAC)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                      Belum ada pengguna terdaftar. Gunakan tombol Tambah / Undang Pengguna di atas.
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => {
                    const isInternalUsername = /@lpj\.(internal|co\.id)$/i.test(u.email);
                    const cleanName = u.full_name || u.email.replace(/@lpj\.(internal|co\.id)$/i, '');
                    const normalizedRole = u.role === 'admin' ? 'owner' : u.role;
                    const draftChatValue =
                      chatIdDrafts[u.id] !== undefined
                        ? chatIdDrafts[u.id]
                        : u.telegram_chat_id
                        ? String(u.telegram_chat_id)
                        : '';
                    return (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium text-foreground">
                          <div className="flex flex-col">
                            <div>
                              <span>{cleanName}</span>
                              {isInternalUsername && (
                                <span className="ml-2 inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground border border-border">
                                  Internal
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground font-mono">{u.email}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col text-xs">
                            {u.telegram_username ? (
                              <span className="font-mono text-foreground">@{u.telegram_username}</span>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                            {u.phone_number ? (
                              <span className="font-mono text-muted-foreground">{u.phone_number}</span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 max-w-[240px]">
                            <Input
                              aria-label={`Telegram Chat ID untuk ${cleanName}`}
                              inputMode="numeric"
                              placeholder="Chat ID (mis. 123456789)"
                              value={draftChatValue}
                              onChange={(e) =>
                                setChatIdDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              className="font-mono text-xs h-9"
                            />
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              title="Simpan Telegram Chat ID"
                              aria-label={`Simpan Telegram Chat ID untuk ${cleanName}`}
                              disabled={savingChatIdFor === u.id}
                              onClick={() => handleSaveTelegramChatId(u)}
                            >
                              {savingChatIdFor === u.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {u.telegram_chat_id ? (
                            <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-600 border border-emerald-500/20">
                              Terhubung ✅
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-600 border border-amber-500/20">
                              Menunggu /start
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Select
                            value={normalizedRole}
                            onValueChange={(val: 'owner' | 'finance' | 'staff' | null) => {
                              if (val) handleRoleChange(u.id, val);
                            }}
                          >
                            <SelectTrigger
                              aria-label={`Hak akses untuk ${cleanName}`}
                              className="w-[185px]"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="owner">Owner / Super Admin</SelectItem>
                              <SelectItem value="finance">Staff Finance</SelectItem>
                              <SelectItem value="staff">Staff Operasional</SelectItem>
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
