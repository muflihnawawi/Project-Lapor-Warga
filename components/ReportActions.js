'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search, BadgeCheck, XCircle, UserPlus, Repeat, Eye, Trash2, Pencil, PlayCircle, CheckCircle2, Lock, Globe2,
  Building2, Undo2, PauseCircle, RotateCcw, Send, ShieldCheck, MessageSquareWarning, Hourglass, Info,
} from 'lucide-react';
import { api } from '@/lib/client/api';
import { useToast } from '@/components/Providers';
import { Modal, Field, Spinner } from '@/components/ui';
import PhotoPicker from '@/components/PhotoPicker';

function useAction(onDone) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const run = async (fn, success) => {
    setBusy(true);
    setErrors({});
    try {
      const r = await fn();
      toast.success(success || r?.message || 'Berhasil');
      await onDone?.();
      return true;
    } catch (e) {
      setErrors(e.errors || {});
      toast.error(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, errors, run, setErrors };
}

const Panel = ({ title, children, tone }) => (
  <div className={`card p-5 ${tone || ''}`}>
    <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">{title}</h3>
    <div className="space-y-2.5">{children}</div>
  </div>
);

const Note = ({ icon: Icon = Info, children, tone = 'text-slate-500' }) => (
  <p className={`flex gap-2 text-sm ${tone}`}><Icon className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span></p>
);

const Footer = ({ onClose, busy, onSubmit, label = 'Simpan', danger }) => (
  <>
    <button className="btn-secondary" onClick={onClose}>Batal</button>
    <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={onSubmit}>
      {busy && <Spinner className="h-4 w-4" />} {label}
    </button>
  </>
);

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 6 }, (_, i) => thisYear + i);

/* ------------------------------------------------------------------ */
/* Masyarakat                                                          */
/* ------------------------------------------------------------------ */
export function CitizenActions({ report, onChanged }) {
  const router = useRouter();
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [photos, setPhotos] = useState([]);
  const [photoErr, setPhotoErr] = useState('');
  const { busy, errors, run } = useAction(onChanged);
  const close = () => { setModal(null); setForm({}); setPhotos([]); setPhotoErr(''); };

  const submitObjection = async () => {
    const fd = new FormData();
    fd.append('reason', form.reason || '');
    if (form.description) fd.append('description', form.description);
    photos.forEach((p) => fd.append('photos', p));
    if (await run(() => api(`/reports/${report.id}/objections`, { method: 'POST', form: fd }))) close();
  };

  return (
    <Panel title="Aksi">
      {report.status === 'submitted' ? (
        <>
          <Link href={`/laporan/${report.id}/edit`} className="btn-secondary w-full"><Pencil className="h-4 w-4" /> Ubah laporan</Link>
          <button className="btn w-full text-rose-600 hover:bg-rose-50" onClick={() => setModal('delete')}><Trash2 className="h-4 w-4" /> Hapus laporan</button>
          <p className="text-xs text-slate-400">Laporan hanya dapat diubah atau dihapus selama berstatus “Dikirim”.</p>
        </>
      ) : report.status === 'resolved' ? (
        report.has_open_objection ? (
          <Note icon={Hourglass} tone="text-amber-700">Keberatan Anda sedang ditinjau Admin LaporWarga.</Note>
        ) : (
          <>
            <Note icon={CheckCircle2} tone="text-emerald-700">Penyelesaian telah disahkan dinas.</Note>
            <button className="btn-secondary w-full" onClick={() => setModal('objection')}>
              <MessageSquareWarning className="h-4 w-4" /> Ajukan keberatan
            </button>
            <p className="text-xs text-slate-400">Ajukan keberatan jika kondisi di lapangan belum sesuai, sertakan alasan dan foto pendukung.</p>
          </>
        )
      ) : report.status === 'deferred' ? (
        <Note icon={PauseCircle}>
          Penanganan ditunda{report.deferred?.expected_follow_up_year ? ` hingga perkiraan tahun ${report.deferred.expected_follow_up_year}` : ''}. Laporan tetap tersimpan dan akan ditindaklanjuti kembali.
        </Note>
      ) : (
        <Note icon={Lock}>Laporan sudah diproses sehingga tidak dapat diubah atau dihapus. Anda tetap dapat berdiskusi lewat komentar.</Note>
      )}

      <Modal open={modal === 'delete'} onClose={close} title="Hapus laporan?"
        footer={<Footer onClose={close} busy={busy} danger label="Hapus" onSubmit={async () => {
          if (await run(() => api(`/reports/${report.id}`, { method: 'DELETE' }))) router.replace('/laporan');
        }} />}>
        <p className="text-sm text-slate-600">Laporan <b>{report.report_number}</b> akan dihapus dan tidak dapat dipulihkan.</p>
      </Modal>

      <Modal open={modal === 'objection'} onClose={close} title="Ajukan keberatan" footer={<Footer onClose={close} busy={busy} label="Kirim keberatan" onSubmit={submitObjection} />}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Keberatan ditinjau oleh Admin LaporWarga. Status laporan tetap “Selesai” hingga ada keputusan.</p>
          <Field label="Alasan keberatan" required error={errors.reason}>
            <input className="input" value={form.reason || ''} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Jalan masih berlubang di sisi kanan" />
          </Field>
          <Field label="Penjelasan (opsional)" error={errors.description}>
            <textarea className="input min-h-[90px]" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <Field label="Foto pendukung (opsional)">
            <PhotoPicker files={photos} onChange={setPhotos} error={photoErr || errors.photos} onError={setPhotoErr} />
          </Field>
        </div>
      </Modal>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Petugas                                                             */
/* ------------------------------------------------------------------ */
export function OfficerActions({ report, onChanged }) {
  const [modal, setModal] = useState(null);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState([]);
  const [photoErr, setPhotoErr] = useState('');
  const { busy, errors, run } = useAction(onChanged);
  const close = () => { setModal(null); setNotes(''); setPhotos([]); setPhotoErr(''); };

  const submit = async () => {
    let ok;
    if (modal === 'resolution') {
      if (!photos.length) { setPhotoErr('Minimal satu foto bukti penyelesaian wajib dilampirkan.'); return; }
      const fd = new FormData();
      fd.append('description', notes);
      photos.forEach((p) => fd.append('photos', p));
      ok = await run(() => api(`/reports/${report.id}/resolution-submissions`, { method: 'POST', form: fd }));
    } else {
      ok = await run(() => api(`/reports/${report.id}/status`, { method: 'PATCH', body: { status: 'in_progress', notes: notes || undefined } }));
    }
    if (ok) close();
  };

  const s = report.status;
  return (
    <Panel title="Tindak lanjut petugas" tone="ring-1 ring-accent/20">
      {s === 'assigned_to_officer' && (
        <>
          <p className="text-sm text-slate-600">Anda ditugaskan oleh Admin Dinas. Mulai penanganan saat menuju lokasi.</p>
          <button className="btn-primary w-full" onClick={() => setModal('start')}><PlayCircle className="h-4 w-4" /> Mulai Tangani</button>
        </>
      )}
      {s === 'in_progress' && (
        <>
          <p className="text-sm text-slate-600">Setelah pekerjaan selesai, kirim deskripsi dan foto bukti. Admin Dinas akan memeriksa dan mengesahkan.</p>
          <button className="btn-primary w-full" onClick={() => setModal('resolution')}><Send className="h-4 w-4" /> Kirim Bukti Penyelesaian</button>
        </>
      )}
      {s === 'pending_verification' && <Note icon={Hourglass} tone="text-fuchsia-700">Bukti penyelesaian terkirim. Menunggu pengesahan Admin Dinas.</Note>}
      {s === 'resolved' && <Note icon={CheckCircle2} tone="text-emerald-700">Hasil pekerjaan telah disahkan. Laporan selesai.</Note>}

      <Modal open={!!modal} onClose={close} title={modal === 'resolution' ? 'Kirim bukti penyelesaian' : 'Mulai penanganan'}
        footer={<Footer onClose={close} busy={busy} label={modal === 'resolution' ? 'Kirim untuk disahkan' : 'Simpan'} onSubmit={submit} />}>
        <div className="space-y-4">
          <Field label={modal === 'resolution' ? 'Deskripsi hasil pekerjaan' : 'Catatan tindak lanjut'} required={modal === 'resolution'}
            error={errors.description || errors.notes} hint="Catatan ini terlihat oleh pelapor.">
            <textarea className="input min-h-[100px]" value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder={modal === 'resolution' ? 'Lubang jalan sudah ditambal dan diratakan.' : 'Petugas sedang menuju lokasi.'} />
          </Field>
          {modal === 'resolution' && (
            <Field label="Foto bukti penyelesaian" required>
              <PhotoPicker files={photos} onChange={setPhotos} error={photoErr || errors.photos} onError={setPhotoErr} />
            </Field>
          )}
        </div>
      </Modal>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Admin Dinas                                                         */
/* ------------------------------------------------------------------ */
export function DepartmentAdminActions({ report, onChanged }) {
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [officers, setOfficers] = useState([]);
  const { busy, errors, run, setErrors } = useAction(onChanged);

  useEffect(() => {
    if ((modal === 'assign' || modal === 'reassign') && report.department) {
      api(`/departments/${report.department.id}/officers?is_active=true`).then((r) => setOfficers(r.data)).catch(() => {});
    }
  }, [modal, report.department]);

  const open = (m, init = {}) => { setErrors({}); setForm(init); setModal(m); };
  const close = () => setModal(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const s = report.status;
  const officer = report.assigned_officer;

  const assign = () => run(() => api(`/reports/${report.id}/officer-assignment`, {
    method: 'POST', body: { officer_id: form.officer_id, notes: form.notes || undefined, reason: form.reason || undefined },
  })).then((ok) => ok && close());

  const doReturn = () => run(() => api(`/reports/${report.id}/return`, {
    method: 'POST',
    body: { reason: form.reason, notes: form.notes || undefined, expected_follow_up_year: form.year ? Number(form.year) : undefined },
  })).then((ok) => ok && close());

  const review = (decision) => run(() => api(`/reports/${report.id}/resolution-review`, {
    method: 'POST', body: { decision, notes: form.notes || undefined },
  })).then((ok) => ok && close());

  return (
    <Panel title="Tindak lanjut dinas" tone="ring-1 ring-accent/20">
      {s === 'assigned_to_department' && (
        <>
          <p className="text-sm text-slate-600">Laporan disalurkan ke dinas Anda. Tunjuk petugas aktif, atau kembalikan ke admin bila tidak dapat ditangani.</p>
          <button className="btn-primary w-full" onClick={() => open('assign')}><UserPlus className="h-4 w-4" /> Tugaskan Petugas</button>
        </>
      )}
      {['assigned_to_officer', 'in_progress'].includes(s) && officer && (
        <button className="btn-secondary w-full" onClick={() => open('reassign')}><Repeat className="h-4 w-4" /> Ganti Petugas</button>
      )}
      {['assigned_to_department', 'assigned_to_officer'].includes(s) && (
        <button className="btn w-full border border-orange-200 text-orange-700 hover:bg-orange-50" onClick={() => open('return')}>
          <Undo2 className="h-4 w-4" /> Kembalikan ke Admin
        </button>
      )}
      {s === 'in_progress' && <Note icon={Hourglass}>Menunggu petugas mengirim bukti penyelesaian.</Note>}
      {s === 'pending_verification' && (
        <>
          <p className="text-sm text-slate-600">Petugas mengirim hasil pekerjaan. Periksa bukti pada bagian “Bukti penyelesaian”.</p>
          <button className="btn-primary w-full" onClick={() => open('approve')}><ShieldCheck className="h-4 w-4" /> Sahkan Selesai</button>
          <button className="btn w-full border border-rose-200 text-rose-600 hover:bg-rose-50" onClick={() => open('rework')}>
            <RotateCcw className="h-4 w-4" /> Kembalikan ke Petugas
          </button>
        </>
      )}
      {['returned', 'deferred'].includes(s) && <Note icon={Undo2}>Laporan berada di Admin LaporWarga untuk ditinjau / ditunda.</Note>}
      {s === 'resolved' && <Note icon={CheckCircle2} tone="text-emerald-700">Laporan telah disahkan selesai.</Note>}

      <Modal open={modal === 'assign' || modal === 'reassign'} onClose={close} title={modal === 'assign' ? 'Tugaskan petugas' : 'Ganti petugas'}
        footer={<Footer onClose={close} busy={busy} onSubmit={assign} />}>
        <div className="space-y-4">
          {modal === 'reassign' && officer && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">Petugas saat ini: <b>{officer.name}</b></p>}
          <Field label="Pilih petugas aktif dinas Anda" required error={errors.officer_id}>
            <select className="input" value={form.officer_id || ''} onChange={set('officer_id')}>
              <option value="">— Pilih petugas —</option>
              {officers.filter((o) => o.id !== officer?.id).map((o) => (
                <option key={o.id} value={o.id}>{o.name} · {o.active_assignments} tugas aktif</option>
              ))}
            </select>
          </Field>
          {officers.length === 0 && <p className="text-xs text-amber-700">Belum ada petugas aktif. Tambahkan di menu Petugas Dinas.</p>}
          {modal === 'reassign' && (
            <Field label="Alasan penggantian" required error={errors.reason}>
              <textarea className="input" value={form.reason || ''} onChange={set('reason')} placeholder="Petugas sebelumnya sedang cuti." />
            </Field>
          )}
          <Field label="Catatan untuk petugas (opsional)">
            <textarea className="input" value={form.notes || ''} onChange={set('notes')} placeholder="Mohon lakukan pengecekan lokasi." />
          </Field>
        </div>
      </Modal>

      <Modal open={modal === 'return'} onClose={close} title="Kembalikan laporan ke Admin LaporWarga"
        footer={<Footer onClose={close} busy={busy} label="Kembalikan" onSubmit={doReturn} />}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Gunakan bila dinas tidak dapat menangani (mis. anggaran belum tersedia atau bukan kewenangan). Admin akan menunda atau menyalurkan ulang.</p>
          <Field label="Alasan" required error={errors.reason}>
            <textarea className="input min-h-[90px]" value={form.reason || ''} onChange={set('reason')} placeholder="Anggaran perbaikan belum tersedia" />
          </Field>
          <Field label="Estimasi tahun tindak lanjut (opsional)" error={errors.expected_follow_up_year}>
            <select className="input" value={form.year || ''} onChange={set('year')}>
              <option value="">— Tidak ada —</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Field label="Catatan / rekomendasi tindak lanjut">
            <textarea className="input" value={form.notes || ''} onChange={set('notes')} placeholder="Diusulkan dalam anggaran tahun berikutnya" />
          </Field>
        </div>
      </Modal>

      <Modal open={modal === 'approve' || modal === 'rework'} onClose={close}
        title={modal === 'approve' ? 'Sahkan penyelesaian' : 'Kembalikan pekerjaan ke petugas'}
        footer={<Footer onClose={close} busy={busy} danger={modal === 'rework'} label={modal === 'approve' ? 'Sahkan selesai' : 'Kembalikan'}
          onSubmit={() => review(modal === 'approve' ? 'approve' : 'return')} />}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {modal === 'approve'
              ? 'Laporan akan berstatus Selesai dan pelapor menerima notifikasi.'
              : 'Status kembali menjadi Ditangani dan petugas menerima catatan perbaikan.'}
          </p>
          <Field label={modal === 'approve' ? 'Catatan (opsional)' : 'Catatan perbaikan'} required={modal === 'rework'} error={errors.notes}>
            <textarea className="input min-h-[90px]" value={form.notes || ''} onChange={set('notes')}
              placeholder={modal === 'approve' ? 'Bukti sesuai dan pekerjaan selesai' : 'Tambalan belum rata, mohon dirapikan.'} />
          </Field>
        </div>
      </Modal>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Admin LaporWarga                                                    */
/* ------------------------------------------------------------------ */
export function AdminActions({ report, onChanged }) {
  const router = useRouter();
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [departments, setDepartments] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const { busy, errors, run, setErrors } = useAction(onChanged);

  useEffect(() => {
    if (modal === 'distribute' || modal === 'redistribute') {
      api('/departments?is_active=true').then((r) => setDepartments(r.data)).catch(() => {});
      api(`/categories/${report.category.id}`).then((r) => setRecommended((r.data.departments || []).map((d) => d.id))).catch(() => {});
    }
  }, [modal, report.category.id]);

  const open = (m, init = {}) => { setErrors({}); setForm(init); setModal(m); };
  const close = () => setModal(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const changeStatus = (status, extra = {}) =>
    run(() => api(`/reports/${report.id}/status`, { method: 'PATCH', body: { status, ...extra } })).then((ok) => ok && close());
  const post = (path, body) => run(() => api(`/reports/${report.id}/${path}`, { method: 'POST', body })).then((ok) => ok && close());

  const s = report.status;
  const sorted = [...departments].sort((a, b) => recommended.includes(b.id) - recommended.includes(a.id));

  return (
    <>
      <Panel title="Verifikasi & penyaluran" tone="ring-1 ring-accent/20">
        {s === 'submitted' && (
          <button className="btn-primary w-full" disabled={busy} onClick={() => changeStatus('under_review')}>
            <Search className="h-4 w-4" /> Mulai Periksa
          </button>
        )}
        {s === 'under_review' && (
          <>
            <button className="btn-primary w-full" onClick={() => open('verify')}><BadgeCheck className="h-4 w-4" /> Verifikasi</button>
            <button className="btn w-full border border-rose-200 text-rose-600 hover:bg-rose-50" onClick={() => open('reject')}>
              <XCircle className="h-4 w-4" /> Tolak
            </button>
          </>
        )}
        {s === 'verified' && (
          <button className="btn-primary w-full" onClick={() => open('distribute')}><Building2 className="h-4 w-4" /> Salurkan ke Dinas</button>
        )}
        {s === 'assigned_to_department' && (
          <>
            <Note icon={Hourglass}>Menunggu {report.department?.name || 'dinas'} menunjuk petugas.</Note>
            <button className="btn-secondary w-full" onClick={() => open('redistribute')}><Repeat className="h-4 w-4" /> Alihkan Dinas</button>
          </>
        )}
        {['assigned_to_officer', 'in_progress', 'pending_verification'].includes(s) && (
          <Note icon={Hourglass}>Laporan ditangani {report.department?.name}. Penugasan petugas dan pengesahan dilakukan Admin Dinas.</Note>
        )}
        {s === 'returned' && (
          <>
            <div className="rounded-xl bg-orange-50 px-3 py-2 text-sm text-orange-800">
              <b>Dikembalikan dinas:</b> {report.return_reason}
              {report.expected_follow_up_year && <> · estimasi {report.expected_follow_up_year}</>}
            </div>
            <button className="btn-primary w-full" onClick={() => open('defer', { reason: report.return_reason || '', year: report.expected_follow_up_year || '' })}>
              <PauseCircle className="h-4 w-4" /> Tetapkan Ditunda
            </button>
            <button className="btn-secondary w-full" onClick={() => open('reroute', { to: 'verified' })}><Repeat className="h-4 w-4" /> Evaluasi & Salurkan Ulang</button>
          </>
        )}
        {s === 'deferred' && (
          <>
            <div className="rounded-xl bg-stone-100 px-3 py-2 text-sm text-stone-700">
              <b>Ditunda:</b> {report.deferred?.reason}{report.deferred?.expected_follow_up_year && <> · estimasi {report.deferred.expected_follow_up_year}</>}
            </div>
            <button className="btn-primary w-full" onClick={() => open('reactivate', { to: 'verified' })}><RotateCcw className="h-4 w-4" /> Aktifkan Kembali</button>
          </>
        )}
        {s === 'resolved' && <Note icon={CheckCircle2} tone="text-emerald-700">Disahkan selesai oleh dinas. Keberatan warga (jika ada) tampil di panel keberatan.</Note>}
        {s === 'rejected' && <Note icon={XCircle}>Laporan ditolak dan mencapai status akhir.</Note>}
      </Panel>

      <Panel title="Pengaturan">
        <button className="btn-secondary w-full" onClick={() => open('visibility', {
          visibility: report.visibility,
          ids: report.photos.filter((p) => p.is_public).map((p) => p.id),
        })}>
          {report.visibility === 'public' ? <Globe2 className="h-4 w-4" /> : <Eye className="h-4 w-4" />} Atur visibilitas publik
        </button>
        <button className="btn w-full text-rose-600 hover:bg-rose-50" onClick={() => open('delete')}><Trash2 className="h-4 w-4" /> Hapus laporan</button>
      </Panel>

      <Modal open={modal === 'verify'} onClose={close} title="Verifikasi laporan"
        footer={<Footer onClose={close} busy={busy} label="Verifikasi" onSubmit={() => changeStatus('verified', { notes: form.notes || undefined })} />}>
        <p className="mb-4 text-sm text-slate-600">Laporan dinyatakan valid. Setelah ini, salurkan ke dinas yang berwenang.</p>
        <Field label="Catatan (opsional)"><textarea className="input" value={form.notes || ''} onChange={set('notes')} /></Field>
      </Modal>

      <Modal open={modal === 'reject'} onClose={close} title="Tolak laporan"
        footer={<Footer onClose={close} busy={busy} danger label="Tolak laporan" onSubmit={() => changeStatus('rejected', { reason: form.reason, notes: form.notes || undefined })} />}>
        <Field label="Alasan penolakan" required error={errors.reason} hint="Alasan akan dikirim ke pelapor.">
          <textarea className="input min-h-[110px]" value={form.reason || ''} onChange={set('reason')} placeholder="Contoh: Foto tidak menunjukkan permasalahan yang dilaporkan." />
        </Field>
      </Modal>

      <Modal open={modal === 'distribute' || modal === 'redistribute'} onClose={close} title={modal === 'distribute' ? 'Salurkan ke dinas' : 'Alihkan dinas'}
        footer={<Footer onClose={close} busy={busy} onSubmit={() => post('department-assignment', {
          department_id: form.department_id, notes: form.notes || undefined, reason: form.reason || undefined,
        })} />}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Kategori <b>{report.category.name}</b>{report.location.region ? <> · wilayah <b>{report.location.region}</b></> : null}. Pastikan dinas berwenang atas wilayah tersebut.</p>
          <Field label="Dinas tujuan" required error={errors.department_id}>
            <select className="input" value={form.department_id || ''} onChange={set('department_id')}>
              <option value="">— Pilih dinas aktif —</option>
              {sorted.filter((d) => d.id !== report.department?.id).map((d) => (
                <option key={d.id} value={d.id}>{recommended.includes(d.id) ? '★ ' : ''}{d.name} ({d.code}) · {d.officer_count} petugas</option>
              ))}
            </select>
          </Field>
          {recommended.length > 0 && <p className="text-xs text-slate-500">★ Direkomendasikan berdasarkan pemetaan kategori ke dinas.</p>}
          {modal === 'redistribute' && (
            <Field label="Alasan pengalihan" required error={errors.reason}>
              <textarea className="input" value={form.reason || ''} onChange={set('reason')} placeholder="Lokasi berada di luar kewenangan dinas sebelumnya." />
            </Field>
          )}
          <Field label="Catatan (opsional)">
            <textarea className="input" value={form.notes || ''} onChange={set('notes')} placeholder="Penyaluran berdasarkan kategori dan wilayah" />
          </Field>
        </div>
      </Modal>

      <Modal open={modal === 'defer'} onClose={close} title="Tetapkan laporan ditunda"
        footer={<Footer onClose={close} busy={busy} label="Tetapkan ditunda" onSubmit={() => post('defer', {
          reason: form.reason, expected_follow_up_year: form.year ? Number(form.year) : undefined, notes: form.notes || undefined,
        })} />}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Laporan tidak ditolak atau dihapus. Pelapor menerima notifikasi beserta estimasi tindak lanjut.</p>
          <Field label="Alasan penundaan" required error={errors.reason}>
            <textarea className="input" value={form.reason || ''} onChange={set('reason')} />
          </Field>
          <Field label="Estimasi tahun tindak lanjut" required error={errors.expected_follow_up_year}>
            <select className="input" value={form.year || ''} onChange={set('year')}>
              <option value="">— Pilih tahun —</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Field label="Catatan (opsional)"><textarea className="input" value={form.notes || ''} onChange={set('notes')} /></Field>
        </div>
      </Modal>

      <Modal open={modal === 'reroute' || modal === 'reactivate'} onClose={close}
        title={modal === 'reroute' ? 'Evaluasi laporan yang dikembalikan' : 'Aktifkan kembali laporan'}
        footer={<Footer onClose={close} busy={busy} onSubmit={() => (modal === 'reroute'
          ? changeStatus(form.to, { notes: form.notes || undefined })
          : post('reactivate', { to_status: form.to, notes: form.notes || undefined }))} />}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[['verified', 'Siap disalurkan', 'Langsung pilih dinas tujuan baru'], ['under_review', 'Periksa ulang', 'Koreksi kelengkapan laporan dahulu']].map(([v, t, d]) => (
              <button key={v} type="button" onClick={() => setForm({ ...form, to: v })}
                className={`rounded-xl border p-3 text-left ${form.to === v ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-slate-200'}`}>
                <p className="text-sm font-bold">{t}</p><p className="text-xs text-slate-500">{d}</p>
              </button>
            ))}
          </div>
          <Field label="Catatan (opsional)"><textarea className="input" value={form.notes || ''} onChange={set('notes')} /></Field>
        </div>
      </Modal>

      <Modal open={modal === 'visibility'} onClose={close} title="Visibilitas laporan publik"
        footer={<Footer onClose={close} busy={busy} onSubmit={() =>
          run(() => api(`/reports/${report.id}/visibility`, { method: 'PATCH', body: { visibility: form.visibility, public_photo_ids: form.ids } }))
            .then((ok) => ok && close())} />}>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            {[['private', Lock, 'Privat', 'Hanya pelapor, dinas, admin'], ['public', Globe2, 'Publik', 'Dapat dilihat pengguna lain']].map(([v, Icon, t, d]) => (
              <button key={v} type="button" onClick={() => setForm({
                ...form,
                visibility: v,
                ids: v === 'public' && !form.ids?.length ? report.photos.map((p) => p.id) : form.ids,
              })}
                className={`rounded-xl border p-3 text-left ${form.visibility === v ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-slate-200'}`}>
                <Icon className="h-5 w-5 text-accent" />
                <p className="mt-2 text-sm font-bold">{t}</p>
                <p className="text-xs text-slate-500">{d}</p>
              </button>
            ))}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="label mb-0">Foto yang layak ditampilkan publik</p>
              <button type="button" className="text-xs font-semibold text-accent hover:underline"
                onClick={() => setForm({ ...form, ids: form.ids?.length === report.photos.length ? [] : report.photos.map((p) => p.id) })}>
                {form.ids?.length === report.photos.length ? 'Kosongkan' : 'Pilih semua'}
              </button>
            </div>
            <p className="mb-2 text-xs text-slate-500">
              Klik foto untuk memilih. Termasuk foto bukti penyelesaian, agar tampil sebagai “sebelum & sesudah” di halaman depan.
              Jangan pilih foto yang memuat wajah, pelat nomor, atau data pribadi.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {report.photos.map((p) => {
                const on = form.ids?.includes(p.id);
                return (
                  <button key={p.id} type="button" onClick={() => setForm({ ...form, ids: on ? form.ids.filter((x) => x !== p.id) : [...(form.ids || []), p.id] })}
                    className={`relative aspect-square overflow-hidden rounded-xl ring-2 ${on ? 'ring-accent' : 'ring-transparent opacity-60'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt="" className="h-full w-full object-cover" />
                    {on && <CheckCircle2 className="absolute right-1 top-1 h-5 w-5 rounded-full bg-white text-accent" />}
                  </button>
                );
              })}
            </div>
            {form.visibility === 'public' && !form.ids?.length && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
                Belum ada foto yang dipilih. Laporan akan tampil di halaman depan tanpa foto.
              </p>
            )}
            <p className="mt-2 text-xs text-slate-500">Identitas pelapor tidak pernah ditampilkan pada laporan publik.</p>
          </div>
        </div>
      </Modal>

      <Modal open={modal === 'delete'} onClose={close} title="Hapus laporan?"
        footer={<Footer onClose={close} busy={busy} danger label="Hapus" onSubmit={async () => {
          if (await run(() => api(`/reports/${report.id}`, { method: 'DELETE' }))) router.replace('/laporan');
        }} />}>
        <p className="text-sm text-slate-600">Laporan <b>{report.report_number}</b> akan dihapus (soft delete). Riwayat status tetap tersimpan dan tindakan ini tercatat di audit log.</p>
      </Modal>
    </>
  );
}
