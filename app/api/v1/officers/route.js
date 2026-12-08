import { handle, paged, ok, readJson, Errors, getPagination, pageMeta, parseBool, isUuid, clientIp } from '@/lib/server/http';
import { query, queryOne, uuid } from '@/lib/server/db';
import { requireUser, serializeUser, hashPassword, findUser, USER_SELECT } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { findDepartment } from '@/lib/server/departments';
import { officerWorkload } from '@/lib/server/officers';

/** GET /officers — Admin Dinas: petugas dinasnya; admin utama: lintas dinas (filter department_id). */
export const GET = handle(async (req) => {
  const user = await requireUser(req, ['department_admin', 'admin']);
  const sp = new URL(req.url).searchParams;
  const { page, perPage, offset } = getPagination(sp);
  const where = ["u.role = 'officer'", 'u.deleted_at IS NULL'];
  const params = [];
  if (user.role === 'department_admin') {
    where.push('u.department_id = ?');
    params.push(user.department_id || '-');
  } else if (sp.get('department_id')) {
    if (!isUuid(sp.get('department_id'))) throw Errors.validation({ department_id: ['department_id tidak valid.'] });
    where.push('u.department_id = ?');
    params.push(sp.get('department_id'));
  }
  const active = parseBool(sp.get('is_active'));
  if (active !== undefined) { where.push('u.is_active = ?'); params.push(active ? 1 : 0); }
  const search = sp.get('search');
  if (search) { where.push('(u.name LIKE ? OR u.email LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
  const w = where.join(' AND ');
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM users u WHERE ${w}`, params);
  const rows = await query(`${USER_SELECT} WHERE ${w} ORDER BY u.is_active DESC, u.name LIMIT ? OFFSET ?`, [...params, perPage, offset]);
  const load = await officerWorkload(rows.map((r) => r.id));
  return paged(rows.map((u) => ({ ...serializeUser(u), active_assignments: load[u.id] || 0 })), pageMeta(page, perPage, total));
});

/** POST /officers (department_admin) — akun petugas selalu dibuat pada dinas pemanggil. */
export const POST = handle(async (req) => {
  const user = await requireUser(req, ['department_admin']);
  const dept = await findDepartment(user.department_id);
  if (!dept.is_active) throw Errors.departmentInactive('Dinas nonaktif tidak dapat menambah petugas');
  const b = await readJson(req);
  const errors = {};
  const name = String(b.name ?? '').trim();
  const email = String(b.email ?? '').trim().toLowerCase();
  const phone = b.phone ? String(b.phone).trim() : null;
  const password = String(b.password ?? '');
  if (name.length < 2 || name.length > 100) errors.name = ['Nama wajib diisi (2-100 karakter).'];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = ['Format email tidak valid.'];
  if (phone && !/^[0-9+\-\s]{6,20}$/.test(phone)) errors.phone = ['Nomor telepon tidak valid.'];
  if (password.length < 8) errors.password = ['Password minimal 8 karakter.'];
  if (b.department_id && b.department_id !== user.department_id) errors.department_id = ['Petugas hanya dapat dibuat pada dinas Anda sendiri.'];
  if (Object.keys(errors).length) throw Errors.validation(errors);
  if (await queryOne('SELECT id FROM users WHERE email = ?', [email])) throw Errors.conflict('EMAIL_ALREADY_USED', 'Email sudah terdaftar');
  const id = uuid();
  const now = new Date();
  await query(
    `INSERT INTO users (id, name, email, phone, password_hash, role, department_id, is_active, created_at, updated_at)
     VALUES (?,?,?,?,?,'officer',?,1,?,?)`,
    [id, name, email, phone, await hashPassword(password), user.department_id, now, now]
  );
  await audit(undefined, user.id, 'officer.created', 'user', id, { email, department_id: user.department_id }, clientIp(req));
  return ok(serializeUser(await findUser(id)), 'Akun petugas berhasil dibuat', 201);
});
