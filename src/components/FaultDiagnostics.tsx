import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  Layers,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  Wifi,
  Zap
} from 'lucide-react';
import {
  BackgroundGuardianStats,
  LogEntry,
  PrivilegeState,
  SystemMetrics,
  CpuProfile
} from '../types/opticboost';
import {
  DiagnosticReport,
  PerformanceFault,
  executeFaultRepair,
  scanSystemFaults
} from '../services/faultDiagnostics';
import { CUPERTINO_SPRING, FAST_EASE, MotionCard } from './MotionPrimitives';

interface FaultDiagnosticsProps {
  privState: PrivilegeState;
  metrics: SystemMetrics;
  profile: CpuProfile;
  netBoost: boolean;
  touchBoost: boolean;
  serviceOn: boolean;
  repairedIds: Set<string>;
  guardianStats: BackgroundGuardianStats;
  onToggleGuardian: (enabled: boolean) => void;
  onMarkRepaired: (faultId: string) => void;
  onSyncAfterRepair: (repairedIds: string[]) => void;
  onAddLog: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void;
  onRequestPermission: (mode: 'shizuku' | 'root') => void;
  onReportUpdated?: (report: DiagnosticReport) => void;
  onOpenTerminal?: () => void;
}

const categoryIcon = (category: PerformanceFault['category']) => {
  switch (category) {
    case 'ram':
      return Layers;
    case 'cpu':
      return Cpu;
    case 'network':
      return Wifi;
    case 'touch':
      return Zap;
    case 'thermal':
      return Flame;
    default:
      return Activity;
  }
};

export const FaultDiagnostics: React.FC<FaultDiagnosticsProps> = ({
  privState,
  metrics,
  profile,
  netBoost,
  touchBoost,
  serviceOn,
  repairedIds,
  guardianStats,
  onToggleGuardian,
  onMarkRepaired,
  onSyncAfterRepair,
  onAddLog,
  onRequestPermission,
  onReportUpdated,
  onOpenTerminal
}) => {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [scanning, setScanning] = useState(false);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [fixingAll, setFixingAll] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const metricsRef = React.useRef(metrics);
  metricsRef.current = metrics;

  const runScan = useCallback(async (clearBanner = false) => {
    setScanning(true);
    if (clearBanner) setBannerMsg(null);
    try {
      const res = await scanSystemFaults({
        metrics: metricsRef.current,
        profile,
        netBoost,
        touchBoost,
        serviceOn,
        repairedIds
      });
      setReport(res);
      onReportUpdated?.(res);
    } finally {
      setScanning(false);
    }
  }, [profile, netBoost, touchBoost, serviceOn, repairedIds, onReportUpdated]);

  useEffect(() => {
    runScan(false);
  }, [runScan, privState.transport]);

  const handleFixSingle = async (fault: PerformanceFault) => {
    if (privState.mode === 'none') {
      onRequestPermission(fault.requiresRoot ? 'root' : 'shizuku');
      setBannerMsg(
        `Autoriza ${fault.requiresRoot ? 'Root' : 'Shizuku'} para reparar "${fault.title}".`
      );
      return;
    }

    if (fault.requiresRoot && privState.mode !== 'root') {
      onRequestPermission('root');
      setBannerMsg(`"${fault.title}" modifica /proc o /sys y requiere permiso Root.`);
      return;
    }

    setFixingId(fault.id);
    setBannerMsg(null);
    const res = await executeFaultRepair(fault, onAddLog);
    setFixingId(null);

    if (res.ok) {
      onMarkRepaired(fault.id);
      onSyncAfterRepair([fault.id]);
      setBannerMsg(`✓ Reparado: ${fault.title}`);
      await runScan();
    } else {
      setBannerMsg(`Error al reparar "${fault.title}": ${res.error}`);
    }
  };

  const handleFixAll = async () => {
    if (!report) return;

    if (privState.mode === 'none') {
      onRequestPermission('shizuku');
      setBannerMsg('Autoriza Shizuku o Root antes de iniciar la reparación automática.');
      return;
    }

    const pending = report.faults.filter((f) => !f.fixed);
    const eligible = pending.filter(
      (f) => !f.requiresRoot || privState.mode === 'root'
    );

    if (eligible.length === 0) {
      if (pending.some((f) => f.requiresRoot) && privState.mode !== 'root') {
        onRequestPermission('root');
        setBannerMsg('Las fallas restantes requieren permiso Root (UID 0).');
      } else {
        setBannerMsg('No hay fallas pendientes por reparar.');
      }
      return;
    }

    setFixingAll(true);
    setBannerMsg(`Reparando ${eligible.length} fallas de rendimiento...`);

    const repairedNow: string[] = [];
    for (const fault of eligible) {
      setFixingId(fault.id);
      const res = await executeFaultRepair(fault, onAddLog);
      if (res.ok) {
        onMarkRepaired(fault.id);
        repairedNow.push(fault.id);
      }
    }

    setFixingId(null);
    setFixingAll(false);

    if (repairedNow.length > 0) {
      onSyncAfterRepair(repairedNow);
      const skippedRoot = pending.length - eligible.length;
      setBannerMsg(
        skippedRoot > 0
          ? `✓ ${repairedNow.length} fallas reparadas con Shizuku (${skippedRoot} requieren Root).`
          : `✓ Todas las fallas detectadas (${repairedNow.length}) fueron reparadas.`
      );
      try {
        confetti({ particleCount: 55, spread: 65, origin: { y: 0.7 } });
      } catch {
        // ignore
      }
      await runScan();
    }
  };

  const faults = report?.faults || [];
  const criticalCount = faults.filter((f) => !f.fixed && f.severity === 'critical').length;
  const warningCount = faults.filter((f) => !f.fixed && f.severity === 'warning').length;
  const pendingCount = criticalCount + warningCount;
  const healthScore = report?.healthScore ?? 100;

  return (
    <div className="space-y-6">
      {/* Top Health Summary Card */}
      <MotionCard index={0} className="p-5 sm:p-6 rounded-3xl bg-[#0f1015] border border-white/10 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center space-x-4">
            {/* Circular Score Badge */}
            <motion.div
              key={healthScore}
              initial={{ scale: 0.9, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={CUPERTINO_SPRING}
              className={`w-20 h-20 rounded-2xl flex flex-col items-center justify-center border shrink-0 transform-gpu ${
                healthScore >= 85
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : healthScore >= 60
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
              }`}
            >
              <span className="text-[28px] font-bold font-mono leading-none tabular-nums">
                {healthScore}
              </span>
              <span className="text-[10px] uppercase tracking-wider mt-1 font-semibold">
                Salud %
              </span>
            </motion.div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[20px] sm:text-[22px] font-bold text-white">
                  Detector y Reparador de Fallas
                </h2>
                {report?.realHardwareScan ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    SONDEO ADB REAL
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    TELEMETRÍA ACTIVA
                  </span>
                )}
              </div>
              <p className="text-[13px] text-zinc-400 mt-1">
                {pendingCount === 0
                  ? 'Sistema optimizado: no se detectan cuellos de botella activos.'
                  : `${pendingCount} falla(s) reduciendo el rendimiento (${criticalCount} crítica(s), ${warningCount} advertencia(s)).`}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                <span>
                  Privilegio actual:{' '}
                  <strong
                    className={
                      privState.mode === 'root'
                        ? 'text-blue-400'
                        : privState.mode === 'shizuku'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }
                  >
                    {privState.mode === 'none' ? 'SIN PERMISOS' : privState.mode.toUpperCase()}
                  </strong>
                </span>
                {report?.scannedAt && <span>· Último escaneo: {report.scannedAt}</span>}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={CUPERTINO_SPRING}
              onClick={() => runScan(true)}
              disabled={scanning || fixingAll}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[13px] font-semibold border border-white/10 flex items-center justify-center space-x-2 transition-colors disabled:opacity-50 transform-gpu"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin text-blue-400' : ''}`} />
              <span>{scanning ? 'Analizando...' : 'Reescanear'}</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={CUPERTINO_SPRING}
              onClick={handleFixAll}
              disabled={fixingAll || scanning || pendingCount === 0}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-[13px] font-semibold shadow-lg shadow-blue-600/25 flex items-center justify-center space-x-2 transition-colors transform-gpu"
            >
              {fixingAll ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Reparando fallas...</span>
                </>
              ) : privState.mode === 'none' ? (
                <>
                  <Lock className="w-4 h-4 text-amber-300" />
                  <span>Autorizar y Reparar</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Solucionar Todo ({pendingCount})</span>
                </>
              )}
            </motion.button>
          </div>
        </div>

        {/* Feedback banner */}
        <AnimatePresence>
          {bannerMsg && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={FAST_EASE}
              className="mt-4 p-3 rounded-xl bg-black/50 border border-white/10 text-[12.5px] text-zinc-200 flex flex-wrap items-center justify-between gap-2 transform-gpu"
            >
              <span>{bannerMsg}</span>
              <div className="flex items-center space-x-3 shrink-0">
                {privState.mode !== 'root' && pendingCount > 0 && (
                  <button
                    onClick={() => onRequestPermission('root')}
                    className="text-[12px] font-semibold text-blue-400 hover:underline"
                  >
                    Activar Root &rarr;
                  </button>
                )}
                {onOpenTerminal && (
                  <button
                    onClick={onOpenTerminal}
                    className="text-[12px] font-semibold text-zinc-300 hover:text-white underline"
                  >
                    Ver Terminal
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Autonomous Background Guardian Bar */}
        <div className="mt-4 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                serviceOn && privState.mode !== 'none'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[13.5px] font-semibold text-white">
                  Guardián Automático en Segundo Plano
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                    serviceOn && privState.mode !== 'none'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400 border-white/10'
                  }`}
                >
                  {serviceOn && privState.mode !== 'none' ? 'ACTIVO 24/7' : 'INACTIVO'}
                </span>
              </div>
              <p className="text-[12px] text-zinc-400 mt-0.5">
                {serviceOn && privState.mode !== 'none'
                  ? `${guardianStats.lastAction} · ${guardianStats.fixesCount} arreglos · +${guardianStats.ramFreedTotalMb} MB RAM · ${guardianStats.thermalDropsCount} enfriamientos`
                  : 'Repara fallas solo, libera RAM cuando baja del 32% y enfría el SoC si sube de 40.5°C.'}
              </p>
            </div>
          </div>

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={CUPERTINO_SPRING}
            onClick={() => onToggleGuardian(!serviceOn)}
            className={`px-4 py-2 rounded-xl text-[12.5px] font-semibold transition-colors shrink-0 border transform-gpu ${
              serviceOn && privState.mode !== 'none'
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                : 'bg-blue-600 hover:bg-blue-500 text-white border-blue-400/30'
            }`}
          >
            {serviceOn && privState.mode !== 'none' ? 'Guardián Activo ✓' : 'Activar Auto-Reparación'}
          </motion.button>
        </div>
      </MotionCard>

      {/* Fault List Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {faults.map((fault, idx) => {
          const Icon = categoryIcon(fault.category);
          const isFixingThis = fixingId === fault.id;
          const lockedByMode = fault.requiresRoot && privState.mode === 'shizuku';

          return (
            <MotionCard
              key={fault.id}
              index={idx + 1}
              className={`p-4 sm:p-5 rounded-2xl border transition-colors flex flex-col justify-between ${
                fault.fixed
                  ? 'bg-[#121318]/70 border-emerald-500/20'
                  : fault.severity === 'critical'
                  ? 'bg-[#1a1216]/90 border-rose-500/35 shadow-lg shadow-rose-950/20'
                  : 'bg-[#15161d]/90 border-amber-500/30'
              }`}
            >
              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div
                      className={`p-2.5 rounded-xl border shrink-0 ${
                        fault.fixed
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                          : fault.severity === 'critical'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-[15px] font-semibold text-white leading-snug">
                        {fault.title}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {fault.fixed ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Solucionado</span>
                          </span>
                        ) : fault.severity === 'critical' ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                            <ShieldAlert className="w-3 h-3" />
                            <span>Falla Crítica</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Degradación</span>
                          </span>
                        )}

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                            fault.requiresRoot
                              ? 'bg-blue-500/10 text-blue-300 border-blue-500/25'
                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                          }`}
                        >
                          {fault.requiresRoot ? 'Requiere Root' : 'Shizuku OK'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Description */}
                <p className="mt-3 text-[12.5px] text-zinc-400 leading-relaxed">
                  {fault.description}
                </p>

                {/* Detected vs Target values */}
                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="p-2 rounded-xl bg-black/50 border border-white/5">
                    <span className="text-zinc-500 block text-[10px]">Detectado:</span>
                    <span className={fault.fixed ? 'text-emerald-300' : 'text-amber-300'}>
                      {fault.detectedValue}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-black/50 border border-white/5">
                    <span className="text-zinc-500 block text-[10px]">Objetivo:</span>
                    <span className="text-zinc-200">{fault.targetValue}</span>
                  </div>
                </div>

                {/* Shell command preview */}
                <div className="mt-2.5 px-2.5 py-2 rounded-xl bg-black/60 border border-white/5 font-mono text-[10.5px] text-zinc-400 flex items-start space-x-2">
                  <Terminal className="w-3.5 h-3.5 text-zinc-500 shrink-0 mt-0.5" />
                  <span className="truncate" title={fault.fixCommands.join(' && ')}>
                    {fault.fixCommands[0]}
                  </span>
                </div>
              </div>

              {/* Footer Action */}
              <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-400/90 font-medium">
                  {fault.impact}
                </span>

                {fault.fixed ? (
                  <motion.span
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={CUPERTINO_SPRING}
                    className="text-[12px] font-semibold text-emerald-400 flex items-center space-x-1 shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Óptimo</span>
                  </motion.span>
                ) : (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    transition={CUPERTINO_SPRING}
                    onClick={() => handleFixSingle(fault)}
                    disabled={isFixingThis || fixingAll}
                    className={`px-3.5 py-1.5 rounded-xl text-[12px] font-semibold flex items-center space-x-1.5 transition-colors shrink-0 transform-gpu ${
                      privState.mode === 'none' || lockedByMode
                        ? 'bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-amber-500/30'
                        : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/20'
                    }`}
                  >
                    {isFixingThis ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Reparando...</span>
                      </>
                    ) : privState.mode === 'none' ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Autorizar</span>
                      </>
                    ) : lockedByMode ? (
                      <>
                        <Shield className="w-3.5 h-3.5" />
                        <span>Usar Root</span>
                      </>
                    ) : (
                      <>
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Solucionar</span>
                      </>
                    )}
                  </motion.button>
                )}
              </div>
            </MotionCard>
          );
        })}
      </div>
    </div>
  );
};
