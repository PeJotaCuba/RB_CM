import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { useToast } from './ToastProvider';
import { RBButton, SurfaceCard, fieldClassName } from './ui';
import { useAuth } from '../context/AuthContext';

export const PasswordChangeCard: React.FC = () => {
  const { user, isOfflineSession, changeOwnPassword } = useAuth();
  const { showToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 4) {
      showToast({
        title: 'Clave demasiado corta',
        description: 'La nueva contraseña o PIN debe tener al menos 4 caracteres o dígitos.',
        variant: 'warning',
      });
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      showToast({
        title: 'Las claves no coinciden',
        description: 'Verifica que hayas escrito la misma contraseña o PIN dos veces.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      await changeOwnPassword(currentPassword.trim(), newPassword.trim());
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast({
        title: 'Contraseña / PIN actualizada',
        description: 'Se cerraron tus otras sesiones activas por seguridad.',
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo actualizar la contraseña.';
      showToast({
        title: 'Error al cambiar clave',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SurfaceCard className="p-5">
      <div className="flex items-start gap-3 mb-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/60 dark:text-blue-300">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Seguridad y contraseña / PIN ({user?.username})
          </h3>
          <p className="text-xs text-[#556987] dark:text-slate-400 mt-0.5">
            Cambia tu clave de acceso en cualquier momento. Al actualizarla, las sesiones abiertas en otros dispositivos deberán iniciar sesión nuevamente.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-[#314A6E] dark:text-slate-300 mb-1">
            Clave / PIN actual
          </label>
          <input
            type="password"
            required
            disabled={isOfflineSession}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="••••"
            className={fieldClassName}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#314A6E] dark:text-slate-300 mb-1">
            Nueva clave / PIN
          </label>
          <input
            type="password"
            required
            minLength={4}
            disabled={isOfflineSession}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Mín. 4 caracteres"
            className={fieldClassName}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#314A6E] dark:text-slate-300 mb-1">
            Confirmar nueva clave
          </label>
          <input
            type="password"
            required
            minLength={4}
            disabled={isOfflineSession}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repite la nueva clave"
            className={fieldClassName}
          />
        </div>

        <div className="sm:col-span-3 flex items-center justify-between pt-1">
          <p className="text-xs text-[#6E809B] dark:text-slate-400">
            {isOfflineSession
              ? 'Conéctate a internet para cambiar tu contraseña.'
              : 'Recomendación: cambia cualquier PIN inicial tras el primer ingreso.'}
          </p>
          <RBButton type="submit" variant="primary" size="md" disabled={saving || isOfflineSession}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Actualizar clave
          </RBButton>
        </div>
      </form>
    </SurfaceCard>
  );
};
