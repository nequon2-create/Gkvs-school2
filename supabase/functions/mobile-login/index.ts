import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

async function deriveAuthSecret(serviceRoleKey: string, recordId: string): Promise<string> {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(serviceRoleKey),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`gkvs-mobile:${recordId}`));
    const bytes = new Uint8Array(sig);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

        if (!supabaseUrl || !serviceRoleKey || !anonKey) {
            return new Response(JSON.stringify({ error: 'Server auth configuration missing.' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        const { role, loginId, password } = await req.json();
        const normalizedRole = role === 'teacher' ? 'teacher' : role === 'parent' ? 'parent' : 'student';

        if (!loginId || !password) {
            return new Response(JSON.stringify({ error: 'Login ID and password are required.' }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false },
        });

        const { data: profile, error: credErr } = await supabaseAdmin.rpc('verify_mobile_credentials', {
            p_role: normalizedRole,
            p_login_id: String(loginId).trim(),
            p_password: String(password),
        });

        if (credErr || !profile) {
            return new Response(JSON.stringify({ error: 'Invalid Login ID or Password.' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        const table = normalizedRole === 'teacher' ? 'teachers' : 'students';
        const userRole = normalizedRole === 'teacher' ? 'teacher' : 'student';
        const syntheticEmail = `${table === 'teachers' ? 'teacher' : 'student'}_${profile.id}@mobile.gkvs.internal`;
        const derivedSecret = await deriveAuthSecret(serviceRoleKey, profile.id);

        let authUserId: string | null = profile.user_id ?? null;

        if (!authUserId) {
            const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
                email: syntheticEmail,
                password: derivedSecret,
                email_confirm: true,
                user_metadata: {
                    full_name: profile.full_name,
                    school_role: userRole,
                },
            });

            if (created?.user) {
                authUserId = created.user.id;
            } else if (createErr) {
                // If email already exists in auth.users, look it up via public.users
                const { data: existingUser } = await supabaseAdmin
                    .from('users')
                    .select('id')
                    .eq('email', syntheticEmail)
                    .maybeSingle();

                if (existingUser?.id) {
                    authUserId = existingUser.id;
                } else {
                    const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
                    const found = listData?.users?.find((u) => u.email === syntheticEmail);
                    authUserId = found?.id ?? null;
                }
            }

            if (authUserId) {
                await supabaseAdmin.from(table).update({ user_id: authUserId }).eq('id', profile.id);
            }
        }

        if (!authUserId) {
            return new Response(JSON.stringify({ error: 'Unable to link user authentication record.' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        await supabaseAdmin
            .from('users')
            .upsert(
                {
                    id: authUserId,
                    email: syntheticEmail,
                    role: userRole,
                    full_name: profile.full_name,
                },
                { onConflict: 'id' }
            );

        const supabaseClient = createClient(supabaseUrl, anonKey, {
            auth: { autoRefreshToken: false, persistSession: false },
        });

        // Sign in directly FIRST so we preserve existing active sessions on other devices.
        // Only run updateUserById (which revokes prior sessions in GoTrue) if sign-in fails
        // (e.g. first-time migration or unconfirmed email).
        let { data: signInData, error: signInErr } = await supabaseClient.auth.signInWithPassword({
            email: syntheticEmail,
            password: derivedSecret,
        });

        if (signInErr || !signInData.session) {
            await supabaseAdmin.auth.admin.updateUserById(authUserId, {
                password: derivedSecret,
                email_confirm: true,
            });

            const retryRes = await supabaseClient.auth.signInWithPassword({
                email: syntheticEmail,
                password: derivedSecret,
            });
            signInData = retryRes.data;
            signInErr = retryRes.error;
        }

        if (signInErr || !signInData.session) {
            return new Response(JSON.stringify({ error: signInErr?.message || 'Failed to issue session.' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        }

        const { user_id: _ignored, ...safeProfile } = profile;

        return new Response(
            JSON.stringify({
                user: safeProfile,
                session: {
                    access_token: signInData.session.access_token,
                    refresh_token: signInData.session.refresh_token,
                },
            }),
            {
                status: 200,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
        );
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unexpected login error';
        return new Response(JSON.stringify({ error: message }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }
});
