/* eslint-disable @typescript-eslint/ban-ts-comment */
import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

type AppRole = 'admin' | 'influencer' | 'brand' | 'agency';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null; needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInWithOtp: (phone: string, invitedVia?: string) => Promise<{ error: Error | null }>;
  verifyOtp: (phone: string, token: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserRole = async (userId: string, retries = 3): Promise<AppRole | null> => {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle();
      
      if (error) throw error;
      
      if (data?.role) {
        return data.role as AppRole;
      }
      
      // If role is null, maybe the trigger hasn't finished yet. Let's retry.
      if (retries > 0) {
        await new Promise(resolve => setTimeout(resolve, 500));
        return fetchUserRole(userId, retries - 1);
      }
      
      return null;
    } catch (err) {
      console.error('Error fetching user role:', err);
      // Retry on network errors too during init
      if (retries > 0) {
        await new Promise(resolve => setTimeout(resolve, 500));
        return fetchUserRole(userId, retries - 1);
      }
      return null;
    }
  };

  useEffect(() => {
    let currentUserId: string | undefined;
    let revision = 0;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      const nextUser = nextSession?.user ?? null;
      const previousDeviceOwner = localStorage.getItem("workspace-push-owner");
      if (previousDeviceOwner && previousDeviceOwner !== nextUser?.id && "serviceWorker" in navigator) {
        localStorage.removeItem("workspace-push-owner");
        void navigator.serviceWorker.getRegistration("/").then(async registration => {
          const sub = await registration?.pushManager.getSubscription();
          await sub?.unsubscribe();
        }).catch(() => {});
      }
      setSession(nextSession);
      setUser(nextUser);
      if (!nextUser) {
        currentUserId = undefined;
        revision++;
        setRole(null);
        setLoading(false);
        return;
      }
      if (currentUserId === nextUser.id) return;

      currentUserId = nextUser.id;
      const request = ++revision;
      setRole(null);
      setLoading(true);
      // Run the database request after the Supabase auth callback releases its lock.
      setTimeout(async () => {
        if (!active || request !== revision) return;
        const resolvedRole = await fetchUserRole(nextUser.id);
        if (!active || request !== revision) return;
        setRole(resolvedRole);
        setLoading(false);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signUp = async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin + "/login",
        data: {
          full_name: fullName,
        },
      },
    });
    return { error, needsConfirmation: !data.session };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  };

  const signInWithOtp = async (phone: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      phone: phone.startsWith('+') ? phone : `+91${phone}`,
    });
    return { error: error as Error | null };
  };

  const verifyOtp = async (phone: string, token: string) => {
    const { error } = await supabase.auth.verifyOtp({
      phone: phone.startsWith('+') ? phone : `+91${phone}`,
      token,
      type: 'sms',
    });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setRole(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, role, loading, signUp, signIn, signInWithOtp, verifyOtp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
