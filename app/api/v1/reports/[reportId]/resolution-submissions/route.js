import { handle, ok, readForm, Errors, ApiError, clientIp } from '@/lib/server/http';
import { query, transaction, uuid } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify, notifyRole } from '@/lib/server/events';
import { getFiles, readPhotos, savePhotos, removeFiles } from '@/lib/server/upload';
import { findAccessibleReport } from '@/lib/server/reports';
import { listSubmissions } from '@/lib/server/resolutions';
import { lockReport, recordTransition, text } from '@/lib/server/workflow';

/** GET: riwayat pengajuan hasil pekerjaan (semua pihak yang berhak melihat laporan). */
export const GET = handle(async (req, { params }) => {
  const user = await requireUser(req);
  const report = await findAccessibleReport(user, params.reportId);
  return ok(await listSubmissions(report.id));
});

/**
 * POST /reports/{id}/resolution-submissions (officer; multipart/form-data)
 * in_progress → pending_verification. Petugas tidak dapat menetapkan resolved secara langsung.
 */
export const POST = handle(async (req, { params }) => {
  const officer = await requireUser(req, ['officer']);
  const report = await findAccessibleReport(officer, params.reportId);
  const form = await readForm(req);
  const description = text(form.get('description'), 2000);
  if (!description) throw Errors.validation({ description: ['Deskripsi hasil pekerjaan wajib diisi.'] });
  const files = getFiles(form);
  if (!files.length) {
    throw new ApiError(422, 'RESOLUTION_EVIDENCE_REQUIRED', 'Bukti penyelesaian wajib dilampirkan',
      { photos: ['Minimal satu foto bukti penyelesaian wajib dilampirkan.'] });
  }
  const photos = await readPhotos(files, { min: 1 });
  if (report.status !== 'in_progress') {
    throw new ApiError(422, 'INVALID_STATUS_TRANSITION', `Status tidak dapat diubah dari ${report.status} ke pending_verification`);
  }

  const saved = await savePhotos(photos, report.id, 'resolution');
  const id = uuid();
  try {
    await transaction(async (conn) => {
      const locked = await lockReport(conn, report, ['in_progress'], 'pending_verification');
      if (locked.assigned_officer_id !== officer.id) throw Errors.forbiddenOwnership('Hanya petugas yang ditugaskan yang dapat mengirim bukti penyelesaian');
      const historyId = uuid();
      const now = new Date();
      await query(
        'INSERT INTO resolution_submissions (id, report_id, officer_id, description, status_history_id, submitted_at) VALUES (?,?,?,?,?,?)',
        [id, report.id, officer.id, description, historyId, now], conn
      );
      for (const s of saved) {
        await query(
          `INSERT INTO report_photos (id, report_id, status_history_id, resolution_submission_id, type, url, is_public, created_at)
           VALUES (?,?,?,?,'resolution',?,0,?)`,
          [s.id, report.id, historyId, id, s.url, now], conn
        );
      }
      await recordTransition(conn, {
        report, from: 'in_progress', to: 'pending_verification', actor: officer, notes: description, historyId,
        action: 'report.resolution_submitted', meta: { submission_id: id }, ip: clientIp(req),
      });
      await notifyRole(conn, 'department_admin', locked.department_id, 'resolution_submitted', 'Hasil pekerjaan menunggu pengesahan',
        `${officer.name} mengirim bukti penyelesaian laporan ${report.report_number}.`, report);
    });
  } catch (e) {
    await removeFiles(saved);
    throw e;
  }
  const [submission] = await listSubmissions(report.id, id);
  return ok(submission, 'Bukti penyelesaian terkirim dan menunggu pengesahan Admin Dinas', 201);
});
