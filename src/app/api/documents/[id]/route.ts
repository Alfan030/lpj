import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { toUpperCode } from '@/lib/textFormat';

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

async function resolveCallerRole(req: NextRequest): Promise<'owner' | 'finance' | 'staff' | null> {
  const pinCookie = req.cookies.get('lpj_auth_session')?.value;
  if (pinCookie) {
    try {
      const parsed = JSON.parse(decodeURIComponent(pinCookie));
      const r = String(parsed?.role || '').toLowerCase();
      if (r === 'owner' || r === 'admin') return 'owner';
      if (r === 'finance') return 'finance';
      if (r === 'staff') return 'staff';
    } catch {
      // Lanjut cek sesi Supabase
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) return null;

  const sbAuth = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll() {},
    },
  });

  const { data } = await sbAuth.auth.getClaims();
  const sub = data?.claims?.sub;
  const email = data?.claims?.email;
  if (!sub) return null;

  const db = getServerDb();
  if (email) {
    const { data: prof } = await db
      .from('user_profiles')
      .select('role, is_active')
      .ilike('email', String(email))
      .maybeSingle();
    if (prof && prof.is_active !== false) {
      if (prof.role === 'owner' || prof.role === 'admin') return 'owner';
      if (prof.role === 'finance') return 'finance';
      return 'staff';
    }
  }

  const { data: legacyRole } = await db
    .from('user_roles')
    .select('role')
    .eq('user_id', sub)
    .maybeSingle();
  if (legacyRole?.role === 'admin') return 'owner';
  if (legacyRole?.role === 'finance') return 'finance';

  return 'owner';
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const role = await resolveCallerRole(req);
    if (!role) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }
    if (role !== 'owner' && role !== 'finance') {
      return NextResponse.json(
        { error: 'Hanya Owner atau Finance yang diizinkan mengubah Nomor Surat.' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: 'ID dokumen tidak valid.' }, { status: 400 });
    }

    const body = await req.json();
    const newDocNumber = toUpperCode(String(body?.docNumber ?? body?.nomor_internal ?? ''));
    if (!newDocNumber) {
      return NextResponse.json({ error: 'Nomor surat tidak boleh kosong.' }, { status: 400 });
    }

    const db = getServerDb();

    const { data: currentDoc, error: findErr } = await db
      .from('documents')
      .select('id, nomor_internal')
      .eq('id', numericId)
      .maybeSingle();

    if (findErr || !currentDoc) {
      return NextResponse.json({ error: 'Dokumen tidak ditemukan.' }, { status: 404 });
    }

    const oldDocNumber = String(currentDoc.nomor_internal || '').trim();
    if (oldDocNumber.toUpperCase() === newDocNumber) {
      return NextResponse.json({ ok: true, docNumber: newDocNumber });
    }

    // Cek duplikat nomor surat aktif di tabel documents
    const { data: dupWeb } = await db
      .from('documents')
      .select('id, deleted_at')
      .ilike('nomor_internal', newDocNumber)
      .neq('id', numericId);

    const activeDupWeb = (dupWeb || []).some((d: any) => !d.deleted_at);
    if (activeDupWeb) {
      return NextResponse.json(
        { error: `Nomor surat ${newDocNumber} sudah dipakai oleh dokumen lain.` },
        { status: 409 }
      );
    }

    // Cek duplikat di transaction_documents
    try {
      const { data: dupTx } = await db
        .from('transaction_documents')
        .select('id, web_document_id, deleted_at')
        .ilike('doc_number', newDocNumber);
      const conflictTx = (dupTx || []).some(
        (t: any) => !t.deleted_at && Number(t.web_document_id) !== numericId
      );
      if (conflictTx) {
        return NextResponse.json(
          { error: `Nomor surat ${newDocNumber} sudah terdaftar di transaksi lain.` },
          { status: 409 }
        );
      }
    } catch {
      // Abaikan jika tabel belum tersedia
    }

    // 1. Update documents & hapus cache file_url lama
    const { error: upErr } = await db
      .from('documents')
      .update({ nomor_internal: newDocNumber, file_url: null })
      .eq('id', numericId);

    if (upErr) {
      return NextResponse.json(
        { error: `Gagal memperbarui nomor surat: ${upErr.message}` },
        { status: 500 }
      );
    }

    // 2. Sinkronkan ke transaction_documents & kosongkan pdf_url lama
    try {
      await db
        .from('transaction_documents')
        .update({
          doc_number: newDocNumber,
          pdf_url: '',
          updated_at: new Date().toISOString(),
        })
        .eq('web_document_id', numericId);

      if (oldDocNumber) {
        await db
          .from('transaction_documents')
          .update({
            doc_number: newDocNumber,
            pdf_url: '',
            updated_at: new Date().toISOString(),
          })
          .eq('doc_number', oldDocNumber);
      }
    } catch {
      // Abaikan bila tabel belum ada
    }

    // 3. Sinkronkan ke journal_entries.reference_no & journals.keterangan terkait
    if (oldDocNumber) {
      try {
        await db
          .from('journal_entries')
          .update({ reference_no: newDocNumber })
          .eq('reference_no', oldDocNumber);
      } catch {
        // Abaikan jika tabel journal_entries tidak dipakai langsung
      }

      try {
        const { data: linkedJournals } = await db
          .from('journals')
          .select('id, keterangan')
          .ilike('keterangan', `%${oldDocNumber}%`);
        for (const j of linkedJournals || []) {
          const updatedDesc = String(j.keterangan || '').split(oldDocNumber).join(newDocNumber);
          await db.from('journals').update({ keterangan: updatedDesc }).eq('id', j.id);
        }
      } catch {
        // Abaikan
      }
    }

    return NextResponse.json({ ok: true, docNumber: newDocNumber }, { status: 200 });
  } catch (err: any) {
    console.error('[PATCH_DOC_NUMBER_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal memperbarui nomor surat.') },
      { status: 500 }
    );
  }
}
