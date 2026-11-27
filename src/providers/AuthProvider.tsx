'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { AuthGuard, type AuthUser, type UserRole } from '@/components/AuthGuard';
import { toast } from 'sonner';

type UserContextType = {
  user: any;
  authUser: AuthUser | null;
  role: 'admin' | 'owner' | 'finance' | 'staff' | null;
  loading: boolean;
  signOut: () => Promise<void>;
  setPinSession: (sessionUser: { email: string; fullName: string; role: UserRole }) => void;
};

const AuthContext = createContext<UserContextType>({
  user: null,
  authUser: null,
  role: null,
  loading: true,
  signOut: async () => {},
  setPinSession: () => {},
});

const PIN_COOKIE_NAME = 'lpj_auth_session';

function readPinCookie(): AuthUser | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${PIN_COOKIE_NAME}=`));
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match.split('=')[1]);
    const parsed = JSON.parse(decoded);
    if (parsed && parsed.email) {
      return {
        id: parsed.id || 'owner-session',
        email: parsed.email,
        fullName: parsed.fullName || 'M. Soleh (Owner)',
        role: parsed.role || 'owner',
        isActive: true,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function writePinCookie(user: AuthUser | null) {
  if (typeof document === 'undefined') return;
  if (!user) {
    document.cookie = `${PIN_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
    localStorage.removeItem('userRole');
    return;
  }
  const value = encodeURIComponent(JSON.stringify(user));
  document.cookie = `${PIN_COOKIE_NAME}=${value}; path=/; max-age=86400; SameSite=Lax`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<'admin' | 'owner' | 'finance' | 'staff' | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const applyNormalizedUser = (
    rawUser: any,
    resolvedRole: UserRole,
    fullNameOverride?: string
  ) => {
    const email = rawUser?.email || 'owner@lpj.co.id';
    const cleanName =
      fullNameOverride ||
      email
        .replace(/@lpj\.(internal|co\.id)$/i, '')
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c: string) => c.toUpperCase());

    const nextAuthUser: AuthUser = {
      id: rawUser?.id || 'owner-session',
      email,
      fullName: cleanName,
      role: resolvedRole,
      isActive: true,
    };

    setUser(rawUser);
    setAuthUser(nextAuthUser);
    // Untuk kompatibilitas kode existing yang memeriksa role === 'admin',
    // peran 'owner' dinormalisasi sebagai 'admin' pada properti role lama,
    // sedangkan authUser.role menyimpan peran RBAC ('owner' | 'finance' | 'staff').
    const compatRole = resolvedRole === 'owner' ? 'admin' : resolvedRole;
    setRole(compatRole);
    if (typeof window !== 'undefined') {
      localStorage.setItem('userRole', compatRole);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const resolveRoleFromDb = async (currentUser: any): Promise<UserRole> => {
      try {
        const { data: profileData } = await supabase
          .from('user_profiles')
          .select('role, full_name, is_active')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (profileData?.role) {
          return profileData.role as UserRole;
        }
      } catch {
        // Fallback ke user_roles bila tabel user_profiles belum dibuat
      }

      try {
        const { data: roleData } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', currentUser.id)
          .maybeSingle();

        if (roleData?.role === 'admin' || roleData?.role === 'owner') return 'owner';
        if (roleData?.role === 'finance') return 'finance';
        if (roleData?.role === 'staff') return 'staff';
      } catch {
        // Fallback ke app_metadata
      }

      const appMetaRole = currentUser?.app_metadata?.role;
      if (appMetaRole === 'owner' || appMetaRole === 'admin') return 'owner';
      if (appMetaRole === 'finance') return 'finance';
      if (appMetaRole === 'staff') return 'staff';

      return 'owner';
    };

    const checkSession = async () => {
      try {
        const pinUser = readPinCookie();
        if (pinUser) {
          if (!cancelled) {
            applyNormalizedUser(pinUser, pinUser.role, pinUser.fullName);
            setLoading(false);
            if (pathname === '/login') {
              router.replace('/');
            }
          }
          return;
        }

        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (currentUser) {
          const resolvedRole = await resolveRoleFromDb(currentUser);
          if (cancelled) return;
          applyNormalizedUser(currentUser, resolvedRole);
          if (pathname === '/login') {
            router.replace('/');
          }
        } else {
          setUser(null);
          setAuthUser(null);
          setRole(null);
          if (pathname !== '/login') {
            router.replace('/login');
          }
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setAuthUser(null);
          setRole(null);
          if (pathname !== '/login') {
            router.replace('/login');
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (cancelled) return;
      if (session?.user) {
        const resolvedRole = await resolveRoleFromDb(session.user);
        if (!cancelled) {
          applyNormalizedUser(session.user, resolvedRole);
        }
      } else if (!readPinCookie()) {
        setUser(null);
        setAuthUser(null);
        setRole(null);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!authUser) return;

    let timeoutId: NodeJS.Timeout;
    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        toast.error('Sesi Anda telah berakhir karena tidak ada aktivitas selama 15 menit.');
        signOut();
      }, 15 * 60 * 1000);
    };

    resetTimer();
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer));

    return () => {
      clearTimeout(timeoutId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [authUser]);

  const setPinSession = (sessionUser: { email: string; fullName: string; role: UserRole }) => {
    const pinAuthUser: AuthUser = {
      id: 'owner-session',
      email: sessionUser.email,
      fullName: sessionUser.fullName,
      role: sessionUser.role,
      isActive: true,
    };
    writePinCookie(pinAuthUser);
    applyNormalizedUser(pinAuthUser, sessionUser.role, sessionUser.fullName);
  };

  const signOut = async () => {
    writePinCookie(null);
    await supabase.auth.signOut().catch(() => {});
    setUser(null);
    setAuthUser(null);
    setRole(null);
    router.replace('/login');
    router.refresh();
  };

  const isPublicPath = pathname.startsWith('/login') || pathname.startsWith('/auth');

  return (
    <AuthContext.Provider value={{ user, authUser, role, loading, signOut, setPinSession }}>
      {isPublicPath ? (
        children
      ) : (
        <AuthGuard
          user={authUser}
          isLoading={loading}
          onRedirectLogin={() => router.replace('/login')}
        >
          {children}
        </AuthGuard>
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
