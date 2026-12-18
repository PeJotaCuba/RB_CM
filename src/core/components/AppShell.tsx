import React, { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Grid3X3,
  HardDriveDownload,
  HelpCircle,
  Home,
  Layers,
  LogOut,
  Menu,
  Moon,
  Radio,
  Sun,
  X,
} from 'lucide-react';
import { FUTURE_MODULE_SLOTS, getActiveModule } from '../modulesRegistry';
import type { AuthUser, SubViewDefinition, ViewId } from '../types';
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
  onToggleTheme: () => void;
  isDark: boolean;
  headerSubtitle?: string;
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSED_KEY = 'srg_musica_sidebar_collapsed';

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
    default:
      return <Home className={className} />;
  }
}

export const AppShell: React.FC<AppShellProps> = ({
  stationName,
  currentUser,
  onLogout,
  activeView,
  onNavigate,
  onToggleTheme,
  isDark,
  headerSubtitle,
  children,
}) => {
  const activeModule = getActiveModule();
  const visibleViews = activeModule.views.filter((v) => !v.adminOnly);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // ignore
    }
  }, [collapsed]);

  const currentViewDef =
    visibleViews.find((v) => v.id === activeView) ?? visibleViews[0];

  const handleSelectView = (viewId: ViewId) => {
    onNavigate(viewId);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#1B3861] dark:bg-slate-950 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Medium-Dark Blue Sidebar (>= 1024px) */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-gradient-to-b from-[#244B86] via-[#1E4178] to-[#193766] text-white transition-[width] duration-200 border-r border-[#16315B]',
          collapsed ? 'lg:w-[78px]' : 'lg:w-[258px]'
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
                  <p className="text-[11px] font-medium text-blue-100/80 truncate mt-0.5">
                    {stationName && stationName !== 'SRG Música'
                      ? stationName
                      : 'Producciones'}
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-blue-100/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-5 space-y-6">
          <nav aria-label="Navegación principal" className="space-y-1.5">
            {visibleViews.map((view) => {
              const isActive = activeView === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => handleSelectView(view.id)}
                  title={collapsed ? view.label : undefined}
                  data-guide-key={`nav-${view.id}`}
                  data-guide-title={view.label}
                  data-guide-tip={view.description}
                  className={cn(
                    'w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] transition-all text-left',
                    collapsed ? 'justify-center px-0' : '',
                    isActive
                      ? 'bg-gradient-to-r from-[#ECF2FB] to-[#D2E1F6] text-[#1B3C6E] font-bold shadow-sm'
                      : 'text-blue-50/95 font-medium hover:bg-white/12 hover:text-white'
                  )}
                >
                  <ViewIcon
                    name={view.iconName}
                    className={cn(
                      'h-[18px] w-[18px] shrink-0',
                      isActive ? 'text-[#25589D]' : 'text-blue-100/85'
                    )}
                  />
                  {!collapsed && <span className="truncate">{view.label}</span>}
                </button>
              );
            })}
          </nav>

          {/* Extensible Modular Architecture Slot */}
          {!collapsed && (
            <div className="border-t border-white/10 pt-4">
              <div className="flex items-center gap-2 px-2 text-xs font-semibold text-blue-200/75">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>Plataforma modular</span>
              </div>
              <div className="mt-2.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs text-blue-100/85">
                <p className="font-semibold text-white">Sincronización activa</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-blue-100/75">
                  {FUTURE_MODULE_SLOTS[0].description}.
                </p>
              </div>
            </div>
          )}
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
                  @{currentUser.username} · Producción
                </p>
              </div>
            </div>
          )}
          <OfflineIndicator darkSurface />
          <div className={cn('flex', collapsed ? 'justify-center' : '')}>
            <PWAInstallButton compact={collapsed} onDarkSidebar />
          </div>
          <div className={cn('flex gap-1.5', collapsed ? 'flex-col' : '')}>
            <button
              type="button"
              onClick={onToggleTheme}
              title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              data-guide-key="sidebar-theme-toggle"
              data-guide-title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              data-guide-tip="Alterna los colores de la aplicación entre modo claro y modo oscuro."
              className={cn(
                'flex-1 flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-white/10 transition-colors cursor-pointer',
                collapsed ? 'justify-center px-0' : ''
              )}
            >
              {isDark ? (
                <Sun className="h-4 w-4 shrink-0 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 shrink-0 text-blue-200" />
              )}
              {!collapsed && <span>{isDark ? 'Claro' : 'Oscuro'}</span>}
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-[#A33737]/80 hover:border-[#A33737] transition-colors cursor-pointer',
                collapsed ? 'px-0' : ''
              )}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Salir</span>}
            </button>
          </div>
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
            <p className="text-[11px] text-blue-100/80 truncate leading-tight">
              {headerSubtitle || 'SRG Música'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <OfflineIndicator compact />
          <PWAInstallButton headerAction showMobileGuide onDarkSidebar />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-blue-100 hover:bg-white/10 transition-colors"
          >
            {isDark ? <Sun className="h-5 w-5 text-amber-300" /> : <Moon className="h-5 w-5" />}
          </button>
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
          <aside className="relative z-10 flex w-[288px] max-w-[85vw] flex-col bg-gradient-to-b from-[#244B86] to-[#193766] text-white h-full border-r border-[#16315B] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <RadioBayamoBrandMark className="h-6 w-7 text-white" accentRed />
                <span className="h-6 w-px bg-white/25 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-white truncate">
                    SRG Música
                  </p>
                  <p className="text-[11px] text-blue-100/80 truncate">
                    {currentUser.displayName} (@{currentUser.username})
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

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
              {visibleViews.map((view) => {
                const isActive = activeView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleSelectView(view.id)}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl px-3.5 min-h-[46px] text-sm transition-colors text-left',
                      isActive
                        ? 'bg-gradient-to-r from-[#ECF2FB] to-[#D2E1F6] text-[#1B3C6E] font-bold'
                        : 'text-blue-50/95 font-medium hover:bg-white/12 hover:text-white'
                    )}
                  >
                    <ViewIcon
                      name={view.iconName}
                      className={cn(
                        'h-5 w-5 shrink-0',
                        isActive ? 'text-[#25589D]' : 'text-blue-100/85'
                      )}
                    />
                    <span className="truncate">{view.label}</span>
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-white/10">
                <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-xs text-blue-100/85">
                  <p className="font-semibold text-white">SRG Música</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-blue-100/75">
                    Tus registros se sincronizan automáticamente entre tu móvil y tu PC.
                  </p>
                </div>
              </div>
            </nav>

            <div className="border-t border-white/10 p-3 space-y-2">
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
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1680px] w-full mx-auto">
          <MobileInstallBanner />
          {children}
        </main>
      </div>
    </div>
  );
};
