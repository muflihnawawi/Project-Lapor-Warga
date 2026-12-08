import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { findAccessibleReport, getReportRow, serializeDetail } from '@/lib/server/reports';
import { lockReport, recordTransition, closeAssignments, text } from '@/lib/server/workflow';

/**
 * POST /reports/{id}/reactivate (admin) — deferred → under_review | verified.
 * Riwayat penundaan tetap tersimpan di status_history; penyaluran lama ditutup agar dapat disalurkan ulang.
 */
export const POST = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const report = await findAccessibleReport(admin, params.reportId);
  const b = await readJson(req);
  const to = b.to_status || b.status || 'verified';
  if (!['under_review', 'verified'].includes(to)) {
    throw Errors.validation({ to_status: ['Status tujuan harus under_review atau verified.'] });
  }
  const notes = text(b.notes, 1000);

  await transaction(async (conn) => {
    await lockReport(conn, report, ['deferred'], to);
    await closeAssignments(conn, report.id);
    await recordTransition(conn, {
      report, from: 'deferred', to, actor: admin, notes: notes || 'Laporan diaktifkan kembali untuk ditinjau/disalurkan ulang.',
      sets: { department_id: null, assigned_officer_id: null }, action: 'report.reactivated', meta: {}, ip: clientIp(req),
    });
  });
  return ok(await serializeDetail(await getReportRow(report.id), admin), 'Laporan diaktifkan kembali');
});
