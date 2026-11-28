import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import {
  generateOfficialA4Pdf,
  loadUnifiedPayloadById,
  toOfficialDocPayload,
  type UnifiedDocumentPayload,
} from '@/lib/unifiedPdfGenerator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function isAuthorizedRequest(req: NextRequest): Promise<boolean> {
  const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const providedSecret = (req.headers.get('x-internal-preview-secret') || '').trim();
  if (expectedSecret && providedSecret === expectedSecret) {
    return true;
  }

  if (req.cookies.get('lpj_auth_session')?.value) {
    return true;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey) {
    const sb = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll() {},
      },
    });
    const { data } = await sb.auth.getClaims();
    if (data?.claims) return true;
  }

  return false;
}

function getStorageSupabase() {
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

function buildPdfFilename(payload: UnifiedDocumentPayload): string {
  const prefix =
    payload.docType === 'surat_jalan'
      ? 'SuratJalan'
      : payload.docType === 'penawaran'
      ? 'SuratPenawaran'
      : 'Invoice';
  const safeNo = (payload.docNumber || 'Dokumen').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${prefix}-${safeNo}.pdf`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAuthorizedRequest(req))) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }

    const { id } = await context.params;
    const payload = await loadUnifiedPayloadById(id);
    if (!payload) {
      return NextResponse.json({ error: 'Dokumen tidak ditemukan.' }, { status: 404 });
    }

    const officialPayload = await toOfficialDocPayload(payload);
    const pdfBytes = await generateOfficialA4Pdf(officialPayload);
    const filename = buildPdfFilename(payload);
    const { searchParams } = new URL(req.url);

    // Jika diminta ?archive=1, unggah otomatis ke bucket arsip-pdf & perbarui file_url dokumen
    if (searchParams.get('archive') === '1' && /^\d+$/.test(id)) {
      try {
        const sb = getStorageSupabase();
        const storageName = `${filename.replace(/\.pdf$/i, '')}-${Date.now()}.pdf`;
        const { error: upErr } = await sb.storage
          .from('arsip-pdf')
          .upload(storageName, pdfBytes, { contentType: 'application/pdf', upsert: true });

        if (!upErr) {
          const { data: pub } = sb.storage.from('arsip-pdf').getPublicUrl(storageName);
          if (pub?.publicUrl) {
            await sb
              .from('documents')
              .update({ file_url: pub.publicUrl })
              .eq('id', Number(id));
          }
        }
      } catch (archErr) {
        console.error('[PDF_ARCHIVE_WARN] Gagal mengunggah salinan arsip PDF:', archErr);
      }
    }

    const disposition = searchParams.get('inline') === '1' ? 'inline' : 'attachment';
    return new Response(pdfBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${disposition}; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (err: any) {
    console.error('[DOC_PDF_GET_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat PDF dokumen.') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedRequest(req))) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }

    const payload = (await req.json()) as UnifiedDocumentPayload;
    if (!payload || !payload.docType || !Array.isArray(payload.items)) {
      return NextResponse.json({ error: 'Payload dokumen tidak lengkap.' }, { status: 400 });
    }

    const officialPayload = await toOfficialDocPayload(payload);
    const pdfBytes = await generateOfficialA4Pdf(officialPayload);
    const filename = buildPdfFilename(payload);

    return new Response(pdfBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (err: any) {
    console.error('[DOC_PDF_POST_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat PDF dokumen.') },
      { status: 500 }
    );
  }
}
