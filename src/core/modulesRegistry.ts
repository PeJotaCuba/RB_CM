import type { StationModuleDefinition } from './types';

export const MODULES_REGISTRY: StationModuleDefinition[] = [
  {
    id: 'producciones',
    name: 'Producciones Musicales',
    shortName: 'Producciones',
    description: 'Control diario y mensual de entregas musicales de la programación.',
    status: 'active',
    iconName: 'Music2',
    views: [
      {
        id: 'dashboard',
        label: 'Dashboard (Inicio)',
        shortLabel: 'Inicio',
        description: 'Resumen ejecutivo, cumplimiento al corte y métricas del período.',
        iconName: 'LayoutDashboard',
        mobileQuickNav: true,
      },
      {
        id: 'matriz',
        label: 'Control Mensual',
        shortLabel: 'Matriz',
        description: 'Matriz interactiva de 1 a 31 días con bloqueo automático por frecuencia.',
        iconName: 'Grid3X3',
        mobileQuickNav: true,
      },
      {
        id: 'agenda',
        label: 'Agenda del Día / Semana',
        shortLabel: 'Agenda',
        description: 'Registro rápido por día o semana optimizado para cabina y móvil.',
        iconName: 'CalendarCheck2',
        mobileQuickNav: true,
      },
      {
        id: 'catalogo',
        label: 'Catálogo de Programas',
        shortLabel: 'Programas',
        description: 'Gestión de programas, frecuencias de emisión, horarios y responsables.',
        iconName: 'Radio',
        mobileQuickNav: false,
      },
      {
        id: 'reportes',
        label: 'Reportes PDF',
        shortLabel: 'Reportes',
        description: 'Informes semanales, mensuales y trimestrales en PDF con fecha de corte.',
        iconName: 'FileSpreadsheet',
        mobileQuickNav: false,
      },
      {
        id: 'respaldos',
        label: 'Respaldos y Configuración',
        shortLabel: 'Ajustes',
        description: 'Carpeta de trabajo local, copias de seguridad JSON/CSV e instalación PWA.',
        iconName: 'HardDriveDownload',
        mobileQuickNav: true,
      },
    ],
  },
];

export const FUTURE_MODULE_SLOTS = [
  {
    id: 'pauta_musical',
    name: 'Pauta y Rotación Musical',
    description: 'Arquitectura lista para anexar nuevos módulos de la emisora',
  },
];

export function getActiveModule(): StationModuleDefinition {
  return MODULES_REGISTRY[0];
}
