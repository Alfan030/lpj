import {
  answerCallbackQuery,
  downloadTelegramFileAsBase64,
  downloadTelegramFileBytes,
  sendApprovedExcel,
  sendApprovedPdf,
  sendChatAction,
  sendMessage,
  sendPreviewImage,
  syncBotMenuCommands,
  verifyWebhookSecret,
  type InlineButton,
} from '@/lib/telegramApi';
import type { RenderDocPayload } from '@/lib/documentRenderer';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { supabaseBotDb, type BotDbAdapter, type BotDbUser } from '@/lib/telegramBotDb';
import {
  parseUserIntent,
  AiNotConfiguredError,
  type AiIntent,
  type AudioInput,
  type ChatTurn,
  type UnitPriceAdjustment,
} from '@/lib/telegramAiParser';
import { AI_MODELS, DEFAULT_AI_MODEL, aiModelLabel, isValidAiModel } from '@/lib/aiModels';
import { normalizePhone, normalizeTelegramUsername } from '@/lib/userIdentity';
import { toSmartTitleCase, toUpperCode, formatItemDescription } from '@/lib/textFormat';
import { getAdminClient } from '@/lib/supabase-admin';
import { lookupClientByName } from '@/lib/clientLookup';
import { terbilangRupiah } from '@/lib/terbilang';
import { executeOwnerTool, isOwnerEligible, runOwnerAiAgent } from '@/lib/ownerAiAgent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const fmtRp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

type DocType = 'invoice' | 'surat_jalan' | 'penawaran';

const FINANCE_INTENTS = new Set<AiIntent>([
  'record_payment',
  'record_cash_tx',
  'create_fixed_asset',
  'record_purchase',
  'update_product_price',
  'check_unpaid',
]);

const FISCAL_GROUP_LABEL: Record<string, string> = {
  kelompok_1: 'Kelompok 1 (4 th)',
  kelompok_2: 'Kelompok 2 (8 th)',
  kelompok_3: 'Kelompok 3 (16 th)',
  kelompok_4: 'Kelompok 4 (20 th)',
  bangunan_permanen: 'Bangunan Permanen',
  bangunan_non_permanen: 'Bangunan Non Permanen',
};

export function createTelegramWebhookHandler(db: BotDbAdapter) {
  return async function POST(req: Request): Promise<Response> {
    let chatId: number | undefined;

    try {
      if (!verifyWebhookSecret(req.headers.get('x-telegram-bot-api-secret-token'))) {
        return new Response('Unauthorized', { status: 401 });
      }

      const requestOrigin = new URL(req.url).origin;
      const update = await req.json();
      const message = update.message;
      const callback = update.callback_query;

      chatId = message?.chat?.id ?? callback?.message?.chat?.id;
      if (!chatId) return Response.json({ ok: true }, { status: 200 });

      const rawText: string = (message?.text || message?.caption || '').trim();
      const voiceMedia = message?.voice || message?.audio;
      const photoList = Array.isArray(message?.photo) ? message.photo : null;
      const bestPhoto = photoList && photoList.length > 0 ? photoList[photoList.length - 1] : null;
      const docMedia = message?.document || null;
      const poAttachment = bestPhoto || docMedia;

      const firstToken = rawText.split(/\s+/)[0]?.toLowerCase() || '';
      const normalizedCommand = firstToken.startsWith('/') ? firstToken.split('@')[0] : '';

      if (rawText || voiceMedia || poAttachment) await sendChatAction(chatId, 'typing');

      // 1. /start (dan /start act_<token>) diproses SEBELUM pengecekan whitelist
      if (normalizedCommand === '/start') {
        const startParam = rawText.slice(firstToken.length).trim();
        const actToken = startParam.startsWith('act_') ? startParam.slice(4).trim() : undefined;
        let existingUser = await db.findUserByChatId(chatId);

        if (!existingUser) {
          const activated = await db.activateUserByTokenOrUsername(
            chatId,
            actToken,
            message?.from?.username
          );
          if (activated) {
            existingUser = activated;
            await syncBotMenuCommands(chatId, existingUser.role);
            await db.upsertSession(chatId, existingUser.id, 'idle', 'start', {});
            await sendMessage(
              chatId,
              `✅ <b>Akun Berhasil Diaktifkan!</b>\nSelamat datang <b>${esc(existingUser.fullName)}</b> (Peran: <b>${existingUser.role.toUpperCase()}</b>).`
            );
            await showMainMenu(chatId, existingUser.fullName, existingUser.role);
            return Response.json({ ok: true });
          }
        }

        if (existingUser) {
          await syncBotMenuCommands(chatId, existingUser.role);
          await db.upsertSession(chatId, existingUser.id, 'idle', 'start', {});
          await sendMessage(
            chatId,
            `👋 Halo <b>${esc(existingUser.fullName)}</b> (${existingUser.role.toUpperCase()})! Mode <b>AI LontarERP</b> sudah aktif.\n\nLangsung kirim perintah teks bebas, voice note, atau lampirkan file PO (PDF/JPG/Excel) untuk membuat Invoice, Surat Jalan, Penawaran, cek harga barang, atau catat transaksi.`,
            [[{ text: '📋 Buka Menu Cepat', callback_data: 'menu:open' }]]
          );
        } else {
          await sendMessage(
            chatId,
            `👋 Selamat datang di <b>ERP LPJ Bot (@doklpj_bot)</b>!\n\n🆔 Chat ID Telegram Anda:\n<code>${chatId}</code>\n\nAkun ini belum terhubung ke LontarERP:\n• Jika Anda didaftarkan menggunakan <b>Nomor HP</b>, tekan tombol di bawah untuk verifikasi.\n• Jika Anda <b>Owner pertama</b>, ketik <code>/claim [PIN_OWNER]</code>.`,
            undefined,
            {
              keyboard: [[{ text: '📱 Verifikasi Nomor HP Saya', request_contact: true }]],
              resize_keyboard: true,
              one_time_keyboard: true,
            }
          );
        }
        return Response.json({ ok: true });
      }

      // Tangani verifikasi kontak (request_contact)
      if (message?.contact?.phone_number) {
        const activated = await db.activateUserByPhone(chatId, message.contact.phone_number);
        if (activated) {
          await db.upsertSession(chatId, activated.id, 'idle', 'start', {});
          await sendMessage(
            chatId,
            `✅ <b>Nomor HP Terverifikasi!</b>\nSelamat datang <b>${esc(activated.fullName)}</b> (Peran: <b>${activated.role.toUpperCase()}</b>).`,
            undefined,
            { remove_keyboard: true }
          );
          await showMainMenu(chatId, activated.fullName, activated.role);
        } else {
          await sendMessage(
            chatId,
            '⛔ Nomor HP Anda belum terdaftar di LontarERP. Hubungi Owner untuk mendaftarkan nomor HP Anda.'
          );
        }
        return Response.json({ ok: true });
      }

      // 2. /claim <PIN> diproses SEBELUM whitelist, namun dikunci jika sudah ada Owner aktif
      if (normalizedCommand === '/claim') {
        const alreadyHasOwner = await db.hasActiveOwner();
        if (alreadyHasOwner) {
          await sendMessage(
            chatId,
            '🔒 Perintah <code>/claim</code> sudah dikunci karena sudah ada Owner aktif. Penambahan Owner baru hanya dapat dilakukan oleh Owner aktif melalui menu <b>Tambah User Baru</b>.'
          );
          return Response.json({ ok: true });
        }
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
            `✅ <b>Otorisasi Berhasil!</b>\nChat ID <code>${chatId}</code> kini terdaftar sebagai <b>Owner</b> (${esc(claimed.fullName)}).`
          );
          await showMainMenu(chatId, claimed.fullName, claimed.role);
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

      // Tombol Inline Keyboard (Callback Query)
      if (callback) {
        const data: string = callback.data || '';
        await answerCallbackQuery(callback.id);

        if (data === 'menu:main') {
          await showMainMenu(chatId, user.fullName, user.role);
          return Response.json({ ok: true });
        }

        if (data === 'owner_confirm:yes' || data === 'owner_confirm:no') {
          if (user.role !== 'owner') {
            await sendMessage(chatId, '⛔ Hanya <b>Owner</b> yang dapat mengonfirmasi aksi ini.');
            return Response.json({ ok: true });
          }
          const session = await db.getSession(chatId);
          const pending = session?.draft_payload?.pendingOwnerConfirm;
          await db.upsertSession(chatId, user.id, 'idle', 'start', {
            chatHistory: session?.draft_payload?.chatHistory || [],
            lastApprovedDocId: session?.draft_payload?.lastApprovedDocId,
          });
          if (data === 'owner_confirm:no' || !pending?.toolName) {
            await sendMessage(chatId, '❌ Aksi dibatalkan.');
            return Response.json({ ok: true });
          }
          const exec = await executeOwnerTool(pending.toolName, pending.args || {}, {
            actor: { id: user.id, fullName: user.fullName, role: user.role, isActive: true },
            channel: 'telegram',
            skipConfirmationCheck: true,
          });
          await sendMessage(
            chatId,
            exec.ok
              ? `✅ <b>Aksi berhasil dijalankan.</b>\n<code>${esc(JSON.stringify(exec.data))}</code>`
              : `❌ <b>Gagal:</b> ${esc(exec.data?.error || 'Terjadi kesalahan.')}`
          );
          return Response.json({ ok: true });
        }

        if (data === 'menu:add_user') {
          if (user.role !== 'owner') {
            await sendMessage(chatId, '⛔ Hanya <b>Owner</b> yang dapat menambahkan user baru.');
            return Response.json({ ok: true });
          }
          await db.upsertSession(chatId, user.id, 'add_user', 'await_identity', {});
          await sendMessage(
            chatId,
            '👥 <b>Tambah User Baru</b>\n\nKirim format:\n<code>Nama Lengkap | @username atau No. HP</code>\n\nContoh:\n<code>Budi Santoso | @budi_lpj</code>\n<code>Rina | 081234567890</code>'
          );
          return Response.json({ ok: true });
        }

        if (data.startsWith('user_role:')) {
          if (user.role !== 'owner') {
            await sendMessage(chatId, '⛔ Hanya <b>Owner</b> yang dapat memilih peran user.');
            return Response.json({ ok: true });
          }
          const selectedRole = data.slice('user_role:'.length) as 'owner' | 'finance' | 'staff';
          const session = await db.getSession(chatId);
          const pending = session?.draft_payload?.data || session?.draft_payload;
          if (!pending?.fullName) {
            await sendMessage(chatId, '⚠️ Sesi tambah user kedaluwarsa. Silakan ulangi.');
            return Response.json({ ok: true });
          }
          const updatedUser = { ...pending, role: selectedRole };
          await askUserConfirmation(db, chatId, user, updatedUser);
          return Response.json({ ok: true });
        }

        if (data.startsWith('model:')) {
          if (user.role !== 'owner') {
            await sendMessage(chatId, '⛔ Hanya peran <b>Owner</b> yang dapat mengganti model AI.');
            return Response.json({ ok: true });
          }
          const modelId = data.slice('model:'.length);
          if (!isValidAiModel(modelId)) {
            await sendMessage(chatId, '⚠️ Model AI tidak dikenali.');
            return Response.json({ ok: true });
          }
          await db.setAiModel(modelId);
          await sendMessage(
            chatId,
            `✅ Model AI aktif diganti ke <b>${esc(aiModelLabel(modelId))}</b> (<code>${modelId}</code>). Pengaturan ini juga tampil di menu Pengaturan web.`
          );
          return Response.json({ ok: true });
        }

        if (data.startsWith('create:')) {
          const docType = data.split(':')[1] as DocType;
          if (docType === 'penawaran') {
            await db.upsertSession(chatId, user.id, 'create_penawaran', 'await_sph_model', {
              docType: 'penawaran',
              items: [],
            });
            await sendMessage(
              chatId,
              '📄 <b>Pilih Model Surat Penawaran (SPH)</b>\n\nSilakan pilih format SPH yang ingin dibuat:',
              [
                [{ text: '📄 Model 1 (Standar)', callback_data: 'sph_model:model_1' }],
                [{ text: '🏭 Model 2 (Dengan Permintaan)', callback_data: 'sph_model:model_2' }],
              ]
            );
            return Response.json({ ok: true });
          }
          await db.upsertSession(chatId, user.id, `create_${docType}`, 'await_client', {
            docType,
            items: [],
          });
          await sendMessage(
            chatId,
            `📝 <b>Buat ${docType.replace('_', ' ').toUpperCase()}</b>\n\nMasukkan <b>Nama Perusahaan / Klien</b>:\n\n<i>Tip: Anda juga bisa langsung mengetik kalimat bebas, contoh "invoice PT Maju 10 kertas A4 @55000".</i>`
          );
          return Response.json({ ok: true });
        }

        if (data.startsWith('sph_model:')) {
          const chosenModel = data.split(':')[1] === 'model_2' ? 'model_2' : 'model_1';
          const session = await db.getSession(chatId);
          const pending = session?.draft_payload?.pendingPenawaranDraft;
          if (pending) {
            await sendDraftPreview(db, chatId, user, {
              ...pending,
              sphModel: chosenModel,
              requestOrigin,
            });
            return Response.json({ ok: true });
          }
          await db.upsertSession(chatId, user.id, 'create_penawaran', 'await_client', {
            docType: 'penawaran',
            sphModel: chosenModel,
            items: [],
          });
          await sendMessage(
            chatId,
            `📝 <b>Buat SURAT PENAWARAN (${chosenModel === 'model_2' ? 'Model 2 - Dengan Permintaan' : 'Model 1 - Standar'})</b>\n\nMasukkan <b>Nama Perusahaan / Klien</b>:\n\n<i>Tip: Anda juga bisa langsung mengetik kalimat bebas${chosenModel === 'model_2' ? ', misal "PT Maju, permintaan no PR-01 bagian teknik, 5 rol selang @200rb"' : ''}.</i>`
          );
          return Response.json({ ok: true });
        }

        if (data.startsWith('toggle_sph_model:')) {
          const targetDraftId = data.slice('toggle_sph_model:'.length);
          const session = await db.getSession(chatId);
          const curDraft = (session?.draft_payload?.currentDraft ||
            (await db.getDraftRenderPayload(targetDraftId))) as RenderDocPayload | null;
          if (!curDraft) {
            await sendMessage(chatId, '⚠️ Draft tidak ditemukan.');
            return Response.json({ ok: true });
          }
          const nextModel: 'model_1' | 'model_2' =
            curDraft.penawaranMeta?.sphModel === 'model_2' ? 'model_1' : 'model_2';
          const company = await db.getCompanySettings();
          const calc = calculateInvoice({
            items: curDraft.items,
            isPkp: company.isPkp,
            ppnMode: curDraft.ppnAmount > 0 ? 11 : 0,
            salesDiscount: curDraft.salesDiscount,
          });
          await sendDraftPreview(db, chatId, user, {
            docType: 'penawaran',
            clientName: curDraft.clientName,
            clientAddress: curDraft.clientAddress,
            poNumber: curDraft.poNumber,
            poDate: curDraft.poDate,
            sphModel: nextModel,
            permintaanNo: curDraft.penawaranMeta?.permintaanNo,
            permintaanDate: curDraft.penawaranMeta?.permintaanDate,
            permintaanBagian: curDraft.penawaranMeta?.permintaanBagian,
            items: curDraft.items,
            calc,
            extraLines: [`🔄 Model SPH diubah ke <b>${nextModel === 'model_2' ? 'Model 2 (Dengan Permintaan)' : 'Model 1 (Standar)'}</b>.`],
            requestOrigin,
            existingDraftId: targetDraftId,
            existingDocNumber: curDraft.docNumber,
            existingDocDate: curDraft.docDate,
            existingClientNpwp: curDraft.clientNpwp,
          });
          return Response.json({ ok: true });
        }

        if (data === 'menu:open') {
          await showMainMenu(chatId, user.fullName, user.role);
          return Response.json({ ok: true });
        }

        if (data === 'menu:unpaid') {
          if (user.role === 'staff') {
            await sendMessage(chatId, '⛔ Peran <b>Staff</b> tidak memiliki akses untuk melihat daftar piutang (/unpaid).');
            return Response.json({ ok: true });
          }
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

        if (data.startsWith('po_create:')) {
          const docType = data.slice('po_create:'.length) as DocType;
          const session = await db.getSession(chatId);
          const poData = session?.draft_payload?.poData;
          if (!poData || !Array.isArray(poData.items) || poData.items.length === 0) {
            await sendMessage(chatId, '⚠️ Data PO di sesi sudah kedaluwarsa. Silakan kirim ulang berkas PO.');
            return Response.json({ ok: true });
          }

          const company = await db.getCompanySettings();
          const calc = calculateInvoice({
            items: poData.items,
            isPkp: company.isPkp,
          });
          await sendDraftPreview(db, chatId, user, {
            docType,
            clientName: poData.clientName,
            clientAddress: poData.clientAddress,
            poNumber: poData.poNumber || undefined,
            poDate: poData.poDate || undefined,
            items: poData.items,
            calc,
            requestOrigin,
          });
          return Response.json({ ok: true });
        }

        // Approve Draft -> Simpan Permanen ke Web & Kirim PDF + Excel (.xlsx)
        if (data.startsWith('approve:')) {
          const draftId = data.split(':')[1];
          const session = await db.getSession(chatId);
          const sessionRender = session?.draft_payload?.renderPayload;
          const approvedDoc = (await db.getDraftRenderPayload(draftId)) || sessionRender;
          const finalDoc = await db.approveDocument(draftId, sessionRender);
          const docForExport = finalDoc || approvedDoc!;
          await db.upsertSession(chatId, user.id, 'idle', 'start', {
            lastApprovedDocId: draftId,
          });

          const approvedTotalLine =
            docForExport.docType === 'surat_jalan'
              ? ''
              : docForExport.docType === 'penawaran'
              ? docForExport.ppnAmount > 0
                ? `\nSub Total (Exclude PPN): <b>${fmtRp(docForExport.subtotal)}</b>`
                : `\nSub Total: <b>${fmtRp(docForExport.subtotal)}</b>`
              : `\nTotal: <b>${fmtRp(docForExport.grandTotal)}</b>`;
          const approvedCaption = `✅ <b>Dokumen Disetujui & Tersinkronisasi ke Web!</b>\nNo: <code>${esc(docForExport.docNumber)}</code>\nKlien: ${esc(docForExport.clientName)}${docForExport.poNumber ? `\nPO: <code>${esc(docForExport.poNumber)}</code>` : ''}${approvedTotalLine}`;
          const baseFileName = docForExport.docNumber.replace(/[\/\\]+/g, '-');

          const { generateOfficialA4Pdf, toOfficialDocPayload } = await import(
            '@/lib/unifiedPdfGenerator'
          );
          const officialPayload = await toOfficialDocPayload({
            docType: docForExport.docType,
            docNumber: docForExport.docNumber,
            docDate: docForExport.docDate,
            poNumber: docForExport.poNumber,
            poDate: docForExport.poDate,
            client: {
              name: docForExport.clientName,
              address: docForExport.clientAddress || '-',
              npwp: docForExport.clientNpwp || '',
            },
            items: docForExport.items.map((it) => ({
              description: it.description,
              qty: it.qty,
              unit: it.unit || 'Pcs',
              unitPrice: it.unitPrice,
              notes: it.notes || '',
            })),
            ppnRate: docForExport.ppnAmount > 0 ? 11 : 0,
            salesDiscount: docForExport.salesDiscount,
            subtotal: docForExport.subtotal,
            dppNilaiLain: docForExport.dppNilaiLain,
            ppnAmount: docForExport.ppnAmount,
            grandTotal: docForExport.grandTotal,
            terbilang: docForExport.terbilang,
            penawaranMeta: docForExport.penawaranMeta,
          });

          // 1. Kirim file PDF resmi (try/catch terpisah)
          try {
            const pdfBytes = await generateOfficialA4Pdf(officialPayload);
            await db.attachApprovedPdfUrl(draftId, pdfBytes);
            const pdfSent = await sendApprovedPdf(
              chatId,
              pdfBytes,
              `${baseFileName}.pdf`,
              approvedCaption
            );
            if (!pdfSent) {
              await sendMessage(
                chatId,
                `${approvedCaption}\n\n⚠️ PDF gagal terkirim ke chat Telegram, namun dokumen sudah tersimpan di Web (menu Arsip).`
              );
            }
          } catch (pdfErr: any) {
            console.error('Gagal membuat/mengirim PDF:', pdfErr);
            await sendMessage(
              chatId,
              `${approvedCaption}\n\n⚠️ Terjadi error saat membuat/mengirim PDF: ${esc(pdfErr?.message || 'kesalahan tidak diketahui')}`
            );
          }

          // 2. Kirim file Excel (.xlsx) resmi (try/catch terpisah agar tidak saling memblokir)
          try {
            const { generateOfficialExcelBytes } = await import('@/lib/unifiedExcelGenerator');
            const excelBytes = await generateOfficialExcelBytes(officialPayload);
            await sendApprovedExcel(
              chatId,
              excelBytes,
              `${baseFileName}.xlsx`,
              `📊 File Excel (<code>${esc(docForExport.docNumber)}.xlsx</code>)`
            );
          } catch (xlsErr: any) {
            console.error('Gagal membuat/mengirim Excel:', xlsErr);
            await sendMessage(
              chatId,
              `⚠️ File Excel gagal dikirim: ${esc(xlsErr?.message || 'kesalahan tidak diketahui')}`
            );
          }

          return Response.json({ ok: true });
        }

        // Konfirmasi hasil parsing AI (pembayaran, kas, aset, klien, barang)
        if (data === 'ai_confirm') {
          const session = await db.getSession(chatId);
          if (!session || session.current_flow !== 'ai_pending' || session.step !== 'await_confirm') {
            await sendMessage(chatId, '⚠️ Tidak ada data yang menunggu konfirmasi. Silakan kirim perintah lagi.');
            return Response.json({ ok: true });
          }
          // Reset sesi lebih dulu supaya tap ganda tidak menyimpan data dua kali
          await db.upsertSession(chatId, user.id, 'idle', 'start', {});
          const { intent, data: pending } = session.draft_payload as { intent: AiIntent; data: Record<string, any> };
          const resultText = await executePending(db, user, intent, pending);
          await sendMessage(chatId, resultText);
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
              ? `🗑️ Dokumen <code>${esc(deleted.docNumber)}</code> berhasil dihapus (soft-delete) dan disinkronkan dengan web.`
              : `⚠️ Dokumen <code>${esc(docNumber)}</code> tidak ditemukan atau sudah dihapus.`
          );
          return Response.json({ ok: true });
        }

        if (data === 'cancel') {
          await db.upsertSession(chatId, user.id, 'idle', 'start', {});
          await sendMessage(chatId, '❌ Proses dibatalkan. Ketik /menu untuk kembali ke menu utama.');
          return Response.json({ ok: true });
        }

        return Response.json({ ok: true });
      }

      // Pesan Teks, Lampiran PO (PDF/Foto/Excel), Voice Note / Audio, & Perintah Slash
      if (!rawText && !voiceMedia && !poAttachment) return Response.json({ ok: true });

      if (poAttachment) {
        const declaredSize = Number(poAttachment.file_size || 0);
        if (declaredSize > 4 * 1024 * 1024) {
          await sendMessage(chatId, '⚠️ Ukuran berkas PO melebihi batas maksimal 4 MB.');
          return Response.json({ ok: true }, { status: 200 });
        }

        const downloaded = await downloadTelegramFileBytes(
          String(poAttachment.file_id),
          bestPhoto ? 'image/jpeg' : docMedia?.mime_type,
          bestPhoto ? 'po-photo.jpg' : docMedia?.file_name
        );
        const model = await db.getAiModel();
        const { extractPurchaseOrderFromBytes } = await import('@/lib/poExtractor');
        const poData = await extractPurchaseOrderFromBytes({
          bytes: downloaded.bytes,
          mimeType: downloaded.mimeType,
          filename: downloaded.filename,
          model,
        });

        await db.upsertSession(chatId, user.id, 'po_extracted', 'choose_doc', { poData });
        const itemPreview = poData.items
          .slice(0, 10)
          .map(
            (it, idx) =>
              `${idx + 1}. ${esc(it.description)} (${it.qty} ${esc(it.unit)})${it.unitPrice > 0 ? ` @ ${fmtRp(it.unitPrice)}` : ''}`
          )
          .join('\n');

        await sendMessage(
          chatId,
          `📋 <b>Purchase Order Berhasil Dibaca!</b>\n\n🏢 Klien: <b>${esc(poData.clientName)}</b>\n📍 Alamat: ${esc(poData.clientAddress)}\n🔢 No. PO: <code>${esc(poData.poNumber || '-')}</code>\n📅 Tgl. PO: ${esc(poData.poDate || '-')}\n\n<b>Daftar Barang (${poData.items.length} item):</b>\n${itemPreview}\n\nPilih dokumen yang ingin dibuat dari PO ini:`,
          [
            [
              { text: '🧾 Buat Invoice', callback_data: 'po_create:invoice' },
              { text: '🚚 Buat Surat Jalan', callback_data: 'po_create:surat_jalan' },
            ],
            [
              { text: '📄 Buat Penawaran', callback_data: 'po_create:penawaran' },
              { text: '❌ Batal', callback_data: 'cancel' },
            ],
          ]
        );
        return Response.json({ ok: true }, { status: 200 });
      }

      if (voiceMedia) {
        const declaredSize = Number(voiceMedia.file_size || 0);
        if (declaredSize > 4 * 1024 * 1024) {
          await sendMessage(chatId, '⚠️ Ukuran voice note melebihi batas maksimal 4 MB.');
          return Response.json({ ok: true }, { status: 200 });
        }
        const audio = await downloadTelegramFileAsBase64(
          String(voiceMedia.file_id),
          voiceMedia.mime_type
        );
        const sessionForVoice = await db.getSession(chatId);
        await handleAiMessage(db, chatId, user, rawText, sessionForVoice, requestOrigin, audio);
        return Response.json({ ok: true }, { status: 200 });
      }

      if (normalizedCommand === '/menu') {
        await syncBotMenuCommands(chatId, user.role);
        await db.upsertSession(chatId, user.id, 'idle', 'start', {});
        await showMainMenu(chatId, user.fullName, user.role);
        return Response.json({ ok: true });
      }

      if (normalizedCommand === '/tambahuser') {
        if (user.role !== 'owner') {
          await sendMessage(chatId, '⛔ Hanya <b>Owner</b> yang dapat menambahkan user baru.');
          return Response.json({ ok: true });
        }
        await db.upsertSession(chatId, user.id, 'add_user', 'await_identity', {});
        await sendMessage(
          chatId,
          '👥 <b>Tambah User Baru</b>\n\nKirim format:\n<code>Nama Lengkap | @username atau No. HP</code>\n\nContoh:\n<code>Budi Santoso | @budi_lpj</code>\n<code>Rina | 081234567890</code>'
        );
        return Response.json({ ok: true });
      }

      if (normalizedCommand === '/model') {
        if (user.role !== 'owner') {
          await sendMessage(chatId, '⛔ Hanya peran <b>Owner</b> yang dapat mengganti model AI.');
          return Response.json({ ok: true });
        }
        const current = (await db.getAiModel()) || DEFAULT_AI_MODEL;
        await sendMessage(
          chatId,
          `🤖 <b>Model AI</b>\nAktif saat ini: <b>${esc(aiModelLabel(current))}</b> (<code>${current}</code>)\n\nPilih model untuk memahami perintah bebas Anda:`,
          AI_MODELS.map((m) => [
            { text: `${m.id === current ? '✅ ' : ''}${m.label}`, callback_data: `model:${m.id}` },
          ])
        );
        return Response.json({ ok: true });
      }

      if (normalizedCommand === '/unpaid') {
        if (user.role === 'staff') {
          await sendMessage(chatId, '⛔ Peran <b>Staff</b> tidak memiliki akses ke daftar piutang (/unpaid).');
          return Response.json({ ok: true });
        }
        const keyword = rawText.slice(firstToken.length).trim();
        await handleUnpaidQuery(db, chatId, keyword || undefined);
        return Response.json({ ok: true });
      }

      if (normalizedCommand) {
        await showMainMenu(chatId, user.fullName, user.role);
        return Response.json({ ok: true });
      }

      // Wizard tahap demi tahap hanya aktif bila pengguna sedang menunggu input langkah tertentu
      const session = await db.getSession(chatId);
      const flow = session?.current_flow || 'idle';
      const step = session?.step || 'start';
      const wizardActive =
        (flow.startsWith('create_') && (step === 'await_client' || step === 'await_items')) ||
        (flow === 'delete_doc' && step === 'await_doc_number') ||
        (flow === 'add_user' && step === 'await_identity');

      if (!wizardActive) {
        await handleAiMessage(db, chatId, user, rawText, session, requestOrigin);
        return Response.json({ ok: true }, { status: 200 });
      }

      if (flow === 'add_user' && step === 'await_identity') {
        const [namePart, idPart] = rawText.split('|').map((s) => s.trim());
        const formattedName = toSmartTitleCase(namePart || '');
        if (!formattedName || !idPart) {
          await sendMessage(chatId, '⚠️ Format belum sesuai. Gunakan: <code>Nama Lengkap | @username atau No. HP</code>');
          return Response.json({ ok: true });
        }
        const telegramUsername = idPart.startsWith('@') ? normalizeTelegramUsername(idPart) : '';
        const phoneNumber = !idPart.startsWith('@') ? normalizePhone(idPart) : '';
        if (!telegramUsername && !phoneNumber) {
          await sendMessage(chatId, '⚠️ @username atau nomor HP tidak valid.');
          return Response.json({ ok: true });
        }
        await db.upsertSession(chatId, user.id, 'add_user', 'await_role', {
          fullName: formattedName,
          telegramUsername,
          phoneNumber,
        });
        await sendMessage(chatId, `Pilih peran untuk <b>${esc(formattedName)}</b>:`, [
          [
            { text: '👑 Owner', callback_data: 'user_role:owner' },
            { text: '💼 Finance', callback_data: 'user_role:finance' },
            { text: '👷 Staff', callback_data: 'user_role:staff' },
          ],
          [{ text: '❌ Batal', callback_data: 'cancel' }],
        ]);
        return Response.json({ ok: true });
      }

      if (flow === 'delete_doc' && step === 'await_doc_number') {
        const docNumberUpper = toUpperCode(rawText);
        await sendMessage(
          chatId,
          `⚠️ Yakin ingin menghapus dokumen <code>${esc(docNumberUpper)}</code>? Dokumen akan hilang dari daftar aktif web.`,
          [
            [
              { text: '✅ Ya, Hapus Dokumen', callback_data: `confirm_del:${docNumberUpper}` },
              { text: '❌ Batal', callback_data: 'cancel' },
            ],
          ]
        );
        return Response.json({ ok: true });
      }

      if (flow.startsWith('create_')) {
        const payload = session!.draft_payload || {};

        if (step === 'await_client') {
          const formattedClient = toSmartTitleCase(rawText);
          payload.clientName = formattedClient;
          await db.upsertSession(chatId, user.id, flow, 'await_items', payload);
          const isSj = payload.docType === 'surat_jalan';
          await sendMessage(
            chatId,
            isSj
              ? `Klien: <b>${esc(formattedClient)}</b>\n\nKirim rincian barang dikirim per baris:\n<code>Nama Barang | Qty</code>\n\nContoh:\n<code>Plat Baja 5mm | 10\nPipa Besi | 5</code>`
              : `Klien: <b>${esc(formattedClient)}</b>\n\nKirim rincian barang/jasa per baris:\n<code>Nama Barang | Qty | Harga Satuan</code>\n\nContoh:\n<code>Kertas A4 | 10 | 55000\nTinta Printer | 2 | 120000</code>`
          );
          return Response.json({ ok: true });
        }

        if (step === 'await_items') {
          const items = rawText
            .split('\n')
            .map((line) => line.split('|').map((s) => s.trim()))
            .filter((parts) => parts.length >= 2 && parts[0].length > 0)
            .map(([description, qtyStr, priceStr]) => ({
              description: toSmartTitleCase(description),
              qty: Math.max(1, Number(qtyStr) || 1),
              unit: 'PCS',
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
          await sendDraftPreview(db, chatId, user, {
            docType: payload.docType,
            clientName: payload.clientName,
            items,
            calc,
            requestOrigin,
          });
          return Response.json({ ok: true }, { status: 200 });
        }
      }

      return Response.json({ ok: true }, { status: 200 });
    } catch (err: any) {
      console.error('[TG_WEBHOOK_ERR]', err);
      if (chatId) {
        try {
          const shortErr = String(err?.message || err || 'kesalahan tidak diketahui').slice(0, 350);
          await sendMessage(
            chatId,
            `⚠️ Terjadi kendala pada server: <code>${esc(shortErr)}</code>\nKetik /menu untuk memulai ulang.`
          );
        } catch (sendErr) {
          console.error('[TG_WEBHOOK_SEND_ERR]', sendErr);
        }
      }
      return Response.json({ ok: true }, { status: 200 });
    }
  };
}

interface DraftInput {
  docType: DocType;
  clientName: string;
  clientAddress?: string;
  poNumber?: string;
  poDate?: string;
  sphModel?: 'model_1' | 'model_2';
  permintaanNo?: string;
  permintaanDate?: string;
  permintaanBagian?: string;
  items: { description: string; qty: number; unit?: string; unitPrice: number; notes?: string }[];
  calc: ReturnType<typeof calculateInvoice>;
  extraLines?: string[];
  requestOrigin?: string;
  existingDraftId?: string;
  existingDocNumber?: string;
  existingDocDate?: string;
  existingClientNpwp?: string;
}

async function buildPreviewImageWithFallback(
  doc: RenderDocPayload,
  requestOrigin?: string
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png'; ext: 'jpg' | 'png' }> {
  const baseUrl = (process.env.APP_BASE_URL || requestOrigin || '').replace(/\/+$/, '');
  if (baseUrl) {
    try {
      const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (secret) headers['x-internal-preview-secret'] = secret;

      const res = await fetch(`${baseUrl}/api/documents/preview-jpg`, {
        method: 'POST',
        headers,
        body: JSON.stringify(doc),
      });
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > 0) {
          const isJpg = contentType.includes('jpeg') || contentType.includes('jpg');
          return {
            bytes,
            mime: isJpg ? 'image/jpeg' : 'image/png',
            ext: isJpg ? 'jpg' : 'png',
          };
        }
      }
    } catch (err) {
      console.error('[TG_PREVIEW_FETCH_FALLBACK] Gagal panggil /api/documents/preview-jpg, fallback ke PNG langsung:', err);
    }
  }

  const { renderPreviewPngBytes } = await import('@/lib/documentRenderer');
  const pngBytes = await renderPreviewPngBytes(doc);
  return { bytes: pngBytes, mime: 'image/png', ext: 'png' };
}

/**
 * Simpan draft, kirim Preview JPG (fallback otomatis ke PNG, lalu ringkasan teks lengkap bila gagal),
 * sehingga tombol Approve selalu sampai ke pengguna tanpa ketergantungan langsung pada sharp.
 */
async function sendDraftPreview(db: BotDbAdapter, chatId: number, user: BotDbUser, input: DraftInput) {
  const normalizedItems = input.items.map((it) => ({
    ...it,
    description: formatItemDescription(it.description || ''),
    unit: (it.unit || 'PCS').trim().toUpperCase() || 'PCS',
    notes: it.notes ? toSmartTitleCase(it.notes) : undefined,
  }));

  let draftId = input.existingDraftId || '';
  let docNumber = input.existingDocNumber || '';
  let doc: RenderDocPayload;

  if (draftId && docNumber) {
    const company = await db.getCompanySettings();
    const isSj = input.docType === 'surat_jalan';
    const resolvedClientName = toSmartTitleCase(input.clientName || '');
    let clientAddress = input.clientAddress && input.clientAddress !== '-' ? toSmartTitleCase(input.clientAddress) : '-';
    let clientNpwp = input.existingClientNpwp || '';
    let clientId: number | null = null;
    try {
      const matched = await lookupClientByName(resolvedClientName);
      if (matched) {
        clientId = matched.id;
        if (matched.address && matched.address !== '-') clientAddress = matched.address;
        if (matched.npwp) clientNpwp = matched.npwp;
      }
    } catch {
      // Abaikan jika gagal lookup klien
    }

    const poNumber = input.poNumber ? toUpperCode(input.poNumber) : undefined;
    const poDate = input.poDate || undefined;
    const sphModel: 'model_1' | 'model_2' = input.sphModel === 'model_2' ? 'model_2' : 'model_1';
    const docMeta =
      input.docType === 'penawaran'
        ? {
            sphModel,
            permintaanNo: input.permintaanNo,
            permintaanDate: input.permintaanDate,
            permintaanBagian: input.permintaanBagian,
          }
        : undefined;
    const itemsWithMeta = normalizedItems.map((it, idx) =>
      idx === 0
        ? {
            ...it,
            _poNumber: poNumber,
            _poDate: poDate,
            _clientAddress: clientAddress,
            ...(docMeta ? { _sphModel: sphModel, _docMeta: docMeta } : {}),
          }
        : it
    );

    doc = {
      docType: input.docType,
      docNumber,
      docDate: input.existingDocDate || new Date().toISOString().split('T')[0],
      companyName: company.companyName,
      companyAddress: company.address,
      clientName: resolvedClientName,
      clientAddress,
      clientNpwp,
      poNumber,
      poDate,
      items: itemsWithMeta,
      subtotal: isSj ? 0 : input.calc.subtotal,
      salesDiscount: isSj ? 0 : input.calc.salesDiscount,
      dppNilaiLain: isSj ? 0 : input.calc.dppNilaiLain,
      ppnAmount: isSj ? 0 : input.calc.ppnAmount,
      grandTotal: isSj ? 0 : input.calc.grandTotal,
      terbilang: isSj ? 'Nol Rupiah' : input.calc.terbilang || terbilangRupiah(input.calc.grandTotal),
      penawaranMeta: docMeta,
    };

    try {
      const admin = getAdminClient();
      if (admin) {
        const updateBody: any = {
          client_id: clientId,
          client_name: resolvedClientName,
          client_npwp: clientNpwp || null,
          items: itemsWithMeta,
          subtotal: doc.subtotal,
          sales_discount: doc.salesDiscount,
          dpp_nilai_lain: doc.dppNilaiLain,
          ppn_amount: doc.ppnAmount,
          grand_total: doc.grandTotal,
          sph_model: sphModel,
          doc_meta: docMeta || {},
        };
        const { error: updErr } = await admin
          .from('transaction_documents')
          .update(updateBody)
          .eq('id', draftId);
        if (updErr) {
          const { sph_model, doc_meta, ...fallbackUpd } = updateBody;
          await admin.from('transaction_documents').update(fallbackUpd).eq('id', draftId);
        }
      }
    } catch {
      // Tetap lanjutkan dengan state sesi terbaru
    }
  } else {
    const draft = await db.createDraftDocument({
      docType: input.docType,
      clientName: input.clientName,
      clientAddress: input.clientAddress,
      poNumber: input.poNumber,
      poDate: input.poDate,
      sphModel: input.sphModel,
      permintaanNo: input.permintaanNo,
      permintaanDate: input.permintaanDate,
      permintaanBagian: input.permintaanBagian,
      items: normalizedItems,
      ...input.calc,
      createdBy: user.id,
      sourceChannel: 'telegram',
      approvalStatus: 'draft_telegram',
    });
    draftId = draft.id;
    docNumber = draft.docNumber;
    doc = draft.renderPayload;
  }

  await db.upsertSession(chatId, user.id, `create_${input.docType}`, 'await_approval', {
    docType: input.docType,
    clientName: doc.clientName,
    draftId,
    activeDraftId: draftId,
    currentDraft: doc,
    renderPayload: doc,
  });

  const isSj = input.docType === 'surat_jalan';
  const isSp = input.docType === 'penawaran';
  const currentSphModel = doc.penawaranMeta?.sphModel === 'model_2' ? 'model_2' : 'model_1';
  const buttons: InlineButton[][] = [
    [{ text: '✅ Approve, Simpan & Kirim PDF + Excel', callback_data: `approve:${draftId}` }],
    ...(isSp
      ? [
          [
            {
              text: currentSphModel === 'model_2' ? '🔄 Ganti ke Model 1 (Standar)' : '🔄 Ganti ke Model 2 (Permintaan)',
              callback_data: `toggle_sph_model:${draftId}`,
            },
          ],
        ]
      : []),
    [{ text: '🗑️ Batalkan Draft', callback_data: 'cancel' }],
  ];
  const extra = (input.extraLines || []).filter(Boolean).map(esc);

  const captionTotalLine = isSj
    ? ''
    : isSp
    ? doc.ppnAmount > 0
      ? `\nSub Total (Exclude PPN): <b>${fmtRp(doc.subtotal)}</b>`
      : `\nSub Total: <b>${fmtRp(doc.subtotal)}</b>`
    : `\nTotal: <b>${fmtRp(doc.grandTotal)}</b>`;

  const caption =
    `🖼️ <b>Preview Dokumen (Draft)</b>\nNo: <code>${esc(docNumber)}</code>\nKlien: ${esc(doc.clientName)}` +
    (doc.clientAddress && doc.clientAddress !== '-' ? `\nAlamat: ${esc(doc.clientAddress)}` : '') +
    (doc.poNumber ? `\nPO: <code>${esc(doc.poNumber)}</code>` : '') +
    captionTotalLine +
    `\n\n<i>Ketik/kirim suara jika ingin merevisi item, satuan, harga, atau PO, lalu tekan Approve bila sudah sesuai.</i>`;

  let photoSent = false;
  try {
    const preview = await buildPreviewImageWithFallback(doc, input.requestOrigin);
    photoSent = await sendPreviewImage(
      chatId,
      preview.bytes,
      `PREVIEW_${docNumber.replace(/\//g, '-')}.${preview.ext}`,
      preview.mime,
      caption,
      buttons
    );
  } catch (err) {
    console.error('[TG_PREVIEW_ERR] Preview gambar gagal dirender:', err);
  }

  if (photoSent) {
    if (extra.length) await sendMessage(chatId, extra.join('\n'));
    return;
  }

  const itemLines = doc.items.map(
    (it, i) =>
      `${i + 1}. ${esc(it.description)} x${it.qty}` + (isSj ? '' : ` @ ${fmtRp(it.unitPrice)} = ${fmtRp(it.qty * it.unitPrice)}`)
  );
  const totals = isSj
    ? ''
    : isSp
    ? doc.ppnAmount > 0
      ? `\n\n<b>Sub Total (Exclude PPN): ${fmtRp(doc.subtotal)}</b>`
      : `\n\n<b>Sub Total: ${fmtRp(doc.subtotal)}</b>`
    : `\n\nSubtotal: ${fmtRp(doc.subtotal)}` +
      (doc.salesDiscount > 0 ? `\nDiskon: ${fmtRp(doc.salesDiscount)}` : '') +
      (doc.ppnAmount > 0 ? `\nPPN: ${fmtRp(doc.ppnAmount)}` : '') +
      `\n<b>Total: ${fmtRp(doc.grandTotal)}</b>`;

  await sendMessage(
    chatId,
    `📄 <b>Ringkasan Dokumen (Draft)</b>\n<i>Gambar preview tidak dapat ditampilkan, berikut ringkasan teksnya.</i>\n\nNo: <code>${esc(docNumber)}</code>\nKlien: ${esc(doc.clientName)}\n\n${itemLines.join('\n')}${totals}${extra.length ? `\n\n${extra.join('\n')}` : ''}\n\n<i>Ketik/kirim suara jika ingin merevisi item, satuan, harga, atau PO, lalu tekan Approve bila sudah sesuai.</i>`,
    buttons
  );
}

function getValidHistory(session: { draft_payload?: any } | null): ChatTurn[] {
  const raw: ChatTurn[] = Array.isArray(session?.draft_payload?.chatHistory)
    ? session!.draft_payload.chatHistory
    : [];
  if (raw.length === 0) return [];
  const lastTs = Date.parse(raw[raw.length - 1]?.timestamp || '');
  if (!Number.isFinite(lastTs) || Date.now() - lastTs > 15 * 60 * 1000) return [];
  return raw.slice(-4);
}

async function loadSourceDocForCopy(
  db: BotDbAdapter,
  params: { sourceDocNumber?: string; lastApprovedDocId?: string; clientName?: string }
): Promise<{
  docNumber: string;
  clientName: string;
  clientAddress?: string;
  poNumber?: string;
  poDate?: string;
  items: { description: string; qty: number; unit: string; unitPrice: number; notes?: string }[];
} | null> {
  const admin = getAdminClient();
  const mapTxRow = (row: any) => {
    const rawItems = Array.isArray(row.items) ? row.items : [];
    const meta = rawItems[0] || {};
    return {
      docNumber: String(row.doc_number || ''),
      clientName: toSmartTitleCase(String(row.client_name || '')),
      clientAddress: meta._clientAddress || undefined,
      poNumber: meta._poNumber || undefined,
      poDate: meta._poDate || undefined,
      items: rawItems.map((it: any) => ({
        description: formatItemDescription(it.description || it.nama || ''),
        qty: Number(it.qty) || 1,
        unit: String(it.unit || it.satuan || 'PCS').trim().toUpperCase() || 'PCS',
        unitPrice: Number(it.unitPrice ?? it.harga) || 0,
        notes: it.notes || '',
      })),
    };
  };

  if (admin) {
    if (params.sourceDocNumber) {
      const { data: txByNo } = await admin
        .from('transaction_documents')
        .select('*')
        .ilike('doc_number', params.sourceDocNumber.trim())
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (txByNo) return mapTxRow(txByNo);

      const { data: webByNo } = await admin
        .from('documents')
        .select('*, clients(*)')
        .ilike('nomor_internal', params.sourceDocNumber.trim())
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (webByNo) {
        const { data: webItems } = await admin
          .from('document_items')
          .select('*')
          .eq('document_id', webByNo.id)
          .order('id', { ascending: true });
        const cl = Array.isArray(webByNo.clients) ? webByNo.clients[0] : webByNo.clients;
        return {
          docNumber: String(webByNo.nomor_internal || ''),
          clientName: toSmartTitleCase(cl?.nama_perusahaan || 'Klien'),
          clientAddress: cl?.alamat_lengkap || undefined,
          poNumber: webByNo.po_number || undefined,
          poDate: webByNo.po_date || undefined,
          items: (webItems || []).map((it: any) => ({
            description: formatItemDescription(it.nama_barang_jasa || ''),
            qty: Number(it.qty) || 1,
            unit: String(it.satuan || 'PCS').trim().toUpperCase() || 'PCS',
            unitPrice: Number(it.harga_satuan) || 0,
            notes: it.keterangan || '',
          })),
        };
      }
    }

    if (params.lastApprovedDocId && !params.clientName) {
      const { data: txById } = await admin
        .from('transaction_documents')
        .select('*')
        .eq('id', params.lastApprovedDocId)
        .maybeSingle();
      if (txById) return mapTxRow(txById);
    }

    if (params.clientName) {
      const { data: txByClient } = await admin
        .from('transaction_documents')
        .select('*')
        .ilike('client_name', `%${params.clientName.trim()}%`)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (txByClient) return mapTxRow(txByClient);
    }
  }

  if (params.lastApprovedDocId) {
    const cached = await db.getDraftRenderPayload(params.lastApprovedDocId);
    if (cached) {
      return {
        docNumber: cached.docNumber,
        clientName: cached.clientName,
        clientAddress: cached.clientAddress,
        poNumber: cached.poNumber,
        poDate: cached.poDate,
        items: cached.items.map((it) => ({
          description: formatItemDescription(it.description),
          qty: it.qty,
          unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
          unitPrice: it.unitPrice,
          notes: it.notes,
        })),
      };
    }
  }
  return null;
}

function applyUnitPriceAdjustment<T extends { description?: string; unitPrice: number }>(
  items: T[],
  adj?: UnitPriceAdjustment | null
): { items: T[]; summaryLine?: string } {
  if (!adj || !adj.mode || !Number.isFinite(adj.value) || adj.value === 0) {
    return { items };
  }
  const kw = (adj.targetItemKeyword || '').trim().toLowerCase();
  let touched = 0;
  const updated = items.map((it) => {
    const desc = String(it.description || '').toLowerCase();
    if (kw && !desc.includes(kw)) return it;
    touched++;
    const currentPrice = Number(it.unitPrice) || 0;
    const nextPrice =
      adj.mode === 'percent'
        ? Math.max(0, Math.round(currentPrice * (1 + adj.value / 100)))
        : Math.max(0, Math.round(currentPrice + adj.value));
    return { ...it, unitPrice: nextPrice };
  });
  if (touched === 0) return { items };
  const label =
    adj.mode === 'percent'
      ? `${adj.value > 0 ? '+' : ''}${adj.value}%`
      : `${adj.value > 0 ? '+' : '-'}${fmtRp(Math.abs(adj.value))}`;
  return {
    items: updated,
    summaryLine: `💰 Penyesuaian harga satuan diterapkan (${label}${kw ? ` pada "${adj.targetItemKeyword}"` : ''}).`,
  };
}

async function handleAiMessage(
  db: BotDbAdapter,
  chatId: number,
  user: BotDbUser,
  text: string,
  session: { draft_payload?: any } | null,
  requestOrigin?: string,
  audio?: AudioInput
) {
  const model = (await db.getAiModel()) || DEFAULT_AI_MODEL;
  const history = getValidHistory(session);
  const activeDraftId = (session?.draft_payload?.activeDraftId || session?.draft_payload?.draftId) as
    | string
    | undefined;
  const currentDraft = (session?.draft_payload?.currentDraft || session?.draft_payload?.renderPayload) as
    | RenderDocPayload
    | undefined;

  // AI Adaptif & Full-Access Khusus Owner aktif
  if (isOwnerEligible({ role: user.role, isActive: true })) {
    try {
      const agentRes = await runOwnerAiAgent({
        actor: { id: user.id, fullName: user.fullName, role: user.role, isActive: true },
        channel: 'telegram',
        message: text,
        audio,
        history,
        model,
        activeDraftId,
        lastApprovedDocId: session?.draft_payload?.lastApprovedDocId,
      });

      const now = new Date().toISOString();
      const nextHistory: ChatTurn[] = [
        ...history,
        { role: 'user' as const, text: text || '[Voice Note]', timestamp: now },
        { role: 'assistant' as const, text: agentRes.reply, timestamp: now },
      ].slice(-4);

      if (agentRes.pendingConfirmation) {
        await db.upsertSession(chatId, user.id, 'idle', 'await_owner_confirm', {
          ...(session?.draft_payload || {}),
          pendingOwnerConfirm: agentRes.pendingConfirmation,
          chatHistory: nextHistory,
        });
        await sendMessage(chatId, agentRes.reply, [
          [
            { text: '✅ Ya, Jalankan', callback_data: 'owner_confirm:yes' },
            { text: '❌ Batal', callback_data: 'owner_confirm:no' },
          ],
        ]);
        return;
      }

      if (agentRes.draft) {
        await db.upsertSession(chatId, user.id, `create_${agentRes.draft.docType}`, 'await_approval', {
          ...(session?.draft_payload || {}),
          docType: agentRes.draft.docType,
          clientName: agentRes.draft.clientName,
          draftId: agentRes.draft.id,
          activeDraftId: agentRes.draft.id,
          chatHistory: nextHistory,
        });
        await sendMessage(chatId, agentRes.reply, [
          [{ text: '✅ Approve, Simpan & Kirim PDF + Excel', callback_data: `approve:${agentRes.draft.id}` }],
          ...(agentRes.draft.docType === 'penawaran'
            ? [[{ text: '🔄 Ganti ke Model 1 / 2', callback_data: `toggle_sph_model:${agentRes.draft.id}` }]]
            : []),
          [{ text: '❌ Batal', callback_data: 'menu:main' }],
        ]);
        return;
      }

      await db.upsertSession(chatId, user.id, 'idle', 'start', {
        ...(session?.draft_payload || {}),
        chatHistory: nextHistory,
      });
      await sendMessage(chatId, agentRes.reply);
      return;
    } catch (err) {
      console.error('Owner AI Agent error:', err);
      await sendMessage(
        chatId,
        '⚠️ AI Owner sedang tidak dapat dihubungi. Coba lagi sebentar, atau gunakan menu di bawah.'
      );
      await showMainMenu(chatId, user.fullName, user.role);
      return;
    }
  }

  let parsed;
  try {
    parsed = await parseUserIntent(text, {
      model,
      history,
      audio,
      activeDraft:
        activeDraftId && currentDraft
          ? {
              docType: currentDraft.docType,
              docNumber: currentDraft.docNumber,
              clientName: currentDraft.clientName,
              poNumber: currentDraft.poNumber,
              poDate: currentDraft.poDate,
              salesDiscount: currentDraft.salesDiscount,
              includePpn: currentDraft.ppnAmount > 0,
              items: currentDraft.items.map((it) => ({
                description: it.description,
                qty: it.qty,
                unit: (it.unit || 'PCS').toUpperCase(),
                unitPrice: it.unitPrice,
              })),
            }
          : null,
    });
  } catch (err) {
    if (err instanceof AiNotConfiguredError) {
      await sendMessage(
        chatId,
        'ℹ️ Fitur chat AI belum aktif karena <code>GEMINI_API_KEY_1</code> belum diisi di Vercel. Silakan gunakan menu di bawah.'
      );
    } else {
      console.error('Parsing AI gagal:', err);
      await sendMessage(
        chatId,
        '⚠️ AI sedang tidak dapat dihubungi (semua API key/model gagal). Coba lagi sebentar, atau gunakan menu di bawah.'
      );
    }
    await showMainMenu(chatId, user.fullName, user.role);
    return;
  }

  const { intent, data, transcript } = parsed;
  const effectiveUserText = transcript || text || '[Voice Note]';

  if (audio && transcript) {
    await sendMessage(chatId, `🎙️ <i>"${esc(transcript)}"</i>`);
  }

  if (intent === 'clarify') {
    const now = new Date().toISOString();
    const nextHistory: ChatTurn[] = [
      ...history,
      { role: 'user' as const, text: effectiveUserText, timestamp: now },
      { role: 'assistant' as const, text: String(data.replyMessage || ''), timestamp: now },
    ].slice(-4);
    await db.upsertSession(
      chatId,
      user.id,
      activeDraftId && currentDraft ? `create_${currentDraft.docType}` : 'idle',
      activeDraftId && currentDraft ? 'await_approval' : 'start',
      {
        ...(activeDraftId && currentDraft
          ? {
              docType: currentDraft.docType,
              clientName: currentDraft.clientName,
              draftId: activeDraftId,
              activeDraftId,
              currentDraft,
              renderPayload: currentDraft,
            }
          : {}),
        chatHistory: nextHistory,
      }
    );
    await sendMessage(chatId, `💬 ${esc(data.replyMessage)}`);
    return;
  }

  if (FINANCE_INTENTS.has(intent) && user.role === 'staff') {
    await sendMessage(chatId, '⛔ Pencatatan pembayaran, kas, dan aset tetap hanya untuk peran <b>Owner</b> atau <b>Finance</b>.');
    return;
  }

  switch (intent) {
    case 'update_draft': {
      if (!activeDraftId || !currentDraft) {
        await sendMessage(chatId, '⚠️ Tidak ada draft aktif untuk direvisi. Silakan buat dokumen baru.');
        return;
      }
      const company = await db.getCompanySettings();
      const docType: DocType = currentDraft.docType;
      const aiItems = Array.isArray(data.items) && data.items.length > 0 ? data.items : null;
      const aiAlreadyModifiedPrices =
        Boolean(data.unitPriceAdjustment) &&
        Boolean(aiItems) &&
        aiItems!.length === currentDraft.items.length &&
        aiItems!.some(
          (it: any, idx: number) =>
            (Number(it.unitPrice) || 0) !== (Number(currentDraft.items[idx]?.unitPrice) || 0)
        );

      let mergedItems = (aiItems || currentDraft.items).map((i: any) => ({
        description: formatItemDescription(i.description || ''),
        qty: Number(i.qty) || 1,
        unit: String(i.unit || 'PCS').trim().toUpperCase() || 'PCS',
        unitPrice: docType === 'surat_jalan' ? 0 : Number(i.unitPrice) || 0,
        notes: data.notes || i.notes || '',
      }));

      const extraLines: string[] = ['✏️ Draft diperbarui.'];
      if (docType !== 'surat_jalan' && data.unitPriceAdjustment && !aiAlreadyModifiedPrices) {
        const adjResult = applyUnitPriceAdjustment(mergedItems, data.unitPriceAdjustment);
        mergedItems = adjResult.items;
        if (adjResult.summaryLine) extraLines.push(adjResult.summaryLine);
      }

      const calc = calculateInvoice({
        items: mergedItems,
        isPkp: company.isPkp,
        ppnMode:
          data.includePpn === false
            ? 0
            : data.includePpn === true
            ? 11
            : currentDraft.ppnAmount > 0
            ? 11
            : 0,
        salesDiscount: data.salesDiscount != null ? data.salesDiscount : currentDraft.salesDiscount,
      });

      for (const w of calc.warnings) extraLines.push(w);

      await sendDraftPreview(db, chatId, user, {
        docType,
        clientName: data.clientName || currentDraft.clientName,
        clientAddress: data.clientAddress || (data.clientName ? undefined : currentDraft.clientAddress),
        poNumber: data.poNumber || currentDraft.poNumber,
        poDate: data.poDate || currentDraft.poDate,
        items: mergedItems,
        calc,
        extraLines,
        requestOrigin,
        existingDraftId: activeDraftId,
        existingDocNumber: currentDraft.docNumber,
        existingDocDate: currentDraft.docDate,
        existingClientNpwp: currentDraft.clientNpwp,
      });
      return;
    }

    case 'create_invoice':
    case 'create_penawaran':
    case 'create_surat_jalan': {
      const docType: DocType =
        intent === 'create_invoice' ? 'invoice' : intent === 'create_penawaran' ? 'penawaran' : 'surat_jalan';

      let resolvedClientName = data.clientName || '';
      let resolvedClientAddress: string | undefined = data.clientAddress || data.deliveryAddress || undefined;
      let resolvedPoNumber = data.poNumber;
      let resolvedPoDate = data.poDate;
      let resolvedItems: any[] = Array.isArray(data.items) ? data.items : [];
      const extraLines: string[] = [];

      if (data.sourceDocNumber || data.useLastApprovedDoc || resolvedItems.length === 0 || !resolvedClientName) {
        const src = await loadSourceDocForCopy(db, {
          sourceDocNumber: data.sourceDocNumber,
          lastApprovedDocId: session?.draft_payload?.lastApprovedDocId,
          clientName: data.clientName,
        });
        if (src) {
          resolvedClientName = resolvedClientName || src.clientName;
          resolvedClientAddress = resolvedClientAddress || src.clientAddress;
          resolvedPoNumber = resolvedPoNumber || src.poNumber;
          resolvedPoDate = resolvedPoDate || src.poDate;
          if (resolvedItems.length === 0) {
            resolvedItems = src.items;
          }
          extraLines.push(`📋 Disalin otomatis dari dokumen ${src.docNumber}`);
        }
      }

      if (!resolvedClientName || resolvedItems.length === 0) {
        await sendMessage(
          chatId,
          '⚠️ Dokumen sumber tidak ditemukan atau belum ada item. Sebutkan nama klien dan daftar barang (atau nomor dokumen sumber, contoh: <code>INV/0001/LPJ-GDH/XI/2026</code>).'
        );
        return;
      }

      let normalizedResolvedItems = resolvedItems.map((i: any) => ({
        description: formatItemDescription(i.description || ''),
        qty: Number(i.qty) || 1,
        unit: String(i.unit || 'PCS').trim().toUpperCase() || 'PCS',
        unitPrice: docType === 'surat_jalan' ? 0 : Number(i.unitPrice) || 0,
        notes: data.notes || i.notes || '',
      }));

      if (docType !== 'surat_jalan' && data.unitPriceAdjustment) {
        const adjResult = applyUnitPriceAdjustment(normalizedResolvedItems, data.unitPriceAdjustment);
        normalizedResolvedItems = adjResult.items;
        if (adjResult.summaryLine) extraLines.push(adjResult.summaryLine);
      }

      const company = await db.getCompanySettings();
      const calc = calculateInvoice({
        items: normalizedResolvedItems,
        isPkp: company.isPkp,
        ppnMode: data.includePpn === false ? 0 : data.includePpn === true ? 11 : undefined,
        salesDiscount: data.salesDiscount,
      });
      if (data.validDays) extraLines.push(`Masa berlaku penawaran: ${data.validDays} hari`);
      if (data.deliveryAddress) extraLines.push(`Alamat kirim: ${data.deliveryAddress}`);
      if (data.deliveryDate) extraLines.push(`Tanggal kirim: ${data.deliveryDate}`);
      if (data.notes) extraLines.push(`Catatan: ${data.notes}`);
      for (const w of calc.warnings) extraLines.push(w);

      if (docType === 'penawaran') {
        const autoModel2 = /\b(model\s*2|permintaan|bagian)\b/i.test(text || '');
        const resolvedSphModel: 'model_1' | 'model_2' | undefined =
          data.sphModel ||
          (autoModel2 ? 'model_2' : undefined) ||
          (session?.draft_payload?.sphModel as 'model_1' | 'model_2' | undefined);

        if (!resolvedSphModel) {
          await db.upsertSession(chatId, user.id, 'create_penawaran', 'await_sph_model', {
            pendingPenawaranDraft: {
              docType: 'penawaran',
              clientName: resolvedClientName,
              clientAddress: resolvedClientAddress,
              poNumber: resolvedPoNumber,
              poDate: resolvedPoDate,
              permintaanNo: data.permintaanNo,
              permintaanDate: data.permintaanDate,
              permintaanBagian: data.permintaanBagian,
              items: normalizedResolvedItems,
              calc,
              extraLines,
            },
          });
          await sendMessage(
            chatId,
            `📄 <b>Pilih Model Surat Penawaran untuk ${esc(resolvedClientName)}</b>\n\nPilih format SPH terlebih dahulu:`,
            [
              [{ text: '📄 Model 1 (Standar)', callback_data: 'sph_model:model_1' }],
              [{ text: '🏭 Model 2 (Dengan Permintaan)', callback_data: 'sph_model:model_2' }],
            ]
          );
          return;
        }

        await sendDraftPreview(db, chatId, user, {
          docType,
          clientName: resolvedClientName,
          clientAddress: resolvedClientAddress,
          poNumber: resolvedPoNumber,
          poDate: resolvedPoDate,
          sphModel: resolvedSphModel,
          permintaanNo: data.permintaanNo,
          permintaanDate: data.permintaanDate,
          permintaanBagian: data.permintaanBagian,
          items: normalizedResolvedItems,
          calc,
          extraLines,
          requestOrigin,
        });
        return;
      }

      await sendDraftPreview(db, chatId, user, {
        docType,
        clientName: resolvedClientName,
        clientAddress: resolvedClientAddress,
        poNumber: resolvedPoNumber,
        poDate: resolvedPoDate,
        items: normalizedResolvedItems,
        calc,
        extraLines,
        requestOrigin,
      });
      return;
    }

    case 'check_unpaid':
      await handleUnpaidQuery(db, chatId, data.keyword || undefined);
      return;

    case 'check_product_price': {
      const info = await db.checkProductPrice(data.productName);
      if (!info) {
        await sendMessage(chatId, `⚠️ Barang <b>${esc(data.productName)}</b> tidak ditemukan di master barang.`);
        return;
      }
      const histText =
        info.history.length > 0
          ? '\n\n<b>Riwayat Perubahan Harga (Maks. 5):</b>\n' +
            info.history
              .map(
                (h, i) =>
                  `${i + 1}. ${new Date(h.createdAt).toLocaleDateString('id-ID')} (${esc(h.source)}): Modal ${fmtRp(h.oldBuyPrice)} → <b>${fmtRp(h.newBuyPrice)}</b> | Jual ${fmtRp(h.oldSellPrice)} → <b>${fmtRp(h.newSellPrice)}</b>`
              )
              .join('\n')
          : '\n\n<i>Belum ada riwayat perubahan harga.</i>';
      await sendMessage(
        chatId,
        `🏷️ <b>Info Harga Barang</b>\nNama: <b>${esc(info.name)}</b> (${esc(info.unit)})\nStok: <b>${info.stockQty}</b>\nHarga Modal: <b>${fmtRp(info.buyPrice)}</b>\nHarga Jual: <b>${fmtRp(info.sellPrice)}</b>${histText}`
      );
      return;
    }

    case 'record_purchase': {
      const lines = [
        `🛒 <b>Catat Pembelian Barang</b>`,
        `Barang: <b>${esc(data.productName)}</b>`,
        `Qty: <b>${data.qty} ${esc(data.unit || 'PCS')}</b>`,
        `Harga Beli Satuan: <b>${fmtRp(data.buyPrice || 0)}</b>`,
        `Total Beli: <b>${fmtRp((data.qty || 1) * (data.buyPrice || 0))}</b>`,
        data.supplierName ? `Supplier: ${esc(data.supplierName)}` : '',
        `Tanggal: ${data.purchaseDate || 'hari ini'}`,
      ].filter(Boolean);
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'update_product_price': {
      const lines = [
        `💲 <b>Update Harga Barang</b>`,
        `Barang: <b>${esc(data.productName)}</b>`,
        data.buyPrice != null ? `Harga Modal Baru: <b>${fmtRp(data.buyPrice)}</b>` : '',
        data.sellPrice != null ? `Harga Jual Baru: <b>${fmtRp(data.sellPrice)}</b>` : '',
      ].filter(Boolean);
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'delete_doc': {
      if (user.role === 'staff') {
        await sendMessage(chatId, '⛔ Hanya peran <b>Owner</b> atau <b>Finance</b> yang dapat menghapus dokumen.');
        return;
      }
      await sendMessage(
        chatId,
        `⚠️ Yakin ingin menghapus dokumen <code>${esc(data.docNumber)}</code>? Dokumen akan hilang dari daftar aktif web.`,
        [
          [
            { text: '✅ Ya, Hapus Dokumen', callback_data: `confirm_del:${data.docNumber}` },
            { text: '❌ Batal', callback_data: 'cancel' },
          ],
        ]
      );
      return;
    }

    case 'record_payment': {
      const matches = await db.findInvoicesForPayment({
        docNumber: data.docNumber || undefined,
        clientName: data.clientName || undefined,
      });
      if (matches.length === 0) {
        await sendMessage(chatId, '⚠️ Tidak ada invoice belum bayar yang cocok. Cek nomor invoice atau nama klien dengan /unpaid.');
        return;
      }
      if (matches.length > 1) {
        const list = matches
          .slice(0, 8)
          .map((m, i) => `${i + 1}. <code>${esc(m.docNumber)}</code> - ${esc(m.clientName)} (${fmtRp(m.grandTotal)})`)
          .join('\n');
        await sendMessage(chatId, `🔎 Ada ${matches.length} invoice yang cocok. Sebutkan nomor invoice yang dimaksud:\n\n${list}`);
        return;
      }
      const inv = matches[0];
      const pending = { ...data, invoiceId: inv.id, docNumber: inv.docNumber, clientName: inv.clientName, grandTotal: inv.grandTotal };
      const settled = data.amountPaid + (data.pph23Withheld || 0);
      const lines = [
        `💵 <b>Catat Pembayaran Invoice</b>`,
        `Invoice: <code>${esc(inv.docNumber)}</code>`,
        `Klien: ${esc(inv.clientName)}`,
        `Total tagihan: ${fmtRp(inv.grandTotal)}`,
        `Diterima: <b>${fmtRp(data.amountPaid)}</b>`,
        data.pph23Withheld ? `PPh 23 dipotong: ${fmtRp(data.pph23Withheld)}${data.bupotNumber ? ` (Bupot ${esc(data.bupotNumber)})` : ''}` : '',
        data.paymentMethod ? `Metode: ${esc(data.paymentMethod)}` : '',
        `Tanggal: ${data.paymentDate || 'hari ini'}`,
        settled >= inv.grandTotal - 1
          ? '✅ Status invoice menjadi <b>Sudah Dibayar</b>.'
          : `⚠️ Pembayaran sebagian, sisa ${fmtRp(inv.grandTotal - settled)}. Kas tercatat, status invoice tetap Belum Dibayar.`,
      ].filter(Boolean);
      await askConfirmation(db, chatId, user, intent, pending, lines.join('\n'));
      return;
    }

    case 'record_cash_tx': {
      const lines = [
        `🏦 <b>Catat Transaksi Kas & Bank</b>`,
        `Jenis: <b>${data.txType === 'income' ? 'Uang Masuk' : 'Uang Keluar'}</b>`,
        `Nominal: <b>${fmtRp(data.amount)}</b>`,
        `Keterangan: ${esc(data.description)}`,
        data.categoryAccountCode ? `Akun: <code>${esc(data.categoryAccountCode)}</code>` : `Akun: otomatis (${data.txType === 'income' ? '4-1001' : '5-1001'})`,
        data.fiscalTag ? `Tag fiskal: ${esc(String(data.fiscalTag).toUpperCase())}` : '',
        `Tanggal: ${data.txDate || 'hari ini'}`,
      ].filter(Boolean);
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'create_fixed_asset': {
      const lines = [
        `🏗️ <b>Tambah Aset Tetap</b>`,
        `Nama: ${esc(data.assetName)}`,
        `Tanggal perolehan: ${data.acquisitionDate || 'hari ini'}`,
        `Harga perolehan: <b>${fmtRp(data.acquisitionCost)}</b>`,
        `Masa manfaat: ${data.commercialLifeYears} tahun`,
        `Kelompok fiskal: ${FISCAL_GROUP_LABEL[data.fiscalGroup] || esc(data.fiscalGroup)}`,
      ];
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'create_client': {
      const lines = [
        `🏢 <b>Tambah Master Klien</b>`,
        `Perusahaan: <b>${esc(data.companyName)}</b>`,
        data.npwp ? `NPWP: ${esc(data.npwp)}` : '',
        data.address ? `Alamat: ${esc(data.address)}` : '',
        data.email ? `Email: ${esc(data.email)}` : '',
        data.phoneWa ? `WhatsApp: ${esc(data.phoneWa)}` : '',
        data.picName ? `PIC: ${esc(data.picName)}` : '',
      ].filter(Boolean);
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'create_product': {
      const lines = [
        `📦 <b>Tambah Master Barang</b>`,
        `Nama: <b>${esc(data.name)}</b>`,
        `Satuan: ${esc(data.unit)}`,
        `Harga beli: ${fmtRp(data.buyPrice)}`,
        `Harga jual: <b>${fmtRp(data.sellPrice)}</b>`,
        `Stok awal: ${data.stockQty}`,
      ];
      await askConfirmation(db, chatId, user, intent, data, lines.join('\n'));
      return;
    }

    case 'create_user': {
      if (user.role !== 'owner') {
        await sendMessage(chatId, '⛔ Hanya <b>Owner</b> yang dapat menambahkan user baru.');
        return;
      }
      if (!data.role) {
        await db.upsertSession(chatId, user.id, 'add_user', 'await_role', data);
        await sendMessage(chatId, `Pilih peran untuk <b>${esc(data.fullName)}</b>:`, [
          [
            { text: '👑 Owner', callback_data: 'user_role:owner' },
            { text: '💼 Finance', callback_data: 'user_role:finance' },
            { text: '👷 Staff', callback_data: 'user_role:staff' },
          ],
          [{ text: '❌ Batal', callback_data: 'cancel' }],
        ]);
        return;
      }
      await askUserConfirmation(db, chatId, user, data);
      return;
    }
  }
}

async function askUserConfirmation(
  db: BotDbAdapter,
  chatId: number,
  user: BotDbUser,
  d: Record<string, any>
) {
  const lines = [
    `👥 <b>Konfirmasi Tambah User Baru</b>`,
    `Nama: <b>${esc(d.fullName)}</b>`,
    d.telegramUsername ? `Username: @${esc(d.telegramUsername)}` : '',
    d.phoneNumber ? `No. HP: <code>${esc(d.phoneNumber)}</code>` : '',
    `Peran: <b>${String(d.role).toUpperCase()}</b>`,
    d.role === 'owner'
      ? '\n⚠️ <b>Peringatan:</b> Peran Owner memiliki akses penuh (kelola user, hapus dokumen, pengaturan perusahaan, dan SPT).'
      : '',
  ].filter(Boolean);
  await db.upsertSession(chatId, user.id, 'ai_pending', 'await_confirm', {
    intent: 'create_user',
    data: d,
  });
  await sendMessage(chatId, lines.join('\n'), [
    [
      { text: '✅ Konfirmasi & Simpan User', callback_data: 'ai_confirm' },
      { text: '❌ Batal', callback_data: 'cancel' },
    ],
  ]);
}

async function askConfirmation(
  db: BotDbAdapter,
  chatId: number,
  user: BotDbUser,
  intent: AiIntent,
  data: Record<string, any>,
  summary: string
) {
  await db.upsertSession(chatId, user.id, 'ai_pending', 'await_confirm', { intent, data });
  await sendMessage(chatId, `${summary}\n\n<i>Periksa data di atas sebelum disimpan.</i>`, [
    [
      { text: '✅ Konfirmasi & Simpan ke Web', callback_data: 'ai_confirm' },
      { text: '❌ Batal', callback_data: 'cancel' },
    ],
  ]);
}

async function executePending(
  db: BotDbAdapter,
  user: BotDbUser,
  intent: AiIntent,
  d: Record<string, any>
): Promise<string> {
  const isFinance = FINANCE_INTENTS.has(intent);
  if (isFinance && user.role === 'staff') {
    return '⛔ Tidak memiliki izin untuk menyimpan transaksi keuangan.';
  }

  try {
    switch (intent) {
      case 'record_payment': {
        const r = await db.recordPayment({
          invoiceId: d.invoiceId,
          amountPaid: d.amountPaid,
          paymentDate: d.paymentDate,
          paymentMethod: d.paymentMethod,
          pph23Withheld: d.pph23Withheld,
          bupotNumber: d.bupotNumber,
        });
        return r.markedPaid
          ? `✅ Pembayaran <b>${fmtRp(d.amountPaid)}</b> untuk <code>${esc(r.docNumber)}</code> tersimpan. Invoice kini <b>Sudah Dibayar</b> dan jurnal kas tercatat di Web.`
          : `✅ Pembayaran sebagian <b>${fmtRp(d.amountPaid)}</b> untuk <code>${esc(r.docNumber)}</code> tercatat di jurnal kas. Sisa tagihan ${fmtRp(r.remaining)}.`;
      }
      case 'record_cash_tx': {
        const r = await db.recordCashTx({
          txType: d.txType,
          amount: d.amount,
          description: d.description,
          categoryAccountCode: d.categoryAccountCode,
          txDate: d.txDate,
          fiscalTag: d.fiscalTag,
        });
        return `✅ Transaksi ${d.txType === 'income' ? 'masuk' : 'keluar'} <b>${fmtRp(d.amount)}</b> tercatat di Kas & Bank (akun <code>${r.accountCode}</code>).`;
      }
      case 'create_fixed_asset': {
        const r = await db.createFixedAsset({
          assetName: d.assetName,
          acquisitionDate: d.acquisitionDate,
          acquisitionCost: d.acquisitionCost,
          commercialLifeYears: d.commercialLifeYears,
          fiscalGroup: d.fiscalGroup,
        });
        return `✅ Aset tetap <b>${esc(d.assetName)}</b> tersimpan dengan kode <code>${r.assetCode}</code>.`;
      }
      case 'create_client':
        await db.createClient({
          companyName: d.companyName,
          npwp: d.npwp,
          address: d.address,
          email: d.email,
          phoneWa: d.phoneWa,
          picName: d.picName,
        });
        return `✅ Klien <b>${esc(d.companyName)}</b> ditambahkan ke master klien.`;
      case 'create_product':
        await db.createProduct({
          name: d.name,
          unit: d.unit,
          buyPrice: d.buyPrice,
          sellPrice: d.sellPrice,
          stockQty: d.stockQty,
        });
        return `✅ Barang <b>${esc(d.name)}</b> ditambahkan ke master barang.`;
      case 'record_purchase': {
        const res = await db.recordPurchase({
          productName: d.productName,
          qty: d.qty,
          unit: d.unit,
          buyPrice: d.buyPrice,
          supplierName: d.supplierName,
          purchaseDate: d.purchaseDate,
          notes: d.notes,
          createdBy: user.fullName,
        });
        return `✅ Pembelian <b>${esc(res.productName)}</b> (${d.qty} ${esc(d.unit || 'PCS')}) tercatat. Stok kini: <b>${res.newStock}</b>.`;
      }
      case 'update_product_price': {
        const res = await db.updateProductPrice({
          productName: d.productName,
          buyPrice: d.buyPrice,
          sellPrice: d.sellPrice,
          changedBy: user.fullName,
        });
        return `✅ Harga <b>${esc(res.name)}</b> diperbarui (Modal: <b>${fmtRp(res.buyPrice)}</b> | Jual: <b>${fmtRp(res.sellPrice)}</b>) &amp; tercatat ke riwayat harga.`;
      }
      case 'create_user': {
        if (user.role !== 'owner') return '⛔ Hanya Owner yang dapat menambahkan user baru.';
        const created = await db.createPendingBotUser({
          fullName: d.fullName,
          telegramUsername: d.telegramUsername,
          phoneNumber: d.phoneNumber,
          role: d.role,
        });
        const link = `https://t.me/doklpj_bot?start=act_${created.activationToken}`;
        const webCreds = created.webEmail
          ? `\n\n🌐 <b>Login Web LontarERP:</b>\nEmail: <code>${esc(created.webEmail)}</code>\nPassword Awal: <code>${esc(created.webPassword)}</code>`
          : '';
        return `✅ User <b>${esc(d.fullName)}</b> (${String(d.role).toUpperCase()}) berhasil didaftarkan.${webCreds}\n\n🔗 Kirim link aktivasi Bot 1-klik ini ke user tersebut:\n${link}`;
      }
      default:
        return '⚠️ Jenis data tidak dikenali.';
    }
  } catch (err: any) {
    console.error('Eksekusi intent AI gagal:', err);
    return `⚠️ Data gagal disimpan: ${esc(err?.message || 'kesalahan tidak diketahui')}`;
  }
}

async function showMainMenu(chatId: number, fullName: string, role?: string) {
  const rows: InlineButton[][] = [
    [
      { text: '➕ Buat Invoice', callback_data: 'create:invoice' },
      { text: '🚚 Surat Jalan', callback_data: 'create:surat_jalan' },
    ],
    [{ text: '📄 Surat Penawaran', callback_data: 'create:penawaran' }],
    [{ text: '💰 Cek Invoice Belum Bayar', callback_data: 'menu:unpaid' }],
    [{ text: '🗑️ Hapus Dokumen Transaksi', callback_data: 'menu:delete' }],
  ];
  if (role === 'owner') {
    rows.push([{ text: '👥 Tambah User Baru', callback_data: 'menu:add_user' }]);
  }
  await sendMessage(
    chatId,
    `👋 Halo <b>${esc(fullName)}</b> - Menu Transaksi <b>LontarERP</b>:\n\nKetik perintah bebas, contoh:\n• <i>invoice PT Maju 10 kertas A4 @55000</i>\n• <i>PT Maju bayar lunas INV/LPJ/XI/0001</i>\n• <i>catat beli ATK 250rb</i>\n\nPerintah: <code>/unpaid [No. Invoice / Nama PT]</code>, <code>/model</code>`,
    rows
  );
}

async function handleUnpaidQuery(db: BotDbAdapter, chatId: number, keyword?: string) {
  const rows = await db.queryUnpaidInvoices(keyword);
  if (rows.length === 0) {
    await sendMessage(
      chatId,
      keyword
        ? `✅ Tidak ada invoice belum terbayar yang cocok dengan pencarian <code>${esc(keyword)}</code>.`
        : '✅ Semua invoice sudah lunas!'
    );
    return;
  }

  const totalOutstanding = rows.reduce((sum, r) => sum + Number(r.outstanding_amount || 0), 0);
  const lines = rows.slice(0, 20).map(
    (r, i) =>
      `${i + 1}. <code>${esc(r.doc_number)}</code> - <b>${esc(r.client_name)}</b>\n    Sisa: <b>${fmtRp(r.outstanding_amount)}</b> (${r.doc_date})`
  );

  const header = keyword
    ? `💰 <b>Invoice Belum Terbayar (Filter: ${esc(keyword)})</b>`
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
    aiKeysConfigured: [
      process.env.GEMINI_API_KEY_1,
      process.env.GEMINI_API_KEY_2,
      process.env.GEMINI_API_KEY,
    ].filter(Boolean).length,
  });
}

export const POST = createTelegramWebhookHandler(supabaseBotDb);
