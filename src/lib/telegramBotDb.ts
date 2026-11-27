import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { terbilangRupiah } from '@/lib/terbilang';
import type { RenderDocPayload } from '@/lib/documentRenderer';

export interface BotDbUser {
  id: string;
  fullName: string;
  role: 'owner' | 'finance' | 'staff';
}

export interface BotDbAdapter {
  findUserByChatId(chatId: number): Promise<BotDbUser | null>;
  claimOwnerByPin(chatId: number, fullName: string, pin: string): Promise<BotDbUser | null>;
  getSession(chatId: number): Promise<{ current_flow: string; step: string; draft_payload: any } | null>;
  upsertSession(chatId: number, userId: string, flow: string, step: string, payload: any): Promise<void>;
  getCompanySettings(): Promise<{
    companyName: string;
    address: string;
    isPkp: boolean;
    invoicePrefix: string;
    suratJalanPrefix: string;
    penawaranPrefix: string;
  }>;
  createDraftDocument(payload: any): Promise<{ id: string; docNumber: string; renderPayload: RenderDocPayload }>;
  getDraftRenderPayload(docId: string): Promise<RenderDocPayload | null>;
  approveDocument(docId: string): Promise<RenderDocPayload>;
  attachApprovedPdfUrl(docId: string, pdfBytes: Uint8Array): Promise<string | null>;
  softDeleteDocument(docNumberOrId: string, userId: string): Promise<{ docNumber: string } | null>;
  queryUnpaidInvoices(
    keyword?: string
  ): Promise<{ doc_number: string; client_name: string; doc_date: string; outstanding_amount: number }[]>;
}

function getBotSupabaseClient() {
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

// Penyimpanan memori sementara apabila tabel telegram_sessions belum dimigrasikan di Supabase
const memorySessions = new Map<number, { current_flow: string; step: string; draft_payload: any }>();
const memoryDrafts = new Map<string, any>();
const memoryChatUsers = new Map<number, BotDbUser>();

async function buildNextDocNumber(
  sb: ReturnType<typeof getBotSupabaseClient>,
  docType: 'invoice' | 'surat_jalan' | 'penawaran',
  clientName: string,
  prefixes: { invoicePrefix: string; suratJalanPrefix: string; penawaranPrefix: string }
): Promise<string> {
  const today = new Date();
  const month = today.getMonth() + 1;
  const year = today.getFullYear();
  const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const romanMonth = romanMonths[month - 1];

  const prefix =
    docType === 'invoice'
      ? prefixes.invoicePrefix
      : docType === 'penawaran'
      ? prefixes.penawaranPrefix
      : prefixes.suratJalanPrefix;

  const webType =
    docType === 'invoice'
      ? 'Invoice'
      : docType === 'penawaran'
      ? 'Surat Penawaran'
      : 'Surat Jalan';

  const cleanName = clientName.replace(/^(PT\.?|CV\.?|UD\.?)\s+/i, '').trim();
  const initials = cleanName
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .join('');

  let nextNum = 1;
  try {
    const { data } = await sb
      .from('documents')
      .select('nomor_internal, created_at')
      .eq('tipe_dokumen', webType)
      .gte('tanggal_dokumen', `${year}-${String(month).padStart(2, '0')}-01`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (data && data.length > 0) {
      const lastDigits = String(data[0].nomor_internal || '').split('/').pop();
      nextNum = (parseInt(lastDigits || '0', 10) || 0) + 1;
    }
  } catch {
    nextNum = Math.floor(Date.now() / 1000) % 10000;
  }

  const formatNum = String(nextNum).padStart(4, '0');
  return initials
    ? `${prefix}/${initials}/${romanMonth}/${formatNum}`
    : `${prefix}/${romanMonth}/${formatNum}`;
}

export const supabaseBotDb: BotDbAdapter = {
  async findUserByChatId(chatId: number) {
    const sb = getBotSupabaseClient();
    try {
      const { data, error } = await sb
        .from('user_profiles')
        .select('id, full_name, role, is_active')
        .eq('telegram_chat_id', chatId)
        .maybeSingle();

      if (!error && data && data.is_active !== false) {
        return {
          id: String(data.id),
          fullName: data.full_name || 'Pengguna LontarERP',
          role: (data.role === 'owner' || data.role === 'finance' ? data.role : 'staff') as
            | 'owner'
            | 'finance'
            | 'staff',
        };
      }
    } catch {
      // Fallback memory whitelist
    }
    return memoryChatUsers.get(chatId) || null;
  },

  async claimOwnerByPin(chatId: number, fullName: string, pin: string) {
    if (pin.trim() !== '369369') return null;
    const sb = getBotSupabaseClient();
    const userId = crypto.randomUUID();
    const cleanName = fullName.trim() || 'Owner LontarERP';

    const claimedUser: BotDbUser = {
      id: userId,
      fullName: cleanName,
      role: 'owner',
    };
    memoryChatUsers.set(chatId, claimedUser);

    try {
      const { data: existing } = await sb
        .from('user_profiles')
        .select('id, full_name')
        .eq('telegram_chat_id', chatId)
        .maybeSingle();

      if (existing) {
        await sb
          .from('user_profiles')
          .update({ role: 'owner', is_active: true })
          .eq('id', existing.id);
        return {
          id: String(existing.id),
          fullName: existing.full_name || cleanName,
          role: 'owner',
        };
      }

      const { data: inserted } = await sb
        .from('user_profiles')
        .insert([
          {
            id: userId,
            email: `tg_${chatId}@lpj.co.id`,
            full_name: cleanName,
            role: 'owner',
            is_active: true,
            telegram_chat_id: chatId,
          },
        ])
        .select('id')
        .maybeSingle();

      if (inserted?.id) {
        claimedUser.id = String(inserted.id);
      }
    } catch {
      // Disimpan di memoryChatUsers bila tabel user_profiles belum dimigrasikan
    }

    return claimedUser;
  },

  async getSession(chatId: number) {
    const sb = getBotSupabaseClient();
    try {
      const { data, error } = await sb
        .from('telegram_sessions')
        .select('current_flow, step, draft_payload')
        .eq('chat_id', chatId)
        .maybeSingle();

      if (!error && data) {
        return {
          current_flow: data.current_flow,
          step: data.step,
          draft_payload: data.draft_payload || {},
        };
      }
    } catch {
      // Fallback memory
    }
    return memorySessions.get(chatId) || null;
  },

  async upsertSession(chatId: number, userId: string, flow: string, step: string, payload: any) {
    memorySessions.set(chatId, { current_flow: flow, step, draft_payload: payload });
    const sb = getBotSupabaseClient();
    try {
      await sb.from('telegram_sessions').upsert(
        [
          {
            chat_id: chatId,
            user_id: userId && userId.length === 36 ? userId : null,
            current_flow: flow,
            step,
            draft_payload: payload || {},
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'chat_id' }
      );
    } catch {
      // Ignore if table not created yet
    }
  },

  async getCompanySettings() {
    const sb = getBotSupabaseClient();
    try {
      const { data } = await sb.from('company_settings').select('*').limit(1).maybeSingle();
      if (data) {
        return {
          companyName: data.company_name || DEFAULT_COMPANY_SETTINGS.company_name,
          address: data.address || DEFAULT_COMPANY_SETTINGS.address,
          isPkp: data.is_pkp !== false,
          invoicePrefix: data.invoice_prefix || DEFAULT_COMPANY_SETTINGS.invoice_prefix,
          suratJalanPrefix: data.surat_jalan_prefix || DEFAULT_COMPANY_SETTINGS.surat_jalan_prefix,
          penawaranPrefix: data.penawaran_prefix || DEFAULT_COMPANY_SETTINGS.penawaran_prefix,
        };
      }
    } catch {
      // Fallback default
    }
    return {
      companyName: DEFAULT_COMPANY_SETTINGS.company_name,
      address: DEFAULT_COMPANY_SETTINGS.address,
      isPkp: DEFAULT_COMPANY_SETTINGS.is_pkp,
      invoicePrefix: DEFAULT_COMPANY_SETTINGS.invoice_prefix,
      suratJalanPrefix: DEFAULT_COMPANY_SETTINGS.surat_jalan_prefix,
      penawaranPrefix: DEFAULT_COMPANY_SETTINGS.penawaran_prefix,
    };
  },

  async createDraftDocument(payload: any) {
    const sb = getBotSupabaseClient();
    const company = await this.getCompanySettings();
    const docDate = new Date().toISOString().split('T')[0];
    const docNumber = await buildNextDocNumber(sb, payload.docType, payload.clientName, company);

    const isSj = payload.docType === 'surat_jalan';
    const renderPayload: RenderDocPayload = {
      docType: payload.docType,
      docNumber,
      docDate,
      companyName: company.companyName,
      companyAddress: company.address,
      clientName: payload.clientName,
      items: payload.items,
      subtotal: isSj ? 0 : payload.subtotal,
      salesDiscount: isSj ? 0 : payload.salesDiscount,
      dppNilaiLain: isSj ? 0 : payload.dppNilaiLain,
      ppnAmount: isSj ? 0 : payload.ppnAmount,
      grandTotal: isSj ? 0 : payload.grandTotal,
      terbilang: isSj ? 'Nol Rupiah' : payload.terbilang || terbilangRupiah(payload.grandTotal),
    };

    let draftId = crypto.randomUUID();
    memoryDrafts.set(draftId, renderPayload);

    try {
      const { data } = await sb
        .from('transaction_documents')
        .insert([
          {
            id: draftId,
            doc_type: payload.docType,
            doc_number: docNumber,
            doc_date: docDate,
            client_name: payload.clientName,
            items: payload.items,
            subtotal: renderPayload.subtotal,
            sales_discount: renderPayload.salesDiscount,
            dpp_nilai_lain: renderPayload.dppNilaiLain,
            ppn_amount: renderPayload.ppnAmount,
            grand_total: renderPayload.grandTotal,
            payment_status: 'unpaid',
            approval_status: 'draft_telegram',
            source_channel: 'telegram',
          },
        ])
        .select('id')
        .maybeSingle();

      if (data?.id) {
        draftId = String(data.id);
        memoryDrafts.set(draftId, renderPayload);
      }
    } catch {
      // Tetap tersimpan di memoryDrafts / telegram_sessions
    }

    return { id: draftId, docNumber, renderPayload };
  },

  async getDraftRenderPayload(docId: string) {
    if (memoryDrafts.has(docId)) {
      return memoryDrafts.get(docId)!;
    }

    const sb = getBotSupabaseClient();
    const company = await this.getCompanySettings();
    try {
      const { data } = await sb
        .from('transaction_documents')
        .select('*')
        .eq('id', docId)
        .maybeSingle();

      if (data) {
        return {
          docType: data.doc_type,
          docNumber: data.doc_number,
          docDate: data.doc_date,
          companyName: company.companyName,
          companyAddress: company.address,
          clientName: data.client_name,
          items: Array.isArray(data.items) ? data.items : [],
          subtotal: Number(data.subtotal) || 0,
          salesDiscount: Number(data.sales_discount) || 0,
          dppNilaiLain: Number(data.dpp_nilai_lain) || 0,
          ppnAmount: Number(data.ppn_amount) || 0,
          grandTotal: Number(data.grand_total) || 0,
          terbilang: terbilangRupiah(Number(data.grand_total) || 0),
        };
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async approveDocument(docId: string) {
    const sb = getBotSupabaseClient();
    const draft = await this.getDraftRenderPayload(docId);
    if (!draft) {
      throw new Error('Draft dokumen tidak ditemukan atau sudah kedaluwarsa.');
    }

    // 1. Cari atau buat klien di tabel clients agar tersinkronisasi penuh dengan Web
    let clientId: number | null = null;
    const { data: existingClient } = await sb
      .from('clients')
      .select('id')
      .ilike('nama_perusahaan', draft.clientName.trim())
      .limit(1)
      .maybeSingle();

    if (existingClient?.id) {
      clientId = Number(existingClient.id);
    } else {
      const { data: newClient, error: clientErr } = await sb
        .from('clients')
        .insert([
          {
            nama_perusahaan: draft.clientName.trim(),
            alamat_lengkap: '-',
          },
        ])
        .select('id')
        .single();
      if (!clientErr && newClient?.id) {
        clientId = Number(newClient.id);
      }
    }

    // 2. Simpan dokumen berstatus approved ke tabel utama documents + document_items untuk Web
    const webType =
      draft.docType === 'invoice'
        ? 'Invoice'
        : draft.docType === 'penawaran'
        ? 'Surat Penawaran'
        : 'Surat Jalan';

    let webDocId: number | null = null;
    if (clientId !== null) {
      const baseInsert: any = {
        nomor_internal: draft.docNumber,
        tanggal_dokumen: draft.docDate,
        tipe_dokumen: webType,
        client_id: clientId,
        dpp_amount: draft.subtotal - draft.salesDiscount,
        ppn_rate: draft.ppnAmount > 0 ? 11 : 0,
        ppn_amount: draft.ppnAmount,
        grand_total: draft.grandTotal,
        status_pembayaran: webType === 'Invoice' ? 'Belum Dibayar' : null,
        kategori_akun: webType === 'Invoice' ? '4-1002' : null,
        approval_status: 'approved',
        source_channel: 'telegram',
      };

      let { data: insertedDoc, error: docErr } = await sb
        .from('documents')
        .insert([baseInsert])
        .select('id')
        .maybeSingle();

      if (docErr) {
        const { approval_status, source_channel, ...legacyInsert } = baseInsert;
        const retry = await sb
          .from('documents')
          .insert([legacyInsert])
          .select('id')
          .maybeSingle();
        insertedDoc = retry.data;
      }

      if (insertedDoc?.id) {
        webDocId = Number(insertedDoc.id);
        const lineRows = draft.items.map((it) => ({
          document_id: webDocId,
          nama_barang_jasa: it.description,
          qty: it.qty,
          satuan: 'Pcs',
          harga_satuan: it.unitPrice,
          diskon_item: 0,
        }));
        await sb.from('document_items').insert(lineRows);
      }
    }

    // 3. Tandai transaction_documents sebagai approved
    try {
      await sb
        .from('transaction_documents')
        .update({
          approval_status: 'approved',
          approved_at: new Date().toISOString(),
          client_id: clientId,
          web_document_id: webDocId,
        })
        .eq('id', docId);
    } catch {
      // Ignore if table not created yet
    }

    // 4. Tambah notifikasi aktivitas di Web
    try {
      await sb.from('notifications').insert([
        {
          title: `Dokumen Telegram Disetujui`,
          message: `${webType} ${draft.docNumber} (${draft.clientName}) dibuat via Bot Telegram`,
          type: 'success',
        },
      ]);
    } catch {
      // Ignore
    }

    return draft;
  },

  async attachApprovedPdfUrl(docId: string, pdfBytes: Uint8Array) {
    const sb = getBotSupabaseClient();
    try {
      const draft = await this.getDraftRenderPayload(docId);
      if (!draft) return null;
      const safeName = `TG-${draft.docNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}.pdf`;
      const { error: upErr } = await sb.storage
        .from('arsip-pdf')
        .upload(safeName, pdfBytes, { contentType: 'application/pdf', upsert: true });

      if (upErr) return null;

      const { data: pub } = sb.storage.from('arsip-pdf').getPublicUrl(safeName);
      const publicUrl = pub?.publicUrl || null;

      if (publicUrl) {
        await sb
          .from('documents')
          .update({ file_url: publicUrl })
          .eq('nomor_internal', draft.docNumber);

        await sb
          .from('transaction_documents')
          .update({ pdf_url: publicUrl })
          .eq('id', docId)
          .then(() => {}, () => {});
      }
      return publicUrl;
    } catch {
      return null;
    }
  },

  async softDeleteDocument(docNumberOrId: string, userId: string) {
    const sb = getBotSupabaseClient();
    const target = docNumberOrId.trim();
    const nowIso = new Date().toISOString();
    let foundNumber: string | null = null;

    // 1. Soft-delete pada tabel documents utama Web
    const { data: webDoc } = await sb
      .from('documents')
      .select('id, nomor_internal')
      .ilike('nomor_internal', target)
      .maybeSingle();

    if (webDoc?.id) {
      foundNumber = webDoc.nomor_internal;
      const { error: softErr } = await sb
        .from('documents')
        .update({
          deleted_at: nowIso,
          deleted_by: userId && userId.length === 36 ? userId : null,
        })
        .eq('id', webDoc.id);

      if (softErr) {
        // Fallback apabila kolom deleted_at belum dimigrasikan
        await sb.from('documents').delete().eq('id', webDoc.id);
      }
    }

    // 2. Soft-delete pada transaction_documents
    try {
      const { data: txDoc } = await sb
        .from('transaction_documents')
        .select('id, doc_number')
        .ilike('doc_number', target)
        .is('deleted_at', null)
        .maybeSingle();

      if (txDoc?.id) {
        foundNumber = foundNumber || txDoc.doc_number;
        await sb
          .from('transaction_documents')
          .update({
            deleted_at: nowIso,
            deleted_by: userId && userId.length === 36 ? userId : null,
          })
          .eq('id', txDoc.id);
      }
    } catch {
      // Ignore
    }

    return foundNumber ? { docNumber: foundNumber } : null;
  },

  async queryUnpaidInvoices(keyword?: string) {
    const sb = getBotSupabaseClient();
    const resultsMap = new Map<
      string,
      { doc_number: string; client_name: string; doc_date: string; outstanding_amount: number }
    >();

    // Ambil dari tabel utama Web (documents)
    try {
      const { data: webDocs } = await sb
        .from('documents')
        .select('nomor_internal, tanggal_dokumen, grand_total, status_pembayaran, approval_status, deleted_at, clients(nama_perusahaan)')
        .eq('tipe_dokumen', 'Invoice')
        .eq('status_pembayaran', 'Belum Dibayar')
        .order('tanggal_dokumen', { ascending: true });

      (webDocs || []).forEach((d: any) => {
        if (d.deleted_at) return;
        if (d.approval_status && d.approval_status !== 'approved') return;
        const clientName = d.clients?.nama_perusahaan || '-';
        resultsMap.set(d.nomor_internal, {
          doc_number: d.nomor_internal,
          client_name: clientName,
          doc_date: d.tanggal_dokumen,
          outstanding_amount: Number(d.grand_total) || 0,
        });
      });
    } catch {
      // Ignore
    }

    // Ambil juga dari view v_unpaid_invoices jika ada
    try {
      const { data: viewDocs } = await sb.from('v_unpaid_invoices').select('*');
      (viewDocs || []).forEach((v: any) => {
        if (!resultsMap.has(v.doc_number)) {
          resultsMap.set(v.doc_number, {
            doc_number: v.doc_number,
            client_name: v.client_name,
            doc_date: v.doc_date,
            outstanding_amount: Number(v.outstanding_amount) || 0,
          });
        }
      });
    } catch {
      // Ignore
    }

    const allRows = Array.from(resultsMap.values());
    if (!keyword || !keyword.trim()) return allRows;

    const q = keyword.trim().toLowerCase();
    return allRows.filter(
      (r) =>
        r.doc_number.toLowerCase().includes(q) ||
        r.client_name.toLowerCase().includes(q)
    );
  },
};
