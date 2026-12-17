import type { FrequencyType, Program } from '../types';
import { db, getSetting, logAudit, setSetting } from './database';

interface SeedProgramSpec {
  name: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  isSpecial: boolean;
}

export const INITIAL_STATION_CATALOG: SeedProgramSpec[] = [
  // L-V (Lunes a Viernes)
  { name: 'Onda Juvenil', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: '09:00 PM', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'Clave Cubana', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'Voces de México', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'A Buen Tiempo', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'En Antena', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'Tarde Compartida', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },
  { name: 'Como Ninguno', frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false },

  // L-S (Lunes a Sábado)
  { name: 'Páginas Instrumentales', frequencyType: 'L-S', daysOfWeek: [1, 2, 3, 4, 5, 6], isSpecial: false },

  // S (Solo Sábados)
  { name: 'Contemporáneo', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },
  { name: 'A Todo Ritmo', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },
  { name: 'Un Sábado Contigo', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },
  { name: 'Buena Vida', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },
  { name: 'Todo en Boleros', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },
  { name: 'La Estación', frequencyType: 'S', daysOfWeek: [6], isSpecial: false },

  // D (Solo Domingos)
  { name: 'Mañanas de Domingo', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Este Domingo', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Zona de Confort', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Remanso del Cantor', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Tempo D C', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'El Primer Café', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'De Cuba Traigo', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Estamos Contigo', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Con Cadencia', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Leyendo y Cantando', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'La Música SM', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Los Hombres DLC', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },
  { name: 'Bailables del Domingo', frequencyType: 'D', daysOfWeek: [0], isSpecial: false },

  // Especial (*)
  { name: 'La Gran Jugada', frequencyType: 'ESP', daysOfWeek: [], isSpecial: true },
];

export async function ensureInitialSeed(): Promise<void> {
  const alreadySeeded = await getSetting<boolean>('initialSeedCompleted', false);
  const count = await db.programs.count();

  if (alreadySeeded || count > 0) {
    if (!alreadySeeded) {
      await setSetting('initialSeedCompleted', true);
    }
    const currentStation = await getSetting<string>('stationName', '');
    if (!currentStation || currentStation === 'RadioControl Musical') {
      await setSetting('stationName', 'RB Control Musical');
    }
    return;
  }

  const now = new Date().toISOString();
  const rows: Program[] = INITIAL_STATION_CATALOG.map((item, idx) => ({
    code: `PRG-${String(idx + 1).padStart(3, '0')}`,
    name: String(item.name),
    frequencyType: item.frequencyType,
    daysOfWeek: [...item.daysOfWeek],
    isSpecial: item.isSpecial,
    scheduleTime: '',
    responsible: '',
    notes: '',
    active: true,
    orderIndex: idx + 1,
    createdAt: now,
    updatedAt: now,
  }));

  await db.transaction('rw', db.programs, db.settings, db.auditLog, async () => {
    await db.programs.bulkAdd(rows);
    await setSetting('stationName', 'RB Control Musical');
    await setSetting('initialSeedCompleted', true);
    await logAudit('seed', `Catálogo inicial cargado (${rows.length} programas)`);
  });
}

export async function restoreDefaultCatalog(onlyMissing = true): Promise<number> {
  const existing = await db.programs.toArray();
  const existingNames = new Set(existing.map((p) => p.name.trim().toLowerCase()));
  const now = new Date().toISOString();
  let maxOrder = existing.reduce((acc, p) => Math.max(acc, p.orderIndex || 0), 0);

  const toAdd: Program[] = [];
  for (const item of INITIAL_STATION_CATALOG) {
    if (onlyMissing && existingNames.has(item.name.trim().toLowerCase())) {
      continue;
    }
    maxOrder += 1;
    toAdd.push({
      code: `PRG-${String(maxOrder).padStart(3, '0')}`,
      name: String(item.name),
      frequencyType: item.frequencyType,
      daysOfWeek: [...item.daysOfWeek],
      isSpecial: item.isSpecial,
      scheduleTime: '',
      responsible: '',
      notes: '',
      active: true,
      orderIndex: maxOrder,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (toAdd.length > 0) {
    await db.programs.bulkAdd(toAdd);
    await logAudit('restore_catalog', `Se añadieron ${toAdd.length} programas del catálogo base`);
  }
  return toAdd.length;
}
