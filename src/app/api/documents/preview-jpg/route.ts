import { NextResponse } from 'next/server';
import { renderPreviewPngBytes, type RenderDocPayload } from '@/lib/documentRenderer';
import { supabaseBotDb } from '@/lib/telegramBotDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function renderCompressedOrPng(
  doc: RenderDocPayload
): Promise<{ bytes: Uint8Array; contentType: 'image/jpeg' | 'image/png' }> {
  const pngBytes = await renderPreviewPngBytes(doc);
  try {
    const sharp = (await import('sharp')).default;
    const jpgBuffer = await sharp(pngBytes)
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 72, mozjpeg: true })
      .toBuffer();
    return { bytes: new Uint8Array(jpgBuffer), contentType: 'image/jpeg' };
  } catch (err) {
    console.error('[PREVIEW_JPG_SHARP_FALLBACK] sharp gagal dimuat/kompres, fallback ke PNG:', err);
    return { bytes: pngBytes, contentType: 'image/png' };
  }
}

export async function GET(req: Request) {
  try {
    const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const providedSecret = req.headers.get('x-internal-preview-secret');

    if (expectedSecret && providedSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const draftId = searchParams.get('draftId');
    if (!draftId) {
      return NextResponse.json({ error: 'draftId wajib disertakan' }, { status: 400 });
    }

    const doc = await supabaseBotDb.getDraftRenderPayload(draftId);
    if (!doc) {
      return NextResponse.json({ error: 'Draft tidak ditemukan' }, { status: 404 });
    }

    const { bytes, contentType } = await renderCompressedOrPng(doc);
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('[PREVIEW_JPG_GET_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat preview dokumen') },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const providedSecret = req.headers.get('x-internal-preview-secret');

    if (expectedSecret && providedSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const doc = (await req.json()) as RenderDocPayload;
    const { bytes, contentType } = await renderCompressedOrPng(doc);
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('[PREVIEW_JPG_POST_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal membuat preview dokumen') },
      { status: 500 }
    );
  }
}
