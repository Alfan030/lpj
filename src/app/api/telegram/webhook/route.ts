import {
  answerCallbackQuery,
  sendApprovedPdf,
  sendMessage,
  sendPreviewPng,
  verifyWebhookSecret,
} from '@/lib/telegramApi';
import {
  generateApprovedPdfBytes,
  renderPreviewPngBytes,
} from '@/lib/documentRenderer';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { supabaseBotDb, type BotDbAdapter } from '@/lib/telegramBotDb';

const fmtRp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

export function createTelegramWebhookHandler(db: BotDbAdapter) {
  return async function POST(req: Request): Promise<Response> {
    if (!verifyWebhookSecret(req.headers.get('x-telegram-bot-api-secret-token'))) {
      return new Response('Unauthorized', { status: 401 });
    }

    try {
      const update = await req.json();
      const message = update.message;
      const callback = update.callback_query;

      const chatId: number | undefined = message?.chat?.id ?? callback?.message?.chat?.id;
      if (!chatId) return Response.json({ ok: true });

      const rawText: string = (message?.text || '').trim();
      const firstToken = rawText.split(/\s+/)[0]?.toLowerCase() || '';
      const normalizedCommand = firstToken.split('@')[0];

      // 1. Proses /start SEBELUM pengecekan whitelist Chat ID agar pengguna langsung mendapatkan Chat ID
      if (normalizedCommand === '/start') {
        const existingUser = await db.findUserByChatId(chatId);
        if (existingUser) {
          await db.upsertSession(chatId, existingUser.id, 'idle', 'start', {});
          await sendMessage(
            chatId,
            `👋 Halo <b>${existingUser.fullName}</b>!\nChat ID Anda: <code>${chatId}</code> (Peran: <b>${existingUser.role.toUpperCase()}</b>).`
          );
          await showMainMenu(chatId, existingUser.fullName);
        } else {
          await sendMessage(
            chatId,
            `👋 Selamat datang di <b>ERP LPJ Bot (@doklpj_bot)</b>!\n\n🆔 Chat ID Telegram Anda:\n<code>${chatId}</code>\n\nAkun ini belum terhubung ke LontarERP:\n• <b>Owner:</b> ketik <code>/claim [PIN_OWNER]</code> untuk aktivasi langsung.\n• <b>Finance / Staff:</b> berikan Chat ID di atas ke Owner untuk didaftarkan di menu <b>Pengaturan Pengguna (/pengaturan-pengguna)</b>.`
          );
        }
        return Response.json({ ok: true });
      }

      // 2. Proses /claim <PIN> SEBELUM pengecekan whitelist Chat ID
      if (normalizedCommand === '/claim') {
        const suppliedPin = rawText.slice(firstToken.length).trim();
        if (!suppliedPin) {
          await sendMessage(
            chatId,
            `ℹ️ Sertakan PIN Otorisasi Owner.\nContoh: <code>/claim 369369</code>\n\nChat ID Anda: <code>${chatId}</code>`
          );
          return Response.json({ ok: true });
        }
        const senderName =
          [message?.from?.first_name, message?.from?.last_name].filter(Boolean).join(' ') ||
          message?.from?.username ||
          'Owner LontarERP';
        const claimed = await db.claimOwnerByPin(chatId, senderName, suppliedPin);
        if (claimed) {
          await sendMessage(
            chatId,
            `✅ <b>Otorisasi Berhasil!</b>\nChat ID <code>${chatId}</code> kini terdaftar sebagai <b>Owner</b> (${claimed.fullName}).`
          );
          await showMainMenu(chatId, claimed.fullName);
        } else {
          await sendMessage(chatId, '⛔ PIN Otorisasi Owner tidak valid.');
        }
        return Response.json({ ok: true });
      }

      // 3. Verifikasi Whitelist Chat ID & RBAC
      const user = await db.findUserByChatId(chatId);
      if (!user) {
        await sendMessage(
          chatId,
          `⛔ <b>Akses Ditolak.</b>\nChat ID Anda: <code>${chatId}</code> belum terdaftar di LontarERP.\n\n• Daftarkan ID ini melalui menu <b>Kelola Akun (/pengaturan-pengguna)</b> di web, atau\n• Khusus Owner: ketik <code>/claim [PIN_OWNER]</code> untuk mengaktifkan akses langsung.`
        );
        return Response.json({ ok: true });
      }

      // Tangani Tombol Inline Keyboard (Callback Query)
      if (callback) {
        const data: string = callback.data || '';
        await answerCallbackQuery(callback.id);

        if (data === 'menu:main') {
          await showMainMenu(chatId, user.fullName);
          return Response.json({ ok: true });
        }

        if (data.startsWith('create:')) {
          const docType = data.split(':')[1] as 'invoice' | 'surat_jalan' | 'penawaran';
          await db.upsertSession(chatId, user.id, `create_${docType}`, 'await_client', {
            docType,
            items: [],
          });
          await sendMessage(
            chatId,
            `📝 <b>Buat ${docType.replace('_', ' ').toUpperCase()}</b>\n\nMasukkan <b>Nama Perusahaan / Klien</b>:`
          );
          return Response.json({ ok: true });
        }

        if (data === 'menu:unpaid') {
          await handleUnpaidQuery(db, chatId);
          return Response.json({ ok: true });
        }

        if (data === 'menu:delete') {
          if (user.role === 'staff') {
            await sendMessage(
              chatId,
              '⛔ Hanya peran <b>Owner</b> atau <b>Finance</b> yang dapat menghapus dokumen.'
            );
            return Response.json({ ok: true });
          }
          await db.upsertSession(chatId, user.id, 'delete_doc', 'await_doc_number', {});
          await sendMessage(
            chatId,
            '🗑️ Masukkan <b>Nomor Dokumen</b> yang ingin dihapus (contoh: <code>INV/LPJ/XI/0001</code>):'
          );
          return Response.json({ ok: true });
        }

        // Approve Draft -> Simpan Permanen ke Web & Kirim PDF
        if (data.startsWith('approve:')) {
          const draftId = data.split(':')[1];
          let approvedDoc = await db.getDraftRenderPayload(draftId);
          if (!approvedDoc) {
            const session = await db.getSession(chatId);
            if (session?.draft_payload?.renderPayload) {
              approvedDoc = session.draft_payload.renderPayload;
            }
          }
          const finalDoc = await db.approveDocument(draftId);
          const pdfBytes = await generateApprovedPdfBytes(finalDoc || approvedDoc!);
          await db.attachApprovedPdfUrl(draftId, pdfBytes);
          await db.upsertSession(chatId, user.id, 'idle', 'start', {});
          await sendApprovedPdf(
            chatId,
            pdfBytes,
            `${finalDoc.docNumber.replace(/\//g, '-')}.pdf`,
            `✅ <b>Dokumen Disetujui & Tersinkronisasi ke Web!</b>\nNo: <code>${finalDoc.docNumber}</code>\nKlien: ${finalDoc.clientName}\nTotal: <b>${fmtRp(finalDoc.grandTotal)}</b>`
          );
          return Response.json({ ok: true });
        }

        // Konfirmasi Delete Tahap 2
        if (data.startsWith('confirm_del:')) {
          if (user.role === 'staff') {
            await sendMessage(chatId, '⛔ Tidak memiliki izin menghapus dokumen.');
            return Response.json({ ok: true });
          }
          const docNumber = data.replace('confirm_del:', '');
          const deleted = await db.softDeleteDocument(docNumber, user.id);
          await db.upsertSession(chatId, user.id, 'idle', 'start', {});
          await sendMessage(
            chatId,
            deleted
              ? `🗑️ Dokumen <code>${deleted.docNumber}</code> berhasil dihapus (soft-delete) dan disinkronkan dengan web.`
              : `⚠️ Dokumen <code>${docNumber}</code> tidak ditemukan atau sudah dihapus.`
          );
          return Response.json({ ok: true });
        }

        if (data === 'cancel') {
          await db.upsertSession(chatId, user.id, 'idle', 'start', {});
          await sendMessage(chatId, '❌ Proses dibatalkan. Ketik /menu untuk kembali ke menu utama.');
          return Response.json({ ok: true });
        }
      }

      // Tangani Pesan Teks & Perintah Slash
      if (!rawText) return Response.json({ ok: true });

      if (rawText === '/start' || rawText === '/menu') {
        await db.upsertSession(chatId, user.id, 'idle', 'start', {});
        await showMainMenu(chatId, user.fullName);
        return Response.json({ ok: true });
      }

      if (rawText.startsWith('/unpaid')) {
        const keyword = rawText.replace('/unpaid', '').trim();
        await handleUnpaidQuery(db, chatId, keyword || undefined);
        return Response.json({ ok: true });
      }

      // Jalankan State Machine Sesi (Create / Delete)
      const session = await db.getSession(chatId);
      if (!session || session.current_flow === 'idle') {
        await showMainMenu(chatId, user.fullName);
        return Response.json({ ok: true });
      }

      if (session.current_flow === 'delete_doc' && session.step === 'await_doc_number') {
        await sendMessage(
          chatId,
          `⚠️ Yakin ingin menghapus dokumen <code>${rawText}</code>? Dokumen akan hilang dari daftar aktif web.`,
          [
            [
              { text: '✅ Ya, Hapus Dokumen', callback_data: `confirm_del:${rawText}` },
              { text: '❌ Batal', callback_data: 'cancel' },
            ],
          ]
        );
        return Response.json({ ok: true });
      }

      if (session.current_flow.startsWith('create_')) {
        const payload = session.draft_payload || {};

        if (session.step === 'await_client') {
          payload.clientName = rawText;
          await db.upsertSession(chatId, user.id, session.current_flow, 'await_items', payload);
          const isSj = payload.docType === 'surat_jalan';
          await sendMessage(
            chatId,
            isSj
              ? `Klien: <b>${rawText}</b>\n\nKirim rincian barang dikirim per baris:\n<code>Nama Barang | Qty</code>\n\nContoh:\n<code>Plat Baja 5mm | 10\nPipa Besi | 5</code>`
              : `Klien: <b>${rawText}</b>\n\nKirim rincian barang/jasa per baris:\n<code>Nama Barang | Qty | Harga Satuan</code>\n\nContoh:\n<code>Kertas A4 | 10 | 55000\nTinta Printer | 2 | 120000</code>`
          );
          return Response.json({ ok: true });
        }

        if (session.step === 'await_items') {
          const items = rawText
            .split('\n')
            .map((line) => line.split('|').map((s) => s.trim()))
            .filter((parts) => parts.length >= 2 && parts[0].length > 0)
            .map(([description, qtyStr, priceStr]) => ({
              description,
              qty: Math.max(1, Number(qtyStr) || 1),
              unitPrice: Math.max(0, Number((priceStr || '0').replace(/[^\d]/g, '')) || 0),
            }));

          if (items.length === 0) {
            await sendMessage(
              chatId,
              '⚠️ Format item belum sesuai. Gunakan: <code>Nama Barang | Qty | Harga</code>'
            );
            return Response.json({ ok: true });
          }

          const company = await db.getCompanySettings();
          const calc = calculateInvoice({ items, isPkp: company.isPkp });

          const draft = await db.createDraftDocument({
            docType: payload.docType,
            clientName: payload.clientName,
            items,
            ...calc,
            createdBy: user.id,
            sourceChannel: 'telegram',
            approvalStatus: 'draft_telegram',
          });

          await db.upsertSession(chatId, user.id, session.current_flow, 'await_approval', {
            ...payload,
            draftId: draft.id,
            renderPayload: draft.renderPayload,
          });

          const previewBytes = await renderPreviewPngBytes(draft.renderPayload);

          await sendPreviewPng(
            chatId,
            previewBytes,
            `PREVIEW_${draft.docNumber.replace(/\//g, '-')}.png`,
            `🖼️ <b>Preview Dokumen (Draft)</b>\nNo: <code>${draft.docNumber}</code>\nKlien: ${payload.clientName}\nTotal: <b>${fmtRp(draft.renderPayload.grandTotal)}</b>\n\n<i>Dokumen baru masuk ke web &amp; dibuatkan PDF setelah Anda menekan Approve.</i>`,
            [
              [{ text: '✅ Approve, Simpan ke Web & Kirim PDF', callback_data: `approve:${draft.id}` }],
              [{ text: '🗑️ Batalkan Draft', callback_data: 'cancel' }],
            ]
          );
          return Response.json({ ok: true });
        }
      }

      return Response.json({ ok: true });
    } catch (err: any) {
      console.error('Telegram Webhook Error:', err);
      return Response.json({ ok: true });
    }
  };
}

async function showMainMenu(chatId: number, fullName: string) {
  await sendMessage(
    chatId,
    `👋 Halo <b>${fullName}</b> - Menu Transaksi <b>LontarERP</b>:\n\nTip: ketik <code>/unpaid [No. Invoice / Nama PT]</code> untuk cek tagihan belum bayar secara spesifik.`,
    [
      [
        { text: '➕ Buat Invoice', callback_data: 'create:invoice' },
        { text: '🚚 Surat Jalan', callback_data: 'create:surat_jalan' },
      ],
      [{ text: '📄 Surat Penawaran', callback_data: 'create:penawaran' }],
      [{ text: '💰 Cek Invoice Belum Bayar', callback_data: 'menu:unpaid' }],
      [{ text: '🗑️ Hapus Dokumen Transaksi', callback_data: 'menu:delete' }],
    ]
  );
}

async function handleUnpaidQuery(db: BotDbAdapter, chatId: number, keyword?: string) {
  const rows = await db.queryUnpaidInvoices(keyword);
  if (rows.length === 0) {
    await sendMessage(
      chatId,
      keyword
        ? `✅ Tidak ada invoice belum terbayar yang cocok dengan pencarian <code>${keyword}</code>.`
        : '✅ Semua invoice sudah lunas!'
    );
    return;
  }

  const totalOutstanding = rows.reduce((sum, r) => sum + Number(r.outstanding_amount || 0), 0);
  const lines = rows.slice(0, 20).map(
    (r, i) =>
      `${i + 1}. <code>${r.doc_number}</code> - <b>${r.client_name}</b>\n    Sisa: <b>${fmtRp(r.outstanding_amount)}</b> (${r.doc_date})`
  );

  const header = keyword
    ? `💰 <b>Invoice Belum Terbayar (Filter: ${keyword})</b>`
    : '💰 <b>Daftar Seluruh Invoice Belum Terbayar</b>';

  await sendMessage(
    chatId,
    `${header}\n\n${lines.join('\n')}\n\n📊 <b>Total Piutang (${rows.length} invoice): ${fmtRp(totalOutstanding)}</b>`
  );
}

export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    service: 'telegram-webhook',
    configured: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
  });
}

export const POST = createTelegramWebhookHandler(supabaseBotDb);
