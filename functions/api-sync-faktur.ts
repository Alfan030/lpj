import { createAdminClient } from 'npm:@insforge/sdk';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'PUT') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    apiKey: Deno.env.get('API_KEY')
  });

  try {
    // Extract document ID from query params
    const url = new URL(req.url);
    const docId = url.searchParams.get('id');

    if (!docId) {
      return new Response(JSON.stringify({ error: 'Parameter id dokumen wajib disertakan (?id=...)' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body = await req.json();

    if (!body.nomor_faktur_pajak || !body.nomor_faktur_pajak.trim()) {
      return new Response(JSON.stringify({ error: 'nomor_faktur_pajak wajib diisi' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { data, error } = await admin.database
      .from('documents')
      .update({ nomor_faktur_pajak: body.nomor_faktur_pajak.trim() })
      .eq('id', parseInt(docId))
      .select()
      .single();

    if (error) {
      return new Response(JSON.stringify({ error: `Dokumen dengan ID ${docId} tidak ditemukan atau gagal diupdate` }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ 
      message: 'Nomor faktur pajak berhasil disinkronkan',
      data 
    }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
