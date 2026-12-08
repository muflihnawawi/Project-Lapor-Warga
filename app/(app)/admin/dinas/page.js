'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Pencil, Trash2, Building2, Users, ClipboardList, Phone, MapPin } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useToast } from '@/components/Providers';
import { PageHeader, PageLoader, Modal, Field, Spinner, ErrorBox, EmptyState } from '@/components/ui';

const EMPTY = { code: '', name: '', description: '', region: '', contact: '', is_active: true };

export default function DepartmentsPage() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api('/departments').then((r) => setItems(r.data)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const save = async () => {
    setBusy(true);
    setErrors({});
    const { id, code, name, description, region, contact, is_active } = modal;
    const body = { code, name, description: description || null, region: region || null, contact: contact || null, is_active };
    try {
      if (id) await api(`/departments/${id}`, { method: 'PATCH', body });
      else await api('/departments', { method: 'POST', body });
      toast.success(id ? 'Data dinas diperbarui' : 'Dinas ditambahkan');
      setModal(null);
      load();
    } catch (e) { setErrors(e.errors || {}); toast.error(e.message); }
    setBusy(false);
  };

  const toggle = async (d) => {
    try {
      await api(`/departments/${d.id}`, { method: 'PATCH', body: { is_active: !d.is_active } });
      toast.success(d.is_active ? 'Dinas dinonaktifkan' : 'Dinas diaktifkan');
      load();
    } catch (e) { toast.error(e.message); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      const r = await api(`/departments/${confirm.id}`, { method: 'DELETE' });
      toast.success(r.message);
      setConfirm(null);
      load();
    } catch (e) { toast.error(e.message); }
    setBusy(false);
  };

  const set = (k) => (e) => setModal({ ...modal, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Manajemen Dinas" subtitle="Dinas tujuan penyaluran laporan. Dinas nonaktif tidak menerima penugasan baru; dinas yang memiliki riwayat hanya dapat dinonaktifkan."
        action={<button className="btn-primary" onClick={() => { setErrors({}); setModal({ ...EMPTY }); }}><Plus className="h-4 w-4" /> Tambah dinas</button>} />

      {error ? <ErrorBox message={error} /> : !items ? <PageLoader /> : items.length === 0 ? <EmptyState title="Belum ada dinas" /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((d) => (
            <div key={d.id} className={`card p-5 ${d.is_active ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent"><Building2 className="h-5 w-5" /></span>
                  <div>
                    <p className="font-bold">{d.name}</p>
                    <p className="font-mono text-xs text-slate-500">{d.code}</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2 py-1.5" onClick={() => { setErrors({}); setModal({ ...EMPTY, ...d, description: d.description || '', region: d.region || '', contact: d.contact || '' }); }} aria-label="Ubah"><Pencil className="h-4 w-4" /></button>
                  <button className="btn-ghost px-2 py-1.5 text-rose-600" onClick={() => setConfirm(d)} aria-label="Hapus"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              {d.description && <p className="mt-3 text-sm text-slate-600">{d.description}</p>}
              <div className="mt-3 space-y-1 text-xs text-slate-500">
                {d.region && <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {d.region}</p>}
                {d.contact && <p className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {d.contact}</p>}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
                <div className="flex gap-4">
                  <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4 text-slate-400" /> <b>{d.officer_count}</b> petugas aktif</span>
                  <Link href={`/laporan?department_id=${d.id}`} className="inline-flex items-center gap-1.5 hover:text-accent">
                    <ClipboardList className="h-4 w-4 text-slate-400" /> <b>{d.active_reports}</b> laporan aktif
                  </Link>
                </div>
                <button type="button" role="switch" aria-checked={d.is_active} onClick={() => toggle(d)} title={d.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  className={`relative h-6 w-11 rounded-full transition ${d.is_active ? 'bg-accent' : 'bg-slate-300'}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${d.is_active ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.id ? 'Ubah dinas' : 'Tambah dinas'}
        footer={<><button className="btn-secondary" onClick={() => setModal(null)}>Batal</button><button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner className="h-4 w-4" />} Simpan</button></>}>
        {modal && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Kode" required error={errors.code}><input className="input uppercase" maxLength={20} value={modal.code} onChange={set('code')} placeholder="PUPR" /></Field>
              <div className="sm:col-span-2"><Field label="Nama dinas" required error={errors.name}><input className="input" maxLength={150} value={modal.name} onChange={set('name')} /></Field></div>
            </div>
            <Field label="Deskripsi bidang" error={errors.description}><textarea className="input" maxLength={500} value={modal.description} onChange={set('description')} /></Field>
            <Field label="Wilayah kewenangan" error={errors.region}><input className="input" maxLength={150} value={modal.region} onChange={set('region')} /></Field>
            <Field label="Kontak" error={errors.contact}><input className="input" maxLength={150} value={modal.contact} onChange={set('contact')} placeholder="Telepon / email dinas" /></Field>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={modal.is_active} onChange={(e) => setModal({ ...modal, is_active: e.target.checked })} />
              Dinas aktif
            </label>
          </div>
        )}
      </Modal>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Hapus dinas?"
        footer={<><button className="btn-secondary" onClick={() => setConfirm(null)}>Batal</button><button className="btn-danger" disabled={busy} onClick={remove}>{busy && <Spinner className="h-4 w-4" />} Hapus</button></>}>
        <p className="text-sm text-slate-600">
          <b>{confirm?.name}</b> akan dihapus. Jika dinas sudah memiliki laporan, penugasan, atau akun, sistem hanya menonaktifkannya agar riwayat tetap utuh.
        </p>
      </Modal>
    </>
  );
}
