import { query, queryOne, uuid } from './db';
import { ApiError, Errors } from './http';
import { notify, audit } from './events';
import { publishReport } from './realtime';
import { STATUS_LABEL } from './reports';

export const invalidTransition = (from, to) =>
  new ApiError(422, 'INVALID_STATUS_TRANSITION', `Status tidak dapat diubah dari ${from} ke ${to}`);

/** Kunci baris laporan dalam transaksi dan pastikan statusnya salah satu yang diizinkan. */
export async function lockReport(conn, report, allowedFrom, to) {
  const row = await queryOne('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [report.id], conn);
  if (!row) throw Errors.notFound('Laporan tidak ditemukan');
  if (allowedFrom && !allowedFrom.includes(row.status)) throw invalidTransition(row.status, to);
  return row;
}

/** Pesan notifikasi default untuk pelapor per status tujuan. */
function citizenNotice(report, to, { reason, departmentName, year } = {}) {
  const no = report.report_number;
  switch (to) {
    case 'under_review':
      return ['status_changed', 'Laporan sedang diperiksa', `Laporan ${no} sedang diperiksa oleh admin.`];
    case 'verified':
      return ['report_verified', 'Laporan diverifikasi', `Laporan ${no} dinyatakan valid dan akan disalurkan ke dinas terkait.`];
    case 'rejected':
      return ['report_rejected', 'Laporan ditolak', `Laporan ${no} ditolak. Alasan: ${reason}`];
    case 'assigned_to_department':
      return ['report_assigned_department', 'Laporan disalurkan ke dinas', `Laporan ${no} telah disalurkan ke ${departmentName}.`];
    case 'assigned_to_officer':
      return ['status_changed', 'Petugas telah ditunjuk', `Dinas telah menunjuk petugas untuk menangani laporan ${no}.`];
    case 'in_progress':
      return ['status_changed', 'Laporan sedang ditangani', `Petugas sedang menangani laporan ${no}.`];
    case 'pending_verification':
      return ['status_changed', 'Pekerjaan menunggu pengesahan', `Petugas telah melaporkan hasil pekerjaan untuk laporan ${no}. Menunggu pengesahan dinas.`];
    case 'resolved':
      return ['report_resolved', 'Laporan selesai ditangani', `Laporan ${no} telah disahkan selesai oleh dinas. Anda dapat mengajukan keberatan jika kondisi belum sesuai.`];
    case 'returned':
      return ['report_returned', 'Laporan ditinjau ulang', `Laporan ${no} dikembalikan dinas ke admin untuk ditinjau atau disalurkan ulang.`];
    case 'deferred':
      return ['report_deferred', 'Penanganan laporan ditunda', `Penanganan laporan ${no} ditunda. Alasan: ${reason}${year ? `. Estimasi tindak lanjut: ${year}` : ''}.`];
    default:
      return ['status_changed', 'Status laporan diperbarui', `Laporan ${no} kini berstatus "${STATUS_LABEL[to]}".`];
  }
}

/**
 * Catat perubahan status secara konsisten: update laporan, tulis status_history (append-only),
 * audit log, dan notifikasi ke pelapor. Dipanggil di dalam transaksi.
 */
export async function recordTransition(conn, {
  report, from, to, actor, notes = null, reason = null, sets = {}, historyId = uuid(),
  action = 'report.status_changed', meta = {}, ip, notice = {}, notifyCitizen = true,
}) {
  const now = new Date();
  const keys = Object.keys(sets);
  await query(
    `UPDATE reports SET status = ?, updated_at = ?${keys.map((k) => `, ${k} = ?`).join('')} WHERE id = ?`,
    [to, now, ...keys.map((k) => (sets[k] === NOW ? now : sets[k])), report.id],
    conn
  );
  await query(
    `INSERT INTO status_histories (id, report_id, from_status, to_status, notes, reason, changed_by, actor_role, changed_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [historyId, report.id, from, to, notes, reason, actor.id, actor.role, now],
    conn
  );
  await audit(conn, actor.id, action, 'report', report.id, { from, to, ...meta }, ip);
  publishReport(conn, report);
  if (notifyCitizen) {
    const [type, title, message] = citizenNotice(report, to, { reason, ...notice });
    await notify(conn, report.user_id, type, title, message, report);
  }
  return { historyId, now };
}

/** Penanda nilai waktu sekarang untuk kolom pada `sets`. */
export const NOW = Symbol('now');

/** Tutup semua penugasan aktif (dipakai saat laporan dikembalikan/dibuka ulang). */
export async function closeAssignments(conn, reportId, type) {
  await query(
    `UPDATE report_assignments SET is_current = 0 WHERE report_id = ?${type ? ' AND assignment_type = ?' : ''}`,
    type ? [reportId, type] : [reportId],
    conn
  );
}

export function text(v, max = 2000) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

export function parseYear(v, field = 'expected_follow_up_year', required = false) {
  if (v === undefined || v === null || v === '') {
    if (required) throw Errors.validation({ [field]: ['Estimasi tahun tindak lanjut wajib diisi.'] });
    return null;
  }
  const y = Number(v);
  const now = new Date().getFullYear();
  if (!Number.isInteger(y) || y < now || y > now + 10) {
    throw Errors.validation({ [field]: [`Tahun harus antara ${now} dan ${now + 10}.`] });
  }
  return y;
}
