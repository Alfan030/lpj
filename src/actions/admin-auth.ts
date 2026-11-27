"use server";

import { getAdminClient, getAuthenticatedServerClient } from '@/lib/supabase-admin';
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function requestAdminCode() {
  return { success: true };
}

export async function verifyAdminCode(code: string) {
  if (code === '369369') {
    return { success: true };
  }
  return { success: false, error: 'PIN tidak valid.' };
}

export async function assignRole(
  userId: string,
  role: 'admin' | 'finance',
  accessToken?: string,
  adminPin?: string
) {
  try {
    const admin = getAdminClient();

    if (admin) {
      const { data: existing } = await admin
        .from('user_roles')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      if (existing) {
        const { error } = await admin
          .from('user_roles')
          .update({ role })
          .eq('user_id', userId);

        if (error) throw new Error(error.message);
      } else {
        const { error } = await admin
          .from('user_roles')
          .insert({ user_id: userId, role });

        if (error) throw new Error(error.message);
      }
    } else {
      const client = accessToken
        ? getAuthenticatedServerClient(accessToken)
        : await createServerSupabaseClient();
      const { error } = await client.rpc('admin_set_user_role', {
        target_user_id: userId,
        new_role: role,
        admin_pin: adminPin || null,
      });

      if (error) throw new Error(error.message);
    }

    revalidatePath('/pengaturan-pengguna');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getUsersList(accessToken?: string) {
  try {
    const admin = getAdminClient();
    const client =
      admin ||
      (accessToken
        ? getAuthenticatedServerClient(accessToken)
        : await createServerSupabaseClient());

    const { data: users, error } = await client.rpc('get_users_with_roles');

    if (error) throw new Error(error.message);

    const normalized = (users || []).map((u: any) => ({
      id: u.id || u.user_id,
      email: u.email,
      created_at: u.created_at,
      role: u.role || 'finance',
    }));

    return { success: true, users: normalized };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
