import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarCheck2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  FileText,
  Grid3X3,
  HardDriveDownload,
  HelpCircle,
  Home,
  Layers,
  LogOut,
  Menu,
  Music2,
  Radio,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { MODULES_REGISTRY } from '../modulesRegistry';
import type {
  AuthUser,
  ModuleId,
  SpecialistStationOption,
  SubViewDefinition,
  ViewId,
  WorkspaceMode,
} from '../types';
import { cn } from '../utils/cn';
import { OfflineIndicator } from './OfflineIndicator';
import { MobileInstallBanner, PWAInstallButton } from './PWAInstallButton';
import { RadioBayamoBrandMark } from './ui';

interface AppShellProps {
  stationName: string;
  currentUser: AuthUser;
  onLogout: () => void;
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  headerSubtitle?: string;
  workspaceMode: WorkspaceMode;
  canUseSpecialistMode: boolean;
  onToggleWorkspaceMode: (nextMode: WorkspaceMode) => void;
  specialistStations: SpecialistStationOption[];
  selectedStationId: string;
  onSelectStation: (stationId: string) => void;
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSED_KEY = 'srg_musica_sidebar_collapsed';
const EXPANDED_MODULES_KEY = 'srg_musica_expanded_modules_v1';

function ViewIcon({ name, className }: { name: SubViewDefinition['iconName']; className?: string }) {
  switch (name) {
    case 'LayoutDashboard':
      return <Home className={className} />;
    case 'Grid3X3':
      return <Grid3X3 className={className} />;
    case 'CalendarCheck2':
      return <CalendarCheck2 className={className} />;
    case 'Radio':
      return <Radio className={className} />;
    case 'FileSpreadsheet':
      return <FileText className={className} />;
    case 'HardDriveDownload':
      return <HardDriveDownload className={className} />;
    case 'HelpCircle':
      return <HelpCircle className={className} />;
    case 'BarChart3':
      return <BarChart3 className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    case 'Music2':
      return <Music2 className={className} />;
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    default:
      return <Home className={className} />;
  }
}

function ModuleHeaderIcon({ id, className }: { id: ModuleId; className?: string }) {
  if (id === 'estadisticas') return <Disc3 className={className} />;
  return <Music2 className={className} />;
}

export const AppShell: React.FC<AppShellProps> = ({
  stationName,
  currentUser,
  onLogout,
  activeView,
  onNavigate,
  headerSubtitle,
  workspaceMode,
  canUseSpecialistMode,
  onToggleWorkspaceMode,
  specialistStations,
  selectedStationId,
  onSelectStation,
  children,
}) => {
  const isSpecialistMode = canUseSpecialistMode && workspaceMode === 'specialist';

  const visibleModules = MODULES_REGISTRY.filter((mod) =>
    isSpecialistMode ? mod.id === 'estadisticas' : true
  );

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [expandedModules, setExpandedModules] = useState<Record<ModuleId, boolean>>(() => {
    try {
      const raw = localStorage.getItem(EXPANDED_MODULES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<ModuleId, boolean>>;
        return {
          producciones: parsed.producciones ?? true,
          estadisticas: parsed.estadisticas ?? true,
        };
      }
    } catch {
      // ignore
    }
    return {
      producciones: true,
      estadisticas: false,
    };
  });

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // ignore
    }
  }, [collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_MODULES_KEY, JSON.stringify(expandedModules));
    } catch {
      // ignore
    }
  }, [expandedModules]);

  // Ensure the module containing the active view is expanded when navigating programmatically
  // (never re-expand a module the user just collapsed).
  useEffect(() => {
    const ownerMod = MODULES_REGISTRY.find((m) => m.views.some((v) => v.id === activeView));
    if (isSpecialistMode) {
      setExpandedModules((prev) => (prev.estadisticas ? prev : { ...prev, estadisticas: true }));
      return;
    }
    if (ownerMod) {
      setExpandedModules((prev) =>
        prev[ownerMod.id] ? prev : { ...prev, [ownerMod.id]: true }
      );
    }
  }, [activeView, isSpecialistMode]);

  const toggleModule = (modId: ModuleId) => {
    if (isSpecialistMode) return;
    const currentlyExpanded = expandedModules[modId];
    const ownerMod = MODULES_REGISTRY.find((m) => m.views.some((v) => v.id === activeView));

    if (currentlyExpanded) {
      const otherModId: ModuleId = modId === 'producciones' ? 'estadisticas' : 'producciones';
      const isCollapsingActiveModule = ownerMod?.id === modId;

      if (isCollapsingActiveModule) {
        setExpandedModules((prev) => ({
          ...prev,
          [modId]: false,
          [otherModId]: true,
        }));
        onNavigate(otherModId === 'estadisticas' ? 'stats_generales' : 'dashboard');
      } else {
        setExpandedModules((prev) => ({ ...prev, [modId]: false }));
      }
      return;
    }

    setExpandedModules((prev) => ({ ...prev, [modId]: true }));
  };

  const allVisibleViews = visibleModules.flatMap((m) => m.views);
  const currentViewDef =
    allVisibleViews.find((v) => v.id === activeView) ?? allVisibleViews[0];

  const handleSelectView = (viewId: ViewId) => {
    onNavigate(viewId);
    setMobileDrawerOpen(false);
  };

  const selectedStationName =
    selectedStationId === 'all'
      ? 'Todas las emisoras'
      : specialistStations.find((s) => s.id === selectedStationId)?.name || 'Emisora';

  const identitySubtitle = isSpecialistMode ? 'Modo Especialista' : stationName;

  const renderModeSwitcher = (compact?: boolean) => {
    if (!canUseSpecialistMode) return null;
    return (
      <div
        className={cn(
          'rounded-xl border border-white/15 bg-white/8 p-1',
          compact ? 'flex flex-col gap-1' : 'grid grid-cols-2 gap-1'
        )}
        role="group"
        aria-label="Cambiar modo de trabajo"
      >
        <button
          type="button"
          onClick={() => onToggleWorkspaceMode('user')}
          title="Modo Usuario"
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
            !isSpecialistMode
              ? 'bg-white text-[#1E4178] shadow-xs'
              : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
          )}
        >
          <UserCheck className="h-3.5 w-3.5 shrink-0" />
          {!compact && <span>Usuario</span>}
        </button>
        <button
          type="button"
          onClick={() => onToggleWorkspaceMode('specialist')}
          title="Modo Especialista"
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
            isSpecialistMode
              ? 'bg-[#A33737] text-white shadow-xs'
              : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
          )}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          {!compact && <span>Especialista</span>}
        </button>
      </div>
    );
  };

  const renderModulesNav = (isMobileDrawer = false) => (
    <nav aria-label="Navegación principal" className="space-y-3">
      {visibleModules.map((mod) => {
        const isExpanded = isSpecialistMode ? true : expandedModules[mod.id];
        const hasActiveChild = mod.views.some((v) => v.id === activeView);
        const showChildren = (!collapsed || isMobileDrawer) ? isExpanded : true;

        return (
          <div key={mod.id} className="space-y-1">
            {/* Collapsible Module Header */}
            {(!collapsed || isMobileDrawer) && (
              <button
                type="button"
                onClick={() => toggleModule(mod.id)}
                aria-expanded={isExpanded}
                className={cn(
                  'w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] font-bold tracking-wide transition-colors cursor-pointer',
                  hasActiveChild
                    ? 'text-white bg-white/10'
                    : 'text-blue-100/85 hover:bg-white/8 hover:text-white'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ModuleHeaderIcon id={mod.id} className="h-4 w-4 shrink-0 text-blue-200" />
                  <span className="leading-snug">{mod.name}</span>
                </span>
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-blue-200/85" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-blue-200/85" />
                )}
              </button>
            )}

            {/* Module Sub-views */}
            {showChildren && (
              <div
                className={cn(
                  'space-y-1',
                  !collapsed || isMobileDrawer ? 'pl-2 border-l border-white/15 ml-3' : ''
                )}
              >
                {mod.views
                  .filter((v) => !v.adminOnly)
                  .map((view) => {
                    const isActive = activeView === view.id;
                    return (
                      <button
                        key={view.id}
                        type="button"
                        onClick={() => handleSelectView(view.id)}
                        title={collapsed && !isMobileDrawer ? view.label : undefined}
                        data-guide-key={`nav-${view.id}`}
                        data-guide-title={view.label}
                        data-guide-tip={view.description}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-xl px-3 text-[13px] transition-all text-left cursor-pointer',
                          isMobileDrawer ? 'min-h-[44px] py-2' : 'py-2',
                          collapsed && !isMobileDrawer ? 'justify-center px-0' : '',
                          isActive
                            ? 'bg-gradient-to-r from-[#ECF2FB] to-[#D2E1F6] text-[#1B3C6E] font-bold shadow-sm'
                            : 'text-blue-50/95 font-medium hover:bg-white/12 hover:text-white'
                        )}
                      >
                        <ViewIcon
                          name={view.iconName}
                          className={cn(
                            'h-[17px] w-[17px] shrink-0',
                            isActive ? 'text-[#25589D]' : 'text-blue-100/85'
                          )}
                        />
                        {(!collapsed || isMobileDrawer) && (
                          <span className="truncate">{view.label}</span>
                        )}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        );
      })}

      {/* Specialist Station Scope Selector inside sidebar */}
      {isSpecialistMode && (!collapsed || isMobileDrawer) && (
        <div className="border-t border-white/12 pt-4 space-y-1.5">
          <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-blue-200/80">
            Emisoras
          </p>
          <button
            type="button"
            onClick={() => {
              onSelectStation('all');
              if (isMobileDrawer) setMobileDrawerOpen(false);
            }}
            className={cn(
              'w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors text-left cursor-pointer',
              selectedStationId === 'all'
                ? 'bg-[#A33737] text-white shadow-xs'
                : 'text-blue-50/90 hover:bg-white/10'
            )}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Todas las emisoras</span>
          </button>
          {specialistStations.map((st) => {
            const selected = selectedStationId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  onSelectStation(st.id);
                  if (isMobileDrawer) setMobileDrawerOpen(false);
                }}
                className={cn(
                  'w-full flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors text-left cursor-pointer',
                  selected
                    ? 'bg-white/18 text-white font-semibold'
                    : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
                )}
              >
                <Radio className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span className="truncate">{st.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#1B3861] flex flex-col lg:flex-row">
      {/* Desktop Medium-Dark Blue Sidebar (>= 1024px) */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-gradient-to-b from-[#244B86] via-[#1E4178] to-[#193766] text-white transition-[width] duration-200 border-r border-[#16315B]',
          collapsed ? 'lg:w-[78px]' : 'lg:w-[272px]'
        )}
      >
        {/* Brand Lockup */}
        <div className="flex h-20 items-center justify-between gap-2 px-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <RadioBayamoBrandMark className="h-7 w-8 text-white" accentRed />
            {!collapsed && (
              <>
                <span className="h-8 w-px bg-white/25 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-display text-[15px] font-bold tracking-tight text-white truncate leading-tight">
                    SRG Música
                  </p>
                  <p
                    className={cn(
                      'text-[11px] truncate mt-0.5',
                      isSpecialistMode
                        ? 'font-bold text-amber-200'
                        : 'font-medium text-blue-100/85'
                    )}
                  >
                    {identitySubtitle}
                  </p>
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
            title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            data-guide-key="sidebar-collapse-toggle"
            data-guide-title={collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
            data-guide-tip="Amplía o reduce el ancho del menú izquierdo para ganar espacio en pantalla."
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-blue-100/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-4">
          {renderModulesNav(false)}
        </div>

        {/* Sidebar Footer */}
        <div className="border-t border-white/10 p-3 space-y-2">
          {!collapsed && (
            <div className="rounded-xl bg-white/8 border border-white/12 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {currentUser.displayName}
                </p>
                <p className="text-[11px] text-blue-100/75 truncate">
                  @{currentUser.username} · {isSpecialistMode ? 'Especialista' : 'Usuario'}
                </p>
              </div>
            </div>
          )}
          <OfflineIndicator darkSurface />
          <div className={cn('flex', collapsed ? 'justify-center' : '')}>
            <PWAInstallButton compact={collapsed} onDarkSidebar />
          </div>

          {/* Mode Toggle (RB César / Specialist accounts only) replacing former theme toggle */}
          {renderModeSwitcher(collapsed)}

          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className={cn(
              'w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-[#A33737]/80 hover:border-[#A33737] transition-colors cursor-pointer',
              collapsed ? 'px-0' : ''
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Salir</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-[#1E4178] text-white px-3 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir menú de navegación"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/10 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
          <RadioBayamoBrandMark className="h-5 w-6 text-white shrink-0" accentRed />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate leading-tight">
              {currentViewDef.shortLabel}
            </p>
            <p
              className={cn(
                'text-[11px] truncate leading-tight',
                isSpecialistMode ? 'font-bold text-amber-200' : 'text-blue-100/80'
              )}
            >
              {isSpecialistMode
                ? `Especialista · ${selectedStationName}`
                : headerSubtitle || stationName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <OfflineIndicator compact />
          <PWAInstallButton headerAction showMobileGuide onDarkSidebar />
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#0F2342]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[292px] max-w-[86vw] flex-col bg-gradient-to-b from-[#244B86] to-[#193766] text-white h-full border-r border-[#16315B] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <RadioBayamoBrandMark className="h-6 w-7 text-white" accentRed />
                <span className="h-6 w-px bg-white/25 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-white truncate">
                    SRG Música
                  </p>
                  <p
                    className={cn(
                      'text-[11px] truncate',
                      isSpecialistMode ? 'font-bold text-amber-200' : 'text-blue-100/85'
                    )}
                  >
                    {identitySubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4">
              {renderModulesNav(true)}
            </div>

            <div className="border-t border-white/10 p-3 space-y-2">
              {renderModeSwitcher(false)}
              <PWAInstallButton onDarkSidebar showMobileGuide />
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/8 hover:bg-[#A33737]/80 hover:border-[#A33737] py-2.5 text-sm font-semibold text-white transition-colors"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Workspace Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop top Specialist banner when in Specialist mode */}
        {isSpecialistMode && (
          <div className="hidden lg:flex items-center justify-between gap-4 border-b border-[#DCE4F0] bg-white px-8 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#A33737] px-2.5 py-1 text-xs font-bold text-white">
                <Sparkles className="h-3.5 w-3.5" />
                Modo Especialista
              </span>
              <span className="text-xs font-medium text-[#465B7C]">
                Consulta activa: <strong className="text-[#153057]">{selectedStationName}</strong>
              </span>
            </div>
            <span className="text-xs text-[#6E809B]">
              Cuenta autorizada: @{currentUser.username}
            </span>
          </div>
        )}

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1680px] w-full mx-auto">
          <MobileInstallBanner />
          {children}
        </main>
      </div>
    </div>
  );
};
