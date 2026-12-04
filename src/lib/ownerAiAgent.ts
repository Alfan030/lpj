import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { getGeminiApiKeys, type AudioInput, type ChatTurn } from '@/lib/telegramAiParser';
import { AI_MODELS, DEFAULT_AI_MODEL, FALLBACK_AI_MODEL, isValidAiModel } from '@/lib/aiModels';
import { supabaseBotDb } from '@/lib/telegramBotDb';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { lookupClientByName } from '@/lib/clientLookup';
import { formatItemDescription, toSmartTitleCase, toUpperCode } from '@/lib/textFormat';

export interface OwnerActor {
  id: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

export interface PendingOwnerConfirmation {
  toolName: string;
  args: Record<string, any>;
  summaryText: string;
}

export interface OwnerAgentResult {
  reply: string;
  transcript?: string;
  modelUsed: string;
  learnedNotes: string[];
  draft?: {
    id: string;
    docNumber: string;
    docType: 'invoice' | 'penawaran' | 'surat_jalan';
    clientName: string;
    grandTotal: number;
    pdfUrl: string;
    excelUrl: string;
  };
  pendingConfirmation?: PendingOwnerConfirmation;
}

const fmtRp = (n: number) => `Rp${Math.round(n || 0).toLocaleString('id-ID')}`;

function getDb(): SupabaseClient {
  const admin = getAdminClient();
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function isOwnerEligible(actor: { role?: string | null; isActive?: boolean | null }): boolean {
  return String(actor.role || '').toLowerCase() === 'owner' && actor.isActive === true;
}

async function loadOwnerMemories(sb: SupabaseClient): Promise<Array<{ id: string; category: string; content: string }>> {
  try {
    const { data, error } = await sb
      .from('ai_owner_memory')
      .select('id, category, content')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return [];
    return data.map((r: any) => ({
      id: String(r.id),
      category: String(r.category || 'aturan'),
      content: String(r.content || ''),
    }));
  } catch {
    return [];
  }
}

async function logAiAction(
  sb: SupabaseClient,
  params: {
    actorId: string;
    actorName: string;
    channel: 'web' | 'telegram';
    toolName: string;
    args: Record<string, any>;
    status: 'executed' | 'pending_confirmation' | 'confirmed' | 'error';
    resultSummary: string;
  }
) {
  try {
    await sb.from('ai_action_logs').insert([
      {
        actor_id: params.actorId,
        actor_name: params.actorName,
        channel: params.channel,
        tool_name: params.toolName,
        tool_args: params.args,
        status: params.status,
        result_summary: params.resultSummary.slice(0, 1000),
      },
    ]);
  } catch {
    // Abaikan bila tabel ai_action_logs belum tersedia
  }
}

const FUNCTION_DECLARATIONS = [
  {
    name: 'create_or_update_document',
    description:
      'Buat draft dokumen baru (invoice, penawaran, surat_jalan) atau perbarui draft aktif. Selalu isi clientAddress bila alamat klien disebut (JANGAN taruh alamat di notes).',
    parameters: {
      type: 'OBJECT',
      properties: {
        docType: { type: 'STRING', enum: ['invoice', 'penawaran', 'surat_jalan'] },
        sphModel: { type: 'STRING', enum: ['model_1', 'model_2'], description: 'Model Surat Penawaran (model_1 standar, model_2 dengan blok Permintaan).' },
        permintaanNo: { type: 'STRING' },
        permintaanDate: { type: 'STRING' },
        permintaanBagian: { type: 'STRING' },
        updateActiveDraft: { type: 'BOOLEAN', description: 'True jika merevisi draft aktif.' },
        clientName: { type: 'STRING' },
        clientAddress: { type: 'STRING' },
        sourceDocNumber: { type: 'STRING' },
        useLastApprovedDoc: { type: 'BOOLEAN' },
        poNumber: { type: 'STRING' },
        poDate: { type: 'STRING' },
        salesDiscount: { type: 'NUMBER' },
        includePpn: { type: 'BOOLEAN' },
        notes: { type: 'STRING' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              description: { type: 'STRING' },
              qty: { type: 'NUMBER' },
              unit: { type: 'STRING' },
              unitPrice: { type: 'NUMBER' },
            },
            required: ['description', 'qty'],
          },
        },
        unitPriceAdjustment: {
          type: 'OBJECT',
          properties: {
            mode: { type: 'STRING', enum: ['percent', 'fixed'] },
            value: { type: 'NUMBER' },
            targetItemKeyword: { type: 'STRING' },
          },
        },
      },
    },
  },
  {
    name: 'edit_archive_doc_number',
    description: 'Ubah nomor dokumen pada arsip dokumen transaksi.',
    parameters: {
      type: 'OBJECT',
      properties: {
        currentDocNumber: { type: 'STRING' },
        newDocNumber: { type: 'STRING' },
      },
      required: ['currentDocNumber', 'newDocNumber'],
    },
  },
  {
    name: 'delete_document',
    description: 'Hapus dokumen dari arsip (aksi destruktif, akan meminta konfirmasi Owner).',
    parameters: {
      type: 'OBJECT',
      properties: {
        docNumber: { type: 'STRING' },
      },
      required: ['docNumber'],
    },
  },
  {
    name: 'search_documents',
    description: 'Cari dokumen di arsip berdasarkan kata kunci nama klien/nomor, tipe, atau status bayar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        keyword: { type: 'STRING' },
        docType: { type: 'STRING', enum: ['invoice', 'penawaran', 'surat_jalan'] },
        paymentStatus: { type: 'STRING', enum: ['unpaid', 'partial', 'paid'] },
        limit: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'get_unpaid_invoices',
    description: 'Daftar invoice yang belum lunas (unpaid / partial).',
    parameters: {
      type: 'OBJECT',
      properties: {
        keyword: { type: 'STRING' },
      },
    },
  },
  {
    name: 'record_payment',
    description: 'Catat pelunasan atau pembayaran sebagian untuk invoice.',
    parameters: {
      type: 'OBJECT',
      properties: {
        docNumber: { type: 'STRING' },
        clientName: { type: 'STRING' },
        amountPaid: { type: 'NUMBER' },
        paymentDate: { type: 'STRING' },
        paymentMethod: { type: 'STRING' },
        pph23Withheld: { type: 'NUMBER' },
        bupotNumber: { type: 'STRING' },
      },
      required: ['amountPaid'],
    },
  },
  {
    name: 'record_cash_transaction',
    description: 'Catat transaksi kas masuk atau kas keluar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        txType: { type: 'STRING', enum: ['income', 'expense'] },
        amount: { type: 'NUMBER' },
        description: { type: 'STRING' },
        categoryAccountCode: { type: 'STRING' },
        txDate: { type: 'STRING' },
        fiscalTag: { type: 'STRING' },
      },
      required: ['txType', 'amount', 'description'],
    },
  },
  {
    name: 'get_financial_summary',
    description: 'Ambil ringkasan keuangan: omset invoice disetujui, piutang belum dibayar, kas masuk & keluar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        year: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'manage_fixed_asset',
    description: 'Lihat daftar aset tetap atau tambah aset tetap baru.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', enum: ['list', 'create'] },
        assetName: { type: 'STRING' },
        acquisitionDate: { type: 'STRING' },
        acquisitionCost: { type: 'NUMBER' },
        commercialLifeYears: { type: 'NUMBER' },
        fiscalGroup: {
          type: 'STRING',
          enum: [
            'kelompok_1',
            'kelompok_2',
            'kelompok_3',
            'kelompok_4',
            'bangunan_permanen',
            'bangunan_non_permanen',
          ],
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'calculate_spt_estimate',
    description: 'Hitung estimasi PPh Badan (Pasal 31E / tarif 22%) & ringkasan Lampiran Coretax.',
    parameters: {
      type: 'OBJECT',
      properties: {
        year: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'manage_client',
    description: 'Kelola master klien: list/search, create, update, atau delete.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', enum: ['list', 'create', 'update', 'delete'] },
        clientName: { type: 'STRING' },
        address: { type: 'STRING' },
        npwp: { type: 'STRING' },
        email: { type: 'STRING' },
        phoneWa: { type: 'STRING' },
        picName: { type: 'STRING' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_product',
    description: 'Kelola master barang: list/search, create, atau update stok/satuan.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', enum: ['list', 'create', 'update'] },
        name: { type: 'STRING' },
        unit: { type: 'STRING' },
        buyPrice: { type: 'NUMBER' },
        sellPrice: { type: 'NUMBER' },
        stockQty: { type: 'NUMBER' },
      },
      required: ['action'],
    },
  },
  {
    name: 'record_purchase',
    description: 'Catat pembelian barang masuk gudang dan tambah stok.',
    parameters: {
      type: 'OBJECT',
      properties: {
        productName: { type: 'STRING' },
        qty: { type: 'NUMBER' },
        unit: { type: 'STRING' },
        buyPrice: { type: 'NUMBER' },
        supplierName: { type: 'STRING' },
        purchaseDate: { type: 'STRING' },
        notes: { type: 'STRING' },
      },
      required: ['productName', 'qty'],
    },
  },
  {
    name: 'get_or_update_product_price',
    description: 'Cek harga & riwayat harga barang (maks 5) atau update harga modal/jual.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', enum: ['check', 'update'] },
        productName: { type: 'STRING' },
        buyPrice: { type: 'NUMBER' },
        sellPrice: { type: 'NUMBER' },
      },
      required: ['action', 'productName'],
    },
  },
  {
    name: 'manage_user',
    description: 'Kelola user Web & Telegram: list, create, change_role, atau deactivate (deactivate butuh konfirmasi).',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', enum: ['list', 'create', 'change_role', 'deactivate'] },
        fullName: { type: 'STRING' },
        telegramUsername: { type: 'STRING' },
        phoneNumber: { type: 'STRING' },
        email: { type: 'STRING' },
        role: { type: 'STRING', enum: ['owner', 'finance', 'staff'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'update_company_settings',
    description: 'Ubah pengaturan perusahaan (PKP, alamat, telp, rekening bank — ubah rekening butuh konfirmasi).',
    parameters: {
      type: 'OBJECT',
      properties: {
        companyName: { type: 'STRING' },
        address: { type: 'STRING' },
        phone: { type: 'STRING' },
        email: { type: 'STRING' },
        isPkp: { type: 'BOOLEAN' },
        bankName: { type: 'STRING' },
        bankAccount: { type: 'STRING' },
        bankAccountName: { type: 'STRING' },
      },
    },
  },
  {
    name: 'switch_ai_model',
    description: 'Ganti model AI Gemini default yang dipakai sistem.',
    parameters: {
      type: 'OBJECT',
      properties: {
        modelId: { type: 'STRING' },
      },
      required: ['modelId'],
    },
  },
  {
    name: 'save_owner_memory',
    description:
      'Simpan aturan bisnis, koreksi, alias barang, atau preferensi klien dari Owner agar diingat permanen di sesi berikutnya.',
    parameters: {
      type: 'OBJECT',
      properties: {
        category: { type: 'STRING', enum: ['aturan', 'alias_barang', 'preferensi_klien', 'koreksi'] },
        content: { type: 'STRING' },
      },
      required: ['content'],
    },
  },
  {
    name: 'list_owner_memories',
    description: 'Lihat daftar aturan/memori AI yang sedang aktif.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'delete_owner_memory',
    description: 'Hapus atau nonaktifkan memori AI berdasarkan ID atau kata kunci.',
    parameters: {
      type: 'OBJECT',
      properties: {
        memoryId: { type: 'STRING' },
        keyword: { type: 'STRING' },
      },
    },
  },
];

function isDestructiveTool(toolName: string, args: Record<string, any>): string | null {
  if (toolName === 'delete_document') {
    return `Hapus dokumen <b>${args.docNumber}</b> dari arsip?`;
  }
  if (toolName === 'manage_user' && args.action === 'deactivate') {
    return `Nonaktifkan akun user <b>${args.fullName || args.email || args.telegramUsername}</b>?`;
  }
  if (
    toolName === 'update_company_settings' &&
    (args.bankName !== undefined || args.bankAccount !== undefined || args.bankAccountName !== undefined)
  ) {
    return `Ubah pengaturan rekening bank perusahaan (${args.bankName || '-'} / ${args.bankAccount || '-'})?`;
  }
  return null;
}

export async function executeOwnerTool(
  toolName: string,
  args: Record<string, any>,
  ctx: {
    actor: OwnerActor;
    channel: 'web' | 'telegram';
    activeDraftId?: string;
    lastApprovedDocId?: string;
    skipConfirmationCheck?: boolean;
  }
): Promise<{
  ok: boolean;
  data: any;
  draft?: OwnerAgentResult['draft'];
  learnedNote?: string;
  pendingConfirmation?: PendingOwnerConfirmation;
}> {
  const sb = getDb();

  if (!ctx.skipConfirmationCheck) {
    const destructiveSummary = isDestructiveTool(toolName, args);
    if (destructiveSummary) {
      await logAiAction(sb, {
        actorId: ctx.actor.id,
        actorName: ctx.actor.fullName,
        channel: ctx.channel,
        toolName,
        args,
        status: 'pending_confirmation',
        resultSummary: destructiveSummary,
      });
      return {
        ok: true,
        data: { pendingConfirmation: true, message: destructiveSummary },
        pendingConfirmation: {
          toolName,
          args,
          summaryText: destructiveSummary,
        },
      };
    }
  }

  try {
    let resultData: any = null;
    let createdDraft: OwnerAgentResult['draft'] | undefined;
    let learnedNote: string | undefined;

    switch (toolName) {
      case 'create_or_update_document': {
        const docType = (args.docType || 'invoice') as 'invoice' | 'penawaran' | 'surat_jalan';
        let clientName = args.clientName ? toSmartTitleCase(String(args.clientName)) : '';
        let clientAddress = args.clientAddress ? toSmartTitleCase(String(args.clientAddress)) : undefined;
        let poNumber = args.poNumber ? toUpperCode(String(args.poNumber)) : undefined;
        let poDate = args.poDate ? String(args.poDate) : undefined;
        let items: any[] = Array.isArray(args.items) ? args.items : [];

        if (args.updateActiveDraft && ctx.activeDraftId) {
          const { data: existingDoc } = await sb
            .from('transaction_documents')
            .select('*')
            .eq('id', ctx.activeDraftId)
            .maybeSingle();
          if (existingDoc) {
            clientName = clientName || existingDoc.client_name;
            if (items.length === 0 && Array.isArray(existingDoc.items)) {
              items = existingDoc.items;
            }
            poNumber = poNumber || existingDoc.items?.[0]?._poNumber;
            poDate = poDate || existingDoc.items?.[0]?._poDate;
            clientAddress = clientAddress || existingDoc.items?.[0]?._clientAddress;
          }
        } else if (args.sourceDocNumber || args.useLastApprovedDoc || items.length === 0) {
          let srcRow: any = null;
          if (args.sourceDocNumber) {
            const { data } = await sb
              .from('transaction_documents')
              .select('*')
              .ilike('doc_number', String(args.sourceDocNumber).trim())
              .is('deleted_at', null)
              .limit(1)
              .maybeSingle();
            srcRow = data;
          } else if (ctx.lastApprovedDocId) {
            const { data } = await sb
              .from('transaction_documents')
              .select('*')
              .eq('id', ctx.lastApprovedDocId)
              .is('deleted_at', null)
              .maybeSingle();
            srcRow = data;
          } else if (clientName) {
            const { data } = await sb
              .from('transaction_documents')
              .select('*')
              .ilike('client_name', `%${clientName}%`)
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            srcRow = data;
          }
          if (srcRow) {
            clientName = clientName || srcRow.client_name;
            clientAddress = clientAddress || srcRow.items?.[0]?._clientAddress;
            poNumber = poNumber || srcRow.items?.[0]?._poNumber;
            poDate = poDate || srcRow.items?.[0]?._poDate;
            if (items.length === 0 && Array.isArray(srcRow.items)) items = srcRow.items;
          }
        }

        if (!clientName || items.length === 0) {
          resultData = { error: 'Nama klien atau daftar item belum lengkap.' };
          break;
        }

        let normalizedItems = items.map((it: any) => ({
          description: formatItemDescription(String(it.description || '')),
          qty: Number(it.qty) || 1,
          unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
          unitPrice: docType === 'surat_jalan' ? 0 : Number(it.unitPrice) || 0,
        }));

        if (docType !== 'surat_jalan' && args.unitPriceAdjustment?.value) {
          const adj = args.unitPriceAdjustment;
          const kw = adj.targetItemKeyword ? String(adj.targetItemKeyword).toLowerCase() : '';
          normalizedItems = normalizedItems.map((it) => {
            if (kw && !it.description.toLowerCase().includes(kw)) return it;
            const nextPrice =
              adj.mode === 'percent'
                ? Math.max(0, Math.round(it.unitPrice * (1 + Number(adj.value) / 100)))
                : Math.max(0, Math.round(it.unitPrice + Number(adj.value)));
            return { ...it, unitPrice: nextPrice };
          });
        }

        const company = await supabaseBotDb.getCompanySettings();
        const calc = calculateInvoice({
          items: normalizedItems,
          isPkp: company.isPkp,
          ppnMode: args.includePpn === false ? 0 : args.includePpn === true ? 11 : undefined,
          salesDiscount: Number(args.salesDiscount) || 0,
        });

        const draft = await supabaseBotDb.createDraftDocument({
          docType,
          clientName,
          clientAddress,
          poNumber,
          poDate,
          sphModel: args.sphModel === 'model_2' ? 'model_2' : 'model_1',
          permintaanNo: args.permintaanNo,
          permintaanDate: args.permintaanDate,
          permintaanBagian: args.permintaanBagian,
          items: normalizedItems,
          ...calc,
          createdBy: ctx.actor.fullName,
          sourceChannel: ctx.channel === 'web' ? 'web_ai' : 'telegram',
        });

        createdDraft = {
          id: draft.id,
          docNumber: draft.docNumber,
          docType,
          clientName: draft.renderPayload.clientName,
          grandTotal: draft.renderPayload.grandTotal,
          pdfUrl: `/api/documents/${draft.id}/pdf`,
          excelUrl: `/api/documents/${draft.id}/excel`,
        };
        resultData = {
          id: draft.id,
          docNumber: draft.docNumber,
          clientName: draft.renderPayload.clientName,
          clientAddress: draft.renderPayload.clientAddress,
          grandTotal: draft.renderPayload.grandTotal,
        };
        break;
      }

      case 'edit_archive_doc_number': {
        const cur = toUpperCode(String(args.currentDocNumber || ''));
        const nextNum = toUpperCode(String(args.newDocNumber || ''));
        const { data: doc, error } = await sb
          .from('transaction_documents')
          .update({ doc_number: nextNum })
          .ilike('doc_number', cur)
          .is('deleted_at', null)
          .select('id, doc_number')
          .maybeSingle();
        if (error || !doc) {
          resultData = { error: error?.message || `Dokumen ${cur} tidak ditemukan.` };
        } else {
          await sb.from('documents').update({ nomor_internal: nextNum }).ilike('nomor_internal', cur);
          resultData = { updated: true, docNumber: doc.doc_number };
        }
        break;
      }

      case 'delete_document': {
        const res = await supabaseBotDb.softDeleteDocument(String(args.docNumber || ''), ctx.actor.id);
        resultData = res || { error: `Dokumen ${args.docNumber} tidak ditemukan.` };
        break;
      }

      case 'search_documents': {
        let q = sb
          .from('transaction_documents')
          .select('id, doc_type, doc_number, doc_date, client_name, grand_total, paid_amount, payment_status, approval_status')
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(Math.min(20, Number(args.limit) || 10));
        if (args.docType) q = q.eq('doc_type', args.docType);
        if (args.paymentStatus) q = q.eq('payment_status', args.paymentStatus);
        if (args.keyword) {
          const kw = String(args.keyword).trim();
          q = q.or(`doc_number.ilike.%${kw}%,client_name.ilike.%${kw}%`);
        }
        const { data, error } = await q;
        resultData = error ? { error: error.message } : { documents: data || [] };
        break;
      }

      case 'get_unpaid_invoices': {
        const rows = await supabaseBotDb.queryUnpaidInvoices(args.keyword);
        resultData = {
          count: rows.length,
          totalOutstanding: rows.reduce((s, r) => s + Number(r.outstanding_amount || 0), 0),
          invoices: rows.slice(0, 15),
        };
        break;
      }

      case 'record_payment': {
        const matches = await supabaseBotDb.findInvoicesForPayment({
          docNumber: args.docNumber,
          clientName: args.clientName,
        });
        if (!matches || matches.length === 0) {
          resultData = { error: 'Invoice belum dibayar yang cocok tidak ditemukan.' };
          break;
        }
        const target = matches[0];
        const res = await supabaseBotDb.recordPayment({
          invoiceId: target.id,
          amountPaid: Number(args.amountPaid) || 0,
          paymentDate: args.paymentDate,
          paymentMethod: args.paymentMethod,
          pph23Withheld: Number(args.pph23Withheld) || 0,
          bupotNumber: args.bupotNumber,
        });
        resultData = res;
        break;
      }

      case 'record_cash_transaction': {
        const res = await supabaseBotDb.recordCashTx({
          txType: args.txType,
          amount: Number(args.amount) || 0,
          description: String(args.description || ''),
          categoryAccountCode: args.categoryAccountCode,
          txDate: args.txDate,
          fiscalTag: args.fiscalTag,
        });
        resultData = res;
        break;
      }

      case 'get_financial_summary': {
        const year = Number(args.year) || new Date().getFullYear();
        const start = `${year}-01-01`;
        const end = `${year}-12-31`;
        const [{ data: invs }, { data: journals }] = await Promise.all([
          sb
            .from('transaction_documents')
            .select('grand_total, paid_amount, payment_status')
            .eq('doc_type', 'invoice')
            .eq('approval_status', 'approved')
            .is('deleted_at', null)
            .gte('doc_date', start)
            .lte('doc_date', end),
          sb
            .from('journals')
            .select('kode_akun, tipe_mutasi, nominal')
            .gte('tanggal_transaksi', start)
            .lte('tanggal_transaksi', end),
        ]);
        const omset = (invs || []).reduce((s: number, r: any) => s + Number(r.grand_total || 0), 0);
        const terbayar = (invs || []).reduce((s: number, r: any) => s + Number(r.paid_amount || 0), 0);
        const piutang = Math.max(0, omset - terbayar);
        const kasMasuk = (journals || [])
          .filter((j: any) => String(j.kode_akun).startsWith('4-'))
          .reduce((s: number, j: any) => s + Number(j.nominal || 0), 0);
        const beban = (journals || [])
          .filter((j: any) => String(j.kode_akun).startsWith('5-'))
          .reduce((s: number, j: any) => s + Number(j.nominal || 0), 0);
        resultData = { year, omset, terbayar, piutang, kasMasuk, beban, labaKotorEstimasi: omset - beban };
        break;
      }

      case 'manage_fixed_asset': {
        if (args.action === 'list') {
          const { data } = await sb.from('fixed_assets').select('*').order('created_at', { ascending: false }).limit(20);
          resultData = { assets: data || [] };
        } else {
          const res = await supabaseBotDb.createFixedAsset({
            assetName: String(args.assetName || ''),
            acquisitionDate: String(args.acquisitionDate || new Date().toISOString().slice(0, 10)),
            acquisitionCost: Number(args.acquisitionCost) || 0,
            commercialLifeYears: Number(args.commercialLifeYears) || 4,
            fiscalGroup: String(args.fiscalGroup || 'kelompok_1'),
          });
          resultData = res;
        }
        break;
      }

      case 'calculate_spt_estimate': {
        const year = Number(args.year) || new Date().getFullYear();
        const start = `${year}-01-01`;
        const end = `${year}-12-31`;
        const [{ data: invs }, { data: journals }] = await Promise.all([
          sb
            .from('transaction_documents')
            .select('dpp_nilai_lain, subtotal, grand_total')
            .eq('doc_type', 'invoice')
            .eq('approval_status', 'approved')
            .is('deleted_at', null)
            .gte('doc_date', start)
            .lte('doc_date', end),
          sb
            .from('journals')
            .select('kode_akun, nominal')
            .gte('tanggal_transaksi', start)
            .lte('tanggal_transaksi', end),
        ]);
        const peredaranBruto = (invs || []).reduce((s: number, r: any) => s + Number(r.subtotal || r.grand_total || 0), 0);
        const bebanOperasional = (journals || [])
          .filter((j: any) => String(j.kode_akun).startsWith('5-'))
          .reduce((s: number, j: any) => s + Number(j.nominal || 0), 0);
        const pkp = Math.max(0, peredaranBruto - bebanOperasional);
        let pphTerutang = 0;
        if (peredaranBruto <= 4_800_000_000) {
          pphTerutang = Math.round(pkp * 0.11); // Pasal 31E fasilitas 50% dari 22%
        } else if (peredaranBruto < 50_000_000_000) {
          const pkpFasilitas = pkp * (4_800_000_000 / peredaranBruto);
          const pkpNon = pkp - pkpFasilitas;
          pphTerutang = Math.round(pkpFasilitas * 0.11 + pkpNon * 0.22);
        } else {
          pphTerutang = Math.round(pkp * 0.22);
        }
        resultData = {
          year,
          peredaranBruto,
          bebanOperasional,
          penghasilanKenaPajak: pkp,
          estimasiPphBadanPasal31E: pphTerutang,
          catatanCoretax: 'Siap direkonsiliasi ke Lampiran 1A/1B Coretax pada menu Pajak -> SPT Tahunan.',
        };
        break;
      }

      case 'manage_client': {
        if (args.action === 'list') {
          let q = sb.from('clients').select('id, nama_perusahaan, alamat_lengkap, npwp, pic_name, phone_wa, email').order('id', { ascending: false }).limit(20);
          if (args.clientName) q = q.ilike('nama_perusahaan', `%${args.clientName}%`);
          const { data } = await q;
          resultData = { clients: data || [] };
        } else if (args.action === 'create') {
          resultData = await supabaseBotDb.createClient({
            companyName: String(args.clientName || ''),
            address: args.address,
            npwp: args.npwp,
            email: args.email,
            phoneWa: args.phoneWa,
            picName: args.picName,
          });
        } else if (args.action === 'update') {
          const matched = await lookupClientByName(String(args.clientName || ''), sb);
          if (!matched) {
            resultData = { error: `Klien "${args.clientName}" tidak ditemukan.` };
          } else {
            const patch: Record<string, any> = {};
            if (args.address) patch.alamat_lengkap = toSmartTitleCase(String(args.address));
            if (args.npwp) patch.npwp = toUpperCode(String(args.npwp));
            if (args.email) patch.email = String(args.email).trim();
            if (args.phoneWa) patch.phone_wa = String(args.phoneWa).trim();
            if (args.picName) patch.pic_name = toSmartTitleCase(String(args.picName));
            await sb.from('clients').update(patch).eq('id', matched.id);
            resultData = { updated: true, companyName: matched.companyName, ...patch };
          }
        } else if (args.action === 'delete') {
          const matched = await lookupClientByName(String(args.clientName || ''), sb);
          if (!matched) {
            resultData = { error: `Klien "${args.clientName}" tidak ditemukan.` };
          } else {
            const { data: activeDocs } = await sb
              .from('transaction_documents')
              .select('doc_number')
              .eq('client_id', matched.id)
              .eq('approval_status', 'approved')
              .is('deleted_at', null)
              .limit(3);
            if (activeDocs && activeDocs.length > 0) {
              resultData = { error: `Klien masih memiliki dokumen aktif (${activeDocs.map((d: any) => d.doc_number).join(', ')}).` };
            } else {
              await sb.from('transaction_documents').update({ client_id: null }).eq('client_id', matched.id);
              await sb.from('documents').delete().eq('client_id', matched.id);
              await sb.from('clients').delete().eq('id', matched.id);
              resultData = { deleted: true, companyName: matched.companyName };
            }
          }
        }
        break;
      }

      case 'manage_product': {
        if (args.action === 'list') {
          let q = sb.from('products').select('id, nama_barang, satuan, harga_modal, harga_jual, stock_qty').order('id', { ascending: false }).limit(20);
          if (args.name) q = q.ilike('nama_barang', `%${args.name}%`);
          const { data } = await q;
          resultData = { products: data || [] };
        } else if (args.action === 'create') {
          resultData = await supabaseBotDb.createProduct({
            name: String(args.name || ''),
            unit: args.unit,
            buyPrice: args.buyPrice,
            sellPrice: Number(args.sellPrice) || 0,
            stockQty: args.stockQty,
          });
        } else {
          const patch: Record<string, any> = {};
          if (args.unit) patch.satuan = String(args.unit).toUpperCase();
          if (args.stockQty != null) patch.stock_qty = Number(args.stockQty);
          const { data } = await sb
            .from('products')
            .update(patch)
            .ilike('nama_barang', `%${String(args.name || '').trim()}%`)
            .select('id, nama_barang, satuan, stock_qty')
            .limit(1)
            .maybeSingle();
          resultData = data || { error: 'Barang tidak ditemukan.' };
        }
        break;
      }

      case 'record_purchase': {
        resultData = await supabaseBotDb.recordPurchase({
          productName: String(args.productName || ''),
          qty: Number(args.qty) || 1,
          unit: args.unit,
          buyPrice: args.buyPrice,
          supplierName: args.supplierName,
          purchaseDate: args.purchaseDate,
          notes: args.notes,
          createdBy: ctx.actor.fullName,
        });
        break;
      }

      case 'get_or_update_product_price': {
        if (args.action === 'check') {
          resultData = await supabaseBotDb.checkProductPrice(String(args.productName || ''));
        } else {
          resultData = await supabaseBotDb.updateProductPrice({
            productName: String(args.productName || ''),
            buyPrice: args.buyPrice,
            sellPrice: args.sellPrice,
            changedBy: ctx.actor.fullName,
          });
        }
        break;
      }

      case 'manage_user': {
        if (args.action === 'list') {
          const { data } = await sb
            .from('user_profiles')
            .select('id, full_name, email, role, is_active, telegram_username, phone_number')
            .order('created_at', { ascending: false });
          resultData = { users: data || [] };
        } else if (args.action === 'create') {
          resultData = await supabaseBotDb.createPendingBotUser({
            fullName: String(args.fullName || ''),
            telegramUsername: args.telegramUsername,
            phoneNumber: args.phoneNumber,
            role: (args.role || 'staff') as 'owner' | 'finance' | 'staff',
          });
        } else if (args.action === 'change_role' || args.action === 'deactivate') {
          const { data: target } = await sb
            .from('user_profiles')
            .select('id, full_name, role')
            .or(
              [
                args.fullName ? `full_name.ilike.%${args.fullName}%` : '',
                args.email ? `email.ilike.%${args.email}%` : '',
                args.telegramUsername ? `telegram_username.ilike.%${String(args.telegramUsername).replace(/^@/, '')}%` : '',
              ]
                .filter(Boolean)
                .join(',')
            )
            .limit(1)
            .maybeSingle();
          if (!target) {
            resultData = { error: 'User target tidak ditemukan.' };
          } else if (args.action === 'change_role') {
            await sb.from('user_profiles').update({ role: args.role }).eq('id', target.id);
            resultData = { updated: true, fullName: target.full_name, role: args.role };
          } else {
            await sb.from('user_profiles').update({ is_active: false }).eq('id', target.id);
            resultData = { deactivated: true, fullName: target.full_name };
          }
        }
        break;
      }

      case 'update_company_settings': {
        const patch: Record<string, any> = {};
        if (args.companyName) patch.company_name = args.companyName;
        if (args.address) patch.address = args.address;
        if (args.phone) patch.phone = args.phone;
        if (args.email) patch.email = args.email;
        if (typeof args.isPkp === 'boolean') patch.is_pkp = args.isPkp;
        if (args.bankName) patch.bank_name = args.bankName;
        if (args.bankAccount) patch.bank_account = args.bankAccount;
        if (args.bankAccountName) patch.bank_account_name = args.bankAccountName;
        const { data: existing } = await sb.from('company_settings').select('id').limit(1).maybeSingle();
        if (existing?.id) {
          await sb.from('company_settings').update(patch).eq('id', existing.id);
        }
        resultData = { updated: true, ...patch };
        break;
      }

      case 'switch_ai_model': {
        const modelId = String(args.modelId || '');
        if (!isValidAiModel(modelId)) {
          resultData = { error: `Model "${modelId}" tidak valid. Pilihan: ${AI_MODELS.map((m) => m.id).join(', ')}` };
        } else {
          await supabaseBotDb.setAiModel(modelId);
          resultData = { updated: true, modelId };
        }
        break;
      }

      case 'save_owner_memory': {
        const content = String(args.content || '').trim();
        const category = String(args.category || 'aturan');
        const { error } = await sb.from('ai_owner_memory').insert([
          {
            category,
            content,
            created_by: ctx.actor.fullName,
            is_active: true,
          },
        ]);
        if (error) {
          resultData = { error: error.message };
        } else {
          learnedNote = `🧠 Dipelajari: ${content}`;
          resultData = { saved: true, category, content };
        }
        break;
      }

      case 'list_owner_memories': {
        const memories = await loadOwnerMemories(sb);
        resultData = { count: memories.length, memories };
        break;
      }

      case 'delete_owner_memory': {
        if (args.memoryId) {
          await sb.from('ai_owner_memory').update({ is_active: false }).eq('id', args.memoryId);
          resultData = { deleted: true, memoryId: args.memoryId };
        } else if (args.keyword) {
          await sb
            .from('ai_owner_memory')
            .update({ is_active: false })
            .ilike('content', `%${String(args.keyword).trim()}%`);
          resultData = { deleted: true, keyword: args.keyword };
        } else {
          resultData = { error: 'Sebutkan memoryId atau keyword memori yang ingin dihapus.' };
        }
        break;
      }

      default:
        resultData = { error: `Tool ${toolName} tidak dikenali.` };
    }

    await logAiAction(sb, {
      actorId: ctx.actor.id,
      actorName: ctx.actor.fullName,
      channel: ctx.channel,
      toolName,
      args,
      status: ctx.skipConfirmationCheck ? 'confirmed' : 'executed',
      resultSummary: JSON.stringify(resultData || {}),
    });

    return { ok: true, data: resultData, draft: createdDraft, learnedNote };
  } catch (err: any) {
    const msg = String(err?.message || 'Gagal mengeksekusi tool.');
    await logAiAction(sb, {
      actorId: ctx.actor.id,
      actorName: ctx.actor.fullName,
      channel: ctx.channel,
      toolName,
      args,
      status: 'error',
      resultSummary: msg,
    });
    return { ok: false, data: { error: msg } };
  }
}

async function callGeminiWithTools(params: {
  model: string;
  systemInstruction: string;
  contents: any[];
}): Promise<{ data: any; modelUsed: string }> {
  const keys = getGeminiApiKeys();
  if (keys.length === 0) throw new Error('GEMINI_API_KEY belum dikonfigurasi.');

  const modelsToTry = Array.from(new Set([params.model || DEFAULT_AI_MODEL, FALLBACK_AI_MODEL]));
  let lastError = 'Gagal memanggil Gemini.';

  for (const model of modelsToTry) {
    for (const key of keys) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemInstruction }] },
            contents: params.contents,
            tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
            generationConfig: { temperature: 0.2 },
          }),
        });
        if (!res.ok) {
          lastError = `Gemini ${res.status}: ${await res.text()}`;
          if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) continue;
          continue;
        }
        return { data: await res.json(), modelUsed: model };
      } catch (e: any) {
        lastError = String(e?.message || 'Network error');
      }
    }
  }
  throw new Error(lastError);
}

export async function runOwnerAiAgent(params: {
  actor: OwnerActor;
  channel: 'web' | 'telegram';
  message: string;
  audio?: AudioInput;
  history?: ChatTurn[];
  model?: string;
  activeDraftId?: string;
  lastApprovedDocId?: string;
}): Promise<OwnerAgentResult> {
  if (!isOwnerEligible(params.actor)) {
    throw new Error('Owner AI Agent hanya aktif untuk akun Owner aktif.');
  }

  const sb = getDb();
  const memories = await loadOwnerMemories(sb);
  const memoryBlock =
    memories.length > 0
      ? `\n\nATURAN & MEMORI OWNER AKTIF (${memories.length}):\n` +
        memories.map((m, i) => `${i + 1}. [${m.category}] ${m.content}`).join('\n')
      : '';

  const systemInstruction = `Kamu adalah Asisten AI Eksekutif LontarERP (Akses Penuh Khusus Owner: ${params.actor.fullName}).
Kamu memiliki akses ke seluruh fungsi ERP melalui tool calling (dokumen, arsip, pembayaran, kas, aset tetap, pajak SPT/Coretax, master klien/barang/pembelian/harga, manajemen user, pengaturan perusahaan, dan sistem belajar memori Owner).

ATURAN PENTING:
1. Jawab ringkas, jelas, akurat dalam Bahasa Indonesia, memakai format Rupiah yang rapi.
2. Jika Owner memberi aturan bisnis baru, koreksi, alias nama barang, atau preferensi klien (contoh: "ingat mulai sekarang...", "kalau PT ABC pakai harga...", "alias barang X adalah Y"), WAJIB otomatis panggil tool \`save_owner_memory\` agar tersimpan permanen.
3. Jika Owner menyebut alamat klien saat membuat/mengubah dokumen, WAJIB masukkan ke \`clientAddress\`, JANGAN ke \`notes\`.
4. Untuk input berupa audio/voice note, pahami isi ucapannya dan langsung jalankan tool yang sesuai atau jawab pertanyaannya.
5. Jika informasi wajib belum jelas, tanyakan singkat tanpa mengarang angka.${memoryBlock}`;

  const contents: any[] = [];
  if (Array.isArray(params.history)) {
    for (const h of params.history.slice(-6)) {
      if (!h.text?.trim()) continue;
      contents.push({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text.trim() }],
      });
    }
  }

  const userParts: any[] = [];
  if (params.message?.trim()) userParts.push({ text: params.message.trim() });
  if (params.audio?.base64) {
    userParts.push({
      inlineData: {
        mimeType: params.audio.mimeType,
        data: params.audio.base64,
      },
    });
    if (!params.message?.trim()) {
      userParts.push({ text: 'Dengarkan voice note ini dan jalankan perintah Owner.' });
    }
  }
  contents.push({ role: 'user', parts: userParts });

  const learnedNotes: string[] = [];
  let createdDraft: OwnerAgentResult['draft'] | undefined;
  let pendingConfirmation: PendingOwnerConfirmation | undefined;
  let modelUsed = params.model || DEFAULT_AI_MODEL;

  for (let step = 0; step < 5; step++) {
    const res = await callGeminiWithTools({
      model: modelUsed,
      systemInstruction,
      contents,
    });
    modelUsed = res.modelUsed;

    const candidate = res.data?.candidates?.[0];
    const parts: any[] = candidate?.content?.parts || [];
    const fnCalls = parts.filter((p) => p?.functionCall);

    if (fnCalls.length === 0) {
      const replyText = parts
        .map((p) => p?.text || '')
        .join('')
        .trim();
      const finalReply = [
        ...learnedNotes,
        replyText || 'Selesai diproses.',
      ]
        .filter(Boolean)
        .join('\n\n');

      return {
        reply: finalReply,
        modelUsed,
        learnedNotes,
        draft: createdDraft,
        pendingConfirmation,
      };
    }

    contents.push({ role: 'model', parts });
    const responseParts: any[] = [];

    for (const fcPart of fnCalls) {
      const fnName = String(fcPart.functionCall.name);
      const fnArgs = (fcPart.functionCall.args || {}) as Record<string, any>;
      const exec = await executeOwnerTool(fnName, fnArgs, {
        actor: params.actor,
        channel: params.channel,
        activeDraftId: params.activeDraftId,
        lastApprovedDocId: params.lastApprovedDocId,
      });

      if (exec.learnedNote) learnedNotes.push(exec.learnedNote);
      if (exec.draft) createdDraft = exec.draft;
      if (exec.pendingConfirmation) pendingConfirmation = exec.pendingConfirmation;

      responseParts.push({
        functionResponse: {
          name: fnName,
          response: exec.data,
        },
      });
    }

    contents.push({ role: 'user', parts: responseParts });

    if (pendingConfirmation) {
      return {
        reply: [
          ...learnedNotes,
          `⚠️ <b>Konfirmasi Aksi Kritis</b>\n${pendingConfirmation.summaryText}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        modelUsed,
        learnedNotes,
        draft: createdDraft,
        pendingConfirmation,
      };
    }
  }

  return {
    reply: [...learnedNotes, 'Perintah Owner selesai diproses.'].filter(Boolean).join('\n\n'),
    modelUsed,
    learnedNotes,
    draft: createdDraft,
  };
}
