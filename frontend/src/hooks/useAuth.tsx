import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { UserProfile } from '@/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    department: string
  ) => Promise<{ user: User | null; session: unknown }>;
  signOut: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!active) return;
        setUser(session?.user ?? null);
        if (session?.user) {
          await loadProfile(session.user.id);
        }
        if (active) setLoading(false);
      })
      .catch((err) => {
        console.error('Auth session error:', err);
        if (active) setLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setProfile(null);
        return;
      }
      setUser(session.user);
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        loadProfile(session.user.id);
      }
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  async function loadProfile(userId: string): Promise<void> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      console.error('Profile load error:', error);
      return;
    }
    if (data) {
      setProfile(data as UserProfile);
      return;
    }
    // Профиль не создался триггером — создаём минимальный сами
    const { data: userData } = await supabase.auth.getUser();
    const u = userData?.user;
    const fallback = {
      id: userId,
      email: u?.email ?? null,
      full_name: u?.user_metadata?.full_name ?? u?.email?.split('@')[0] ?? '',
      department: u?.user_metadata?.department ?? 'ОВПП Днестровск',
      role: 'inspector',
      zone_id: null,
      telegram_chat_id: null,
    };
    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .insert(fallback)
      .select()
      .single();
    if (insertError) {
      console.error('Profile create error:', insertError);
      return;
    }
    setProfile(created as UserProfile);
  }

  async function signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    department: string
  ): Promise<{ user: User | null; session: unknown }> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          department,
        },
      },
    });
    if (error) throw error;
    return data;
  }

  async function signOut(): Promise<void> {
    await supabase.auth.signOut();
    setProfile(null);
  }

  async function updateProfile(updates: Partial<UserProfile>): Promise<void> {
    if (!profile) return;
    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', profile.id);
    if (error) throw error;
    setProfile({ ...profile, ...updates });
  }

  const ctxValue: AuthContextValue = {
    user,
    profile,
    loading,
    signIn,
    signUp,
    signOut,
    logout: signOut,
    updateProfile,
  };

  return <AuthContext.Provider value={ctxValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
