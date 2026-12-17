import React, { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Grid3X3,
  HardDriveDownload,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  Music2,
  Radio,
  Sun,
  X,
} from 'lucide-react';
import { FUTURE_MODULE_SLOTS, getActiveModule } from '../modulesRegistry';
import type { SubViewDefinition, ViewId } from '../types';
import { cn } from '../utils/cn';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  stationName: string;
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  onToggleTheme: () => void;
  isDark: boolean;
  headerSubtitle?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSED_KEY = 'radiocontrol_sidebar_collapsed';

function ViewIcon({ name, className }: { name: SubViewDefinition['iconName']; className?: string }) {
  switch (name) {
    case 'LayoutDashboard':
      return <LayoutDashboard className={className} />;
    case 'Grid3X3':
      return <Grid3X3 className={className} />;
    case 'CalendarCheck2':
      return <CalendarCheck2 className={className} />;
    case 'Radio':
      return <Radio className={className} />;
    case 'FileSpreadsheet':
      return <FileSpreadsheet className={className} />;
    case 'HardDriveDownload':
      return <HardDriveDownload className={className} />;
  }
}

export const AppShell: React.FC<AppShellProps> = ({
  stationName,
  activeView,
  onNavigate,
  onToggleTheme,
  isDark,
  headerSubtitle,
  headerActions,
  children,
}) => {
  const activeModule = getActiveModule();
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
    activeModule.views.find((v) => v.id === activeView) ?? activeModule.views[0];

  const handleSelectView = (viewId: ViewId) => {
    onNavigate(viewId);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Fixed Collapsible Sidebar (>= 1024px) */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-[width] duration-200',
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        )}
      >
        {/* Station Brand Header */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Radio className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  {stationName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Control de Emisora
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
            title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Active Module Navigation */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-4 space-y-6">
          <div>
            {!collapsed && (
              <div className="mb-2 flex items-center gap-2 px-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Music2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="truncate">{activeModule.name}</span>
              </div>
            )}
            <nav aria-label="Navegación principal" className="space-y-1">
              {activeModule.views.map((view) => {
                const isActive = activeView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleSelectView(view.id)}
                    title={collapsed ? view.label : undefined}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left',
                      collapsed ? 'justify-center px-0' : '',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                    )}
                  >
                    <ViewIcon
                      name={view.iconName}
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                    />
                    {!collapsed && <span className="truncate">{view.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Extensible Modular Architecture Slot */}
          {!collapsed && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <div className="flex items-center gap-2 px-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>Módulos de la Emisora</span>
              </div>
              <div className="mt-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                <p className="font-medium text-slate-700 dark:text-slate-300">
                  Base modular activa
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed">
                  {FUTURE_MODULE_SLOTS[0].description}.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Footer: PWA Install + Theme Toggle */}
        <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <div className={cn('flex', collapsed ? 'justify-center' : '')}>
            <PWAInstallButton compact={collapsed} />
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className={cn(
              'w-full flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors',
              collapsed ? 'justify-center px-0' : ''
            )}
          >
            {isDark ? (
              <Sun className="h-4 w-4 shrink-0 text-amber-500" />
            ) : (
              <Moon className="h-4 w-4 shrink-0 text-slate-500" />
            )}
            {!collapsed && <span>{isDark ? 'Modo Claro' : 'Modo Oscuro'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir menú de navegación"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {currentViewDef.shortLabel}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {headerSubtitle || stationName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="h-5 w-5 text-amber-500" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[285px] max-w-[85vw] flex-col bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {stationName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeModule.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
              {activeModule.views.map((view) => {
                const isActive = activeView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleSelectView(view.id)}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl px-3.5 min-h-[46px] text-sm font-medium transition-colors text-left',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    )}
                  >
                    <ViewIcon
                      name={view.iconName}
                      className={cn(
                        'h-5 w-5 shrink-0',
                        isActive
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                    />
                    <span className="truncate">{view.label}</span>
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-500 dark:text-slate-400">
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    Módulos de la Emisora
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed">
                    Arquitectura modular preparada para futuras áreas de la emisora.
                  </p>
                </div>
              </div>
            </nav>

            <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <PWAInstallButton />
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Workspace Top Bar */}
        <div className="hidden lg:flex h-16 items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6">
          <div className="min-w-0 flex items-center gap-3">
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {currentViewDef.label}
            </h1>
            {headerSubtitle && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  /
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400 truncate">
                  {headerSubtitle}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <OfflineIndicator />
            {headerActions}
          </div>
        </div>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-[1680px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
