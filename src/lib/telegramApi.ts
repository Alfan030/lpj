export interface InlineButton {
  text: string;
  callback_data: string;
}

function getApiBase(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN || '';
  return `https://api.telegram.org/bot${token}`;
}

export function verifyWebhookSecret(headerSecret: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  // Jika TELEGRAM_WEBHOOK_SECRET diset di environment, wajib cocok dengan header dari Telegram.
  if (!expected) return true;
  return headerSecret === expected;
}

export async function sendMessage(
  chatId: number,
  text: string,
  inlineKeyboard?: InlineButton[][]
): Promise<void> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
  };
  if (inlineKeyboard) {
    payload.reply_markup = { inline_keyboard: inlineKeyboard };
  }
  const res = await fetch(`${getApiBase()}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error('Telegram sendMessage error:', await res.text());
  }
}

export async function sendPreviewPng(
  chatId: number,
  pngBuffer: Uint8Array,
  filename: string,
  caption: string,
  inlineKeyboard: InlineButton[][]
): Promise<void> {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('reply_markup', JSON.stringify({ inline_keyboard: inlineKeyboard }));
  const arrayBuffer = pngBuffer.buffer.slice(
    pngBuffer.byteOffset,
    pngBuffer.byteOffset + pngBuffer.byteLength
  ) as ArrayBuffer;
  form.append('photo', new Blob([arrayBuffer], { type: 'image/png' }), filename);

  const res = await fetch(`${getApiBase()}/sendPhoto`, { method: 'POST', body: form });
  if (!res.ok) {
    console.error('Telegram sendPhoto error:', await res.text());
  }
}

export async function sendApprovedPdf(
  chatId: number,
  pdfBuffer: Uint8Array,
  filename: string,
  caption: string
): Promise<void> {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const arrayBuffer = pdfBuffer.buffer.slice(
    pdfBuffer.byteOffset,
    pdfBuffer.byteOffset + pdfBuffer.byteLength
  ) as ArrayBuffer;
  form.append('document', new Blob([arrayBuffer], { type: 'application/pdf' }), filename);

  const res = await fetch(`${getApiBase()}/sendDocument`, { method: 'POST', body: form });
  if (!res.ok) {
    console.error('Telegram sendDocument error:', await res.text());
  }
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  await fetch(`${getApiBase()}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  });
}
