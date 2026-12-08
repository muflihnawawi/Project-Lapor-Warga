import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const root = process.cwd();
for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const cfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};
const dbName = process.env.DB_NAME || 'laporwarga';
if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error('DB_NAME tidak valid');

const now = new Date();
let conn;
try {
  conn = await mysql.createConnection({ ...cfg, multipleStatements: true, timezone: 'Z' });
} catch (e) {
  console.error('✖ Tidak dapat terhubung ke MySQL. Pastikan MySQL di XAMPP Control Panel sudah di-Start.');
  console.error('  Detail:', e.message);
  process.exit(1);
}
await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await conn.query(`USE \`${dbName}\``);

// ---------------------------------------------------------------------------
// Helper migrasi (idempoten, aman dijalankan berulang pada database lama)
// ---------------------------------------------------------------------------
const q = async (sql, params = []) => (await conn.query(sql, params))[0];
const hasTable = async (t) =>
  (await q('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [dbName, t])).length > 0;
const hasColumn = async (t, c) =>
  (await q('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [dbName, t, c])).length > 0;
const hasConstraint = async (t, name) =>
  (await q('SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?', [dbName, t, name])).length > 0;
const hasIndex = async (t, name) =>
  (await q('SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?', [dbName, t, name])).length > 0;
const migrated = [];
async function addColumn(t, c, ddl) {
  if (await hasColumn(t, c)) return;
  await q(`ALTER TABLE \`${t}\` ADD COLUMN \`${c}\` ${ddl}`);
  migrated.push(`${t}.${c}`);
}
async function addIndex(t, name, cols) {
  if (!(await hasIndex(t, name))) await q(`ALTER TABLE \`${t}\` ADD INDEX \`${name}\` (${cols})`);
}
async function addFk(t, name, col, ref) {
  if (!(await hasConstraint(t, name))) await q(`ALTER TABLE \`${t}\` ADD CONSTRAINT \`${name}\` FOREIGN KEY (\`${col}\`) REFERENCES ${ref}`);
}

// v1.1 -> v1.2: tabel assignments diganti report_assignments (penugasan bertingkat).
// Rename dilakukan sebelum schema.sql agar data penugasan lama tetap terbawa.
if ((await hasTable('assignments')) && !(await hasTable('report_assignments'))) {
  await q('RENAME TABLE assignments TO report_assignments');
  migrated.push('assignments → report_assignments');
}

await conn.query(fs.readFileSync(path.join(root, 'database', 'schema.sql'), 'utf8'));

// users: role department_admin + department_id
await q("ALTER TABLE users MODIFY role ENUM('citizen','officer','department_admin','admin') NOT NULL DEFAULT 'citizen'");
await addColumn('users', 'department_id', 'CHAR(36) NULL AFTER role');
await addIndex('users', 'idx_users_department', 'department_id');
await addFk('users', 'fk_users_department', 'department_id', 'departments(id)');

// reports: status v1.2, dinas, returned, deferred
await q(`ALTER TABLE reports MODIFY status ENUM('submitted','under_review','verified','rejected','assigned_to_department',
  'assigned_to_officer','in_progress','pending_verification','resolved','returned','deferred') NOT NULL DEFAULT 'submitted'`);
await addColumn('reports', 'department_id', 'CHAR(36) NULL AFTER rejection_reason');
await addColumn('reports', 'return_reason', 'TEXT NULL AFTER assigned_officer_id');
await addColumn('reports', 'returned_at', 'DATETIME NULL AFTER return_reason');
await addColumn('reports', 'deferred_reason', 'TEXT NULL AFTER returned_at');
await addColumn('reports', 'expected_follow_up_year', 'SMALLINT NULL AFTER deferred_reason');
await addColumn('reports', 'deferred_by', 'CHAR(36) NULL AFTER expected_follow_up_year');
await addColumn('reports', 'deferred_at', 'DATETIME NULL AFTER deferred_by');
await addIndex('reports', 'idx_reports_department', 'department_id');
await addFk('reports', 'fk_reports_department', 'department_id', 'departments(id)');

// status_histories: nama status v1.2 lebih panjang + actor_role
await q('ALTER TABLE status_histories MODIFY from_status VARCHAR(30) NULL, MODIFY to_status VARCHAR(30) NOT NULL');
if (!(await hasColumn('status_histories', 'actor_role'))) {
  await addColumn('status_histories', 'actor_role', 'VARCHAR(30) NULL AFTER changed_by');
  await q('UPDATE status_histories h JOIN users u ON u.id = h.changed_by SET h.actor_role = u.role WHERE h.actor_role IS NULL');
}

// report_photos: foto keberatan + relasi ke resolution submission
await q("ALTER TABLE report_photos MODIFY type ENUM('evidence','resolution','objection') NOT NULL DEFAULT 'evidence'");
await addColumn('report_photos', 'resolution_submission_id', 'CHAR(36) NULL AFTER status_history_id');
await addColumn('report_photos', 'objection_id', 'CHAR(36) NULL AFTER resolution_submission_id');

// report_assignments: penyaluran dinas + penugasan petugas
await q('ALTER TABLE report_assignments MODIFY officer_id CHAR(36) NULL');
await addColumn('report_assignments', 'department_id', 'CHAR(36) NULL AFTER report_id');
await addColumn('report_assignments', 'assignment_type', "ENUM('department','officer') NOT NULL DEFAULT 'officer' AFTER officer_id");
await addFk('report_assignments', 'fk_assign_department', 'department_id', 'departments(id)');

console.log(`✔ Database "${dbName}" dan tabel siap${migrated.length ? ` (migrasi: ${migrated.join(', ')})` : ''}`);

// ---------------------------------------------------------------------------
// Nomor laporan format lama
// ---------------------------------------------------------------------------
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const legacy = await q("SELECT id, report_number FROM reports WHERE report_number REGEXP '^LW-[0-9]{8}-[0-9]{4,}$'");
for (const r of legacy) {
  const next = `${r.report_number}-${code()}`;
  await conn.beginTransaction();
  await q('UPDATE reports SET report_number = ? WHERE id = ?', [next, r.id]);
  await q('UPDATE notifications SET report_number = ?, message = REPLACE(message, ?, ?) WHERE report_id = ?', [next, r.report_number, next, r.id]);
  await conn.commit();
  console.log(`  ↳ ${r.report_number} → ${next}`);
}
if (legacy.length) console.log(`✔ ${legacy.length} nomor laporan lama diberi kode acak`);

// ---------------------------------------------------------------------------
// Data awal: dinas, kategori, pemetaan kategori → dinas
// ---------------------------------------------------------------------------
const departments = [
  ['PUPR', 'Dinas Pekerjaan Umum dan Penataan Ruang', 'Jalan, jembatan, dan drainase'],
  ['DLH', 'Dinas Lingkungan Hidup', 'Kebersihan, persampahan, dan lingkungan'],
  ['DISHUB', 'Dinas Perhubungan', 'Penerangan jalan umum (PJU) dan lalu lintas'],
  ['PERKIM', 'Dinas Perumahan dan Kawasan Permukiman', 'Taman, fasilitas umum, dan kawasan permukiman'],
];
for (const [dcode, name, description] of departments) {
  await q(
    'INSERT IGNORE INTO departments (id, code, name, description, region, contact, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,1,?,?)',
    [crypto.randomUUID(), dcode, name, description, 'Wilayah percontohan', null, now, now]
  );
}
const deptId = Object.fromEntries((await q('SELECT id, code FROM departments')).map((d) => [d.code, d.id]));
console.log('✔ Dinas awal: PUPR, DLH, Dishub, Perkim');

const categories = [
  ['Infrastruktur Jalan', 'Jalan berlubang, jalan rusak', ['PUPR']],
  ['Penerangan Jalan', 'Lampu jalan mati', ['DISHUB']],
  ['Drainase', 'Saluran air tersumbat', ['PUPR']],
  ['Kebersihan', 'Sampah menumpuk', ['DLH']],
  ['Fasilitas Umum', 'Bangku, taman, fasilitas rusak', ['PERKIM']],
  ['Lainnya', 'Permasalahan lingkungan lain', []],
];
for (const [name, description, depts] of categories) {
  await q(
    'INSERT IGNORE INTO categories (id, name, description, is_active, created_at, updated_at) VALUES (?,?,?,1,?,?)',
    [crypto.randomUUID(), name, description, now, now]
  );
  const [cat] = await q('SELECT id FROM categories WHERE name = ?', [name]);
  const mapped = await q('SELECT 1 FROM category_departments WHERE category_id = ? LIMIT 1', [cat.id]);
  if (!mapped.length) {
    for (const d of depts) await q('INSERT IGNORE INTO category_departments (category_id, department_id) VALUES (?,?)', [cat.id, deptId[d]]);
  }
}
console.log('✔ Kategori awal dan pemetaan kategori → dinas ditambahkan');

// ---------------------------------------------------------------------------
// Akun demo
// ---------------------------------------------------------------------------
const users = [
  ['Administrator', 'admin@laporwarga.test', 'admin', null],
  ['Admin Dinas PUPR', 'adminpupr@laporwarga.test', 'department_admin', 'PUPR'],
  ['Admin Dinas DLH', 'admindlh@laporwarga.test', 'department_admin', 'DLH'],
  ['Admin Dinas Perhubungan', 'admindishub@laporwarga.test', 'department_admin', 'DISHUB'],
  ['Admin Dinas Perkim', 'adminperkim@laporwarga.test', 'department_admin', 'PERKIM'],
  ['Andi Petugas', 'petugas@laporwarga.test', 'officer', 'PUPR'],
  ['Sari Petugas', 'petugas2@laporwarga.test', 'officer', 'DLH'],
  ['Budi Santoso', 'warga@laporwarga.test', 'citizen', null],
];
const hash = await bcrypt.hash('password123', 10);
for (const [name, email, role, dcode] of users) {
  await q(
    'INSERT IGNORE INTO users (id, name, email, phone, password_hash, role, department_id, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,1,?,?)',
    [crypto.randomUUID(), name, email, null, hash, role, dcode ? deptId[dcode] : null, now, now]
  );
  if (dcode) await q('UPDATE users SET department_id = ? WHERE email = ? AND department_id IS NULL', [deptId[dcode], email]);
}

// Petugas/Admin Dinas lama yang belum terikat dinas → PUPR (wajib terikat satu dinas aktif)
const orphan = await q("SELECT email FROM users WHERE role IN ('officer','department_admin') AND department_id IS NULL AND deleted_at IS NULL");
if (orphan.length) {
  await q("UPDATE users SET department_id = ? WHERE role IN ('officer','department_admin') AND department_id IS NULL", [deptId.PUPR]);
  console.log(`  ↳ ${orphan.length} akun petugas tanpa dinas dipindahkan ke PUPR: ${orphan.map((u) => u.email).join(', ')}`);
}
console.log('✔ Akun demo (password: password123):');
for (const [, email, role, dcode] of users) console.log(`   - ${role.padEnd(16)} ${email}${dcode ? `  (${dcode})` : ''}`);

// ---------------------------------------------------------------------------
// Migrasi data laporan v1.1 → v1.2
// ---------------------------------------------------------------------------
await q(`UPDATE report_assignments a JOIN users o ON o.id = a.officer_id
         SET a.department_id = o.department_id WHERE a.department_id IS NULL`);
await q(`UPDATE reports r JOIN users o ON o.id = r.assigned_officer_id
         SET r.department_id = o.department_id WHERE r.department_id IS NULL`);
const stale = await q(`SELECT r.id, r.assigned_officer_id,
    (SELECT a.assigned_by FROM report_assignments a WHERE a.report_id = r.id ORDER BY a.assigned_at DESC LIMIT 1) AS by_id
  FROM reports r WHERE r.status = 'verified' AND r.assigned_officer_id IS NOT NULL`);
if (stale.length) {
  const [admin] = await q("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1");
  for (const r of stale) {
    const actor = r.by_id || admin.id;
    await q("UPDATE reports SET status = 'assigned_to_officer' WHERE id = ?", [r.id]);
    await q(
      `INSERT INTO status_histories (id, report_id, from_status, to_status, notes, changed_by, actor_role, changed_at)
       VALUES (?,?,?,?,?,?,(SELECT role FROM users WHERE id = ?),?)`,
      [crypto.randomUUID(), r.id, 'verified', 'assigned_to_officer', 'Penyesuaian alur penugasan bertingkat v1.2.', actor, actor, now]
    );
  }
  console.log(`✔ ${stale.length} laporan "verified" yang sudah punya petugas disesuaikan menjadi "assigned_to_officer"`);
}
await conn.end();
