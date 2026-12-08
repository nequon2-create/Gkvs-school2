import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { secureStorage } from '../utils/secureStorage';
import { LoggedInUser } from '../types';

const AUTH_STORAGE_KEY = 'school_app_user';
const ACCOUNTS_STORAGE_KEY = 'school_app_accounts';

async function syncSupabaseSession(user: LoggedInUser | null) {
    try {
        if (user?.session?.access_token && user?.session?.refresh_token) {
            await supabase.auth.setSession({
                access_token: user.session.access_token,
                refresh_token: user.session.refresh_token,
            });
        } else if (!user) {
            await supabase.auth.signOut();
        }
    } catch {
        // Ignore network errors while hydrating offline session
    }
}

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
            await syncSupabaseSession(user);
            set({ user, accounts: updatedAccounts });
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
        await syncSupabaseSession(newUser);
        set({ user: newUser, accounts: updatedAccounts });
    },

    switchAccount: async (userId) => {
        const targetAccount = get().accounts.find((a) => a.id === userId);
        if (targetAccount) {
            await secureStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(targetAccount));
            await syncSupabaseSession(targetAccount);
            set({ user: targetAccount });
        }
    },

    removeAccount: async (userId) => {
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

            const userObj: LoggedInUser | null = storedUser ? JSON.parse(storedUser) : null;
            let accountsArr: LoggedInUser[] = storedAccounts ? JSON.parse(storedAccounts) : [];

            if (userObj && !accountsArr.some((a) => a.id === userObj.id)) {
                accountsArr = [userObj, ...accountsArr];
                await secureStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accountsArr));
            }

            if (userObj) {
                await syncSupabaseSession(userObj);
            }

            set({ user: userObj, accounts: accountsArr, isLoading: false });
        } catch {
            set({ user: null, accounts: [], isLoading: false });
        }
    },

    logout: async () => {
        const currentUser = get().user;
        if (!currentUser) return;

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
        await secureStorage.removeItem(AUTH_STORAGE_KEY);
        await secureStorage.removeItem(ACCOUNTS_STORAGE_KEY);
        await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
        await AsyncStorage.removeItem(ACCOUNTS_STORAGE_KEY);
        await syncSupabaseSession(null);
        set({ user: null, accounts: [] });
    },
}));
