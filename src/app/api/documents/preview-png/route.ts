import { NextResponse } from 'next/server';
import { createDocumentImageResponse } from '@/lib/documentRenderer';
import { supabaseBotDb } from '@/lib/telegramBotDb';

export async function GET(req: Request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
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

  return createDocumentImageResponse(doc);
}
