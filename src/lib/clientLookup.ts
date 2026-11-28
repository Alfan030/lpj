import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { toSmartTitleCase } from '@/lib/docNumbering';
import { toUpperCode } from '@/lib/textFormat';
import type { Client } from '@/store/useStore';

const ENTITY_PREFIX_RE = /^(PT\.?|CV\.?|UD\.?|FA\.?|PD\.?|TOKO|BAPAK|BPK\.?|IBU|SDR\.?)\s+/i;

export interface LookedUpClient {
  id: number;
  companyName: string;
  address: string;
  npwp: string;
}

export function normalizeClientCoreName(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(ENTITY_PREFIX_RE, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getLookupSupabase(): SupabaseClient {
  const admin = getAdminClient();
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Mencari klien di tabel `clients` secara fleksibel (ILIKE & mengabaikan perbedaan PT/PT./CV/UD).
 */
export async function lookupClientByName(
  name: string,
  sbOverride?: SupabaseClient
): Promise<LookedUpClient | null> {
  const raw = String(name || '').trim();
  if (!raw) return null;

  const core = normalizeClientCoreName(raw);
  if (!core) return null;

  const sb = sbOverride || getLookupSupabase();
  const firstToken = core.split(' ').find((t) => t.length >= 2) || core;

  try {
    const { data } = await sb
      .from('clients')
      .select('id, nama_perusahaan, alamat_lengkap, npwp')
      .ilike('nama_perusahaan', `%${firstToken}%`)
      .limit(25);

    const rows = data || [];
    let best = rows.find((r: any) => normalizeClientCoreName(r.nama_perusahaan) === core);
    if (!best) {
      best = rows.find((r: any) => {
        const candidateCore = normalizeClientCoreName(r.nama_perusahaan);
        return (
          candidateCore.length >= 3 &&
          (candidateCore.includes(core) || core.includes(candidateCore))
        );
      });
    }

    if (!best) return null;

    return {
      id: Number(best.id),
      companyName: toSmartTitleCase(best.nama_perusahaan || raw),
      address: best.alamat_lengkap ? toSmartTitleCase(best.alamat_lengkap) : '-',
      npwp: best.npwp ? toUpperCode(best.npwp) : '',
    };
  } catch {
    return null;
  }
}

/** Pencocokan cepat di sisi klien (browser) terhadap daftar `clients` di Zustand store. */
export function matchClientInList(name: string, clients: Client[]): Client | null {
  const core = normalizeClientCoreName(name);
  if (!core) return null;

  const exact = clients.find((c) => normalizeClientCoreName(c.nama) === core);
  if (exact) return exact;

  return (
    clients.find((c) => {
      const cCore = normalizeClientCoreName(c.nama);
      return cCore.length >= 3 && (cCore.includes(core) || core.includes(cCore));
    }) || null
  );
}
