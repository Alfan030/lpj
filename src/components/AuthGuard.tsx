'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { LogOut, ShieldCheck, UserCog, ChevronDown } from 'lucide-react';

export type UserRole = 'owner' | 'admin' | 'finance' | 'staff';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

interface AuthGuardProps {
  user: AuthUser | null;
  isLoading: boolean;
  allowedRoles?: UserRole[];
  onRedirectLogin: () => void;
  children: React.ReactNode;
}

export const AuthGuard: React.FC<AuthGuardProps> = ({
  user,
  isLoading,
  allowedRoles,
  onRedirectLogin,
  children,
}) => {
  if (isLoading) {
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center text-sm text-muted-foreground bg-background"
      >
        Memverifikasi sesi akses LontarERP...
      </div>
    );
  }

  if (!user || !user.isActive) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center bg-background text-foreground">
        <h2 className="text-xl font-bold">Akses Terbatas - Silakan Masuk</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Mode Akses Terbuka telah dinonaktifkan demi keamanan data keuangan perusahaan. Masuk menggunakan akun resmi yang terdaftar.
        </p>
        <button
          type="button"
          onClick={onRedirectLogin}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Masuk ke LontarERP
        </button>
      </div>
    );
  }

  const normalizedAllowed = allowedRoles
    ? allowedRoles.includes('owner') || allowedRoles.includes('admin')
      ? Array.from(new Set([...allowedRoles, 'owner', 'admin']))
      : allowedRoles
    : undefined;

  if (normalizedAllowed && !normalizedAllowed.includes(user.role)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center bg-background text-foreground">
        <h2 className="text-lg font-bold text-destructive">Izin Tidak Mencukupi</h2>
        <p className="text-sm text-muted-foreground">
          Peran Anda (<strong>{user.role}</strong>) tidak memiliki akses ke halaman ini. Hubungi Owner/Admin.
        </p>
      </div>
    );
  }

  return <>{children}</>;
};

interface UserProfileMenuProps {
  user: AuthUser;
  onLogout: () => Promise<void> | void;
}

export const UserProfileMenu: React.FC<UserProfileMenuProps> = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const initials = (user.fullName || user.email || 'OW')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const roleLabel =
    user.role === 'owner' || user.role === 'admin'
      ? 'Owner / Admin'
      : user.role === 'finance'
      ? 'Staff Finance'
      : 'Staff Operasional';

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left hover:bg-muted transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shrink-0">
          {initials || 'OW'}
        </span>
        <span className="hidden md:block min-w-0">
          <span className="block text-xs font-semibold text-foreground truncate max-w-[130px]">
            {user.fullName}
          </span>
          <span className="block text-[11px] font-medium text-muted-foreground truncate max-w-[130px]">
            {roleLabel}
          </span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-60 rounded-xl border border-border bg-popover text-popover-foreground p-2 shadow-lg z-50"
        >
          <div className="border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <p className="text-xs font-bold text-foreground truncate">{user.fullName}</p>
            </div>
            <p className="truncate text-xs text-muted-foreground mt-0.5">{user.email}</p>
            <span className="mt-1.5 inline-flex items-center rounded bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
              Peran: {roleLabel}
            </span>
          </div>

          {(user.role === 'owner' || user.role === 'admin') && (
            <Link
              href="/pengaturan-pengguna"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-1 flex items-center gap-2 w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-muted"
            >
              <UserCog className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Kelola &amp; Undang Pengguna
            </Link>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await onLogout();
            }}
            className="mt-1 flex items-center gap-2 w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-destructive hover:bg-destructive/10"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Keluar (Logout)
          </button>
        </div>
      )}
    </div>
  );
};
