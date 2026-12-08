import { query } from './db';
import { Errors, isUuid } from './http';

export const serializeCategory = (c, departments) => ({
  id: c.id,
  name: c.name,
  description: c.description,
  is_active: !!c.is_active,
  ...(departments ? { departments } : {}),
});

/** Peta category_id → [dinas] dari tabel pemetaan kategori ke dinas. */
export async function categoryDepartments(categoryIds) {
  if (!categoryIds.length) return {};
  const rows = await query(
    `SELECT cd.category_id, d.id, d.code, d.name, d.is_active FROM category_departments cd
     JOIN departments d ON d.id = cd.department_id WHERE cd.category_id IN (?) ORDER BY d.name`,
    [categoryIds]
  );
  const map = Object.fromEntries(categoryIds.map((id) => [id, []]));
  for (const r of rows) map[r.category_id].push({ id: r.id, code: r.code, name: r.name, is_active: !!r.is_active });
  return map;
}

/** Simpan pemetaan satu kategori ke satu atau beberapa dinas (mengganti pemetaan sebelumnya). */
export async function setCategoryDepartments(conn, categoryId, departmentIds) {
  await query('DELETE FROM category_departments WHERE category_id = ?', [categoryId], conn);
  for (const d of departmentIds) {
    await query('INSERT INTO category_departments (category_id, department_id) VALUES (?,?)', [categoryId, d], conn);
  }
}

export async function validateDepartmentIds(ids) {
  if (ids === undefined) return undefined;
  if (!Array.isArray(ids) || !ids.every(isUuid)) throw Errors.validation({ department_ids: ['Daftar dinas tidak valid.'] });
  const unique = [...new Set(ids)];
  if (unique.length) {
    const rows = await query('SELECT id FROM departments WHERE id IN (?)', [unique]);
    if (rows.length !== unique.length) throw Errors.validation({ department_ids: ['Sebagian dinas tidak ditemukan.'] });
  }
  return unique;
}

export function validateCategory(b, partial) {
  const errors = {};
  const data = {};
  if (b.name !== undefined || !partial) {
    const name = String(b.name ?? '').trim();
    if (!name || name.length > 100) errors.name = ['Nama kategori wajib diisi (maks 100 karakter).'];
    else data.name = name;
  }
  if (b.description !== undefined) {
    const d = b.description === null ? null : String(b.description).trim();
    if (d && d.length > 255) errors.description = ['Deskripsi maksimal 255 karakter.'];
    else data.description = d || null;
  }
  if (b.is_active !== undefined) {
    if (typeof b.is_active !== 'boolean') errors.is_active = ['is_active harus boolean.'];
    else data.is_active = b.is_active ? 1 : 0;
  }
  if (Object.keys(errors).length) throw Errors.validation(errors);
  return data;
}
