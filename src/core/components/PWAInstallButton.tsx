import React, { useState } from 'react';
import { Download, Smartphone, Check, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { cn } from '../utils/cn';

interface PWAInstallButtonProps {
  compact?: boolean;
  showStatusWhenUnavailable?: boolean;
  onDarkSidebar?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showStatusWhenUnavailable = false,
  onDarkSidebar = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (!showStatusWhenUnavailable) return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#25589D] dark:text-blue-400">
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
        title="Instalar RB Control Musical como aplicación"
        data-guide-key="pwa-install-btn"
        data-guide-title="Instalar aplicación"
        data-guide-tip="Instala RB Control Musical en tu computadora o móvil para abrirla sin internet desde el escritorio."
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors whitespace-nowrap shrink-0',
          onDarkSidebar
            ? 'bg-white text-[#193766] hover:bg-blue-50'
            : 'bg-[#25589D] text-white hover:bg-[#1D4680]',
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
          data-guide-key="pwa-install-ios-btn"
          data-guide-title="Instalar en iOS"
          data-guide-tip="Muestra los pasos rápidos para añadir RB Control Musical a la pantalla de inicio en iPhone o iPad."
          className={cn(
            'inline-flex items-center justify-center gap-2 rounded-xl border font-semibold transition-colors whitespace-nowrap shrink-0',
            onDarkSidebar
              ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
              : 'border-[#CBD7EA] text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800',
            compact ? 'h-10 w-10 p-0' : 'px-3.5 py-2 text-xs w-full'
          )}
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          {!compact && <span>Instalar en iOS</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/55 p-4 backdrop-blur-xs text-[#1B3861]">
            <div className="w-full max-w-sm rounded-2xl border border-[#DCE4F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                  Instalar RB Control Musical en iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#4B6182] dark:text-slate-300">
                <li>1. Toca el botón <strong>Compartir</strong> en la barra de Safari.</li>
                <li>2. Desliza hacia abajo y selecciona <strong>Agregar a inicio</strong>.</li>
                <li>3. Confirma con <strong>Agregar</strong> para usarla sin conexión.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#25589D] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4680] transition-colors"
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
      <p className="text-xs text-[#556987] dark:text-slate-400">
        Usa el menú de tu navegador (Chrome / Edge: icono de instalar en la barra de direcciones) para instalarla en escritorio o móvil.
      </p>
    );
  }

  return null;
};
