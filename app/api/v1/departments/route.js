import { handle, ok, readJson, Errors, parseBool, clientIp } from '@/lib/server/http';
import { query, queryOne, uuid } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { serializeDepartment, validateDepartment, DEPT_STATS } from '@/lib/server/departments';

/** GET /departments — admin: lintas dinas; Admin Dinas/petugas: dinasnya sendiri; warga: dinas aktif. */
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  const sp = new URL(req.url).searchParams;
  const where = [];
  const params = [];
  if (user.role === 'admin') {
    const active = parseBool(sp.get('is_active'));
    if (active !== undefined) { where.push('d.is_active = ?'); params.push(active ? 1 : 0); }
  } else if (user.role === 'citizen') {
    where.push('d.is_active = 1');
  } else {
    where.push('d.id = ?');
    params.push(user.department_id || '-');
  }
  const rows = await query(`${DEPT_STATS} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY d.is_active DESC, d.name`, params);
  return ok(rows.map(serializeDepartment));
});

export const POST = handle(async (req) => {
  const admin = await requireUser(req, ['admin']);
  const data = validateDepartment(await readJson(req), false);
  const errors = {};
  if (await queryOne('SELECT id FROM departments WHERE code = ?', [data.code])) errors.code = ['Kode dinas sudah digunakan.'];
  if (await queryOne('SELECT id FROM departments WHERE name = ?', [data.name])) errors.name = ['Nama dinas sudah digunakan.'];
  if (Object.keys(errors).length) throw Errors.validation(errors);
  const id = uuid();
  const now = new Date();
  await query(
    'INSERT INTO departments (id, code, name, description, region, contact, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [id, data.code, data.name, data.description ?? null, data.region ?? null, data.contact ?? null, data.is_active ?? 1, now, now]
  );
  await audit(undefined, admin.id, 'department.created', 'department', id, { code: data.code, name: data.name }, clientIp(req));
  return ok(serializeDepartment(await queryOne(`${DEPT_STATS} WHERE d.id = ?`, [id])), 'Dinas berhasil dibuat', 201);
});
