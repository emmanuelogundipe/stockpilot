import { cn } from '../../lib/cn';

const PALETTE = [
  'bg-brand-100 text-brand-800',
  'bg-sky-100 text-sky-800',
  'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-800',
  'bg-rose-100 text-rose-800',
  'bg-teal-100 text-teal-800',
];

const SIZES = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function UserAvatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  role?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const index = name.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) % PALETTE.length;
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-bold ring-2 ring-white/20',
        SIZES[size],
        PALETTE[index],
        className,
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </div>
  );
}
