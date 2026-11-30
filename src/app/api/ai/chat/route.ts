import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { extractPurchaseOrderFromBytes, MAX_PO_FILE_BYTES } from '@/lib/poExtractor';
import { parseUserIntent, AiNotConfiguredError, type ChatTurn } from '@/lib/telegramAiParser';
import { supabaseBotDb } from '@/lib/telegramBotDb';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { DEFAULT_AI_MODEL } from '@/lib/aiModels';
import { formatItemDescription } from '@/lib/textFormat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fmtRp = (n: number) => `Rp${Math.round(n || 0).toLocaleString('id-ID')}`;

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

    const contentType = req.headers.get('content-type') || '';
    const model = (await supabaseBotDb.getAiModel()) || DEFAULT_AI_MODEL;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (file && file instanceof File) {
        if (file.size > MAX_PO_FILE_BYTES) {
          return NextResponse.json({ error: 'Ukuran berkas PO maksimal 4 MB.' }, { status: 400 });
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const po = await extractPurchaseOrderFromBytes({
          bytes,
          mimeType: file.type || 'application/octet-stream',
          filename: file.name,
          model,
        });

        const company = await supabaseBotDb.getCompanySettings();
        const calc = calculateInvoice({
          items: po.items,
          isPkp: company.isPkp,
        });
        const draft = await supabaseBotDb.createDraftDocument({
          docType: 'invoice',
          clientName: po.clientName,
          clientAddress: po.clientAddress,
          poNumber: po.poNumber || undefined,
          poDate: po.poDate || undefined,
          items: po.items.map((it) => ({
            description: formatItemDescription(it.description),
            qty: it.qty,
            unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
            unitPrice: it.unitPrice,
          })),
          ...calc,
          sourceChannel: 'web_ai',
        });

        const itemSummary = po.items
          .slice(0, 8)
          .map((it, idx) => `${idx + 1}. ${it.description} (${it.qty} ${it.unit})`)
          .join('\n');

        return NextResponse.json({
          ok: true,
          reply: `PO berhasil diekstrak untuk ${po.clientName}${po.poNumber ? ` (No. PO: ${po.poNumber})` : ''}.\n${itemSummary}\n\nDraft Invoice ${draft.docNumber} telah disiapkan.${po.autoCreatedClient ? ' Klien baru otomatis ditambahkan ke master.' : ''}${po.autoCreatedProductsCount ? ` ${po.autoCreatedProductsCount} barang baru disimpan ke master (harga Rp0).` : ''}`,
          draft: {
            id: draft.id,
            docNumber: draft.docNumber,
            pdfUrl: `/api/documents/${draft.id}/pdf`,
            excelUrl: `/api/documents/${draft.id}/excel`,
          },
        });
      }
    }

    const body = (await req.json()) as {
      message?: string;
      history?: ChatTurn[];
    };
    const message = String(body?.message || '').trim();
    if (!message) {
      return NextResponse.json({ error: 'Pesan tidak boleh kosong.' }, { status: 400 });
    }

    const history = Array.isArray(body?.history) ? body.history.slice(-4) : [];
    const parsed = await parseUserIntent(message, { model, history });
    const { intent, data } = parsed;

    switch (intent) {
      case 'clarify':
        return NextResponse.json({ ok: true, reply: String(data.replyMessage || 'Bisa diperjelas maksudnya?') });

      case 'check_unpaid': {
        const rows = await supabaseBotDb.queryUnpaidInvoices(data.keyword || undefined);
        if (rows.length === 0) {
          return NextResponse.json({ ok: true, reply: 'Semua invoice sudah lunas atau tidak ada yang cocok.' });
        }
        const total = rows.reduce((s, r) => s + Number(r.outstanding_amount || 0), 0);
        const lines = rows
          .slice(0, 8)
          .map((r, i) => `${i + 1}. ${r.doc_number} - ${r.client_name} (${fmtRp(r.outstanding_amount)})`)
          .join('\n');
        return NextResponse.json({
          ok: true,
          reply: `Daftar Invoice Belum Bayar (${rows.length}):\n${lines}\n\nTotal Piutang: ${fmtRp(total)}`,
        });
      }

      case 'check_product_price': {
        const info = await supabaseBotDb.checkProductPrice(data.productName);
        if (!info) {
          return NextResponse.json({ ok: true, reply: `Barang "${data.productName}" tidak ditemukan di master.` });
        }
        const hist =
          info.history.length > 0
            ? '\n\nRiwayat Harga (Maks. 5):\n' +
              info.history
                .map(
                  (h, i) =>
                    `${i + 1}. ${new Date(h.createdAt).toLocaleDateString('id-ID')}: Modal ${fmtRp(h.oldBuyPrice)} -> ${fmtRp(h.newBuyPrice)} | Jual ${fmtRp(h.oldSellPrice)} -> ${fmtRp(h.newSellPrice)}`
                )
                .join('\n')
            : '\n\nBelum ada riwayat perubahan harga.';
        return NextResponse.json({
          ok: true,
          reply: `${info.name} (${info.unit})\nStok: ${info.stockQty}\nHarga Modal: ${fmtRp(info.buyPrice)}\nHarga Jual: ${fmtRp(info.sellPrice)}${hist}`,
        });
      }

      case 'record_purchase': {
        const res = await supabaseBotDb.recordPurchase({
          productName: data.productName,
          qty: data.qty,
          unit: data.unit,
          buyPrice: data.buyPrice,
          supplierName: data.supplierName,
          purchaseDate: data.purchaseDate,
          notes: data.notes,
        });
        return NextResponse.json({
          ok: true,
          reply: `Pembelian ${res.productName} (${data.qty} ${data.unit || 'PCS'}) berhasil dicatat. Stok kini: ${res.newStock}.`,
        });
      }

      case 'update_product_price': {
        const res = await supabaseBotDb.updateProductPrice({
          productName: data.productName,
          buyPrice: data.buyPrice,
          sellPrice: data.sellPrice,
        });
        return NextResponse.json({
          ok: true,
          reply: `Harga ${res.name} diperbarui (Modal: ${fmtRp(res.buyPrice)} | Jual: ${fmtRp(res.sellPrice)}) dan tercatat di riwayat harga.`,
        });
      }

      case 'create_client':
        await supabaseBotDb.createClient({
          companyName: data.companyName,
          npwp: data.npwp,
          address: data.address,
          email: data.email,
          phoneWa: data.phoneWa,
          picName: data.picName,
        });
        return NextResponse.json({ ok: true, reply: `Klien "${data.companyName}" berhasil ditambahkan.` });

      case 'create_product':
        await supabaseBotDb.createProduct({
          name: data.name,
          unit: data.unit,
          buyPrice: data.buyPrice,
          sellPrice: data.sellPrice,
          stockQty: data.stockQty,
        });
        return NextResponse.json({ ok: true, reply: `Barang "${data.name}" berhasil ditambahkan.` });

      case 'record_cash_tx': {
        const r = await supabaseBotDb.recordCashTx({
          txType: data.txType,
          amount: data.amount,
          description: data.description,
          categoryAccountCode: data.categoryAccountCode,
          txDate: data.txDate,
          fiscalTag: data.fiscalTag,
        });
        return NextResponse.json({
          ok: true,
          reply: `Transaksi kas ${data.txType === 'income' ? 'masuk' : 'keluar'} ${fmtRp(data.amount)} tercatat (akun ${r.accountCode}).`,
        });
      }

      case 'create_invoice':
      case 'create_penawaran':
      case 'create_surat_jalan': {
        if (!data.clientName || !Array.isArray(data.items) || data.items.length === 0) {
          return NextResponse.json({
            ok: true,
            reply: 'Sebutkan nama klien serta daftar barang/qty/harga untuk membuat draft dokumen.',
          });
        }
        const docType =
          intent === 'create_invoice'
            ? 'invoice'
            : intent === 'create_penawaran'
            ? 'penawaran'
            : 'surat_jalan';
        const company = await supabaseBotDb.getCompanySettings();
        const calc = calculateInvoice({
          items: data.items,
          isPkp: company.isPkp,
          ppnMode: data.includePpn === false ? 0 : data.includePpn === true ? 11 : undefined,
          salesDiscount: data.salesDiscount,
        });
        const draft = await supabaseBotDb.createDraftDocument({
          docType,
          clientName: data.clientName,
          poNumber: data.poNumber,
          poDate: data.poDate,
          items: data.items.map((it: any) => ({
            description: formatItemDescription(it.description || ''),
            qty: Number(it.qty) || 1,
            unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
            unitPrice: docType === 'surat_jalan' ? 0 : Number(it.unitPrice) || 0,
          })),
          ...calc,
          sourceChannel: 'web_ai',
        });
        return NextResponse.json({
          ok: true,
          reply: `Draft ${draft.docNumber} untuk ${draft.renderPayload.clientName} berhasil dibuat${docType === 'surat_jalan' ? '' : ` (${fmtRp(draft.renderPayload.grandTotal)})`}.`,
          draft: {
            id: draft.id,
            docNumber: draft.docNumber,
            pdfUrl: `/api/documents/${draft.id}/pdf`,
            excelUrl: `/api/documents/${draft.id}/excel`,
          },
        });
      }

      default:
        return NextResponse.json({
          ok: true,
          reply: 'Perintah diterima. Untuk aksi ini silakan gunakan formulir terkait atau jelaskan lebih rinci.',
        });
    }
  } catch (err: any) {
    if (err instanceof AiNotConfiguredError) {
      return NextResponse.json(
        { error: 'API Key Gemini belum dikonfigurasi di environment server.' },
        { status: 503 }
      );
    }
    console.error('[WEB_AI_CHAT_ERR]', err);
    return NextResponse.json(
      { error: String(err?.message || 'Gagal memproses permintaan AI.') },
      { status: 500 }
    );
  }
}
