import React, { useEffect, useState } from 'react';
import { Ban, Check, Clock3, MessageSquareText, X } from 'lucide-react';
import type { DeliveryStatus, Program } from '../../../core/types';
import { formatFullDateEs, getFrequencyLabel } from '../utils/scheduleUtils';
import { cn } from '../../../core/utils/cn';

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
        'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
    },
    {
      value: 'pending',
      label: 'Pendiente',
      desc: 'Aún no entregada (cuenta como pendiente)',
      icon: <Clock3 className="h-4 w-4" />,
      activeClass:
        'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
    },
    {
      value: 'no_emission',
      label: 'No salió al aire / Cancelada',
      desc: 'Se excluye del cálculo (no penaliza el %)',
      icon: <Ban className="h-4 w-4" />,
      activeClass:
        'border-slate-500 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {program.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {formatFullDateEs(date)} · Frecuencia {getFrequencyLabel(program)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                    className={cn(
                      'w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-colors min-h-[48px]',
                      selected
                        ? opt.activeClass
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    )}
                  >
                    <span className="mt-0.5 shrink-0">{opt.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug">{opt.label}</p>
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
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <MessageSquareText className="h-3.5 w-3.5 text-slate-400" />
              Nota u observación (opcional)
            </label>
            <textarea
              id="delivery-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Entregada tarde, repetición, cambio de musicalizador..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Guardando...' : 'Guardar cambio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
