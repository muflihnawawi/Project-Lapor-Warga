'use client';

import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/components/Providers';
import { EmptyState } from '@/components/ui';

export default function DepartmentLayout({ children }) {
  const { user } = useAuth();
  if (user?.role !== 'department_admin') {
    return <EmptyState icon={ShieldAlert} title="Akses ditolak" desc="Halaman ini hanya untuk Admin Dinas." />;
  }
  return children;
}
