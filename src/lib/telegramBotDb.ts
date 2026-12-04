import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { terbilangRupiah } from '@/lib/terbilang';
import type { RenderDocPayload } from '@/lib/documentRenderer';
import { formatOfficialDocNumber, extractSequenceFromDocNumber, normalizeProductName } from '@/lib/docNumbering';
import { newActivationToken, normalizePhone, normalizeTelegramUsername } from '@/lib/userIdentity';
import { toSmartTitleCase, toUpperCode, formatItemDescription } from '@/lib/textFormat';
import { lookupClientByName } from '@/lib/clientLookup';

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
  approveDocument(docId: string, fallbackDraft?: RenderDocPayload): Promise<RenderDocPayload>;
  attachApprovedPdfUrl(docId: string, pdfBytes: Uint8Array): Promise<string | null>;
  softDeleteDocument(docNumberOrId: string, userId: string): Promise<{ docNumber: string } | null>;
  queryUnpaidInvoices(
    keyword?: string
  ): Promise<{ doc_number: string; client_name: string; doc_date: string; outstanding_amount: number }[]>;
  getAiModel(): Promise<string | null>;
  setAiModel(model: string): Promise<void>;
  findInvoicesForPayment(q: { docNumber?: string; clientName?: string }): Promise<PayableInvoice[]>;
  recordPayment(p: RecordPaymentInput): Promise<{ docNumber: string; markedPaid: boolean; remaining: number }>;
  recordCashTx(p: RecordCashTxInput): Promise<{ accountCode: string }>;
  createFixedAsset(p: CreateFixedAssetInput): Promise<{ assetCode: string }>;
  createClient(p: CreateClientInput): Promise<void>;
  createProduct(p: CreateProductInput): Promise<void>;
  recordPurchase(p: {
    productName: string;
    qty: number;
    unit?: string;
    buyPrice?: number;
    supplierName?: string;
    purchaseDate?: string;
    notes?: string;
    createdBy?: string;
  }): Promise<{ productName: string; newStock: number }>;
  checkProductPrice(productName: string): Promise<{
    id: number;
    name: string;
    unit: string;
    buyPrice: number;
    sellPrice: number;
    stockQty: number;
    history: {
      oldBuyPrice: number;
      newBuyPrice: number;
      oldSellPrice: number;
      newSellPrice: number;
      source: string;
      createdAt: string;
    }[];
  } | null>;
  updateProductPrice(p: {
    productName: string;
    buyPrice?: number;
    sellPrice?: number;
    changedBy?: string;
  }): Promise<{ name: string; buyPrice: number; sellPrice: number }>;
  hasActiveOwner(): Promise<boolean>;
  createPendingBotUser(p: {
    fullName: string;
    telegramUsername?: string;
    phoneNumber?: string;
    role: 'owner' | 'finance' | 'staff';
  }): Promise<{ id: string; activationToken: string; webEmail?: string; webPassword?: string }>;
  activateUserByTokenOrUsername(chatId: number, token?: string, username?: string): Promise<BotDbUser | null>;
  activateUserByPhone(chatId: number, phone: string): Promise<BotDbUser | null>;
}

export interface PayableInvoice {
  id: number;
  docNumber: string;
  clientName: string;
  grandTotal: number;
}

export interface RecordPaymentInput {
  invoiceId: number;
  amountPaid: number;
  paymentDate?: string;
  paymentMethod?: string;
  pph23Withheld?: number;
  bupotNumber?: string;
}

export interface RecordCashTxInput {
  txType: 'income' | 'expense';
  amount: number;
  description: string;
  categoryAccountCode?: string;
  txDate?: string;
  fiscalTag?: string | null;
}

export interface CreateFixedAssetInput {
  assetName: string;
  acquisitionDate?: string;
  acquisitionCost: number;
  commercialLifeYears: number;
  fiscalGroup: string;
}

export interface CreateClientInput {
  companyName: string;
  npwp?: string;
  address?: string;
  email?: string;
  phoneWa?: string;
  picName?: string;
}

export interface CreateProductInput {
  name: string;
  sku?: string;
  unit?: string;
  buyPrice?: number;
  sellPrice: number;
  stockQty?: number;
}

const todayIso = () => new Date().toISOString().split('T')[0];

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
  _prefixes: { invoicePrefix: string; suratJalanPrefix: string; penawaranPrefix: string }
): Promise<string> {
  const today = new Date();
  const month = today.getMonth() + 1;
  const year = today.getFullYear();

  const webType =
    docType === 'invoice'
      ? 'Invoice'
      : docType === 'penawaran'
      ? 'Surat Penawaran'
      : 'Surat Jalan';

  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const nextMonthDate = new Date(year, month, 1);
  const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`;

  let nextNum = 1;
  try {
    const [txRes, docRes] = await Promise.all([
      sb
        .from('transaction_documents')
        .select('doc_number')
        .eq('doc_type', docType)
        .gte('doc_date', monthStart)
        .lt('doc_date', nextMonthStart)
        .is('deleted_at', null),
      sb
        .from('documents')
        .select('nomor_internal')
        .eq('tipe_dokumen', webType)
        .gte('tanggal_dokumen', monthStart)
        .lt('tanggal_dokumen', nextMonthStart)
        .is('deleted_at', null),
    ]);

    let maxSeq = 0;
    for (const row of txRes.data || []) {
      maxSeq = Math.max(maxSeq, extractSequenceFromDocNumber(String(row.doc_number || '')));
    }
    for (const row of docRes.data || []) {
      maxSeq = Math.max(maxSeq, extractSequenceFromDocNumber(String(row.nomor_internal || '')));
    }
    nextNum = maxSeq + 1;
  } catch {
    nextNum = 1;
  }

  return formatOfficialDocNumber({
    date: today,
    sequence: nextNum,
    clientName: clientName || 'UMUM',
    docType,
  });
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
    const rawFormattedName = toSmartTitleCase(payload.clientName || '');

    let clientId: number | null = null;
    let resolvedClientName = rawFormattedName;
    let clientAddress =
      payload.clientAddress && payload.clientAddress !== '-'
        ? toSmartTitleCase(payload.clientAddress)
        : '-';
    let clientNpwp = payload.clientNpwp ? toUpperCode(payload.clientNpwp) : '';

    try {
      const matched = await lookupClientByName(rawFormattedName, sb);
      if (matched) {
        clientId = matched.id;
        resolvedClientName = matched.companyName || rawFormattedName;
        if ((!matched.address || matched.address === '-') && clientAddress && clientAddress !== '-') {
          await sb.from('clients').update({ alamat_lengkap: clientAddress }).eq('id', matched.id);
        } else if ((!clientAddress || clientAddress === '-') && matched.address && matched.address !== '-') {
          clientAddress = matched.address;
        }
        if (matched.npwp) {
          clientNpwp = matched.npwp;
        }
      } else if (rawFormattedName) {
        const { data: insertedClient } = await sb
          .from('clients')
          .insert([
            {
              nama_perusahaan: rawFormattedName,
              alamat_lengkap: clientAddress && clientAddress !== '-' ? clientAddress : '-',
            },
          ])
          .select('id')
          .single();
        if (insertedClient?.id) {
          clientId = Number(insertedClient.id);
        }
      }
    } catch {
      // Abaikan jika gagal mengambil/menyimpan detail klien
    }

    const poNumber = payload.poNumber ? toUpperCode(String(payload.poNumber)) : undefined;
    const poDate = payload.poDate ? String(payload.poDate).trim() : undefined;
    const sphModel: 'model_1' | 'model_2' = payload.sphModel === 'model_2' ? 'model_2' : 'model_1';
    const docMeta =
      payload.docType === 'penawaran'
        ? {
            sphModel,
            permintaanNo: payload.permintaanNo ? String(payload.permintaanNo).trim() : undefined,
            permintaanDate: payload.permintaanDate ? String(payload.permintaanDate).trim() : undefined,
            permintaanBagian: payload.permintaanBagian ? toSmartTitleCase(String(payload.permintaanBagian)) : undefined,
            syaratPenyerahan: payload.syaratPenyerahan ? String(payload.syaratPenyerahan).trim() : undefined,
            waktuPengiriman: payload.waktuPengiriman ? String(payload.waktuPengiriman).trim() : undefined,
            offerValidity: payload.offerValidity ? String(payload.offerValidity).trim() : undefined,
            pembayaran: payload.pembayaran ? String(payload.pembayaran).trim() : undefined,
          }
        : undefined;

    const formattedItems = (payload.items || []).map((it: any, idx: number) => ({
      ...it,
      description: formatItemDescription(it.description || ''),
      unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
      notes: it.notes ? toSmartTitleCase(it.notes) : undefined,
      ...(idx === 0
        ? {
            _poNumber: poNumber,
            _poDate: poDate,
            _clientAddress: clientAddress,
            ...(docMeta ? { _sphModel: sphModel, _docMeta: docMeta } : {}),
          }
        : {}),
    }));

    const docDate = new Date().toISOString().split('T')[0];
    const docNumber = toUpperCode(
      await buildNextDocNumber(sb, payload.docType, resolvedClientName, company)
    );

    const isSj = payload.docType === 'surat_jalan';
    const renderPayload: RenderDocPayload = {
      docType: payload.docType,
      docNumber,
      docDate,
      companyName: company.companyName,
      companyAddress: company.address,
      clientName: resolvedClientName,
      clientAddress,
      clientNpwp,
      poNumber,
      poDate,
      items: formattedItems,
      subtotal: isSj ? 0 : payload.subtotal,
      salesDiscount: isSj ? 0 : payload.salesDiscount,
      dppNilaiLain: isSj ? 0 : payload.dppNilaiLain,
      ppnAmount: isSj ? 0 : payload.ppnAmount,
      grandTotal: isSj ? 0 : payload.grandTotal,
      terbilang: isSj ? 'Nol Rupiah' : payload.terbilang || terbilangRupiah(payload.grandTotal),
      penawaranMeta: docMeta,
    };

    let draftId = crypto.randomUUID();
    memoryDrafts.set(draftId, renderPayload);

    try {
      const txInsert: any = {
        id: draftId,
        doc_type: payload.docType,
        doc_number: docNumber,
        doc_date: docDate,
        client_id: clientId,
        client_name: resolvedClientName,
        client_npwp: clientNpwp || null,
        items: formattedItems,
        subtotal: renderPayload.subtotal,
        sales_discount: renderPayload.salesDiscount,
        dpp_nilai_lain: renderPayload.dppNilaiLain,
        ppn_amount: renderPayload.ppnAmount,
        grand_total: renderPayload.grandTotal,
        payment_status: 'unpaid',
        approval_status: 'draft_telegram',
        source_channel: 'telegram',
        sph_model: sphModel,
        doc_meta: docMeta || {},
      };
      let { data, error } = await sb
        .from('transaction_documents')
        .insert([txInsert])
        .select('id')
        .maybeSingle();

      if (error) {
        const { sph_model, doc_meta, ...fallbackInsert } = txInsert;
        const retry = await sb
          .from('transaction_documents')
          .insert([fallbackInsert])
          .select('id')
          .maybeSingle();
        data = retry.data;
      }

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
        const rawItems = Array.isArray(data.items) ? data.items : [];
        const firstMeta = rawItems[0] || {};
        const docMeta = (data.doc_meta && typeof data.doc_meta === 'object' ? data.doc_meta : firstMeta._docMeta) || {};
        const sphModel: 'model_1' | 'model_2' =
          data.sph_model === 'model_2' || docMeta.sphModel === 'model_2' || firstMeta._sphModel === 'model_2'
            ? 'model_2'
            : 'model_1';
        let clientAddress = firstMeta._clientAddress || '-';
        let clientNpwp = data.client_npwp || '';
        try {
          const matched = await lookupClientByName(data.client_name || '', sb);
          if (matched) {
            if (matched.address && matched.address !== '-') clientAddress = matched.address;
            if (matched.npwp) clientNpwp = matched.npwp;
          }
        } catch {
          // Ignore lookup error
        }

        return {
          docType: data.doc_type,
          docNumber: data.doc_number,
          docDate: data.doc_date,
          companyName: company.companyName,
          companyAddress: company.address,
          clientName: data.client_name,
          clientAddress,
          clientNpwp,
          poNumber: firstMeta._poNumber || undefined,
          poDate: firstMeta._poDate || undefined,
          items: rawItems,
          subtotal: Number(data.subtotal) || 0,
          salesDiscount: Number(data.sales_discount) || 0,
          dppNilaiLain: Number(data.dpp_nilai_lain) || 0,
          ppnAmount: Number(data.ppn_amount) || 0,
          grandTotal: Number(data.grand_total) || 0,
          terbilang: terbilangRupiah(Number(data.grand_total) || 0),
          penawaranMeta:
            data.doc_type === 'penawaran'
              ? {
                  ...docMeta,
                  sphModel,
                }
              : undefined,
        };
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async approveDocument(docId: string, fallbackDraft?: RenderDocPayload) {
    const sb = getBotSupabaseClient();
    const loadedDraft = await this.getDraftRenderPayload(docId);
    const draft: RenderDocPayload | null = loadedDraft
      ? {
          ...loadedDraft,
          poNumber: loadedDraft.poNumber || fallbackDraft?.poNumber,
          poDate: loadedDraft.poDate || fallbackDraft?.poDate,
          clientAddress:
            loadedDraft.clientAddress && loadedDraft.clientAddress !== '-'
              ? loadedDraft.clientAddress
              : fallbackDraft?.clientAddress || '-',
          clientNpwp: loadedDraft.clientNpwp || fallbackDraft?.clientNpwp || '',
        }
      : fallbackDraft || null;

    if (!draft) {
      throw new Error('Draft dokumen tidak ditemukan atau sudah kedaluwarsa.');
    }

    // 1. Cari atau buat klien di tabel clients (ILIKE toleran PT/PT./CV) agar tersinkronisasi penuh dengan Web
    let clientId: number | null = null;
    const matchedClient = await lookupClientByName(draft.clientName, sb);

    if (matchedClient?.id) {
      clientId = matchedClient.id;
      draft.clientName = matchedClient.companyName || draft.clientName;
      if (matchedClient.address && matchedClient.address !== '-') {
        draft.clientAddress = matchedClient.address;
      }
      if (matchedClient.npwp) {
        draft.clientNpwp = matchedClient.npwp;
      }
    } else {
      const { data: newClient, error: clientErr } = await sb
        .from('clients')
        .insert([
          {
            nama_perusahaan: toSmartTitleCase(draft.clientName),
            alamat_lengkap:
              draft.clientAddress && draft.clientAddress !== '-'
                ? toSmartTitleCase(draft.clientAddress)
                : '-',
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
        po_number: draft.poNumber || null,
        po_date: draft.poDate || null,
        dpp_amount: draft.subtotal - draft.salesDiscount,
        ppn_rate: draft.ppnAmount > 0 ? 11 : 0,
        ppn_amount: draft.ppnAmount,
        grand_total: draft.grandTotal,
        status_pembayaran: webType === 'Invoice' ? 'Belum Dibayar' : null,
        kategori_akun: webType === 'Invoice' ? '4-1002' : null,
        metadata: draft.penawaranMeta || null,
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
          nama_barang_jasa: formatItemDescription(it.description),
          qty: it.qty,
          satuan: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
          keterangan: it.notes ? toSmartTitleCase(it.notes) : null,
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

  async getAiModel() {
    const sb = getBotSupabaseClient();
    try {
      const { data } = await sb.from('company_settings').select('ai_model').limit(1).maybeSingle();
      return (data?.ai_model as string | undefined) || null;
    } catch {
      return null;
    }
  },

  async setAiModel(model: string) {
    const sb = getBotSupabaseClient();
    const { data: row, error: readErr } = await sb
      .from('company_settings')
      .select('id')
      .limit(1)
      .maybeSingle();
    if (readErr) throw new Error(`Gagal membaca company_settings: ${readErr.message}`);

    if (row?.id) {
      const { error } = await sb
        .from('company_settings')
        .update({ ai_model: model, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (error) throw new Error(`Gagal menyimpan model AI (jalankan migrasi kolom ai_model): ${error.message}`);
    } else {
      const { error } = await sb
        .from('company_settings')
        .insert([{ company_name: DEFAULT_COMPANY_SETTINGS.company_name, ai_model: model }]);
      if (error) throw new Error(`Gagal menyimpan model AI: ${error.message}`);
    }
  },

  async findInvoicesForPayment({ docNumber, clientName }) {
    const sb = getBotSupabaseClient();
    let query = sb
      .from('documents')
      .select('id, nomor_internal, grand_total, approval_status, deleted_at, clients(nama_perusahaan)')
      .eq('tipe_dokumen', 'Invoice')
      .eq('status_pembayaran', 'Belum Dibayar')
      .order('tanggal_dokumen', { ascending: true });

    if (docNumber) query = query.ilike('nomor_internal', `%${docNumber}%`);

    const { data, error } = await query;
    if (error) throw new Error(`Gagal mencari invoice: ${error.message}`);

    const q = (clientName || '').toLowerCase();
    return (data || [])
      .filter((d: any) => !d.deleted_at && (!d.approval_status || d.approval_status === 'approved'))
      .map((d: any) => ({
        id: Number(d.id),
        docNumber: String(d.nomor_internal),
        clientName: String(d.clients?.nama_perusahaan || '-'),
        grandTotal: Number(d.grand_total) || 0,
      }))
      .filter((d) => !q || d.clientName.toLowerCase().includes(q));
  },

  async recordPayment(p: RecordPaymentInput) {
    const sb = getBotSupabaseClient();
    const { data: doc, error: docErr } = await sb
      .from('documents')
      .select('id, nomor_internal, grand_total, kategori_akun')
      .eq('id', p.invoiceId)
      .single();
    if (docErr || !doc) throw new Error('Invoice tidak ditemukan.');

    const amount = Math.round(p.amountPaid);
    const pph = Math.max(0, Math.round(p.pph23Withheld || 0));
    const settled = amount + pph;
    const grandTotal = Number(doc.grand_total) || 0;
    const fullyPaid = settled >= grandTotal - 1;
    const date = p.paymentDate || todayIso();
    const revenueAccount = doc.kategori_akun || '4-1001';

    const parts = [`Pembayaran Invoice ${toUpperCode(String(doc.nomor_internal))}`];
    if (p.paymentMethod) parts.push(`via ${toSmartTitleCase(p.paymentMethod)}`);
    if (pph > 0) parts.push(`PPh 23 dipotong Rp${pph.toLocaleString('id-ID')}${p.bupotNumber ? ` (Bupot ${toUpperCode(p.bupotNumber)})` : ''}`);
    if (!fullyPaid) parts.push('(pembayaran sebagian)');
    const keterangan = `[MASUK] ${parts.join(' ')}`;

    const entries: any[] = [
      { kode_akun: '1-1001', tipe_mutasi: 'DEBIT', nominal: amount, keterangan, tanggal_transaksi: date },
    ];
    if (pph > 0) {
      entries.push({ kode_akun: '1-1004', tipe_mutasi: 'DEBIT', nominal: pph, keterangan, tanggal_transaksi: date });
    }
    entries.push({ kode_akun: revenueAccount, tipe_mutasi: 'KREDIT', nominal: settled, keterangan, tanggal_transaksi: date });

    const { error: jErr } = await sb.from('journals').insert(entries);
    if (jErr) throw new Error(`Gagal mencatat jurnal kas: ${jErr.message}`);

    if (fullyPaid) {
      const { error: uErr } = await sb
        .from('documents')
        .update({ status_pembayaran: 'Sudah Dibayar' })
        .eq('id', p.invoiceId);
      if (uErr) throw new Error(`Jurnal tercatat, tetapi status invoice gagal diperbarui: ${uErr.message}`);

      await sb
        .from('transaction_documents')
        .update({ payment_status: 'paid', paid_amount: grandTotal })
        .eq('web_document_id', p.invoiceId)
        .then(() => {}, () => {});
    }

    await sb
      .from('notifications')
      .insert([
        {
          title: 'Pembayaran Diterima (Telegram)',
          message: `Invoice ${doc.nomor_internal} menerima Rp${settled.toLocaleString('id-ID')}`,
          type: 'success',
        },
      ])
      .then(() => {}, () => {});

    return {
      docNumber: String(doc.nomor_internal),
      markedPaid: fullyPaid,
      remaining: Math.max(0, grandTotal - settled),
    };
  },

  async recordCashTx(p: RecordCashTxInput) {
    const sb = getBotSupabaseClient();
    const defaultAccount = p.txType === 'income' ? '4-1001' : '5-1001';
    let accountCode = p.categoryAccountCode || defaultAccount;

    const { data: coaRow } = await sb.from('coa').select('kode_akun').eq('kode_akun', accountCode).maybeSingle();
    if (!coaRow) accountCode = defaultAccount;

    const date = p.txDate || todayIso();
    const tag = p.fiscalTag ? `[${p.fiscalTag.toUpperCase()}] ` : '';
    const label = p.txType === 'income' ? '[MASUK]' : '[KELUAR]';
    const keterangan = `${label} ${tag}${toSmartTitleCase(p.description)}`;
    const amount = Math.round(p.amount);
    const cashType = p.txType === 'income' ? 'DEBIT' : 'KREDIT';
    const otherType = p.txType === 'income' ? 'KREDIT' : 'DEBIT';

    const { error } = await sb.from('journals').insert([
      { kode_akun: '1-1001', tipe_mutasi: cashType, nominal: amount, keterangan, tanggal_transaksi: date },
      { kode_akun: accountCode, tipe_mutasi: otherType, nominal: amount, keterangan, tanggal_transaksi: date },
    ]);
    if (error) throw new Error(`Gagal mencatat transaksi kas: ${error.message}`);
    return { accountCode };
  },

  async createFixedAsset(p: CreateFixedAssetInput) {
    const sb = getBotSupabaseClient();
    const { count } = await sb.from('fixed_assets').select('id', { count: 'exact', head: true });
    const baseRow = {
      asset_name: toSmartTitleCase(p.assetName),
      acquisition_date: p.acquisitionDate || todayIso(),
      acquisition_cost: Math.round(p.acquisitionCost),
      residual_value: 0,
      commercial_life_years: p.commercialLifeYears,
      fiscal_group: p.fiscalGroup,
      depreciation_method: 'straight_line',
    };

    let assetCode = `AST-${String((count || 0) + 1).padStart(3, '0')}`;
    let { error } = await sb.from('fixed_assets').insert([{ ...baseRow, asset_code: assetCode }]);
    if (error) {
      assetCode = `AST-${Date.now().toString().slice(-6)}`;
      const retry = await sb.from('fixed_assets').insert([{ ...baseRow, asset_code: assetCode }]);
      error = retry.error;
    }
    if (error) throw new Error(`Gagal menyimpan aset tetap: ${error.message}`);
    return { assetCode };
  },

  async createClient(p: CreateClientInput) {
    const sb = getBotSupabaseClient();
    const existing = await lookupClientByName(p.companyName, sb);
    if (existing) {
      throw new Error(`Klien "${existing.companyName}" sudah terdaftar di master klien.`);
    }
    const basic = {
      nama_perusahaan: toSmartTitleCase(p.companyName),
      npwp: p.npwp ? toUpperCode(p.npwp) : null,
      alamat_lengkap: p.address ? toSmartTitleCase(p.address) : '-',
    };
    let { error } = await sb.from('clients').insert([
      {
        ...basic,
        email: p.email ? p.email.trim().toLowerCase() : null,
        phone_wa: p.phoneWa || null,
        pic_name: p.picName ? toSmartTitleCase(p.picName) : null,
      },
    ]);
    if (error) {
      const retry = await sb.from('clients').insert([basic]);
      error = retry.error;
    }
    if (error) throw new Error(`Gagal menyimpan klien: ${error.message}`);
  },

  async createProduct(p: CreateProductInput) {
    const sb = getBotSupabaseClient();
    const formattedName = formatItemDescription(p.name);
    const norm = normalizeProductName(formattedName);
    const { data: existingList } = await sb.from('products').select('id, nama_barang, harga_modal, harga_jual');
    const dup = (existingList || []).find(
      (row: any) => normalizeProductName(row.nama_barang || '') === norm
    );
    if (dup) {
      throw new Error(
        `Barang "${dup.nama_barang}" sudah ada (Modal: Rp${Number(dup.harga_modal || 0).toLocaleString('id-ID')}, Jual: Rp${Number(dup.harga_jual || 0).toLocaleString('id-ID')}). Gunakan update harga barang.`
      );
    }

    const basic = {
      kode_barang: p.sku ? toUpperCode(p.sku) : null,
      nama_barang: formattedName,
      satuan: String(p.unit || 'PCS').trim().toUpperCase() || 'PCS',
      harga_modal: p.buyPrice || 0,
      harga_jual: p.sellPrice,
    };
    let { error } = await sb.from('products').insert([
      { ...basic, stock_qty: p.stockQty ?? 0, min_stock: 0, is_luxury_goods: false },
    ]);
    if (error) {
      const retry = await sb.from('products').insert([basic]);
      error = retry.error;
    }
    if (error) throw new Error(`Gagal menyimpan barang: ${error.message}`);
  },

  async recordPurchase(p) {
    const sb = getBotSupabaseClient();
    const formattedName = formatItemDescription(p.productName);
    const norm = normalizeProductName(formattedName);
    const qty = Math.max(1, Number(p.qty) || 1);
    const buyPrice = Math.max(0, Number(p.buyPrice) || 0);
    const unit = String(p.unit || 'PCS').trim().toUpperCase() || 'PCS';

    const { data: allProducts } = await sb
      .from('products')
      .select('id, nama_barang, satuan, stock_qty, harga_modal, harga_jual');
    const existing = (allProducts || []).find(
      (row: any) =>
        normalizeProductName(row.nama_barang || '') === norm ||
        String(row.nama_barang || '').toLowerCase().includes(formattedName.toLowerCase())
    );

    let productId: number | null = null;
    let resolvedName = formattedName;
    let newStock = qty;

    if (existing) {
      productId = Number(existing.id);
      resolvedName = existing.nama_barang;
      newStock = (Number(existing.stock_qty) || 0) + qty;
      const oldBuy = Number(existing.harga_modal) || 0;
      const nextBuy = buyPrice > 0 ? buyPrice : oldBuy;

      await sb
        .from('products')
        .update({ stock_qty: newStock, harga_modal: nextBuy })
        .eq('id', productId);

      if (buyPrice > 0 && buyPrice !== oldBuy) {
        try {
          await sb.from('product_price_history').insert([
            {
              product_id: productId,
              product_name: resolvedName,
              old_buy_price: oldBuy,
              new_buy_price: nextBuy,
              old_sell_price: Number(existing.harga_jual) || 0,
              new_sell_price: Number(existing.harga_jual) || 0,
              source: 'purchase',
              changed_by: p.createdBy || 'Bot Telegram',
            },
          ]);
        } catch {
          // Abaikan jika tabel history belum tersedia
        }
      }
    } else {
      const { data: created } = await sb
        .from('products')
        .insert([
          {
            nama_barang: formattedName,
            satuan: unit,
            harga_modal: buyPrice,
            harga_jual: 0,
            stock_qty: qty,
            min_stock: 0,
          },
        ])
        .select('id')
        .maybeSingle();
      productId = created?.id ? Number(created.id) : null;
    }

    try {
      await sb.from('purchase_records').insert([
        {
          product_id: productId,
          product_name: resolvedName,
          supplier_name: p.supplierName ? toSmartTitleCase(p.supplierName) : null,
          qty,
          unit: existing?.satuan || unit,
          buy_price: buyPrice,
          total_amount: qty * buyPrice,
          purchase_date: p.purchaseDate || todayIso(),
          notes: p.notes ? toSmartTitleCase(p.notes) : null,
          source_channel: 'telegram',
          created_by: p.createdBy || 'Bot Telegram',
        },
      ]);
    } catch {
      // Abaikan jika tabel purchase_records belum dimigrasikan
    }

    return { productName: resolvedName, newStock };
  },

  async checkProductPrice(productName: string) {
    const sb = getBotSupabaseClient();
    const norm = normalizeProductName(productName);
    const { data: list } = await sb
      .from('products')
      .select('id, nama_barang, satuan, harga_modal, harga_jual, stock_qty')
      .ilike('nama_barang', `%${productName.trim()}%`)
      .limit(10);

    const rows = list || [];
    const matched =
      rows.find((r: any) => normalizeProductName(r.nama_barang || '') === norm) || rows[0];
    if (!matched) return null;

    let history: any[] = [];
    try {
      const { data: histRows } = await sb
        .from('product_price_history')
        .select('*')
        .eq('product_id', Number(matched.id))
        .order('created_at', { ascending: false })
        .limit(5);
      history = (histRows || []).map((h: any) => ({
        oldBuyPrice: Number(h.old_buy_price) || 0,
        newBuyPrice: Number(h.new_buy_price) || 0,
        oldSellPrice: Number(h.old_sell_price) || 0,
        newSellPrice: Number(h.new_sell_price) || 0,
        source: String(h.source || 'web'),
        createdAt: String(h.created_at || ''),
      }));
    } catch {
      history = [];
    }

    return {
      id: Number(matched.id),
      name: String(matched.nama_barang || ''),
      unit: String(matched.satuan || 'PCS').toUpperCase(),
      buyPrice: Number(matched.harga_modal) || 0,
      sellPrice: Number(matched.harga_jual) || 0,
      stockQty: Number(matched.stock_qty) || 0,
      history,
    };
  },

  async updateProductPrice(p) {
    const sb = getBotSupabaseClient();
    const norm = normalizeProductName(p.productName);
    const { data: list } = await sb
      .from('products')
      .select('id, nama_barang, harga_modal, harga_jual')
      .ilike('nama_barang', `%${p.productName.trim()}%`)
      .limit(10);

    const rows = list || [];
    const matched =
      rows.find((r: any) => normalizeProductName(r.nama_barang || '') === norm) || rows[0];
    if (!matched) {
      throw new Error(`Barang "${p.productName}" tidak ditemukan di master barang.`);
    }

    const oldBuy = Number(matched.harga_modal) || 0;
    const oldSell = Number(matched.harga_jual) || 0;
    const nextBuy = p.buyPrice != null ? p.buyPrice : oldBuy;
    const nextSell = p.sellPrice != null ? p.sellPrice : oldSell;

    const { error } = await sb
      .from('products')
      .update({ harga_modal: nextBuy, harga_jual: nextSell })
      .eq('id', Number(matched.id));
    if (error) throw new Error(`Gagal update harga barang: ${error.message}`);

    if (nextBuy !== oldBuy || nextSell !== oldSell) {
      try {
        await sb.from('product_price_history').insert([
          {
            product_id: Number(matched.id),
            product_name: matched.nama_barang,
            old_buy_price: oldBuy,
            new_buy_price: nextBuy,
            old_sell_price: oldSell,
            new_sell_price: nextSell,
            source: 'telegram',
            changed_by: p.changedBy || 'Bot Telegram',
          },
        ]);
      } catch {
        // Abaikan jika tabel history belum tersedia
      }
    }

    return {
      name: String(matched.nama_barang || ''),
      buyPrice: nextBuy,
      sellPrice: nextSell,
    };
  },

  async hasActiveOwner() {
    const sb = getBotSupabaseClient();
    try {
      const { count } = await sb
        .from('user_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'owner')
        .eq('is_active', true)
        .not('telegram_chat_id', 'is', null);
      return (count || 0) > 0;
    } catch {
      return false;
    }
  },

  async createPendingBotUser(p) {
    const sb = getBotSupabaseClient();
    const admin = getAdminClient();
    let id = crypto.randomUUID();
    const activationToken = newActivationToken();
    const username = p.telegramUsername ? normalizeTelegramUsername(p.telegramUsername) : null;
    const phone = p.phoneNumber ? normalizePhone(p.phoneNumber) : null;
    const nameSlug = p.fullName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 18);
    const emailSlug = username || nameSlug || phone || id.slice(0, 8);
    const webEmail = `${emailSlug}@lpj.co.id`.toLowerCase();
    const webPassword = `Lpj${crypto.randomUUID().replace(/-/g, '').slice(0, 7)}`;

    if (admin) {
      try {
        const { data: authRes, error: authErr } = await admin.auth.admin.createUser({
          email: webEmail,
          password: webPassword,
          email_confirm: true,
          user_metadata: { full_name: toSmartTitleCase(p.fullName) },
          app_metadata: { role: p.role },
        });
        if (!authErr && authRes?.user?.id) {
          id = authRes.user.id;
        }
      } catch {
        // Lanjutkan menyimpan user_profiles meski Auth gagal
      }
    }

    const { error } = await sb.from('user_profiles').upsert(
      [
        {
          id,
          email: webEmail,
          full_name: toSmartTitleCase(p.fullName),
          role: p.role,
          is_active: true,
          telegram_chat_id: null,
          telegram_username: username,
          phone_number: phone,
          activation_token: activationToken,
        },
      ],
      { onConflict: 'email' }
    );
    if (error) throw new Error(`Gagal menyimpan user baru: ${error.message}`);
    return { id, activationToken, webEmail, webPassword };
  },

  async activateUserByTokenOrUsername(chatId: number, token?: string, username?: string) {
    const sb = getBotSupabaseClient();
    let target: any = null;

    if (token) {
      const { data } = await sb
        .from('user_profiles')
        .select('id, full_name, role, is_active')
        .eq('activation_token', token.trim())
        .eq('is_active', true)
        .maybeSingle();
      target = data;
    }

    if (!target && username) {
      const cleanUser = normalizeTelegramUsername(username);
      if (cleanUser) {
        const { data } = await sb
          .from('user_profiles')
          .select('id, full_name, role, is_active')
          .ilike('telegram_username', cleanUser)
          .eq('is_active', true)
          .maybeSingle();
        target = data;
      }
    }

    if (!target) return null;

    const { error } = await sb
      .from('user_profiles')
      .update({ telegram_chat_id: chatId, activation_token: null })
      .eq('id', target.id);
    if (error) throw new Error(`Gagal mengaktivasi akun: ${error.message}`);

    return {
      id: String(target.id),
      fullName: target.full_name || 'Pengguna LontarERP',
      role: (target.role === 'owner' || target.role === 'finance' ? target.role : 'staff') as
        | 'owner'
        | 'finance'
        | 'staff',
    };
  },

  async activateUserByPhone(chatId: number, phone: string) {
    const sb = getBotSupabaseClient();
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) return null;

    const { data: target } = await sb
      .from('user_profiles')
      .select('id, full_name, role, is_active')
      .eq('phone_number', cleanPhone)
      .eq('is_active', true)
      .maybeSingle();

    if (!target) return null;

    const { error } = await sb
      .from('user_profiles')
      .update({ telegram_chat_id: chatId, activation_token: null })
      .eq('id', target.id);
    if (error) throw new Error(`Gagal mengaktivasi akun via No. HP: ${error.message}`);

    return {
      id: String(target.id),
      fullName: target.full_name || 'Pengguna LontarERP',
      role: (target.role === 'owner' || target.role === 'finance' ? target.role : 'staff') as
        | 'owner'
        | 'finance'
        | 'staff',
    };
  },
};
