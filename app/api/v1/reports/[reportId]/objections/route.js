import { handle, ok, readJson, readForm, Errors, clientIp } from '@/lib/server/http';
import { query, queryOne, transaction, uuid } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { notifyRole, audit } from '@/lib/server/events';
import { getFiles, readPhotos, savePhotos, removeFiles } from '@/lib/server/upload';
import { findAccessibleReport } from '@/lib/server/reports';
import { OBJECTION_SELECT, serializeObjections } from '@/lib/server/objections';
import { text } from '@/lib/server/workflow';
import { publishReport } from '@/lib/server/realtime';

const notAllowed = (msg) => Errors.conflict('OBJECTION_NOT_ALLOWED', msg);

/**
 * GET /reports/{id}/objections — Admin utama (antrean review). Pelapor pemilik dan Admin Dinas pemilik laporan
 * juga dapat melihat keberatan agar dapat memantau keputusan / memberi klarifikasi.
 */
export const GET = handle(async (req, { params }) => {
  const user = await requireUser(req);
  if (user.role === 'officer') throw Errors.forbiddenRole();
  const report = await findAccessibleReport(user, params.reportId);
  const rows = await query(`${OBJECTION_SELECT} WHERE ob.report_id = ? ORDER BY ob.created_at DESC`, [report.id]);
  return ok(await serializeObjections(rows));
});

/** POST /reports/{id}/objections (citizen) — keberatan atas laporan resolved milik sendiri. JSON atau multipart (photos[]). */
export const POST = handle(async (req, { params }) => {
  const user = await requireUser(req, ['citizen']);
  const report = await findAccessibleReport(user, params.reportId);
  if (report.user_id !== user.id) throw notAllowed('Keberatan hanya dapat diajukan atas laporan milik sendiri');
  if (report.status !== 'resolved') throw notAllowed('Keberatan hanya dapat diajukan atas laporan berstatus selesai');

  let body;
  let files = [];
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await readForm(req);
    body = { reason: form.get('reason'), description: form.get('description') };
    files = getFiles(form);
  } else {
    body = await readJson(req);
  }
  const reason = text(body.reason, 500);
  const description = text(body.description, 2000);
  if (!reason || reason.length < 5) throw Errors.validation({ reason: ['Alasan keberatan wajib diisi (minimal 5 karakter).'] });
  const photos = files.length ? await readPhotos(files) : [];

  const open = await queryOne(
    "SELECT id FROM report_objections WHERE report_id = ? AND status IN ('pending','clarification_requested')", [report.id]
  );
  if (open) throw notAllowed('Masih ada keberatan yang sedang ditinjau untuk laporan ini');

  const id = uuid();
  const saved = photos.length ? await savePhotos(photos, report.id, 'objection') : [];
  try {
    await transaction(async (conn) => {
      const now = new Date();
      await query(
        'INSERT INTO report_objections (id, report_id, citizen_id, reason, description, status, created_at) VALUES (?,?,?,?,?,?,?)',
        [id, report.id, user.id, reason, description, 'pending', now], conn
      );
      for (const s of saved) {
        await query(
          "INSERT INTO report_photos (id, report_id, objection_id, type, url, is_public, created_at) VALUES (?,?,?,'objection',?,0,?)",
          [s.id, report.id, id, s.url, now], conn
        );
      }
      publishReport(conn, report, 'objection');
      await audit(conn, user.id, 'objection.created', 'report_objection', id, { report_id: report.id, reason }, clientIp(req));
      await notifyRole(conn, 'admin', null, 'objection_submitted', 'Keberatan warga baru',
        `Pelapor mengajukan keberatan atas laporan ${report.report_number}: ${reason}`, report);
    });
  } catch (e) {
    await removeFiles(saved);
    throw e;
  }
  const rows = await query(`${OBJECTION_SELECT} WHERE ob.id = ?`, [id]);
  const [objection] = await serializeObjections(rows);
  return ok(objection, 'Keberatan berhasil diajukan dan akan ditinjau Admin LaporWarga', 201);
});
