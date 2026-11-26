import { createClient } from 'npm:@insforge/sdk';

export default async function(req: Request): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const client = createClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    anonKey: Deno.env.get('ANON_KEY')
  });

  const url = new URL(req.url);
  const pathParts = url.pathname.split('/').filter(Boolean);
  // Extract ID from path: /functions/api-clients/{id}
  const id = pathParts.length > 2 ? pathParts[2] : null;

  try {
    // GET: List all clients or single client by id
    if (req.method === 'GET') {
      if (id) {
        const { data, error } = await client.database
          .from('clients')
          .select('*')
          .eq('id', parseInt(id))
          .single();

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify({ data }), {
          status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const { data, error } = await client.database
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return new Response(JSON.stringify({ data }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // POST: Create a new client
    if (req.method === 'POST') {
      const body = await req.json();

      if (!body.nama_perusahaan || !body.nama_perusahaan.trim()) {
        return new Response(JSON.stringify({ error: 'nama_perusahaan wajib diisi' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!body.alamat_lengkap || !body.alamat_lengkap.trim()) {
        return new Response(JSON.stringify({ error: 'alamat_lengkap wajib diisi' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const { data, error } = await client.database
        .from('clients')
        .insert([{
          nama_perusahaan: body.nama_perusahaan.trim(),
          npwp: body.npwp?.trim() || null,
          alamat_lengkap: body.alamat_lengkap.trim()
        }])
        .select()
        .single();

      if (error) throw error;
      return new Response(JSON.stringify({ data }), {
        status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // DELETE: Remove a client by id
    if (req.method === 'DELETE') {
      if (!id) {
        return new Response(JSON.stringify({ error: 'ID klien wajib disertakan' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const { error } = await client.database
        .from('clients')
        .delete()
        .eq('id', parseInt(id));

      if (error) throw error;
      return new Response(JSON.stringify({ message: 'Klien berhasil dihapus' }), {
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
