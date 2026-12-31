import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../dist/common/http/errors.js';
import { ProjectTasksService } from '../dist/modules/projects/project-tasks.service.js';
import { SearchService } from '../dist/modules/search/search.service.js';

const USER_ADMIN = { id: '11111111-1111-4111-8111-111111111100', email: 'admin@erp.test', role: 'admin', status: 'active' };
const USER_EMP = { id: '11111111-1111-4111-8111-111111111101', email: 'emp@erp.test', role: 'employee', status: 'active' };
const USER_OTHER_EMP = { id: '11111111-1111-4111-8111-111111111109', email: 'emp2@erp.test', role: 'employee', status: 'active' };
const USER_PM = { id: '11111111-1111-4111-8111-111111111102', email: 'pm@erp.test', role: 'pm', status: 'active' };
const USER_OTHER_PM = { id: '11111111-1111-4111-8111-111111111103', email: 'pm2@erp.test', role: 'pm', status: 'active' };

const PROJECT_1 = '22222222-2222-4222-8222-222222222201';
const TASK_1 = '33333333-3333-4333-8333-333333333301';

function makeTaskRow(overrides = {}) {
  return {
    id: TASK_1,
    project_id: PROJECT_1,
    title: 'Implement Kanban board',
    description: 'Drag and drop columns',
    status: 'todo',
    priority: 'high',
    assignee_id: USER_EMP.id,
    due_date: '2026-12-31',
    position: 1,
    created_by: USER_PM.id,
    created_at: '2026-12-29T10:00:00.000000Z',
    updated_at: '2026-12-29T10:00:00.000000Z',
    ...overrides,
  };
}

function createStubDeps({ userQuery, adminQuery } = {}) {
  const auditEntries = [];
  let bumped = 0;

  const db = {
    async withUserTransaction(_userId, fn) {
      return fn({
        async query(sql, params) {
          if (userQuery) return userQuery(sql, params);
          return { rows: [] };
        },
      });
    },
    async adminQuery(sql, params) {
      if (adminQuery) return adminQuery(sql, params);
      if (sql.includes('FROM public.projects WHERE id = ANY')) {
        return { rows: [{ id: PROJECT_1, code: 'PRJ-KANBAN' }] };
      }
      if (sql.includes('FROM public.profiles WHERE id = ANY')) {
        return { rows: [{ id: USER_EMP.id, full_name: 'Alice Dev' }] };
      }
      return { rows: [] };
    },
  };

  const audit = {
    entries: auditEntries,
    async record(entry) {
      auditEntries.push(entry);
    },
  };

  const redis = {
    get bumps() {
      return bumped;
    },
    async bumpReportsVersion() {
      bumped += 1;
    },
    async getReportsVersion() {
      return '1';
    },
    async getJson() {
      return null;
    },
    async setJson() {},
  };

  return { db, audit, redis };
}

test('listTasks enforces employee scoping and applies projectId, status, and q filters', async () => {
  const captured = [];
  const { db, audit, redis } = createStubDeps({
    userQuery(sql, params) {
      captured.push({ sql, params });
      return { rows: [makeTaskRow()] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  const result = await service.listTasks(USER_EMP, {
    limit: 20,
    projectId: PROJECT_1,
    status: 'todo',
    q: 'Kanban',
  });

  assert.equal(captured.length, 1);
  assert.match(captured[0].sql, /FROM public\.project_tasks t/);
  assert.match(captured[0].sql, /t\.assignee_id = \$1/);
  assert.match(captured[0].sql, /t\.project_id = \$2/);
  assert.match(captured[0].sql, /t\.status = \$3/);
  assert.match(captured[0].sql, /immutable_unaccent\(lower\(t\.title \|\| ' ' \|\| coalesce\(t\.description, ''\) \|\| ' ' \|\| t\.status \|\| ' ' \|\| t\.priority\)\)/);
  assert.deepEqual(captured[0].params, [USER_EMP.id, PROJECT_1, 'todo', '%Kanban%', 21]);

  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].projectCode, 'PRJ-KANBAN');
  assert.equal(result.data[0].assigneeName, 'Alice Dev');
  assert.equal(result.data[0].position, 1);
});

test('listTasks scopes PM to owned projects or self-assigned tasks and supports assigneeId filter', async () => {
  const captured = [];
  const { db, audit, redis } = createStubDeps({
    userQuery(sql, params) {
      captured.push({ sql, params });
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  await service.listTasks(USER_PM, { limit: 10, assigneeId: USER_EMP.id });

  assert.equal(captured.length, 1);
  assert.match(
    captured[0].sql,
    /\(t\.assignee_id = \$1 OR EXISTS \(SELECT 1 FROM public\.projects p WHERE p\.id = t\.project_id AND p\.pm_id = \$1\)\)/,
  );
  assert.match(captured[0].sql, /t\.assignee_id = \$2/);
  assert.deepEqual(captured[0].params, [USER_PM.id, USER_EMP.id, 11]);
});

test('createTask rejects PM creating a task on another PM project with 403 FORBIDDEN', async () => {
  let txCalled = false;
  const { db, audit, redis } = createStubDeps({
    userQuery() {
      txCalled = true;
      return { rows: [] };
    },
    adminQuery(sql) {
      if (sql.includes('SELECT id, pm_id FROM public.projects')) {
        return { rows: [{ id: PROJECT_1, pm_id: USER_OTHER_PM.id }] };
      }
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  await assert.rejects(
    () =>
      service.createTask(USER_PM, {
        projectId: PROJECT_1,
        title: 'Unauthorized task',
        description: null,
        status: 'todo',
        priority: 'medium',
        assigneeId: null,
        dueDate: null,
        position: 0,
      }),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), HttpStatus.FORBIDDEN);
      assert.equal(err.code, 'FORBIDDEN');
      return true;
    },
  );
  assert.equal(txCalled, false);
  assert.equal(redis.bumps, 0);
  assert.equal(audit.entries.length, 0);
});

test('createTask inserts task for owning PM, bumps reports version, and audits', async () => {
  const insertedParams = [];
  const { db, audit, redis } = createStubDeps({
    userQuery(sql, params) {
      if (sql.includes('INSERT INTO public.project_tasks')) {
        insertedParams.push(params);
        return { rows: [makeTaskRow()] };
      }
      return { rows: [] };
    },
    adminQuery(sql) {
      if (sql.includes('SELECT id, pm_id FROM public.projects')) {
        return { rows: [{ id: PROJECT_1, pm_id: USER_PM.id }] };
      }
      if (sql.includes('FROM public.projects WHERE id = ANY')) {
        return { rows: [{ id: PROJECT_1, code: 'PRJ-KANBAN' }] };
      }
      if (sql.includes('FROM public.profiles WHERE id = ANY')) {
        return { rows: [{ id: USER_EMP.id, full_name: 'Alice Dev' }] };
      }
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  const created = await service.createTask(USER_PM, {
    projectId: PROJECT_1,
    title: 'Implement Kanban board',
    description: 'Drag and drop columns',
    status: 'todo',
    priority: 'high',
    assigneeId: USER_EMP.id,
    dueDate: '2026-12-31',
    position: 1,
  });

  assert.equal(created.id, TASK_1);
  assert.equal(created.projectCode, 'PRJ-KANBAN');
  assert.equal(created.assigneeName, 'Alice Dev');
  assert.equal(insertedParams[0][8], USER_PM.id);
  assert.equal(redis.bumps, 1);
  assert.equal(audit.entries.length, 1);
  assert.equal(audit.entries[0].action, 'task.create');
  assert.equal(audit.entries[0].entityType, 'project_task');
});

test('updateTask rejects employee editing title or assigneeId with 403 FORBIDDEN', async () => {
  let txCalled = false;
  const { db, audit, redis } = createStubDeps({
    userQuery() {
      txCalled = true;
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  for (const forbiddenInput of [
    { title: 'Renamed by employee' },
    { assigneeId: USER_OTHER_EMP.id },
    { assigneeId: null },
    { status: 'in_progress', priority: 'urgent' },
    { description: 'Edited' },
    { dueDate: '2027-01-01' },
  ]) {
    await assert.rejects(
      () => service.updateTask(USER_EMP, TASK_1, forbiddenInput),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), HttpStatus.FORBIDDEN);
        assert.equal(err.code, 'FORBIDDEN');
        return true;
      },
    );
  }
  assert.equal(txCalled, false);
  assert.equal(redis.bumps, 0);
});

test('updateTask allows employee to move assigned task status and position', async () => {
  const queries = [];
  const beforeRow = makeTaskRow({ status: 'todo', position: 0 });
  const afterRow = makeTaskRow({ status: 'in_progress', position: 2 });
  const { db, audit, redis } = createStubDeps({
    userQuery(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('FOR UPDATE')) return { rows: [beforeRow] };
      if (sql.includes('UPDATE public.project_tasks')) return { rows: [afterRow] };
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  const updated = await service.updateTask(USER_EMP, TASK_1, {
    status: 'in_progress',
    position: 2,
  });

  assert.equal(updated.status, 'in_progress');
  assert.equal(updated.position, 2);
  assert.equal(updated.projectCode, 'PRJ-KANBAN');
  assert.equal(queries.length, 2);
  assert.match(queries[0].sql, /FOR UPDATE/);
  assert.match(queries[1].sql, /updated_at = now\(\)/);
  assert.match(queries[1].sql, /AND assignee_id = \$/);
  assert.equal(redis.bumps, 1);
  assert.equal(audit.entries.length, 1);
  assert.equal(audit.entries[0].action, 'task.update');
});

test('updateTask lets a PM assigned to another PM project move status, but blocks editing title', async () => {
  const beforeRow = makeTaskRow({ assignee_id: USER_OTHER_PM.id, status: 'todo', position: 0 });
  const afterRow = makeTaskRow({ assignee_id: USER_OTHER_PM.id, status: 'review', position: 1 });
  const { db, audit, redis } = createStubDeps({
    userQuery(sql) {
      if (sql.includes('FOR UPDATE')) return { rows: [beforeRow] };
      if (sql.includes('SELECT id FROM public.projects')) return { rows: [] };
      if (sql.includes('UPDATE public.project_tasks')) return { rows: [afterRow] };
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  await assert.rejects(
    () => service.updateTask(USER_OTHER_PM, TASK_1, { title: 'Unauthorized rename' }),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), HttpStatus.FORBIDDEN);
      return true;
    },
  );

  const moved = await service.updateTask(USER_OTHER_PM, TASK_1, {
    status: 'review',
    position: 1,
  });
  assert.equal(moved.status, 'review');
  assert.equal(moved.position, 1);
  assert.equal(redis.bumps, 1);
});

test('deleteTask throws 404 NOT_FOUND when task does not exist', async () => {
  const { db, audit, redis } = createStubDeps({
    userQuery() {
      return { rows: [] };
    },
  });
  const service = new ProjectTasksService(db, audit, redis);

  await assert.rejects(
    () => service.deleteTask(USER_ADMIN, TASK_1),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), HttpStatus.NOT_FOUND);
      assert.equal(err.code, 'NOT_FOUND');
      return true;
    },
  );
  assert.equal(redis.bumps, 0);
  assert.equal(audit.entries.length, 0);
});

test('SearchService indexes project_tasks for both employee and PM with proper scoping and hrefs', async () => {
  const empQueries = [];
  const empDeps = createStubDeps({
    userQuery(sql, params) {
      empQueries.push({ sql, params });
      if (sql.includes('FROM public.project_tasks')) {
        return { rows: [{ id: TASK_1, title: 'Fix OAuth bug', status: 'in_progress', priority: 'high', due_date: '2026-12-31' }] };
      }
      return { rows: [] };
    },
    adminQuery() {
      return { rows: [] };
    },
  });
  const empSearch = new SearchService(empDeps.db, empDeps.redis);
  const empHits = await empSearch.search(USER_EMP, { q: 'OAuth', limit: 5 });

  assert.equal(empHits.length, 1);
  assert.equal(empHits[0].entityType, 'task');
  assert.equal(empHits[0].href, '/my-workspace?q=Fix%20OAuth%20bug');
  const empTaskSql = empQueries.find((q) => q.sql.includes('FROM public.project_tasks'));
  assert.ok(empTaskSql);
  assert.match(empTaskSql.sql, /WHERE assignee_id = \$3/);

  const pmQueries = [];
  const pmDeps = createStubDeps({
    userQuery(sql, params) {
      pmQueries.push({ sql, params });
      if (sql.includes('FROM public.project_tasks')) {
        return { rows: [{ id: TASK_1, title: 'Ship Kanban', status: 'review', priority: 'urgent', project_code: 'PRJ-KANBAN' }] };
      }
      return { rows: [] };
    },
  });
  const pmSearch = new SearchService(pmDeps.db, pmDeps.redis);
  const pmHits = await pmSearch.search(USER_PM, { q: 'Kanban', limit: 5 });

  assert.equal(pmHits.length, 1);
  assert.equal(pmHits[0].entityType, 'task');
  assert.equal(pmHits[0].href, '/projects?tab=kanban&q=Ship%20Kanban');
  const pmTaskSql = pmQueries.find((q) => q.sql.includes('FROM public.project_tasks'));
  assert.ok(pmTaskSql);
  assert.match(pmTaskSql.sql, /t\.assignee_id = \$3 OR p\.pm_id = \$3/);
});
