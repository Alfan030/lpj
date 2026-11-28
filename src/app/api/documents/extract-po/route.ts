import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { extractPurchaseOrderFromBytes, MAX_PO_FILE_BYTES } from '@/lib/poExtractor';
import { supabaseBotDb } from '@/lib/telegramBotDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function isWebAuthorized(req: NextRequest): Promise<boolean> {
  if (req.cookies.get('lpj_auth_session')?.value) return true;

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

export async function POST(req: NextRequest) {
  try {
    if (!(await isWebAuthorized(req))) {
      return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'Berkas PO wajib dilampirkan.' }, { status: 400 });
    }

    if (file.size > MAX_PO_FILE_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran berkas PO maksimal 4 MB.' },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const model = await supabaseBotDb.getAiModel();

    const extracted = await extractPurchaseOrderFromBytes({
      bytes,
      mimeType: file.type || 'application/octet-stream',
      filename: file.name,
      model,
    });

    return NextResponse.json({ ok: true, data: extracted }, { status: 200 });
  } catch (err: any) {
    console.error('[EXTRACT_PO_API_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membaca berkas Purchase Order.') },
      { status: 500 }
    );
  }
}
