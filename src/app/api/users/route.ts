import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase-admin';
import { normalizeRole, type CanonicalRole } from '@/lib/rbac';
import { newActivationToken, normalizePhone, normalizeTelegramUsername } from '@/lib/userIdentity';
import { toSmartTitleCase } from '@/lib/textFormat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveSessionUser(
  req: NextRequest
): Promise<{ id: string; role: CanonicalRole } | null> {
  const pinRaw = req.cookies.get('lpj_auth_session')?.value;
  if (pinRaw) {
    try {
      const parsed = JSON.parse(decodeURIComponent(pinRaw));
      if (parsed?.email) {
        return {
          id: String(parsed.id || 'owner-session'),
          role: normalizeRole(parsed.role),
        };
      }
    } catch {
      // Ignore malformed cookie
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return null;

  const sb = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll() {},
    },
  });
  const { data } = await sb.auth.getUser();
  const user = data?.user;
  if (!user) return null;

  const admin = getAdminClient();
  const reader = admin || sb;
  const { data: profile } = await reader
    .from('user_profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (profile && profile.is_active === false) return null;
  if (profile?.role) {
    return { id: user.id, role: normalizeRole(profile.role) };
  }

  const metaRole = user.app_metadata?.role;
  return { id: user.id, role: normalizeRole(metaRole || 'owner') };
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveSessionUser(req);
    if (!actor) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }
    if (actor.role !== 'owner') {
      return NextResponse.json(
        { error: 'Hanya Owner yang dapat menambahkan pengguna baru.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const fullName = toSmartTitleCase(String(body.fullName || '').trim());
    const rawIdentifier = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const role = normalizeRole(body.role);

    if (!fullName || !rawIdentifier || password.length < 6) {
      return NextResponse.json(
        { error: 'Nama lengkap, email/username, dan password minimal 6 karakter wajib diisi.' },
        { status: 400 }
      );
    }

    const email = rawIdentifier.includes('@') ? rawIdentifier : `${rawIdentifier}@lpj.co.id`;
    const telegramUsername = body.telegramUsername
      ? normalizeTelegramUsername(String(body.telegramUsername))
      : '';
    const phoneNumber = body.phoneNumber ? normalizePhone(String(body.phoneNumber)) : '';
    const rawChat = String(body.telegramChatId || '').trim();
    const telegramChatId = rawChat && /^\d+$/.test(rawChat) ? Number(rawChat) : null;

    const admin = getAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' },
        { status: 500 }
      );
    }

    let userId = crypto.randomUUID();
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role },
    });

    if (authErr) {
      const { data: listData } = await admin.auth.admin.listUsers({ perPage: 200 });
      const existingAuth = listData?.users?.find(
        (u) => (u.email || '').toLowerCase() === email
      );
      if (existingAuth) {
        userId = existingAuth.id;
        await admin.auth.admin.updateUserById(userId, {
          password,
          app_metadata: { role },
          user_metadata: { full_name: fullName },
        });
      } else {
        throw new Error(authErr.message);
      }
    } else if (authData?.user?.id) {
      userId = authData.user.id;
    }

    const activationToken = newActivationToken();
    const { error: profErr } = await admin.from('user_profiles').upsert(
      [
        {
          id: userId,
          email,
          full_name: fullName,
          role,
          is_active: true,
          telegram_chat_id: telegramChatId,
          telegram_username: telegramUsername || null,
          phone_number: phoneNumber || null,
          activation_token: activationToken,
        },
      ],
      { onConflict: 'email' }
    );
    if (profErr) throw new Error(profErr.message);

    try {
      const legacyRole = role === 'owner' ? 'admin' : 'finance';
      await admin
        .from('user_roles')
        .upsert([{ user_id: userId, role: legacyRole }], { onConflict: 'user_id' });
    } catch {
      // Abaikan bila tabel user_roles tidak dipakai
    }

    return NextResponse.json({
      ok: true,
      user: {
        id: userId,
        email,
        full_name: fullName,
        role,
        is_active: true,
        telegram_chat_id: telegramChatId,
        telegram_username: telegramUsername || null,
        phone_number: phoneNumber || null,
        created_at: new Date().toISOString(),
      },
      activationLink: `https://t.me/doklpj_bot?start=act_${activationToken}`,
    });
  } catch (err: any) {
    console.error('[USERS_POST_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat pengguna baru.') },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await resolveSessionUser(req);
    if (!actor) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }
    if (actor.role !== 'owner') {
      return NextResponse.json(
        { error: 'Hanya Owner yang dapat mengelola akun pengguna.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const userId = String(body.userId || '').trim();
    const action = String(body.action || '').trim();
    if (!userId || !action) {
      return NextResponse.json({ error: 'Parameter tidak lengkap.' }, { status: 400 });
    }

    const admin = getAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.' },
        { status: 500 }
      );
    }

    const { data: allProfiles } = await admin
      .from('user_profiles')
      .select('id, role, is_active');
    const activeOwners = (allProfiles || []).filter(
      (p: any) => normalizeRole(p.role) === 'owner' && p.is_active !== false
    );
    const target = (allProfiles || []).find((p: any) => p.id === userId);

    if (action === 'update_role') {
      const nextRole = normalizeRole(body.role);
      if (
        target &&
        normalizeRole(target.role) === 'owner' &&
        nextRole !== 'owner' &&
        activeOwners.length <= 1
      ) {
        return NextResponse.json(
          { error: 'Tidak dapat menurunkan peran Owner aktif terakhir (anti-lockout).' },
          { status: 400 }
        );
      }
      const { error } = await admin
        .from('user_profiles')
        .update({ role: nextRole })
        .eq('id', userId);
      if (error) throw new Error(error.message);

      try {
        await admin.auth.admin.updateUserById(userId, { app_metadata: { role: nextRole } });
      } catch {
        // Ignore if auth user is virtual
      }
      return NextResponse.json({ ok: true, role: nextRole });
    }

    if (action === 'toggle_active') {
      const nextActive = Boolean(body.isActive);
      if (
        !nextActive &&
        target &&
        normalizeRole(target.role) === 'owner' &&
        activeOwners.length <= 1
      ) {
        return NextResponse.json(
          { error: 'Tidak dapat menonaktifkan Owner aktif terakhir (anti-lockout).' },
          { status: 400 }
        );
      }
      const { error } = await admin
        .from('user_profiles')
        .update({ is_active: nextActive })
        .eq('id', userId);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, isActive: nextActive });
    }

    if (action === 'reset_password') {
      const newPassword = String(body.newPassword || '').trim();
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'Password baru minimal 6 karakter.' },
          { status: 400 }
        );
      }
      const { error } = await admin.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (err: any) {
    console.error('[USERS_PATCH_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal memperbarui pengguna.') },
      { status: 500 }
    );
  }
}
