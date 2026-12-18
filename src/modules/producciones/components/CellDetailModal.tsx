import React, { useEffect, useState } from 'react';
import { Ban, Check, Clock3, MessageSquareText, X } from 'lucide-react';
import { RBButton } from '../../../core/components/ui';
import type { DeliveryStatus, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { formatFullDateEs, getFrequencyLabel } from '../utils/scheduleUtils';

interface CellDetailModalProps {
  open: boolean;
  program: Program | null;
  date: string;
  currentStatus: DeliveryStatus;
  currentNote: string;
  onClose: () => void;
  onSave: (status: DeliveryStatus, note: string) => Promise<void>;
}

export const CellDetailModal: React.FC<CellDetailModalProps> = ({
  open,
  program,
  date,
  currentStatus,
  currentNote,
  onClose,
  onSave,
}) => {
  const [status, setStatus] = useState<DeliveryStatus>(currentStatus);
  const [note, setNote] = useState(currentNote);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setStatus(currentStatus);
      setNote(currentNote);
    }
  }, [open, currentStatus, currentNote]);

  if (!open || !program) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(status, note.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{
    value: DeliveryStatus;
    label: string;
    desc: string;
    icon: React.ReactNode;
    activeClass: string;
  }> = [
    {
      value: 'delivered',
      label: 'Entregada',
      desc: 'Producción recibida y lista para emisión',
      icon: <Check className="h-4 w-4" />,
      activeClass:
        'border-[#25589D] bg-[#E6EEF9] text-[#1B3C6E] dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-600',
    },
    {
      value: 'pending',
      label: 'Pendiente',
      desc: 'Aún no entregada (cuenta como pendiente)',
      icon: <Clock3 className="h-4 w-4" />,
      activeClass:
        'border-[#A33737] bg-[#FBECEC] text-[#822828] dark:bg-red-950/60 dark:text-red-200 dark:border-red-700',
    },
    {
      value: 'no_emission',
      label: 'No salió al aire / Cancelada',
      desc: 'Se excluye del cálculo (no penaliza el %)',
      icon: <Ban className="h-4 w-4" />,
      activeClass:
        'border-[#64748B] bg-[#EEF2F7] text-[#1E293B] dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F2342]/55 p-0 sm:p-4 backdrop-blur-xs">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-[#DCE4F0] bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E9EFF8] dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100 truncate">
              {program.name}
            </h3>
            <p className="mt-0.5 text-xs text-[#5B708F] dark:text-slate-400">
              {formatFullDateEs(date)} · Frecuencia {getFrequencyLabel(program)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#7E90AC] hover:bg-[#F4F7FC] hover:text-[#153057] dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300">
              Estado de entrega
            </label>
            <div className="space-y-2">
              {options.map((opt) => {
                const selected = status === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatus(opt.value)}
                    data-guide-key={`cell-modal-status-${opt.value}`}
                    data-guide-title={`Estado: ${opt.label}`}
                    data-guide-tip={opt.desc}
                    className={cn(
                      'w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-colors min-h-[48px]',
                      selected
                        ? opt.activeClass
                        : 'border-[#DCE4F0] bg-white hover:bg-[#F8FAFD] text-[#1B3861] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    )}
                  >
                    <span className="mt-0.5 shrink-0">{opt.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug">{opt.label}</p>
                      <p className="text-xs opacity-80 mt-0.5">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="delivery-note-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1B3861] dark:text-slate-300"
            >
              <MessageSquareText className="h-3.5 w-3.5 text-[#25589D]" />
              Nota u observación (opcional)
            </label>
            <textarea
              id="delivery-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              data-guide-key="cell-modal-note"
              data-guide-title="Nota u observación"
              data-guide-tip="Escribe aclaraciones sobre la entrega o emisión; las celdas con nota muestran un punto rojo indicador."
              placeholder="Ej. Entregada tarde, repetición, cambio de musicalizador..."
              className="mt-1.5 w-full rounded-xl border border-[#CBD7EA] bg-white px-3 py-2 text-sm text-[#1B3861] placeholder:text-[#7E90AC] focus:border-[#25589D] focus:outline-none focus:ring-2 focus:ring-[#25589D]/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <RBButton
              type="button"
              variant="secondary"
              onClick={onClose}
              data-guide-key="cell-modal-cancel"
              data-guide-title="Cancelar"
              data-guide-tip="Cierra esta ventana sin guardar cambios."
            >
              Cancelar
            </RBButton>
            <RBButton
              type="submit"
              variant="primary"
              disabled={saving}
              data-guide-key="cell-modal-save"
              data-guide-title="Guardar cambio"
              data-guide-tip="Aplica el estado seleccionado y la nota en la fecha elegida."
            >
              {saving ? 'Guardando...' : 'Guardar cambio'}
            </RBButton>
          </div>
        </form>
      </div>
    </div>
  );
};
