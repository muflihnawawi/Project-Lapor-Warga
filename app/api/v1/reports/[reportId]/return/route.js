import { handle, ok, readJson, Errors, ApiError, clientIp } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify, notifyRole } from '@/lib/server/events';
import { findAccessibleReport, getReportRow, serializeDetail } from '@/lib/server/reports';
import { lockReport, recordTransition, closeAssignments, NOW, text, parseYear } from '@/lib/server/workflow';

const RETURNABLE = ['assigned_to_department', 'assigned_to_officer'];

/**
 * POST /reports/{id}/return (department_admin)
 * Dinas mengembalikan laporan ke Admin utama (mis. anggaran belum tersedia). `reason` wajib.
 */
export const POST = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin']);
  const report = await findAccessibleReport(user, params.reportId);
  const b = await readJson(req);
  const reason = text(b.reason, 1000);
  const notes = text(b.notes, 1000);
  if (!reason || reason.length < 5) throw Errors.validation({ reason: ['Alasan pengembalian wajib diisi (minimal 5 karakter).'] });
  const year = parseYear(b.expected_follow_up_year);
  if (!RETURNABLE.includes(report.status)) {
    throw new ApiError(409, 'REPORT_RETURN_NOT_ALLOWED', 'Pengembalian tidak diizinkan pada status saat ini');
  }

  await transaction(async (conn) => {
    const locked = await lockReport(conn, report, null, 'returned');
    if (!RETURNABLE.includes(locked.status)) {
      throw new ApiError(409, 'REPORT_RETURN_NOT_ALLOWED', 'Pengembalian tidak diizinkan pada status saat ini');
    }
    if (locked.department_id !== user.department_id) throw Errors.departmentScope();
    await closeAssignments(conn, report.id, 'officer');
    await recordTransition(conn, {
      report, from: locked.status, to: 'returned', actor: user, reason, notes,
      sets: { return_reason: reason, returned_at: NOW, assigned_officer_id: null, expected_follow_up_year: year },
      action: 'report.returned', meta: { reason, expected_follow_up_year: year }, ip: clientIp(req),
    });
    await notifyRole(conn, 'admin', null, 'report_returned', 'Laporan dikembalikan dinas',
      `Laporan ${report.report_number} dikembalikan oleh ${user.department_name || 'dinas'}. Alasan: ${reason}`, report);
    if (locked.assigned_officer_id) {
      await notify(conn, locked.assigned_officer_id, 'status_changed', 'Penugasan dibatalkan',
        `Laporan ${report.report_number} dikembalikan dinas ke admin. Penugasan Anda berakhir.`, report);
    }
  });
  return ok(await serializeDetail(await getReportRow(report.id), user), 'Laporan dikembalikan ke admin');
});
