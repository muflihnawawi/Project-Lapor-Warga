import { query, queryOne } from './db';
import { Errors, assertUuid } from './http';
import { USER_SELECT } from './auth';

/** Ambil akun petugas sesuai scope: Admin Dinas hanya dinasnya sendiri, admin utama lintas dinas. */
export async function findOfficerScoped(user, id) {
  const o = await queryOne(`${USER_SELECT} WHERE u.id = ? AND u.deleted_at IS NULL AND u.role = 'officer'`, [assertUuid(id)]);
  if (!o) throw Errors.notFound('Petugas tidak ditemukan');
  if (user.role === 'department_admin' && o.department_id !== user.department_id) throw Errors.notFound('Petugas tidak ditemukan');
  return o;
}

export async function officerWorkload(ids) {
  if (!ids.length) return {};
  const rows = await query(
    `SELECT assigned_officer_id AS id, COUNT(*) AS active FROM reports
     WHERE assigned_officer_id IN (?) AND deleted_at IS NULL AND status IN ('assigned_to_officer','in_progress','pending_verification')
     GROUP BY assigned_officer_id`,
    [ids]
  );
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.active)]));
}
