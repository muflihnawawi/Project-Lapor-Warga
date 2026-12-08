import { query, queryOne } from './db';
import { Errors, isUuid } from './http';
import { toIso, USER_SELECT } from './auth';

export const DEPT_STATS = `SELECT d.*,
    (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'officer' AND u.is_active = 1 AND u.deleted_at IS NULL) AS officer_count,
    (SELECT COUNT(*) FROM reports r WHERE r.department_id = d.id AND r.deleted_at IS NULL
       AND r.status IN ('assigned_to_department','assigned_to_officer','in_progress','pending_verification')) AS active_reports
  FROM departments d`;

export const serializeDepartment = (d) => ({
  id: d.id,
  code: d.code,
  name: d.name,
  description: d.description,
  region: d.region,
  contact: d.contact,
  is_active: !!d.is_active,
  ...(d.officer_count !== undefined ? { officer_count: Number(d.officer_count) } : {}),
  ...(d.active_reports !== undefined ? { active_reports: Number(d.active_reports) } : {}),
  created_at: toIso(d.created_at),
  updated_at: toIso(d.updated_at),
});

export async function findDepartment(id, conn) {
  const d = isUuid(id) ? await queryOne('SELECT * FROM departments WHERE id = ?', [id], conn) : null;
  if (!d) throw Errors.departmentNotFound();
  return d;
}

/** Admin Dinas hanya boleh mengakses dinasnya sendiri; admin utama lintas dinas. */
export function assertDepartmentScope(user, departmentId) {
  if (user.role === 'admin') return;
  if (user.role === 'department_admin' && user.department_id === departmentId) return;
  throw Errors.departmentScope();
}

export function validateDepartment(b, partial) {
  const errors = {};
  const data = {};
  const str = (k, label, max, required) => {
    if (b[k] === undefined && partial) return;
    const v = b[k] === null || b[k] === undefined ? '' : String(b[k]).trim();
    if (!v) {
      if (required) errors[k] = [`${label} wajib diisi.`];
      else data[k] = null;
      return;
    }
    if (v.length > max) errors[k] = [`${label} maksimal ${max} karakter.`];
    else data[k] = v;
  };
  str('code', 'Kode dinas', 20, true);
  if (data.code) {
    data.code = data.code.toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(data.code)) errors.code = ['Kode hanya huruf, angka, - atau _.'];
  }
  str('name', 'Nama dinas', 150, true);
  str('description', 'Deskripsi bidang', 500, false);
  str('region', 'Wilayah kewenangan', 150, false);
  str('contact', 'Kontak', 150, false);
  if (b.is_active !== undefined) {
    if (typeof b.is_active !== 'boolean') errors.is_active = ['is_active harus boolean.'];
    else data.is_active = b.is_active ? 1 : 0;
  }
  if (Object.keys(errors).length) throw Errors.validation(errors);
  return data;
}

/** Ambil akun petugas dan pastikan aktif serta berasal dari dinas yang benar. */
export async function findOfficerForDepartment(officerId, departmentId, conn) {
  if (!isUuid(officerId)) throw Errors.validation({ officer_id: ['Petugas wajib dipilih.'] });
  const o = await queryOne(`${USER_SELECT} WHERE u.id = ? AND u.deleted_at IS NULL`, [officerId], conn);
  if (!o || o.role !== 'officer') throw Errors.validation({ officer_id: ['Petugas tidak ditemukan.'] });
  if (o.department_id !== departmentId) throw Errors.departmentScope('Petugas berasal dari dinas yang berbeda');
  if (!o.is_active) throw Errors.officerNotActive();
  return o;
}

/** Dinas yang direkomendasikan untuk sebuah kategori (pemetaan kategori → dinas). */
export async function recommendedDepartments(categoryId) {
  return query(
    `SELECT d.* FROM category_departments cd JOIN departments d ON d.id = cd.department_id
     WHERE cd.category_id = ? ORDER BY d.name`,
    [categoryId]
  );
}
