import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'lectern-gradient-btn bg-indigo-700 text-white border border-slate-900',
  secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-100 hover:border-slate-500',
  ghost: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 border border-transparent',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 border border-rose-800',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 active:translate-y-px disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export interface BadgeProps {
  children: ReactNode;
  tone?: 'slate' | 'indigo' | 'emerald' | 'amber';
}

const badgeTones: Record<NonNullable<BadgeProps['tone']>, string> = {
  slate: 'bg-slate-100 text-slate-700 border border-slate-300',
  indigo: 'bg-indigo-50 text-indigo-800 border border-indigo-300',
  emerald: 'bg-emerald-50 text-emerald-800 border border-emerald-300',
  amber: 'bg-amber-50 text-amber-800 border border-amber-300',
};

export function Badge({ children, tone = 'slate' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold ${badgeTones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({ className = '', children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`border border-slate-300 bg-white transition-all duration-150 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface RollingTriangleLoaderProps {
  label?: string;
  sublabel?: string;
  fullScreen?: boolean;
  compact?: boolean;
}

export function RollingTriangleLoader({
  label = '載入與排版中…',
  sublabel,
  fullScreen = false,
  compact = false,
}: RollingTriangleLoaderProps) {
  const inner = (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'gap-2 py-4' : 'gap-3 py-6'
      }`}
    >
      <svg
        width={compact ? 140 : 196}
        height={compact ? 52 : 68}
        viewBox="0 0 180 64"
        aria-label={label}
        role="img"
      >
        <defs>
          <linearGradient id="lectern-tri-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0a4742" />
            <stop offset="50%" stopColor="#12766e" />
            <stop offset="100%" stopColor="#1b9a8f" />
          </linearGradient>
        </defs>
        <line x1="16" y1="50" x2="164" y2="50" stroke="#cbd5e1" strokeWidth="2" />
        <line
          x1="16"
          y1="50"
          x2="164"
          y2="50"
          stroke="#12766e"
          strokeWidth="2"
          strokeDasharray="8 6"
          className="lectern-track-dash"
        />
        <g transform="translate(90, 41)">
          <g className="lectern-triangle-glide">
            <g className="lectern-triangle-roll">
              <polygon
                points="0,-16 13.86,8 -13.86,8"
                fill="url(#lectern-tri-grad)"
                fillOpacity="0.18"
                stroke="url(#lectern-tri-grad)"
                strokeWidth="2.5"
                strokeLinejoin="miter"
              />
              <circle cx="0" cy="0" r="2.2" fill="#0f172a" />
            </g>
          </g>
        </g>
      </svg>
      <div className="space-y-1">
        <div className={`${compact ? 'text-xs' : 'text-sm'} font-bold tracking-wide text-slate-900`}>
          {label}
        </div>
        {sublabel && <div className="text-xs text-slate-500">{sublabel}</div>}
      </div>
      <div className={`${compact ? 'w-32' : 'w-52'} h-1 overflow-hidden bg-slate-200`}>
        <div className="h-full w-full lectern-gradient-bar" />
      </div>
    </div>
  );

  if (!fullScreen) {
    return <div className="lectern-enter">{inner}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-sm border-2 border-slate-900 bg-white opacity-100 shadow-[8px_8px_0px_#0f172a]">
        <div className="h-1.5 w-full lectern-gradient-bar" />
        <div className="px-6 py-4 bg-white">{inner}</div>
      </div>
    </div>
  );
}
