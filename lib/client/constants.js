export const STATUS = {
  submitted: { label: 'Dikirim', cls: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-400', desc: 'Laporan berhasil dikirim dan menunggu pemeriksaan.' },
  under_review: { label: 'Diperiksa', cls: 'bg-amber-50 text-amber-700 ring-amber-200', dot: 'bg-amber-500', desc: 'Admin LaporWarga sedang memeriksa kelengkapan laporan.' },
  verified: { label: 'Terverifikasi', cls: 'bg-sky-50 text-sky-700 ring-sky-200', dot: 'bg-sky-500', desc: 'Laporan valid dan siap disalurkan ke dinas terkait.' },
  assigned_to_department: { label: 'Disalurkan ke Dinas', cls: 'bg-cyan-50 text-cyan-700 ring-cyan-200', dot: 'bg-cyan-500', desc: 'Laporan sudah diterima dinas tujuan dan menunggu penunjukan petugas.' },
  assigned_to_officer: { label: 'Petugas Ditunjuk', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-200', dot: 'bg-indigo-500', desc: 'Dinas telah menunjuk petugas untuk menangani laporan.' },
  in_progress: { label: 'Ditangani', cls: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500', desc: 'Petugas sedang menangani permasalahan.' },
  pending_verification: { label: 'Menunggu Pengesahan', cls: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200', dot: 'bg-fuchsia-500', desc: 'Petugas telah mengirim bukti penyelesaian dan menunggu pengesahan Admin Dinas.' },
  resolved: { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500', desc: 'Penyelesaian telah disahkan oleh dinas.' },
  rejected: { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500', desc: 'Laporan tidak dapat ditindaklanjuti.' },
  returned: { label: 'Dikembalikan Dinas', cls: 'bg-orange-50 text-orange-700 ring-orange-200', dot: 'bg-orange-500', desc: 'Dinas mengembalikan laporan ke Admin LaporWarga untuk ditinjau atau disalurkan ulang.' },
  deferred: { label: 'Ditunda', cls: 'bg-stone-100 text-stone-700 ring-stone-300', dot: 'bg-stone-500', desc: 'Penanganan ditunda (mis. menunggu anggaran) dan dapat diaktifkan kembali.' },
};

/** Alur utama untuk stepper (API v1.2 §3). */
export const STATUS_FLOW = [
  'submitted', 'under_review', 'verified', 'assigned_to_department', 'assigned_to_officer', 'in_progress', 'pending_verification', 'resolved',
];

/** Status yang ditampilkan sebagai tab filter per role. */
export const STATUS_TABS = {
  citizen: ['submitted', 'under_review', 'verified', 'assigned_to_department', 'assigned_to_officer', 'in_progress', 'pending_verification', 'resolved', 'deferred', 'rejected'],
  officer: ['assigned_to_officer', 'in_progress', 'pending_verification', 'resolved'],
  department_admin: ['assigned_to_department', 'assigned_to_officer', 'in_progress', 'pending_verification', 'resolved', 'returned', 'deferred'],
  admin: Object.keys(STATUS),
};

export const ROLE_LABEL = { citizen: 'Masyarakat', officer: 'Petugas', department_admin: 'Admin Dinas', admin: 'Admin LaporWarga' };

export const OBJECTION_STATUS = {
  pending: { label: 'Menunggu review', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  clarification_requested: { label: 'Klarifikasi dinas', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  rejected: { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  reopened: { label: 'Diterima · dibuka kembali', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
};

const dtf = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const df = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });

export const formatDateTime = (s) => (s ? dtf.format(new Date(s)) : '-');
export const formatDate = (s) => (s ? df.format(new Date(s)) : '-');

export function timeAgo(s) {
  if (!s) return '';
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return formatDate(s);
}

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
