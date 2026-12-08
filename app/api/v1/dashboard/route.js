import { handle, ok } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { REPORT_SELECT, STATUSES, IN_PROCESS, serializeSummary, scopeWhere } from '@/lib/server/reports';

async function countByStatus(where, params) {
  const rows = await query(
    `SELECT status, COUNT(*) AS total FROM reports r WHERE r.deleted_at IS NULL ${where ? `AND ${where}` : ''} GROUP BY status`,
    params
  );
  const map = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of rows) map[r.status] = Number(r.total);
  return map;
}

const sum = (c, list) => list.reduce((a, s) => a + c[s], 0);
const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);

const recent = async (where, params, order = 'r.created_at DESC') =>
  (await query(`${REPORT_SELECT} ${where ? `AND ${where}` : ''} ORDER BY ${order} LIMIT 5`, params)).map(serializeSummary);

export const GET = handle(async (req) => {
  const user = await requireUser(req);
  const [scope, params] = scopeWhere(user);
  const c = await countByStatus(scope, params);

  if (user.role === 'citizen') {
    return ok({
      role: 'citizen',
      total_reports: total(c),
      in_process: sum(c, ['submitted', 'under_review', 'verified', 'returned', ...IN_PROCESS]),
      deferred: c.deferred,
      resolved: c.resolved,
      rejected: c.rejected,
      recent_reports: await recent(scope, params),
    });
  }

  if (user.role === 'officer') {
    return ok({
      role: 'officer',
      total_assigned: total(c),
      not_yet_handled: c.assigned_to_officer,
      in_progress: c.in_progress,
      waiting_verification: c.pending_verification,
      resolved: c.resolved,
      latest_reports: await recent(scope, params, 'r.updated_at DESC'),
    });
  }

  if (user.role === 'department_admin') {
    const [{ n: officers }] = await query(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'officer' AND is_active = 1 AND deleted_at IS NULL AND department_id = ?",
      [user.department_id || '-']
    );
    return ok({
      role: 'department_admin',
      department: user.department_id ? { id: user.department_id, code: user.department_code, name: user.department_name } : null,
      total_reports: total(c),
      incoming: c.assigned_to_department,
      assigned: c.assigned_to_officer,
      in_progress: c.in_progress,
      pending_verification: c.pending_verification,
      resolved: c.resolved,
      returned: c.returned + c.deferred,
      active_officers: Number(officers),
      by_status: STATUSES.map((s) => ({ status: s, total: c[s] })).filter((s) => s.total > 0),
      latest_reports: await recent(`${scope} AND r.status IN ('assigned_to_department','pending_verification')`, params, 'r.updated_at DESC'),
    });
  }

  const byCat = await query(
    `SELECT c.id, c.name, COUNT(r.id) AS total FROM categories c
     LEFT JOIN reports r ON r.category_id = c.id AND r.deleted_at IS NULL
     GROUP BY c.id, c.name ORDER BY total DESC, c.name`
  );
  const byDept = await query(
    `SELECT d.id, d.code, d.name, COUNT(r.id) AS total, COALESCE(SUM(r.status = 'resolved'), 0) AS resolved,
            COALESCE(SUM(r.status IN ('assigned_to_department','assigned_to_officer','in_progress','pending_verification')), 0) AS active
     FROM departments d LEFT JOIN reports r ON r.department_id = d.id AND r.deleted_at IS NULL
     WHERE d.is_active = 1 GROUP BY d.id, d.code, d.name ORDER BY total DESC, d.name`
  );
  const [{ n: objections }] = await query(
    "SELECT COUNT(*) AS n FROM report_objections WHERE status IN ('pending','clarification_requested')"
  );
  return ok({
    role: 'admin',
    total_reports: total(c),
    waiting_verification: c.submitted + c.under_review,
    ready_to_distribute: c.verified,
    in_process: sum(c, IN_PROCESS),
    returned: c.returned,
    deferred: c.deferred,
    resolved: c.resolved,
    rejected: c.rejected,
    open_objections: Number(objections),
    by_category: byCat.map((r) => ({ category: { id: r.id, name: r.name }, total: Number(r.total) })),
    by_department: byDept.map((r) => ({
      department: { id: r.id, code: r.code, name: r.name }, total: Number(r.total), active: Number(r.active), resolved: Number(r.resolved),
    })),
    by_status: STATUSES.map((s) => ({ status: s, total: c[s] })),
    latest_reports: await recent(null, []),
  });
});
