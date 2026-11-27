"use client";

import { createContext, useContext } from 'react';

type UserContextType = {
  user: any;
  role: 'admin' | 'finance' | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

const OPEN_ACCESS_USER = {
  id: '00000000-0000-0000-0000-000000000000',
  email: 'admin@lpj.co.id',
};

const AuthContext = createContext<UserContextType>({
  user: OPEN_ACCESS_USER,
  role: 'admin',
  loading: false,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const signOut = async () => {};

  return (
    <AuthContext.Provider
      value={{
        user: OPEN_ACCESS_USER,
        role: 'admin',
        loading: false,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
