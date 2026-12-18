export type FrequencyType =
  | 'L-V'
  | 'L-S'
  | 'D-V'
  | 'L-D'
  | 'S'
  | 'D'
  | 'CUSTOM'
  | 'ESP';

export interface SeedProgramSpec {
  name: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  isSpecial: boolean;
}

// Catálogo base pre-cargado exclusivamente para el usuario inicial rbcesar
export const DEFAULT_CATALOG_SEED: SeedProgramSpec[] = [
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
