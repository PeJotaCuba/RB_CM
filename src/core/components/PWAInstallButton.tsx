import React, { useState } from 'react';
import { Download, Smartphone, Check, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { cn } from '../utils/cn';

interface PWAInstallButtonProps {
  compact?: boolean;
  showStatusWhenUnavailable?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showStatusWhenUnavailable = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (!showStatusWhenUnavailable) return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <Check className="h-4 w-4" />
        <span>Aplicación instalada en este dispositivo</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Instalar RadioControl como aplicación"
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0',
          compact ? 'h-10 w-10 p-0' : 'px-3.5 py-2 text-xs w-full'
        )}
      >
        <Download className="h-4 w-4 shrink-0" />
        {!compact && <span>Instalar aplicación</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Cómo instalar en iPhone o iPad"
          className={cn(
            'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0',
            compact ? 'h-10 w-10 p-0' : 'px-3.5 py-2 text-xs w-full'
          )}
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          {!compact && <span>Instalar en iOS</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Instalar en iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <li>1. Toca el botón <strong>Compartir</strong> en la barra de Safari.</li>
                <li>2. Desliza hacia abajo y selecciona <strong>Agregar a inicio</strong>.</li>
                <li>3. Confirma con <strong>Agregar</strong> para usarla sin conexión.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (showStatusWhenUnavailable) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Usa el menú de tu navegador (Chrome / Edge: icono de instalar en la barra de direcciones) para instalarla en escritorio o móvil.
      </p>
    );
  }

  return null;
};
