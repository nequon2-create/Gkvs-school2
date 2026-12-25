import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../config/supabase';
import { secureStorage } from '../utils/secureStorage';
import { clearAllUserDataCache, clearUserDataCache } from '../utils/localDataCache';
import { LoggedInUser, MobileAuthSession } from '../types';

const AUTH_STORAGE_KEY = 'school_app_user';
const ACCOUNTS_STORAGE_KEY = 'school_app_accounts';
const PROFILE_USER_KEY = 'gkvs_profile_user_v2';
const PROFILE_ACCOUNTS_KEY = 'gkvs_profile_accounts_v2';

function safeParseJson<T>(raw: string | null, fallback: T): T {
    if (!raw) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

function stripSession(user: LoggedInUser): LoggedInUser {
    const { session: _session, ...profileOnly } = user;
    return profileOnly;
}

async function persistProfileBackup(user: LoggedInUser | null, accounts: LoggedInUser[]): Promise<void> {
    try {
        if (user) {
            await AsyncStorage.setItem(PROFILE_USER_KEY, JSON.stringify(stripSession(user)));
        } else {
            await AsyncStorage.removeItem(PROFILE_USER_KEY);
        }

        if (accounts.length > 0) {
            await AsyncStorage.setItem(
                PROFILE_ACCOUNTS_KEY,
                JSON.stringify(accounts.map(stripSession))
            );
        } else {
            await AsyncStorage.removeItem(PROFILE_ACCOUNTS_KEY);
        }
    } catch {
        // Non-fatal backup write failure
    }
}

async function persistAuthState(user: LoggedInUser | null, accounts: LoggedInUser[]): Promise<void> {
    await persistProfileBackup(user, accounts);

    if (user) {
        await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    } else {
        await secureStorage.removeItem(AUTH_STORAGE_KEY);
    }

    if (accounts.length > 0) {
        await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    } else {
        await secureStorage.removeItem(ACCOUNTS_STORAGE_KEY);
    }
}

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
        // Ignore network/offline errors while keeping user logged in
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
            const currentAccounts = get().accounts;
            const existingIndex = currentAccounts.findIndex((a) => a.id === user.id);
            let updatedAccounts: LoggedInUser[];

            if (existingIndex >= 0) {
                updatedAccounts = [...currentAccounts];
                updatedAccounts[existingIndex] = user;
            } else {
                updatedAccounts = [...currentAccounts, user];
            }

            await persistAuthState(user, updatedAccounts);
            const latestSession = await syncSupabaseSession(user);
            const finalUser = latestSession ? { ...user, session: latestSession } : user;
            const finalAccounts = updatedAccounts.map((a) => (a.id === finalUser.id ? finalUser : a));
            if (latestSession && latestSession.refresh_token !== user.session?.refresh_token) {
                await persistAuthState(finalUser, finalAccounts);
            }
            set({ user: finalUser, accounts: finalAccounts });
        } else {
            await persistAuthState(null, get().accounts);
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

        await persistAuthState(newUser, updatedAccounts);
        const latestSession = await syncSupabaseSession(newUser);
        const finalUser = latestSession ? { ...newUser, session: latestSession } : newUser;
        const finalAccounts = updatedAccounts.map((a) => (a.id === finalUser.id ? finalUser : a));
        await persistAuthState(finalUser, finalAccounts);
        set({ user: finalUser, accounts: finalAccounts });
    },

    switchAccount: async (userId) => {
        const targetAccount = get().accounts.find((a) => a.id === userId);
        if (targetAccount) {
            const latestSession = await syncSupabaseSession(targetAccount);
            const finalTarget = latestSession ? { ...targetAccount, session: latestSession } : targetAccount;
            const updatedAccounts = get().accounts.map((a) => (a.id === finalTarget.id ? finalTarget : a));
            await persistAuthState(finalTarget, updatedAccounts);
            set({ user: finalTarget, accounts: updatedAccounts });
        }
    },

    removeAccount: async (userId) => {
        await clearUserDataCache(userId);
        const currentAccounts = get().accounts;
        const updatedAccounts = currentAccounts.filter((a) => a.id !== userId);

        const currentUser = get().user;
        if (currentUser?.id === userId) {
            const nextUser = updatedAccounts.length > 0 ? updatedAccounts[0] : null;
            await persistAuthState(nextUser, updatedAccounts);
            await syncSupabaseSession(nextUser);
            set({ user: nextUser, accounts: updatedAccounts });
        } else {
            await persistAuthState(currentUser, updatedAccounts);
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
        }

        if (modified) {
            await persistAuthState(updatedUser, updatedAccounts);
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

        await persistAuthState(updatedUser, updatedAccounts);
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
            const [storedUserRaw, storedAccountsRaw, profileUserRaw, profileAccountsRaw] = await Promise.all([
                secureStorage.getItem(AUTH_STORAGE_KEY).catch(() => null),
                secureStorage.getItem(ACCOUNTS_STORAGE_KEY).catch(() => null),
                AsyncStorage.getItem(PROFILE_USER_KEY).catch(() => null),
                AsyncStorage.getItem(PROFILE_ACCOUNTS_KEY).catch(() => null),
            ]);

            let userObj = safeParseJson<LoggedInUser | null>(storedUserRaw, null);
            let accountsArr = safeParseJson<LoggedInUser[]>(storedAccountsRaw, []);

            // Legacy migration from older AsyncStorage keys if secureStorage was empty
            if (!userObj) {
                const legacyUserRaw = await AsyncStorage.getItem(AUTH_STORAGE_KEY).catch(() => null);
                const legacyAccountsRaw = await AsyncStorage.getItem(ACCOUNTS_STORAGE_KEY).catch(() => null);
                const parsedLegacy = safeParseJson<LoggedInUser | null>(legacyUserRaw, null);
                if (parsedLegacy?.id) {
                    userObj = parsedLegacy;
                    const parsedLegacyAccounts = safeParseJson<LoggedInUser[]>(legacyAccountsRaw, []);
                    if (parsedLegacyAccounts.length > 0 && accountsArr.length === 0) {
                        accountsArr = parsedLegacyAccounts;
                    }
                    await persistAuthState(userObj, accountsArr);
                }
                await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => undefined);
                await AsyncStorage.removeItem(ACCOUNTS_STORAGE_KEY).catch(() => undefined);
            }

            // Resilient fallback to non-secret AsyncStorage profile backup so Android Keystore
            // hiccups or partial chunk issues never kick the user out to LoginScreen.
            const backupProfileUser = safeParseJson<LoggedInUser | null>(profileUserRaw, null);
            const backupProfileAccounts = safeParseJson<LoggedInUser[]>(profileAccountsRaw, []);

            if (!userObj && backupProfileUser?.id) {
                userObj = backupProfileUser;
            }
            if (accountsArr.length === 0 && backupProfileAccounts.length > 0) {
                accountsArr = backupProfileAccounts;
            }

            if (userObj && !accountsArr.some((a) => a.id === userObj!.id)) {
                accountsArr = [userObj, ...accountsArr];
            }

            if (userObj) {
                // Ensure backup mirrors exist even for existing users upgrading from v6 -> v7
                await persistProfileBackup(userObj, accountsArr);

                const syncedSession = await syncSupabaseSession(userObj);
                if (syncedSession && syncedSession.refresh_token !== userObj.session?.refresh_token) {
                    userObj = { ...userObj, session: syncedSession };
                    accountsArr = accountsArr.map((a) => (a.id === userObj!.id ? userObj! : a));
                    await persistAuthState(userObj, accountsArr);
                }
            }

            set({ user: userObj, accounts: accountsArr, isLoading: false });
        } catch {
            // Even on unexpected storage failure, attempt final profile recovery from AsyncStorage
            try {
                const profileUserRaw = await AsyncStorage.getItem(PROFILE_USER_KEY);
                const profileAccountsRaw = await AsyncStorage.getItem(PROFILE_ACCOUNTS_KEY);
                const recoveredUser = safeParseJson<LoggedInUser | null>(profileUserRaw, null);
                const recoveredAccounts = safeParseJson<LoggedInUser[]>(profileAccountsRaw, []);
                set({ user: recoveredUser, accounts: recoveredAccounts, isLoading: false });
            } catch {
                set({ user: null, accounts: [], isLoading: false });
            }
        }
    },

    logout: async () => {
        const currentUser = get().user;
        if (!currentUser) return;

        await clearUserDataCache(currentUser.id);
        const currentAccounts = get().accounts;
        const updatedAccounts = currentAccounts.filter((a) => a.id !== currentUser.id);

        if (updatedAccounts.length > 0) {
            const nextUser = updatedAccounts[0];
            await persistAuthState(nextUser, updatedAccounts);
            await syncSupabaseSession(nextUser);
            set({ user: nextUser, accounts: updatedAccounts });
        } else {
            await persistAuthState(null, []);
            await syncSupabaseSession(null);
            set({ user: null, accounts: [] });
        }
    },

    logoutAll: async () => {
        await clearAllUserDataCache();
        await persistAuthState(null, []);
        await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => undefined);
        await AsyncStorage.removeItem(ACCOUNTS_STORAGE_KEY).catch(() => undefined);
        await syncSupabaseSession(null);
        set({ user: null, accounts: [] });
    },
}));
