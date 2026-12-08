import { handle, ok, paged, readJson, Errors, getPagination, pageMeta, parseBool, isUuid, clientIp } from '@/lib/server/http';
import { query, queryOne, uuid } from '@/lib/server/db';
import { requireUser, serializeUser, hashPassword, findUser, USER_SELECT } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { ROLES } from '@/lib/server/reports';
import { findDepartment } from '@/lib/server/departments';

export const GET = handle(async (req) => {
  await requireUser(req, ['admin']);
  const sp = new URL(req.url).searchParams;
  const { page, perPage, offset } = getPagination(sp);
  const where = ['u.deleted_at IS NULL'];
  const params = [];
  const role = sp.get('role');
  if (role) {
    if (!ROLES.includes(role)) throw Errors.validation({ role: ['Role tidak valid.'] });
    where.push('u.role = ?');
    params.push(role);
  }
  const dept = sp.get('department_id');
  if (dept) {
    if (!isUuid(dept)) throw Errors.validation({ department_id: ['department_id tidak valid.'] });
    where.push('u.department_id = ?');
    params.push(dept);
  }
  const active = parseBool(sp.get('is_active'));
  if (active !== undefined) { where.push('u.is_active = ?'); params.push(active ? 1 : 0); }
  const search = sp.get('search');
  if (search) { where.push('(u.name LIKE ? OR u.email LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
  const w = where.join(' AND ');
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM users u WHERE ${w}`, params);
  const rows = await query(`${USER_SELECT} WHERE ${w} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, [...params, perPage, offset]);
  return paged(rows.map(serializeUser), pageMeta(page, perPage, total));
});

/**
 * POST /users (admin) — membuat akun Admin LaporWarga atau Admin Dinas.
 * Akun petugas dibuat oleh Admin Dinas melalui POST /officers (PRD v1.2 §2).
 */
export const POST = handle(async (req) => {
  const admin = await requireUser(req, ['admin']);
  const b = await readJson(req);
  const errors = {};
  const name = String(b.name ?? '').trim();
  const email = String(b.email ?? '').trim().toLowerCase();
  const phone = b.phone ? String(b.phone).trim() : null;
  const password = String(b.password ?? '');
  if (name.length < 2 || name.length > 100) errors.name = ['Nama wajib diisi (2-100 karakter).'];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = ['Format email tidak valid.'];
  if (password.length < 8) errors.password = ['Password minimal 8 karakter.'];
  if (!['department_admin', 'admin'].includes(b.role)) {
    errors.role = ['Role harus department_admin atau admin. Akun petugas dibuat oleh Admin Dinas.'];
  }
  let departmentId = null;
  if (b.role === 'department_admin') {
    if (!b.department_id) errors.department_id = ['Dinas wajib dipilih untuk Admin Dinas.'];
    else {
      const d = await findDepartment(b.department_id).catch(() => null);
      if (!d) errors.department_id = ['Dinas tidak ditemukan.'];
      else if (!d.is_active) errors.department_id = ['Dinas nonaktif.'];
      else departmentId = d.id;
    }
  }
  if (Object.keys(errors).length) throw Errors.validation(errors);
  if (await queryOne('SELECT id FROM users WHERE email = ?', [email])) {
    throw Errors.conflict('EMAIL_ALREADY_USED', 'Email sudah terdaftar');
  }
  const now = new Date();
  const id = uuid();
  await query(
    'INSERT INTO users (id, name, email, phone, password_hash, role, department_id, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,1,?,?)',
    [id, name, email, phone, await hashPassword(password), b.role, departmentId, now, now]
  );
  await audit(undefined, admin.id, 'user.created', 'user', id, { role: b.role, email, department_id: departmentId }, clientIp(req));
  return ok(serializeUser(await findUser(id)), 'Akun berhasil dibuat', 201);
});
