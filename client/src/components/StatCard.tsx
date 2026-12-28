import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  subtext?: string;
  icon: ReactNode;
  accent?: 'teal' | 'slate' | 'amber' | 'rose';
}

const ACCENT_BG = {
  teal: 'bg-brand-50 text-brand-700 border-brand-100',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-100',
  rose: 'bg-rose-50 text-rose-700 border-rose-100',
};

export function StatCard({ label, value, subtext, icon, accent = 'slate' }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${ACCENT_BG[accent]}`}>
          {icon}
        </div>
      </div>
      {subtext && <p className="mt-3 text-xs text-slate-500">{subtext}</p>}
    </div>
  );
}
