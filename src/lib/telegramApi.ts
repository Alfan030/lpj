export interface InlineButton {
  text: string;
  callback_data: string;
}

function getApiBase(): string | null {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    console.error('Telegram API error: TELEGRAM_BOT_TOKEN belum dikonfigurasi di environment.');
    return null;
  }
  return `https://api.telegram.org/bot${token}`;
}

export function verifyWebhookSecret(headerSecret: string | null): boolean {
  const expected = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  // Jika TELEGRAM_WEBHOOK_SECRET kosong, lewati pengecekan secret.
  if (!expected) return true;
  const matched = headerSecret === expected;
  if (!matched) {
    console.error('Telegram webhook secret mismatch: header tidak cocok dengan TELEGRAM_WEBHOOK_SECRET.');
  }
  return matched;
}

export async function sendMessage(
  chatId: number,
  text: string,
  inlineKeyboard?: InlineButton[][],
  replyMarkup?: Record<string, unknown>
): Promise<void> {
  const base = getApiBase();
  if (!base) return;

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
  };
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  } else if (inlineKeyboard) {
    payload.reply_markup = { inline_keyboard: inlineKeyboard };
  }

  try {
    const res = await fetch(`${base}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error(`Telegram sendMessage failed (${res.status}):`, await res.text());
    }
  } catch (err) {
    console.error('Telegram sendMessage fetch error:', err);
  }
}

export async function sendChatAction(chatId: number, action: 'typing' | 'upload_photo' | 'upload_document' = 'typing'): Promise<void> {
  const base = getApiBase();
  if (!base) return;
  try {
    const res = await fetch(`${base}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action }),
    });
    if (!res.ok) {
      console.error(`Telegram sendChatAction failed (${res.status}):`, await res.text());
    }
  } catch (err) {
    console.error('Telegram sendChatAction fetch error:', err);
  }
}

/** Mengembalikan true bila Telegram menerima foto, supaya pemanggil bisa jatuh ke ringkasan teks. */
export async function sendPreviewImage(
  chatId: number,
  pngBuffer: Uint8Array,
  filename: string,
  mime: string,
  caption: string,
  inlineKeyboard: InlineButton[][]
): Promise<boolean> {
  const base = getApiBase();
  if (!base) return false;

  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('reply_markup', JSON.stringify({ inline_keyboard: inlineKeyboard }));
  const arrayBuffer = pngBuffer.buffer.slice(
    pngBuffer.byteOffset,
    pngBuffer.byteOffset + pngBuffer.byteLength
  ) as ArrayBuffer;
  form.append('photo', new Blob([arrayBuffer], { type: mime }), filename);

  try {
    const res = await fetch(`${base}/sendPhoto`, { method: 'POST', body: form });
    if (!res.ok) {
      console.error(`Telegram sendPhoto failed (${res.status}):`, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('Telegram sendPhoto fetch error:', err);
    return false;
  }
}

export async function sendApprovedPdf(
  chatId: number,
  pdfBuffer: Uint8Array,
  filename: string,
  caption: string
): Promise<boolean> {
  const base = getApiBase();
  if (!base) return false;

  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const arrayBuffer = pdfBuffer.buffer.slice(
    pdfBuffer.byteOffset,
    pdfBuffer.byteOffset + pdfBuffer.byteLength
  ) as ArrayBuffer;
  form.append('document', new Blob([arrayBuffer], { type: 'application/pdf' }), filename);

  try {
    const res = await fetch(`${base}/sendDocument`, { method: 'POST', body: form });
    if (!res.ok) {
      console.error(`Telegram sendDocument failed (${res.status}):`, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('Telegram sendDocument fetch error:', err);
    return false;
  }
}

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function sendApprovedExcel(
  chatId: number,
  excelBuffer: Uint8Array,
  filename: string,
  caption: string
): Promise<boolean> {
  const base = getApiBase();
  if (!base) return false;

  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const arrayBuffer = excelBuffer.buffer.slice(
    excelBuffer.byteOffset,
    excelBuffer.byteOffset + excelBuffer.byteLength
  ) as ArrayBuffer;
  form.append('document', new Blob([arrayBuffer], { type: XLSX_MIME }), filename);

  try {
    const res = await fetch(`${base}/sendDocument`, { method: 'POST', body: form });
    if (!res.ok) {
      console.error(`Telegram sendExcel failed (${res.status}):`, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('Telegram sendExcel fetch error:', err);
    return false;
  }
}

const MAX_VOICE_BYTES = 4 * 1024 * 1024; // 4 MB

export async function downloadTelegramFileBytes(
  fileId: string,
  mimeHint?: string,
  filenameHint?: string
): Promise<{ bytes: Uint8Array; mimeType: string; filename: string }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN belum dikonfigurasi.');
  }

  const metaRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
  );
  if (!metaRes.ok) {
    throw new Error(`Gagal mengambil info file Telegram (${metaRes.status}).`);
  }

  const metaJson: any = await metaRes.json();
  const filePath: string | undefined = metaJson?.result?.file_path;
  const fileSize: number = Number(metaJson?.result?.file_size || 0);

  if (!filePath) {
    throw new Error('File path lampiran tidak ditemukan dari Telegram.');
  }
  if (fileSize > MAX_VOICE_BYTES) {
    throw new Error('Ukuran lampiran melebihi batas maksimal 4 MB.');
  }

  const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!fileRes.ok) {
    throw new Error(`Gagal mengunduh lampiran (${fileRes.status}).`);
  }

  const ab = await fileRes.arrayBuffer();
  if (ab.byteLength > MAX_VOICE_BYTES) {
    throw new Error('Ukuran lampiran melebihi batas maksimal 4 MB.');
  }

  const filename = filenameHint || filePath.split('/').pop() || 'attachment';
  const lower = filename.toLowerCase();
  let mimeType = (mimeHint || '').trim();
  if (!mimeType || mimeType === 'application/octet-stream') {
    if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
    else if (lower.endsWith('.xlsx')) mimeType = XLSX_MIME;
    else if (lower.endsWith('.xls')) mimeType = 'application/vnd.ms-excel';
    else if (lower.endsWith('.csv')) mimeType = 'text/csv';
    else if (lower.endsWith('.png')) mimeType = 'image/png';
    else if (lower.endsWith('.webp')) mimeType = 'image/webp';
    else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (lower.endsWith('.mp3')) mimeType = 'audio/mpeg';
    else if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) mimeType = 'audio/mp4';
    else if (lower.endsWith('.wav')) mimeType = 'audio/wav';
    else mimeType = 'audio/ogg';
  }

  return {
    bytes: new Uint8Array(ab),
    mimeType,
    filename,
  };
}

export async function downloadTelegramFileAsBase64(
  fileId: string,
  mimeHint?: string
): Promise<{ base64: string; mimeType: string }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN belum dikonfigurasi.');
  }

  const metaRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
  );
  if (!metaRes.ok) {
    throw new Error(`Gagal mengambil info file Telegram (${metaRes.status}).`);
  }

  const metaJson: any = await metaRes.json();
  const filePath: string | undefined = metaJson?.result?.file_path;
  const fileSize: number = Number(metaJson?.result?.file_size || 0);

  if (!filePath) {
    throw new Error('File path voice note tidak ditemukan dari Telegram.');
  }
  if (fileSize > MAX_VOICE_BYTES) {
    throw new Error('Ukuran voice note melebihi batas maksimal 4 MB.');
  }

  const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!fileRes.ok) {
    throw new Error(`Gagal mengunduh voice note (${fileRes.status}).`);
  }

  const ab = await fileRes.arrayBuffer();
  if (ab.byteLength > MAX_VOICE_BYTES) {
    throw new Error('Ukuran voice note melebihi batas maksimal 4 MB.');
  }

  const lowerPath = filePath.toLowerCase();
  let mimeType = (mimeHint || '').trim();
  if (!mimeType || mimeType === 'application/octet-stream') {
    if (lowerPath.endsWith('.mp3')) mimeType = 'audio/mpeg';
    else if (lowerPath.endsWith('.m4a') || lowerPath.endsWith('.mp4')) mimeType = 'audio/mp4';
    else if (lowerPath.endsWith('.wav')) mimeType = 'audio/wav';
    else mimeType = 'audio/ogg';
  }

  return {
    base64: Buffer.from(ab).toString('base64'),
    mimeType,
  };
}

export async function syncBotMenuCommands(chatId?: number, role?: string): Promise<void> {
  const base = getApiBase();
  if (!base) return;

  const baseCommands = [
    { command: 'menu', description: 'Menu utama LontarERP' },
    { command: 'model', description: 'Pilih model AI Gemini' },
  ];

  const ownerCommands = [
    ...baseCommands,
    { command: 'tambahuser', description: 'Tambah user / owner baru' },
  ];

  try {
    // 1. Scope default hanya 2 menu (/menu & /model)
    await fetch(`${base}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: baseCommands,
        scope: { type: 'default' },
      }),
    });

    // 2. Scope chat spesifik per role
    if (chatId) {
      const normalizedRole = String(role || '').toLowerCase();
      await fetch(`${base}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: normalizedRole === 'owner' ? ownerCommands : baseCommands,
          scope: { type: 'chat', chat_id: chatId },
        }),
      });
    }
  } catch (err) {
    console.error('Telegram syncBotMenuCommands error:', err);
  }
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  const base = getApiBase();
  if (!base) return;

  try {
    const res = await fetch(`${base}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
    });
    if (!res.ok) {
      console.error(`Telegram answerCallbackQuery failed (${res.status}):`, await res.text());
    }
  } catch (err) {
    console.error('Telegram answerCallbackQuery fetch error:', err);
  }
}
