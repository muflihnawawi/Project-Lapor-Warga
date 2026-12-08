import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser, serializeUser, findUser } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { findOfficerScoped, officerWorkload } from '@/lib/server/officers';

export const GET = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin', 'admin']);
  const o = await findOfficerScoped(user, params.officerId);
  const load = await officerWorkload([o.id]);
  return ok({ ...serializeUser(o), active_assignments: load[o.id] || 0 });
});

/** PATCH /officers/{id} (department_admin) — nama & telepon; dinas petugas tidak dapat dipindah lewat endpoint ini. */
export const PATCH = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin']);
  const o = await findOfficerScoped(user, params.officerId);
  const b = await readJson(req);
  const errors = {};
  const sets = [];
  const vals = [];
  if (b.department_id !== undefined && b.department_id !== user.department_id) {
    throw Errors.departmentScope('Petugas tidak dapat dipindahkan ke dinas lain');
  }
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
  if (Object.keys(errors).length) throw Errors.validation(errors);
  if (!sets.length) throw Errors.validation({ name: ['Tidak ada data yang diubah.'] });
  await query(`UPDATE users SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [...vals, new Date(), o.id]);
  await audit(undefined, user.id, 'officer.updated', 'user', o.id, { name: b.name, phone: b.phone }, clientIp(req));
  return ok(serializeUser(await findUser(o.id)), 'Data petugas diperbarui');
});
