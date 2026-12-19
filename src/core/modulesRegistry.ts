import type { ModuleId, StationModuleDefinition, SubViewDefinition } from './types';

export const MODULES_REGISTRY: StationModuleDefinition[] = [
  {
    id: 'producciones',
    name: 'Control de producciones musicales',
    shortName: 'Producciones',
    description: 'Control diario y mensual de entregas musicales operativo sin conexión.',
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
        description: 'Carpeta de trabajo local, copias JSON/PDF, equipos vinculados e instalación PWA.',
        iconName: 'HardDriveDownload',
        mobileQuickNav: true,
      },
      {
        id: 'guia',
        label: 'Guía y ayuda',
        shortLabel: 'Ayuda',
        description: 'Guía secuencial en 5 tarjetas sobre el uso de SRG Música.',
        iconName: 'HelpCircle',
        mobileQuickNav: false,
      },
    ],
  },
  {
    id: 'estadisticas',
    name: 'Estadísticas musicales',
    shortName: 'Estadísticas',
    description: 'Estructura preparada para estadísticas musicales generales, incidentales e instrumentales.',
    status: 'active',
    iconName: 'Disc3',
    views: [
      {
        id: 'stats_generales',
        label: 'Generales',
        shortLabel: 'Generales',
        description: 'Vista general de estadísticas musicales preparada para la siguiente fase.',
        iconName: 'BarChart3',
        mobileQuickNav: false,
      },
      {
        id: 'stats_incidental',
        label: 'Incidental',
        shortLabel: 'Incidental',
        description: 'Apartado de música incidental preparado para la siguiente fase.',
        iconName: 'Sparkles',
        mobileQuickNav: false,
      },
      {
        id: 'stats_instrumental',
        label: 'Instrumental',
        shortLabel: 'Instrumental',
        description: 'Apartado de música instrumental preparado para la siguiente fase.',
        iconName: 'Music2',
        mobileQuickNav: false,
      },
      {
        id: 'stats_validacion',
        label: 'Datos de validación',
        shortLabel: 'Validación',
        description: 'Firmas y cargos oficiales incluidos al pie de los informes Word.',
        iconName: 'ShieldCheck',
        mobileQuickNav: false,
      },
    ],
  },
];

export const ADMIN_VIEWS: SubViewDefinition[] = [
  {
    id: 'admin_users',
    label: 'Usuarios',
    shortLabel: 'Usuarios',
    description: 'Alta, edición, estado y restablecimiento de PIN/contraseña de las cuentas.',
    iconName: 'Users',
    adminOnly: true,
  },
  {
    id: 'admin_devices',
    label: 'Dispositivos',
    shortLabel: 'Dispositivos',
    description: 'Equipos móviles y computadoras vinculados por usuario y revocación de accesos.',
    iconName: 'Smartphone',
    adminOnly: true,
  },
  {
    id: 'admin_permissions',
    label: 'Permisos',
    shortLabel: 'Permisos',
    description: 'Control de funciones habilitadas para cada rol de SRG Música.',
    iconName: 'ShieldCheck',
    adminOnly: true,
  },
  {
    id: 'admin_sync',
    label: 'Estado de sincronización',
    shortLabel: 'Sincronización',
    description: 'Última sincronización, errores por equipo y registro de auditoría administrativa.',
    iconName: 'RefreshCw',
    adminOnly: true,
  },
];

export function getModuleById(id: ModuleId): StationModuleDefinition {
  return MODULES_REGISTRY.find((m) => m.id === id) ?? MODULES_REGISTRY[0];
}

export function getActiveModule(): StationModuleDefinition {
  return MODULES_REGISTRY[0];
}
