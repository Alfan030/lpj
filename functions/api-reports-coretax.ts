import { createAdminClient } from 'npm:@insforge/sdk';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    apiKey: Deno.env.get('API_KEY')
  });

  try {
    const url = new URL(req.url);
    const month = url.searchParams.get('month');
    const year = url.searchParams.get('year');

    if (!month || !year) {
      return new Response(JSON.stringify({ error: 'Parameter month (MM) dan year (YYYY) wajib disertakan' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const monthNum = parseInt(month);
    const yearNum = parseInt(year);

    if (monthNum < 1 || monthNum > 12 || isNaN(yearNum)) {
      return new Response(JSON.stringify({ error: 'Format bulan (1-12) atau tahun tidak valid' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Build date range for the month
    const startDate = `${yearNum}-${String(monthNum).padStart(2, '0')}-01`;
    const endMonth = monthNum === 12 ? 1 : monthNum + 1;
    const endYear = monthNum === 12 ? yearNum + 1 : yearNum;
    const endDate = `${endYear}-${String(endMonth).padStart(2, '0')}-01`;

    // Query: JOIN documents + clients, filter Invoice with PPN > 0
    const { data, error } = await admin.database
      .from('documents')
      .select('nomor_internal, nomor_faktur_pajak, dpp_amount, ppn_rate, ppn_amount, tanggal_dokumen, clients(nama_perusahaan, npwp)')
      .eq('tipe_dokumen', 'Invoice')
      .gt('ppn_amount', 0)
      .gte('tanggal_dokumen', startDate)
      .lt('tanggal_dokumen', endDate)
      .order('tanggal_dokumen', { ascending: true });

    if (error) throw error;

    // Flatten for CSV-ready structure
    const flatData = (data || []).map((doc: any) => ({
      'NPWP': doc.clients?.npwp || '-',
      'Nama Klien': doc.clients?.nama_perusahaan || '-',
      'No Dokumen': doc.nomor_internal,
      'No Faktur Pajak': doc.nomor_faktur_pajak || '-',
      'Tanggal': doc.tanggal_dokumen,
      'DPP': doc.dpp_amount,
      'Tarif PPN': `${doc.ppn_rate}%`,
      'Total PPN': doc.ppn_amount
    }));

    return new Response(JSON.stringify({ 
      period: `${String(monthNum).padStart(2, '0')}/${yearNum}`,
      total_records: flatData.length,
      data: flatData 
    }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
