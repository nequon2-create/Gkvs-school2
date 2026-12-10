import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { secureStorage } from '../utils/secureStorage';

export const SUPABASE_URL = 'https://qrvkwwxeevtcciuhipbg.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFydmt3d3hlZXZ0Y2NpdWhpcGJnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExMTExMDksImV4cCI6MjA4NjY4NzEwOX0.J0_S8cCn0xGKDJcdOYhC_VCALKRhqDvn97DNopSns2Q';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        storage: secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});

// Keep Supabase token auto-refresh aligned with React Native foreground/background lifecycle
if (Platform.OS !== 'web') {
    AppState.addEventListener('change', (state) => {
        if (state === 'active') {
            supabase.auth.startAutoRefresh();
        } else {
            supabase.auth.stopAutoRefresh();
        }
    });
}
