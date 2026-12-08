import { query } from './db';
import { toIso } from './auth';
import { serializePhoto } from './reports';

export const OBJECTION_SELECT = `SELECT ob.*, c.name AS citizen_name, rv.name AS reviewer_name, rv.role AS reviewer_role,
    r.report_number, r.title AS report_title, r.status AS report_status, r.department_id AS report_department_id
  FROM report_objections ob
  JOIN users c ON c.id = ob.citizen_id
  JOIN reports r ON r.id = ob.report_id
  LEFT JOIN users rv ON rv.id = ob.reviewed_by`;

export async function serializeObjections(rows) {
  const ids = rows.map((r) => r.id);
  const photos = ids.length
    ? await query('SELECT * FROM report_photos WHERE objection_id IN (?) AND deleted_at IS NULL ORDER BY created_at', [ids])
    : [];
  return rows.map((o) => ({
    id: o.id,
    report: { id: o.report_id, report_number: o.report_number, title: o.report_title, status: o.report_status },
    citizen: { id: o.citizen_id, name: o.citizen_name },
    reason: o.reason,
    description: o.description,
    photos: photos.filter((p) => p.objection_id === o.id).map(serializePhoto),
    status: o.status,
    decision: o.decision,
    decision_reason: o.decision_reason,
    reviewed_by: o.reviewed_by ? { id: o.reviewed_by, name: o.reviewer_name, role: o.reviewer_role } : null,
    created_at: toIso(o.created_at),
    reviewed_at: toIso(o.reviewed_at),
  }));
}
