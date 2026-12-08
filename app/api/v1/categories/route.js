import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query, queryOne, uuid, transaction } from '@/lib/server/db';
import { getAuthUser, requireUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import {
  serializeCategory, validateCategory, validateDepartmentIds, categoryDepartments, setCategoryDepartments,
} from '@/lib/server/categories';

export const dynamic = 'force-dynamic';

export const GET = handle(async (req) => {
  const sp = new URL(req.url).searchParams;
  const user = await getAuthUser(req).catch(() => null);
  const includeInactive = sp.get('include_inactive') === 'true' && user?.role === 'admin';
  const rows = await query(
    `SELECT * FROM categories ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY name = 'Lainnya', name`
  );
  // Pemetaan dinas hanya untuk pengguna internal (admin / dinas), untuk rekomendasi penyaluran.
  const withDepts = user && user.role !== 'citizen';
  const map = withDepts ? await categoryDepartments(rows.map((r) => r.id)) : null;
  return ok(rows.map((c) => serializeCategory(c, map ? map[c.id] : undefined)));
});

export const POST = handle(async (req) => {
  const admin = await requireUser(req, ['admin']);
  const b = await readJson(req);
  const data = validateCategory(b, false);
  const deptIds = await validateDepartmentIds(b.department_ids);
  if (await queryOne('SELECT id FROM categories WHERE name = ?', [data.name])) {
    throw Errors.validation({ name: ['Nama kategori sudah digunakan.'] });
  }
  const id = uuid();
  const now = new Date();
  await transaction(async (conn) => {
    await query('INSERT INTO categories (id, name, description, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?)', [
      id, data.name, data.description ?? null, data.is_active ?? 1, now, now,
    ], conn);
    if (deptIds) await setCategoryDepartments(conn, id, deptIds);
    await audit(conn, admin.id, 'category.created', 'category', id, { name: data.name, department_ids: deptIds }, clientIp(req));
  });
  const map = await categoryDepartments([id]);
  return ok(serializeCategory(await queryOne('SELECT * FROM categories WHERE id = ?', [id]), map[id]), 'Kategori berhasil ditambahkan', 201);
});
