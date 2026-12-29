import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { setApiAccessToken } from '../api/client';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export function isAdminUser(user: User | null): boolean {
  if (!user) {
    return false;
  }
  const metadata = user.user_metadata as Record<string, unknown> | undefined;
  const role = metadata?.role;
  return typeof role === 'string' && role.toUpperCase() === 'ADMIN';
}

export function useAdminAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) {
        return;
      }
      setApiAccessToken(data.session?.access_token ?? null);
      setSession(data.session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setApiAccessToken(nextSession?.access_token ?? null);
      setSession(nextSession);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const sendMagicLink = async (email: string): Promise<string | null> => {
    if (!supabase) {
      return 'Supabase no está configurado en la webapp.';
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/admin`,
      },
    });
    return error ? error.message : null;
  };

  const signOut = async (): Promise<void> => {
    if (!supabase) {
      return;
    }
    await supabase.auth.signOut();
    setApiAccessToken(null);
  };

  return {
    configured: isSupabaseConfigured,
    loading,
    session,
    user: session?.user ?? null,
    sendMagicLink,
    signOut,
  };
}
