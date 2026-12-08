'use client';

import { useCallback, useEffect, useState } from 'react';
import { MessageSquareWarning, ShieldCheck, RotateCcw, ClipboardCheck } from 'lucide-react';
import { api } from '@/lib/client/api';
import { OBJECTION_STATUS, formatDateTime } from '@/lib/client/constants';
import { useToast } from '@/components/Providers';
import { Modal, Field, Spinner } from '@/components/ui';
import PhotoGallery from '@/components/PhotoGallery';

/** Riwayat pengajuan hasil pekerjaan petugas beserta keputusan Admin Dinas. */
export function ResolutionSubmissions({ reportId, version }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    api(`/reports/${reportId}/resolution-submissions`).then((r) => setItems(r.data)).catch(() => setItems([]));
  }, [reportId, version]);
  if (!items?.length) return null;
  return (
    <section className="card p-5">
      <h2 className="mb-4 flex items-center gap-2 font-bold text-emerald-700"><ClipboardCheck className="h-5 w-5" /> Bukti penyelesaian</h2>
      <ul className="space-y-5">
        {items.map((s) => (
          <li key={s.id} className="rounded-xl border border-slate-100 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><b>{s.officer.name}</b> · <span className="text-slate-500">{formatDateTime(s.submitted_at)}</span></p>
              {s.decision === 'approve' && <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">Disahkan</span>}
              {s.decision === 'return' && <span className="chip bg-rose-50 text-rose-700 ring-rose-200">Dikembalikan</span>}
              {!s.decision && <span className="chip bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200">Menunggu pengesahan</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-ink-700">{s.description}</p>
            {s.photos.length > 0 && <div className="mt-3"><PhotoGallery photos={s.photos} /></div>}
            {s.decision && (
              <p className={`mt-3 rounded-xl px-3 py-2 text-sm ${s.decision === 'approve' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>
                <b>{s.reviewed_by?.name}</b> ({formatDateTime(s.reviewed_at)}){s.review_notes ? `: ${s.review_notes}` : ''}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Keberatan warga: dilihat pelapor, Admin Dinas pemilik laporan, dan diputuskan Admin LaporWarga. */
export function ObjectionPanel({ report, role, version, onChanged }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/reports/${report.id}/objections`).then((r) => setItems(r.data)).catch(() => setItems([]));
  }, [report.id]);
  useEffect(load, [load, version]);

  if (!items?.length) return null;

  const decide = async () => {
    setBusy(true);
    setErrors({});
    try {
      const r = await api(`/objections/${modal.id}/review`, { method: 'POST', body: { decision: modal.decision, reason: reason || undefined } });
      toast.success(r.message);
      setModal(null);
      setReason('');
      load();
      await onChanged?.();
    } catch (e) { setErrors(e.errors || {}); toast.error(e.message); }
    setBusy(false);
  };

  const TITLES = {
    reject: ['Tolak keberatan', 'Alasan penolakan', 'Laporan tetap berstatus Selesai.'],
    request_clarification: ['Minta klarifikasi dinas', 'Pertanyaan untuk dinas', 'Admin Dinas menerima notifikasi dan dapat menanggapi lewat diskusi laporan.'],
    reopen: ['Buka kembali laporan', 'Catatan (opsional)', 'Status laporan kembali menjadi Diperiksa untuk ditinjau dan disalurkan ulang.'],
  };

  return (
    <section className="card p-5">
      <h2 className="mb-4 flex items-center gap-2 font-bold"><MessageSquareWarning className="h-5 w-5 text-amber-600" /> Keberatan warga</h2>
      <ul className="space-y-4">
        {items.map((o) => {
          const st = OBJECTION_STATUS[o.status];
          const open = ['pending', 'clarification_requested'].includes(o.status);
          return (
            <li key={o.id} className="rounded-xl border border-slate-100 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-500">{formatDateTime(o.created_at)}{role === 'admin' && <> · {o.citizen.name}</>}</p>
                <span className={`chip ${st.cls}`}>{st.label}</span>
              </div>
              <p className="mt-2 font-semibold">{o.reason}</p>
              {o.description && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{o.description}</p>}
              {o.photos.length > 0 && <div className="mt-3"><PhotoGallery photos={o.photos} /></div>}
              {o.decision_reason && (
                <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-ink-700">
                  <b>Tanggapan admin:</b> {o.decision_reason}
                </p>
              )}
              {role === 'admin' && open && report.status === 'resolved' && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className="btn-primary px-3 py-1.5 text-sm" onClick={() => setModal({ id: o.id, decision: 'reopen' })}><RotateCcw className="h-4 w-4" /> Buka kembali</button>
                  {o.status === 'pending' && (
                    <button className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setModal({ id: o.id, decision: 'request_clarification' })}><ShieldCheck className="h-4 w-4" /> Minta klarifikasi</button>
                  )}
                  <button className="btn px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50" onClick={() => setModal({ id: o.id, decision: 'reject' })}>Tolak</button>
                </div>
              )}
              {role === 'department_admin' && o.status === 'clarification_requested' && (
                <p className="mt-3 text-xs text-sky-700">Admin meminta klarifikasi dinas. Tanggapi melalui kolom diskusi di bawah.</p>
              )}
            </li>
          );
        })}
      </ul>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal ? TITLES[modal.decision][0] : ''}
        footer={<>
          <button className="btn-secondary" onClick={() => setModal(null)}>Batal</button>
          <button className={modal?.decision === 'reject' ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={decide}>{busy && <Spinner className="h-4 w-4" />} Simpan</button>
        </>}>
        {modal && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{TITLES[modal.decision][2]}</p>
            <Field label={TITLES[modal.decision][1]} required={modal.decision !== 'reopen'} error={errors.reason}>
              <textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
    </section>
  );
}
