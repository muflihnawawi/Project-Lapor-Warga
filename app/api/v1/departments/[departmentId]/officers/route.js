import { handle, ok } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser, serializeUser, USER_SELECT } from '@/lib/server/auth';
import { findDepartment, assertDepartmentScope } from '@/lib/server/departments';
import { officerWorkload } from '@/lib/server/officers';

/** GET /departments/{id}/officers (department_admin dinas tsb., admin) — opsional ?is_active=true */
export const GET = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin', 'admin']);
  const d = await findDepartment(params.departmentId);
  assertDepartmentScope(user, d.id);
  const onlyActive = new URL(req.url).searchParams.get('is_active') === 'true';
  const rows = await query(
    `${USER_SELECT} WHERE u.department_id = ? AND u.role = 'officer' AND u.deleted_at IS NULL ${onlyActive ? 'AND u.is_active = 1' : ''}
     ORDER BY u.is_active DESC, u.name`,
    [d.id]
  );
  const load = await officerWorkload(rows.map((r) => r.id));
  return ok(rows.map((u) => ({ ...serializeUser(u), active_assignments: load[u.id] || 0 })));
});
