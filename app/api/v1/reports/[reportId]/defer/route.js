import { handle, ok, readJson, ApiError, clientIp } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { findAccessibleReport, getReportRow, serializeDetail } from '@/lib/server/reports';
import { lockReport, recordTransition, NOW, text, parseYear } from '@/lib/server/workflow';

/**
 * POST /reports/{id}/defer (admin) — returned → deferred.
 * Alasan dan estimasi tindak lanjut wajib. Laporan tidak ditolak/dihapus dan dapat diaktifkan kembali.
 */
export const POST = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const report = await findAccessibleReport(admin, params.reportId);
  const b = await readJson(req);
  const reason = text(b.reason, 1000);
  const notes = text(b.notes, 1000);
  if (!reason) throw new ApiError(422, 'DEFERRED_REASON_REQUIRED', 'Alasan penundaan wajib diisi', { reason: ['Alasan penundaan wajib diisi.'] });
  const year = parseYear(b.expected_follow_up_year, 'expected_follow_up_year', true);

  await transaction(async (conn) => {
    await lockReport(conn, report, ['returned'], 'deferred');
    await recordTransition(conn, {
      report, from: 'returned', to: 'deferred', actor: admin, reason, notes,
      sets: { deferred_reason: reason, expected_follow_up_year: year, deferred_by: admin.id, deferred_at: NOW },
      action: 'report.deferred', meta: { reason, expected_follow_up_year: year }, ip: clientIp(req),
      notice: { year },
    });
  });
  return ok(await serializeDetail(await getReportRow(report.id), admin), 'Laporan ditetapkan sebagai ditunda');
});
