import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { ADMIN_VIEWS } from '../../modulesRegistry';
import type { AdminViewId, AuthUser, SubViewDefinition } from '../../types';
import { cn } from '../../utils/cn';
import { PasswordChangeCard } from '../PasswordChangeCard';
import { RadioBayamoBrandMark } from '../ui';

interface AdminShellProps {
  currentUser: AuthUser;
  activeView: AdminViewId;
  onNavigate: (view: AdminViewId) => void;
  onLogout: () => void;
  adminFolderName?: string | null;
  onChangeAdminFolder?: () => void;
  children: React.ReactNode;
}

function AdminIcon({ name, className }: { name: SubViewDefinition['iconName']; className?: string }) {
  switch (name) {
    case 'Users':
      return <Users className={className} />;
    case 'Smartphone':
      return <Smartphone className={className} />;
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    case 'RefreshCw':
      return <RefreshCw className={className} />;
    default:
      return <ShieldCheck className={className} />;
  }
}

export const AdminShell: React.FC<AdminShellProps> = ({
  currentUser,
  activeView,
  onNavigate,
  onLogout,
  adminFolderName,
  onChangeAdminFolder,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const currentDef = ADMIN_VIEWS.find((v) => v.id === activeView) ?? ADMIN_VIEWS[0];

  const handleSelect = (viewId: AdminViewId) => {
    onNavigate(viewId);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-[#1B3861] flex flex-col lg:flex-row">
      {/* Desktop Admin Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-gradient-to-b from-[#1F3A6B] via-[#19305A] to-[#132546] text-white transition-[width] duration-200 border-r border-[#122240]',
          collapsed ? 'lg:w-[78px]' : 'lg:w-[264px]'
        )}
      >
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
                  <p className="text-[11px] font-semibold text-amber-200/90 truncate mt-0.5">
                    Panel de Administración
                  </p>
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-blue-100/80 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-5 space-y-5">
          <nav aria-label="Navegación administrativa" className="space-y-1.5">
            {ADMIN_VIEWS.map((view) => {
              const isActive = activeView === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => handleSelect(view.id as AdminViewId)}
                  title={collapsed ? view.label : undefined}
                  className={cn(
                    'w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] transition-all text-left cursor-pointer',
                    collapsed ? 'justify-center px-0' : '',
                    isActive
                      ? 'bg-gradient-to-r from-[#ECF2FB] to-[#D2E1F6] text-[#1B3C6E] font-bold shadow-sm'
                      : 'text-blue-50/90 font-medium hover:bg-white/12 hover:text-white'
                  )}
                >
                  <AdminIcon
                    name={view.iconName}
                    className={cn(
                      'h-[18px] w-[18px] shrink-0',
                      isActive ? 'text-[#25589D]' : 'text-blue-100/80'
                    )}
                  />
                  {!collapsed && <span className="truncate">{view.label}</span>}
                </button>
              );
            })}
          </nav>

          {!collapsed && (
            <div className="rounded-xl border border-white/12 bg-white/6 p-3 text-[11px] text-blue-100/80 leading-relaxed">
              <p className="font-semibold text-white mb-1">Entorno aislado</p>
              Este panel gestiona usuarios, equipos, permisos y sincronización sin acceso a crear,
              editar, eliminar ni consultar el contenido de las producciones musicales.
            </div>
          )}
        </div>

        <div className="border-t border-white/10 p-3 space-y-2">
          {!collapsed && (
            <div className="rounded-xl bg-white/8 border border-white/12 px-3 py-2">
              <p className="text-xs font-semibold text-white truncate">
                {currentUser.displayName}
              </p>
              <p className="text-[11px] text-blue-100/75 truncate">
                @{currentUser.username} · Administrador
              </p>
            </div>
          )}
          {onChangeAdminFolder && (
            <button
              type="button"
              onClick={onChangeAdminFolder}
              title={
                adminFolderName
                  ? `Carpeta Admin: ${adminFolderName}`
                  : 'Configurar carpeta de Administración'
              }
              className={cn(
                'w-full flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-white/12 transition-colors cursor-pointer',
                collapsed ? 'justify-center px-0' : ''
              )}
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              {!collapsed && (
                <span className="truncate">
                  {adminFolderName ? `Carpeta: ${adminFolderName}` : 'Elegir carpeta Admin'}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPasswordModal(true)}
            title="Cambiar mi contraseña / PIN"
            className={cn(
              'w-full flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-white/12 transition-colors cursor-pointer',
              collapsed ? 'justify-center px-0' : ''
            )}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Cambiar mi clave</span>}
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            className={cn(
              'w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-blue-50 hover:bg-[#A33737]/85 hover:border-[#A33737] transition-colors cursor-pointer',
              collapsed ? 'px-0' : ''
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Salir</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-[#19305A] text-white px-3 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menú administrativo"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>
          <RadioBayamoBrandMark className="h-5 w-6 text-white shrink-0" accentRed />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate leading-tight">
              {currentDef.shortLabel}
            </p>
            <p className="text-[11px] text-amber-200/90 truncate leading-tight">
              Administración · SRG Música
            </p>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#0F2342]/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-[288px] max-w-[85vw] flex-col bg-gradient-to-b from-[#1F3A6B] to-[#132546] text-white h-full border-r border-[#122240] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white truncate">SRG Música</p>
                <p className="text-[11px] text-amber-200/90 truncate">Panel de Administración</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1.5">
              {ADMIN_VIEWS.map((view) => {
                const isActive = activeView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleSelect(view.id as AdminViewId)}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl px-3.5 min-h-[46px] text-sm text-left',
                      isActive
                        ? 'bg-gradient-to-r from-[#ECF2FB] to-[#D2E1F6] text-[#1B3C6E] font-bold'
                        : 'text-blue-50/90 font-medium hover:bg-white/12'
                    )}
                  >
                    <AdminIcon
                      name={view.iconName}
                      className={cn('h-5 w-5 shrink-0', isActive ? 'text-[#25589D]' : 'text-blue-100/80')}
                    />
                    <span>{view.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-3 space-y-2">
              {onChangeAdminFolder && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onChangeAdminFolder();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/8 py-2.5 text-sm font-medium text-white"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span className="truncate">
                    {adminFolderName ? `Carpeta: ${adminFolderName}` : 'Elegir carpeta Admin'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setShowPasswordModal(true);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/8 py-2.5 text-sm font-medium text-white"
              >
                <KeyRound className="h-4 w-4" />
                Cambiar mi clave
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#A33737] py-2.5 text-sm font-semibold text-white"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 pb-24 sm:p-6 sm:pb-24 lg:px-8 lg:py-6 lg:pb-8 max-w-[1600px] w-full mx-auto">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Accesos rápidos de administración"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#DCE4EF] bg-white/95 backdrop-blur-md shadow-[0_-4px_16px_rgba(15,35,66,0.08)]"
      >
        <div className="grid grid-cols-4 px-1 py-1.5">
          {ADMIN_VIEWS.map((view) => {
            const isActive = activeView === view.id;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => handleSelect(view.id as AdminViewId)}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 rounded-xl min-h-[50px] px-1 text-[10.5px] transition-colors',
                  isActive
                    ? 'bg-[#EEF4FC] text-[#1E4178] font-bold'
                    : 'text-[#647894] font-medium hover:text-[#153057]'
                )}
              >
                <AdminIcon
                  name={view.iconName}
                  className={cn('h-5 w-5 shrink-0', isActive ? 'text-[#25589D]' : 'text-[#7D90AD]')}
                />
                <span className="truncate max-w-full">{view.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Admin Password Modal */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => setShowPasswordModal(false)}
        >
          <div className="w-full max-w-2xl relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowPasswordModal(false)}
              aria-label="Cerrar"
              className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-[#EDF2FA] text-[#153057] hover:bg-[#DCE4EF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <PasswordChangeCard />
          </div>
        </div>
      )}
    </div>
  );
};
