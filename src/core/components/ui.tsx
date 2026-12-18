import React from 'react';
import { cn } from '../utils/cn';

export const RadioBayamoBrandMark: React.FC<{ className?: string; accentRed?: boolean }> = ({
  className,
  accentRed = false,
}) => (
  <svg
    viewBox="0 0 36 32"
    fill="none"
    aria-hidden="true"
    className={cn('shrink-0', className)}
  >
    <rect x="2" y="12" width="3.5" height="8" rx="1.75" fill="currentColor" fillOpacity="0.9" />
    <rect x="9" y="6" width="3.5" height="20" rx="1.75" fill="currentColor" />
    <rect x="16" y="2" width="3.5" height="28" rx="1.75" fill="currentColor" />
    <rect x="23" y="7" width="3.5" height="18" rx="1.75" fill="currentColor" />
    <rect
      x="30"
      y="12"
      width="3.5"
      height="8"
      rx="1.75"
      fill={accentRed ? '#B34242' : 'currentColor'}
      fillOpacity={accentRed ? 1 : 0.9}
    />
  </svg>
);

export const SurfaceCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <section
    className={cn(
      'rounded-2xl border border-[#DCE4F0] bg-white shadow-[0_1px_3px_rgba(27,56,97,0.05)]',
      'dark:border-slate-800 dark:bg-slate-900 dark:shadow-none',
      className
    )}
  >
    {children}
  </section>
);

export type RBButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerOutline' | 'ghost';

interface RBButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: RBButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}

export const RBButton = React.forwardRef<HTMLButtonElement, RBButtonProps>(
  ({ variant = 'secondary', size = 'md', className, children, ...props }, ref) => {
    const variantClasses: Record<RBButtonVariant, string> = {
      primary:
        'bg-[#25589D] text-white border border-[#1E4A87] hover:bg-[#1D4680] shadow-[0_1px_2px_rgba(37,88,157,0.2)] dark:bg-[#376DB5] dark:hover:bg-[#25589D]',
      secondary:
        'bg-white text-[#1B3861] border border-[#CBD7EA] hover:bg-[#F4F7FC] hover:border-[#B5C6E0] dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
      danger:
        'bg-[#A33737] text-white border border-[#8A2C2C] hover:bg-[#8A2C2C] shadow-[0_1px_2px_rgba(163,55,55,0.2)]',
      dangerOutline:
        'bg-white text-[#A33737] border border-[#E5BEBE] hover:bg-[#FBECEC] dark:bg-slate-900 dark:text-red-400 dark:border-red-900/70 dark:hover:bg-red-950/40',
      ghost:
        'bg-transparent text-[#4B6182] border border-transparent hover:bg-[#E6EEF9] hover:text-[#193766] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
    };

    const sizeClasses = {
      sm: 'h-9 px-3 text-xs rounded-lg',
      md: 'h-10 px-4 text-xs rounded-xl',
      lg: 'h-11 px-5 text-xs sm:text-sm rounded-xl',
    };

    return (
      <button
        ref={ref}
        {...props}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25589D] focus-visible:ring-offset-1',
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
      >
        {children}
      </button>
    );
  }
);
RBButton.displayName = 'RBButton';

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-1">
    <div className="min-w-0">
      <h1 className="font-display text-xl sm:text-[26px] font-extrabold tracking-tight text-[#153057] dark:text-slate-100 leading-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-0.5 text-sm text-[#5B708F] dark:text-slate-400 truncate">
          {subtitle}
        </p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const SegmentedControl = <T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: ReadonlyArray<{
    id: T;
    label: string;
    icon?: React.ReactNode;
    guideKey?: string;
    guideTitle?: string;
    guideTip?: string;
  }>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) => (
  <div
    className={cn(
      'inline-flex items-center rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-1 dark:border-slate-800 dark:bg-slate-950',
      className
    )}
  >
    {options.map((opt) => {
      const active = value === opt.id;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          data-guide-key={opt.guideKey}
          data-guide-title={opt.guideTitle}
          data-guide-tip={opt.guideTip}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
            active
              ? 'bg-[#25589D] text-white shadow-xs'
              : 'text-[#445A7A] hover:text-[#153057] dark:text-slate-300 dark:hover:text-white'
          )}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </button>
      );
    })}
  </div>
);

export const fieldClassName =
  'h-10 rounded-xl border border-[#CBD7EA] bg-white px-3 text-sm text-[#1B3861] placeholder:text-[#7E90AC] focus:border-[#25589D] focus:outline-none focus:ring-2 focus:ring-[#25589D]/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500';
