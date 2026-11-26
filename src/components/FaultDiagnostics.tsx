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
import { CUPERTINO_SPRING, FAST_EASE, MotionCard, SNAPPY_SPRING } from './MotionPrimitives';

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

type FaultFilter = 'all' | 'pending' | 'fixed';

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
  const [filter, setFilter] = useState<FaultFilter>('all');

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
  const fixedCount = faults.filter((f) => f.fixed).length;
  const healthScore = report?.healthScore ?? 100;

  const filteredFaults = faults.filter((f) => {
    if (filter === 'pending') return !f.fixed;
    if (filter === 'fixed') return f.fixed;
    return true;
  });

  // Animated SVG ring math
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - Math.max(0, Math.min(100, healthScore)) / 100);
  const ringStrokeClass =
    healthScore >= 85
      ? 'text-emerald-400'
      : healthScore >= 60
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div className="space-y-5">
      {/* Top Health Summary Card */}
      <MotionCard index={0} className="p-5 sm:p-6 rounded-3xl bg-[#121318] border border-white/[0.08] shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            {/* Animated Circular Health Score Ring */}
            <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  className="text-zinc-800"
                />
                <motion.circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset }}
                  transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  className={ringStrokeClass}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-[21px] font-bold font-mono leading-none tabular-nums ${ringStrokeClass}`}>
                  {healthScore}
                </span>
                <span className="text-[9.5px] text-zinc-400 mt-0.5 font-medium">Salud %</span>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-[20px] sm:text-[22px] font-bold text-white tracking-tight">
                  Detector y Reparador de Fallas
                </h2>
                <span className="text-[11px] font-mono text-zinc-400">
                  {report?.realHardwareScan ? 'Sondeo ADB Real' : 'Telemetría Activa'}
                </span>
              </div>
              <p className="text-[13px] text-zinc-400 mt-1">
                {pendingCount === 0
                  ? 'Sistema optimizado: no se detectan cuellos de botella activos.'
                  : `${pendingCount} falla(s) reduciendo el rendimiento (${criticalCount} crítica(s), ${warningCount} advertencia(s)).`}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-zinc-400 tabular-nums">
                <span>
                  Privilegio:{' '}
                  <strong
                    className={
                      privState.mode === 'root'
                        ? 'text-blue-400'
                        : privState.mode === 'shizuku'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }
                  >
                    {privState.mode === 'none' ? 'Sin permisos' : privState.mode.toUpperCase()}
                  </strong>
                </span>
                {report?.scannedAt && (
                  <>
                    <span className="text-zinc-700" aria-hidden="true">·</span>
                    <span>Escaneo {report.scannedAt}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={() => runScan(true)}
              disabled={scanning || fixingAll}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[13px] font-semibold border border-white/10 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer transform-gpu"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin text-blue-400' : ''}`} />
              <span>{scanning ? 'Analizando...' : 'Reescanear'}</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={handleFixAll}
              disabled={fixingAll || scanning || pendingCount === 0}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-[13px] font-semibold shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 transition-colors cursor-pointer transform-gpu"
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
              <div className="flex items-center gap-3 shrink-0">
                {privState.mode !== 'root' && pendingCount > 0 && (
                  <button
                    onClick={() => onRequestPermission('root')}
                    className="text-[12px] font-semibold text-blue-400 hover:underline cursor-pointer"
                  >
                    Activar Root &rarr;
                  </button>
                )}
                {onOpenTerminal && (
                  <button
                    onClick={onOpenTerminal}
                    className="text-[12px] font-semibold text-zinc-300 hover:text-white underline cursor-pointer"
                  >
                    Ver Terminal
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Autonomous Background Guardian Bar */}
        <div className="mt-4 pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-xl border shrink-0 transition-colors ${
                serviceOn && privState.mode !== 'none'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-zinc-900 text-zinc-400 border-white/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-semibold text-white">
                  Guardián Automático en Segundo Plano
                </span>
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    serviceOn && privState.mode !== 'none'
                      ? 'text-emerald-400'
                      : 'text-zinc-500'
                  }`}
                >
                  {serviceOn && privState.mode !== 'none' ? '· Activo 24/7' : '· Inactivo'}
                </span>
              </div>
              <p className="text-[12px] text-zinc-400 mt-0.5 tabular-nums">
                {serviceOn && privState.mode !== 'none'
                  ? `${guardianStats.lastAction} · ${guardianStats.fixesCount} arreglos · +${guardianStats.ramFreedTotalMb} MB RAM · ${guardianStats.thermalDropsCount} enfriamientos`
                  : 'Repara fallas solo, libera RAM cuando baja del 32% y enfría el SoC si sube de 40.5°C.'}
              </p>
            </div>
          </div>

          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={SNAPPY_SPRING}
            onClick={() => onToggleGuardian(!serviceOn)}
            className={`px-4 py-2 rounded-xl text-[12.5px] font-semibold transition-colors shrink-0 border cursor-pointer transform-gpu ${
              serviceOn && privState.mode !== 'none'
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                : 'bg-blue-600 hover:bg-blue-500 text-white border-blue-400/30'
            }`}
          >
            {serviceOn && privState.mode !== 'none' ? 'Guardián Activo ✓' : 'Activar Auto-Reparación'}
          </motion.button>
        </div>
      </MotionCard>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#121318] border border-white/[0.08] gap-1">
          {[
            { id: 'all' as const, label: `Todas (${faults.length})` },
            { id: 'pending' as const, label: `Pendientes (${pendingCount})` },
            { id: 'fixed' as const, label: `Solucionadas (${fixedCount})` }
          ].map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`relative px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="faultFilterPill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-lg bg-zinc-800 border border-white/10"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fault List Grid */}
      {filteredFaults.length === 0 ? (
        <MotionCard className="p-8 rounded-2xl bg-[#121318] border border-white/[0.08] text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-[14px] font-semibold text-white">
            {filter === 'pending'
              ? 'No quedan fallas pendientes'
              : 'Aún no hay fallas reparadas en esta vista'}
          </p>
          <p className="text-[12px] text-zinc-400">
            Cambia el filtro superior o ejecuta un nuevo escaneo del sistema.
          </p>
        </MotionCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <AnimatePresence mode="popLayout">
            {filteredFaults.map((fault, idx) => {
              const Icon = categoryIcon(fault.category);
              const isFixingThis = fixingId === fault.id;
              const lockedByMode = fault.requiresRoot && privState.mode === 'shizuku';

              return (
                <motion.div
                  key={fault.id}
                  layout
                  initial={{ opacity: 0, y: 10, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ ...FAST_EASE, delay: Math.min(idx * 0.025, 0.14) }}
                  className={`p-4 sm:p-5 rounded-2xl border transition-colors flex flex-col justify-between transform-gpu ${
                    fault.fixed
                      ? 'bg-[#101216] border-emerald-500/20'
                      : fault.severity === 'critical'
                      ? 'bg-[#171115] border-rose-500/30'
                      : 'bg-[#13141a] border-amber-500/25'
                  }`}
                >
                  <div>
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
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
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            {fault.fixed ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Solucionado</span>
                              </span>
                            ) : fault.severity === 'critical' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-rose-400">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Falla Crítica</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-400">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Degradación</span>
                              </span>
                            )}
                            <span className="text-zinc-700" aria-hidden="true">·</span>
                            <span
                              className={`font-mono ${
                                fault.requiresRoot ? 'text-blue-300' : 'text-emerald-300'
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
                      <div className="p-2.5 rounded-xl bg-black/45 border border-white/[0.06]">
                        <span className="text-zinc-500 block text-[10px]">Detectado</span>
                        <span className={fault.fixed ? 'text-emerald-300' : 'text-amber-300'}>
                          {fault.detectedValue}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/45 border border-white/[0.06]">
                        <span className="text-zinc-500 block text-[10px]">Objetivo</span>
                        <span className="text-zinc-200">{fault.targetValue}</span>
                      </div>
                    </div>

                    {/* Shell command preview */}
                    <div className="mt-2.5 px-3 py-2 rounded-xl bg-black/55 border border-white/[0.06] font-mono text-[10.5px] text-zinc-400 flex items-start gap-2">
                      <Terminal className="w-3.5 h-3.5 text-zinc-500 shrink-0 mt-0.5" />
                      <span className="truncate" title={fault.fixCommands.join(' && ')}>
                        {fault.fixCommands[0]}
                      </span>
                    </div>
                  </div>

                  {/* Footer Action */}
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-emerald-400/90 font-medium">
                      {fault.impact}
                    </span>

                    {fault.fixed ? (
                      <motion.span
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={CUPERTINO_SPRING}
                        className="text-[12px] font-semibold text-emerald-400 flex items-center gap-1 shrink-0"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Óptimo</span>
                      </motion.span>
                    ) : (
                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        transition={SNAPPY_SPRING}
                        onClick={() => handleFixSingle(fault)}
                        disabled={isFixingThis || fixingAll}
                        className={`px-3.5 py-2 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer transform-gpu ${
                          privState.mode === 'none' || lockedByMode
                            ? 'bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-amber-500/30'
                            : 'bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-600/20'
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
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
