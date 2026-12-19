import React, { useEffect, useState } from 'react';
import { AlertTriangle, FolderOpen, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  getScopedDirectoryStatus,
  recoverScopedDirectoryPermission,
  SCOPE_LABELS,
  selectScopedDirectory,
  setScopedFolderSessionSkip,
  type FolderScope,
  type ScopedDirectoryStatus,
} from '../services/scopedFolderService';
import { RBButton } from './ui';

interface ScopedFolderGateModalProps {
  open: boolean;
  scope: FolderScope;
  title: string;
  description: string;
  initialStatus: ScopedDirectoryStatus;
  onComplete: (nextStatus: ScopedDirectoryStatus) => void;
  onClose?: () => void;
}

export const ScopedFolderGateModal: React.FC<ScopedFolderGateModalProps> = ({
  open,
  scope,
  title,
  description,
  initialStatus,
  onComplete,
  onClose,
}) => {
  const [status, setStatus] = useState<ScopedDirectoryStatus>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialStatus.statusMessage || null);

  useEffect(() => {
    if (open) {
      setStatus(initialStatus);
      setError(initialStatus.statusMessage || null);
    }
  }, [open, initialStatus]);

  if (!open) return null;

  const handleSelectFolder = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await selectScopedDirectory(scope);
      const next = await getScopedDirectoryStatus(scope);
      setStatus(next);
      if (res.success && next.state === 'valid') {
        onComplete(next);
        return;
      }
      if (!res.cancelled && res.error) {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await recoverScopedDirectoryPermission(scope);
      const next = await getScopedDirectoryStatus(scope);
      setStatus(next);
      if (res.success && next.state === 'valid') {
        onComplete(next);
        return;
      }
      if (res.error) setError(res.error);
    } finally {
      setBusy(false);
    }
  };

  const handleSkipForSession = () => {
    setScopedFolderSessionSkip(scope, true);
    onComplete(status);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <FolderOpen className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold leading-tight">{title}</h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Carpeta exclusiva · Modo {SCOPE_LABELS[scope]}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-sm text-[#314A6E]">
          <p className="leading-relaxed">{description}</p>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#DCE4EF] bg-[#F7FAFE] p-3 text-xs text-[#465B7C]">
            <ShieldCheck className="h-4 w-4 text-[#25589D] shrink-0 mt-0.5" />
            <span>
              Esta carpeta debe ser <strong>distinta</strong> a las carpetas asignadas a los demás
              modos (Usuario, Especialista y Administrador).
            </span>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-[#E5BEBE] bg-[#FBECEC] p-3 text-xs font-medium text-[#A33737]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
            <RBButton
              variant="secondary"
              size="md"
              onClick={handleSkipForSession}
              disabled={busy}
            >
              {status.supported ? 'Configurar después' : 'Continuar'}
            </RBButton>

            {status.state === 'needs_permission' && (
              <RBButton
                variant="secondary"
                size="md"
                onClick={() => void handleRecover()}
                disabled={busy}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Autorizar "{status.pendingFolderName}"
              </RBButton>
            )}

            {status.supported && (
              <RBButton
                variant="primary"
                size="md"
                onClick={() => void handleSelectFolder()}
                disabled={busy}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderOpen className="h-4 w-4" />
                )}
                {status.pendingFolderName ? 'Elegir otra carpeta' : 'Seleccionar carpeta'}
              </RBButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
