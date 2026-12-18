// Small shared hooks.
import { useCallback } from 'react';
import { router } from 'expo-router';
import { useAuth } from './context/AuthContext';
import { toast } from './components/motion';

/**
 * AI features need an account (the server protects its Claude budget).
 * Returns a guard: call it before an AI action; it returns false and sends
 * guests to sign-up instead.
 */
export function useRequireAccount() {
  const { signedIn } = useAuth();
  return useCallback(() => {
    if (signedIn) return true;
    toast('Create a free account to use AI', { description: 'Your saved jobs come with you.' });
    router.push('/signup');
    return false;
  }, [signedIn]);
}
