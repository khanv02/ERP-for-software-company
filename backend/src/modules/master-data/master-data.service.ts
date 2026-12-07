import { Inject, Injectable } from '@nestjs/common';
import type {
  Account,
  CreateAccountInput,
  CreateDepartmentInput,
  CursorQuery,
  Department,
  Paginated,
  UpdateAccountInput,
  UpdateDepartmentInput,
} from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { paginateTable } from '../../common/cursor.js';
import { assertNonEmptyPatch, throwIfSupabaseError } from '../../common/errors.js';
import { SupabaseService } from '../../common/supabase.service.js';

interface DepartmentRow {
  id: string;
  code: string;
  name: string;
  manager_id: string | null;
  is_active: boolean;
  created_at: string;
}

interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: Account['type'];
  system_code: Account['systemCode'];
  balance_usd: number;
  is_active: boolean;
  created_at: string;
}

function toDepartment(row: DepartmentRow): Department {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    managerId: row.manager_id,
    isActive: row.is_active,
  };
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type,
    systemCode: row.system_code,
    balanceUsd: Number(row.balance_usd),
    isActive: row.is_active,
  };
}

@Injectable()
export class MasterDataService {
  constructor(@Inject(SupabaseService) private readonly supabase: SupabaseService) {}

  async listDepartments(user: AuthUser, query: CursorQuery): Promise<Paginated<Department>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<DepartmentRow>(
      client,
      'departments',
      'id, code, name, manager_id, is_active, created_at',
      query,
    );
    return { data: items.map(toDepartment), meta };
  }

  async createDepartment(user: AuthUser, input: CreateDepartmentInput): Promise<Department> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('departments')
      .insert({
        code: input.code,
        name: input.name,
        manager_id: input.managerId,
        is_active: input.isActive,
      })
      .select('id, code, name, manager_id, is_active, created_at')
      .single();

    throwIfSupabaseError(error);
    return toDepartment(data as DepartmentRow);
  }

  async updateDepartment(
    user: AuthUser,
    id: string,
    input: UpdateDepartmentInput,
  ): Promise<Department> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.managerId !== undefined) patch.manager_id = input.managerId;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    assertNonEmptyPatch(patch);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('departments')
      .update(patch)
      .eq('id', id)
      .select('id, code, name, manager_id, is_active, created_at')
      .single();

    throwIfSupabaseError(error);
    return toDepartment(data as DepartmentRow);
  }

  async listAccounts(user: AuthUser, query: CursorQuery): Promise<Paginated<Account>> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { items, meta } = await paginateTable<AccountRow>(
      client,
      'accounts',
      'id, code, name, type, system_code, balance_usd, is_active, created_at',
      query,
    );
    return { data: items.map(toAccount), meta };
  }

  async createAccount(user: AuthUser, input: CreateAccountInput): Promise<Account> {
    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('accounts')
      .insert({
        code: input.code,
        name: input.name,
        type: input.type,
        system_code: input.systemCode,
        balance_usd: input.openingBalanceUsd,
        is_active: input.isActive,
      })
      .select('id, code, name, type, system_code, balance_usd, is_active, created_at')
      .single();

    throwIfSupabaseError(error);
    return toAccount(data as AccountRow);
  }

  async updateAccount(
    user: AuthUser,
    id: string,
    input: UpdateAccountInput,
  ): Promise<Account> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.type !== undefined) patch.type = input.type;
    if (input.systemCode !== undefined) patch.system_code = input.systemCode;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    assertNonEmptyPatch(patch);

    const client = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client
      .from('accounts')
      .update(patch)
      .eq('id', id)
      .select('id, code, name, type, system_code, balance_usd, is_active, created_at')
      .single();

    throwIfSupabaseError(error);
    return toAccount(data as AccountRow);
  }
}
