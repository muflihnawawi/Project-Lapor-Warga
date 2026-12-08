'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, Pencil, Power } from 'lucide-react';
import { api, qs } from '@/lib/client/api';
import { formatDate } from '@/lib/client/constants';
import { useAuth, useToast } from '@/components/Providers';
import { PageHeader, PageLoader, EmptyState, Pagination, Modal, Field, Spinner, Avatar, ErrorBox } from '@/components/ui';

export default function OfficersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ is_active: '', search: '', page: 1 });
  const [search, setSearch] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/officers${qs(f)}`).then(setResult).catch((e) => setError(e.message));
  }, [f]);
  useEffect(() => { setResult(null); load(); }, [load]);

  const save = async () => {
    setBusy(true);
    setErrors({});
    const d = modal.data;
    try {
      if (modal.mode === 'create') {
        await api('/officers', { method: 'POST', body: { name: d.name, email: d.email, phone: d.phone || undefined, password: d.password } });
        toast.success('Akun petugas berhasil dibuat');
      } else {
        await api(`/officers/${d.id}`, { method: 'PATCH', body: { name: d.name, phone: d.phone || null } });
        toast.success('Data petugas diperbarui');
      }
      setModal(null);
      load();
    } catch (e) { setErrors(e.errors || {}); toast.error(e.message); }
    setBusy(false);
  };

  const toggle = async (o) => {
    try {
      const r = await api(`/officers/${o.id}/status`, { method: 'PATCH', body: { is_active: !o.is_active } });
      toast.success(r.message);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const setD = (k) => (e) => setModal({ ...modal, data: { ...modal.data, [k]: e.target.value } });

  return (
    <>
      <PageHeader title="Petugas Dinas" subtitle={`Kelola akun petugas ${user.department?.name || 'dinas Anda'}. Petugas hanya menangani laporan yang Anda tugaskan.`}
        action={<button className="btn-primary" onClick={() => { setErrors({}); setModal({ mode: 'create', data: {} }); }}><UserPlus className="h-4 w-4" /> Tambah petugas</button>} />

      <div className="card overflow-hidden">
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <form className="relative min-w-[200px] flex-1" onSubmit={(e) => { e.preventDefault(); setF({ ...f, search, page: 1 }); }}>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-10" placeholder="Cari nama atau email…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <select className="input w-auto" value={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.value, page: 1 })} aria-label="Status">
            <option value="">Semua status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>

        {error ? <div className="p-4"><ErrorBox message={error} /></div> : !result ? <PageLoader /> : result.data.length === 0 ? (
          <EmptyState title="Belum ada petugas" desc="Tambahkan petugas agar laporan dapat ditugaskan." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Petugas</th><th className="px-5 py-3">Telepon</th><th className="px-5 py-3 text-right">Tugas aktif</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Bergabung</th><th className="px-5 py-3 text-right">Aksi</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.data.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={o.name} className="h-9 w-9 text-xs" />
                        <div><p className="font-semibold">{o.name}</p><p className="text-xs text-slate-500">{o.email}</p></div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-500">{o.phone || '—'}</td>
                    <td className="px-5 py-3 text-right font-bold">{o.active_assignments}</td>
                    <td className="px-5 py-3">
                      <span className={`chip ${o.is_active ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-slate-100 text-slate-500 ring-slate-200'}`}>
                        {o.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-500">{formatDate(o.created_at)}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <button className="btn-ghost px-2.5 py-1.5" title="Ubah" onClick={() => { setErrors({}); setModal({ mode: 'edit', data: { ...o, phone: o.phone || '' } }); }}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button className={`btn-ghost px-2.5 py-1.5 ${o.is_active ? 'text-rose-600' : 'text-emerald-600'}`} title={o.is_active ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => toggle(o)}>
                          <Power className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination meta={result.meta} onChange={(p) => setF({ ...f, page: p })} />
          </div>
        )}
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.mode === 'create' ? 'Tambah petugas' : 'Ubah petugas'}
        footer={<><button className="btn-secondary" onClick={() => setModal(null)}>Batal</button><button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner className="h-4 w-4" />} Simpan</button></>}>
        {modal && (
          <div className="space-y-4">
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">Dinas: <b>{user.department?.name}</b></p>
            <Field label="Nama" error={errors.name} required><input className="input" value={modal.data.name || ''} onChange={setD('name')} /></Field>
            {modal.mode === 'create' ? (
              <Field label="Email" error={errors.email} required><input className="input" type="email" value={modal.data.email || ''} onChange={setD('email')} /></Field>
            ) : (
              <Field label="Email"><input className="input" value={modal.data.email} disabled /></Field>
            )}
            <Field label="Telepon" error={errors.phone}><input className="input" value={modal.data.phone || ''} onChange={setD('phone')} /></Field>
            {modal.mode === 'create' && (
              <Field label="Password awal" error={errors.password} required hint="Minimal 8 karakter. Minta petugas mengganti setelah login.">
                <input className="input" type="password" value={modal.data.password || ''} onChange={setD('password')} />
              </Field>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
