import React, { createContext, useContext, useEffect, useState } from 'react';

interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  getIdToken: () => Promise<string>;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (token: string, userData: any) => void;
  logout: () => void;
  signInWithGoogle: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  loading: false,
  login: () => {},
  logout: () => {},
  signInWithGoogle: async () => {}
});

// Single User Mode - Pre-configured user
// In production, this would be replaced with real Firebase Auth
const LOCAL_USER: User = {
  uid: 'local-user',
  email: 'zuckervpierce@gmail.com',
  displayName: 'Zucker V Pierce',
  photoURL: null,
  getIdToken: async () => 'local-session-token'
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(LOCAL_USER);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // In single-user mode, user is always set and loading is false.
    setLoading(false);
  }, []);

  const login = () => { /* No-op */ };
  const logout = () => { /* No-op */ };

  const signInWithGoogle = async () => {
    try {
      // Get current origin for OAuth redirect
      const origin = window.location.origin;
      const response = await fetch(`/api/auth/url?origin=${encodeURIComponent(origin)}`);
      if (!response.ok) {
        // Log detailed error if response is not ok
        const errorText = await response.text();
        throw new Error(`HTTP error! status: ${response.status}, response: ${errorText}`);
      }
      const { url } = await response.json();
      console.log('[AuthContext] Redirecting to Google OAuth:', url);
      window.location.href = url;
    } catch (error) {
      console.error('Failed to initiate Google sign-in:', error);
      // Optionally, you could update local state here to show an error message to the user
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, signInWithGoogle }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
