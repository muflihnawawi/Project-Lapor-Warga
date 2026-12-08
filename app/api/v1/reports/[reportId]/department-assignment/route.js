import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query, transaction, uuid } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify, notifyRole, audit } from '@/lib/server/events';
import { findAccessibleReport } from '@/lib/server/reports';
import { findDepartment } from '@/lib/server/departments';
import { serializeAssignment } from '@/lib/server/assignments';
import { lockReport, recordTransition, closeAssignments, text } from '@/lib/server/workflow';
import { publishReport } from '@/lib/server/realtime';

/**
 * POST /reports/{id}/department-assignment (admin)
 * - verified → assigned_to_department: menyalurkan laporan ke satu dinas tujuan.
 * - assigned_to_department (dinas belum menunjuk petugas): mengalihkan ke dinas lain, `reason` wajib.
 */
export const POST = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const report = await findAccessibleReport(admin, params.reportId);
  const b = await readJson(req);
  const notes = text(b.notes, 1000);
  const reason = text(b.reason, 1000);
  if (!b.department_id) throw Errors.validation({ department_id: ['Dinas tujuan wajib dipilih.'] });
  const dept = await findDepartment(b.department_id);
  if (!dept.is_active) throw Errors.departmentInactive();

  const id = uuid();
  await transaction(async (conn) => {
    const locked = await lockReport(conn, report, ['verified', 'assigned_to_department'], 'assigned_to_department');
    const ip = clientIp(req);
    if (locked.status === 'verified') {
      await query(
        `INSERT INTO report_assignments (id, report_id, department_id, officer_id, assignment_type, assigned_by, notes, is_current, assigned_at)
         VALUES (?,?,?,NULL,'department',?,?,1,?)`,
        [id, report.id, dept.id, admin.id, notes, new Date()], conn
      );
      await recordTransition(conn, {
        report, from: 'verified', to: 'assigned_to_department', actor: admin, notes: notes || `Disalurkan ke ${dept.name}.`,
        sets: { department_id: dept.id, assigned_officer_id: null }, action: 'report.department_assigned',
        meta: { department_id: dept.id }, ip, notice: { departmentName: dept.name },
      });
    } else {
      if (!reason || reason.length < 5) throw Errors.validation({ reason: ['Alasan pengalihan dinas wajib diisi (minimal 5 karakter).'] });
      if (locked.department_id === dept.id) throw Errors.conflict('ASSIGNMENT_NOT_ALLOWED', 'Dinas tujuan sama dengan dinas saat ini');
      await closeAssignments(conn, report.id);
      await query(
        `INSERT INTO report_assignments (id, report_id, department_id, officer_id, assignment_type, assigned_by, notes, reason, is_current, assigned_at)
         VALUES (?,?,?,NULL,'department',?,?,?,1,?)`,
        [id, report.id, dept.id, admin.id, notes, reason, new Date()], conn
      );
      await query('UPDATE reports SET department_id = ?, assigned_officer_id = NULL, updated_at = ? WHERE id = ?', [dept.id, new Date(), report.id], conn);
      publishReport(conn, locked);
      await audit(conn, admin.id, 'report.department_reassigned', 'report', report.id,
        { from_department_id: locked.department_id, to_department_id: dept.id, reason }, ip);
      await notify(conn, report.user_id, 'report_assigned_department', 'Dinas tujuan diperbarui',
        `Laporan ${report.report_number} dialihkan ke ${dept.name}.`, report);
    }
    await notifyRole(conn, 'department_admin', dept.id, 'report_assigned_department', 'Laporan baru untuk dinas Anda',
      `Laporan ${report.report_number}: ${report.title} disalurkan ke ${dept.name}. Silakan tunjuk petugas.`, report);
  });
  return ok(await serializeAssignment(id), 'Laporan berhasil disalurkan ke dinas', 201);
});
