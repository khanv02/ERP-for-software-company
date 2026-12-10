import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CompanySettings,
  CursorQuery,
  InviteUserInput,
  Paginated,
  Profile,
  UpdateUserInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { paginateTable } from '../../common/cursor.js';
import { AppException, assertNonEmptyPatch, throwIfSupabaseError } from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  role: Profile['role'];
  department_id: string | null;
  position: string | null;
  contract_type: Profile['contractType'];
  annual_leave_balance: number;
  hourly_rate_usd: number;
  status: Profile['status'];
  created_at: string;
}

interface CompanySettingsRow {
  company_name: string;
  email_domain: string;
  card_brand: string;
}

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: '',
  emailDomain: 'software.com',
  cardBrand: 'Software Corp',
};

function toCompanySettings(row: CompanySettingsRow): CompanySettings {
  return {
    companyName: row.company_name,
    emailDomain: row.email_domain,
    cardBrand: row.card_brand,
  };
}

interface ProfileDirectoryRow {
  id: string;
  full_name: string;
  email: string;
  role: Profile['role'];
  department_id: string | null;
  status: Profile['status'];
  created_at: string;
}

const PROFILE_COLUMNS =
  'id, full_name, email, role, department_id, contract_type, annual_leave_balance, hourly_rate_usd, position, status, created_at';

const PROFILE_DIRECTORY_COLUMNS =
  'id, full_name, email, role, department_id, status, created_at';

function toDirectoryProfile(row: ProfileDirectoryRow): Profile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    departmentId: row.department_id,
    position: null,
    contractType: 'full_time',
    annualLeaveBalance: 0,
    hourlyRateUsd: 0,
    status: row.status,
  };
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    departmentId: row.department_id,
    position: row.position,
    contractType: row.contract_type,
    annualLeaveBalance: Number(row.annual_leave_balance),
    hourlyRateUsd: Number(row.hourly_rate_usd),
    status: row.status,
  };
}

@Injectable()
export class AdminService {
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  async getMe(user: AuthUser): Promise<Profile> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', user.id)
      .single();

    throwIfSupabaseError(error);
    return toProfile(data as ProfileRow);
  }

  async listUsers(user: AuthUser, query: CursorQuery): Promise<Paginated<Profile>> {
    if (user.role === 'pm') {
      // Least-privilege projection: PM needs only directory fields for project assignment, never salaries/leave balances.
      const admin = this.supabase.getAdminClient();
      const { items, meta } = await paginateTable<ProfileDirectoryRow>(
        admin,
        'profiles',
        PROFILE_DIRECTORY_COLUMNS,
        query,
      );
      return { data: items.map(toDirectoryProfile), meta };
    }

    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<ProfileRow>(client, 'profiles', PROFILE_COLUMNS, query);
    return { data: items.map(toProfile), meta };
  }

  async inviteUser(input: InviteUserInput): Promise<Profile> {
    const admin = this.supabase.getAdminClient();
    const hasPassword = Boolean(input.password);
    const redirectTo = `${process.env.FRONTEND_URL ?? 'http://localhost:3000'}/auth/callback`;

    const authResult = input.password
      ? await admin.auth.admin.createUser({
          email: input.email,
          password: input.password,
          email_confirm: true,
          user_metadata: { full_name: input.fullName, role: input.role },
        })
      : await admin.auth.admin.inviteUserByEmail(input.email, {
          data: { full_name: input.fullName, role: input.role },
          redirectTo,
        });

    if (authResult.error || !authResult.data.user) {
      const msg = authResult.error?.message ?? 'Failed to invite user';
      const isDuplicate = msg.toLowerCase().includes('already');
      throw new AppException(
        isDuplicate ? HttpStatus.CONFLICT : HttpStatus.BAD_REQUEST,
        isDuplicate ? 'DUPLICATE_RECORD' : 'INVITE_FAILED',
        msg,
      );
    }

    const { data: profile, error: insertError } = await admin
      .from('profiles')
      .insert({
        id: authResult.data.user.id,
        email: input.email,
        full_name: input.fullName,
        role: input.role,
        department_id: input.departmentId,
        position: input.position,
        contract_type: input.contractType,
        status: hasPassword ? 'active' : 'invited',
      })
      .select(PROFILE_COLUMNS)
      .single();

    if (insertError) {
      // Compensate so failed profile insert does not leave an orphan auth.users row
      await admin.auth.admin.deleteUser(authResult.data.user.id);
      throwIfSupabaseError(insertError);
    }

    return toProfile(profile as ProfileRow);
  }

  async activateMe(user: AuthUser): Promise<Profile> {
    const admin = this.supabase.getAdminClient();
    const { error } = await admin
      .from('profiles')
      .update({ status: 'active' })
      .eq('id', user.id)
      .eq('status', 'invited');

    throwIfSupabaseError(error);
    return this.getMe(user);
  }

  async updateUser(user: AuthUser, id: string, input: UpdateUserInput): Promise<Profile> {
    const patch: Record<string, unknown> = {};
    if (input.fullName !== undefined) patch.full_name = input.fullName;
    if (input.role !== undefined) patch.role = input.role;
    if (input.departmentId !== undefined) patch.department_id = input.departmentId;
    if (input.position !== undefined) patch.position = input.position;
    if (input.contractType !== undefined) patch.contract_type = input.contractType;
    if (input.status !== undefined) patch.status = input.status;

    assertNonEmptyPatch(patch);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('profiles')
      .update(patch)
      .eq('id', id)
      .select(PROFILE_COLUMNS)
      .single();

    throwIfSupabaseError(error);
    return toProfile(data as ProfileRow);
  }

  async getCompanySettings(user: AuthUser): Promise<CompanySettings> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('company_settings')
      .select('company_name, email_domain, card_brand')
      .eq('id', true)
      .maybeSingle();

    throwIfSupabaseError(error);
    return data ? toCompanySettings(data as CompanySettingsRow) : DEFAULT_SETTINGS;
  }

  async replaceCompanySettings(
    user: AuthUser,
    input: CompanySettings,
  ): Promise<CompanySettings> {
    const normalizedDomain = input.emailDomain.trim().replace(/^@+/, '').toLowerCase();
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('company_settings')
      .upsert(
        {
          id: true,
          company_name: input.companyName.trim(),
          email_domain: normalizedDomain || DEFAULT_SETTINGS.emailDomain,
          card_brand: input.cardBrand.trim() || DEFAULT_SETTINGS.cardBrand,
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        },
        { onConflict: 'id' },
      )
      .select('company_name, email_domain, card_brand')
      .single();

    throwIfSupabaseError(error);
    return toCompanySettings(data as CompanySettingsRow);
  }
}
