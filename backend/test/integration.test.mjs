import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '../..');

if (!process.env.DATABASE_URL) {
  for (const candidate of [resolve(ROOT_DIR, '.env'), resolve(process.cwd(), '.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
}

process.env.THROTTLE_ENABLED = 'false';

const { AppModule } = await import('../dist/app.module.js');
const { configureApp } = await import('../dist/app.setup.js');

const { Client } = pg;

let app;
let baseUrl;
let revokedTestUserId = null;

async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function loginAs(email, password = 'Password123!') {
  const res = await api('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${res.text}`);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('erp_session='), 'Expected erp_session cookie');
  assert.ok(setCookie.includes('HttpOnly'), 'Expected HttpOnly flag on erp_session cookie');
  return {
    cookie: setCookie.split(';')[0],
    user: res.json.data.user,
    requiresPasswordChange: res.json.data.requiresPasswordChange,
  };
}

function authHeaders(cookie) {
  return { cookie, 'content-type': 'application/json' };
}

describe('ERP Backend Phase 2 Integration Suite (PostgreSQL 16 + Redis 7)', () => {
  before(async () => {
    app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (app) {
      await app.close();
    }

    // Clean any test revocation key from Redis
    if (process.env.REDIS_URL && revokedTestUserId) {
      const redis = new Redis(process.env.REDIS_URL, { lazyConnect: true, connectTimeout: 2000 });
      try {
        await redis.connect();
        await redis.del(`revoked:user:${revokedTestUserId}`);
        await redis.quit();
      } catch {
        redis.disconnect();
      }
    }

    // Reset PostgreSQL back to pristine migrated & seeded state
    if (process.env.DATABASE_ADMIN_URL) {
      const client = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
      await client.connect();
      try {
        await client.query('DROP SCHEMA IF EXISTS public, private CASCADE; CREATE SCHEMA public;');
      } finally {
        await client.end();
      }
      execFileSync(process.execPath, [resolve(ROOT_DIR, 'db/migrate.mjs'), '--seed'], {
        cwd: ROOT_DIR,
        env: process.env,
        stdio: 'pipe',
      });
    }
  });

  it('exposes /health (postgres + redis up) and OpenAPI Swagger at /api/docs', async () => {
    const health = await api('/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');
    assert.equal(health.json.checks.postgres, 'up');
    assert.equal(health.json.checks.redis, 'up');

    const docsHtml = await api('/api/docs');
    assert.equal(docsHtml.status, 200);
    assert.ok(docsHtml.text.toLowerCase().includes('swagger'));

    const docsJson = await api('/api/docs-json');
    assert.equal(docsJson.status, 200);
    assert.equal(docsJson.json.info.title, 'ERP for Software Companies API');
  });

  it('authenticates all 5 roles, enforces RBAC & RLS isolation, and clears cookie on logout', async () => {
    const roles = [
      ['admin@acme.dev', 'admin'],
      ['hr@acme.dev', 'hr'],
      ['finance@acme.dev', 'finance'],
      ['pm@acme.dev', 'pm'],
      ['employee@acme.dev', 'employee'],
    ];

    const sessions = {};
    for (const [email, expectedRole] of roles) {
      const s = await loginAs(email);
      assert.equal(s.user.role, expectedRole);
      assert.equal(s.requiresPasswordChange, false);

      const me = await api('/api/v1/me', { headers: authHeaders(s.cookie) });
      assert.equal(me.status, 200);
      assert.equal(me.json.data.role, expectedRole);
      sessions[expectedRole] = s;
    }

    // Employee RBAC denials
    for (const restricted of ['/api/v1/users', '/api/v1/invoices', '/api/v1/accounts', '/api/v1/audit-logs']) {
      const res = await api(restricted, { headers: authHeaders(sessions.employee.cookie) });
      assert.equal(res.status, 403, `Expected 403 for employee on ${restricted}`);
    }

    // PM RLS isolation
    const pmProjects = await api('/api/v1/projects', { headers: authHeaders(sessions.pm.cookie) });
    assert.equal(pmProjects.status, 200);
    const codes = pmProjects.json.data.map((p) => p.code).sort();
    assert.deepEqual(codes, ['PRJ-CORE', 'PRJ-FIN']);

    const pmHours = await api('/api/v1/reports?kind=project_hours', {
      headers: authHeaders(sessions.pm.cookie),
    });
    assert.equal(pmHours.status, 200);
    for (const row of pmHours.json.data) {
      assert.equal(row.label.includes('Unknown'), false);
      assert.equal(row.label.includes('PRJ-AI'), false);
    }

    // Logout clears cookie and immediately revokes JWT in Redis
    const logout = await api('/api/v1/auth/logout', {
      method: 'POST',
      headers: authHeaders(sessions.employee.cookie),
    });
    assert.equal(logout.status, 200);
    assert.equal(logout.json.data.ok, true);
    const clearCookie = logout.headers.get('set-cookie') || '';
    assert.ok(clearCookie.includes('erp_session=;'));

    const afterLogout = await api('/api/v1/me', { headers: authHeaders(sessions.employee.cookie) });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json.error.code, 'SESSION_REVOKED');

    // Global & server-side search respects RLS + unaccent/trgm indexes
    const pmSearch = await api('/api/v1/search?q=PRJ-CORE', {
      headers: authHeaders(sessions.pm.cookie),
    });
    assert.equal(pmSearch.status, 200, pmSearch.text);
    assert.ok(pmSearch.json.data.some((h) => h.entityType === 'project' && h.title.includes('PRJ-CORE')));

    const finInvSearch = await api('/api/v1/invoices?q=INV-2026', {
      headers: authHeaders(sessions.finance.cookie),
    });
    assert.equal(finInvSearch.status, 200, finInvSearch.text);
    assert.ok(finInvSearch.json.data.length >= 1);
  });

  it('instantly revokes active JWT sessions via Redis when Admin deactivates a user', async () => {
    const admin = await loginAs('admin@acme.dev');

    const created = await api('/api/v1/users', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        email: 'revoke.test@acme.dev',
        fullName: 'Revoke Test User',
        role: 'employee',
        departmentId: null,
        position: 'QA Engineer',
        contractType: 'full_time',
        hourlyRateUsd: 65,
        annualLeaveBalance: 12,
        password: 'TempPassword123!',
      }),
    });
    assert.equal(created.status, 201, created.text);
    revokedTestUserId = created.json.data.id;

    const testUser = await loginAs('revoke.test@acme.dev', 'TempPassword123!');
    const beforeDeactivate = await api('/api/v1/me', { headers: authHeaders(testUser.cookie) });
    assert.equal(beforeDeactivate.status, 200);

    // Admin deactivates the user -> Redis revocation key set immediately
    const deactivated = await api(`/api/v1/users/${revokedTestUserId}`, {
      method: 'PATCH',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({ status: 'inactive' }),
    });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.json.data.status, 'inactive');

    // Existing valid JWT must be rejected immediately with 401 SESSION_REVOKED
    const afterDeactivate = await api('/api/v1/me', { headers: authHeaders(testUser.cookie) });
    assert.equal(afterDeactivate.status, 401);
    assert.equal(afterDeactivate.json.error.code, 'SESSION_REVOKED');

    // Reactivate & change role, then re-login immediately (same second!) -> iatMs >= revokedBefore -> 200
    const reactivated = await api(`/api/v1/users/${revokedTestUserId}`, {
      method: 'PATCH',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({ status: 'active', role: 'hr' }),
    });
    assert.equal(reactivated.status, 200);

    const relogin = await loginAs('revoke.test@acme.dev', 'TempPassword123!');
    const reloginMe = await api('/api/v1/me', { headers: authHeaders(relogin.cookie) });
    assert.equal(reloginMe.status, 200, `Expected same-second re-login to succeed: ${reloginMe.text}`);
    assert.equal(reloginMe.json.data.role, 'hr');

    // Change password -> previous cookie revoked immediately (same second!) while new cookie works immediately
    const changed = await api('/api/v1/auth/change-password', {
      method: 'POST',
      headers: authHeaders(relogin.cookie),
      body: JSON.stringify({ currentPassword: 'TempPassword123!', newPassword: 'NewPassword456!' }),
    });
    assert.equal(changed.status, 200, changed.text);
    const newCookie = (changed.headers.get('set-cookie') || '').split(';')[0];

    const oldCookieCheck = await api('/api/v1/me', { headers: authHeaders(relogin.cookie) });
    assert.equal(oldCookieCheck.status, 401);
    assert.equal(oldCookieCheck.json.error.code, 'SESSION_REVOKED');

    const newCookieCheck = await api('/api/v1/me', { headers: authHeaders(newCookie) });
    assert.equal(newCookieCheck.status, 200, newCookieCheck.text);

    // Removed activation bypass route returns 404
    const activateBypass = await api('/api/v1/me/activate', {
      method: 'POST',
      headers: authHeaders(newCookie),
    });
    assert.equal(activateBypass.status, 404);
  });

  it('handles invoice approve (idempotent) -> pay (idempotent) -> credit note reversal & preserves Trial Balance', async () => {
    const admin = await loginAs('admin@acme.dev');
    const finance = await loginAs('finance@acme.dev');

    const invList = await api('/api/v1/invoices?limit=50', { headers: authHeaders(finance.cookie) });
    assert.equal(invList.status, 200);
    const inv002 = invList.json.data.find((i) => i.invoiceNo === 'INV-2026-002');
    assert.ok(inv002, 'Expected seeded INV-2026-002');
    assert.equal(inv002.status, 'submitted');

    // Approve INV-2026-002 (created by Admin -> Finance can approve)
    const approved1 = await api(`/api/v1/invoices/${inv002.id}/approve`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
    });
    assert.equal(approved1.status, 200, approved1.text);
    assert.equal(approved1.json.data.status, 'approved');
    assert.ok(approved1.json.data.journalEntryId);

    // Idempotent re-approve
    const approved2 = await api(`/api/v1/invoices/${inv002.id}/approve`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
    });
    assert.equal(approved2.status, 200);
    assert.equal(approved2.json.data.journalEntryId, approved1.json.data.journalEntryId);

    // Pay INV-2026-002 (Dr Cash / Cr AR)
    const paid1 = await api(`/api/v1/invoices/${inv002.id}/pay`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
    });
    assert.equal(paid1.status, 200, paid1.text);
    assert.equal(paid1.json.data.status, 'paid');
    assert.ok(paid1.json.data.paidAt);
    assert.ok(paid1.json.data.paymentJournalEntryId);

    // Idempotent re-pay
    const paid2 = await api(`/api/v1/invoices/${inv002.id}/pay`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
    });
    assert.equal(paid2.status, 200);
    assert.equal(paid2.json.data.paymentJournalEntryId, paid1.json.data.paymentJournalEntryId);

    // Create a second AR invoice as Admin, approve as Finance, then issue a credit note reversal
    const accts = await api('/api/v1/accounts?limit=50', { headers: authHeaders(admin.cookie) });
    const revAcct = accts.json.data.find((a) => a.type === 'revenue' && a.isActive);
    assert.ok(revAcct);

    const revInv = await api('/api/v1/invoices', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        invoiceNo: 'INV-INT-REV-001',
        direction: 'ar',
        projectId: null,
        offsetAccountId: revAcct.id,
        counterparty: 'Reversal Client LLC',
        issueDate: '2026-12-10',
        dueDate: '2026-12-30',
        totalUsd: 5000,
      }),
    });
    assert.equal(revInv.status, 201, revInv.text);

    const revApproved = await api(`/api/v1/invoices/${revInv.json.data.id}/approve`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
    });
    assert.equal(revApproved.status, 200, revApproved.text);

    const reversed1 = await api(`/api/v1/invoices/${revInv.json.data.id}/credit-note`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
      body: JSON.stringify({ reason: 'Duplicate billing error' }),
    });
    assert.equal(reversed1.status, 200, reversed1.text);
    assert.equal(reversed1.json.data.status, 'reversed');
    assert.ok(reversed1.json.data.reversalJournalEntryId);
    assert.equal(reversed1.json.data.reversalReason, 'Duplicate billing error');

    // Idempotent re-reverse
    const reversed2 = await api(`/api/v1/invoices/${revInv.json.data.id}/credit-note`, {
      method: 'POST',
      headers: authHeaders(finance.cookie),
      body: JSON.stringify({ reason: 'Duplicate billing error' }),
    });
    assert.equal(reversed2.status, 200);
    assert.equal(
      reversed2.json.data.reversalJournalEntryId,
      reversed1.json.data.reversalJournalEntryId,
    );

    // Verify Postgres Trial Balance & Accounting Equation directly
    const client = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
    await client.connect();
    try {
      const tb = await client.query(
        'SELECT sum(debit_usd) AS debit, sum(credit_usd) AS credit FROM public.journal_lines',
      );
      assert.equal(Number(tb.rows[0].debit), Number(tb.rows[0].credit));

      const eq = await client.query(`
        SELECT
          sum(CASE WHEN type = 'asset' THEN balance_usd ELSE 0 END) AS assets,
          sum(CASE WHEN type = 'liability' THEN balance_usd ELSE 0 END) AS liabilities,
          sum(CASE WHEN type = 'equity' THEN balance_usd ELSE 0 END) AS equity,
          sum(CASE WHEN type = 'revenue' THEN balance_usd ELSE 0 END) AS revenue,
          sum(CASE WHEN type = 'expense' THEN balance_usd ELSE 0 END) AS expense
        FROM public.accounts
      `);
      const r = eq.rows[0];
      const lhs = Number(r.assets);
      const rhs = Number(r.liabilities) + Number(r.equity) + Number(r.revenue) - Number(r.expense);
      assert.equal(Number(lhs.toFixed(2)), Number(rhs.toFixed(2)));
    } finally {
      await client.end();
    }
  });

  it('supports draft deletion and rejected item revision + resubmission for timesheets and leave requests', async () => {
    const emp = await loginAs('employee@acme.dev');
    const pm = await loginAs('pm@acme.dev');
    const hr = await loginAs('hr@acme.dev');

    // Pick an active project owned by pm@acme.dev (PRJ-CORE)
    const projects = await api('/api/v1/projects', { headers: authHeaders(pm.cookie) });
    const coreProject = projects.json.data.find((p) => p.code === 'PRJ-CORE');
    assert.ok(coreProject);

    // 1) Timesheet draft delete (future open week: 2027-01-11 Monday)
    const tsDraft = await api('/api/v1/timesheets', {
      method: 'POST',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({
        projectId: coreProject.id,
        weekStart: '2027-01-11',
        hours: 8,
        note: 'Temporary draft to delete',
      }),
    });
    assert.equal(tsDraft.status, 201, tsDraft.text);

    const tsDeleted = await api(`/api/v1/timesheets/${tsDraft.json.data.id}`, {
      method: 'DELETE',
      headers: authHeaders(emp.cookie),
    });
    assert.equal(tsDeleted.status, 200, tsDeleted.text);
    assert.deepEqual(tsDeleted.json.data, { id: tsDraft.json.data.id, deleted: true });

    // 2) Timesheet reject -> edit -> resubmit (future open week: 2027-01-18 Monday)
    const tsForReject = await api('/api/v1/timesheets', {
      method: 'POST',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({
        projectId: coreProject.id,
        weekStart: '2027-01-18',
        hours: 16,
        note: 'Initial entry',
      }),
    });
    assert.equal(tsForReject.status, 201, tsForReject.text);

    const tsSubmitted = await api(`/api/v1/timesheets/${tsForReject.json.data.id}/submit`, {
      method: 'POST',
      headers: authHeaders(emp.cookie),
    });
    assert.equal(tsSubmitted.status, 200);

    const tsRejected = await api(`/api/v1/timesheets/${tsForReject.json.data.id}/reject`, {
      method: 'POST',
      headers: authHeaders(pm.cookie),
      body: JSON.stringify({ reason: 'Please add task details' }),
    });
    assert.equal(tsRejected.status, 200, tsRejected.text);
    assert.equal(tsRejected.json.data.status, 'rejected');
    assert.equal(tsRejected.json.data.rejectionReason, 'Please add task details');

    const tsEdited = await api(`/api/v1/timesheets/${tsForReject.json.data.id}`, {
      method: 'PATCH',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({ hours: 20, note: 'Added sprint task breakdown' }),
    });
    assert.equal(tsEdited.status, 200, tsEdited.text);
    assert.equal(tsEdited.json.data.status, 'draft');
    assert.equal(tsEdited.json.data.hours, 20);
    assert.equal(tsEdited.json.data.rejectionReason, null);

    const tsResubmitted = await api(`/api/v1/timesheets/${tsForReject.json.data.id}/submit`, {
      method: 'POST',
      headers: authHeaders(emp.cookie),
    });
    assert.equal(tsResubmitted.status, 200, tsResubmitted.text);
    assert.equal(tsResubmitted.json.data.status, 'submitted');
    assert.equal(tsResubmitted.json.data.rejectionReason, null);

    // 3) Leave request draft delete (2027-01-12 Tuesday)
    const leaveDraft = await api('/api/v1/leave-requests', {
      method: 'POST',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({
        leaveType: 'annual',
        startDate: '2027-01-12',
        endDate: '2027-01-12',
        days: 1,
        reason: 'Draft leave to delete',
      }),
    });
    assert.equal(leaveDraft.status, 201, leaveDraft.text);

    const leaveDeleted = await api(`/api/v1/leave-requests/${leaveDraft.json.data.id}`, {
      method: 'DELETE',
      headers: authHeaders(emp.cookie),
    });
    assert.equal(leaveDeleted.status, 200, leaveDeleted.text);
    assert.deepEqual(leaveDeleted.json.data, { id: leaveDraft.json.data.id, deleted: true });

    // 4) Leave request reject -> edit -> resubmit (2027-01-14 Thursday)
    const leaveForReject = await api('/api/v1/leave-requests', {
      method: 'POST',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({
        leaveType: 'annual',
        startDate: '2027-01-14',
        endDate: '2027-01-14',
        days: 1,
        reason: 'Personal errand',
      }),
    });
    assert.equal(leaveForReject.status, 201, leaveForReject.text);

    const leaveSubmitted = await api(`/api/v1/leave-requests/${leaveForReject.json.data.id}/submit`, {
      method: 'POST',
      headers: authHeaders(emp.cookie),
    });
    assert.equal(leaveSubmitted.status, 200);

    const leaveRejected = await api(`/api/v1/leave-requests/${leaveForReject.json.data.id}/reject`, {
      method: 'POST',
      headers: authHeaders(hr.cookie),
      body: JSON.stringify({ reason: 'Half day only please' }),
    });
    assert.equal(leaveRejected.status, 200, leaveRejected.text);
    assert.equal(leaveRejected.json.data.status, 'rejected');

    const leaveEdited = await api(`/api/v1/leave-requests/${leaveForReject.json.data.id}`, {
      method: 'PATCH',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({ days: 0.5, reason: 'Half day errand' }),
    });
    assert.equal(leaveEdited.status, 200, leaveEdited.text);
    assert.equal(leaveEdited.json.data.status, 'draft');
    assert.equal(leaveEdited.json.data.days, 0.5);
    assert.equal(leaveEdited.json.data.rejectionReason, null);

    const leaveResubmitted = await api(
      `/api/v1/leave-requests/${leaveForReject.json.data.id}/submit`,
      {
        method: 'POST',
        headers: authHeaders(emp.cookie),
      },
    );
    assert.equal(leaveResubmitted.status, 200, leaveResubmitted.text);
    assert.equal(leaveResubmitted.json.data.status, 'submitted');
    assert.equal(leaveResubmitted.json.data.rejectionReason, null);

    // 5) Admin is blocked from deleting an approved leave request (protects annual leave balance)
    const admin = await loginAs('admin@acme.dev');
    const leaveApproved = await api(
      `/api/v1/leave-requests/${leaveForReject.json.data.id}/approve`,
      {
        method: 'POST',
        headers: authHeaders(hr.cookie),
      },
    );
    assert.equal(leaveApproved.status, 200, leaveApproved.text);

    const adminDeleteApproved = await api(
      `/api/v1/leave-requests/${leaveForReject.json.data.id}`,
      {
        method: 'DELETE',
        headers: authHeaders(admin.cookie),
      },
    );
    assert.equal(adminDeleteApproved.status, 409);
    assert.equal(adminDeleteApproved.json.error.code, 'INVALID_STATUS');
  });

  it('records immutable audit_logs readable only by Admin and enforced by PostgreSQL trigger', async () => {
    const admin = await loginAs('admin@acme.dev');
    const emp = await loginAs('employee@acme.dev');

    const empDenied = await api('/api/v1/audit-logs', { headers: authHeaders(emp.cookie) });
    assert.equal(empDenied.status, 403);

    const allLogs = await api('/api/v1/audit-logs?limit=50', {
      headers: authHeaders(admin.cookie),
    });
    assert.equal(allLogs.status, 200, allLogs.text);
    assert.ok(allLogs.json.data.length >= 10);

    const actions = new Set(allLogs.json.data.map((l) => l.action));
    for (const expectedAction of [
      'auth.login',
      'user.create',
      'user.update',
      'invoice.approve',
      'invoice.pay',
      'invoice.credit_note',
      'timesheet.delete',
      'timesheet.reject',
      'leave.delete',
      'leave.reject',
    ]) {
      assert.ok(actions.has(expectedAction), `Expected audit log action ${expectedAction}`);
    }

    // Filter query + verify idempotent repeat pay did not create duplicate audit log
    const filtered = await api('/api/v1/audit-logs?entityType=invoice&action=invoice.pay', {
      headers: authHeaders(admin.cookie),
    });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.json.data.length, 1);
    for (const row of filtered.json.data) {
      assert.equal(row.entityType, 'invoice');
      assert.equal(row.action, 'invoice.pay');
    }

    // PostgreSQL immutability trigger rejects UPDATE and DELETE on public.audit_logs
    const sampleId = allLogs.json.data[0].id;
    const client = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
    await client.connect();
    try {
      await assert.rejects(
        () => client.query("UPDATE public.audit_logs SET action = 'tampered' WHERE id = $1", [sampleId]),
        (err) => err.code === 'P0001' && err.hint === 'AUDIT_LOG_IMMUTABLE',
      );
      await assert.rejects(
        () => client.query('DELETE FROM public.audit_logs WHERE id = $1', [sampleId]),
        (err) => err.code === 'P0001' && err.hint === 'AUDIT_LOG_IMMUTABLE',
      );
    } finally {
      await client.end();
    }
  });

  it('enforces RLS & RBAC on Project Kanban tasks (/api/v1/tasks) and task global search', async () => {
    const admin = await loginAs('admin@acme.dev');
    const pm = await loginAs('pm@acme.dev');
    const emp = await loginAs('employee@acme.dev');

    const adminProjects = await api('/api/v1/projects?limit=50', { headers: authHeaders(admin.cookie) });
    const coreProject = adminProjects.json.data.find((p) => p.code === 'PRJ-CORE');
    const aiProject = adminProjects.json.data.find((p) => p.code === 'PRJ-AI');
    assert.ok(coreProject && aiProject);

    // PM cannot create task on another PM's project (PRJ-AI owned by Admin)
    const pmForbidden = await api('/api/v1/tasks', {
      method: 'POST',
      headers: authHeaders(pm.cookie),
      body: JSON.stringify({
        projectId: aiProject.id,
        title: 'Unauthorized task',
      }),
    });
    assert.equal(pmForbidden.status, 403);

    // PM creates task on own project (PRJ-CORE) assigned to employee
    const created = await api('/api/v1/tasks', {
      method: 'POST',
      headers: authHeaders(pm.cookie),
      body: JSON.stringify({
        projectId: coreProject.id,
        title: 'Integration Kanban Card',
        priority: 'high',
        assigneeId: emp.user.id,
        dueDate: '2026-12-30',
      }),
    });
    assert.equal(created.status, 201, created.text);
    const taskId = created.json.data.id;

    // Employee sees own assigned task, can move status, but cannot edit title
    const empTasks = await api('/api/v1/tasks?limit=50', { headers: authHeaders(emp.cookie) });
    assert.equal(empTasks.status, 200);
    assert.ok(empTasks.json.data.some((t) => t.id === taskId));
    assert.ok(empTasks.json.data.every((t) => t.assigneeId === emp.user.id));

    const empEditTitle = await api(`/api/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({ title: 'Hacked title' }),
    });
    assert.equal(empEditTitle.status, 403);

    const empMove = await api(`/api/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: authHeaders(emp.cookie),
      body: JSON.stringify({ status: 'in_progress' }),
    });
    assert.equal(empMove.status, 200, empMove.text);
    assert.equal(empMove.json.data.status, 'in_progress');

    // Global search returns task hit for PM
    const pmTaskSearch = await api('/api/v1/search?q=Integration%20Kanban', {
      headers: authHeaders(pm.cookie),
    });
    assert.equal(pmTaskSearch.status, 200, pmTaskSearch.text);
    assert.ok(pmTaskSearch.json.data.some((h) => h.entityType === 'task' && h.id === taskId));

    // PM deletes the test task
    const deleted = await api(`/api/v1/tasks/${taskId}`, {
      method: 'DELETE',
      headers: authHeaders(pm.cookie),
    });
    assert.equal(deleted.status, 200, deleted.text);
    assert.deepEqual(deleted.json.data, { id: taskId, deleted: true });
  });

  it('PSA billing: atomic invoice generation, double-bill block, PM scope, locked-timesheet guard, and credit-note unbilling', async () => {
    const pm = await loginAs('pm@acme.dev');
    const fin = await loginAs('finance@acme.dev');
    const admin = await loginAs('admin@acme.dev');
    const emp = await loginAs('employee@acme.dev');

    const projRes = await api('/api/v1/projects?limit=50', { headers: authHeaders(admin.cookie) });
    assert.equal(projRes.status, 200);
    const finProject = projRes.json.data.find((p) => p.code === 'PRJ-FIN');
    const aiProject = projRes.json.data.find((p) => p.code === 'PRJ-AI');
    assert.ok(finProject && aiProject);
    assert.equal(finProject.billingRateUsd, 150);

    // PM cannot generate invoice for another PM's project
    const pmForbidden = await api(`/api/v1/projects/${aiProject.id}/generate-invoice`, {
      method: 'POST',
      headers: authHeaders(pm.cookie),
      body: JSON.stringify({
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
      }),
    });
    assert.equal(pmForbidden.status, 403, pmForbidden.text);

    // PM generates invoice on PRJ-FIN WITHOUT offsetAccountId (auto-picks revenue account)
    const idemKey = 'psa-bill-test-key-001';
    const generated = await api(`/api/v1/projects/${finProject.id}/generate-invoice`, {
      method: 'POST',
      headers: { ...authHeaders(pm.cookie), 'Idempotency-Key': idemKey },
      body: JSON.stringify({
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
      }),
    });
    assert.equal(generated.status, 201, generated.text);
    assert.equal(generated.json.data.billedTimesheetCount, 2);
    assert.equal(generated.json.data.billedHours, 74.5);
    assert.equal(generated.json.data.totalUsd, 11175);
    const generatedInvId = generated.json.data.invoice.id;

    // Idempotent replay with same Idempotency-Key returns 201 + replayed header
    const replayed = await api(`/api/v1/projects/${finProject.id}/generate-invoice`, {
      method: 'POST',
      headers: { ...authHeaders(pm.cookie), 'Idempotency-Key': idemKey },
      body: JSON.stringify({
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
      }),
    });
    assert.equal(replayed.status, 201, replayed.text);
    assert.equal(replayed.headers.get('idempotency-replayed'), 'true');
    assert.equal(replayed.json.data.invoice.id, generatedInvId);

    // Second billing attempt without idempotency key cannot double-bill
    const doubleBill = await api(`/api/v1/projects/${finProject.id}/generate-invoice`, {
      method: 'POST',
      headers: authHeaders(pm.cookie),
      body: JSON.stringify({
        issueDate: '2026-12-11',
        dueDate: '2027-01-10',
      }),
    });
    assert.equal(doubleBill.status, 409, doubleBill.text);
    assert.equal(doubleBill.json.error.code, 'NO_BILLABLE_TIMESHEETS');

    // Timesheet-billed submitted invoice rejects mutations to totalUsd, direction, or projectId (409)
    for (const badPatch of [
      { totalUsd: 999 },
      { direction: 'ap' },
      { projectId: null },
    ]) {
      const blockedPatch = await api(`/api/v1/invoices/${generatedInvId}`, {
        method: 'PATCH',
        headers: authHeaders(fin.cookie),
        body: JSON.stringify(badPatch),
      });
      assert.equal(blockedPatch.status, 409, blockedPatch.text);
      assert.equal(blockedPatch.json.error.code, 'TIMESHEET_BILLED_INVOICE');
    }

    // Safe metadata edit (dueDate) on a timesheet-billed submitted invoice still succeeds (200)
    const allowedPatch = await api(`/api/v1/invoices/${generatedInvId}`, {
      method: 'PATCH',
      headers: authHeaders(fin.cookie),
      body: JSON.stringify({ dueDate: '2027-01-15' }),
    });
    assert.equal(allowedPatch.status, 200, allowedPatch.text);
    assert.equal(allowedPatch.json.data.dueDate, '2027-01-15');

    // Employee cannot see billing profitability endpoint
    const empProf = await api('/api/v1/reports/project-profitability', {
      headers: authHeaders(emp.cookie),
    });
    assert.equal(empProf.status, 403);

    // Finance approves the generated invoice -> billed revenue rises by $11,175
    const beforeProf = await api('/api/v1/reports/project-profitability', {
      headers: authHeaders(pm.cookie),
    });
    assert.equal(beforeProf.status, 200, beforeProf.text);
    assert.ok(beforeProf.json.data.rows.every((r) => r.code !== 'PRJ-AI'));
    const finRowBefore = beforeProf.json.data.rows.find((r) => r.code === 'PRJ-FIN');
    assert.equal(finRowBefore.unbilledHours, 0);
    assert.equal(finRowBefore.pendingRevenueUsd, 11175);

    const approvedInv = await api(`/api/v1/invoices/${generatedInvId}/approve`, {
      method: 'POST',
      headers: authHeaders(fin.cookie),
    });
    assert.equal(approvedInv.status, 200, approvedInv.text);
    assert.equal(approvedInv.json.data.status, 'approved');

    const afterApproveProf = await api('/api/v1/reports/project-profitability', {
      headers: authHeaders(pm.cookie),
    });
    const finRowApproved = afterApproveProf.json.data.rows.find((r) => r.code === 'PRJ-FIN');
    assert.equal(finRowApproved.billedRevenueUsd, finRowBefore.billedRevenueUsd + 11175);

    // Finance reverses the invoice via credit note -> timesheets become unbilled again!
    const reversedInv = await api(`/api/v1/invoices/${generatedInvId}/credit-note`, {
      method: 'POST',
      headers: authHeaders(fin.cookie),
      body: JSON.stringify({ reason: 'Client requested revised billing split' }),
    });
    assert.equal(reversedInv.status, 200, reversedInv.text);
    assert.equal(reversedInv.json.data.status, 'reversed');

    const afterReverseProf = await api('/api/v1/reports/project-profitability', {
      method: 'GET',
      headers: authHeaders(pm.cookie),
    });
    const finRowReversed = afterReverseProf.json.data.rows.find((r) => r.code === 'PRJ-FIN');
    assert.equal(finRowReversed.unbilledHours, 74.5);

    // Concurrent double-billing race on freshly unbilled timesheets: exactly one wins (201), one fails (409)
    const raceTs = Date.now();
    const [raceA, raceB] = await Promise.all([
      api(`/api/v1/projects/${finProject.id}/generate-invoice`, {
        method: 'POST',
        headers: authHeaders(pm.cookie),
        body: JSON.stringify({
          invoiceNo: `INV-RACE-A-${raceTs}`,
          issueDate: '2026-12-12',
          dueDate: '2027-01-12',
        }),
      }),
      api(`/api/v1/projects/${finProject.id}/generate-invoice`, {
        method: 'POST',
        headers: authHeaders(pm.cookie),
        body: JSON.stringify({
          invoiceNo: `INV-RACE-B-${raceTs}`,
          issueDate: '2026-12-12',
          dueDate: '2027-01-12',
        }),
      }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(raceStatuses, [201, 409], `race statuses: ${raceA.text} | ${raceB.text}`);
    const raceWinner = raceA.status === 201 ? raceA : raceB;
    const raceLoser = raceA.status === 201 ? raceB : raceA;
    assert.equal(raceLoser.json.error.code, 'NO_BILLABLE_TIMESHEETS');

    // Approve then credit-note the winning race invoice to restore unbilled state cleanly
    const raceApprove = await api(`/api/v1/invoices/${raceWinner.json.data.invoice.id}/approve`, {
      method: 'POST',
      headers: authHeaders(fin.cookie),
    });
    assert.equal(raceApprove.status, 200, raceApprove.text);
    const raceReverse = await api(`/api/v1/invoices/${raceWinner.json.data.invoice.id}/credit-note`, {
      method: 'POST',
      headers: authHeaders(fin.cookie),
      body: JSON.stringify({ reason: 'Cleanup after concurrency race test' }),
    });
    assert.equal(raceReverse.status, 200, raceReverse.text);
  });

  it('Dynamic RBAC: executive read-only access, custom role creation, live Redis permission revocation, and system-role guards', async () => {
    const admin = await loginAs('admin@acme.dev');
    const exec = await loginAs('executive@acme.dev');

    // Executive reads across modules (200)
    for (const path of [
      '/api/v1/dashboard',
      '/api/v1/reports',
      '/api/v1/reports/aging',
      '/api/v1/reports/utilization',
      '/api/v1/reports/project-profitability',
      '/api/v1/projects?limit=20',
      '/api/v1/invoices?limit=20',
      '/api/v1/journal-entries?limit=20',
      '/api/v1/audit-logs?limit=10',
    ]) {
      const res = await api(path, { headers: authHeaders(exec.cookie) });
      assert.equal(res.status, 200, `Executive GET ${path} failed: ${res.text}`);
    }

    // Executive is blocked from mutations (403)
    const execCreateInv = await api('/api/v1/invoices', {
      method: 'POST',
      headers: authHeaders(exec.cookie),
      body: JSON.stringify({
        invoiceNo: 'INV-EXEC-BLOCK',
        direction: 'ar',
        projectId: null,
        offsetAccountId: '00000000-0000-4000-8000-000000000001',
        counterparty: 'Blocked',
        issueDate: '2026-12-10',
        dueDate: '2026-12-20',
        totalUsd: 100,
      }),
    });
    assert.equal(execCreateInv.status, 403);

    const execInvite = await api('/api/v1/users', {
      method: 'POST',
      headers: authHeaders(exec.cookie),
      body: JSON.stringify({
        email: 'nope@acme.dev',
        fullName: 'Nope',
        role: 'employee',
        departmentId: null,
        position: null,
      }),
    });
    assert.equal(execInvite.status, 403);

    // System role & admin permission protections (409)
    const lockAdmin = await api('/api/v1/roles/admin', {
      method: 'PATCH',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({ permissions: ['admin:users'] }),
    });
    assert.equal(lockAdmin.status, 409);
    assert.equal(lockAdmin.json.error.code, 'SYSTEM_ROLE_PROTECTED');

    const delSys = await api('/api/v1/roles/pm', {
      method: 'DELETE',
      headers: authHeaders(admin.cookie),
    });
    assert.equal(delSys.status, 409);
    assert.equal(delSys.json.error.code, 'SYSTEM_ROLE_PROTECTED');

    // Admin creates custom role `junior_accountant` (read/write invoices, NO approve)
    const createRole = await api('/api/v1/roles', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        slug: 'junior_accountant',
        name: 'Junior Accountant',
        description: 'Creates draft invoices only',
        permissions: [
          'master_data:accounts:read',
          'finance:invoices:read',
          'finance:invoices:write',
        ],
      }),
    });
    assert.equal(createRole.status, 201, createRole.text);

    // Admin creates active user with custom role
    const jrEmail = `jr.acct.${Date.now()}@acme.dev`;
    const jrPass = 'Password123!';
    const createJr = await api('/api/v1/users', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        email: jrEmail,
        fullName: 'Junior Acct Test',
        role: 'junior_accountant',
        departmentId: null,
        position: 'Junior Accountant',
        password: jrPass,
      }),
    });
    assert.equal(createJr.status, 201, createJr.text);
    const jrId = createJr.json.data.id;

    // Cannot delete role while user is assigned (409 ROLE_IN_USE)
    const delInUse = await api('/api/v1/roles/junior_accountant', {
      method: 'DELETE',
      headers: authHeaders(admin.cookie),
    });
    assert.equal(delInUse.status, 409);
    assert.equal(delInUse.json.error.code, 'ROLE_IN_USE');

    const jr = await loginAs(jrEmail, jrPass);
    assert.deepEqual(jr.user.permissions, [
      'finance:invoices:read',
      'finance:invoices:write',
      'master_data:accounts:read',
    ]);

    const accountsRes = await api('/api/v1/accounts?limit=20', {
      headers: authHeaders(jr.cookie),
    });
    assert.equal(accountsRes.status, 200);
    const revAccount = accountsRes.json.data.find((a) => a.type === 'revenue');
    assert.ok(revAccount);

    // Junior accountant CAN create invoice (201), CANNOT approve (403)
    const jrInv = await api('/api/v1/invoices', {
      method: 'POST',
      headers: authHeaders(jr.cookie),
      body: JSON.stringify({
        invoiceNo: `INV-JR-${Date.now()}`,
        direction: 'ar',
        projectId: null,
        offsetAccountId: revAccount.id,
        counterparty: 'Test Client LLC',
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
        totalUsd: 500,
      }),
    });
    assert.equal(jrInv.status, 201, jrInv.text);

    const jrApprove = await api(`/api/v1/invoices/${jrInv.json.data.id}/approve`, {
      method: 'POST',
      headers: authHeaders(jr.cookie),
    });
    assert.equal(jrApprove.status, 403);

    // Admin revokes `finance:invoices:write` -> Redis invalidation takes effect on SAME session!
    const revokeWrite = await api('/api/v1/roles/junior_accountant', {
      method: 'PATCH',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        permissions: ['master_data:accounts:read', 'finance:invoices:read'],
      }),
    });
    assert.equal(revokeWrite.status, 200, revokeWrite.text);

    const jrBlocked = await api('/api/v1/invoices', {
      method: 'POST',
      headers: authHeaders(jr.cookie),
      body: JSON.stringify({
        invoiceNo: `INV-JR-BLOCK-${Date.now()}`,
        direction: 'ar',
        projectId: null,
        offsetAccountId: revAccount.id,
        counterparty: 'Blocked After Revoke',
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
        totalUsd: 250,
      }),
    });
    assert.equal(jrBlocked.status, 403);

    // Reassign user to employee & delete custom role (200)
    const reassign = await api(`/api/v1/users/${jrId}`, {
      method: 'PATCH',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({ role: 'employee' }),
    });
    assert.equal(reassign.status, 200);

    const delOk = await api('/api/v1/roles/junior_accountant', {
      method: 'DELETE',
      headers: authHeaders(admin.cookie),
    });
    assert.equal(delOk.status, 200, delOk.text);

    // Custom `reports:finance`-only role receives non-zero Dashboard, P&L, Aging, and full Profitability (#2)
    const finAnalystSlug = 'fin_analyst_test';
    const createAnalystRole = await api('/api/v1/roles', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        slug: finAnalystSlug,
        name: 'Financial Analyst Test',
        description: 'BI reporting only',
        permissions: ['reports:dashboard', 'reports:finance'],
      }),
    });
    assert.equal(createAnalystRole.status, 201, createAnalystRole.text);

    const faEmail = `fin.analyst.${Date.now()}@acme.dev`;
    const faPass = 'Password123!';
    const createFa = await api('/api/v1/users', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        email: faEmail,
        fullName: 'Fin Analyst Test',
        role: finAnalystSlug,
        departmentId: null,
        position: 'Financial Analyst',
        password: faPass,
      }),
    });
    assert.equal(createFa.status, 201, createFa.text);
    const faId = createFa.json.data.id;

    const fa = await loginAs(faEmail, faPass);
    const faDash = await api('/api/v1/dashboard', { headers: authHeaders(fa.cookie) });
    assert.equal(faDash.status, 200, faDash.text);
    assert.ok(faDash.json.data.finance.cashUsd > 0, `expected cashUsd > 0: ${faDash.text}`);

    const faPnl = await api('/api/v1/reports?kind=pnl', { headers: authHeaders(fa.cookie) });
    assert.equal(faPnl.status, 200, faPnl.text);
    assert.ok(faPnl.json.data.length > 0, 'expected non-empty P&L rows');

    const faAging = await api('/api/v1/reports/aging', { headers: authHeaders(fa.cookie) });
    assert.equal(faAging.status, 200, faAging.text);
    assert.ok(faAging.json.data.ar.total.count > 0, 'expected AR aging count > 0');

    const faProf = await api('/api/v1/reports/project-profitability', {
      headers: authHeaders(fa.cookie),
    });
    assert.equal(faProf.status, 200, faProf.text);
    assert.ok(faProf.json.data.rows.length >= 2, `expected >= 2 projects: ${faProf.text}`);

    // Custom super-admin role can self-approve its own invoice in rpc_approve_invoice (#4)
    const superAdminSlug = 'super_admin_test';
    const createSuperRole = await api('/api/v1/roles', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        slug: superAdminSlug,
        name: 'Custom Super Admin',
        description: 'Dynamic admin role test',
        permissions: [
          'admin:users',
          'admin:roles',
          'master_data:accounts:read',
          'finance:invoices:read',
          'finance:invoices:write',
          'finance:invoices:approve',
        ],
      }),
    });
    assert.equal(createSuperRole.status, 201, createSuperRole.text);

    const saEmail = `super.admin.${Date.now()}@acme.dev`;
    const saPass = 'Password123!';
    const createSa = await api('/api/v1/users', {
      method: 'POST',
      headers: authHeaders(admin.cookie),
      body: JSON.stringify({
        email: saEmail,
        fullName: 'Custom Super Admin',
        role: superAdminSlug,
        departmentId: null,
        position: 'VP Operations',
        password: saPass,
      }),
    });
    assert.equal(createSa.status, 201, createSa.text);
    const saId = createSa.json.data.id;

    const sa = await loginAs(saEmail, saPass);
    const saInv = await api('/api/v1/invoices', {
      method: 'POST',
      headers: authHeaders(sa.cookie),
      body: JSON.stringify({
        invoiceNo: `INV-SA-${Date.now()}`,
        direction: 'ar',
        projectId: null,
        offsetAccountId: revAccount.id,
        counterparty: 'Self Approval Test Client',
        issueDate: '2026-12-10',
        dueDate: '2027-01-09',
        totalUsd: 100,
      }),
    });
    assert.equal(saInv.status, 201, saInv.text);

    const saApprove = await api(`/api/v1/invoices/${saInv.json.data.id}/approve`, {
      method: 'POST',
      headers: authHeaders(sa.cookie),
    });
    assert.equal(saApprove.status, 200, saApprove.text);
    assert.equal(saApprove.json.data.status, 'approved');

    // Reverse self-approved test invoice & clean up temporary roles/users
    const saReverse = await api(`/api/v1/invoices/${saInv.json.data.id}/credit-note`, {
      method: 'POST',
      headers: authHeaders(sa.cookie),
      body: JSON.stringify({ reason: 'Cleanup after custom admin self-approval test' }),
    });
    assert.equal(saReverse.status, 200, saReverse.text);

    for (const [uid, slug] of [
      [faId, finAnalystSlug],
      [saId, superAdminSlug],
    ]) {
      const rUser = await api(`/api/v1/users/${uid}`, {
        method: 'PATCH',
        headers: authHeaders(admin.cookie),
        body: JSON.stringify({ role: 'employee', status: 'inactive' }),
      });
      assert.equal(rUser.status, 200, rUser.text);
      const dRole = await api(`/api/v1/roles/${slug}`, {
        method: 'DELETE',
        headers: authHeaders(admin.cookie),
      });
      assert.equal(dRole.status, 200, dRole.text);
    }
  });
});
