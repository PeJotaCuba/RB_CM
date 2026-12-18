import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { cn } from '../utils/cn';

interface PWAInstallButtonProps {
  compact?: boolean;
  headerAction?: boolean;
  showStatusWhenUnavailable?: boolean;
  showMobileGuide?: boolean;
  onDarkSidebar?: boolean;
}

const MOBILE_BANNER_DISMISS_KEY = 'rb_mobile_install_banner_dismissed_at';
const BANNER_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export const PWAInstallModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const {
    isInstallable,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInsideIframe,
    swReady,
    install,
  } = usePWAInstall();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleDirectInstall = async () => {
    const accepted = await install();
    if (accepted) {
      onClose();
    }
  };

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-[2px] text-[#1B3861]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white">
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3
                id="pwa-install-guide-title"
                className="font-display text-base font-bold leading-snug"
              >
                {isIOS
                  ? 'Instalar en iPhone o iPad'
                  : isAndroid
                  ? 'Instalar en teléfono o tablet Android'
                  : 'Instalar RB Control Musical'}
              </h3>
              <p className="text-xs text-blue-100/90 mt-0.5">
                Acceso directo en tu pantalla de inicio y uso 100% sin internet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar instrucciones de instalación"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isInstallable && (
            <div className="rounded-xl border border-[#B4CBE8] bg-[#ECF2FB] p-3.5 space-y-2.5 dark:border-blue-900/60 dark:bg-blue-950/40">
              <p className="text-xs font-semibold text-[#153057] dark:text-slate-100">
                Tu navegador ya permite instalación directa en 1 toque:
              </p>
              <button
                type="button"
                onClick={() => void handleDirectInstall()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#25589D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4680] transition-colors"
              >
                <Download className="h-4 w-4" />
                Instalar aplicación ahora
              </button>
            </div>
          )}

          {(isInAppBrowser || isInsideIframe) && (
            <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] p-3.5 text-xs text-[#822828] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200 space-y-1">
              <p className="font-bold inline-flex items-center gap-1.5">
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                Abre primero el enlace en tu navegador principal
              </p>
              <p className="leading-relaxed">
                {isInAppBrowser
                  ? 'Parece que abriste la app dentro de WhatsApp, Telegram u otra aplicación. Toca el menú (⋮ o Compartir) y selecciona «Abrir en Chrome» o «Abrir en Safari» para poder instalarla.'
                  : 'Si estás viendo la app dentro de un marco o vista previa, ábrela en una pestaña directa de Chrome (Android) o Safari (iPhone/iPad) para ver el botón de instalación nativo.'}
              </p>
            </div>
          )}

          {isIOS ? (
            <ol className="space-y-3 text-sm text-[#3F5475] dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  1
                </span>
                <div>
                  Abre esta página en <strong>Safari</strong> y toca el botón{' '}
                  <strong className="inline-flex items-center gap-1 text-[#153057] dark:text-white">
                    <Share className="h-3.5 w-3.5" /> Compartir
                  </strong>{' '}
                  en la barra inferior o superior.
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  2
                </span>
                <div>
                  Desliza hacia abajo en el menú y selecciona{' '}
                  <strong className="text-[#153057] dark:text-white">
                    Agregar a pantalla de inicio
                  </strong>
                  .
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  3
                </span>
                <div>
                  Pulsa <strong className="text-[#153057] dark:text-white">Agregar</strong>. Aparecerá el ícono de RB Control Musical y funcionará sin conexión.
                </div>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm text-[#3F5475] dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  1
                </span>
                <div>
                  En <strong>Chrome</strong>, <strong>Edge</strong> o <strong>Samsung Internet</strong>, toca el menú{' '}
                  <strong className="inline-flex items-center gap-0.5 text-[#153057] dark:text-white">
                    <MoreVertical className="h-3.5 w-3.5" />
                  </strong>{' '}
                  de la esquina del navegador.
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  2
                </span>
                <div>
                  Elige{' '}
                  <strong className="text-[#153057] dark:text-white">
                    Instalar aplicación
                  </strong>{' '}
                  o{' '}
                  <strong className="text-[#153057] dark:text-white">
                    Agregar a la pantalla principal
                  </strong>
                  .
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-xs font-bold font-mono text-white">
                  3
                </span>
                <div>
                  Confirma pulsando <strong className="text-[#153057] dark:text-white">Instalar</strong>. La app se abrirá en pantalla completa sin conexión a internet.
                </div>
              </li>
            </ol>
          )}

          <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] px-3.5 py-2.5 text-xs text-[#465B7C] dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 flex items-center gap-2">
            <CheckCircle2
              className={cn(
                'h-4 w-4 shrink-0',
                swReady ? 'text-[#25589D] dark:text-blue-400' : 'text-[#7E90AC]'
              )}
            />
            <span>
              {swReady
                ? 'Modo sin conexión listo: todos los datos e informes se guardan localmente.'
                : 'Preparando caché local para funcionamiento sin conexión...'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-[#25589D] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4680] transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  headerAction = false,
  showStatusWhenUnavailable = false,
  showMobileGuide = false,
  onDarkSidebar = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isMobile, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (!showStatusWhenUnavailable) return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#25589D] dark:text-blue-400">
        <Check className="h-4 w-4" />
        <span>Aplicación instalada en este dispositivo</span>
      </div>
    );
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && (isMobile || showMobileGuide)) {
        // Keep helpful guide accessible if browser couldn't present native prompt
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  if (isInstallable) {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title="Instalar RB Control Musical como aplicación"
          data-guide-key="pwa-install-btn"
          data-guide-title="Instalar aplicación"
          data-guide-tip="Instala RB Control Musical en tu computadora o móvil para abrirla sin internet desde el escritorio."
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition-colors whitespace-nowrap shrink-0',
            onDarkSidebar
              ? 'bg-white text-[#193766] hover:bg-blue-50'
              : 'bg-[#25589D] text-white hover:bg-[#1D4680]',
            headerAction
              ? 'h-9 px-2.5 text-xs shadow-xs'
              : compact
              ? 'h-10 w-10 p-0'
              : 'px-3.5 py-2 text-xs w-full'
          )}
        >
          <Download className="h-4 w-4 shrink-0" />
          {!compact && <span>{headerAction ? 'Instalar' : 'Instalar aplicación'}</span>}
        </button>

        <PWAInstallModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
      </>
    );
  }

  if (isIOS || isMobile || showMobileGuide) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          title={isIOS ? 'Cómo instalar en iPhone o iPad' : 'Cómo instalar en móvil'}
          data-guide-key="pwa-install-mobile-btn"
          data-guide-title="Instalar en móvil"
          data-guide-tip="Muestra los pasos rápidos para añadir RB Control Musical a la pantalla de inicio en Android o iPhone."
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors whitespace-nowrap shrink-0',
            onDarkSidebar
              ? 'border-white/25 bg-white/12 text-white hover:bg-white/20'
              : 'border-[#CBD7EA] text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800',
            headerAction
              ? 'h-9 px-2.5 text-xs'
              : compact
              ? 'h-10 w-10 p-0'
              : 'px-3.5 py-2 text-xs w-full'
          )}
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          {!compact && (
            <span>
              {headerAction ? 'Instalar' : isIOS ? 'Instalar en iOS' : 'Instalar en móvil'}
            </span>
          )}
        </button>

        <PWAInstallModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
      </>
    );
  }

  if (showStatusWhenUnavailable) {
    return (
      <>
        <div className="space-y-2">
          <p className="text-xs text-[#556987] dark:text-slate-400">
            Usa el icono de instalar en la barra de direcciones (Chrome / Edge) o el menú de tu navegador móvil para instalarla.
          </p>
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="text-xs font-semibold text-[#25589D] hover:text-[#1D4680] dark:text-blue-400"
          >
            Ver pasos de instalación móvil
          </button>
        </div>
        <PWAInstallModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
      </>
    );
  }

  return null;
};

export const MobileInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isMobile, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(MOBILE_BANNER_DISMISS_KEY);
      if (!raw) return false;
      const ts = Number(raw);
      return Number.isFinite(ts) && Date.now() - ts < BANNER_COOLDOWN_MS;
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed || !isMobile) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(MOBILE_BANNER_DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <div
        data-guide-ignore="true"
        className="lg:hidden mb-4 rounded-2xl border border-[#B4CBE8] bg-[#ECF2FB] px-3.5 py-2.5 shadow-xs dark:border-blue-900/60 dark:bg-blue-950/35 flex items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#25589D] text-white">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#153057] dark:text-slate-100 leading-tight">
              Instala la app en tu móvil
            </p>
            <p className="text-[11px] text-[#465B7C] dark:text-slate-300 truncate">
              {isInstallable
                ? 'Toca Instalar para abrirla sin internet desde tu pantalla.'
                : 'Añádela a tu pantalla de inicio para usarla sin conexión.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleAction()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#25589D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D4680] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            {isInstallable ? 'Instalar' : 'Cómo'}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ocultar aviso de instalación"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#556987] hover:bg-white/70 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <PWAInstallModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
    </>
  );
};
