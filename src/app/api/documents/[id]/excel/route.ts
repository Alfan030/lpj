import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { generateOfficialExcelBytes } from '@/lib/unifiedExcelGenerator';
import {
  loadUnifiedPayloadById,
  toOfficialDocPayload,
  type UnifiedDocumentPayload,
} from '@/lib/unifiedPdfGenerator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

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

function buildExcelFilename(docNumber?: string): string {
  const safeNo = (docNumber || 'Dokumen')
    .trim()
    .replace(/[\/\\]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${safeNo}.xlsx`;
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
    const excelBytes = await generateOfficialExcelBytes(officialPayload);
    const filename = buildExcelFilename(payload.docNumber);

    return new Response(excelBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': XLSX_MIME,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('[DOC_EXCEL_GET_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat file Excel dokumen.') },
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
    const excelBytes = await generateOfficialExcelBytes(officialPayload);
    const filename = buildExcelFilename(payload.docNumber);

    return new Response(excelBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': XLSX_MIME,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('[DOC_EXCEL_POST_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat file Excel dokumen.') },
      { status: 500 }
    );
  }
}
