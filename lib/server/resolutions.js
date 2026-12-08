import { query } from './db';
import { toIso } from './auth';
import { serializePhoto } from './reports';

export async function listSubmissions(reportId, onlyId) {
  const rows = await query(
    `SELECT s.*, o.name AS officer_name, rv.name AS reviewer_name, rv.role AS reviewer_role
     FROM resolution_submissions s JOIN users o ON o.id = s.officer_id LEFT JOIN users rv ON rv.id = s.reviewed_by
     WHERE s.report_id = ? ${onlyId ? 'AND s.id = ?' : ''} ORDER BY s.submitted_at DESC`,
    onlyId ? [reportId, onlyId] : [reportId]
  );
  const ids = rows.map((r) => r.id);
  const photos = ids.length
    ? await query('SELECT * FROM report_photos WHERE resolution_submission_id IN (?) AND deleted_at IS NULL ORDER BY created_at', [ids])
    : [];
  return rows.map((s) => ({
    id: s.id,
    report_id: s.report_id,
    officer: { id: s.officer_id, name: s.officer_name, role: 'officer' },
    description: s.description,
    photos: photos.filter((p) => p.resolution_submission_id === s.id).map(serializePhoto),
    submitted_at: toIso(s.submitted_at),
    decision: s.decision,
    review_notes: s.review_notes,
    reviewed_by: s.reviewed_by ? { id: s.reviewed_by, name: s.reviewer_name, role: s.reviewer_role } : null,
    reviewed_at: toIso(s.reviewed_at),
  }));
}
