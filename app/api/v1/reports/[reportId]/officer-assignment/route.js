import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query, transaction, uuid } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify, audit } from '@/lib/server/events';
import { findAccessibleReport } from '@/lib/server/reports';
import { findOfficerForDepartment, findDepartment } from '@/lib/server/departments';
import { serializeAssignment } from '@/lib/server/assignments';
import { lockReport, recordTransition, closeAssignments, text } from '@/lib/server/workflow';
import { publishReport } from '@/lib/server/realtime';

/**
 * POST /reports/{id}/officer-assignment (department_admin)
 * - assigned_to_department → assigned_to_officer: menugaskan petugas aktif dari dinas yang sama.
 * - assigned_to_officer / in_progress: mengganti petugas, `reason` wajib dan tercatat di riwayat penugasan.
 * Dinas pemanggil selalu diambil dari sesi, bukan dari body request.
 */
export const POST = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin']);
  const report = await findAccessibleReport(user, params.reportId);
  const dept = await findDepartment(user.department_id);
  if (!dept.is_active) throw Errors.departmentInactive();
  const b = await readJson(req);
  const notes = text(b.notes, 1000);
  const reason = text(b.reason, 1000);
  const officer = await findOfficerForDepartment(b.officer_id, user.department_id);

  const id = uuid();
  await transaction(async (conn) => {
    const locked = await lockReport(conn, report, ['assigned_to_department', 'assigned_to_officer', 'in_progress'], 'assigned_to_officer');
    if (locked.department_id !== user.department_id) throw Errors.departmentScope();
    const now = new Date();
    const ip = clientIp(req);
    const reassign = locked.status !== 'assigned_to_department';
    if (reassign) {
      if (!reason || reason.length < 5) throw Errors.validation({ reason: ['Alasan penggantian petugas wajib diisi (minimal 5 karakter).'] });
      if (locked.assigned_officer_id === officer.id) throw Errors.conflict('ASSIGNMENT_NOT_ALLOWED', 'Petugas pengganti sama dengan petugas saat ini');
      await closeAssignments(conn, report.id, 'officer');
    }
    await query(
      `INSERT INTO report_assignments (id, report_id, department_id, officer_id, assignment_type, assigned_by, notes, reason, is_current, assigned_at)
       VALUES (?,?,?,?,'officer',?,?,?,1,?)`,
      [id, report.id, user.department_id, officer.id, user.id, notes, reassign ? reason : null, now], conn
    );
    if (reassign) {
      await query('UPDATE reports SET assigned_officer_id = ?, updated_at = ? WHERE id = ?', [officer.id, now, report.id], conn);
      publishReport(conn, locked);
      await audit(conn, user.id, 'report.officer_reassigned', 'report', report.id,
        { from_officer_id: locked.assigned_officer_id, to_officer_id: officer.id, reason }, ip);
      if (locked.assigned_officer_id) {
        await notify(conn, locked.assigned_officer_id, 'status_changed', 'Penugasan dialihkan',
          `Penugasan laporan ${report.report_number} dialihkan ke petugas lain.`, report);
      }
    } else {
      await recordTransition(conn, {
        report, from: 'assigned_to_department', to: 'assigned_to_officer', actor: user,
        notes: notes || `Ditugaskan kepada ${officer.name}.`, sets: { assigned_officer_id: officer.id },
        action: 'report.officer_assigned', meta: { officer_id: officer.id }, ip,
      });
    }
    await notify(conn, officer.id, 'report_assigned', 'Tugas baru untuk Anda',
      `Anda ditugaskan menangani laporan ${report.report_number}: ${report.title}.`, report);
  });
  return ok(await serializeAssignment(id), 'Petugas berhasil ditugaskan', 201);
});
