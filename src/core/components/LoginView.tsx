import React, { useState } from 'react';
import {
  AlertCircle,
  Cloud,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RadioBayamoBrandMark } from './ui';

export const LoginView: React.FC = () => {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await login(idTrim, pwdTrim);
    } catch (err) {
      const convexData =
        err && typeof err === 'object' && 'data' in err
          ? (err as { data?: unknown }).data
          : undefined;
      const msg =
        typeof convexData === 'string' && convexData.trim()
          ? convexData.trim()
          : err instanceof Error
          ? err.message
              .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
              .replace(/\[Request ID:[^\]]*\]\s*/i, '')
              .replace(/^(Server Error|Uncaught ConvexError:?)\s*/i, '')
              .trim()
          : 'No se pudo iniciar sesión. Verifica tus credenciales y conexión.';
      setError(msg || 'Credenciales incorrectas.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col lg:flex-row">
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
                  El límite se aplica por equipos registrados. Reabrir tu sesión en el mismo equipo no ocupa otro cupo y solo el administrador puede desactivar o eliminar dispositivos.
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
    </div>
  );
};
