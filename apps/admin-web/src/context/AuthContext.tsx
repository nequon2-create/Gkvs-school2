import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearAllWebCache } from '../utils/webDataCache';
import type { Session } from '@supabase/supabase-js';

type UserRole = 'admin' | 'principal' | 'teacher' | 'parent' | 'student';

interface User {
    id: string;
    email: string;
    role: UserRole;
}

interface AuthContextType {
    user: User | null;
    session: Session | null;
    loading: boolean;
    signIn: (email: string, password: string) => Promise<void>;
    signUp: (email: string, password: string, fullName?: string) => Promise<void>;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);
    const signingInRef = useRef(false);

    useEffect(() => {
        // Use ONLY onAuthStateChange — do NOT call getSession() separately.
        // Calling both at the same time causes a Navigator Lock deadlock:
        // both try to acquire the same browser lock "sb-...-auth-token" simultaneously.
        // The INITIAL_SESSION event fires on mount with the current session (or null).
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
            setSession(session);

            if (event === 'INITIAL_SESSION') {
                if (session?.user) {
                    setTimeout(() => { void loadUserData(session.user.id); }, 0);
                } else {
                    setLoading(false);
                }
            } else if (event === 'SIGNED_IN') {
                if (session?.user && !signingInRef.current) {
                    setTimeout(() => { void loadUserData(session.user.id); }, 0);
                }
            } else if (event === 'SIGNED_OUT') {
                // Also fires when a refresh token is invalid/expired (400 error)
                setUser(null);
                setSession(null);
                setLoading(false);
            } else if (event === 'TOKEN_REFRESHED') {
                setSession(session);
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    const loadUserData = async (userId: string): Promise<User | null> => {
        try {
            const { data, error } = await supabase
                .from('users')
                .select('id, email, role')
                .eq('id', userId)
                .maybeSingle();

            if (error) throw error;
            if (!data) {
                setUser(null);
                return null;
            }
            setUser(data);
            return data;
        } catch (error) {
            console.error('Error loading user data:', error);
            setUser(null);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const signIn = async (email: string, password: string) => {
        signingInRef.current = true;
        try {
            setLoading(true);
            const { data, error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });

            if (error) throw error;
            if (!data.user) {
                throw new Error('Authentication did not return a user record.');
            }

            setSession(data.session ?? null);
            const loadedUser = await loadUserData(data.user.id);

            if (!loadedUser) {
                await supabase.auth.signOut().catch(() => undefined);
                throw new Error('Administrator profile not found for this email.');
            }

            if (loadedUser.role !== 'admin') {
                await supabase.auth.signOut().catch(() => undefined);
                setUser(null);
                throw new Error('This account does not have Administrator access. Please sign in with an admin email.');
            }
        } catch (error: any) {
            setLoading(false);
            console.error('Sign in error:', error);
            throw error;
        } finally {
            signingInRef.current = false;
        }
    };

    const signUp = async (_email: string, _password: string, _fullName: string = '') => {
        throw new Error('Public administrator registration is disabled. Contact a Nequon administrator.');
    };

    const signOut = async () => {
        clearAllWebCache();
        await supabase.auth.signOut();
        setUser(null);
        setSession(null);
    };

    const value = {
        user,
        session,
        loading,
        signIn,
        signUp,
        signOut,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
