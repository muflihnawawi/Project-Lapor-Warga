import { handle, ok, readJson, Errors, ApiError, clientIp } from '@/lib/server/http';
import { query, queryOne, transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify } from '@/lib/server/events';
import { getReportRow, serializeDetail } from '@/lib/server/reports';
import { listSubmissions } from '@/lib/server/resolutions';
import { lockReport, recordTransition, NOW, text } from '@/lib/server/workflow';

const notAllowed = () => new ApiError(403, 'RESOLUTION_REVIEW_NOT_ALLOWED', 'Aktor bukan Admin Dinas pemilik laporan');

/**
 * POST /reports/{id}/resolution-review (department_admin dari dinas pemilik laporan)
 * decision=approve → resolved; decision=return (notes wajib) → in_progress.
 */
export const POST = handle(async (req, { params }) => {
  const user = await requireUser(req);
  const report = await getReportRow(params.reportId);
  if (!report) throw Errors.notFound('Laporan tidak ditemukan');
  if (user.role !== 'department_admin') {
    if (user.role === 'admin') throw notAllowed();
    throw Errors.notFound('Laporan tidak ditemukan');
  }
  if (report.department_id !== user.department_id) throw Errors.notFound('Laporan tidak ditemukan');

  const b = await readJson(req);
  const decision = b.decision;
  const notes = text(b.notes);
  if (!['approve', 'return'].includes(decision)) throw Errors.validation({ decision: ['decision harus approve atau return.'] });
  if (decision === 'return' && !notes) throw Errors.validation({ notes: ['Catatan perbaikan wajib diisi saat mengembalikan pekerjaan.'] });
  const to = decision === 'approve' ? 'resolved' : 'in_progress';

  await transaction(async (conn) => {
    const locked = await lockReport(conn, report, ['pending_verification'], to);
    if (locked.department_id !== user.department_id) throw notAllowed();
    const sub = await queryOne(
      'SELECT id FROM resolution_submissions WHERE report_id = ? AND decision IS NULL ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE',
      [report.id], conn
    );
    if (sub) {
      await query('UPDATE resolution_submissions SET reviewed_by = ?, decision = ?, review_notes = ?, reviewed_at = ? WHERE id = ?',
        [user.id, decision, notes, new Date(), sub.id], conn);
    }
    await recordTransition(conn, {
      report, from: 'pending_verification', to, actor: user,
      notes: notes || (decision === 'approve' ? 'Hasil pekerjaan disahkan oleh Admin Dinas.' : null),
      sets: decision === 'approve' ? { resolved_at: NOW } : {},
      action: decision === 'approve' ? 'report.resolution_approved' : 'report.resolution_returned',
      meta: { submission_id: sub?.id }, ip: clientIp(req),
      notifyCitizen: decision === 'approve',
    });
    if (locked.assigned_officer_id) {
      await notify(conn, locked.assigned_officer_id,
        decision === 'approve' ? 'report_resolved' : 'resolution_returned',
        decision === 'approve' ? 'Hasil pekerjaan disahkan' : 'Hasil pekerjaan perlu diperbaiki',
        decision === 'approve'
          ? `Hasil pekerjaan laporan ${report.report_number} disahkan. Laporan selesai.`
          : `Hasil pekerjaan laporan ${report.report_number} dikembalikan. Catatan: ${notes}`,
        report);
    }
  });
  return ok({
    report: await serializeDetail(await getReportRow(report.id), user),
    submissions: await listSubmissions(report.id),
  }, decision === 'approve' ? 'Laporan disahkan selesai' : 'Pekerjaan dikembalikan ke petugas');
});
