import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import { db, logAudit } from '../../../core/db/database';
import { restoreDefaultCatalog } from '../../../core/db/seed';
import type { FrequencyType, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { FREQUENCY_PRESETS, getFrequencyLabel } from '../utils/scheduleUtils';

interface CatalogViewProps {
  programs: Program[];
}

const WEEKDAY_CHECKBOXES: Array<{ day: number; short: string; label: string }> = [
  { day: 1, short: 'L', label: 'Lunes' },
  { day: 2, short: 'M', label: 'Martes' },
  { day: 3, short: 'X', label: 'Miércoles' },
  { day: 4, short: 'J', label: 'Jueves' },
  { day: 5, short: 'V', label: 'Viernes' },
  { day: 6, short: 'S', label: 'Sábado' },
  { day: 0, short: 'D', label: 'Domingo' },
];

export const CatalogView: React.FC<CatalogViewProps> = ({ programs }) => {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [freqFilter, setFreqFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Program | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [frequencyType, setFrequencyType] = useState<FrequencyType>('L-V');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [scheduleTime, setScheduleTime] = useState('');
  const [responsible, setResponsible] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');

  const filteredPrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return programs.filter((p) => {
      if (statusFilter === 'active' && !p.active) return false;
      if (statusFilter === 'archived' && p.active) return false;
      if (freqFilter !== 'ALL') {
        if (freqFilter === 'ESP' && !p.isSpecial) return false;
        if (freqFilter !== 'ESP' && p.frequencyType !== freqFilter) return false;
      }
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !(p.responsible || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [programs, searchQuery, statusFilter, freqFilter]);

  const openCreateModal = () => {
    setEditingProgram(null);
    setName('');
    setFrequencyType('L-V');
    setDaysOfWeek([1, 2, 3, 4, 5]);
    setScheduleTime('');
    setResponsible('');
    setNotes('');
    setActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (p: Program) => {
    setEditingProgram(p);
    setName(String(p.name));
    setFrequencyType(p.frequencyType);
    setDaysOfWeek([...p.daysOfWeek]);
    setScheduleTime(p.scheduleTime || '');
    setResponsible(p.responsible || '');
    setNotes(p.notes || '');
    setActive(p.active);
    setFormError('');
    setModalOpen(true);
  };

  const handleSelectPreset = (presetType: FrequencyType) => {
    setFrequencyType(presetType);
    const preset = FREQUENCY_PRESETS.find((f) => f.type === presetType);
    if (preset && presetType !== 'CUSTOM') {
      setDaysOfWeek([...preset.days]);
    }
  };

  const toggleCustomDay = (dayNum: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum]
    );
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = String(name).trim();
    if (!cleanName) {
      setFormError('El nombre del programa es obligatorio.');
      return;
    }

    const isSpecial = frequencyType === 'ESP';
    if (!isSpecial && daysOfWeek.length === 0) {
      setFormError('Selecciona al menos un día de emisión o marca como Especial (*).');
      return;
    }

    const now = new Date().toISOString();

    if (editingProgram?.id) {
      await db.programs.update(editingProgram.id, {
        name: cleanName,
        frequencyType,
        daysOfWeek: isSpecial ? [] : [...daysOfWeek],
        isSpecial,
        scheduleTime: scheduleTime.trim(),
        responsible: responsible.trim(),
        notes: notes.trim(),
        active,
        updatedAt: now,
      });
      await logAudit('program_update', `Programa actualizado: ${cleanName}`);
      showToast({
        title: 'Programa actualizado',
        description: cleanName,
        variant: 'success',
      });
    } else {
      const maxOrder = programs.reduce((acc, p) => Math.max(acc, p.orderIndex || 0), 0);
      const nextOrder = maxOrder + 1;
      await db.programs.add({
        code: `PRG-${String(nextOrder).padStart(3, '0')}`,
        name: cleanName,
        frequencyType,
        daysOfWeek: isSpecial ? [] : [...daysOfWeek],
        isSpecial,
        scheduleTime: scheduleTime.trim(),
        responsible: responsible.trim(),
        notes: notes.trim(),
        active,
        orderIndex: nextOrder,
        createdAt: now,
        updatedAt: now,
      });
      await logAudit('program_create', `Nuevo programa creado: ${cleanName}`);
      showToast({
        title: 'Programa creado',
        description: cleanName,
        variant: 'success',
      });
    }

    setModalOpen(false);
  };

  const handleToggleActive = async (p: Program) => {
    if (!p.id) return;
    const nextActive = !p.active;
    await db.programs.update(p.id, {
      active: nextActive,
      updatedAt: new Date().toISOString(),
    });
    await logAudit(
      nextActive ? 'program_reactivate' : 'program_archive',
      `${p.name} (${nextActive ? 'reactivado' : 'archivado'})`
    );
    showToast({
      title: nextActive ? 'Programa reactivado' : 'Programa archivado',
      description: nextActive
        ? `${p.name} vuelve a aparecer en la programación activa.`
        : `${p.name} fue archivado conservando su historial.`,
      variant: 'info',
    });
  };

  const handleMove = async (program: Program, direction: 'up' | 'down') => {
    const idx = filteredPrograms.findIndex((p) => p.id === program.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= filteredPrograms.length) return;

    const other = filteredPrograms[swapIdx];
    if (!program.id || !other.id) return;

    const orderA = program.orderIndex;
    const orderB = other.orderIndex;

    await db.transaction('rw', db.programs, async () => {
      await db.programs.update(program.id!, { orderIndex: orderB });
      await db.programs.update(other.id!, { orderIndex: orderA });
    });
  };

  const handleDeleteProgram = async () => {
    if (!deleteTarget?.id) return;
    const targetId = deleteTarget.id;
    const targetName = deleteTarget.name;
    await db.transaction('rw', db.programs, db.deliveries, db.auditLog, async () => {
      await db.deliveries.where('programId').equals(targetId).delete();
      await db.programs.delete(targetId);
      await logAudit('program_delete', `Programa eliminado: ${targetName}`);
    });
    setDeleteTarget(null);
    showToast({
      title: 'Programa eliminado',
      description: `${targetName} y sus registros asociados fueron eliminados.`,
      variant: 'warning',
    });
  };

  const handleRestoreDefaults = async () => {
    const added = await restoreDefaultCatalog(true);
    if (added === 0) {
      showToast({
        title: 'Catálogo al día',
        description: 'Todos los programas del catálogo base ya existen en tu lista.',
        variant: 'info',
      });
    } else {
      showToast({
        title: `${added} programas restaurados`,
        description: 'Se añadieron los programas faltantes del catálogo base.',
        variant: 'success',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre o responsable..."
              className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Estado de programas"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-medium"
          >
            <option value="active">Activos</option>
            <option value="archived">Archivados</option>
            <option value="all">Todos</option>
          </select>

          <select
            aria-label="Filtrar frecuencia"
            value={freqFilter}
            onChange={(e) => setFreqFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-medium"
          >
            <option value="ALL">Todas las frecuencias</option>
            <option value="L-V">L-V</option>
            <option value="L-S">L-S</option>
            <option value="S">Sábados (S)</option>
            <option value="D">Domingos (D)</option>
            <option value="CUSTOM">Personalizado</option>
            <option value="ESP">Especial (*)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Completar catálogo base
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nuevo programa
          </button>
        </div>
      </section>

      {/* Catalog Table / Mobile Cards */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4 w-16">Orden</th>
                <th className="py-3 px-4">Programa</th>
                <th className="py-3 px-3">Frecuencia</th>
                <th className="py-3 px-3 hidden sm:table-cell">Horario / Responsable</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredPrograms.map((prog, index) => (
                <tr
                  key={prog.id}
                  className={cn(
                    'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
                    !prog.active ? 'opacity-65' : ''
                  )}
                >
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMove(prog, 'up')}
                        aria-label={`Subir ${prog.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === filteredPrograms.length - 1}
                        onClick={() => handleMove(prog, 'down')}
                        aria-label={`Bajar ${prog.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{prog.name}</p>
                    {prog.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                        {prog.notes}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-700 dark:text-slate-300">
                    {getFrequencyLabel(prog)}
                  </td>
                  <td className="py-2.5 px-3 hidden sm:table-cell text-xs text-slate-600 dark:text-slate-400">
                    {[prog.scheduleTime, prog.responsible].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-medium">
                    <span
                      className={
                        prog.active
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {prog.active ? 'Activo' : 'Archivado'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(prog)}
                        title="Editar programa"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(prog)}
                        title={prog.active ? 'Archivar programa' : 'Reactivar programa'}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400"
                      >
                        {prog.active ? (
                          <Archive className="h-4 w-4" />
                        ) : (
                          <ArchiveRestore className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(prog)}
                        title="Eliminar definitivamente"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredPrograms.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No hay programas en esta vista. Crea uno nuevo o ajusta los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {editingProgram ? 'Editar programa' : 'Nuevo programa'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProgram} className="mt-4 space-y-4">
              {formError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <div>
                <label
                  htmlFor="prog-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Nombre del programa *
                </label>
                <input
                  id="prog-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder='Ej. Onda Juvenil o "09:00 PM"'
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Frecuencia de emisión
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FREQUENCY_PRESETS.map((preset) => {
                    const selected = frequencyType === preset.type;
                    return (
                      <button
                        key={preset.type}
                        type="button"
                        onClick={() => handleSelectPreset(preset.type)}
                        className={cn(
                          'rounded-xl border px-2.5 py-2 text-left transition-colors',
                          selected
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        )}
                      >
                        <p className="font-mono text-xs font-bold">{preset.label}</p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {frequencyType === 'CUSTOM' && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Selecciona los días específicos
                  </span>
                  <div className="grid grid-cols-7 gap-1.5">
                    {WEEKDAY_CHECKBOXES.map((wd) => {
                      const checked = daysOfWeek.includes(wd.day);
                      return (
                        <button
                          key={wd.day}
                          type="button"
                          onClick={() => toggleCustomDay(wd.day)}
                          title={wd.label}
                          className={cn(
                            'h-10 rounded-xl border text-xs font-bold transition-colors',
                            checked
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          )}
                        >
                          {wd.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prog-time"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Horario de emisión (opcional)
                  </label>
                  <input
                    id="prog-time"
                    type="text"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    placeholder="Ej. 14:00 - 15:00"
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prog-resp"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Musicalizador / Productor
                  </label>
                  <input
                    id="prog-resp"
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    placeholder="Nombre del responsable"
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="prog-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Observaciones (opcional)
                </label>
                <textarea
                  id="prog-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas sobre el formato o entrega..."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Programa activo en la programación actual</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  {editingProgram ? 'Guardar cambios' : 'Crear programa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Eliminar programa
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              ¿Eliminar definitivamente <strong>{deleteTarget.name}</strong> y todo su historial de entregas?
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Si solo dejó de emitirse, te recomendamos usar &quot;Archivar&quot; para conservar las estadísticas pasadas.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteProgram}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
