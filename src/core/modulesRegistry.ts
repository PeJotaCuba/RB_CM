import type { StationModuleDefinition } from './types';

export const MODULES_REGISTRY: StationModuleDefinition[] = [
  {
    id: 'producciones',
    name: 'Producciones Musicales',
    shortName: 'Producciones',
    description: 'Control diario y mensual de entregas musicales de Radio Bayamo.',
    status: 'active',
    iconName: 'Music2',
    views: [
      {
        id: 'dashboard',
        label: 'Inicio',
        shortLabel: 'Inicio',
        description: 'Resumen de producciones musicales, cumplimiento al corte y evolución.',
        iconName: 'LayoutDashboard',
        mobileQuickNav: true,
      },
      {
        id: 'matriz',
        label: 'Control mensual',
        shortLabel: 'Control mensual',
        description: 'Matriz interactiva de 1 a 31 días con bloqueo automático por frecuencia.',
        iconName: 'Grid3X3',
        mobileQuickNav: true,
      },
      {
        id: 'agenda',
        label: 'Agenda del día / semana',
        shortLabel: 'Agenda',
        description: 'Registro ágil diario y semanal pensado para cabina y móvil.',
        iconName: 'CalendarCheck2',
        mobileQuickNav: true,
      },
      {
        id: 'catalogo',
        label: 'Catálogo de programas',
        shortLabel: 'Programas',
        description: 'Gestión de programas, frecuencias de emisión, horarios y responsables.',
        iconName: 'Radio',
        mobileQuickNav: false,
      },
      {
        id: 'reportes',
        label: 'Reportes PDF',
        shortLabel: 'Reportes PDF',
        description: 'Informes semanales, mensuales y trimestrales con fecha de corte.',
        iconName: 'FileSpreadsheet',
        mobileQuickNav: false,
      },
      {
        id: 'respaldos',
        label: 'Respaldos y configuración',
        shortLabel: 'Configuración',
        description: 'Carpeta de trabajo local, copias de seguridad JSON/CSV e instalación PWA.',
        iconName: 'HardDriveDownload',
        mobileQuickNav: true,
      },
      {
        id: 'guia',
        label: 'Guía y ayuda',
        shortLabel: 'Ayuda',
        description: 'Guía secuencial en 5 tarjetas sobre el uso de RB Control Musical.',
        iconName: 'HelpCircle',
        mobileQuickNav: false,
      },
    ],
  },
];

export const FUTURE_MODULE_SLOTS = [
  {
    id: 'pauta_musical',
    name: 'Pauta y Rotación Musical',
    description: 'Arquitectura modular preparada para anexar nuevas áreas de Radio Bayamo',
  },
];

export function getActiveModule(): StationModuleDefinition {
  return MODULES_REGISTRY[0];
}
