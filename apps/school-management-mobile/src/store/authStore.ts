import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../config/supabase';
import { secureStorage } from '../utils/secureStorage';
import { clearAllUserDataCache, clearUserDataCache } from '../utils/localDataCache';
import { LoggedInUser, MobileAuthSession } from '../types';

const AUTH_STORAGE_KEY = 'school_app_user';
const ACCOUNTS_STORAGE_KEY = 'school_app_accounts';

function expectedAuthEmail(user: LoggedInUser): string {
    const prefix = user.role === 'teacher' ? 'teacher' : 'student';
    return `${prefix}_${user.id}@mobile.gkvs.internal`.toLowerCase();
}

function isSessionForUser(session: Session | null | undefined, user: LoggedInUser | null | undefined): boolean {
    if (!session?.user?.email || !user?.id) return false;
    return session.user.email.toLowerCase() === expectedAuthEmail(user);
}

function toMobileSession(session: Session | null | undefined): MobileAuthSession | undefined {
    if (!session?.access_token || !session?.refresh_token) return undefined;
    return {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
    };
}

/**
 * Synchronize Supabase auth with `user`, preserving any already-rotated live refresh token
 * stored by `supabase-js` instead of overwriting it with stale tokens from `user.session`.
 */
async function syncSupabaseSession(user: LoggedInUser | null): Promise<MobileAuthSession | undefined> {
    try {
        if (!user) {
            await supabase.auth.signOut().catch(() => undefined);
            return undefined;
        }

        const { data: currentData } = await supabase.auth.getSession();
        const liveSession = currentData?.session;

        if (isSessionForUser(liveSession, user) && liveSession) {
            const nowSec = Math.floor(Date.now() / 1000);
            const expiresAt = liveSession.expires_at ?? 0;
            if (expiresAt > 0 && expiresAt - nowSec < 60) {
                const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }));
                if (refreshed?.session && isSessionForUser(refreshed.session, user)) {
                    return toMobileSession(refreshed.session);
                }
            }
            return toMobileSession(liveSession);
        }

        if (user.session?.access_token && user.session?.refresh_token) {
            const { data: setData, error } = await supabase.auth.setSession({
                access_token: user.session.access_token,
                refresh_token: user.session.refresh_token,
            });
            if (!error && setData?.session) {
                return toMobileSession(setData.session);
            }
        }
    } catch {
        // Ignore network errors while hydrating offline session
    }
    return user?.session;
}

let authSubscriptionRegistered = false;

interface AuthState {
    user: LoggedInUser | null;
    accounts: LoggedInUser[];
    isLoading: boolean;
    setUser: (user: LoggedInUser | null) => Promise<void>;
    addAccount: (user: LoggedInUser) => Promise<void>;
    switchAccount: (userId: string) => Promise<void>;
    removeAccount: (userId: string) => Promise<void>;
    updateAccountPhoto: (userId: string, photoUrl: string) => Promise<void>;
    syncUserSession: (updates: Partial<LoggedInUser>) => Promise<void>;
    loadUser: () => Promise<void>;
    logout: () => Promise<void>;
    logoutAll: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
    user: null,
    accounts: [],
    isLoading: true,

    setUser: async (user) => {
        if (user) {
            await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));

            // Manage accounts list
            const currentAccounts = get().accounts;
            const existingIndex = currentAccounts.findIndex((a) => a.id === user.id);
            let updatedAccounts: LoggedInUser[];

            if (existingIndex >= 0) {
                updatedAccounts = [...currentAccounts];
                updatedAccounts[existingIndex] = user;
            } else {
                updatedAccounts = [...currentAccounts, user];
            }

            await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
            const latestSession = await syncSupabaseSession(user);
            const finalUser = latestSession ? { ...user, session: latestSession } : user;
            const finalAccounts = updatedAccounts.map((a) => (a.id === finalUser.id ? finalUser : a));
            if (latestSession && latestSession.refresh_token !== user.session?.refresh_token) {
                await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(finalUser));
                await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(finalAccounts));
            }
            set({ user: finalUser, accounts: finalAccounts });
        } else {
            await secureStorage.removeItem(AUTH_STORAGE_KEY);
            await syncSupabaseSession(null);
            set({ user: null });
        }
    },

    addAccount: async (newUser) => {
        const currentAccounts = get().accounts;
        const existingIndex = currentAccounts.findIndex((a) => a.id === newUser.id);
        let updatedAccounts: LoggedInUser[];

        if (existingIndex >= 0) {
            updatedAccounts = [...currentAccounts];
            updatedAccounts[existingIndex] = newUser;
        } else {
            updatedAccounts = [...currentAccounts, newUser];
        }

        await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(newUser));
        await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
        const latestSession = await syncSupabaseSession(newUser);
        const finalUser = latestSession ? { ...newUser, session: latestSession } : newUser;
        const finalAccounts = updatedAccounts.map((a) => (a.id === finalUser.id ? finalUser : a));
        set({ user: finalUser, accounts: finalAccounts });
    },

    switchAccount: async (userId) => {
        const targetAccount = get().accounts.find((a) => a.id === userId);
        if (targetAccount) {
            const latestSession = await syncSupabaseSession(targetAccount);
            const finalTarget = latestSession ? { ...targetAccount, session: latestSession } : targetAccount;
            const updatedAccounts = get().accounts.map((a) => (a.id === finalTarget.id ? finalTarget : a));
            await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(finalTarget));
            await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
            set({ user: finalTarget, accounts: updatedAccounts });
        }
    },

    removeAccount: async (userId) => {
        await clearUserDataCache(userId);
        const currentAccounts = get().accounts;
        const updatedAccounts = currentAccounts.filter((a) => a.id !== userId);
        await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));

        const currentUser = get().user;
        if (currentUser?.id === userId) {
            const nextUser = updatedAccounts.length > 0 ? updatedAccounts[0] : null;
            if (nextUser) {
                await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextUser));
                await syncSupabaseSession(nextUser);
            } else {
                await secureStorage.removeItem(AUTH_STORAGE_KEY);
                await syncSupabaseSession(null);
            }
            set({ user: nextUser, accounts: updatedAccounts });
        } else {
            set({ accounts: updatedAccounts });
        }
    },

    updateAccountPhoto: async (userId, photoUrl) => {
        if (!userId || !photoUrl) return;
        const currentAccounts = get().accounts;
        let modified = false;

        const updatedAccounts = currentAccounts.map((acc) => {
            if (acc.id === userId && acc.photo_url !== photoUrl) {
                modified = true;
                return { ...acc, photo_url: photoUrl };
            }
            return acc;
        });

        const currentUser = get().user;
        let updatedUser = currentUser;
        if (currentUser?.id === userId && currentUser.photo_url !== photoUrl) {
            modified = true;
            updatedUser = { ...currentUser, photo_url: photoUrl };
            await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedUser));
        }

        if (modified) {
            await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
            set({ user: updatedUser, accounts: updatedAccounts });
        }
    },

    syncUserSession: async (updates) => {
        const currentUser = get().user;
        if (!currentUser) return;

        const hasDiff = (Object.keys(updates) as (keyof LoggedInUser)[]).some(
            (key) => updates[key] !== undefined && currentUser[key] !== updates[key]
        );
        if (!hasDiff) return;

        const updatedUser: LoggedInUser = { ...currentUser, ...updates };
        const updatedAccounts = get().accounts.map((acc) =>
            acc.id === currentUser.id ? { ...acc, ...updates } : acc
        );

        await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedUser));
        await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
        set({ user: updatedUser, accounts: updatedAccounts });
    },

    loadUser: async () => {
        if (!authSubscriptionRegistered) {
            authSubscriptionRegistered = true;
            supabase.auth.onAuthStateChange((event, session) => {
                if ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && session?.access_token && session?.refresh_token) {
                    const emailLower = session.user?.email?.toLowerCase();
                    if (!emailLower) return;

                    const freshTokens: MobileAuthSession = {
                        access_token: session.access_token,
                        refresh_token: session.refresh_token,
                    };

                    const state = get();
                    let accountsChanged = false;
                    const updatedAccounts = state.accounts.map((acc) => {
                        if (expectedAuthEmail(acc) === emailLower && acc.session?.refresh_token !== freshTokens.refresh_token) {
                            accountsChanged = true;
                            return { ...acc, session: freshTokens };
                        }
                        return acc;
                    });

                    let updatedUser = state.user;
                    let userChanged = false;
                    if (state.user && expectedAuthEmail(state.user) === emailLower && state.user.session?.refresh_token !== freshTokens.refresh_token) {
                        updatedUser = { ...state.user, session: freshTokens };
                        userChanged = true;
                    }

                    if (userChanged || accountsChanged) {
                        set({ user: updatedUser, accounts: updatedAccounts });
                        if (userChanged && updatedUser) {
                            void secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedUser));
                        }
                        if (accountsChanged) {
                            void secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));
                        }
                    }
                }
            });
        }

        try {
            let storedUser = await secureStorage.getItem(AUTH_STORAGE_KEY);
            let storedAccounts = await secureStorage.getItem(ACCOUNTS_STORAGE_KEY);

            // One-time cleanup/migration of legacy plaintext AsyncStorage keys
            if (!storedUser) {
                const legacyUser = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
                const legacyAccounts = await AsyncStorage.getItem(ACCOUNTS_STORAGE_KEY);
                if (legacyUser) {
                    const parsedLegacy: LoggedInUser = JSON.parse(legacyUser);
                    // Only carry forward if it already has a session token; otherwise require clean re-login under hardened RLS
                    if (parsedLegacy?.session?.access_token) {
                        storedUser = legacyUser;
                        storedAccounts = legacyAccounts;
                        await secureStorage.setItem(AUTH_STORAGE_KEY, legacyUser);
                        if (legacyAccounts) {
                            await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, legacyAccounts);
                        }
                    }
                    await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
                    await AsyncStorage.removeItem(ACCOUNTS_STORAGE_KEY);
                }
            }

            let userObj: LoggedInUser | null = storedUser ? JSON.parse(storedUser) : null;
            let accountsArr: LoggedInUser[] = storedAccounts ? JSON.parse(storedAccounts) : [];

            if (userObj && !accountsArr.some((a) => a.id === userObj!.id)) {
                accountsArr = [userObj, ...accountsArr];
                await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accountsArr));
            }

            if (userObj) {
                const syncedSession = await syncSupabaseSession(userObj);
                if (syncedSession && syncedSession.refresh_token !== userObj.session?.refresh_token) {
                    userObj = { ...userObj, session: syncedSession };
                    accountsArr = accountsArr.map((a) => (a.id === userObj!.id ? userObj! : a));
                    await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(userObj));
                    await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accountsArr));
                }
            }

            set({ user: userObj, accounts: accountsArr, isLoading: false });
        } catch {
            set({ user: null, accounts: [], isLoading: false });
        }
    },

    logout: async () => {
        const currentUser = get().user;
        if (!currentUser) return;

        await clearUserDataCache(currentUser.id);
        const currentAccounts = get().accounts;
        const updatedAccounts = currentAccounts.filter((a) => a.id !== currentUser.id);

        await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updatedAccounts));

        if (updatedAccounts.length > 0) {
            const nextUser = updatedAccounts[0];
            await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextUser));
            await syncSupabaseSession(nextUser);
            set({ user: nextUser, accounts: updatedAccounts });
        } else {
            await secureStorage.removeItem(AUTH_STORAGE_KEY);
            await secureStorage.removeItem(ACCOUNTS_STORAGE_KEY);
            await syncSupabaseSession(null);
            set({ user: null, accounts: [] });
        }
    },

    logoutAll: async () => {
        await clearAllUserDataCache();
        await secureStorage.removeItem(AUTH_STORAGE_KEY);
        await secureStorage.removeItem(ACCOUNTS_STORAGE_KEY);
        await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
        await AsyncStorage.removeItem(ACCOUNTS_STORAGE_KEY);
        await syncSupabaseSession(null);
        set({ user: null, accounts: [] });
    },
}));
