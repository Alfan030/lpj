"use client";

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

type UserContextType = {
  user: any;
  role: 'admin' | 'finance' | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<UserContextType>({
  user: null,
  role: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<'admin' | 'finance' | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('userRole') as 'admin' | 'finance' | null;
    }
    return null;
  });
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;

    const resolveRole = async (currentUser: any) => {
      // Gunakan tabel user_roles (atau app_metadata yang dikontrol server), bukan user_metadata.
      const appMetaRole = currentUser?.app_metadata?.role as 'admin' | 'finance' | undefined;
      const { data: roleData, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (cancelled) return;

      const fetchedRole = (roleData?.role as 'admin' | 'finance' | undefined) || appMetaRole;
      if (fetchedRole === 'admin' || fetchedRole === 'finance') {
        setRole(fetchedRole);
        localStorage.setItem('userRole', fetchedRole);
      } else if (error && localStorage.getItem('userRole')) {
        setRole(localStorage.getItem('userRole') as 'admin' | 'finance');
      } else {
        setRole('finance');
        localStorage.setItem('userRole', 'finance');
      }
    };

    const checkUser = async () => {
      try {
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        if (cancelled) return;

        if (currentUser) {
          setUser(currentUser);
          await resolveRole(currentUser);
          if (!cancelled && pathname === '/login') {
            router.replace('/');
            router.refresh();
          }
        } else {
          setUser(null);
          setRole(null);
          localStorage.removeItem('userRole');
          if (pathname !== '/login') {
            router.replace('/login');
          }
        }
      } catch {
        if (!cancelled) {
          setUser(null);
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

    checkUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const nextUser = session?.user || null;
      setUser(nextUser);
      if (nextUser) {
        resolveRole(nextUser);
      } else {
        setRole(null);
        localStorage.removeItem('userRole');
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!user) return;

    let timeoutId: NodeJS.Timeout;

    const resetTimer = () => {
      clearTimeout(timeoutId);
      // Batas sesi tidak aktif 5 menit untuk keamanan data keuangan.
      timeoutId = setTimeout(() => {
        toast.error('Sesi Anda telah berakhir karena tidak ada aktivitas selama 5 menit.');
        signOut();
      }, 5 * 60 * 1000);
    };

    resetTimer();

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, resetTimer));

    return () => {
      clearTimeout(timeoutId);
      events.forEach((event) => window.removeEventListener(event, resetTimer));
    };
  }, [user]);

  const signOut = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem('userRole');
    router.replace('/login');
    router.refresh();
  };

  if (loading) {
    return (
      <div
        role="status"
        className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-background text-foreground"
      >
        <div
          className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-muted-foreground">Memeriksa sesi pengguna...</p>
      </div>
    );
  }

  if (!user && pathname !== '/login') {
    return null;
  }

  return (
    <AuthContext.Provider value={{ user, role, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
