import { HttpStatus, Inject, Injectable } from '@nestjs/common';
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
import type { AuthUser } from '../../common/security/auth.types.js';
import { AuditService } from '../../common/infra/audit.service.js';
import { buildIlikePattern, paginateQuery, unaccentLike } from '../../common/http/cursor.js';
import { DatabaseService } from '../../common/infra/database.service.js';
import { AppException, assertNonEmptyPatch } from '../../common/http/errors.js';
import { RedisService } from '../../common/infra/redis.service.js';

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
  balance_usd: string | number;
  is_active: boolean;
  created_at: string;
}

const DEPARTMENT_COLUMNS = 'id, code, name, manager_id, is_active, created_at';
const ACCOUNT_COLUMNS = 'id, code, name, type, system_code, balance_usd, is_active, created_at';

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
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async listDepartments(user: AuthUser, query: CursorQuery): Promise<Paginated<Department>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(unaccentLike("code || ' ' || name", params.length));
      }
      const { items, meta } = await paginateQuery<DepartmentRow>(client, {
        baseSql: `SELECT ${DEPARTMENT_COLUMNS} FROM public.departments`,
        where,
        params,
        query,
      });
      return { data: items.map(toDepartment), meta };
    });
  }

  async createDepartment(user: AuthUser, input: CreateDepartmentInput): Promise<Department> {
    const created = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<DepartmentRow>(
        `INSERT INTO public.departments (code, name, manager_id, is_active)
         VALUES ($1, $2, $3, $4)
         RETURNING ${DEPARTMENT_COLUMNS}`,
        [input.code, input.name, input.managerId, input.isActive],
      );
      return toDepartment(res.rows[0]);
    });

    await this.redis.bumpReportsVersion('hr', 'search');
    return created;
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

    const updated = await this.db.withUserTransaction(user.id, async (client) => {
      const keys = Object.keys(patch);
      const setSql = keys.map((col, idx) => `${col} = $${idx + 1}`).join(', ');
      const values = keys.map((col) => patch[col]);
      values.push(id);

      const res = await client.query<DepartmentRow>(
        `UPDATE public.departments SET ${setSql} WHERE id = $${values.length} RETURNING ${DEPARTMENT_COLUMNS}`,
        values,
      );
      const row = res.rows[0];
      if (!row) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Department not found');
      }
      return toDepartment(row);
    });

    await this.redis.bumpReportsVersion('hr', 'search');
    return updated;
  }

  async listAccounts(user: AuthUser, query: CursorQuery): Promise<Paginated<Account>> {
    return this.db.withUserTransaction(user.id, async (client) => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (query.q) {
        params.push(buildIlikePattern(query.q));
        where.push(unaccentLike("code || ' ' || name || ' ' || type", params.length));
      }
      const { items, meta } = await paginateQuery<AccountRow>(client, {
        baseSql: `SELECT ${ACCOUNT_COLUMNS} FROM public.accounts`,
        where,
        params,
        query,
      });
      return { data: items.map(toAccount), meta };
    });
  }

  async createAccount(user: AuthUser, input: CreateAccountInput): Promise<Account> {
    // Reject unbalanced opening balances; opening balances must go through balanced journal entries (Audit #6)
    if (input.openingBalanceUsd > 0) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'UNBALANCED_OPENING_BALANCE',
        'Opening balance must be 0; record opening balances via a balanced journal entry',
      );
    }

    const created = await this.db.withUserTransaction(user.id, async (client) => {
      const res = await client.query<AccountRow>(
        `INSERT INTO public.accounts (code, name, type, system_code, balance_usd, is_active)
         VALUES ($1, $2, $3, $4, 0, $5)
         RETURNING ${ACCOUNT_COLUMNS}`,
        [input.code, input.name, input.type, input.systemCode, input.isActive],
      );
      const account = toAccount(res.rows[0]);
      await this.audit.record(
        {
          actor: user,
          action: 'account.create',
          entityType: 'account',
          entityId: account.id,
          afterData: account as unknown as Record<string, unknown>,
        },
        client,
      );
      return account;
    });

    await this.redis.bumpReportsVersion('finance', 'search');

    return created;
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

    const { before, after } = await this.db.withUserTransaction(user.id, async (client) => {
      const existingRes = await client.query<AccountRow>(
        `SELECT ${ACCOUNT_COLUMNS} FROM public.accounts WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Account not found');
      }

      // Forbid changing account type or system_code once posted or non-zero balance (Audit #6)
      const typeChanged = input.type !== undefined && input.type !== existing.type;
      const systemCodeChanged =
        input.systemCode !== undefined && input.systemCode !== existing.system_code;

      if (typeChanged || systemCodeChanged) {
        const hasBalance = Math.abs(Number(existing.balance_usd)) > 0;
        const linesRes = await client.query<{ exists: boolean }>(
          'SELECT EXISTS (SELECT 1 FROM public.journal_lines WHERE account_id = $1) AS exists',
          [id],
        );
        if (hasBalance || linesRes.rows[0]?.exists) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'ACCOUNT_HAS_POSTINGS',
            'Cannot change account type or system code once journal postings exist or balance is non-zero',
          );
        }
      }

      const keys = Object.keys(patch);
      const setSql = keys.map((col, idx) => `${col} = $${idx + 1}`).join(', ');
      const values = keys.map((col) => patch[col]);
      values.push(id);

      const updatedRes = await client.query<AccountRow>(
        `UPDATE public.accounts SET ${setSql} WHERE id = $${values.length} RETURNING ${ACCOUNT_COLUMNS}`,
        values,
      );
      const beforeAcc = toAccount(existing);
      const afterAcc = toAccount(updatedRes.rows[0]);
      await this.audit.record(
        {
          actor: user,
          action: 'account.update',
          entityType: 'account',
          entityId: id,
          beforeData: beforeAcc as unknown as Record<string, unknown>,
          afterData: afterAcc as unknown as Record<string, unknown>,
        },
        client,
      );
      return { before: beforeAcc, after: afterAcc };
    });

    await this.redis.bumpReportsVersion('finance', 'search');

    return after;
  }
}
