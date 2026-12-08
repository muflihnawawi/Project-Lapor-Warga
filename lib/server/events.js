import { query, uuid } from './db';
import { publishToUser } from './realtime';

export async function notify(conn, userId, type, title, message, report) {
  await query(
    'INSERT INTO notifications (id, user_id, type, title, message, report_id, report_number, is_read, created_at) VALUES (?,?,?,?,?,?,?,0,?)',
    [uuid(), userId, type, title, String(message).slice(0, 500), report?.id ?? null, report?.report_number ?? null, new Date()],
    conn
  );
  publishToUser(conn, userId, { type: 'notification', notification: { type, title, report_id: report?.id ?? null } });
}

/** Kirim notifikasi ke semua akun aktif dengan role tertentu (opsional: hanya pada satu dinas). */
export async function notifyRole(conn, role, departmentId, type, title, message, report, exceptUserId) {
  const where = ['role = ?', 'is_active = 1', 'deleted_at IS NULL'];
  const params = [role];
  if (departmentId) { where.push('department_id = ?'); params.push(departmentId); }
  if (exceptUserId) { where.push('id <> ?'); params.push(exceptUserId); }
  const users = await query(`SELECT id FROM users WHERE ${where.join(' AND ')}`, params, conn);
  for (const u of users) await notify(conn, u.id, type, title, message, report);
}

export async function audit(conn, actorId, action, entityType, entityId, metadata, ip) {
  await query(
    'INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, ip_address, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [uuid(), actorId, action, entityType, entityId ?? null, metadata ? JSON.stringify(metadata) : null, ip ?? null, new Date()],
    conn
  );
}
