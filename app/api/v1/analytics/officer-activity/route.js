import { handle, ok, Errors, isUuid } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';

export const GET = handle(async (req) => {
  await requireUser(req, ['admin']);
  const sp = new URL(req.url).searchParams;
  const cond = [];
  const params = [];
  for (const [k, suffix, op] of [['date_from', 'T00:00:00+07:00', '>='], ['date_to', 'T23:59:59.999+07:00', '<=']]) {
    const v = sp.get(k);
    if (!v) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Errors.validation({ [k]: ['Format tanggal YYYY-MM-DD.'] });
    cond.push(`r.created_at ${op} ?`);
    params.push(new Date(`${v}${suffix}`));
  }
  const extra = cond.length ? `AND ${cond.join(' AND ')}` : '';
  const dept = sp.get('department_id');
  if (dept && !isUuid(dept)) throw Errors.validation({ department_id: ['department_id tidak valid.'] });
  const rows = await query(
    `SELECT u.id, u.name, u.role, d.id AS department_id, d.name AS department_name,
       COUNT(r.id) AS assigned,
       COALESCE(SUM(r.status = 'in_progress'), 0) AS in_progress,
       COALESCE(SUM(r.status = 'pending_verification'), 0) AS pending_verification,
       COALESCE(SUM(r.status = 'resolved'), 0) AS resolved,
       AVG(CASE WHEN r.status = 'resolved' THEN TIMESTAMPDIFF(MINUTE,
         (SELECT MAX(h.changed_at) FROM status_histories h WHERE h.report_id = r.id AND h.to_status = 'in_progress'),
         (SELECT MAX(h.changed_at) FROM status_histories h WHERE h.report_id = r.id AND h.to_status = 'resolved')) END) AS avg_minutes
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     LEFT JOIN reports r ON r.assigned_officer_id = u.id AND r.deleted_at IS NULL ${extra}
     WHERE u.role = 'officer' AND u.deleted_at IS NULL ${dept ? 'AND u.department_id = ?' : ''}
     GROUP BY u.id, u.name, u.role, d.id, d.name ORDER BY resolved DESC, assigned DESC`,
    dept ? [...params, dept] : params
  );
  return ok(rows.map((r) => ({
    officer: { id: r.id, name: r.name, role: r.role },
    department: r.department_id ? { id: r.department_id, name: r.department_name } : null,
    assigned: Number(r.assigned),
    in_progress: Number(r.in_progress),
    pending_verification: Number(r.pending_verification),
    resolved: Number(r.resolved),
    avg_resolution_hours: r.avg_minutes == null ? null : Math.round((Number(r.avg_minutes) / 60) * 10) / 10,
  })));
});
