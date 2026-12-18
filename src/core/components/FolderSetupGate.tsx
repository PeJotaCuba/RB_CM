import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderKey,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  getDirectoryStatus,
  recoverDirectoryPermission,
  selectDefaultDirectory,
  setLocalFallbackAcknowledged,
  type DirectoryStatus,
} from '../services/fileExportService';
import { RadioBayamoBrandMark, RBButton, SurfaceCard } from './ui';

interface FolderSetupGateProps {
  stationName: string;
  initialStatus: DirectoryStatus;
  onComplete: (updatedStatus: DirectoryStatus) => void;
}

export const FOLDER_GATE_SESSION_SKIP_KEY = 'rb_folder_gate_session_skip';

export const FolderSetupGate: React.FC<FolderSetupGateProps> = ({
  stationName,
  initialStatus,
  onComplete,
}) => {
  const [status, setStatus] = useState<DirectoryStatus>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(
    initialStatus.statusMessage || null
  );
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryButtonRef.current?.focus();
  }, [status.state]);

  const handleChooseFolder = async () => {
    setBusy(true);
    setFeedbackError(null);
    try {
      const res = await selectDefaultDirectory();
      const nextStatus = await getDirectoryStatus();
      setStatus(nextStatus);

      if (res.success && nextStatus.state === 'valid') {
        onComplete(nextStatus);
        return;
      }

      if (res.blockedByBrowser) {
        setStatus({
          ...nextStatus,
          state: 'unsupported',
          hasConfiguredFolder: false,
          folderName: null,
          statusMessage: res.error,
        });
        setFeedbackError(res.error || null);
        return;
      }

      if (!res.cancelled && res.error) {
        setFeedbackError(res.error);
      } else if (res.cancelled) {
        setFeedbackError(
          'No se seleccionó ninguna carpeta. Ninguna carpeta quedó marcada como configurada.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverPermission = async () => {
    setBusy(true);
    setFeedbackError(null);
    try {
      const res = await recoverDirectoryPermission();
      const nextStatus = await getDirectoryStatus();
      setStatus(nextStatus);

      if (res.success && nextStatus.state === 'valid') {
        onComplete(nextStatus);
        return;
      }

      setFeedbackError(
        res.error ||
          'No se recuperó el permiso de escritura. Elige otra carpeta o usa el guardado local.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUseLocalDownloads = () => {
    if (status.state === 'unsupported') {
      setLocalFallbackAcknowledged(true);
    } else {
      try {
        sessionStorage.setItem(FOLDER_GATE_SESSION_SKIP_KEY, 'true');
      } catch {
        // ignore sessionStorage restrictions
      }
    }
    onComplete(status);
  };

  const isRecovery = status.state === 'needs_permission';
  const isUnsupported = status.state === 'unsupported';

  return (
    <div
      className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-gate-title"
      aria-describedby="folder-gate-desc"
    >
      <SurfaceCard className="w-full max-w-lg overflow-hidden shadow-xl border-[#DCE4F0] dark:border-slate-800">
        {/* Top Medium-Dark Blue Brand Header */}
        <div className="bg-[#1E4178] px-6 py-5 text-white flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 border border-white/15 shrink-0">
            <RadioBayamoBrandMark className="h-6 w-7" accentRed />
          </div>
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold tracking-tight truncate">
              {stationName}
            </p>
            <p className="text-xs text-blue-100/85">
              Preparación inicial para trabajo 100% sin conexión
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div
              className={
                isUnsupported
                  ? 'flex h-11 w-11 items-center justify-center rounded-xl bg-[#FBECEC] text-[#A33737] dark:bg-red-950/50 dark:text-red-400 shrink-0'
                  : 'flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/60 dark:text-blue-400 shrink-0'
              }
            >
              {isUnsupported ? (
                <AlertTriangle className="h-5 w-5" />
              ) : isRecovery ? (
                <FolderKey className="h-5 w-5" />
              ) : (
                <FolderOpen className="h-5 w-5" />
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <h1
                id="folder-gate-title"
                className="font-display text-lg font-extrabold text-[#153057] dark:text-slate-100 leading-snug"
              >
                {isUnsupported
                  ? 'Carpeta directa no disponible en este navegador'
                  : isRecovery
                  ? 'Recuperar acceso a tu carpeta de trabajo'
                  : 'Configura tu carpeta para PDF y respaldos JSON'}
              </h1>
              <p
                id="folder-gate-desc"
                className="text-sm text-[#4B6182] dark:text-slate-300 leading-relaxed"
              >
                {isUnsupported
                  ? 'Este navegador o dispositivo no permite elegir ni escribir directamente en una carpeta fija del sistema. Tus PDF y respaldos JSON seguirán guardándose o descargándose localmente sin internet.'
                  : isRecovery
                  ? `La carpeta «${status.pendingFolderName}» estaba seleccionada, pero el navegador requiere confirmar el permiso de escritura antes de continuar.`
                  : 'Elige una carpeta en tu dispositivo para guardar directamente los reportes PDF y respaldos JSON. Tu elección se recordará localmente mientras conserve el permiso.'}
              </p>
            </div>
          </div>

          {feedbackError && (
            <div
              role="alert"
              className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3 text-xs font-medium text-[#822828] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {feedbackError}
            </div>
          )}

          {/* Offline assurances */}
          <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#153057] dark:text-slate-200">
              <HardDrive className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
              <span>Tus datos actuales permanecen seguros en este dispositivo</span>
            </div>
            <ul className="space-y-1.5 text-xs text-[#5B708F] dark:text-slate-400 pl-6 list-disc">
              <li>
                Todos los programas, entregas e informes diarios/mensuales funcionan sin internet.
              </li>
              <li>
                Los PDF y respaldos JSON se generan íntegramente en tu navegador sin servidor.
              </li>
              {!isUnsupported && (
                <li>
                  No se marcará ninguna carpeta como configurada hasta verificar permisos de escritura reales.
                </li>
              )}
            </ul>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col gap-2.5 pt-1">
            {isUnsupported ? (
              <RBButton
                ref={primaryButtonRef}
                variant="primary"
                size="lg"
                disabled={busy}
                onClick={handleUseLocalDownloads}
                className="w-full"
              >
                <Download className="h-4 w-4" />
                Entendido, guardar o descargar localmente
              </RBButton>
            ) : isRecovery ? (
              <>
                <RBButton
                  ref={primaryButtonRef}
                  variant="primary"
                  size="lg"
                  disabled={busy}
                  onClick={handleRecoverPermission}
                  className="w-full"
                >
                  <RefreshCw className="h-4 w-4" />
                  Recuperar permiso de «{status.pendingFolderName}»
                </RBButton>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <RBButton
                    variant="secondary"
                    size="md"
                    disabled={busy}
                    onClick={handleChooseFolder}
                  >
                    <FolderOpen className="h-4 w-4 text-[#25589D]" />
                    Elegir otra carpeta
                  </RBButton>
                  <RBButton
                    variant="ghost"
                    size="md"
                    disabled={busy}
                    onClick={handleUseLocalDownloads}
                  >
                    <Download className="h-4 w-4" />
                    Usar descarga local
                  </RBButton>
                </div>
              </>
            ) : (
              <>
                <RBButton
                  ref={primaryButtonRef}
                  variant="primary"
                  size="lg"
                  disabled={busy}
                  onClick={handleChooseFolder}
                  className="w-full"
                >
                  <FolderOpen className="h-4 w-4" />
                  Elegir carpeta
                </RBButton>
                <RBButton
                  variant="secondary"
                  size="md"
                  disabled={busy}
                  onClick={handleUseLocalDownloads}
                  className="w-full"
                >
                  <Download className="h-4 w-4 text-[#25589D]" />
                  Guardar o descargar localmente sin carpeta fija
                </RBButton>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#5B708F] dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#25589D]" />
              Puedes cambiar o quitar la carpeta en cualquier momento desde Ajustes.
            </span>
            {status.state === 'valid' && (
              <span className="inline-flex items-center gap-1 text-[#25589D] font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Lista
              </span>
            )}
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
};
