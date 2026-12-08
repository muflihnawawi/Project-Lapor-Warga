import { handle, ok, readJson, Errors, assertUuid, clientIp } from '@/lib/server/http';
import { query, queryOne, transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notify, notifyRole, audit } from '@/lib/server/events';
import { OBJECTION_SELECT, serializeObjections } from '@/lib/server/objections';
import { lockReport, recordTransition, closeAssignments, text } from '@/lib/server/workflow';
import { publishReport } from '@/lib/server/realtime';

const FINAL = ['rejected', 'reopened'];

/**
 * POST /objections/{id}/review (admin)
 * reject (reason wajib, laporan tetap resolved) | request_clarification (catatan untuk dinas) | reopen (resolved → under_review)
 */
export const POST = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const id = assertUuid(params.objectionId);
  const b = await readJson(req);
  const decision = b.decision;
  const reason = text(b.reason || b.notes, 1000);
  if (!['reject', 'request_clarification', 'reopen'].includes(decision)) {
    throw Errors.validation({ decision: ['decision harus reject, request_clarification, atau reopen.'] });
  }
  if (decision === 'reject' && !reason) throw Errors.validation({ reason: ['Alasan penolakan keberatan wajib diisi.'] });
  if (decision === 'request_clarification' && !reason) throw Errors.validation({ reason: ['Pertanyaan klarifikasi untuk dinas wajib diisi.'] });

  await transaction(async (conn) => {
    const ob = await queryOne('SELECT * FROM report_objections WHERE id = ? FOR UPDATE', [id], conn);
    if (!ob) throw Errors.notFound('Keberatan tidak ditemukan');
    if (FINAL.includes(ob.status)) throw Errors.conflict('OBJECTION_ALREADY_REVIEWED', 'Keberatan telah diputuskan');
    const report = await queryOne('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL', [ob.report_id], conn);
    if (!report) throw Errors.notFound('Laporan tidak ditemukan');
    const ip = clientIp(req);
    const status = { reject: 'rejected', request_clarification: 'clarification_requested', reopen: 'reopened' }[decision];
    await query(
      'UPDATE report_objections SET status = ?, decision = ?, decision_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
      [status, decision, reason, admin.id, new Date(), id], conn
    );
    publishReport(conn, report, 'objection');
    await audit(conn, admin.id, `objection.${decision}`, 'report_objection', id, { report_id: report.id, reason }, ip);

    if (decision === 'reopen') {
      await lockReport(conn, report, ['resolved'], 'under_review');
      await closeAssignments(conn, report.id);
      await recordTransition(conn, {
        report, from: 'resolved', to: 'under_review', actor: admin,
        notes: `Laporan dibuka kembali karena keberatan warga diterima.${reason ? ` ${reason}` : ''}`,
        sets: { department_id: null, assigned_officer_id: null, resolved_at: null },
        action: 'report.reopened', meta: { objection_id: id }, ip, notifyCitizen: false,
      });
      if (report.assigned_officer_id || report.department_id) {
        await notifyRole(conn, 'department_admin', report.department_id, 'status_changed', 'Laporan dibuka kembali',
          `Laporan ${report.report_number} dibuka kembali karena keberatan warga diterima.`, report);
      }
    }
    if (decision === 'request_clarification' && report.department_id) {
      await notifyRole(conn, 'department_admin', report.department_id, 'clarification_requested', 'Klarifikasi diminta',
        `Admin meminta klarifikasi atas keberatan warga untuk laporan ${report.report_number}: ${reason}`, report);
    }
    const msg = {
      reject: `Keberatan Anda atas laporan ${report.report_number} ditolak. Alasan: ${reason}`,
      request_clarification: `Keberatan Anda atas laporan ${report.report_number} sedang ditindaklanjuti. Admin meminta klarifikasi dinas.`,
      reopen: `Keberatan Anda diterima. Laporan ${report.report_number} dibuka kembali untuk ditinjau dan disalurkan ulang.`,
    }[decision];
    await notify(conn, report.user_id, 'objection_reviewed', 'Keputusan keberatan', msg, report);
  });
  const rows = await query(`${OBJECTION_SELECT} WHERE ob.id = ?`, [id]);
  const [objection] = await serializeObjections(rows);
  return ok(objection, 'Keputusan keberatan tersimpan');
});
