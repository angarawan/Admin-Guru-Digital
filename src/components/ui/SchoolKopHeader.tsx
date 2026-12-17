import React from 'react';

interface SchoolKopHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  rightMeta?: React.ReactNode;
  compact?: boolean;
  /** Gunakan true saat berada di dalam kontainer kertas putih statis (agar teks tidak menjadi putih saat dark mode) */
  forceLight?: boolean;
}

export const SchoolKopHeader: React.FC<SchoolKopHeaderProps> = ({
  title,
  subtitle,
  rightMeta,
  compact = false,
  forceLight = false,
}) => {
  const titleColor = forceLight ? 'text-slate-950' : 'text-slate-950 dark:text-white';
  const subtitleColor = forceLight ? 'text-slate-700' : 'text-slate-600 dark:text-slate-400';
  const metaColor = forceLight ? 'text-slate-700' : 'text-slate-700 dark:text-slate-300';
  const borderColor = forceLight ? 'border-slate-300' : 'border-slate-300 dark:border-slate-700';

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-lg overflow-hidden border border-slate-200/80 dark:border-slate-700 print:border-none print:rounded-none">
        <img
          src="/assets/kop_sekolah.png"
          alt="Kop Sekolah SMA Negeri 1 Tejakula"
          className={`w-full mx-auto h-auto object-contain block ${compact ? 'max-w-3xl' : 'max-w-4xl'}`}
        />
      </div>

      {rightMeta ? (
        <div className={`flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2.5 border-b ${borderColor}`}>
          <div className="text-center sm:text-left flex-1">
            <h2 className={`text-base sm:text-lg font-extrabold uppercase tracking-tight ${titleColor}`}>
              {title}
            </h2>
            {subtitle && (
              <div className={`text-xs mt-1 flex flex-wrap justify-center sm:justify-start gap-x-2.5 gap-y-1 ${subtitleColor}`}>
                {subtitle}
              </div>
            )}
          </div>
          <div className={`text-center sm:text-right text-[11px] shrink-0 border-l-0 sm:border-l sm:pl-4 ${borderColor} ${metaColor}`}>
            {rightMeta}
          </div>
        </div>
      ) : (
        <div className={`text-center pb-2.5 border-b ${borderColor}`}>
          <h2 className={`text-base sm:text-lg font-extrabold uppercase tracking-tight ${titleColor}`}>
            {title}
          </h2>
          {subtitle && (
            <div className={`text-xs mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 ${subtitleColor}`}>
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
