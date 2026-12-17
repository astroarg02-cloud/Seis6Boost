import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import {
  clearSavedSeis6LicenseKey,
  normalizeLicenseKey,
  resolveRealtimeStateAfterSync,
  resolveStartupSeis6Access,
  saveSeis6LicenseKey,
  SEIS6_REALTIME_SYNC_INTERVAL_MS,
  Seis6RemoteAppMeta,
  Seis6StartupAccessState,
  validateSeis6LicenseKey
} from '../services/seis6AccessService';
import { CUPERTINO_SPRING, FAST_EASE, SNAPPY_SPRING } from './MotionPrimitives';

export interface Seis6UnlockedInfo {
  mode: 'free' | 'key_validated';
  licenseKey?: string;
  expiresAtLabel?: string;
  meta?: Seis6RemoteAppMeta;
  onChangeLicenseKey: () => void;
  onRecheckAccess: () => void;
}

interface Seis6AccessGateProps {
  children: (access: Seis6UnlockedInfo) => React.ReactNode;
}

type GateScreenState =
  | { kind: 'checking' }
  | { kind: 'maintenance'; reason: 'maintenance' | 'network_error'; message: string }
  | { kind: 'key_required'; errorMessage?: string; meta?: Seis6RemoteAppMeta }
  | {
      kind: 'unlocked';
      mode: 'free' | 'key_validated';
      licenseKey?: string;
      expiresAtLabel?: string;
      meta?: Seis6RemoteAppMeta;
    };

function toGateState(result: Seis6StartupAccessState): GateScreenState {
  if (result.status === 'unlocked') {
    return {
      kind: 'unlocked',
      mode: result.mode,
      licenseKey: result.licenseKey,
      expiresAtLabel: result.expiresAtLabel,
      meta: result.meta
    };
  }
  if (result.status === 'key_required') {
    return {
      kind: 'key_required',
      errorMessage: result.errorMessage,
      meta: result.meta
    };
  }
  return {
    kind: 'maintenance',
    reason: result.kind,
    message: result.message
  };
}

function toStartupState(gate: GateScreenState): Seis6StartupAccessState | null {
  if (gate.kind === 'checking') return null;
  if (gate.kind === 'unlocked') {
    return {
      status: 'unlocked',
      mode: gate.mode,
      licenseKey: gate.licenseKey,
      expiresAtLabel: gate.expiresAtLabel,
      meta: gate.meta
    };
  }
  if (gate.kind === 'key_required') {
    return {
      status: 'key_required',
      errorMessage: gate.errorMessage,
      meta: gate.meta
    };
  }
  return {
    status: 'maintenance',
    kind: gate.reason,
    message: gate.message
  };
}

function isSameGateState(a: GateScreenState, b: GateScreenState): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'checking' && b.kind === 'checking') return true;
  if (a.kind === 'maintenance' && b.kind === 'maintenance') {
    return a.reason === b.reason && a.message === b.message;
  }
  if (a.kind === 'key_required' && b.kind === 'key_required') {
    return (
      a.errorMessage === b.errorMessage &&
      a.meta?.version === b.meta?.version &&
      a.meta?.downloadUrl === b.meta?.downloadUrl
    );
  }
  if (a.kind === 'unlocked' && b.kind === 'unlocked') {
    return (
      a.mode === b.mode &&
      a.licenseKey === b.licenseKey &&
      a.expiresAtLabel === b.expiresAtLabel &&
      a.meta?.version === b.meta?.version &&
      a.meta?.downloadUrl === b.meta?.downloadUrl
    );
  }
  return false;
}

export const Seis6AccessGate: React.FC<Seis6AccessGateProps> = ({ children }) => {
  const [state, setState] = useState<GateScreenState>({ kind: 'checking' });
  const [keyInput, setKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const stateRef = useRef<GateScreenState>(state);
  stateRef.current = state;
  const submittingRef = useRef(false);
  submittingRef.current = submitting;
  const syncInFlightRef = useRef(false);

  const syncAccess = useCallback(async (silent: boolean) => {
    if (syncInFlightRef.current || submittingRef.current) return;
    syncInFlightRef.current = true;
    if (!silent) {
      setState({ kind: 'checking' });
    }
    try {
      const fresh = await resolveStartupSeis6Access();
      const prevStartup = silent ? toStartupState(stateRef.current) : null;
      const resolved = resolveRealtimeStateAfterSync(prevStartup, fresh);
      const nextGate = toGateState(resolved);
      setState((current) => (isSameGateState(current, nextGate) ? current : nextGate));
    } finally {
      syncInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void syncAccess(false);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncAccess(true);
      }
    }, SEIS6_REALTIME_SYNC_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncAccess(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [syncAccess]);

  const handleSubmitKey = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = normalizeLicenseKey(keyInput);
    setKeyInput(normalized);

    if (!normalized) {
      setState({
        kind: 'key_required',
        errorMessage: 'Ingresa tu llave de acceso Seis6 en mayúsculas.'
      });
      return;
    }

    setSubmitting(true);
    try {
      const validation = await validateSeis6LicenseKey(normalized);
      if (validation.valid) {
        saveSeis6LicenseKey(validation.key);
        setState({
          kind: 'unlocked',
          mode: 'key_validated',
          licenseKey: validation.key,
          expiresAtLabel: validation.expiresAtLabel
        });
        return;
      }

      setState({
        kind: 'key_required',
        errorMessage: validation.message
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeLicenseKey = useCallback(() => {
    clearSavedSeis6LicenseKey();
    setKeyInput('');
    setState({ kind: 'key_required' });
  }, []);

  if (state.kind === 'unlocked') {
    return (
      <>
        {children({
          mode: state.mode,
          licenseKey: state.licenseKey,
          expiresAtLabel: state.expiresAtLabel,
          meta: state.meta,
          onChangeLicenseKey: handleChangeLicenseKey,
          onRecheckAccess: () => void syncAccess(false)
        })}
      </>
    );
  }

  return (
    <div
      data-testid="seis6-access-gate"
      className="min-h-screen bg-[#050507] text-white flex flex-col items-center justify-center p-5 sm:p-8 font-sans selection:bg-blue-600 selection:text-white"
    >
      <motion.section
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={CUPERTINO_SPRING}
        className="w-full max-w-md rounded-3xl bg-[#111319] border border-white/[0.08] p-6 sm:p-8 shadow-2xl"
      >
        {/* Brand Identity */}
        <div className="flex items-center gap-3.5 mb-6">
          <div className="w-12 h-12 rounded-2xl overflow-hidden bg-white p-0.5 border border-white/15 shrink-0">
            <img
              src="/assets/aistudio/1795533739884_8e5d1d5c.jpg"
              alt="Boost6"
              className="w-full h-full object-cover rounded-[14px]"
            />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Boost6</h1>
            <p className="text-[13px] text-zinc-400">Control de acceso · 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
          </div>
        </div>

        {/* Checking State */}
        {state.kind === 'checking' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={FAST_EASE}
            className="py-6 flex flex-col items-center text-center gap-4"
          >
            <div className="w-11 h-11 rounded-2xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center">
              <RefreshCw className="w-5 h-5 text-blue-400 animate-spin" />
            </div>
            <div>
              <p className="text-[15px] font-semibold text-white">
                Verificando estado con Seis6
              </p>
              <p className="text-[13px] text-zinc-400 mt-1">
                Comprobando disponibilidad y modo de acceso...
              </p>
            </div>
          </motion.div>
        )}

        {/* Maintenance / Connection Unavailable State */}
        {state.kind === 'maintenance' && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FAST_EASE}
            className="space-y-5"
          >
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex items-start gap-3">
              {state.reason === 'network_error' ? (
                <WifiOff className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-[15px] font-semibold text-amber-100">
                  {state.reason === 'network_error'
                    ? 'Sin conexión con Seis6'
                    : 'Aplicación en mantenimiento'}
                </h2>
                <p className="text-[13px] text-amber-200/80 mt-1 leading-relaxed">
                  {state.message}
                </p>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SNAPPY_SPRING}
              onClick={() => void syncAccess(false)}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-600/25 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reintentar conexión</span>
            </motion.button>
          </motion.div>
        )}

        {/* Key Required State */}
        {state.kind === 'key_required' && (
          <motion.form
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FAST_EASE}
            onSubmit={handleSubmitKey}
            className="space-y-4"
          >
            <div>
              <div className="flex items-center gap-2 text-blue-400 text-[13px] font-semibold mb-1">
                <KeyRound className="w-4 h-4" />
                <span>Acceso con llave</span>
              </div>
              <p className="text-[13.5px] text-zinc-300 leading-relaxed">
                Ingresa tu llave de Seis6 para desbloquear Boost6. Se validará en línea con tu licencia asignada.
              </p>
            </div>

            <div>
              <label
                htmlFor="seis6-license-input"
                className="block text-[12px] font-medium text-zinc-400 mb-1.5"
              >
                Llave de acceso
              </label>
              <input
                id="seis6-license-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="SEIS6-XXXX-XXXX"
                value={keyInput}
                onChange={(e) => setKeyInput(normalizeLicenseKey(e.target.value))}
                disabled={submitting}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-black/70 border border-white/15 focus:border-blue-500 focus:outline-none text-white placeholder:text-zinc-600 font-mono text-[15px] tracking-wider uppercase transition-colors"
              />
            </div>

            {state.errorMessage && (
              <div
                role="alert"
                className="rounded-2xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 text-[13px] text-red-200 leading-snug"
              >
                {state.errorMessage}
              </div>
            )}

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SNAPPY_SPRING}
              disabled={submitting}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-600/25 cursor-pointer"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Validando llave...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Validar llave</span>
                </>
              )}
            </motion.button>

            <button
              type="button"
              onClick={() => void syncAccess(false)}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl text-[13px] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              Verificar estado de la app nuevamente
            </button>
          </motion.form>
        )}
      </motion.section>
    </div>
  );
};
