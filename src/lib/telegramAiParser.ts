import { DEFAULT_AI_MODEL, FALLBACK_AI_MODEL } from '@/lib/aiModels';
import { normalizePhone, normalizeTelegramUsername } from '@/lib/userIdentity';
import { toSmartTitleCase, toUpperCode, formatItemDescription } from '@/lib/textFormat';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export type AiIntent =
  | 'create_invoice'
  | 'create_surat_jalan'
  | 'create_penawaran'
  | 'update_draft'
  | 'record_payment'
  | 'record_cash_tx'
  | 'record_purchase'
  | 'check_product_price'
  | 'update_product_price'
  | 'create_fixed_asset'
  | 'create_client'
  | 'create_product'
  | 'check_unpaid'
  | 'delete_doc'
  | 'create_user'
  | 'clarify';

export interface ParsedIntent {
  intent: AiIntent;
  data: Record<string, any>;
  transcript?: string;
  modelUsed: string;
}

export interface AudioInput {
  base64: string;
  mimeType: string;
}

export interface UnitPriceAdjustment {
  mode: 'percent' | 'fixed';
  value: number;
  targetItemKeyword?: string | null;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super('GEMINI_API_KEY belum dikonfigurasi di environment.');
    this.name = 'AiNotConfiguredError';
  }
}

const INTENTS: AiIntent[] = [
  'create_invoice',
  'create_surat_jalan',
  'create_penawaran',
  'update_draft',
  'record_payment',
  'record_cash_tx',
  'record_purchase',
  'check_product_price',
  'update_product_price',
  'create_fixed_asset',
  'create_client',
  'create_product',
  'check_unpaid',
  'delete_doc',
  'create_user',
  'clarify',
];

const FISCAL_GROUPS = [
  'kelompok_1',
  'kelompok_2',
  'kelompok_3',
  'kelompok_4',
  'bangunan_permanen',
  'bangunan_non_permanen',
];

const FISCAL_TAGS = ['promosi', 'entertainment', 'natura', 'sanksi'];

export function getGeminiApiKeys(): string[] {
  const keys = [
    process.env.GEMINI_API_KEY_1,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY,
  ]
    .map((k) => (k || '').trim())
    .filter(Boolean);
  return Array.from(new Set(keys));
}

const SYSTEM_PROMPT = `Kamu adalah asisten input data untuk LontarERP (ERP akuntansi perusahaan Indonesia).
Ubah pesan bebas (teks atau audio/voice note) pengguna menjadi SATU intent JSON.
Balas HANYA JSON dengan bentuk {"intent": "...", "data": {...}, "transcript": "..."}.
Jika input berupa suara/audio, tulis hasil transkripsi ucapan pengguna secara akurat di field "transcript", lalu ekstrak intent & data dari ucapan tersebut. Jika input berupa teks biasa, kosongkan "transcript".
Semua nominal dalam Rupiah sebagai angka bulat tanpa pemisah (contoh "1,5 juta" menjadi 1500000, "50rb" menjadi 50000).
Tanggal berformat YYYY-MM-DD. Jika pengguna menyebut "hari ini" atau tidak menyebut tanggal, kosongkan field tanggal.

Intent yang tersedia:
- create_invoice: {clientName?, clientAddress?, items?:[{description, qty, unit?, unitPrice}], sourceDocNumber?, useLastApprovedDoc?, unitPriceAdjustment?:{mode:"percent"|"fixed", value, targetItemKeyword?:string|null}, poNumber?, poDate?, salesDiscount?, includePpn?, notes?}
- create_surat_jalan: {clientName?, clientAddress?, items?:[{description, qty, unit?}], sourceDocNumber?, useLastApprovedDoc?, poNumber?, poDate?, deliveryAddress?, deliveryDate?, notes?}
- create_penawaran: {clientName?, clientAddress?, sphModel?:"model_1"|"model_2", permintaanNo?, permintaanDate?, permintaanBagian?, items?:[{description, qty, unit?, unitPrice}], sourceDocNumber?, useLastApprovedDoc?, unitPriceAdjustment?:{mode:"percent"|"fixed", value, targetItemKeyword?:string|null}, validDays?, includePpn?, notes?}
- update_draft: {clientName?, clientAddress?, sphModel?:"model_1"|"model_2", permintaanNo?, permintaanDate?, permintaanBagian?, items?:[{description, qty, unit?, unitPrice}], unitPriceAdjustment?:{mode:"percent"|"fixed", value, targetItemKeyword?:string|null}, poNumber?, poDate?, salesDiscount?, includePpn?, notes?}  (dipakai HANYA bila ada DRAFT DOKUMEN AKTIF yang belum di-approve dan pengguna ingin menambah item, menghapus/mengubah item, mengubah satuan/qty/harga/diskon, mengubah klien/alamat klien, mengubah model SPH, atau menambahkan No. PO & Tanggal PO; kembalikan daftar "items" LENGKAP hasil penggabungan draft aktif + revisi terbaru)
- record_payment: {docNumber?, clientName?, amountPaid, paymentDate?, paymentMethod?, pph23Withheld?, bupotNumber?}  (pelunasan invoice)
- record_cash_tx: {txType:"income"|"expense", amount, categoryAccountCode?, description, txDate?, fiscalTag?:"promosi"|"entertainment"|"natura"|"sanksi"|null}  (kas & bank)
- record_purchase: {productName, qty, unit?, buyPrice?, supplierName?, purchaseDate?, notes?}  (input pembelian barang / tambah stok gudang; contoh "beli 10 rim kertas A4 @42000 dari Toko ABC")
- check_product_price: {productName}  (cek harga modal/jual terkini, stok, & riwayat perubahan harga barang)
- update_product_price: {productName, buyPrice?, sellPrice?}  (ubah harga modal dan/atau harga jual barang yang sudah ada di master)
- create_fixed_asset: {assetName, acquisitionDate, acquisitionCost, commercialLifeYears, fiscalGroup:"kelompok_1"|"kelompok_2"|"kelompok_3"|"kelompok_4"|"bangunan_permanen"|"bangunan_non_permanen"}
- create_client: {companyName, npwp?, address?, email?, phoneWa?, picName?}
- create_product: {name, unit?, buyPrice?, sellPrice, stockQty?}
- check_unpaid: {keyword?}  (cek invoice belum bayar)
- delete_doc: {docNumber}  (hapus dokumen)
- create_user: {fullName, telegramUsername?, phoneNumber?, role?:"owner"|"finance"|"staff"}  (daftarkan user baru ke bot; contoh "Tambah user baru Budi, username @budi_lpj, role finance" atau "Daftarkan staff Rina no hp 081234567890")
- clarify: {replyMessage}  (dipakai bila data WAJIB belum disebut, atau pesan di luar fungsi ERP; tanyakan kekurangannya singkat dalam Bahasa Indonesia)

Aturan:
- AUTO-COPY ANTAR DOKUMEN: Jika pengguna menyebut nomor dokumen sumber (misal "INV/0002/LPJ-GAD/XI/2026", "SPH/...", "SJ/...") seperti "buatkan surat jalannya dari INV/0002/LPJ-GAD/XI/2026", WAJIB isi "sourceDocNumber" dengan nomor tersebut dan JANGAN pakai clarify walau item/klien tidak diulang.
- Jika pengguna berkata singkat "buatkan surat jalannya", "lanjut surat jalan", "jadikan invoice", atau menyebut nama klien untuk menyalin dari dokumen terakhirnya tanpa menulis ulang item, set "useLastApprovedDoc": true (dan "clientName" bila disebut) dan JANGAN pakai clarify.
- MODIFIKASI HARGA SATUAN ("unitPriceAdjustment"): Saat menyalin dokumen (create_penawaran / create_invoice) atau merevisi draft (update_draft), jika pengguna meminta penyesuaian harga satuan relatif dalam persen atau nominal Rupiah:
  • Contoh "kurangi 50% dari harga per satuannya" atau "diskon harga satuan 50%" -> unitPriceAdjustment: {"mode": "percent", "value": -50, "targetItemKeyword": null}
  • Contoh "naikkan 10%" atau "markup 15%" -> unitPriceAdjustment: {"mode": "percent", "value": 10, "targetItemKeyword": null}
  • Contoh "potong 5000 per pcs" -> unitPriceAdjustment: {"mode": "fixed", "value": -5000, "targetItemKeyword": null}
  • Jika hanya untuk barang tertentu (misal "naikkan harga kertas 10%"), isi "targetItemKeyword": "kertas". Jika untuk semua item, isi null.
  • Saat memakai "unitPriceAdjustment" pada salin dokumen atau update_draft tanpa mengubah daftar barang lain, KOSONGKAN "items" agar server menghitung perubahan harga satuan secara presisi dari data asli (jangan dihitung dua kali).
- WAJIB ekstrak field "unit" untuk setiap item pada create_invoice, create_surat_jalan, create_penawaran, dan update_draft sesuai ucapan/ketikan pengguna (misal "Paket", "Ctn", "Rim", "Dus", "Box", "Rol", "Set", "Unit", "Kg"). Isi "Pcs" HANYA jika pengguna sama sekali tidak menyebut satuan.
- Jika ada DRAFT DOKUMEN AKTIF di konteks dan pengguna mengirim revisi/tambahan (misal "tambah 2 box tinta @100rb", "ganti satuan jadi paket", "tambah no PO PO-001"), WAJIB gunakan intent "update_draft" dan kembalikan items LENGKAP hasil penggabungan draft sebelumnya + revisi terbaru.
- Perhatikan RIWAYAT PERCAKAPAN yang dikirim sebelum pesan terbaru. Jika kamu sebelumnya bertanya data yang kurang (misal nama klien) lalu pengguna menjawab singkat (misal "PT Maju Jaya Abadi"), anggap itu jawaban atas pertanyaan tersebut: gabungkan dengan data di pesan-pesan sebelumnya (klien, item, harga) dan keluarkan intent LENGKAP yang sedang dibahas. Jangan menebak intent lain seperti create_product.
- Untuk create_user, role dikosongkan bila pengguna tidak menyebutnya.
- Jangan mengarang data wajib. Jika nama klien, barang, harga, nominal, atau nomor dokumen yang diperlukan tidak disebut, pakai clarify.
- Kelompok harta: laptop/komputer/meja/kursi kelompok_1 (4 tahun), mesin ringan/kendaraan roda empat kelompok_2 (8 tahun), kelompok_3 (16 tahun), kelompok_4 (20 tahun), bangunan permanen/non permanen sesuai penyebutan.
- MODEL SPH ("sphModel"): Jika pengguna menyebut "model 2", "permintaan", atau "bagian" saat membuat/mengubah Surat Penawaran, set "sphModel": "model_2" dan ekstrak permintaanNo, permintaanDate, permintaanBagian bila disebut. Jika menyebut "model 1" atau "standar", set "sphModel": "model_1". Jika tidak menyebut model sama sekali, kosongkan "sphModel".
- ALAMAT KLIEN ("clientAddress"): Jika pengguna menyebut alamat klien/perusahaan (contoh: "alamat Jl. Industri No. 12 Bekasi" atau "kirim ke PT Maju, Jl. Sudirman No. 5"), WAJIB simpan ke field "clientAddress", JANGAN masukkan ke "notes".
- includePpn: true hanya jika pengguna menyebut pakai PPN, false jika menyebut tanpa PPN, selain itu kosongkan.
- Akun kas: pendapatan 4-1001 (jasa) atau 4-1002 (penjualan); beban 5-1001 (operasional), 5-1002 (gaji), 5-1004 (lain-lain). Kosongkan jika ragu.`;

function toMoney(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
  if (typeof v === 'string') {
    const digits = v.replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  }
  return 0;
}

function toQty(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function toStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
}

function toDate(v: unknown): string | undefined {
  const s = toStr(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}

function clarify(msg: string): { intent: AiIntent; data: Record<string, any> } {
  return { intent: 'clarify', data: { replyMessage: msg } };
}

function toSignedNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const cleaned = v.trim().replace(/\s+/g, '').replace(/%/g, '');
    if (!cleaned) return 0;
    const neg = cleaned.startsWith('-');
    const numPart = cleaned
      .replace(/^[+-]/, '')
      .replace(/\.(?=\d{3}(?:\D|$))/g, '')
      .replace(',', '.');
    const n = Number(numPart);
    if (!Number.isFinite(n)) return 0;
    return neg ? -n : n;
  }
  return 0;
}

function sanitizeUnitPriceAdjustment(raw: unknown): UnitPriceAdjustment | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const mode = r.mode === 'percent' || r.mode === 'fixed' ? r.mode : undefined;
  const value = toSignedNumber(r.value);
  if (!mode || value === 0) return undefined;
  const kw = toStr(r.targetItemKeyword);
  return {
    mode,
    value,
    targetItemKeyword: kw ? kw : null,
  };
}

function cleanItems(raw: unknown, withPrice: boolean) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((it: any) => ({
      description: formatItemDescription(toStr(it?.description ?? it?.name)),
      qty: toQty(it?.qty),
      unitPrice: withPrice ? toMoney(it?.unitPrice ?? it?.price) : 0,
      unit: (toStr(it?.unit) || 'PCS').toUpperCase(),
    }))
    .filter((it) => it.description.length > 0);
}

/** Validasi struktur hasil Gemini; data wajib yang kosong diubah menjadi intent clarify. */
export function sanitizeIntent(
  intentRaw: unknown,
  dataRaw: unknown
): { intent: AiIntent; data: Record<string, any> } {
  const intent = INTENTS.includes(intentRaw as AiIntent) ? (intentRaw as AiIntent) : 'clarify';
  const d: Record<string, any> = dataRaw && typeof dataRaw === 'object' ? (dataRaw as any) : {};

  switch (intent) {
    case 'create_invoice':
    case 'create_penawaran': {
      const sourceDocNumber = toUpperCode(toStr(d.sourceDocNumber));
      const useLastApprovedDoc = Boolean(d.useLastApprovedDoc);
      const unitPriceAdjustment = sanitizeUnitPriceAdjustment(d.unitPriceAdjustment);
      const clientName = toSmartTitleCase(toStr(d.clientName));
      const items = cleanItems(d.items, true);
      if (!sourceDocNumber && !useLastApprovedDoc) {
        if (!clientName) return clarify('Untuk siapa dokumen ini dibuat? Sebutkan nama klien/perusahaan.');
        if (items.length === 0) return clarify('Barang atau jasa apa yang ditagihkan, berapa qty dan harga satuannya?');
        const noPrice = items.find((i) => i.unitPrice <= 0);
        if (noPrice) return clarify(`Berapa harga satuan untuk "${noPrice.description}"?`);
      }
      const clientAddress = toSmartTitleCase(toStr(d.clientAddress));
      const sphModel =
        d.sphModel === 'model_2' || d.sphModel === 'model_1' ? d.sphModel : undefined;
      return {
        intent,
        data: {
          sourceDocNumber: sourceDocNumber || undefined,
          useLastApprovedDoc,
          unitPriceAdjustment,
          clientName,
          clientAddress: clientAddress || undefined,
          sphModel,
          permintaanNo: d.permintaanNo ? toStr(d.permintaanNo) : undefined,
          permintaanDate: toDate(d.permintaanDate),
          permintaanBagian: d.permintaanBagian ? toSmartTitleCase(toStr(d.permintaanBagian)) : undefined,
          items,
          poNumber: d.poNumber ? toUpperCode(toStr(d.poNumber)) : undefined,
          poDate: toDate(d.poDate),
          salesDiscount: toMoney(d.salesDiscount),
          includePpn: typeof d.includePpn === 'boolean' ? d.includePpn : undefined,
          validDays: Number(d.validDays) > 0 ? Math.round(Number(d.validDays)) : undefined,
          notes: toSmartTitleCase(toStr(d.notes)),
        },
      };
    }
    case 'update_draft': {
      const items = Array.isArray(d.items) ? cleanItems(d.items, true) : undefined;
      const unitPriceAdjustment = sanitizeUnitPriceAdjustment(d.unitPriceAdjustment);
      const clientAddress = toSmartTitleCase(toStr(d.clientAddress));
      const sphModel =
        d.sphModel === 'model_2' || d.sphModel === 'model_1' ? d.sphModel : undefined;
      return {
        intent: 'update_draft',
        data: {
          clientName: d.clientName ? toSmartTitleCase(toStr(d.clientName)) : undefined,
          clientAddress: clientAddress || undefined,
          sphModel,
          permintaanNo: d.permintaanNo ? toStr(d.permintaanNo) : undefined,
          permintaanDate: toDate(d.permintaanDate),
          permintaanBagian: d.permintaanBagian ? toSmartTitleCase(toStr(d.permintaanBagian)) : undefined,
          items: items && items.length > 0 ? items : undefined,
          unitPriceAdjustment,
          poNumber: d.poNumber ? toUpperCode(toStr(d.poNumber)) : undefined,
          poDate: toDate(d.poDate),
          salesDiscount: d.salesDiscount != null ? toMoney(d.salesDiscount) : undefined,
          includePpn: typeof d.includePpn === 'boolean' ? d.includePpn : undefined,
          notes: d.notes ? toSmartTitleCase(toStr(d.notes)) : undefined,
        },
      };
    }
    case 'create_surat_jalan': {
      const sourceDocNumber = toUpperCode(toStr(d.sourceDocNumber));
      const useLastApprovedDoc = Boolean(d.useLastApprovedDoc);
      const clientName = toSmartTitleCase(toStr(d.clientName));
      const items = cleanItems(d.items, false);
      if (!sourceDocNumber && !useLastApprovedDoc) {
        if (!clientName) return clarify('Surat jalan ini untuk klien siapa?');
        if (items.length === 0) return clarify('Barang apa saja yang dikirim dan berapa qty-nya?');
      }
      const clientAddress = toSmartTitleCase(toStr(d.clientAddress || d.deliveryAddress));
      return {
        intent,
        data: {
          sourceDocNumber: sourceDocNumber || undefined,
          useLastApprovedDoc,
          clientName,
          clientAddress: clientAddress || undefined,
          items,
          poNumber: d.poNumber ? toUpperCode(toStr(d.poNumber)) : undefined,
          poDate: toDate(d.poDate),
          deliveryAddress: toSmartTitleCase(toStr(d.deliveryAddress)),
          deliveryDate: toDate(d.deliveryDate),
          notes: toSmartTitleCase(toStr(d.notes)),
        },
      };
    }
    case 'record_payment': {
      const amountPaid = toMoney(d.amountPaid);
      const docNumber = toUpperCode(toStr(d.docNumber));
      const clientName = toSmartTitleCase(toStr(d.clientName));
      if (!docNumber && !clientName) return clarify('Pembayaran untuk invoice nomor berapa, atau dari klien siapa?');
      if (amountPaid <= 0) return clarify('Berapa nominal yang dibayarkan?');
      return {
        intent,
        data: {
          docNumber,
          clientName,
          amountPaid,
          paymentDate: toDate(d.paymentDate),
          paymentMethod: toSmartTitleCase(toStr(d.paymentMethod)),
          pph23Withheld: toMoney(d.pph23Withheld),
          bupotNumber: toUpperCode(toStr(d.bupotNumber)),
        },
      };
    }
    case 'record_cash_tx': {
      const amount = toMoney(d.amount);
      const description = toSmartTitleCase(toStr(d.description));
      const txType = d.txType === 'income' || d.txType === 'expense' ? d.txType : '';
      if (!txType) return clarify('Ini uang masuk (pemasukan) atau uang keluar (pengeluaran)?');
      if (amount <= 0) return clarify('Berapa nominal transaksinya?');
      if (!description) return clarify('Apa keterangan transaksi ini?');
      const tag = toStr(d.fiscalTag).toLowerCase();
      return {
        intent,
        data: {
          txType,
          amount,
          description,
          categoryAccountCode: toUpperCode(toStr(d.categoryAccountCode)) || undefined,
          txDate: toDate(d.txDate),
          fiscalTag: FISCAL_TAGS.includes(tag) ? tag : null,
        },
      };
    }
    case 'create_fixed_asset': {
      const assetName = toSmartTitleCase(toStr(d.assetName));
      const acquisitionCost = toMoney(d.acquisitionCost);
      const life = Math.round(Number(d.commercialLifeYears));
      if (!assetName) return clarify('Aset tetap apa yang dibeli?');
      if (acquisitionCost <= 0) return clarify('Berapa harga perolehan aset tersebut?');
      if (!Number.isFinite(life) || life <= 0) return clarify('Berapa masa manfaat komersial aset (dalam tahun)?');
      return {
        intent,
        data: {
          assetName,
          acquisitionCost,
          commercialLifeYears: life,
          acquisitionDate: toDate(d.acquisitionDate),
          fiscalGroup: FISCAL_GROUPS.includes(toStr(d.fiscalGroup)) ? toStr(d.fiscalGroup) : 'kelompok_1',
        },
      };
    }
    case 'create_client': {
      const companyName = toSmartTitleCase(toStr(d.companyName));
      if (!companyName) return clarify('Siapa nama perusahaan klien yang ingin ditambahkan?');
      return {
        intent,
        data: {
          companyName,
          npwp: toUpperCode(toStr(d.npwp)),
          address: toSmartTitleCase(toStr(d.address)),
          email: toStr(d.email).toLowerCase(),
          phoneWa: toStr(d.phoneWa),
          picName: toSmartTitleCase(toStr(d.picName)),
        },
      };
    }
    case 'create_product': {
      const name = formatItemDescription(toStr(d.name));
      const sellPrice = toMoney(d.sellPrice);
      if (!name) return clarify('Apa nama barang yang ingin ditambahkan?');
      if (sellPrice <= 0) return clarify(`Berapa harga jual "${name}"?`);
      return {
        intent,
        data: {
          name,
          sku: d.sku ? toUpperCode(toStr(d.sku)) : '',
          unit: (toStr(d.unit) || 'PCS').toUpperCase(),
          buyPrice: toMoney(d.buyPrice),
          sellPrice,
          stockQty: d.stockQty == null ? 0 : Math.max(0, Math.round(Number(d.stockQty)) || 0),
        },
      };
    }
    case 'record_purchase': {
      const productName = formatItemDescription(toStr(d.productName ?? d.name));
      const qty = toQty(d.qty);
      if (!productName) return clarify('Barang apa yang dibeli dan berapa qty-nya?');
      return {
        intent,
        data: {
          productName,
          qty,
          unit: (toStr(d.unit) || 'PCS').toUpperCase(),
          buyPrice: toMoney(d.buyPrice ?? d.unitPrice ?? d.price),
          supplierName: d.supplierName ? toSmartTitleCase(toStr(d.supplierName)) : undefined,
          purchaseDate: toDate(d.purchaseDate),
          notes: d.notes ? toSmartTitleCase(toStr(d.notes)) : undefined,
        },
      };
    }
    case 'check_product_price': {
      const productName = formatItemDescription(toStr(d.productName ?? d.name ?? d.keyword));
      if (!productName) return clarify('Sebutkan nama barang yang ingin dicek harganya.');
      return { intent, data: { productName } };
    }
    case 'update_product_price': {
      const productName = formatItemDescription(toStr(d.productName ?? d.name));
      const buyPrice = d.buyPrice != null ? toMoney(d.buyPrice) : undefined;
      const sellPrice = d.sellPrice != null ? toMoney(d.sellPrice) : undefined;
      if (!productName) return clarify('Barang apa yang ingin diubah harganya?');
      if (buyPrice == null && sellPrice == null) {
        return clarify(`Sebutkan harga modal atau harga jual baru untuk "${productName}".`);
      }
      return {
        intent,
        data: {
          productName,
          buyPrice,
          sellPrice,
        },
      };
    }
    case 'create_user': {
      const fullName = toSmartTitleCase(toStr(d.fullName));
      const rawUsername = toStr(d.telegramUsername);
      const rawPhone = toStr(d.phoneNumber);
      if (!fullName) return clarify('Siapa nama lengkap user yang ingin didaftarkan?');
      if (!rawUsername && !rawPhone) {
        return clarify('Sebutkan @username Telegram atau nomor HP user tersebut agar bisa diaktifkan otomatis.');
      }
      const telegramUsername = rawUsername ? normalizeTelegramUsername(rawUsername) : '';
      if (rawUsername && !telegramUsername) {
        return clarify('Username Telegram tidak valid (5-32 karakter huruf, angka, atau garis bawah). Bisa dikirim ulang?');
      }
      const phoneNumber = rawPhone ? normalizePhone(rawPhone) : '';
      if (rawPhone && !phoneNumber) {
        return clarify('Nomor HP tidak valid. Gunakan format seperti 081234567890 atau 6281234567890.');
      }
      const role = ['owner', 'finance', 'staff'].includes(toStr(d.role).toLowerCase())
        ? toStr(d.role).toLowerCase()
        : undefined;
      return { intent, data: { fullName, telegramUsername, phoneNumber, role } };
    }
    case 'check_unpaid':
      return { intent, data: { keyword: toStr(d.keyword) } };
    case 'delete_doc': {
      const docNumber = toUpperCode(toStr(d.docNumber));
      if (!docNumber) return clarify('Nomor dokumen mana yang ingin dihapus?');
      return { intent, data: { docNumber } };
    }
    default:
      return clarify(toStr(d.replyMessage) || 'Maaf, saya belum paham maksud pesan Anda. Bisa dijelaskan lebih rinci?');
  }
}

class GeminiHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function callGemini(
  model: string,
  apiKey: string,
  userText: string,
  today: string,
  history: ChatTurn[],
  audio?: AudioInput,
  activeDraft?: Record<string, unknown> | null
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  const userParts: Record<string, unknown>[] = [];
  if (audio) {
    userParts.push({
      inlineData: {
        mimeType: audio.mimeType,
        data: audio.base64,
      },
    });
  }
  userParts.push({
    text:
      userText ||
      'Transkripsikan pesan suara ini ke field "transcript", lalu ekstrak intent & data JSON LontarERP yang sesuai.',
  });

  const draftContext = activeDraft
    ? `\n\nDRAFT DOKUMEN AKTIF SAAT INI (belum di-approve):\n${JSON.stringify(activeDraft)}`
    : '';

  const contents = [
    ...history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: userParts },
  ];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: `${SYSTEM_PROMPT}\n\nTanggal hari ini: ${today}.${draftContext}` }] },
          contents,
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      throw new GeminiHttpError(res.status, (await res.text()).slice(0, 300));
    }
    const json: any = await res.json();
    const text: string | undefined = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text || '')
      .join('');
    if (!text) throw new GeminiHttpError(502, 'Respons Gemini kosong.');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonLoose(text: string): any {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned);
}

/**
 * Urutan percobaan: model terpilih lalu model fallback; untuk tiap model dicoba semua API key.
 * Key yang kena 429/503/403/timeout otomatis diganti key berikutnya. Model 404 langsung pindah model.
 */
export async function parseUserIntent(
  text: string,
  options: {
    model?: string | null;
    today?: string;
    history?: ChatTurn[];
    audio?: AudioInput;
    activeDraft?: Record<string, unknown> | null;
  } = {}
): Promise<ParsedIntent> {
  const keys = getGeminiApiKeys();
  if (keys.length === 0) throw new AiNotConfiguredError();

  const history = (options.history || []).slice(-4);
  const today = options.today || new Date().toISOString().split('T')[0];
  const models = Array.from(
    new Set([options.model || DEFAULT_AI_MODEL, FALLBACK_AI_MODEL])
  );

  let lastError: unknown = null;
  for (const model of models) {
    for (let i = 0; i < keys.length; i++) {
      try {
        const raw = await callGemini(
          model,
          keys[i],
          text,
          today,
          history,
          options.audio,
          options.activeDraft
        );
        const parsed = parseJsonLoose(raw);
        const clean = sanitizeIntent(parsed?.intent, parsed?.data);
        const transcript =
          typeof parsed?.transcript === 'string' && parsed.transcript.trim()
            ? parsed.transcript.trim()
            : undefined;
        return { ...clean, transcript, modelUsed: model };
      } catch (err) {
        lastError = err;
        const status = err instanceof GeminiHttpError ? err.status : 0;
        console.error(
          `Gemini gagal (model=${model}, key#${i + 1}, status=${status || 'network/timeout/parse'}):`,
          err instanceof Error ? err.message : err
        );
        if (status === 404) break;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Semua API key dan model Gemini gagal.');
}
