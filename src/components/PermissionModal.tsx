import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Shield,
  ShieldCheck,
  Usb,
  Terminal,
  X,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Download,
  Smartphone
} from 'lucide-react';
import { PrivilegeState } from '../types/opticboost';
import { CUPERTINO_SPRING, FAST_EASE, SNAPPY_SPRING } from './MotionPrimitives';

interface PermissionModalProps {
  isOpen: boolean;
  requestedMode: 'shizuku' | 'root';
  privState: PrivilegeState;
  onClose: () => void;
  onConnectWebUsb: () => Promise<{ ok: boolean; message: string }>;
  onAuthorizeMode: (mode: 'shizuku' | 'root') => Promise<void>;
}

export const PermissionModal: React.FC<PermissionModalProps> = ({
  isOpen,
  requestedMode,
  privState,
  onClose,
  onConnectWebUsb,
  onAuthorizeMode
}) => {
  const [loadingUsb, setLoadingUsb] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isRootReq = requestedMode === 'root';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleUsbConnect = async () => {
    setLoadingUsb(true);
    setFeedback(null);
    const res = await onConnectWebUsb();
    setLoadingUsb(false);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setTimeout(onClose, 900);
    }
  };

  const handleGrant = async () => {
    setLoadingAuth(true);
    setFeedback(null);
    try {
      await onAuthorizeMode(requestedMode);
      onClose();
    } catch (e: unknown) {
      setFeedback({
        ok: false,
        text: e instanceof Error ? e.message : 'No se pudo conceder el permiso.'
      });
    } finally {
      setLoadingAuth(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="perm-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FAST_EASE}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <motion.div
            key="perm-modal-card"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={CUPERTINO_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-3xl bg-[#14161c] border border-white/15 shadow-2xl overflow-hidden text-white transform-gpu"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-zinc-900/80">
              <div className="flex items-center gap-2.5">
                {isRootReq ? (
                  <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30">
                    <Shield className="w-5 h-5" />
                  </div>
                ) : (
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <h3 className="text-[16px] font-bold">
                    {isRootReq ? 'Solicitud de Superusuario (Root)' : 'Permiso de Shizuku API'}
                  </h3>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    {isRootReq ? 'su -c "id -u" (UID 0)' : 'moe.shizuku.privileged.api (UID 2000)'}
                  </p>
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.9 }}
                transition={SNAPPY_SPRING}
                onClick={onClose}
                aria-label="Cerrar diálogo"
                className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
              {/* Explanation of real execution */}
              <div className="p-3.5 rounded-2xl bg-black/45 border border-white/[0.08] space-y-1.5 text-[12.5px]">
                <p className="text-zinc-100 font-medium">
                  {privState.transport === 'webusb'
                    ? `Teléfono conectado por USB: ${privState.adbDeviceName}`
                    : '¿Cómo ejecutar las optimizaciones realmente en tu Android?'}
                </p>
                <p className="text-zinc-400 leading-relaxed text-[12px]">
                  {privState.transport === 'webusb'
                    ? isRootReq
                      ? 'Al autorizar, Boost6 ejecutará `su -c "id"` en tu teléfono conectado para desbloquear el gobernador CPU, sysctl TCP, drop_caches y 300Hz.'
                      : 'Tu teléfono ya está conectado por WebUSB ADB (UID 2000 shell, equivalente a Shizuku).'
                    : 'Un navegador web no puede invocar `su` ni el Binder de Shizuku del mismo teléfono por seguridad de Android. Tienes 2 formas reales de ejecutarlo:'}
                </p>
              </div>

              {/* Option 1: Real WebUSB ADB */}
              <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-blue-300 flex items-center gap-1.5">
                    <Usb className="w-4 h-4" />
                    <span>1. Ejecución Real por USB / OTG (WebADB)</span>
                  </span>
                  {!privState.usbSupported && (
                    <span className="text-[10px] font-mono text-amber-300">No WebUSB</span>
                  )}
                </div>
                <p className="text-[11.5px] text-zinc-300 leading-relaxed">
                  Conecta tu Android por cable USB (a tu PC o mediante OTG desde otro Android) con{' '}
                  <strong className="text-white">Depuración USB</strong> activa. Los comandos (`pm`, `am`, `settings`, `getprop`, `su`) se ejecutarán en tu teléfono de verdad.
                </p>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={SNAPPY_SPRING}
                  onClick={handleUsbConnect}
                  disabled={!privState.usbSupported || loadingUsb}
                  className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer transform-gpu"
                >
                  {loadingUsb ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Esperando autorización USB en el teléfono...</span>
                    </>
                  ) : (
                    <>
                      <Usb className="w-4 h-4" />
                      <span>
                        {privState.transport === 'webusb'
                          ? 'Reconectar otro dispositivo USB'
                          : 'Conectar Android por USB (Real)'}
                      </span>
                    </>
                  )}
                </motion.button>
              </div>

              {/* Option 2: Native APK */}
              {privState.transport !== 'webusb' && (
                <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      <span>2. App Nativa Android (Shizuku / Root directo)</span>
                    </span>
                    <a
                      href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
                      download="opticboost-flutter.zip"
                      className="text-[11px] font-semibold text-emerald-400 hover:underline flex items-center gap-1 shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>ZIP Flutter</span>
                    </a>
                  </div>
                  <p className="text-[11.5px] text-zinc-400 leading-relaxed">
                    Para ejecutar en el mismo teléfono sin cables, compila el proyecto Flutter del ZIP (incluye puente Kotlin `Shizuku.newProcess` y `su -c`).
                  </p>
                </div>
              )}

              <AnimatePresence>
                {feedback && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_EASE}
                    className={`p-3 rounded-xl text-[12px] flex items-start gap-2 border ${
                      feedback.ok
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    {feedback.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{feedback.text}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Grant Button */}
              <div className="pt-1 flex items-center gap-2.5">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={SNAPPY_SPRING}
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[13px] font-semibold transition-colors cursor-pointer transform-gpu"
                >
                  Denegar
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={SNAPPY_SPRING}
                  onClick={handleGrant}
                  disabled={loadingAuth}
                  className={`flex-1 py-2.5 rounded-xl text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer transform-gpu ${
                    isRootReq
                      ? 'bg-blue-600 hover:bg-blue-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {loadingAuth ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Terminal className="w-4 h-4" />
                  )}
                  <span>
                    {privState.transport === 'webusb'
                      ? `Verificar ${isRootReq ? 'Root' : 'Shizuku'} en USB`
                      : `Conceder ${isRootReq ? 'Root' : 'Shizuku'} (Browser)`}
                  </span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
