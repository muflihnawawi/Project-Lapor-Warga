import { EventEmitter } from 'node:events';
import { afterCommit, queryOne } from './db';

/**
 * Event bus real-time (satu proses server). Event hanya berisi penanda perubahan + audiens;
 * klien mengambil data terbaru lewat API biasa sehingga aturan hak akses tetap berlaku.
 */
const g = globalThis;
export const bus = g.__laporwargaBus || (g.__laporwargaBus = (() => {
  const e = new EventEmitter();
  e.setMaxListeners(0);
  return e;
})());

const emit = (event) => bus.emit('event', event);

/** Event untuk satu pengguna (mis. notifikasi baru). */
export function publishToUser(conn, userId, event) {
  afterCommit(conn, () => emit({ ...event, audience: { users: [userId] } }));
}

/**
 * Event perubahan laporan. `before` = baris laporan sebelum perubahan; audiens mencakup pemegang lama
 * dan baru (pelapor, dinas, petugas) agar daftar mereka ikut diperbarui, serta semua admin.
 * kind: 'report' | 'comment' | 'objection'
 */
export function publishReport(conn, before, kind = 'report') {
  afterCommit(conn, async () => {
    const now = await queryOne(
      'SELECT id, user_id, department_id, assigned_officer_id, visibility, status, deleted_at FROM reports WHERE id = ?',
      [before.id]
    );
    const users = new Set([before.user_id, before.assigned_officer_id, now?.assigned_officer_id].filter(Boolean));
    const departments = new Set([before.department_id, now?.department_id].filter(Boolean));
    emit({
      type: kind,
      report_id: before.id,
      status: now && !now.deleted_at ? now.status : null,
      audience: { users: [...users], departments: [...departments], admins: true, public: now?.visibility === 'public' && !now.deleted_at },
    });
  });
}

/**
 * Sinyal "sedang mengetik" di diskusi laporan. Tidak disimpan ke database dan dikirim segera
 * ke audiens yang sama dengan komentar (pihak yang berhak melihat laporan).
 */
export function publishTyping(report, user, typing) {
  emit({
    type: 'typing',
    report_id: report.id,
    typing: !!typing,
    user: { id: user.id, name: user.name, role: user.role },
    audience: {
      users: [report.user_id, report.assigned_officer_id].filter(Boolean),
      departments: [report.department_id].filter(Boolean),
      admins: true,
      public: report.visibility === 'public',
    },
  });
}

/** Apakah event boleh diteruskan ke pengguna ini. */
export function canReceive(user, event) {
  const a = event.audience || {};
  if (a.users?.includes(user.id)) return true;
  if (a.admins && user.role === 'admin') return true;
  if (user.role === 'department_admin' && user.department_id && a.departments?.includes(user.department_id)) return true;
  if (a.public && (event.type === 'comment' || event.type === 'typing')) return true;
  return false;
}
