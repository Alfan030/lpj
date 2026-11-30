import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { normalizeRole, type CanonicalRole } from '@/lib/rbac';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getServerDb() {
  const admin = getAdminClient();
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function resolveActorRole(req: NextRequest): Promise<CanonicalRole | null> {
  const pinCookie = req.cookies.get('lpj_auth_session')?.value;
  if (pinCookie) {
    try {
      const parsed = JSON.parse(decodeURIComponent(pinCookie));
      if (parsed?.email) {
        return normalizeRole(parsed.role);
      }
    } catch {
      // Lanjut ke Supabase Auth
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

  const db = getServerDb();
  const { data: prof } = await db
    .from('user_profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (prof && prof.is_active === false) return null;
  return normalizeRole(prof?.role || user.app_metadata?.role || 'owner');
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const role = await resolveActorRole(req);
    if (!role) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }
    if (role === 'staff') {
      return NextResponse.json(
        { error: 'Akses ditolak: peran Staff tidak memiliki izin menghapus klien.' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const clientId = Number(id);
    if (!Number.isFinite(clientId) || clientId <= 0) {
      return NextResponse.json({ error: 'ID klien tidak valid.' }, { status: 400 });
    }

    const db = getServerDb();

    // Cek dokumen terkait HANYA yang benar-benar aktif (approved & tidak dihapus)
    const { data: activeDocs, error: checkErr } = await db
      .from('transaction_documents')
      .select('id, doc_number')
      .eq('client_id', clientId)
      .eq('approval_status', 'approved')
      .is('deleted_at', null)
      .limit(5);

    if (checkErr) {
      return NextResponse.json(
        { error: `Gagal memeriksa dokumen klien: ${checkErr.message}` },
        { status: 500 }
      );
    }

    if (activeDocs && activeDocs.length > 0) {
      const nums = activeDocs.map((d) => d.doc_number).filter(Boolean).join(', ');
      return NextResponse.json(
        {
          error: `Klien tidak dapat dihapus karena masih memiliki dokumen aktif (${nums}). Hapus dokumen terkait terlebih dahulu.`,
        },
        { status: 409 }
      );
    }

    // Lepaskan referensi client_id pada draft atau dokumen yang sudah soft-deleted
    const { error: unlinkErr } = await db
      .from('transaction_documents')
      .update({ client_id: null })
      .eq('client_id', clientId);

    if (unlinkErr) {
      return NextResponse.json(
        { error: `Gagal melepaskan referensi draft/arsip klien: ${unlinkErr.message}` },
        { status: 500 }
      );
    }

    // Bersihkan referensi tabel legacy `documents` bila tidak ada dokumen aktif (ON DELETE RESTRICT)
    const { data: legacyDocs } = await db
      .from('documents')
      .select('id')
      .eq('client_id', clientId);

    if (legacyDocs && legacyDocs.length > 0) {
      // Hapus baris legacy documents yang tidak lagi punya transaction_documents aktif
      const { error: delLegacyErr } = await db
        .from('documents')
        .delete()
        .eq('client_id', clientId);
      if (delLegacyErr) {
        return NextResponse.json(
          { error: `Gagal membersihkan referensi dokumen lama klien: ${delLegacyErr.message}` },
          { status: 409 }
        );
      }
    }

    const { error: delErr } = await db.from('clients').delete().eq('id', clientId);
    if (delErr) {
      return NextResponse.json(
        { error: `Gagal menghapus klien: ${delErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, id: clientId });
  } catch (err: any) {
    return NextResponse.json(
      { error: String(err?.message || 'Gagal menghapus klien.') },
      { status: 500 }
    );
  }
}
