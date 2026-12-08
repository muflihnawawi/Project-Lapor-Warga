import { handle, ok, readJson, Errors, clientIp } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser, serializeUser, findUser, revokeAllTokens } from '@/lib/server/auth';
import { audit } from '@/lib/server/events';
import { findOfficerScoped } from '@/lib/server/officers';

/** PATCH /officers/{id}/status (department_admin) — aktif/nonaktif petugas pada dinas sendiri. */
export const PATCH = handle(async (req, { params }) => {
  const user = await requireUser(req, ['department_admin']);
  const o = await findOfficerScoped(user, params.officerId);
  const b = await readJson(req);
  if (typeof b.is_active !== 'boolean') throw Errors.validation({ is_active: ['is_active harus boolean.'] });
  await query('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [b.is_active ? 1 : 0, new Date(), o.id]);
  if (!b.is_active) await revokeAllTokens(o.id);
  await audit(undefined, user.id, b.is_active ? 'officer.activated' : 'officer.deactivated', 'user', o.id, null, clientIp(req));
  return ok(serializeUser(await findUser(o.id)), b.is_active ? 'Petugas diaktifkan' : 'Petugas dinonaktifkan');
});
