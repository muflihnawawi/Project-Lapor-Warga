import { handle, ok, readJson, Errors, assertUuid, clientIp } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser, serializeUser, findUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { ROLES } from '@/lib/server/reports';
import { findDepartment } from '@/lib/server/departments';

const DEPT_ROLES = ['officer', 'department_admin'];

async function find(id) {
  const u = await findUser(assertUuid(id));
  if (!u) throw Errors.notFound('Pengguna tidak ditemukan');
  return u;
}

export const GET = handle(async (req, { params }) => {
  await requireUser(req, ['admin']);
  return ok(serializeUser(await find(params.userId)));
});

export const PATCH = handle(async (req, { params }) => {
  const admin = await requireUser(req, ['admin']);
  const target = await find(params.userId);
  const b = await readJson(req);
  const errors = {};
  const sets = [];
  const vals = [];
  if (b.name !== undefined) {
    const name = String(b.name ?? '').trim();
    if (name.length < 2 || name.length > 100) errors.name = ['Nama 2-100 karakter.'];
    else { sets.push('name = ?'); vals.push(name); }
  }
  if (b.phone !== undefined) {
    const phone = b.phone ? String(b.phone).trim() : null;
    if (phone && !/^[0-9+\-\s]{6,20}$/.test(phone)) errors.phone = ['Nomor telepon tidak valid.'];
    else { sets.push('phone = ?'); vals.push(phone); }
  }
  const role = b.role !== undefined ? b.role : target.role;
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) errors.role = ['Role tidak valid.'];
    else if (target.id === admin.id && b.role !== 'admin') errors.role = ['Anda tidak dapat mengubah role akun sendiri.'];
    else { sets.push('role = ?'); vals.push(b.role); }
  }
  // department_id wajib untuk officer/department_admin dan selalu null untuk citizen/admin.
  if (DEPT_ROLES.includes(role)) {
    const deptId = b.department_id !== undefined ? b.department_id : target.department_id;
    if (!deptId) errors.department_id = ['Dinas wajib dipilih untuk role ini.'];
    else if (b.department_id !== undefined) {
      const d = await findDepartment(deptId).catch(() => null);
      if (!d) errors.department_id = ['Dinas tidak ditemukan.'];
      else { sets.push('department_id = ?'); vals.push(d.id); }
    }
  } else if (target.department_id || b.department_id) {
    sets.push('department_id = ?');
    vals.push(null);
  }
  if (Object.keys(errors).length) throw Errors.validation(errors);
  if (!sets.length) throw Errors.validation({ name: ['Tidak ada data yang diubah.'] });
  await query(`UPDATE users SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [...vals, new Date(), target.id]);
  await audit(undefined, admin.id, 'user.updated', 'user', target.id, b, clientIp(req));
  return ok(serializeUser(await find(target.id)), 'Data pengguna diperbarui');
});
