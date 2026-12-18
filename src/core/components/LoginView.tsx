import React, { useState } from 'react';
import {
  AlertCircle,
  Cloud,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Monitor,
  ShieldCheck,
  Smartphone,
  Unlink,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { DeviceLimitChallenge } from '../types';
import { RadioBayamoBrandMark } from './ui';

function formatLastSeen(iso?: string): string {
  if (!iso) return 'Sin registro reciente';
  try {
    return new Date(iso).toLocaleString('es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export const LoginView: React.FC = () => {
  const { login, completeUnlinkAndLogin } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitChallenge, setLimitChallenge] = useState<DeviceLimitChallenge | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const idTrim = identifier.trim();
    const pwdTrim = password.trim();
    if (!idTrim || !pwdTrim) {
      setError('Escribe tu usuario o correo electrónico y tu contraseña / PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const challenge = await login(idTrim, pwdTrim);
      if (challenge) {
        setLimitChallenge(challenge);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo iniciar sesión. Verifica tus credenciales y conexión.';
      setError(msg || 'Credenciales incorrectas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlinkAndAuthorize = async (deviceRecordId: string) => {
    if (!limitChallenge) return;
    setUnlinkingId(deviceRecordId);
    setError(null);
    try {
      await completeUnlinkAndLogin(limitChallenge.unlinkToken, deviceRecordId);
      setLimitChallenge(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo desvincular el equipo.';
      setError(msg);
      setLimitChallenge(null);
    } finally {
      setUnlinkingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Desktop Brand Side Panel */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[44%] bg-[#1E4178] text-white flex-col justify-between p-12 relative overflow-hidden">
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/12 border border-white/18">
            <RadioBayamoBrandMark className="h-6 w-7" accentRed />
          </div>
          <div>
            <p className="font-display text-xl font-bold tracking-tight leading-none">
              SRG Música
            </p>
            <p className="text-xs text-blue-100/80 mt-1">
              Control de Producciones Musicales
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <h1 className="font-display text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
            Operativa sin internet y sincronizada entre tus equipos
          </h1>
          <p className="text-sm text-blue-100/85 leading-relaxed">
            Abre la app, registra entregas y genera reportes PDF aunque no tengas conexión.
            Cuando vuelva internet, todos los cambios y eliminaciones se sincronizan
            automáticamente entre tu teléfono y tu computadora.
          </p>

          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/12 text-blue-100">
                <Cloud className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Sincronización bidireccional segura</p>
                <p className="text-xs text-blue-100/75">
                  Tus cambios pendientes sobreviven al cierre de la app y se fusionan sin duplicados.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/12 text-blue-100">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Hasta 2 móviles y 2 computadoras</p>
                <p className="text-xs text-blue-100/75">
                  Reabrir en un equipo ya autorizado no ocupa otro cupo ni interrumpe el modo offline.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/12 text-blue-100">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Administración separada de producción</p>
                <p className="text-xs text-blue-100/75">
                  Control de usuarios, dispositivos, permisos y estado de sincronización sin exponer tus contenidos.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-blue-100/60">
          SRG Música · Acceso seguro con usuario y contraseña/PIN
        </p>

        <div
          className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full border-[40px] border-white/5"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-16 top-1/3 h-56 w-56 rounded-full bg-[#A33737]/20 blur-3xl"
          aria-hidden="true"
        />
      </div>

      {/* Form Panel */}
      <div className="flex-1 flex items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex flex-col items-center text-center gap-2.5">
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-sm">
              <RadioBayamoBrandMark className="h-6 w-7" accentRed />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-[#153057] dark:text-white leading-tight">
                SRG Música
              </h1>
              <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
                Control de producciones musicales
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE4EF] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            <div className="space-y-1 mb-6">
              <h2 className="font-display text-xl font-bold text-[#153057] dark:text-white">
                Iniciar sesión
              </h2>
              <p className="text-sm text-[#5B708F] dark:text-slate-400">
                Introduce tus credenciales para autorizar este dispositivo y acceder a SRG Música.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#F0CACA] dark:border-red-900/60 bg-[#FDF3F3] dark:bg-red-950/30 px-3.5 py-2.5 text-sm text-[#922F2F] dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1.5"
                >
                  Usuario o correo electrónico
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ej. usuario o correo@ejemplo.com"
                    className="w-full h-11 pl-10 pr-3 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-sm text-[#153057] dark:text-slate-100 placeholder:text-[#96A6BD] focus:outline-none focus:ring-2 focus:ring-[#25589D]/30 focus:border-[#25589D]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1.5"
                >
                  Contraseña / PIN
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ingresa tu contraseña o PIN"
                    className="w-full h-11 pl-10 pr-11 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-sm text-[#153057] dark:text-slate-100 placeholder:text-[#96A6BD] focus:outline-none focus:ring-2 focus:ring-[#25589D]/30 focus:border-[#25589D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-[#6E809B] hover:bg-[#EDF2FA] dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#25589D] hover:bg-[#1E4178] text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verificando...
                  </>
                ) : (
                  'Entrar a SRG Música'
                )}
              </button>
            </form>

            <div className="mt-6 pt-4 border-t border-[#E6EDF6] dark:border-slate-800 text-center">
              <p className="text-xs text-[#647894] dark:text-slate-400">
                ¿Necesitas una cuenta nueva o restablecer tu PIN? Solicítalo al
                administrador de SRG Música.
              </p>
            </div>
          </div>

          <p className="lg:hidden text-center text-[11px] text-[#7D90AD]">
            SRG Música · Offline-first + sincronización entre equipos
          </p>
        </div>
      </div>

      {/* Modal: Límite de dispositivos alcanzado */}
      {limitChallenge && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => !unlinkingId && setLimitChallenge(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#DCE4EF] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737]">
              <div>
                <h3 className="font-display text-base font-bold">
                  Límite de dispositivos alcanzado ({limitChallenge.limit} de{' '}
                  {limitChallenge.limit})
                </h3>
                <p className="text-xs text-blue-100/85 mt-0.5">
                  Ya tienes {limitChallenge.limit}{' '}
                  {limitChallenge.deviceType === 'mobile' ? 'móviles' : 'computadoras'}{' '}
                  autorizados. Desvincula uno anterior para autorizar este equipo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !unlinkingId && setLimitChallenge(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              {limitChallenge.activeDevices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE4EF] dark:border-slate-700 bg-[#F7FAFE] dark:bg-slate-800/60 p-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#25589D]/12 text-[#25589D] dark:text-blue-300">
                      {dev.deviceType === 'mobile' ? (
                        <Smartphone className="h-4 w-4" />
                      ) : (
                        <Monitor className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#153057] dark:text-slate-100 truncate">
                        {dev.label}
                      </p>
                      <p className="text-xs text-[#5B708F] dark:text-slate-400">
                        Última conexión: {formatLastSeen(dev.lastSeenAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(unlinkingId)}
                    onClick={() => void handleUnlinkAndAuthorize(dev.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#A33737] hover:bg-[#8B2D2D] px-3 py-2 text-xs font-semibold text-white transition-colors shrink-0 disabled:opacity-60 cursor-pointer"
                  >
                    {unlinkingId === dev.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Unlink className="h-3.5 w-3.5" />
                    )}
                    Desvincular
                  </button>
                </div>
              ))}

              <p className="text-xs text-[#647894] dark:text-slate-400 pt-1">
                Los datos offline guardados en el equipo desvinculado no se borran automáticamente,
                pero dejará de sincronizar con Convex hasta que vuelva a autorizarse.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
