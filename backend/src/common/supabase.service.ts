import { Injectable } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private adminClient: SupabaseClient | null = null;

  private getConfig(): { url: string; anonKey: string; serviceRoleKey: string } {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey || !serviceRoleKey) {
      throw new Error(
        'Missing Supabase env vars: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
      );
    }
    return { url, anonKey, serviceRoleKey };
  }

  /** User-scoped client forwarding caller JWT so PostgreSQL RLS applies (V3). */
  createUserClient(accessToken: string): SupabaseClient {
    const { url, anonKey } = this.getConfig();
    return createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  /** Privileged service-role client for auth verification, admin user invite, and atomic RPCs. */
  getAdminClient(): SupabaseClient {
    if (!this.adminClient) {
      const { url, serviceRoleKey } = this.getConfig();
      this.adminClient = createClient(url, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.adminClient;
  }
}
