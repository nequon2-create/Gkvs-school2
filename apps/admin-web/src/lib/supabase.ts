import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://qrvkwwxeevtcciuhipbg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFydmt3d3hlZXZ0Y2NpdWhpcGJnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExMTExMDksImV4cCI6MjA4NjY4NzEwOX0.J0_S8cCn0xGKDJcdOYhC_VCALKRhqDvn97DNopSns2Q';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
    },
});
