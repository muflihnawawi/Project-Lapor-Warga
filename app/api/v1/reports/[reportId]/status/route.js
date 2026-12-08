import { handle, ok, readJson, readForm, Errors, clientIp } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { getFiles } from '@/lib/server/upload';
import { findAccessibleReport, STATUSES, TRANSITIONS } from '@/lib/server/reports';
import { getHistory } from '@/lib/server/history';
import { lockReport, recordTransition, invalidTransition, closeAssignments, text } from '@/lib/server/workflow';

/**
 * PATCH /reports/{id}/status — transisi sederhana (API v1.2 §3):
 *   submitted → under_review, under_review → verified | rejected, returned → under_review | verified (admin)
 *   assigned_to_officer → in_progress (petugas yang ditugaskan)
 * Transisi lain wajib melalui endpoint khusus (penyaluran, penugasan, return, defer, resolution, keberatan).
 */
export const PATCH = handle(async (req, { params }) => {
  const user = await requireUser(req);
  if (user.role === 'citizen') throw Errors.forbiddenRole('Masyarakat tidak dapat mengubah status laporan');
  const report = await findAccessibleReport(user, params.reportId);

  let body;
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await readForm(req);
    if (getFiles(form).length) {
      throw Errors.validation({ photos: ['Bukti penyelesaian dikirim melalui POST /reports/{id}/resolution-submissions.'] });
    }
    body = { status: form.get('status'), notes: form.get('notes'), reason: form.get('reason') };
  } else {
    body = await readJson(req);
  }
  const to = body.status;
  const notes = text(body.notes);
  const reason = text(body.reason);
  if (!STATUSES.includes(to)) throw Errors.validation({ status: ['Status tidak valid.'] });

  const from = report.status;
  const rule = TRANSITIONS[from]?.[to];
  if (!rule) throw invalidTransition(from, to);
  if (user.role !== rule.role) throw Errors.forbiddenRole('Role Anda tidak berwenang melakukan perubahan status ini');
  if (!rule.patch) throw invalidTransition(from, to);
  if (to === 'in_progress' && report.assigned_officer_id !== user.id) {
    throw Errors.forbiddenOwnership('Hanya petugas yang ditugaskan yang dapat memulai penanganan');
  }
  if (to === 'rejected' && !reason) throw Errors.validation({ reason: ['Alasan penolakan wajib diisi.'] });

  const { historyId } = await transaction(async (conn) => {
    const locked = await lockReport(conn, report, [from], to);
    if (user.role === 'officer' && locked.assigned_officer_id !== user.id) throw Errors.notFound('Laporan tidak ditemukan');
    const sets = {};
    if (to === 'rejected') sets.rejection_reason = reason;
    if (from === 'returned') {
      // Admin mengevaluasi ulang laporan yang dikembalikan dinas: penyaluran sebelumnya ditutup.
      sets.department_id = null;
      sets.assigned_officer_id = null;
      await closeAssignments(conn, report.id);
    }
    return recordTransition(conn, {
      report, from, to, actor: user, notes, reason: to === 'rejected' ? reason : null, sets, ip: clientIp(req),
    });
  });
  const [entry] = await getHistory(report.id, historyId);
  return ok({ report_id: report.id, ...entry }, 'Status laporan berhasil diperbarui');
});
