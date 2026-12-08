import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query, queryOne, transaction } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { serializeDepartment, validateDepartment, findDepartment, DEPT_STATS } from '@/lib/server/departments';

async function scoped(user, id) {
  const d = await findDepartment(id);
  if (user.role === 'admin') return d;
  if (user.role === 'citizen' && d.is_active) return d;
  if (user.department_id === d.id) return d;
  throw Errors.departmentNotFound();
}

export const GET = handle(async (req, { params }) => {
  const user = await requireUser(req);
  const d = await scoped(user, params.departmentId);
  const categories = await query(
    'SELECT c.id, c.name FROM category_departments cd JOIN categories c ON c.id = cd.category_id WHERE cd.department_id = ? ORDER BY c.name',
    [d.id]
  );
  return ok({ ...serializeDepartment(await queryOne(`${DEPT_STATS} WHERE d.id = ?`, [d.id])), categories });
});

export const PATCH = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const d = await findDepartment(params.departmentId);
  const data = validateDepartment(await readJson(req), true);
  const keys = Object.keys(data);
  if (!keys.length) throw Errors.validation({ name: ['Tidak ada data yang diubah.'] });
  const errors = {};
  if (data.code && (await queryOne('SELECT id FROM departments WHERE code = ? AND id <> ?', [data.code, d.id]))) errors.code = ['Kode dinas sudah digunakan.'];
  if (data.name && (await queryOne('SELECT id FROM departments WHERE name = ? AND id <> ?', [data.name, d.id]))) errors.name = ['Nama dinas sudah digunakan.'];
  if (Object.keys(errors).length) throw Errors.validation(errors);
  await query(`UPDATE departments SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    [...keys.map((k) => data[k]), new Date(), d.id]);
  await audit(undefined, admin.id, 'department.updated', 'department', d.id, data, clientIp(req));
  return ok(serializeDepartment(await queryOne(`${DEPT_STATS} WHERE d.id = ?`, [d.id])), 'Data dinas diperbarui');
});

/**
 * DELETE /departments/{id} (admin) — dinas yang memiliki relasi historis (laporan, penugasan, akun) hanya dinonaktifkan;
 * dinas tanpa relasi dihapus.
 */
export const DELETE = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const d = await findDepartment(params.departmentId);
  const [rel] = await query(
    `SELECT (SELECT COUNT(*) FROM reports WHERE department_id = ?) + (SELECT COUNT(*) FROM report_assignments WHERE department_id = ?)
          + (SELECT COUNT(*) FROM users WHERE department_id = ?) AS n`,
    [d.id, d.id, d.id]
  );
  const ip = clientIp(req);
  if (Number(rel.n) > 0) {
    await query('UPDATE departments SET is_active = 0, updated_at = ? WHERE id = ?', [new Date(), d.id]);
    await audit(undefined, admin.id, 'department.deactivated', 'department', d.id, { reason: 'has_history' }, ip);
    return ok(serializeDepartment(await queryOne(`${DEPT_STATS} WHERE d.id = ?`, [d.id])),
      'Dinas memiliki riwayat laporan/akun sehingga dinonaktifkan, bukan dihapus');
  }
  await transaction(async (conn) => {
    await query('DELETE FROM category_departments WHERE department_id = ?', [d.id], conn);
    await query('DELETE FROM departments WHERE id = ?', [d.id], conn);
    await audit(conn, admin.id, 'department.deleted', 'department', d.id, { code: d.code, name: d.name }, ip);
  });
  return ok(undefined, 'Dinas berhasil dihapus');
});
