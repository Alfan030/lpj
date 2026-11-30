import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { formatOfficialDocNumber, extractSequenceFromDocNumber } from '@/lib/docNumbering';
import type { FiscalAssetGroup } from '@/lib/sptCoretaxEngine';

export interface Client {
  id: string | number;
  nama: string;
  npwp: string;
  alamat: string;
  email?: string;
  phone_wa?: string;
  pic_name?: string;
}

export interface Product {
  id: string | number;
  kode_barang: string;
  nama_barang: string;
  satuan: string;
  harga_modal: number;
  harga_jual: number;
  stock_qty?: number;
  min_stock?: number;
  is_luxury_goods?: boolean;
}

export interface FixedAsset {
  id: string;
  asset_code: string;
  asset_name: string;
  acquisition_date: string;
  acquisition_cost: number;
  residual_value: number;
  commercial_life_years: number;
  fiscal_group: FiscalAssetGroup;
  depreciation_method?: 'straight_line' | 'declining_balance';
}

export interface CompanySettings {
  id?: string;
  company_name: string;
  npwp_16: string;
  nitku: string;
  address: string;
  phone: string;
  email: string;
  director_name: string;
  director_npwp: string;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
  invoice_prefix: string;
  surat_jalan_prefix: string;
  penawaran_prefix: string;
  coretax_sector: string;
  is_pkp: boolean;
  default_tax_regime: string;
  ai_model?: string;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  company_name: 'PT Lontar Pratama Jaya',
  npwp_16: '0000000000000000',
  nitku: '0000000000000000000000',
  address: 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya',
  phone: '085101423118 - 081333236454',
  email: 'lontarpratamajaya@gmail.com',
  director_name: 'M. SOLEH',
  director_npwp: '',
  bank_name: 'BCA',
  bank_account_number: '4540308492',
  bank_account_holder: 'PT LONTAR PRATAMA JAYA',
  invoice_prefix: 'INV/LPJ',
  surat_jalan_prefix: 'SJ/LPJ',
  penawaran_prefix: 'SPH/LPJ',
  coretax_sector: '1C',
  is_pkp: true,
  default_tax_regime: 'pasal_31e',
  ai_model: 'gemini-3.5-flash',
};

const DEFAULT_COAS = [
  { kode_akun: '1-1001', nama_akun: 'Kas & Bank', kelompok: 'Aset' },
  { kode_akun: '1-1002', nama_akun: 'Piutang Usaha', kelompok: 'Aset' },
  { kode_akun: '1-1003', nama_akun: 'Persediaan Barang Dagang', kelompok: 'Aset' },
  { kode_akun: '1-1004', nama_akun: 'Pajak Dibayar Dimuka (PPh 22/23/25 & PPN Masukan)', kelompok: 'Aset' },
  { kode_akun: '1-2001', nama_akun: 'Aset Tetap (Harga Perolehan)', kelompok: 'Aset' },
  { kode_akun: '1-2002', nama_akun: 'Akumulasi Penyusutan Aset Tetap', kelompok: 'Aset' },
  { kode_akun: '2-1001', nama_akun: 'Hutang Usaha', kelompok: 'Kewajiban' },
  { kode_akun: '2-1002', nama_akun: 'Utang Pajak (PPN Keluaran & PPh Terutang)', kelompok: 'Kewajiban' },
  { kode_akun: '3-1001', nama_akun: 'Modal Pemilik', kelompok: 'Ekuitas' },
  { kode_akun: '3-2001', nama_akun: 'Laba Ditahan', kelompok: 'Ekuitas' },
  { kode_akun: '4-1001', nama_akun: 'Pendapatan Jasa', kelompok: 'Pendapatan' },
  { kode_akun: '4-1002', nama_akun: 'Pendapatan Penjualan', kelompok: 'Pendapatan' },
  { kode_akun: '5-0001', nama_akun: 'Harga Pokok Penjualan (HPP / COGS)', kelompok: 'HPP' },
  { kode_akun: '5-1001', nama_akun: 'Beban Operasional', kelompok: 'Beban' },
  { kode_akun: '5-1002', nama_akun: 'Beban Gaji', kelompok: 'Beban' },
  { kode_akun: '5-1003', nama_akun: 'Beban Penyusutan Aset Tetap', kelompok: 'Beban' },
  { kode_akun: '5-1004', nama_akun: 'Beban Lain-lain', kelompok: 'Beban' },
  { kode_akun: '5-9001', nama_akun: 'Beban Pajak Penghasilan Badan Kini', kelompok: 'Pajak' },
];

function mapDbClient(row: any): Client {
  return {
    id: row.id,
    nama: row.nama_perusahaan || row.company_name || '',
    npwp: row.npwp || '',
    alamat: row.alamat_lengkap || row.address || '',
    email: row.email || '',
    phone_wa: row.phone_wa || '',
    pic_name: row.pic_name || '',
  };
}

interface StoreState {
  clients: Client[];
  clientsLoading: boolean;
  clientsError: string | null;
  fetchClients: () => Promise<void>;
  addClient: (client: Omit<Client, 'id'>) => Promise<Client>;
  bulkAddClients: (clients: Omit<Client, 'id'>[]) => Promise<void>;
  updateClient: (id: string | number, updates: Partial<Omit<Client, 'id'>>) => Promise<void>;
  deleteClient: (id: string | number) => Promise<void>;

  products: Product[];
  productsLoading: boolean;
  productsError: string | null;
  fetchProducts: () => Promise<void>;
  addProduct: (product: Omit<Product, 'id'>) => Promise<void>;
  bulkAddProducts: (products: Omit<Product, 'id'>[]) => Promise<void>;
  updateProduct: (id: string | number, updates: Partial<Omit<Product, 'id'>>) => Promise<void>;
  deleteProduct: (id: string | number) => Promise<void>;

  fixedAssets: FixedAsset[];
  fixedAssetsLoading: boolean;
  fetchFixedAssets: () => Promise<void>;
  addFixedAsset: (asset: Omit<FixedAsset, 'id'>) => Promise<void>;
  deleteFixedAsset: (id: string) => Promise<void>;
  postMonthlyDepreciationJournal: (periodDate?: string) => Promise<number>;

  companySettings: CompanySettings;
  fetchCompanySettings: () => Promise<void>;
  updateCompanySettings: (updates: Partial<CompanySettings>) => Promise<void>;

  kopUrl: string | null;
  setKopUrl: (url: string) => void;
  fetchKopUrl: () => Promise<void>;

  ttdUrl: string | null;
  setTtdUrl: (url: string) => void;
  fetchTtdUrl: () => Promise<void>;

  isMobileMenuOpen: boolean;
  setMobileMenuOpen: (isOpen: boolean) => void;
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;

  documents: any[];
  documentsLoading: boolean;
  documentsError: string | null;
  fetchDocuments: () => Promise<void>;
  saveDocument: (payload: any) => Promise<any>;
  getNextDocumentNumber: (type: 'Invoice' | 'Surat Jalan' | 'Surat Penawaran', clientName?: string) => Promise<string>;
  updateDocument: (id: number, updates: any) => Promise<void>;
  deleteDocument: (id: number) => Promise<void>;
  payInvoice: (id: number, fileUrl: string, keterangan: string, paymentDate?: string) => Promise<void>;
  unpayInvoice: (id: number) => Promise<void>;

  journals: any[];
  journalsLoading: boolean;
  journalsError: string | null;
  fetchJournals: () => Promise<void>;
  saveJournal: (payload: any) => Promise<any>;
  updateJournal: (id: number, updates: any) => Promise<void>;
  deleteJournal: (id: number) => Promise<void>;

  coas: any[];
  fetchCoas: () => Promise<void>;

  notifications: any[];
  unreadCount: number;
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  addNotification: (title: string, message: string, type: string) => Promise<void>;
}

export const useStore = create<StoreState>((set, get) => ({
  clients: [],
  clientsLoading: false,
  clientsError: null,

  fetchClients: async () => {
    set({ clientsLoading: get().clients.length === 0, clientsError: null });
    try {
      const { data, error } = await supabase
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      set({ clients: (data || []).map(mapDbClient), clientsError: null });
    } catch (err: any) {
      console.error('Gagal mengambil data klien:', err);
      set({ clientsError: err?.message || 'Gagal memuat daftar klien dari server.' });
    } finally {
      set({ clientsLoading: false });
    }
  },

  addClient: async (client) => {
    const basePayload: any = {
      nama_perusahaan: client.nama,
      npwp: client.npwp || null,
      alamat_lengkap: client.alamat,
      email: client.email || null,
      phone_wa: client.phone_wa || null,
      pic_name: client.pic_name || null,
    };

    let { data, error } = await supabase
      .from('clients')
      .insert([basePayload])
      .select()
      .single();

    if (error) {
      // Fallback bila kolom tambahan email/phone_wa/pic_name belum dimigrasikan
      const fallbackRes = await supabase
        .from('clients')
        .insert([
          {
            nama_perusahaan: client.nama,
            npwp: client.npwp || null,
            alamat_lengkap: client.alamat,
          },
        ])
        .select()
        .single();
      if (fallbackRes.error) throw fallbackRes.error;
      data = { ...fallbackRes.data, ...client };
    }

    const mapped = mapDbClient(data);
    set((state) => ({
      clients: [mapped, ...state.clients],
    }));
    get().addNotification('Klien Baru', `Klien ${client.nama} berhasil ditambahkan`, 'success');
    return mapped;
  },

  bulkAddClients: async (newClients) => {
    const rows = newClients.map((c) => ({
      nama_perusahaan: c.nama,
      npwp: c.npwp || null,
      alamat_lengkap: c.alamat,
      email: c.email || null,
      phone_wa: c.phone_wa || null,
      pic_name: c.pic_name || null,
    }));

    let { data, error } = await supabase.from('clients').insert(rows).select();
    if (error) {
      const basicRows = newClients.map((c) => ({
        nama_perusahaan: c.nama,
        npwp: c.npwp || null,
        alamat_lengkap: c.alamat,
      }));
      const retry = await supabase.from('clients').insert(basicRows).select();
      if (retry.error) throw retry.error;
      data = retry.data;
    }

    const mapped = (data || []).map(mapDbClient);
    set((state) => ({
      clients: [...mapped, ...state.clients],
    }));
    get().addNotification('Impor Klien', `Berhasil mengimpor ${mapped.length} data klien`, 'success');
  },

  updateClient: async (id, updates) => {
    const payload: any = {};
    if (updates.nama !== undefined) payload.nama_perusahaan = updates.nama;
    if (updates.npwp !== undefined) payload.npwp = updates.npwp || null;
    if (updates.alamat !== undefined) payload.alamat_lengkap = updates.alamat;
    if (updates.email !== undefined) payload.email = updates.email || null;
    if (updates.phone_wa !== undefined) payload.phone_wa = updates.phone_wa || null;
    if (updates.pic_name !== undefined) payload.pic_name = updates.pic_name || null;

    let { error } = await supabase
      .from('clients')
      .update(payload)
      .eq('id', Number(id))
      .select()
      .single();

    if (error) {
      const basicPayload: any = {};
      if (updates.nama !== undefined) basicPayload.nama_perusahaan = updates.nama;
      if (updates.npwp !== undefined) basicPayload.npwp = updates.npwp || null;
      if (updates.alamat !== undefined) basicPayload.alamat_lengkap = updates.alamat;
      const retry = await supabase.from('clients').update(basicPayload).eq('id', Number(id));
      if (retry.error) throw retry.error;
    }

    set((state) => ({
      clients: state.clients.map((c) =>
        String(c.id) === String(id) ? { ...c, ...updates } : c
      ),
    }));
  },

  deleteClient: async (id) => {
    const res = await fetch(`/api/clients/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || 'Gagal menghapus klien.');
    }

    set((state) => ({
      clients: state.clients.filter((c) => String(c.id) !== String(id)),
    }));
  },

  products: [],
  productsLoading: false,
  productsError: null,

  fetchProducts: async () => {
    set({ productsLoading: get().products.length === 0, productsError: null });
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('nama_barang', { ascending: true });

      if (error) throw error;
      set({
        products: (data || []).map((p: any) => ({
          ...p,
          stock_qty: Number(p.stock_qty) || 0,
          min_stock: Number(p.min_stock) || 0,
          is_luxury_goods: Boolean(p.is_luxury_goods),
        })),
        productsError: null,
      });
    } catch (err: any) {
      console.error('Gagal mengambil data produk:', err);
      set({ productsError: err?.message || 'Gagal memuat daftar barang dari server.' });
    } finally {
      set({ productsLoading: false });
    }
  },

  addProduct: async (product) => {
    const fullRow: any = {
      kode_barang: product.kode_barang || null,
      nama_barang: product.nama_barang,
      satuan: product.satuan || 'Pcs',
      harga_modal: product.harga_modal || 0,
      harga_jual: product.harga_jual || 0,
      stock_qty: product.stock_qty ?? 0,
      min_stock: product.min_stock ?? 0,
      is_luxury_goods: Boolean(product.is_luxury_goods),
    };

    let { data, error } = await supabase
      .from('products')
      .insert([fullRow])
      .select()
      .single();

    if (error) {
      const basicRow = {
        kode_barang: product.kode_barang || null,
        nama_barang: product.nama_barang,
        satuan: product.satuan || 'Pcs',
        harga_modal: product.harga_modal || 0,
        harga_jual: product.harga_jual || 0,
      };
      const retry = await supabase.from('products').insert([basicRow]).select().single();
      if (retry.error) throw retry.error;
      data = { ...retry.data, ...product };
    }

    set((state) => ({
      products: [data, ...state.products],
    }));
    get().addNotification('Produk Baru', `Produk ${product.nama_barang} berhasil ditambahkan`, 'success');
  },

  bulkAddProducts: async (newProducts) => {
    const rows = newProducts.map((p) => ({
      kode_barang: p.kode_barang || null,
      nama_barang: p.nama_barang,
      satuan: p.satuan || 'Pcs',
      harga_modal: p.harga_modal || 0,
      harga_jual: p.harga_jual || 0,
      stock_qty: p.stock_qty ?? 0,
      min_stock: p.min_stock ?? 0,
    }));

    let { data, error } = await supabase.from('products').insert(rows).select();
    if (error) {
      const basicRows = newProducts.map((p) => ({
        kode_barang: p.kode_barang || null,
        nama_barang: p.nama_barang,
        satuan: p.satuan || 'Pcs',
        harga_modal: p.harga_modal || 0,
        harga_jual: p.harga_jual || 0,
      }));
      const retry = await supabase.from('products').insert(basicRows).select();
      if (retry.error) throw retry.error;
      data = retry.data;
    }

    set((state) => ({
      products: [...(data || []), ...state.products],
    }));
    get().addNotification('Produk Baru', `Berhasil menambahkan ${data?.length} produk dari Excel`, 'success');
  },

  updateProduct: async (id, updates) => {
    let { error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', Number(id))
      .select()
      .single();

    if (error) {
      const { stock_qty, min_stock, is_luxury_goods, ...basicUpdates } = updates as any;
      if (Object.keys(basicUpdates).length > 0) {
        const retry = await supabase.from('products').update(basicUpdates).eq('id', Number(id));
        if (retry.error) throw retry.error;
      }
    }

    set((state) => ({
      products: state.products.map((p) =>
        String(p.id) === String(id) ? { ...p, ...updates } : p
      ),
    }));
  },

  deleteProduct: async (id) => {
    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', Number(id));

    if (error) throw error;

    set((state) => ({
      products: state.products.filter((p) => String(p.id) !== String(id)),
    }));
  },

  fixedAssets: [],
  fixedAssetsLoading: false,

  fetchFixedAssets: async () => {
    set({ fixedAssetsLoading: true });
    try {
      const { data, error } = await supabase
        .from('fixed_assets')
        .select('*')
        .order('acquisition_date', { ascending: false });

      if (!error && data) {
        set({
          fixedAssets: data.map((row: any) => ({
            id: String(row.id),
            asset_code: row.asset_code,
            asset_name: row.asset_name,
            acquisition_date: row.acquisition_date,
            acquisition_cost: Number(row.acquisition_cost) || 0,
            residual_value: Number(row.residual_value) || 0,
            commercial_life_years: Number(row.commercial_life_years) || 4,
            fiscal_group: row.fiscal_group || 'kelompok_1',
            depreciation_method: row.depreciation_method || 'straight_line',
          })),
        });
        return;
      }
    } catch {
      // Fallback ke data migrasi dari localStorage bila tabel fixed_assets belum tersedia
    } finally {
      set({ fixedAssetsLoading: false });
    }

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('lpj_fixed_assets_v2') || localStorage.getItem('lpj_fixed_assets_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            set({
              fixedAssets: parsed.map((item: any, idx: number) => ({
                id: String(item.id || idx + 1),
                asset_code: item.asset_code || `AST-${String(idx + 1).padStart(3, '0')}`,
                asset_name: item.asset_name || item.nama || 'Aset Tetap',
                acquisition_date: item.acquisition_date || new Date().toISOString().split('T')[0],
                acquisition_cost: Number(item.acquisition_cost ?? item.harga_beli) || 0,
                residual_value: Number(item.residual_value ?? item.nilai_residu) || 0,
                commercial_life_years: Number(item.commercial_life_years ?? item.masa_manfaat) || 4,
                fiscal_group: item.fiscal_group || 'kelompok_1',
              })),
            });
          }
        }
      } catch {
        // Ignore parse error
      }
    }
  },

  addFixedAsset: async (asset) => {
    let savedAsset: FixedAsset = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      ...asset,
    };

    try {
      const { data, error } = await supabase
        .from('fixed_assets')
        .insert([
          {
            asset_code: asset.asset_code,
            asset_name: asset.asset_name,
            acquisition_date: asset.acquisition_date,
            acquisition_cost: asset.acquisition_cost,
            residual_value: asset.residual_value,
            commercial_life_years: asset.commercial_life_years,
            fiscal_group: asset.fiscal_group,
            depreciation_method: asset.depreciation_method || 'straight_line',
          },
        ])
        .select()
        .single();

      if (!error && data) {
        savedAsset = {
          id: String(data.id),
          asset_code: data.asset_code,
          asset_name: data.asset_name,
          acquisition_date: data.acquisition_date,
          acquisition_cost: Number(data.acquisition_cost),
          residual_value: Number(data.residual_value) || 0,
          commercial_life_years: Number(data.commercial_life_years),
          fiscal_group: data.fiscal_group,
          depreciation_method: data.depreciation_method,
        };
      }
    } catch {
      // Fallback simpan lokal jika tabel belum dibuat
    }

    const updated = [savedAsset, ...get().fixedAssets];
    set({ fixedAssets: updated });
    if (typeof window !== 'undefined') {
      localStorage.setItem('lpj_fixed_assets_v2', JSON.stringify(updated));
    }
  },

  deleteFixedAsset: async (id) => {
    try {
      await supabase.from('fixed_assets').delete().eq('id', id);
    } catch {
      // Ignore error if offline
    }
    const updated = get().fixedAssets.filter((a) => String(a.id) !== String(id));
    set({ fixedAssets: updated });
    if (typeof window !== 'undefined') {
      localStorage.setItem('lpj_fixed_assets_v2', JSON.stringify(updated));
    }
  },

  postMonthlyDepreciationJournal: async (periodDate) => {
    const assets = get().fixedAssets;
    if (assets.length === 0) {
      throw new Error('Belum ada aset tetap untuk disusutkan.');
    }

    const totalMonthlyDepreciation = assets.reduce((acc, a) => {
      const lifeMonths = Math.max(1, a.commercial_life_years * 12);
      const monthly = Math.max(0, Math.round((a.acquisition_cost - (a.residual_value || 0)) / lifeMonths));
      return acc + monthly;
    }, 0);

    if (totalMonthlyDepreciation <= 0) {
      throw new Error('Total penyusutan bulanan bernilai nol.');
    }

    const entryDate = periodDate || new Date().toISOString().split('T')[0];
    const entries = [
      {
        kode_akun: '5-1003',
        tipe_mutasi: 'DEBIT',
        nominal: totalMonthlyDepreciation,
        keterangan: `[PENYUSUTAN] Beban Penyusutan Aset Tetap Bulanan (${assets.length} aset)`,
        tanggal_transaksi: entryDate,
      },
      {
        kode_akun: '1-2002',
        tipe_mutasi: 'KREDIT',
        nominal: totalMonthlyDepreciation,
        keterangan: `[PENYUSUTAN] Akumulasi Penyusutan Aset Tetap Bulanan (${assets.length} aset)`,
        tanggal_transaksi: entryDate,
      },
    ];

    const { error } = await supabase.from('journals').insert(entries);
    if (error) throw error;

    await get().fetchJournals();
    get().addNotification(
      'Jurnal Penyusutan',
      `Penyusutan bulanan Rp${totalMonthlyDepreciation.toLocaleString('id-ID')} berhasil diposting ke Buku Besar`,
      'success'
    );
    return totalMonthlyDepreciation;
  },

  companySettings: DEFAULT_COMPANY_SETTINGS,

  fetchCompanySettings: async () => {
    try {
      const { data, error } = await supabase
        .from('company_settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const merged: CompanySettings = {
          ...DEFAULT_COMPANY_SETTINGS,
          ...data,
        };
        set({ companySettings: merged });
        if (typeof window !== 'undefined') {
          localStorage.setItem('lpj_company_settings', JSON.stringify(merged));
        }
        return;
      }
    } catch {
      // Fallback ke localStorage
    }

    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('lpj_company_settings');
        if (cached) {
          set({
            companySettings: {
              ...DEFAULT_COMPANY_SETTINGS,
              ...JSON.parse(cached),
            },
          });
        }
      } catch {
        // Ignore
      }
    }
  },

  updateCompanySettings: async (updates) => {
    const current = get().companySettings;
    const nextSettings: CompanySettings = {
      ...current,
      ...updates,
    };

    try {
      if (current.id) {
        await supabase
          .from('company_settings')
          .update({ ...updates, updated_at: new Date().toISOString() })
          .eq('id', current.id);
      } else {
        const { data } = await supabase
          .from('company_settings')
          .insert([nextSettings])
          .select()
          .maybeSingle();
        if (data?.id) {
          nextSettings.id = data.id;
        }
      }
    } catch {
      // Tetap simpan di state & localStorage
    }

    set({ companySettings: nextSettings });
    if (typeof window !== 'undefined') {
      localStorage.setItem('lpj_company_settings', JSON.stringify(nextSettings));
    }
  },

  kopUrl: null,
  setKopUrl: (url) => set({ kopUrl: url }),
  fetchKopUrl: async () => {
    try {
      const { data: files } = await supabase.storage
        .from('arsip-pdf')
        .list('', { search: 'kop_surat.jpg' });
      if (files && files.some((f) => f.name === 'kop_surat.jpg')) {
        const { data } = supabase.storage.from('arsip-pdf').getPublicUrl('kop_surat.jpg');
        if (data?.publicUrl) {
          set({ kopUrl: `${data.publicUrl}?t=${new Date().getTime()}` });
        }
      }
    } catch (err) {
      console.error('Gagal memuat kop surat:', err);
    }
  },

  ttdUrl: null,
  setTtdUrl: (url) => set({ ttdUrl: url }),
  fetchTtdUrl: async () => {
    try {
      const { data: files } = await supabase.storage
        .from('arsip-pdf')
        .list('', { search: 'ttd.jpg' });
      if (files && files.some((f) => f.name === 'ttd.jpg')) {
        const { data } = supabase.storage.from('arsip-pdf').getPublicUrl('ttd.jpg');
        if (data?.publicUrl) {
          set({ ttdUrl: `${data.publicUrl}?t=${new Date().getTime()}` });
        }
      }
    } catch (err) {
      console.error('Gagal memuat TTD:', err);
    }
  },

  isMobileMenuOpen: false,
  setMobileMenuOpen: (isOpen) => set({ isMobileMenuOpen: isOpen }),
  isSidebarCollapsed: false,
  toggleSidebar: () => set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),

  documents: [],
  documentsLoading: false,
  documentsError: null,

  fetchDocuments: async () => {
    set({ documentsLoading: get().documents.length === 0, documentsError: null });
    try {
      const { data, error } = await supabase
        .from('documents')
        .select(`
          *,
          clients(nama_perusahaan, npwp)
        `)
        .order('tanggal_dokumen', { ascending: false })
        .order('id', { ascending: false });

      if (error) throw error;
      // Hanya tampilkan dokumen yang telah disetujui (approved) dan belum di-soft-delete
      const activeApprovedDocs = (data || []).filter(
        (d: any) => (d.approval_status ?? 'approved') === 'approved' && !d.deleted_at
      );
      set({ documents: activeApprovedDocs, documentsError: null });
    } catch (err: any) {
      console.error('Gagal mengambil data dokumen:', err);
      set({ documentsError: err?.message || 'Gagal memuat daftar dokumen dari server.' });
    } finally {
      set({ documentsLoading: false });
    }
  },

  getNextDocumentNumber: async (type, clientName) => {
    const today = new Date();
    const month = today.getMonth() + 1;
    const year = today.getFullYear();
    const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
    const nextMonthDate = new Date(year, month, 1);
    const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`;
    const txDocType =
      type === 'Surat Jalan' ? 'surat_jalan' : type === 'Surat Penawaran' ? 'penawaran' : 'invoice';

    let nextNum = 1;
    try {
      const [docRes, txRes] = await Promise.all([
        supabase
          .from('documents')
          .select('nomor_internal')
          .eq('tipe_dokumen', type)
          .gte('tanggal_dokumen', monthStart)
          .lt('tanggal_dokumen', nextMonthStart)
          .is('deleted_at', null),
        supabase
          .from('transaction_documents')
          .select('doc_number')
          .eq('doc_type', txDocType)
          .gte('doc_date', monthStart)
          .lt('doc_date', nextMonthStart)
          .is('deleted_at', null),
      ]);

      let maxSeq = 0;
      for (const row of docRes.data || []) {
        maxSeq = Math.max(maxSeq, extractSequenceFromDocNumber(String(row.nomor_internal || '')));
      }
      for (const row of txRes.data || []) {
        maxSeq = Math.max(maxSeq, extractSequenceFromDocNumber(String(row.doc_number || '')));
      }
      nextNum = maxSeq + 1;
    } catch (err) {
      console.error('Gagal mengambil nomor dokumen terakhir:', err);
    }

    return formatOfficialDocNumber({
      date: today,
      sequence: nextNum,
      clientName: clientName || 'UMUM',
      docType: type,
    });
  },

  saveDocument: async (payload) => {
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .insert([
        {
          nomor_internal: payload.nomor_internal,
          nomor_faktur_pajak: payload.nomor_faktur_pajak || null,
          tanggal_dokumen: payload.tanggal_dokumen,
          tipe_dokumen: payload.tipe_dokumen,
          po_number: payload.po_number || null,
          po_date: payload.po_date || null,
          client_id: Number(payload.client_id),
          dpp_amount: payload.dpp_amount || 0,
          ppn_rate: payload.ppn_rate || 0,
          ppn_amount: payload.ppn_amount || 0,
          grand_total: payload.grand_total || 0,
          file_url: payload.file_url || null,
          status_pembayaran: payload.tipe_dokumen === 'Invoice' ? 'Belum Dibayar' : null,
          related_invoice_id: payload.related_invoice_id || null,
          kategori_akun: payload.kategori_akun || null,
          metadata: payload.metadata || null,
        },
      ])
      .select()
      .single();

    if (docError) throw docError;

    const itemsToInsert = payload.items.map((item: any) => ({
      document_id: doc.id,
      nama_barang_jasa: item.nama || item.nama_barang_jasa || '',
      qty: item.qty || 1,
      satuan: item.satuan || 'Pcs',
      keterangan: item.keterangan || null,
      harga_satuan: item.harga || item.harga_satuan || 0,
      diskon_item: item.diskon || item.diskon_item || 0,
    }));

    const { error: itemsError } = await supabase
      .from('document_items')
      .insert(itemsToInsert);

    if (itemsError) {
      await supabase.from('documents').delete().eq('id', doc.id);
      throw itemsError;
    }

    // Kurangi stok barang otomatis saat Surat Jalan diterbitkan
    if (payload.tipe_dokumen === 'Surat Jalan' && Array.isArray(payload.items)) {
      const currentProducts = get().products;
      for (const item of payload.items) {
        const itemName = (item.nama || item.nama_barang_jasa || '').trim().toLowerCase();
        const matched = currentProducts.find((p) => p.nama_barang.trim().toLowerCase() === itemName);
        if (matched && typeof matched.stock_qty === 'number') {
          const newStock = Math.max(0, matched.stock_qty - (Number(item.qty) || 0));
          await get()
            .updateProduct(matched.id, { stock_qty: newStock })
            .catch(() => {});
        }
      }
    }

    get().addNotification(
      'Dokumen Baru',
      `${payload.tipe_dokumen} ${payload.nomor_internal} berhasil dibuat`,
      'success'
    );
    return doc;
  },

  updateDocument: async (id, updates) => {
    const { error } = await supabase
      .from('documents')
      .update(updates)
      .eq('id', id);

    if (error) throw error;

    set((state) => ({
      documents: state.documents.map((doc) =>
        doc.id === id ? { ...doc, ...updates } : doc
      ),
    }));
  },

  deleteDocument: async (id) => {
    const targetDoc = get().documents.find((d) => d.id === id);
    const nowIso = new Date().toISOString();

    const { error: softError } = await supabase
      .from('documents')
      .update({ deleted_at: nowIso })
      .eq('id', id);

    if (softError) {
      const { error } = await supabase
        .from('documents')
        .delete()
        .eq('id', id);
      if (error) throw error;
    }

    if (targetDoc?.nomor_internal) {
      await supabase
        .from('transaction_documents')
        .update({ deleted_at: nowIso })
        .eq('doc_number', targetDoc.nomor_internal)
        .then(() => {}, () => {});
    }

    set((state) => ({
      documents: state.documents.filter((doc) => doc.id !== id),
    }));
  },

  payInvoice: async (id, fileUrl, keterangan, paymentDate) => {
    const updates = {
      status_pembayaran: 'Sudah Dibayar',
      bukti_pembayaran_url: fileUrl || null,
    };

    const { data: updatedDoc, error: updateError } = await supabase
      .from('documents')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError) throw updateError;

    await get().saveJournal({
      tanggal: paymentDate || new Date().toISOString().split('T')[0],
      jenis_transaksi: 'masuk',
      keterangan: keterangan || `Pembayaran Invoice ${updatedDoc.nomor_internal}`,
      nominal: updatedDoc.grand_total,
      kategori_akun: updatedDoc.kategori_akun || '4-1001',
    });

    set((state) => ({
      documents: state.documents.map((doc) =>
        doc.id === id ? { ...doc, ...updates } : doc
      ),
    }));
    get().addNotification('Pembayaran Diterima', `Invoice ${updatedDoc.nomor_internal} telah dibayar`, 'success');
  },

  unpayInvoice: async (id) => {
    const doc = get().documents.find((d) => d.id === id);
    if (!doc) throw new Error('Dokumen tidak ditemukan.');

    const updates = {
      status_pembayaran: 'Belum Dibayar',
      bukti_pembayaran_url: null,
    };

    const { error: updateError } = await supabase
      .from('documents')
      .update(updates)
      .eq('id', id);

    if (updateError) throw updateError;

    const { data: journalData } = await supabase
      .from('journals')
      .select('id')
      .ilike('keterangan', `%Pembayaran Invoice ${doc.nomor_internal}%`);

    if (journalData && journalData.length > 0) {
      const journalIds = journalData.map((j: any) => j.id);
      await supabase.from('journals').delete().in('id', journalIds);
    }

    set((state) => ({
      documents: state.documents.map((d) =>
        d.id === id ? { ...d, ...updates } : d
      ),
      journals: state.journals.filter((j) =>
        journalData ? !journalData.find((jd: any) => jd.id === j.id) : true
      ),
    }));
    get().addNotification(
      'Pembayaran Dibatalkan',
      `Pembayaran Invoice ${doc.nomor_internal} telah dibatalkan`,
      'warning'
    );
  },

  journals: [],
  journalsLoading: false,
  journalsError: null,

  fetchJournals: async () => {
    set({ journalsLoading: get().journals.length === 0, journalsError: null });
    try {
      const { data, error } = await supabase
        .from('journals')
        .select(`
          id,
          tanggal_transaksi,
          keterangan,
          tipe_mutasi,
          nominal,
          kode_akun,
          coa(nama_akun)
        `)
        .order('tanggal_transaksi', { ascending: false })
        .order('id', { ascending: false });

      if (error) throw error;
      set({ journals: data || [], journalsError: null });
    } catch (err: any) {
      console.error('Gagal mengambil data jurnal:', err);
      set({ journalsError: err?.message || 'Gagal memuat riwayat jurnal keuangan dari server.' });
    } finally {
      set({ journalsLoading: false });
    }
  },

  saveJournal: async (payload) => {
    const nominalNum = Number(payload.nominal);
    if (!Number.isFinite(nominalNum) || nominalNum <= 0) {
      throw new Error('Nominal transaksi harus lebih besar dari Rp0.');
    }

    const KAS_AKUN = '1-1001';
    const entries =
      payload.jenis_transaksi === 'masuk'
        ? [
            {
              kode_akun: KAS_AKUN,
              tipe_mutasi: 'DEBIT',
              nominal: nominalNum,
              keterangan: `[MASUK] ${payload.keterangan || ''}`,
              tanggal_transaksi: payload.tanggal,
            },
            {
              kode_akun: payload.kategori_akun,
              tipe_mutasi: 'KREDIT',
              nominal: nominalNum,
              keterangan: `[MASUK] ${payload.keterangan || ''}`,
              tanggal_transaksi: payload.tanggal,
            },
          ]
        : [
            {
              kode_akun: KAS_AKUN,
              tipe_mutasi: 'KREDIT',
              nominal: nominalNum,
              keterangan: `[KELUAR] ${payload.keterangan || ''}`,
              tanggal_transaksi: payload.tanggal,
            },
            {
              kode_akun: payload.kategori_akun,
              tipe_mutasi: 'DEBIT',
              nominal: nominalNum,
              keterangan: `[KELUAR] ${payload.keterangan || ''}`,
              tanggal_transaksi: payload.tanggal,
            },
          ];

    const { data, error } = await supabase
      .from('journals')
      .insert(entries)
      .select();

    if (error) throw error;
    return data;
  },

  updateJournal: async (id, updates) => {
    const { error } = await supabase
      .from('journals')
      .update(updates)
      .eq('id', id);

    if (error) throw error;
    set((state) => ({
      journals: state.journals.map((j) =>
        j.id === id ? { ...j, ...updates } : j
      ),
    }));
  },

  deleteJournal: async (id) => {
    const { error } = await supabase
      .from('journals')
      .delete()
      .eq('id', id);

    if (error) throw error;

    set((state) => ({
      journals: state.journals.filter((j) => j.id !== id),
    }));
  },

  coas: DEFAULT_COAS,
  fetchCoas: async () => {
    try {
      const { data, error } = await supabase
        .from('coa')
        .select('*')
        .order('kode_akun', { ascending: true });
      if (error) throw error;
      if (data && data.length > 0) {
        const existingCodes = new Set(data.map((c: any) => c.kode_akun));
        const merged = [
          ...data,
          ...DEFAULT_COAS.filter((d) => !existingCodes.has(d.kode_akun)),
        ].sort((a, b) => a.kode_akun.localeCompare(b.kode_akun));
        set({ coas: merged });
      }
    } catch (err) {
      console.error('Gagal mengambil data COA:', err);
    }
  },

  notifications: [],
  unreadCount: 0,

  fetchNotifications: async () => {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      set({
        notifications: data || [],
        unreadCount: (data || []).filter((n: any) => !n.is_read).length,
      });
    } catch (err) {
      console.error('Gagal mengambil notifikasi:', err);
    }
  },

  markAsRead: async (id) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id);
      if (error) throw error;
      set((state) => {
        const newNotifs = state.notifications.map((n) =>
          n.id === id ? { ...n, is_read: true } : n
        );
        return {
          notifications: newNotifs,
          unreadCount: newNotifs.filter((n: any) => !n.is_read).length,
        };
      });
    } catch (err) {
      console.error('Gagal update notifikasi:', err);
    }
  },

  markAllAsRead: async () => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('is_read', false);
      if (error) throw error;
      set((state) => {
        const newNotifs = state.notifications.map((n) => ({ ...n, is_read: true }));
        return {
          notifications: newNotifs,
          unreadCount: 0,
        };
      });
    } catch (err) {
      console.error('Gagal update semua notifikasi:', err);
    }
  },

  addNotification: async (title, message, type) => {
    try {
      await supabase.from('notifications').insert([{ title, message, type }]);
      get().fetchNotifications();
    } catch (err) {
      console.error('Gagal menambah notifikasi:', err);
    }
  },
}));
