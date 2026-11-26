import { createClient, createAdminClient } from 'npm:@insforge/sdk';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // Use admin client for transaction-like behavior
  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    apiKey: Deno.env.get('API_KEY')
  });

  try {
    // POST: Create document + items atomically
    if (req.method === 'POST') {
      const body = await req.json();

      // Validate required fields
      if (!body.nomor_internal) {
        return new Response(JSON.stringify({ error: 'nomor_internal wajib diisi' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!body.client_id) {
        return new Response(JSON.stringify({ error: 'client_id wajib diisi' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!body.tipe_dokumen || !['Invoice', 'Surat Jalan'].includes(body.tipe_dokumen)) {
        return new Response(JSON.stringify({ error: 'tipe_dokumen harus Invoice atau Surat Jalan' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
        return new Response(JSON.stringify({ error: 'items wajib berisi minimal 1 baris' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Step 1: Insert document header
      const { data: doc, error: docError } = await admin.database
        .from('documents')
        .insert([{
          nomor_internal: body.nomor_internal,
          nomor_faktur_pajak: body.nomor_faktur_pajak || null,
          tanggal_dokumen: body.tanggal_dokumen || new Date().toISOString().split('T')[0],
          tipe_dokumen: body.tipe_dokumen,
          client_id: body.client_id,
          dpp_amount: body.dpp_amount || 0,
          ppn_rate: body.ppn_rate || 0,
          ppn_amount: body.ppn_amount || 0,
          grand_total: body.grand_total || 0
        }])
        .select()
        .single();

      if (docError) {
        // Rollback: if doc insert fails, nothing to rollback
        throw new Error(`Gagal menyimpan dokumen: ${docError.message}`);
      }

      // Step 2: Insert document items with the new document_id
      const itemsToInsert = body.items.map((item: any) => ({
        document_id: doc.id,
        nama_barang_jasa: item.nama_barang_jasa || item.nama || '',
        qty: item.qty || 1,
        satuan: item.satuan || 'Pcs',
        harga_satuan: item.harga_satuan || item.harga || 0,
        diskon_item: item.diskon_item || item.diskon || 0
      }));

      const { data: items, error: itemsError } = await admin.database
        .from('document_items')
        .insert(itemsToInsert)
        .select();

      if (itemsError) {
        // Rollback: delete the document header we just created
        await admin.database.from('documents').delete().eq('id', doc.id);
        throw new Error(`Gagal menyimpan item, dokumen di-rollback: ${itemsError.message}`);
      }

      return new Response(JSON.stringify({ data: { document: doc, items } }), {
        status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // GET: List documents with optional type filter
    if (req.method === 'GET') {
      const url = new URL(req.url);
      const tipe = url.searchParams.get('tipe');

      let query = admin.database
        .from('documents')
        .select('*, clients(nama_perusahaan, npwp, alamat_lengkap)')
        .order('created_at', { ascending: false });

      if (tipe) {
        query = query.eq('tipe_dokumen', tipe);
      }

      const { data, error } = await query;
      if (error) throw error;

      return new Response(JSON.stringify({ data }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
