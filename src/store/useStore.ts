import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface Client {
  id: string | number;
  nama: string;
  npwp: string;
  alamat: string;
}

export interface Product {
  id: string | number;
  kode_barang: string;
  nama_barang: string;
  satuan: string;
  harga_modal: number;
  harga_jual: number;
}

function mapDbClient(row: any): Client {
  return {
    id: row.id,
    nama: row.nama_perusahaan,
    npwp: row.npwp || '',
    alamat: row.alamat_lengkap,
  };
}

interface StoreState {
  clients: Client[];
  clientsLoading: boolean;
  clientsError: string | null;
  fetchClients: () => Promise<void>;
  addClient: (client: Omit<Client, 'id'>) => Promise<void>;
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
    const { data, error } = await supabase
      .from('clients')
      .insert([{
        nama_perusahaan: client.nama,
        npwp: client.npwp || null,
        alamat_lengkap: client.alamat,
      }])
      .select()
      .single();

    if (error) throw error;

    set((state) => ({
      clients: [mapDbClient(data), ...state.clients],
    }));
    get().addNotification('Klien Baru', `Klien ${client.nama} berhasil ditambahkan`, 'success');
  },

  updateClient: async (id, updates) => {
    const payload: any = {};
    if (updates.nama !== undefined) payload.nama_perusahaan = updates.nama;
    if (updates.npwp !== undefined) payload.npwp = updates.npwp || null;
    if (updates.alamat !== undefined) payload.alamat_lengkap = updates.alamat;

    const { error } = await supabase
      .from('clients')
      .update(payload)
      .eq('id', Number(id))
      .select()
      .single();

    if (error) throw error;

    set((state) => ({
      clients: state.clients.map((c) =>
        String(c.id) === String(id) ? { ...c, ...updates } : c
      ),
    }));
  },

  deleteClient: async (id) => {
    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('id', Number(id));

    if (error) throw error;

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
      set({ products: data || [], productsError: null });
    } catch (err: any) {
      console.error('Gagal mengambil data produk:', err);
      set({ productsError: err?.message || 'Gagal memuat daftar barang dari server.' });
    } finally {
      set({ productsLoading: false });
    }
  },

  addProduct: async (product) => {
    const { data, error } = await supabase
      .from('products')
      .insert([{
        kode_barang: product.kode_barang || null,
        nama_barang: product.nama_barang,
        satuan: product.satuan || 'Pcs',
        harga_modal: product.harga_modal || 0,
        harga_jual: product.harga_jual || 0,
      }])
      .select()
      .single();

    if (error) throw error;

    set((state) => ({
      products: [data, ...state.products],
    }));
    get().addNotification('Produk Baru', `Produk ${product.nama_barang} berhasil ditambahkan`, 'success');
  },

  bulkAddProducts: async (newProducts) => {
    const { data, error } = await supabase
      .from('products')
      .insert(newProducts.map(p => ({
        kode_barang: p.kode_barang || null,
        nama_barang: p.nama_barang,
        satuan: p.satuan || 'Pcs',
        harga_modal: p.harga_modal || 0,
        harga_jual: p.harga_jual || 0,
      })))
      .select();

    if (error) throw error;

    set((state) => ({
      products: [...(data || []), ...state.products],
    }));
    get().addNotification('Produk Baru', `Berhasil menambahkan ${data?.length} produk dari Excel`, 'success');
  },

  updateProduct: async (id, updates) => {
    const { error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', Number(id))
      .select()
      .single();

    if (error) throw error;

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
          clients(nama_perusahaan)
        `)
        .order('tanggal_dokumen', { ascending: false })
        .order('id', { ascending: false });

      if (error) throw error;
      set({ documents: data || [], documentsError: null });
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

    const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const romanMonth = romanMonths[month - 1];

    const prefix = type === 'Invoice' ? 'INV/LPJ' : type === 'Surat Penawaran' ? 'SPH/LPJ' : 'SJ/LPJ';

    let clientInitials = '';
    if (clientName) {
      const cleanName = clientName.replace(/^(PT\.?|CV\.?|UD\.?)\s+/i, '').trim();
      clientInitials = cleanName.split(/\s+/).map(w => w[0].toUpperCase()).join('');
    }

    try {
      const { data, error } = await supabase
        .from('documents')
        .select('nomor_internal, created_at')
        .eq('tipe_dokumen', type)
        .gte('tanggal_dokumen', `${year}-${String(month).padStart(2, '0')}-01`)
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) throw error;

      let nextNum = 1;
      if (data && data.length > 0) {
        const lastNo = data[0].nomor_internal;
        const lastDigits = lastNo.split('/').pop();
        nextNum = parseInt(lastDigits || '0', 10) + 1;
      }

      const formatNum = String(nextNum).padStart(4, '0');
      return clientInitials
        ? `${prefix}/${clientInitials}/${romanMonth}/${formatNum}`
        : `${prefix}/${romanMonth}/${formatNum}`;
    } catch (err) {
      console.error('Gagal mengambil nomor dokumen terakhir:', err);
      return clientInitials ? `${prefix}/${clientInitials}/${romanMonth}/0001` : `${prefix}/${romanMonth}/0001`;
    }
  },

  saveDocument: async (payload) => {
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .insert([{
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
      }])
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
      // Hapus header dokumen jika insert item gagal karena transaksi belum atomik di sisi klien.
      await supabase.from('documents').delete().eq('id', doc.id);
      throw itemsError;
    }

    get().addNotification('Dokumen Baru', `${payload.tipe_dokumen} ${payload.nomor_internal} berhasil dibuat`, 'success');
    return doc;
  },

  updateDocument: async (id, updates) => {
    const { error } = await supabase
      .from('documents')
      .update(updates)
      .eq('id', id);

    if (error) throw error;

    set((state) => ({
      documents: state.documents.map(doc =>
        doc.id === id ? { ...doc, ...updates } : doc
      )
    }));
  },

  deleteDocument: async (id) => {
    const { error } = await supabase
      .from('documents')
      .delete()
      .eq('id', id);

    if (error) throw error;

    set((state) => ({
      documents: state.documents.filter(doc => doc.id !== id)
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
      documents: state.documents.map(doc =>
        doc.id === id ? { ...doc, ...updates } : doc
      )
    }));
    get().addNotification('Pembayaran Diterima', `Invoice ${updatedDoc.nomor_internal} telah dibayar`, 'success');
  },

  unpayInvoice: async (id) => {
    const doc = get().documents.find(d => d.id === id);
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
      documents: state.documents.map(d =>
        d.id === id ? { ...d, ...updates } : d
      ),
      journals: state.journals.filter(j =>
        journalData ? !journalData.find((jd: any) => jd.id === j.id) : true
      )
    }));
    get().addNotification('Pembayaran Dibatalkan', `Pembayaran Invoice ${doc.nomor_internal} telah dibatalkan`, 'warning');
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
          coa!inner(nama_akun)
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
    const KAS_AKUN = '1-1001';
    const entries = payload.jenis_transaksi === 'masuk'
      ? [
          { kode_akun: KAS_AKUN, tipe_mutasi: 'DEBIT', nominal: payload.nominal, keterangan: `[MASUK] ${payload.keterangan || ''}`, tanggal_transaksi: payload.tanggal },
          { kode_akun: payload.kategori_akun, tipe_mutasi: 'KREDIT', nominal: payload.nominal, keterangan: `[MASUK] ${payload.keterangan || ''}`, tanggal_transaksi: payload.tanggal },
        ]
      : [
          { kode_akun: KAS_AKUN, tipe_mutasi: 'KREDIT', nominal: payload.nominal, keterangan: `[KELUAR] ${payload.keterangan || ''}`, tanggal_transaksi: payload.tanggal },
          { kode_akun: payload.kategori_akun, tipe_mutasi: 'DEBIT', nominal: payload.nominal, keterangan: `[KELUAR] ${payload.keterangan || ''}`, tanggal_transaksi: payload.tanggal },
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
      journals: state.journals.filter(j => j.id !== id)
    }));
  },

  coas: [],
  fetchCoas: async () => {
    try {
      const { data, error } = await supabase
        .from('coa')
        .select('*')
        .order('kode_akun', { ascending: true });
      if (error) throw error;
      set({ coas: data || [] });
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
        unreadCount: (data || []).filter((n: any) => !n.is_read).length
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
        const newNotifs = state.notifications.map(n => n.id === id ? { ...n, is_read: true } : n);
        return {
          notifications: newNotifs,
          unreadCount: newNotifs.filter((n: any) => !n.is_read).length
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
        const newNotifs = state.notifications.map(n => ({ ...n, is_read: true }));
        return {
          notifications: newNotifs,
          unreadCount: 0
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
