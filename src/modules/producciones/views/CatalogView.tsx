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
import {
  fieldClassName,
  PageHeader,
  RBButton,
  SurfaceCard,
} from '../../../core/components/ui';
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

  const activeCount = programs.filter((p) => p.active).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Catálogo de programas"
        subtitle={`${activeCount} activos de ${programs.length} programas registrados en Radio Bayamo`}
        actions={
          <>
            <RBButton
              variant="secondary"
              size="md"
              onClick={handleRestoreDefaults}
              data-guide-key="catalog-restore-defaults"
              data-guide-title="Completar catálogo base"
              data-guide-tip="Agrega únicamente los programas predeterminados de Radio Bayamo que falten en tu lista."
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#25589D]" />
              Completar catálogo base
            </RBButton>
            <RBButton
              variant="primary"
              size="md"
              onClick={openCreateModal}
              data-guide-key="catalog-new-program"
              data-guide-title="Nuevo programa"
              data-guide-tip="Abre el formulario para añadir un nuevo programa musical con su frecuencia, horario y responsable."
            >
              <Plus className="h-4 w-4" />
              Nuevo programa
            </RBButton>
          </>
        }
      />

      {/* Search & Filter Toolbar */}
      <SurfaceCard className="p-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7E90AC]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre o responsable..."
            data-guide-key="catalog-search"
            data-guide-title="Buscar programa o responsable"
            data-guide-tip="Filtra el catálogo por el nombre del espacio o del musicalizador."
            className={cn(fieldClassName, 'h-10 w-full pl-9 pr-3 text-xs')}
          />
        </div>

        <select
          aria-label="Estado de programas"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
          data-guide-key="catalog-status-filter"
          data-guide-title="Filtrar por estado"
          data-guide-tip="Elige entre programas activos, archivados o todos a la vez."
          className={cn(fieldClassName, 'h-10 text-xs font-semibold')}
        >
          <option value="active">Activos</option>
          <option value="archived">Archivados</option>
          <option value="all">Todos</option>
        </select>

        <select
          aria-label="Filtrar frecuencia"
          value={freqFilter}
          onChange={(e) => setFreqFilter(e.target.value)}
          data-guide-key="catalog-freq-filter"
          data-guide-title="Filtrar por frecuencia"
          data-guide-tip="Muestra solo los programas que coinciden con la frecuencia de emisión seleccionada."
          className={cn(fieldClassName, 'h-10 text-xs font-semibold')}
        >
          <option value="ALL">Todas las frecuencias</option>
          <option value="L-V">L-V</option>
          <option value="L-S">L-S</option>
          <option value="S">Sábados (S)</option>
          <option value="D">Domingos (D)</option>
          <option value="CUSTOM">Personalizado</option>
          <option value="ESP">Especial (*)</option>
        </select>
      </SurfaceCard>

      {/* Catalog Table */}
      <SurfaceCard className="overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
                <th className="py-3 px-4 w-20">Orden</th>
                <th className="py-3 px-4">Programa</th>
                <th className="py-3 px-3">Frecuencia</th>
                <th className="py-3 px-3 hidden sm:table-cell">Horario / Responsable</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2FA] dark:divide-slate-800 text-sm">
              {filteredPrograms.map((prog, index) => (
                <tr
                  key={prog.id}
                  className={cn(
                    'hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40 transition-colors',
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
                        data-guide-key="catalog-move"
                        data-guide-title="Cambiar orden del programa"
                        data-guide-tip="Sube o baja la posición de este programa en la matriz mensual y reportes PDF."
                        className="rounded-lg p-1.5 text-[#7E90AC] hover:bg-[#E6EEF9] hover:text-[#25589D] disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === filteredPrograms.length - 1}
                        onClick={() => handleMove(prog, 'down')}
                        aria-label={`Bajar ${prog.name}`}
                        data-guide-key="catalog-move"
                        data-guide-title="Cambiar orden del programa"
                        data-guide-tip="Sube o baja la posición de este programa en la matriz mensual y reportes PDF."
                        className="rounded-lg p-1.5 text-[#7E90AC] hover:bg-[#E6EEF9] hover:text-[#25589D] disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-[#1B3861] dark:text-slate-100">{prog.name}</p>
                    {prog.notes && (
                      <p className="text-xs text-[#556987] dark:text-slate-400 truncate max-w-xs">
                        {prog.notes}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#1E4178] dark:text-blue-300">
                    {getFrequencyLabel(prog)}
                  </td>
                  <td className="py-2.5 px-3 hidden sm:table-cell text-xs text-[#556987] dark:text-slate-400">
                    {[prog.scheduleTime, prog.responsible].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-semibold">
                    <span
                      className={
                        prog.active
                          ? 'text-[#25589D] dark:text-blue-400'
                          : 'text-[#7E90AC] dark:text-slate-400'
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
                        data-guide-key="catalog-edit"
                        data-guide-title="Editar programa"
                        data-guide-tip="Modifica el nombre, frecuencia de días, horario o responsable del programa."
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#556987] hover:bg-[#E6EEF9] hover:text-[#25589D] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(prog)}
                        title={prog.active ? 'Archivar programa' : 'Reactivar programa'}
                        data-guide-key="catalog-toggle-active"
                        data-guide-title={prog.active ? 'Archivar programa' : 'Reactivar programa'}
                        data-guide-tip="Archiva temporalmente sin borrar su historial pasado, o reactiva un programa archivado."
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#556987] hover:bg-[#E6EEF9] hover:text-[#1E4178] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300"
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
                        data-guide-key="catalog-delete"
                        data-guide-title="Eliminar programa"
                        data-guide-tip="Borra el programa y sus registros de entrega. Si quieres conservar las estadísticas, usa Archivar."
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#7E90AC] hover:bg-[#FBECEC] hover:text-[#A33737] dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredPrograms.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[#556987] dark:text-slate-400">
                    No hay programas en esta vista. Crea uno nuevo o ajusta los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F2342]/55 p-0 sm:p-4 backdrop-blur-xs">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E9EFF8] dark:border-slate-800">
              <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                {editingProgram ? 'Editar programa' : 'Nuevo programa'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#7E90AC] hover:bg-[#F4F7FC] dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProgram} className="mt-4 space-y-4">
              {formError && (
                <p className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-3 py-2 text-xs font-semibold text-[#A33737] dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                  {formError}
                </p>
              )}

              <div>
                <label
                  htmlFor="prog-name"
                  className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300"
                >
                  Nombre del programa *
                </label>
                <input
                  id="prog-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder='Ej. Onda Juvenil o "09:00 PM"'
                  className={cn(fieldClassName, 'mt-1.5 w-full')}
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300 mb-2">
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
                            ? 'border-[#25589D] bg-[#E6EEF9] text-[#1E4178] dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'border-[#DCE4F0] dark:border-slate-800 hover:bg-[#F8FAFD] dark:hover:bg-slate-800/60'
                        )}
                      >
                        <p className="font-mono text-xs font-bold">{preset.label}</p>
                        <p className="text-[10px] text-[#556987] dark:text-slate-400 truncate">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {frequencyType === 'CUSTOM' && (
                <div>
                  <span className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300 mb-2">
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
                              ? 'border-[#25589D] bg-[#25589D] text-white'
                              : 'border-[#CBD7EA] dark:border-slate-700 text-[#3F5475] dark:text-slate-300'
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
                    className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300"
                  >
                    Horario de emisión (opcional)
                  </label>
                  <input
                    id="prog-time"
                    type="text"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    placeholder="Ej. 14:00 - 15:00"
                    className={cn(fieldClassName, 'mt-1.5 w-full')}
                  />
                </div>
                <div>
                  <label
                    htmlFor="prog-resp"
                    className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300"
                  >
                    Musicalizador / Productor
                  </label>
                  <input
                    id="prog-resp"
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    placeholder="Nombre del responsable"
                    className={cn(fieldClassName, 'mt-1.5 w-full')}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="prog-notes"
                  className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300"
                >
                  Observaciones (opcional)
                </label>
                <textarea
                  id="prog-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas sobre el formato o entrega..."
                  className="mt-1.5 w-full rounded-xl border border-[#CBD7EA] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-[#1B3861] dark:text-slate-100 focus:border-[#25589D] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#1B3861] dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD7EA] text-[#25589D] focus:ring-[#25589D]"
                />
                <span>Programa activo en la programación actual</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <RBButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                  Cancelar
                </RBButton>
                <RBButton type="submit" variant="primary">
                  {editingProgram ? 'Guardar cambios' : 'Crear programa'}
                </RBButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Eliminar programa
            </h3>
            <p className="mt-2 text-sm text-[#3F5475] dark:text-slate-300">
              ¿Eliminar definitivamente <strong>{deleteTarget.name}</strong> y todo su historial de entregas?
            </p>
            <p className="mt-1.5 text-xs text-[#556987] dark:text-slate-400">
              Si solo dejó de emitirse, te recomendamos usar &quot;Archivar&quot; para conservar las estadísticas pasadas.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <RBButton variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </RBButton>
              <RBButton variant="danger" size="sm" onClick={handleDeleteProgram}>
                Eliminar definitivamente
              </RBButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
