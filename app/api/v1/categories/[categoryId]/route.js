import { handle, ok, readJson, Errors, assertUuid, clientIp } from '@/lib/server/http';
import { query, queryOne, transaction } from '@/lib/server/db';
import { getAuthUser, requireUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import {
  serializeCategory, validateCategory, validateDepartmentIds, categoryDepartments, setCategoryDepartments,
} from '@/lib/server/categories';

async function find(id) {
  const c = await queryOne('SELECT * FROM categories WHERE id = ?', [assertUuid(id)]);
  if (!c) throw Errors.notFound('Kategori tidak ditemukan');
  return c;
}

export const GET = handle(async (req, { params }) => {
  const c = await find(params.categoryId);
  const user = await getAuthUser(req).catch(() => null);
  const map = user && user.role !== 'citizen' ? await categoryDepartments([c.id]) : null;
  return ok(serializeCategory(c, map?.[c.id]));
});

/** PATCH /categories/{id} (admin) — ubah data/status dan pemetaan dinas (department_ids). */
export const PATCH = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const cat = await find(params.categoryId);
  const b = await readJson(req);
  const data = validateCategory(b, true);
  const deptIds = await validateDepartmentIds(b.department_ids);
  if (!Object.keys(data).length && !deptIds) throw Errors.validation({ name: ['Tidak ada data yang diubah.'] });
  if (data.name && (await queryOne('SELECT id FROM categories WHERE name = ? AND id <> ?', [data.name, cat.id]))) {
    throw Errors.validation({ name: ['Nama kategori sudah digunakan.'] });
  }
  const keys = Object.keys(data);
  await transaction(async (conn) => {
    await query(`UPDATE categories SET ${keys.map((k) => `${k} = ?, `).join('')}updated_at = ? WHERE id = ?`, [
      ...keys.map((k) => data[k]), new Date(), cat.id,
    ], conn);
    if (deptIds) await setCategoryDepartments(conn, cat.id, deptIds);
    await audit(conn, admin.id, 'category.updated', 'category', cat.id, { ...data, department_ids: deptIds }, clientIp(req));
  });
  const map = await categoryDepartments([cat.id]);
  return ok(serializeCategory(await find(cat.id), map[cat.id]), 'Kategori diperbarui');
});
