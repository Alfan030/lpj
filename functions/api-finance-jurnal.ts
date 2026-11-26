import { createAdminClient } from 'npm:@insforge/sdk';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    apiKey: Deno.env.get('API_KEY')
  });

  try {
    const body = await req.json();

    // Validate required fields
    if (!body.tanggal) {
      return new Response(JSON.stringify({ error: 'tanggal wajib diisi' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    if (!body.kategori_akun) {
      return new Response(JSON.stringify({ error: 'kategori_akun wajib diisi' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    if (!body.jenis_transaksi || !['masuk', 'keluar'].includes(body.jenis_transaksi)) {
      return new Response(JSON.stringify({ error: 'jenis_transaksi harus masuk atau keluar' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    if (!body.nominal || body.nominal <= 0) {
      return new Response(JSON.stringify({ error: 'nominal harus lebih dari 0' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Verify the COA account exists
    const { data: coaData, error: coaError } = await admin.database
      .from('coa')
      .select('kode_akun, nama_akun')
      .eq('kode_akun', body.kategori_akun)
      .single();

    if (coaError || !coaData) {
      return new Response(JSON.stringify({ error: `Kode akun "${body.kategori_akun}" tidak ditemukan di COA` }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const KAS_AKUN = '1-1001'; // Kas & Bank
    const keterangan = body.keterangan || '';

    // Double-entry bookkeeping:
    // Kas Masuk:  DEBIT Kas, KREDIT akun terpilih
    // Kas Keluar: KREDIT Kas, DEBIT akun terpilih
    let entries;
    if (body.jenis_transaksi === 'masuk') {
      entries = [
        {
          kode_akun: KAS_AKUN,
          tipe_mutasi: 'DEBIT',
          nominal: body.nominal,
          keterangan: `[MASUK] ${keterangan}`,
          tanggal_transaksi: body.tanggal
        },
        {
          kode_akun: body.kategori_akun,
          tipe_mutasi: 'KREDIT',
          nominal: body.nominal,
          keterangan: `[MASUK] ${keterangan}`,
          tanggal_transaksi: body.tanggal
        }
      ];
    } else {
      entries = [
        {
          kode_akun: KAS_AKUN,
          tipe_mutasi: 'KREDIT',
          nominal: body.nominal,
          keterangan: `[KELUAR] ${keterangan}`,
          tanggal_transaksi: body.tanggal
        },
        {
          kode_akun: body.kategori_akun,
          tipe_mutasi: 'DEBIT',
          nominal: body.nominal,
          keterangan: `[KELUAR] ${keterangan}`,
          tanggal_transaksi: body.tanggal
        }
      ];
    }

    const { data, error } = await admin.database
      .from('journals')
      .insert(entries)
      .select();

    if (error) throw error;

    return new Response(JSON.stringify({ 
      message: `Jurnal ${body.jenis_transaksi} berhasil dicatat`,
      data 
    }), {
      status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
