import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { cn } from '../utils/cn';

interface OfflineIndicatorProps {
  darkSurface?: boolean;
  compact?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  darkSurface = false,
  compact = false,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      title="Sin conexión · Trabajando con datos locales"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0',
        darkSurface
          ? 'w-full border border-red-400/40 bg-red-500/20 text-red-100'
          : 'border border-[#F2C6C6] bg-[#FDECEC] text-[#C62828] dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300'
      )}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      {!compact && <span>Sin conexión · Local</span>}
    </div>
  );
};
