'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, MessageSquareWarning } from 'lucide-react';
import { api, qs } from '@/lib/client/api';
import { useLiveRefresh } from '@/lib/client/realtime';
import { OBJECTION_STATUS, timeAgo } from '@/lib/client/constants';
import { PageHeader, PageLoader, EmptyState, Pagination, ErrorBox } from '@/components/ui';

const TABS = [
  ['pending,clarification_requested', 'Perlu ditinjau'],
  ['', 'Semua'],
  ['rejected', 'Ditolak'],
  ['reopened', 'Dibuka kembali'],
];

export default function ObjectionsPage() {
  const [tab, setTab] = useState(TABS[0][0]);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setResult(null);
    api(`/objections${qs({ status: tab, page })}`).then(setResult).catch((e) => setError(e.message));
  }, [tab, page]);
  useLiveRefresh(() => api(`/objections${qs({ status: tab, page })}`).then(setResult).catch(() => {}), (e) => e.type === 'objection');

  return (
    <>
      <PageHeader title="Keberatan Warga" subtitle="Antrean keberatan atas laporan yang telah disahkan selesai. Buka laporan untuk menolak, meminta klarifikasi dinas, atau membuka kembali." />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <button key={label} onClick={() => { setTab(k); setPage(1); }}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-accent text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>{label}</button>
        ))}
      </div>
      <div className="card overflow-hidden">
        {error ? <div className="p-4"><ErrorBox message={error} /></div> : !result ? <PageLoader /> : result.data.length === 0 ? (
          <EmptyState icon={MessageSquareWarning} title="Tidak ada keberatan" />
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {result.data.map((o) => (
                <Link key={o.id} href={`/laporan/${o.report.id}`} className="group flex items-center gap-4 px-5 py-4 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400">{o.report.report_number}</span>
                      <span className={`chip ${OBJECTION_STATUS[o.status].cls}`}>{OBJECTION_STATUS[o.status].label}</span>
                    </div>
                    <p className="mt-1 truncate font-bold group-hover:text-accent">{o.reason}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{o.report.title} · {o.citizen.name} · {timeAgo(o.created_at)}</p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-slate-300 group-hover:text-accent" />
                </Link>
              ))}
            </div>
            <Pagination meta={result.meta} onChange={setPage} />
          </>
        )}
      </div>
    </>
  );
}
