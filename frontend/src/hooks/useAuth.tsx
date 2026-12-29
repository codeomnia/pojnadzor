import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const AuthContext = createContext(undefined);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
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

  async function loadProfile(userId) {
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
      setProfile(data);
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
    setProfile(created);
  }

  async function signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signUp(email, password, fullName, department) {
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

  async function signOut() {
    await supabase.auth.signOut();
    setProfile(null);
  }

  async function updateProfile(updates) {
    if (!profile) return;
    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', profile.id);
    if (error) throw error;
    setProfile({ ...profile, ...updates });
  }

  const ctxValue = {
    user,
    profile,
    loading,
    signIn,
    signUp,
    signOut,
    logout: signOut,
    updateProfile,
  };

  return (
    <AuthContext.Provider value={ctxValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}