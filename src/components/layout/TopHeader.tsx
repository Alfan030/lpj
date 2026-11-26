'use client';

import { useStore } from '@/store/useStore';
import { formatDistanceToNow } from 'date-fns';
import { id } from 'date-fns/locale';
import { Bell, LogOut, Moon, Sun, Search, Mail, Menu, FileText, Users, Package, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from 'next-themes';
import { useEffect, useState, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { useRouter } from 'next/navigation';

export function TopHeader() {
  const kopUrl = useStore((state) => state.kopUrl);
  const setMobileMenuOpen = useStore((state) => state.setMobileMenuOpen);
  const isMobileMenuOpen = useStore((state) => state.isMobileMenuOpen);
  const { user, role, signOut } = useAuth();
  const {
    notifications,
    unreadCount,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    clients,
    products,
    documents,
    fetchClients,
    fetchProducts,
    fetchDocuments,
  } = useStore((state) => state);
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [customGmail, setCustomGmail] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
    fetchNotifications();
    const savedGmail = localStorage.getItem('customGmail');
    if (savedGmail) setCustomGmail(savedGmail);
  }, [fetchNotifications]);

  const ensureSearchDataLoaded = () => {
    if (documents.length === 0) fetchDocuments();
    if (clients.length === 0) fetchClients();
    if (products.length === 0) fetchProducts();
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
      if (emailRef.current && !emailRef.current.contains(event.target as Node)) {
        setIsEmailOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ensureSearchDataLoaded();
        inputRef.current?.focus();
        setIsSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsNotifOpen(false);
        setIsEmailOpen(false);
        setIsMobileSearchOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const q = searchQuery.trim().toLowerCase();

  const filteredDocs = q
    ? documents
        .filter(
          (d) =>
            (d.nomor_internal || '').toLowerCase().includes(q) ||
            (d.clients?.nama_perusahaan || '').toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];

  const filteredClients = q
    ? clients.filter((c) => c.nama.toLowerCase().includes(q)).slice(0, 4)
    : [];

  const filteredProducts = q
    ? products
        .filter(
          (p) =>
            p.nama_barang.toLowerCase().includes(q) ||
            (p.kode_barang || '').toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];

  const hasSearchResults =
    filteredDocs.length > 0 || filteredClients.length > 0 || filteredProducts.length > 0;

  const saveGmail = () => {
    localStorage.setItem('customGmail', customGmail);
    setIsEmailOpen(false);
  };

  const stripInternalDomain = (email: string) =>
    email.replace(/@lpj\.(internal|co\.id)$/i, '');

  const getInitials = (email?: string) => {
    if (!email) return 'LP';
    const clean = stripInternalDomain(email);
    return clean.substring(0, 2).toUpperCase();
  };

  const displayUsername = user?.email ? stripInternalDomain(user.email) : 'Pengguna';

  const renderSearchResults = () => {
    if (!isSearchOpen || q.length < 1) return null;

    return (
      <div
        role="region"
        aria-label="Hasil pencarian cepat"
        className="absolute top-full left-0 w-full mt-2 bg-popover text-popover-foreground rounded-xl shadow-lg border border-border overflow-hidden z-50 flex flex-col max-h-[70vh] overflow-y-auto"
      >
        {!hasSearchResults ? (
          <div className="p-6 text-center text-muted-foreground text-sm">
            Tidak ditemukan dokumen, klien, atau barang untuk &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="p-2 space-y-3">
            {filteredDocs.length > 0 && (
              <div>
                <div className="px-3 py-1 text-xs font-semibold text-muted-foreground">
                  Dokumen
                </div>
                <div className="space-y-1">
                  {filteredDocs.map((doc) => (
                    <button
                      type="button"
                      key={`doc-${doc.id}`}
                      onClick={() => {
                        setIsSearchOpen(false);
                        setIsMobileSearchOpen(false);
                        setSearchQuery('');
                        router.push('/arsip');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-muted flex items-center gap-3 transition-colors"
                    >
                      <FileText className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate font-mono">
                          {doc.nomor_internal || 'Draft'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {doc.clients?.nama_perusahaan} &bull; {doc.tipe_dokumen}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredClients.length > 0 && (
              <div>
                <div className="px-3 py-1 text-xs font-semibold text-muted-foreground">
                  Klien
                </div>
                <div className="space-y-1">
                  {filteredClients.map((client) => (
                    <button
                      type="button"
                      key={`client-${client.id}`}
                      onClick={() => {
                        setIsSearchOpen(false);
                        setIsMobileSearchOpen(false);
                        setSearchQuery('');
                        router.push('/klien');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-muted flex items-center gap-3 transition-colors"
                    >
                      <Users className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <p className="text-sm font-medium text-foreground truncate">{client.nama}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredProducts.length > 0 && (
              <div>
                <div className="px-3 py-1 text-xs font-semibold text-muted-foreground">
                  Barang &amp; Jasa
                </div>
                <div className="space-y-1">
                  {filteredProducts.map((product) => (
                    <button
                      type="button"
                      key={`product-${product.id}`}
                      onClick={() => {
                        setIsSearchOpen(false);
                        setIsMobileSearchOpen(false);
                        setSearchQuery('');
                        router.push('/barang');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-muted flex items-center gap-3 transition-colors"
                    >
                      <Package className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {product.nama_barang}
                        </p>
                        <p className="text-xs text-muted-foreground truncate font-mono">
                          {product.kode_barang || 'Tanpa kode'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <header className="bg-background/85 backdrop-blur-md border-b border-border sticky top-0 z-30">
      <div className="h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8 gap-3">
        <div className="flex-1 max-w-md flex items-center gap-2" ref={searchRef}>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Buka menu navigasi"
            aria-expanded={isMobileMenuOpen}
            className="md:hidden shrink-0"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </Button>

          <Button
            variant="outline"
            size="icon-sm"
            aria-label={isMobileSearchOpen ? 'Tutup kolom pencarian' : 'Buka kolom pencarian'}
            aria-expanded={isMobileSearchOpen}
            className="sm:hidden shrink-0"
            onClick={() => {
              const next = !isMobileSearchOpen;
              setIsMobileSearchOpen(next);
              if (next) {
                ensureSearchDataLoaded();
                setTimeout(() => mobileInputRef.current?.focus(), 50);
              }
            }}
          >
            {isMobileSearchOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>

          <div className="relative w-full hidden sm:block">
            <label htmlFor="global-search-input" className="sr-only">
              Cari dokumen, klien, atau barang
            </label>
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="global-search-input"
              ref={inputRef}
              type="search"
              placeholder="Cari dokumen, klien, atau barang..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              onFocus={() => {
                ensureSearchDataLoaded();
                setIsSearchOpen(true);
              }}
              className="pl-9 pr-14"
            />
            <kbd
              aria-hidden="true"
              className="hidden md:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 h-6 items-center gap-0.5 rounded border border-border bg-muted px-1.5 font-mono text-[11px] font-medium text-muted-foreground pointer-events-none"
            >
              Ctrl K
            </kbd>
            {renderSearchResults()}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {role === 'admin' && (
            <div className="hidden lg:flex items-center text-xs font-medium bg-card px-3 py-1.5 rounded-lg border border-border">
              <span className="text-muted-foreground mr-1.5">Kop Surat:</span>
              <span
                className={`flex items-center gap-1.5 font-semibold ${
                  kopUrl
                    ? 'text-[#065f46] dark:text-[#6ee7b7]'
                    : 'text-[#92400e] dark:text-[#fde68a]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${
                    kopUrl ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'
                  }`}
                />
                {kopUrl ? 'Terpasang' : 'Default'}
              </span>
            </div>
          )}

          {mounted && (
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={resolvedTheme === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          )}

          <div className="relative" ref={emailRef}>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Pintasan Gmail perusahaan"
              aria-expanded={isEmailOpen}
              onClick={() => {
                setIsEmailOpen(!isEmailOpen);
                setIsNotifOpen(false);
              }}
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
            </Button>

            {isEmailOpen && (
              <div
                role="dialog"
                aria-label="Pengaturan pintasan Gmail"
                className="absolute right-0 mt-2 w-72 bg-popover text-popover-foreground rounded-xl shadow-lg border border-border z-50 p-4"
              >
                <label htmlFor="header-gmail-input" className="block font-semibold text-sm mb-2">
                  Akun Gmail Terhubung
                </label>
                <div className="space-y-3">
                  <Input
                    id="header-gmail-input"
                    type="email"
                    placeholder="nama@gmail.com"
                    value={customGmail}
                    onChange={(e) => setCustomGmail(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button onClick={saveGmail} size="sm" className="flex-1">
                      Simpan
                    </Button>
                    <a
                      href={
                        customGmail
                          ? `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(customGmail)}`
                          : 'https://mail.google.com'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setIsEmailOpen(false)}
                      className="inline-flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted text-foreground text-sm font-medium min-h-11 sm:min-h-9 px-3 flex-1"
                    >
                      Buka Gmail
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative" ref={notifRef}>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={unreadCount > 0 ? `Notifikasi (${unreadCount} belum dibaca)` : 'Notifikasi'}
              aria-expanded={isNotifOpen}
              className="relative"
              onClick={() => {
                setIsNotifOpen(!isNotifOpen);
                setIsEmailOpen(false);
              }}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-destructive text-white text-[10px] font-bold rounded-full flex items-center justify-center"
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Button>

            {isNotifOpen && (
              <div
                role="dialog"
                aria-label="Daftar notifikasi"
                className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-popover text-popover-foreground rounded-xl shadow-lg border border-border overflow-hidden z-50"
              >
                <div className="p-3.5 border-b border-border flex items-center justify-between bg-muted/50">
                  <span className="font-semibold text-sm">Notifikasi Aktivitas</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllAsRead()}
                      className="text-xs text-primary hover:underline font-medium py-1 px-1.5 rounded focus-visible:ring-2 focus-visible:ring-ring outline-none"
                    >
                      Tandai semua dibaca
                    </button>
                  )}
                </div>
                <div className="max-h-[340px] overflow-y-auto divide-y divide-border">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground text-sm">
                      Belum ada aktivitas baru. Notifikasi akan muncul saat dokumen atau pembayaran dicatat.
                    </div>
                  ) : (
                    notifications.map((notif: any) => (
                      <button
                        type="button"
                        key={notif.id}
                        onClick={() => {
                          if (!notif.is_read) markAsRead(notif.id);
                        }}
                        className={`w-full text-left p-3.5 hover:bg-muted transition-colors flex gap-3 focus-visible:bg-muted outline-none ${
                          !notif.is_read ? 'bg-accent/40' : ''
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-1.5 shrink-0 w-2 h-2 rounded-full ${
                            !notif.is_read ? 'bg-primary' : 'bg-border'
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-sm leading-snug ${
                              !notif.is_read ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'
                            }`}
                          >
                            {notif.title}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {notif.message}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-1.5">
                            {formatDistanceToNow(new Date(notif.created_at), {
                              addSuffix: true,
                              locale: id,
                            })}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pl-2 sm:pl-3 border-l border-border">
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-lg bg-accent text-accent-foreground flex items-center justify-center text-xs font-bold shrink-0 border border-border"
            >
              {getInitials(user?.email)}
            </div>
            <div className="hidden md:flex flex-col text-left min-w-0">
              <span className="text-sm font-semibold text-foreground leading-tight truncate max-w-[130px]">
                {displayUsername}
              </span>
              <span className="text-xs text-muted-foreground truncate max-w-[130px]">
                {role === 'admin' ? 'Admin' : 'Finance'}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Keluar dari akun"
              title="Keluar dari akun"
              className="text-muted-foreground hover:text-destructive"
              onClick={signOut}
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {isMobileSearchOpen && (
        <div className="sm:hidden px-4 pb-3 relative">
          <label htmlFor="mobile-global-search-input" className="sr-only">
            Cari dokumen, klien, atau barang
          </label>
          <Search
            className="absolute left-7 top-3.5 h-4 w-4 text-muted-foreground pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="mobile-global-search-input"
            ref={mobileInputRef}
            type="search"
            placeholder="Cari dokumen, klien, atau barang..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onFocus={() => {
              ensureSearchDataLoaded();
              setIsSearchOpen(true);
            }}
            className="pl-9"
          />
          {renderSearchResults()}
        </div>
      )}
    </header>
  );
}
