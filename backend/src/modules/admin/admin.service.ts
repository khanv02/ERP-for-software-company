import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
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

const PROFILE_COLUMNS =
  'id, full_name, email, role, department_id, position, contract_type, annual_leave_balance, hourly_rate_usd, status, created_at';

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
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<ProfileRow>(client, 'profiles', PROFILE_COLUMNS, query);
    return { data: items.map(toProfile), meta };
  }

  async inviteUser(input: InviteUserInput): Promise<Profile> {
    const admin = this.supabase.getAdminClient();
    const { data: authData, error: authError } = await admin.auth.admin.inviteUserByEmail(
      input.email,
      {
        data: { full_name: input.fullName, role: input.role },
      },
    );

    if (authError || !authData.user) {
      const msg = authError?.message ?? 'Failed to invite user';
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
        id: authData.user.id,
        email: input.email,
        full_name: input.fullName,
        role: input.role,
        department_id: input.departmentId,
        position: input.position,
        contract_type: input.contractType,
        status: 'invited',
      })
      .select(PROFILE_COLUMNS)
      .single();

    if (insertError) {
      // Compensate so failed profile insert does not leave an orphan auth.users row
      await admin.auth.admin.deleteUser(authData.user.id);
      throwIfSupabaseError(insertError);
    }

    return toProfile(profile as ProfileRow);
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
}
