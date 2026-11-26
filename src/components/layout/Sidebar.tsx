'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import {
  Archive,
  BookOpen,
  Building2,
  ChevronLeft,
  CreditCard,
  FileCheck2,
  FileText,
  KeyRound,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  Truck,
  UserCog,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/AuthProvider';
import { useStore } from '@/store/useStore';
import { Button } from '@/components/ui/button';

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  role?: 'admin' | 'finance';
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: 'Ringkasan & Keuangan',
    items: [
      { name: 'Dashboard', href: '/', icon: LayoutDashboard },
      { name: 'Keuangan', href: '/keuangan', icon: BookOpen },
      { name: 'Bukti Pembayaran', href: '/pembayaran', icon: CreditCard },
    ],
  },
  {
    label: 'Dokumen Transaksi',
    items: [
      { name: 'Invoice', href: '/invoice', icon: FileText, role: 'admin' },
      { name: 'Surat Jalan', href: '/surat-jalan', icon: Truck, role: 'admin' },
      { name: 'Surat Penawaran', href: '/surat-penawaran', icon: FileCheck2, role: 'admin' },
      { name: 'Arsip Dokumen', href: '/arsip', icon: Archive },
    ],
  },
  {
    label: 'Master Data',
    items: [
      { name: 'Barang & Jasa', href: '/barang', icon: Package, role: 'admin' },
      { name: 'Database Klien', href: '/klien', icon: Building2, role: 'admin' },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { name: 'Pengaturan Kop & TTD', href: '/pengaturan', icon: Settings, role: 'admin' },
      { name: 'Kelola Akun', href: '/pengaturan-pengguna', icon: UserCog, role: 'admin' },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { role } = useAuth();
  const fetchKopUrl = useStore((state) => state.fetchKopUrl);
  const fetchTtdUrl = useStore((state) => state.fetchTtdUrl);
  const isMobileMenuOpen = useStore((state) => state.isMobileMenuOpen);
  const setMobileMenuOpen = useStore((state) => state.setMobileMenuOpen);
  const isSidebarCollapsed = useStore((state) => state.isSidebarCollapsed);
  const toggleSidebar = useStore((state) => state.toggleSidebar);

  useEffect(() => {
    fetchKopUrl();
    fetchTtdUrl();
  }, [fetchKopUrl, fetchTtdUrl]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen, setMobileMenuOpen]);

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (role === 'admin') return true;
        return !item.role || item.role === role;
      }),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {isMobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
        />
      )}

      <aside
        aria-label="Menu samping utama"
        className={cn(
          'bg-sidebar text-sidebar-foreground border-r border-sidebar-border min-h-screen flex flex-col z-50 transition-transform duration-200',
          'fixed md:sticky top-0 left-0 h-dvh md:h-screen shrink-0',
          isSidebarCollapsed ? 'md:w-20 w-72' : 'w-72',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        <div
          className={cn(
            'h-16 px-4 border-b border-sidebar-border flex items-center gap-2 shrink-0',
            isSidebarCollapsed ? 'md:justify-center justify-between' : 'justify-between'
          )}
        >
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              'flex items-center gap-3 rounded-lg focus-visible:ring-2 focus-visible:ring-ring outline-none min-w-0',
              isSidebarCollapsed && 'md:hidden'
            )}
          >
            <img
              src="/logo-lontar.png"
              alt="Logo PT Lontar Pratama Jaya"
              width={36}
              height={34}
              className="w-9 h-[34px] object-contain shrink-0"
            />
            <div className="min-w-0">
              <span className="block text-base font-bold tracking-tight text-sidebar-foreground truncate">
                LontarERP
              </span>
              <span className="block text-[11px] text-muted-foreground truncate">
                PT Lontar Pratama Jaya
              </span>
            </div>
          </Link>

          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={isSidebarCollapsed ? 'Bentangkan sidebar' : 'Ringkas sidebar'}
            aria-expanded={!isSidebarCollapsed}
            className="hidden md:inline-flex text-muted-foreground hover:text-sidebar-foreground shrink-0"
            onClick={toggleSidebar}
          >
            {isSidebarCollapsed ? (
              <Menu className="w-5 h-5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Tutup menu navigasi"
            className="md:hidden text-muted-foreground hover:text-sidebar-foreground shrink-0"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </Button>
        </div>

        <nav aria-label="Modul ERP" className="flex-1 py-4 px-3 overflow-y-auto overflow-x-hidden space-y-5">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <div
                className={cn(
                  'px-3 mb-1.5 text-xs font-semibold text-muted-foreground',
                  isSidebarCollapsed && 'md:sr-only'
                )}
              >
                {group.label}
              </div>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const isActive = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={isSidebarCollapsed ? item.name : undefined}
                        title={isSidebarCollapsed ? item.name : undefined}
                        className={cn(
                          'relative flex items-center min-h-11 rounded-lg px-3 py-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isSidebarCollapsed ? 'md:justify-center gap-3' : 'gap-3',
                          isActive
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                            : 'text-muted-foreground hover:bg-muted hover:text-sidebar-foreground font-medium'
                        )}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-primary"
                          />
                        )}
                        <Icon
                          className={cn(
                            'w-5 h-5 shrink-0',
                            isActive ? 'text-primary' : 'text-muted-foreground'
                          )}
                          aria-hidden="true"
                        />
                        <span className={cn('truncate', isSidebarCollapsed && 'md:hidden')}>
                          {item.name}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-sidebar-border shrink-0">
          <div
            className={cn(
              'rounded-lg bg-muted/60 p-3 flex flex-col gap-2',
              isSidebarCollapsed && 'md:items-center md:p-2'
            )}
          >
            <div className={cn('flex items-center justify-between gap-2', isSidebarCollapsed && 'md:hidden')}>
              <span className="text-xs font-medium text-muted-foreground">Hak Akses</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-accent text-accent-foreground">
                {role === 'admin' ? 'Super Admin' : 'Staff Finance'}
              </span>
            </div>
            <Link
              href="/update-password"
              onClick={() => setMobileMenuOpen(false)}
              aria-label={isSidebarCollapsed ? 'Ganti Password' : undefined}
              title={isSidebarCollapsed ? 'Ganti Password' : undefined}
              className={cn(
                'inline-flex items-center min-h-10 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-card border border-transparent hover:border-border transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none',
                isSidebarCollapsed ? 'md:justify-center md:w-10 md:px-0 gap-2' : 'gap-2 w-full'
              )}
            >
              <KeyRound className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
              <span className={cn(isSidebarCollapsed && 'md:hidden')}>Ganti Password</span>
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
