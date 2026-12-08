import { query } from './db';
import { toIso } from './auth';

const SELECT = `SELECT a.*, o.name AS officer_name, o.role AS officer_role, b.name AS by_name, b.role AS by_role,
    d.name AS department_name, d.code AS department_code
  FROM report_assignments a
  LEFT JOIN users o ON o.id = a.officer_id
  LEFT JOIN departments d ON d.id = a.department_id
  JOIN users b ON b.id = a.assigned_by`;

const serialize = (a) => ({
  id: a.id,
  report_id: a.report_id,
  assignment_type: a.assignment_type,
  department: a.department_id ? { id: a.department_id, code: a.department_code, name: a.department_name } : null,
  officer: a.officer_id ? { id: a.officer_id, name: a.officer_name, role: a.officer_role } : null,
  assigned_by: { id: a.assigned_by, name: a.by_name, role: a.by_role },
  notes: a.notes,
  reason: a.reason,
  is_current: !!a.is_current,
  assigned_at: toIso(a.assigned_at),
});

export async function serializeAssignment(id) {
  const [a] = await query(`${SELECT} WHERE a.id = ?`, [id]);
  return serialize(a);
}

export async function assignmentHistory(reportId) {
  const rows = await query(`${SELECT} WHERE a.report_id = ? ORDER BY a.assigned_at DESC`, [reportId]);
  return rows.map(serialize);
}
