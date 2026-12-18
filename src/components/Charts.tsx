interface BarDatum {
  label: string;
  value: number;
  tone?: 'slate' | 'blue' | 'emerald' | 'amber' | 'rose';
}

const TONE_CLASS: Record<NonNullable<BarDatum['tone']>, string> = {
  slate: 'bg-slate-700',
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-600',
  rose: 'bg-rose-600',
};

export function HorizontalDistributionChart({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: BarDatum[];
}) {
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-slate-500 py-6">No records available for this distribution.</p>
      ) : (
        <div className="space-y-3">
          {data.map((item) => {
            const pct = Math.round((item.value / max) * 100);
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 font-medium truncate pr-3">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold">{item.value}</span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${TONE_CLASS[item.tone ?? 'blue']}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
