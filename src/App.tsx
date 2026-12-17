/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { HeaderNav, ActiveTab } from './components/HeaderNav';
import { CUPERTINO_SPRING, FAST_EASE } from './components/MotionPrimitives';
import { CupertinoPhoneFrame } from './components/CupertinoPhoneFrame';
import { CupertinoDashboard } from './components/CupertinoDashboard';
import { FaultDiagnostics } from './components/FaultDiagnostics';
import { ShellTerminal } from './components/ShellTerminal';
import { TouchBenchmark } from './components/TouchBenchmark';
import { CodeViewer } from './components/CodeViewer';
import { InstallGuide } from './components/InstallGuide';
import { BackgroundAppsManager } from './components/BackgroundAppsManager';
import { PermissionModal } from './components/PermissionModal';
import {
  AppOptimizationMode,
  BackgroundGuardianConfig,
  BackgroundGuardianStats,
  BackgroundNotificationItem,
  BackgroundTargetApp,
  CpuProfile,
  DeviceInfo,
  LogEntry,
  PrivMode,
  PrivilegeState,
  SystemMetrics
} from './types/opticboost';
import { privilegedExecutor } from './services/privilegedExecutor';
import { detectRealDevice, RealDetectionResult } from './services/deviceDetector';
import {
  DiagnosticReport,
  executeFaultRepair,
  scanSystemFaults
} from './services/faultDiagnostics';
import {
  requestBrowserNotificationPermission,
  sendBrowserOptimizationNotification
} from './services/notificationService';
import { optimizeSingleApp, resolveAndroidPackage } from './services/appOptimizer';
import {
  COMMAND_DEFINITIONS,
  getAnimationCommand,
  getGovernorCommand,
  getTouchBoostCommand,
  getZramResetCommand
} from './data/commands';
import { ExecutedToolResult, VoiceAssistantPanel } from './components/VoiceAssistantPanel';
import {
  AssistantActivityEvent,
  AssistantActivityKind,
  AssistantBubbleInsight,
  AssistantContextSnapshot,
  AssistantFunctionCall,
  VoiceActionBadge,
  VoiceExternalLink
} from './types/voiceAssistant';
import { buildSafeExternalUrl } from './services/voiceAssistantClient';
import { Seis6AccessGate, Seis6UnlockedInfo } from './components/Seis6AccessGate';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Panel Principal',
  diagnostics: 'Diagnóstico de Fallas',
  apps: 'Apps en 2º Plano',
  terminal: 'Terminal Shell',
  benchmark: 'Benchmark Táctil 300Hz',
  code: 'Código Flutter APK',
  guide: 'Guía de Instalación'
};

function formatClockNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

const FALLBACK_DEVICE: DeviceInfo = {
  brand: 'Motorola',
  manufacturer: 'motorola',
  model: 'Moto G84 5G',
  device: 'penangf',
  android: '14.0',
  soc: 'Snapdragon 695 5G'
};

function Boost6Workspace({ seis6Access }: { seis6Access: Seis6UnlockedInfo }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isPhoneFrame, setIsPhoneFrame] = useState(true);
  const [privState, setPrivState] = useState<PrivilegeState>(() => privilegedExecutor.getState());
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Permission Modal State (shared across Dashboard and FaultDiagnostics)
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [requestedPermMode, setRequestedPermMode] = useState<'shizuku' | 'root'>('shizuku');
  const [voiceOpen, setVoiceOpen] = useState(false);

  // Shared Hardware & Optimization State
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [realHardware, setRealHardware] = useState<RealDetectionResult | null>(null);
  const [metrics, setMetrics] = useState<SystemMetrics>({
    totalMb: 8192,
    availMb: 3420,
    tempC: 36.4,
    governor: 'schedutil',
    cpuUsagePct: 42,
    touchHz: 120,
    netLatencyMs: 44,
    zramUsedMb: 1840
  });
  const [profile, setProfile] = useState<CpuProfile>('balanced');
  const [netBoost, setNetBoost] = useState(false);
  const [touchBoost, setTouchBoost] = useState(false);
  const [serviceOn, setServiceOn] = useState(true);
  const [repairedIds, setRepairedIds] = useState<Set<string>>(() => new Set());
  const [healthScore, setHealthScore] = useState<number>(60);
  const [pendingFaultsCount, setPendingFaultsCount] = useState<number>(5);
  const [guardianConfig, setGuardianConfig] = useState<BackgroundGuardianConfig>({
    autoFixFaults: true,
    autoRamGuard: true,
    autoThermalGuard: true,
    notifyOptimizations: true
  });
  const [guardianStats, setGuardianStats] = useState<BackgroundGuardianStats>({
    fixesCount: 0,
    ramFreedTotalMb: 0,
    thermalDropsCount: 0,
    lastAction: 'Reducción continua RAM + °C activa',
    lastRunAt: null
  });
  const [notifications, setNotifications] = useState<BackgroundNotificationItem[]>([]);
  const [activeToast, setActiveToast] = useState<BackgroundNotificationItem | null>(null);
  const [targetApps, setTargetApps] = useState<BackgroundTargetApp[]>(() => {
    try {
      const saved = localStorage.getItem('boost6_target_apps');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [visitMeta] = useState(() => {
    let count = 1;
    let returning = false;
    try {
      const prev = Number(localStorage.getItem('boost6_visit_count') || '0');
      returning = prev > 0;
      count = prev + 1;
      localStorage.setItem('boost6_visit_count', String(count));
      localStorage.setItem('boost6_last_visit_at', new Date().toISOString());
    } catch {
      // Ignore storage errors
    }
    return {
      visitCount: count,
      isReturningVisit: returning,
      enteredAt: formatClockNow()
    };
  });
  const [activityFeed, setActivityFeed] = useState<AssistantActivityEvent[]>([]);
  const [lastChangedSetting, setLastChangedSetting] = useState<string | null>(null);
  const [bubbleInsight, setBubbleInsight] = useState<AssistantBubbleInsight | null>(null);
  const [pendingAutoPrompt, setPendingAutoPrompt] = useState<string | null>(null);

  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;
  const targetAppsRef = useRef(targetApps);
  targetAppsRef.current = targetApps;
  const activityFeedRef = useRef<AssistantActivityEvent[]>(activityFeed);
  activityFeedRef.current = activityFeed;
  const lastChangedRef = useRef<string | null>(lastChangedSetting);
  lastChangedRef.current = lastChangedSetting;
  const guardianBusyRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNotifByCatRef = useRef<Record<string, number>>({});
  const insightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryLoggedRef = useRef(false);
  const prevTrackedRef = useRef<{
    activeTab: ActiveTab;
    isPhoneFrame: boolean;
    profile: CpuProfile;
    netBoost: boolean;
    touchBoost: boolean;
    serviceOn: boolean;
    guardianConfig: BackgroundGuardianConfig;
    privMode: PrivMode;
    transport: PrivilegeState['transport'];
    repairedCount: number;
    targetAppsSig: string;
    logsLen: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('boost6_target_apps', JSON.stringify(targetApps));
    } catch {
      // Ignore storage errors
    }
  }, [targetApps]);

  useEffect(() => {
    return privilegedExecutor.subscribe(setPrivState);
  }, []);

  // Auto-detect real device on initial mount
  useEffect(() => {
    async function initRealDevice() {
      try {
        const result = await detectRealDevice();
        setRealHardware(result);
        setDevice(result.device);
        if (result.hardwareMemoryGb) {
          const totalRam = result.hardwareMemoryGb * 1024;
          setMetrics((prev) => ({
            ...prev,
            totalMb: totalRam,
            availMb: Math.round(totalRam * 0.42)
          }));
        }
      } catch {
        setDevice(FALLBACK_DEVICE);
      }
    }
    initRealDevice();
  }, []);

  // Periodic Telemetry
  useEffect(() => {
    const timer = setInterval(async () => {
      if (privilegedExecutor.isRealAdbConnected()) {
        const real = await privilegedExecutor.readRealMetrics();
        if (real) {
          setMetrics((prev) => ({
            ...prev,
            ...real,
            touchHz: touchBoost ? 300 : profile === 'extreme' ? 240 : 120,
            netLatencyMs: netBoost ? 19 : 46
          }));
          return;
        }
      }

      setMetrics((prev) => {
        const jitter = (Math.random() - 0.5) * 60;
        const tempDelta = (Math.random() - 0.5) * 0.4;
        let baseTemp = 36.0;
        let targetHz = 120;
        let targetGov = 'schedutil';

        if (profile === 'extreme') {
          baseTemp = 41.5;
          targetHz = touchBoost ? 300 : 240;
          targetGov = 'performance';
        } else if (profile === 'saver') {
          baseTemp = 31.8;
          targetHz = 60;
          targetGov = 'powersave';
        } else {
          baseTemp = 35.5;
          targetHz = touchBoost ? 240 : 120;
          targetGov = 'schedutil';
        }

        const ramGain = serviceOn && guardianConfig.autoRamGuard ? 85 : 0;
        const maxFreeTarget = Math.round(prev.totalMb * 0.78);
        const rawAvail = Math.round(prev.availMb + jitter + ramGain);
        const newAvail = Math.max(
          1200,
          Math.min(maxFreeTarget, prev.totalMb - 700, rawAvail)
        );
        const newZram =
          serviceOn && guardianConfig.autoRamGuard
            ? Math.max(96, Math.round(prev.zramUsedMb * 0.88))
            : prev.zramUsedMb;
        const coolingBias = serviceOn && guardianConfig.autoThermalGuard ? -3.4 : 0;
        const newTemp = +(
          Math.max(
            29.5,
            Math.min(65, prev.tempC * 0.85 + (baseTemp + tempDelta + coolingBias) * 0.15)
          )
        ).toFixed(1);
        const cpuUsage = Math.round(
          profile === 'extreme'
            ? 68 + Math.random() * 25
            : profile === 'saver'
            ? 18 + Math.random() * 12
            : 38 + Math.random() * 18
        );
        const netLatency = netBoost
          ? Math.round(18 + Math.random() * 8)
          : Math.round(48 + Math.random() * 25);

        return {
          ...prev,
          availMb: newAvail,
          zramUsedMb: newZram,
          tempC: newTemp,
          governor: targetGov,
          cpuUsagePct: cpuUsage,
          touchHz: targetHz,
          netLatencyMs: netLatency
        };
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [
    profile,
    touchBoost,
    netBoost,
    serviceOn,
    guardianConfig.autoRamGuard,
    guardianConfig.autoThermalGuard,
    privState.mode,
    privState.transport
  ]);

  const handleReportUpdated = useCallback((report: DiagnosticReport) => {
    setHealthScore(report.healthScore);
    setPendingFaultsCount(report.faults.filter((f) => !f.fixed).length);
  }, []);

  // Keep health summary synced when optimization toggles/repairedIds/transport change
  useEffect(() => {
    let active = true;
    scanSystemFaults({
      metrics: metricsRef.current,
      profile,
      netBoost,
      touchBoost,
      serviceOn,
      repairedIds
    }).then((report) => {
      if (active) handleReportUpdated(report);
    });
    return () => {
      active = false;
    };
  }, [profile, netBoost, touchBoost, serviceOn, repairedIds, privState.transport, handleReportUpdated]);

  const handleAddLog = useCallback((entry: Omit<LogEntry, 'id' | 'timestamp'>) => {
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const newEntry: LogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: timeStr,
      ...entry
    };
    setLogs((prev) => [...prev, newEntry]);
  }, []);

  const pushBgNotification = useCallback(
    (payload: Omit<BackgroundNotificationItem, 'id' | 'timestamp'>) => {
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      const item: BackgroundNotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: timeStr,
        ...payload
      };
      setNotifications((prev) => [item, ...prev].slice(0, 40));

      if (guardianConfig.notifyOptimizations) {
        setActiveToast(item);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => {
          setActiveToast(null);
        }, 4500);
        sendBrowserOptimizationNotification(item.title, item.body, `boost6-${item.category}`);
      }
    },
    [guardianConfig.notifyOptimizations]
  );

  const handleRequestPermission = useCallback((mode: 'shizuku' | 'root') => {
    setRequestedPermMode(mode);
    setPermModalOpen(true);
  }, []);

  const handleAuthorizeFromModal = async (target: 'shizuku' | 'root') => {
    const res = await privilegedExecutor.grantPermission(target);
    if (res.code !== 0) {
      handleAddLog({
        command: target === 'root' ? 'su -c "id"' : 'id',
        output: res.err || res.out || 'Permiso denegado',
        isError: true,
        exitCode: res.code,
        mode: privState.mode,
        realExecution: res.real
      });
      throw new Error(res.err || 'El dispositivo denegó el permiso.');
    }

    handleAddLog({
      command: target === 'root' ? 'su -c "id"' : 'shizuku-ping && id',
      output: res.out,
      exitCode: 0,
      mode: target,
      realExecution: res.real
    });

    if (res.real) {
      const realDev = await privilegedExecutor.readRealDeviceInfo();
      if (realDev) setDevice(realDev);
      const realMet = await privilegedExecutor.readRealMetrics();
      if (realMet) setMetrics((prev) => ({ ...prev, ...realMet }));
    }
  };

  const handleConnectWebUsb = async () => {
    const res = await privilegedExecutor.connectWebUsb();
    if (res.result) {
      handleAddLog({
        command: 'adb usb-connect && id && su -c "id -u"',
        output: res.result.out || res.message,
        isError: !res.ok,
        exitCode: res.result.code,
        mode: privilegedExecutor.getState().mode,
        realExecution: true
      });
    }
    if (res.ok) {
      const realDev = await privilegedExecutor.readRealDeviceInfo();
      if (realDev) setDevice(realDev);
      const realMet = await privilegedExecutor.readRealMetrics();
      if (realMet) setMetrics((prev) => ({ ...prev, ...realMet }));
    }
    return { ok: res.ok, message: res.message };
  };

  const handleUpdateRepairedIds = useCallback((add: string[], remove: string[] = []) => {
    setRepairedIds((prev) => {
      const next = new Set(prev);
      for (const id of add) next.add(id);
      for (const id of remove) next.delete(id);
      return next;
    });
  }, []);

  const handleMarkRepaired = useCallback((faultId: string) => {
    setRepairedIds((prev) => {
      const next = new Set(prev);
      next.add(faultId);
      return next;
    });
  }, []);

  const handleSyncAfterRepair = useCallback(async (repairedNow: string[]) => {
    if (repairedNow.includes('cpu_governor') || repairedNow.includes('slow_animations')) {
      setProfile((prev) => (prev === 'saver' ? 'balanced' : prev));
    }
    if (repairedNow.includes('wifi_scan_jitter') || repairedNow.includes('tcp_stack_latency')) {
      setNetBoost(true);
    }
    if (repairedNow.includes('touch_input_lag')) {
      setTouchBoost(true);
    }
    if (repairedNow.includes('doze_restriction')) {
      setServiceOn(true);
    }

    if (privilegedExecutor.isRealAdbConnected()) {
      const realMet = await privilegedExecutor.readRealMetrics();
      if (realMet) {
        setMetrics((prev) => ({
          ...prev,
          ...realMet,
          touchHz: repairedNow.includes('touch_input_lag') ? 300 : prev.touchHz,
          netLatencyMs:
            repairedNow.includes('wifi_scan_jitter') || repairedNow.includes('tcp_stack_latency')
              ? 19
              : prev.netLatencyMs
        }));
      }
    } else {
      setMetrics((prev) => {
        let nextAvail = prev.availMb;
        let nextTemp = prev.tempC;
        let nextZram = prev.zramUsedMb;
        let nextGov = prev.governor;
        let nextTouchHz = prev.touchHz;
        let nextNetMs = prev.netLatencyMs;

        if (repairedNow.includes('ram_pressure')) {
          nextAvail = Math.min(prev.totalMb - 800, prev.availMb + 1420);
          nextTemp = Math.max(30, +(prev.tempC - 0.8).toFixed(1));
        }
        if (repairedNow.includes('vfs_zram_bloat')) {
          nextAvail = Math.min(prev.totalMb - 700, nextAvail + 560);
          nextZram = 64;
        }
        if (repairedNow.includes('cpu_governor') && nextGov === 'powersave') {
          nextGov = 'schedutil';
        }
        if (repairedNow.includes('touch_input_lag')) {
          nextTouchHz = 300;
        }
        if (repairedNow.includes('wifi_scan_jitter') || repairedNow.includes('tcp_stack_latency')) {
          nextNetMs = 19;
        }
        if (repairedNow.includes('thermal_throttling')) {
          nextTemp = Math.max(32.5, +(nextTemp - 2.8).toFixed(1));
          if (nextGov === 'performance') nextGov = 'schedutil';
        }

        return {
          ...prev,
          availMb: nextAvail,
          tempC: nextTemp,
          zramUsedMb: nextZram,
          governor: nextGov,
          touchHz: nextTouchHz,
          netLatencyMs: nextNetMs
        };
      });
    }
  }, []);

  // Continuous Autonomous Guardian Loop: always lowers RAM consumption & SoC temperature and repairs faults
  const runBackgroundGuardianCycle = useCallback(async () => {
    const mode = privilegedExecutor.getState().mode;
    if (!serviceOn || mode === 'none' || guardianBusyRef.current) return;

    guardianBusyRef.current = true;
    try {
      const m = metricsRef.current;
      const availRatio = m.totalMb > 0 ? m.availMb / m.totalMb : 0.4;
      const isRoot = mode === 'root';
      const nowMs = Date.now();
      const shouldNotifyCategory = (cat: string, cooldownMs = 20000) => {
        const last = lastNotifByCatRef.current[cat] ?? 0;
        if (nowMs - last >= cooldownMs) {
          lastNotifByCatRef.current[cat] = nowMs;
          return true;
        }
        return false;
      };

      const actions: string[] = [];
      let freedMbNow = 0;
      let thermalDropsNow = 0;
      let fixesNow = 0;

      // 1. Continuous RAM & ZRAM Reducer (keeps memory consumption continuously low in Shizuku & Root)
      if (guardianConfig.autoRamGuard && (availRatio < 0.72 || m.zramUsedMb > 360)) {
        const deepSweep = availRatio < 0.55 || m.zramUsedMb > 700;
        const ramCmds = deepSweep
          ? isRoot
            ? [
                'pm trim-caches 999G',
                'am kill-all',
                'sync; echo 3 > /proc/sys/vm/drop_caches',
                'echo 1 > /proc/sys/vm/compact_memory'
              ]
            : [
                'pm trim-caches 999G',
                'am kill-all',
                'cmd activity idle-maintenance 2>/dev/null || true',
                'am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true'
              ]
          : ['pm trim-caches 999G', 'am kill-all'];
        for (const cmd of ramCmds) {
          const res = await privilegedExecutor.run(cmd, {
            requireRoot: isRoot && cmd.includes('/proc/')
          });
          handleAddLog({
            command: `[Guardián RAM] ${cmd}`,
            output: res.out || res.err || 'Memoria optimizada continuamente',
            isError: res.code !== 0,
            exitCode: res.code,
            mode,
            realExecution: res.real
          });
        }
        freedMbNow += deepSweep ? (isRoot ? 620 : 480) : 280;
        fixesNow += 1;
        actions.push(`RAM -${freedMbNow} MB consumo`);
        if (!privilegedExecutor.isRealAdbConnected()) {
          setMetrics((prev) => ({
            ...prev,
            availMb: Math.min(Math.round(prev.totalMb * 0.78), prev.availMb + freedMbNow),
            zramUsedMb: deepSweep ? Math.max(64, Math.round(prev.zramUsedMb * 0.5)) : Math.max(96, Math.round(prev.zramUsedMb * 0.8))
          }));
        }
        handleUpdateRepairedIds(deepSweep ? ['ram_pressure', 'vfs_zram_bloat'] : ['ram_pressure']);
        if (shouldNotifyCategory('ram')) {
          pushBgNotification({
            title: `Consumo RAM reducido (+${freedMbNow} MB libres)`,
            body: deepSweep
              ? 'Cachés DEX, procesos y memoria virtual depurados continuamente.'
              : 'Procesos y cachés limpiados en segundo plano para mantener RAM baja.',
            category: 'ram'
          });
        }
      }

      // 2. Continuous Thermal Cooling Guard (actively cools whenever >= 33.5°C)
      if (guardianConfig.autoThermalGuard && m.tempC >= 33.5) {
        const coolCmds = [
          'am kill-all',
          'pm trim-caches 999G',
          'settings put global wifi_scan_throttle_enabled 1'
        ];
        if (isRoot) {
          const coolGov = m.tempC >= 39.0 ? 'powersave' : 'schedutil';
          coolCmds.push(
            `for c in /sys/devices/system/cpu/cpufreq/policy*; do [ -w "$c/scaling_governor" ] && echo ${coolGov} > "$c/scaling_governor"; done`
          );
        } else if (m.tempC >= 37.5) {
          coolCmds.push('cmd power set-fixed-performance-mode-enabled false 2>/dev/null || true');
        }
        if (profile === 'extreme' && m.tempC >= 37.5) {
          setProfile(m.tempC >= 39.5 ? 'saver' : 'balanced');
        }
        for (const cmd of coolCmds) {
          const res = await privilegedExecutor.run(cmd, {
            requireRoot: isRoot && cmd.includes('/sys/')
          });
          handleAddLog({
            command: `[Guardián Térmico] ${cmd}`,
            output: res.out || res.err || 'Enfriamiento continuo aplicado',
            isError: res.code !== 0,
            exitCode: res.code,
            mode,
            realExecution: res.real
          });
        }
        thermalDropsNow += 1;
        fixesNow += 1;
        actions.push(`SoC enfriándose (${m.tempC.toFixed(1)}°C)`);
        if (!privilegedExecutor.isRealAdbConnected()) {
          setMetrics((prev) => ({
            ...prev,
            tempC: Math.max(30.2, +(prev.tempC - 1.4).toFixed(1)),
            governor: m.tempC >= 39.0 ? 'powersave' : 'schedutil'
          }));
        }
        handleUpdateRepairedIds(['thermal_throttling']);
        if (shouldNotifyCategory('thermal')) {
          pushBgNotification({
            title: `Enfriamiento continuo (${m.tempC.toFixed(1)}°C)`,
            body: isRoot
              ? 'Carga reducida y governor térmico ajustado para seguir bajando temperatura.'
              : 'Procesos limitados y escaneo WiFi restringido para mantener fresco el SoC.',
            category: 'thermal'
          });
        }
      }

      // 3. Auto-Repair Pending Performance Faults (all faults enabled in Shizuku and Root)
      if (guardianConfig.autoFixFaults) {
        const currentReport = await scanSystemFaults({
          metrics: metricsRef.current,
          profile,
          netBoost,
          touchBoost,
          serviceOn,
          repairedIds
        });
        const eligible = currentReport.faults.filter((f) => !f.fixed);
        if (eligible.length > 0) {
          const fixedNow: string[] = [];
          const fixedTitles: string[] = [];
          for (const fault of eligible) {
            const res = await executeFaultRepair(fault, (entry) =>
              handleAddLog({
                ...entry,
                command: `[Guardián Auto-Fix] ${entry.command}`
              })
            );
            if (res.ok) {
              handleMarkRepaired(fault.id);
              fixedNow.push(fault.id);
              fixedTitles.push(fault.title);
            }
          }
          if (fixedNow.length > 0) {
            await handleSyncAfterRepair(fixedNow);
            fixesNow += fixedNow.length;
            actions.push(`${fixedNow.length} falla(s) reparada(s)`);
            pushBgNotification({
              title: `${fixedNow.length} falla(s) reparada(s)`,
              body: fixedTitles.slice(0, 3).join(' · ') + (fixedTitles.length > 3 ? ` (+${fixedTitles.length - 3} más)` : ''),
              category: 'fault'
            });
          }
        }
        const refreshed = await scanSystemFaults({
          metrics: metricsRef.current,
          profile,
          netBoost,
          touchBoost,
          serviceOn,
          repairedIds
        });
        handleReportUpdated(refreshed);
      }

      // 4. Optimize User-Selected Background Target Apps
      const activeApps = targetAppsRef.current.filter((a) => a.enabled);
      if (activeApps.length > 0) {
        const doneIds: string[] = [];
        for (const app of activeApps) {
          const ok = await optimizeSingleApp(app, handleAddLog, false);
          if (ok) doneIds.push(app.id);
        }
        if (doneIds.length > 0) {
          const now = new Date();
          const appTs = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          setTargetApps((prev) =>
            prev.map((a) => (doneIds.includes(a.id) ? { ...a, lastOptimizedAt: appTs } : a))
          );
          fixesNow += doneIds.length;
          actions.push(`${doneIds.length} app(s) en 2º plano`);
          if (shouldNotifyCategory('apps', 40000)) {
            pushBgNotification({
              title: `${doneIds.length} app(s) optimizadas en 2º plano`,
              body: activeApps
                .slice(0, 3)
                .map((a) => a.label)
                .join(' · '),
              category: 'system'
            });
          }
        }
      }

      if (fixesNow > 0) {
        const now = new Date();
        const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setGuardianStats((prev) => ({
          fixesCount: prev.fixesCount + fixesNow,
          ramFreedTotalMb: prev.ramFreedTotalMb + freedMbNow,
          thermalDropsCount: prev.thermalDropsCount + thermalDropsNow,
          lastAction: actions.join(' · '),
          lastRunAt: ts
        }));
      }
    } finally {
      guardianBusyRef.current = false;
    }
  }, [
    serviceOn,
    guardianConfig,
    profile,
    netBoost,
    touchBoost,
    repairedIds,
    handleAddLog,
    handleUpdateRepairedIds,
    handleMarkRepaired,
    handleSyncAfterRepair,
    handleReportUpdated,
    pushBgNotification
  ]);

  useEffect(() => {
    if (!serviceOn || privState.mode === 'none') return;
    const immediate = setTimeout(() => {
      runBackgroundGuardianCycle();
    }, 350);
    const interval = setInterval(() => {
      runBackgroundGuardianCycle();
    }, 5000);
    return () => {
      clearTimeout(immediate);
      clearInterval(interval);
    };
  }, [serviceOn, privState.mode, runBackgroundGuardianCycle]);

  const handleRunCustomCommand = async (rawCmd: string, _mode: PrivMode) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;

    const currentMode = privilegedExecutor.getState().mode;
    const isRoot = currentMode === 'root';
    const requiresRoot =
      isRoot &&
      (cmd.includes('/proc/') ||
        cmd.includes('/sys/') ||
        cmd.includes('sysctl') ||
        cmd.includes('zram0') ||
        cmd.includes('touchboost') ||
        cmd.includes('touch_boost'));

    try {
      const res = await privilegedExecutor.run(cmd, { requireRoot: requiresRoot });
      handleAddLog({
        command: cmd,
        output: res.out || res.err || `exit ${res.code}`,
        isError: res.code !== 0,
        exitCode: res.code,
        mode: currentMode,
        realExecution: res.real
      });
    } catch (err: unknown) {
      handleAddLog({
        command: cmd,
        output: err instanceof Error ? err.message : 'Permiso denegado',
        isError: true,
        exitCode: 1,
        mode: currentMode,
        realExecution: false
      });
    }
  };

  const recordActivity = useCallback(
    (
      kind: AssistantActivityKind,
      summary: string,
      opts?: {
        detail?: string;
        screen?: string;
        markAsSetting?: boolean;
        insight?: Omit<AssistantBubbleInsight, 'id' | 'kind' | 'screenLabel'>;
        insightDurationMs?: number;
      }
    ) => {
      const screenLabel = opts?.screen ?? TAB_LABELS[activeTab];
      const evt: AssistantActivityEvent = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: formatClockNow(),
        kind,
        screen: screenLabel,
        summary,
        detail: opts?.detail
      };

      setActivityFeed((prev) => {
        const next = [evt, ...prev].slice(0, 20);
        activityFeedRef.current = next;
        return next;
      });

      if (opts?.markAsSetting !== false && kind !== 'app_enter' && kind !== 'navigation') {
        setLastChangedSetting(summary);
        lastChangedRef.current = summary;
      }

      if (opts?.insight) {
        const card: AssistantBubbleInsight = {
          id: evt.id,
          kind,
          screenLabel,
          ...opts.insight
        };
        setBubbleInsight(card);
        if (insightTimerRef.current) clearTimeout(insightTimerRef.current);
        insightTimerRef.current = setTimeout(() => {
          setBubbleInsight(null);
        }, opts.insightDurationMs ?? 8500);
      }
    },
    [activeTab]
  );

  // Detect entry into Boost6 once device & initial diagnostic summary are ready
  useEffect(() => {
    if (entryLoggedRef.current) return;
    const t = setTimeout(() => {
      if (entryLoggedRef.current) return;
      entryLoggedRef.current = true;
      const devName = device ? `${device.brand} ${device.model}` : 'tu dispositivo Android';
      const entrySummary = `${visitMeta.isReturningVisit ? 'Regresaste a' : 'Entraste a'} Boost6 · ${devName}`;
      recordActivity('app_enter', entrySummary, {
        detail: `Salud ${healthScore}% · ${pendingFaultsCount} fallas pendientes · Perfil ${profile}`,
        markAsSetting: false,
        insightDurationMs: 14000,
        insight: {
          title: visitMeta.isReturningVisit ? 'De vuelta en Boost6' : 'Bienvenido a Boost6',
          summary: `${devName} · Salud ${healthScore}% y ${pendingFaultsCount} fallas por revisar.`,
          actionLabel: 'Analizar inicio',
          prompt:
            'Acabo de entrar a Boost6. Hazme un análisis profundo y fácil de entender del estado actual de mi dispositivo, las fallas pendientes y qué ajustes me conviene hacer primero.'
        }
      });
    }, 850);
    return () => clearTimeout(t);
  }, [device, healthScore, pendingFaultsCount, profile, recordActivity, visitMeta.isReturningVisit]);

  // Detect all user navigation and real-time setting/option adjustments across the whole app
  useEffect(() => {
    const targetAppsSig = targetApps
      .map((a) => `${a.packageName}:${a.mode}:${a.enabled ? 1 : 0}`)
      .join('|');

    if (!prevTrackedRef.current) {
      prevTrackedRef.current = {
        activeTab,
        isPhoneFrame,
        profile,
        netBoost,
        touchBoost,
        serviceOn,
        guardianConfig: { ...guardianConfig },
        privMode: privState.mode,
        transport: privState.transport,
        repairedCount: repairedIds.size,
        targetAppsSig,
        logsLen: logs.length
      };
      return;
    }

    const prev = prevTrackedRef.current;

    if (prev.activeTab !== activeTab) {
      const label = TAB_LABELS[activeTab];
      const screenTips: Record<ActiveTab, { summary: string; prompt: string }> = {
        dashboard: {
          summary: `Salud ${healthScore}%, perfil ${profile.toUpperCase()} y ${metricsRef.current.availMb} MB RAM libres.`,
          prompt: 'Estoy en el Panel Principal. Analiza a fondo mis métricas, perfil actual y qué ajustes me conviene activar o evitar.'
        },
        diagnostics: {
          summary: `${pendingFaultsCount} falla(s) detectadas en el sistema.`,
          prompt: 'Estoy en Diagnóstico de Fallas. Explícame de forma comprensible qué fallas tengo pendientes, cuáles afectan más el rendimiento y cuáles conviene reparar.'
        },
        apps: {
          summary: `${targetApps.filter((a) => a.enabled).length} app(s) activas en optimización en 2º plano.`,
          prompt: 'Estoy en Apps en 2º Plano. Analiza mi configuración de apps y explícame la diferencia entre modo Boost y modo Eco según mis juegos o apps.'
        },
        terminal: {
          summary: `${logs.length} comando(s) registrados en consola.`,
          prompt: 'Estoy en Terminal Shell. Analiza mis últimos comandos ejecutados y explícame qué impacto tienen en el sistema.'
        },
        benchmark: {
          summary: `Muestreo táctil actual ${metricsRef.current.touchHz}Hz.`,
          prompt: 'Estoy en Benchmark Táctil 300Hz. Explícame cómo interpretar mi latencia táctil y qué ajustes reducen el input lag.'
        },
        code: {
          summary: 'Código fuente nativo Flutter APK.',
          prompt: 'Estoy viendo el código Flutter del APK. Explícame cómo funciona su motor nativo y el asistente.'
        },
        guide: {
          summary: 'Guía de conexión USB / Shizuku / Root.',
          prompt: 'Estoy en la Guía de Instalación. Explícame paso a paso la forma más segura de conectar Shizuku o WebUSB en mi teléfono.'
        }
      };

      recordActivity('navigation', `Entraste a ${label}`, {
        markAsSetting: false,
        insightDurationMs: 7500,
        insight: {
          title: label,
          summary: screenTips[activeTab].summary,
          actionLabel: 'Analizar sección',
          prompt: screenTips[activeTab].prompt
        }
      });
    }

    if (prev.isPhoneFrame !== isPhoneFrame) {
      recordActivity(
        'setting_change',
        `Modo de vista cambiado a ${isPhoneFrame ? 'Marco Móvil' : 'Vista Expandida'}`
      );
    }

    if (prev.profile !== profile) {
      const profileExplain: Record<CpuProfile, string> = {
        saver: 'Modo Ahorro: baja frecuencias CPU y prioriza batería y temperatura fría.',
        balanced: 'Modo Equilibrado (schedutil): balance dinámico entre fluidez y consumo.',
        extreme: 'Modo Extremo: máxima respuesta de CPU y animaciones 0.25x, eleva consumo/calor.'
      };
      recordActivity('setting_change', `Perfil CPU cambiado de ${prev.profile.toUpperCase()} a ${profile.toUpperCase()}`, {
        detail: profileExplain[profile],
        insight: {
          title: `Perfil ${profile.toUpperCase()} activado`,
          summary: profileExplain[profile],
          actionLabel: 'Explicar impacto',
          prompt: `Acabo de cambiar el perfil de CPU de ${prev.profile} a ${profile}. Explícame en profundidad cómo cambia el rendimiento, batería, temperatura y cuándo conviene usarlo.`
        }
      });
    }

    if (prev.netBoost !== netBoost) {
      recordActivity('setting_change', `Boost de Red Ping Bajo ${netBoost ? 'activado' : 'desactivado'}`, {
        insight: {
          title: netBoost ? 'Boost de Red activado' : 'Boost de Red desactivado',
          summary: netBoost
            ? `Latencia objetivo ${metricsRef.current.netLatencyMs}ms con reducción de escaneo WiFi.`
            : 'Parámetros de red restaurados a valores stock.',
          actionLabel: 'Analizar red',
          prompt: `Acabo de ${netBoost ? 'activar' : 'desactivar'} el Boost de Red. Explícame exactamente qué ajustes aplica y cómo impacta mis juegos o navegación.`
        }
      });
    }

    if (prev.touchBoost !== touchBoost) {
      recordActivity('setting_change', `Boost Táctil 300Hz ${touchBoost ? 'activado' : 'desactivado'}`, {
        insight: {
          title: touchBoost ? 'Boost Táctil 300Hz ON' : 'Boost Táctil restaurado',
          summary: touchBoost
            ? 'Menor filtro táctil y mayor tasa de muestreo para respuesta rápida.'
            : 'Sensibilidad táctil restaurada al estándar del sistema.',
          actionLabel: 'Explicar ajuste',
          prompt: `Acabo de ${touchBoost ? 'activar' : 'desactivar'} el Boost Táctil 300Hz. Explícame de forma comprensible qué cambia en la pantalla táctil y sus ventajas o consumo.`
        }
      });
    }

    if (prev.serviceOn !== serviceOn) {
      recordActivity('setting_change', `Guardián 24/7 ${serviceOn ? 'activado' : 'pausado'}`, {
        insight: {
          title: serviceOn ? 'Guardián 24/7 activo' : 'Guardián 24/7 pausado',
          summary: serviceOn
            ? 'Monitoreo continuo de RAM, temperatura y fallas encendido.'
            : 'Las correcciones automáticas en segundo plano quedaron pausadas.',
          actionLabel: 'Analizar Guardián',
          prompt: `Acabo de ${serviceOn ? 'activar' : 'pausar'} el Guardián 24/7. Explícame qué hace en segundo plano con esta configuración y qué cambia si lo dejo así.`
        }
      });
    }

    const gcChanges: string[] = [];
    if (prev.guardianConfig.autoFixFaults !== guardianConfig.autoFixFaults) {
      gcChanges.push(`Auto-reparación de fallas ${guardianConfig.autoFixFaults ? 'ON' : 'OFF'}`);
    }
    if (prev.guardianConfig.autoRamGuard !== guardianConfig.autoRamGuard) {
      gcChanges.push(`Guardián RAM ${guardianConfig.autoRamGuard ? 'ON' : 'OFF'}`);
    }
    if (prev.guardianConfig.autoThermalGuard !== guardianConfig.autoThermalGuard) {
      gcChanges.push(`Guardián Térmico ${guardianConfig.autoThermalGuard ? 'ON' : 'OFF'}`);
    }
    if (prev.guardianConfig.notifyOptimizations !== guardianConfig.notifyOptimizations) {
      gcChanges.push(`Notificaciones ${guardianConfig.notifyOptimizations ? 'ON' : 'OFF'}`);
    }
    if (gcChanges.length > 0) {
      const msg = gcChanges.join(' · ');
      recordActivity('setting_change', `Ajuste Guardián: ${msg}`, {
        insight: {
          title: 'Configuración Guardián',
          summary: msg,
          actionLabel: 'Analizar efecto',
          prompt: `Acabo de modificar el Guardián (${msg}). Explícame qué cambia en mi equipo con este ajuste.`
        }
      });
    }

    if (prev.privMode !== privState.mode || prev.transport !== privState.transport) {
      recordActivity(
        'permission',
        `Modo de ejecución: ${privState.mode.toUpperCase()} (${privState.transport})`,
        {
          insight: {
            title: `Permisos: ${privState.mode.toUpperCase()}`,
            summary:
              privState.mode === 'root'
                ? 'Acceso total UID 0 habilitado para ajustes de kernel y 300Hz.'
                : privState.mode === 'shizuku'
                ? 'Shizuku/ADB activo para caché, animaciones y apps sin Root.'
                : 'Sin privilegios activos; comandos reales en espera de autorización.',
            actionLabel: 'Qué puedo hacer',
            prompt: `Mi modo de ejecución ahora es ${privState.mode} vía ${privState.transport}. Explícame claramente qué optimizaciones reales están desbloqueadas y cuáles requieren otro permiso.`
          }
        }
      );
    }

    if (repairedIds.size > prev.repairedCount) {
      const diff = repairedIds.size - prev.repairedCount;
      recordActivity(
        'diagnostic',
        `${diff} falla(s) reparada(s) · Salud ${healthScore}%`,
        {
          insight: {
            title: `Reparación aplicada (${healthScore}%)`,
            summary: `Quedan ${pendingFaultsCount} fallas pendientes por revisar.`,
            actionLabel: 'Analizar mejoras',
            prompt: `Se acaban de reparar ${diff} falla(s) y mi salud subió a ${healthScore}%. Explícame qué mejoró realmente y qué falta por optimizar.`
          }
        }
      );
    }

    if (targetAppsSig !== prev.targetAppsSig) {
      const enabledApps = targetApps.filter((a) => a.enabled);
      const boostCount = enabledApps.filter((a) => a.mode === 'boost').length;
      const ecoCount = enabledApps.filter((a) => a.mode === 'eco').length;
      recordActivity(
        'app_rule',
        `Apps en 2º Plano actualizadas (${enabledApps.length} activas · ${boostCount} Boost, ${ecoCount} Eco)`,
        {
          insight: {
            title: 'Reglas de Apps actualizadas',
            summary: `${enabledApps.length} app(s) activas (${boostCount} Boost, ${ecoCount} Eco).`,
            actionLabel: 'Analizar apps',
            prompt:
              'Acabo de modificar mis Apps en 2º Plano. Analiza mis reglas Boost y Eco actuales y explícame cómo afectan la RAM, batería y fluidez de esas apps.'
          }
        }
      );
    }

    if (logs.length > prev.logsLen) {
      const latestLog = logs[logs.length - 1];
      if (
        latestLog &&
        !latestLog.command.startsWith('[Guardián ') &&
        !latestLog.command.startsWith('[Voz IA')
      ) {
        recordActivity('command', `Ejecutado: ${latestLog.command}`, {
          detail: latestLog.isError ? 'Con advertencia/error' : 'Salida correcta'
        });
      }
    }

    prevTrackedRef.current = {
      activeTab,
      isPhoneFrame,
      profile,
      netBoost,
      touchBoost,
      serviceOn,
      guardianConfig: { ...guardianConfig },
      privMode: privState.mode,
      transport: privState.transport,
      repairedCount: repairedIds.size,
      targetAppsSig,
      logsLen: logs.length
    };
  }, [
    activeTab,
    guardianConfig,
    healthScore,
    isPhoneFrame,
    logs,
    netBoost,
    pendingFaultsCount,
    privState.mode,
    privState.transport,
    profile,
    recordActivity,
    repairedIds.size,
    serviceOn,
    targetApps,
    touchBoost
  ]);

  const assistantContextSnapshot = useMemo<AssistantContextSnapshot>(
    () => ({
      activeTab,
      activeTabLabel: TAB_LABELS[activeTab],
      isPhoneFrame,
      sessionEnteredAt: visitMeta.enteredAt,
      isReturningVisit: visitMeta.isReturningVisit,
      visitCount: visitMeta.visitCount,
      privMode: privState.mode,
      transport: privState.transport,
      device: device
        ? {
            brand: device.brand,
            model: device.model,
            soc: device.soc,
            android: device.android
          }
        : null,
      metrics: {
        availMb: metrics.availMb,
        totalMb: metrics.totalMb,
        tempC: metrics.tempC,
        governor: metrics.governor,
        touchHz: metrics.touchHz,
        netLatencyMs: metrics.netLatencyMs,
        zramUsedMb: metrics.zramUsedMb
      },
      profile,
      netBoost,
      touchBoost,
      serviceOn,
      guardianConfig: { ...guardianConfig },
      guardianStats: {
        fixesCount: guardianStats.fixesCount,
        ramFreedTotalMb: guardianStats.ramFreedTotalMb,
        thermalDropsCount: guardianStats.thermalDropsCount,
        lastAction: guardianStats.lastAction
      },
      healthScore,
      pendingFaultsCount,
      lastChangedSetting,
      recentActivity: activityFeed,
      targetApps: targetApps.map((a) => ({
        label: a.label,
        packageName: a.packageName,
        mode: a.mode,
        enabled: a.enabled
      }))
    }),
    [
      activeTab,
      activityFeed,
      device,
      guardianConfig,
      guardianStats,
      healthScore,
      isPhoneFrame,
      lastChangedSetting,
      metrics,
      netBoost,
      pendingFaultsCount,
      privState.mode,
      privState.transport,
      profile,
      serviceOn,
      targetApps,
      touchBoost,
      visitMeta.enteredAt,
      visitMeta.isReturningVisit,
      visitMeta.visitCount
    ]
  );

  const getAssistantContextSnapshot = useCallback((): AssistantContextSnapshot => {
    const m = metricsRef.current;
    return {
      activeTab,
      activeTabLabel: TAB_LABELS[activeTab],
      isPhoneFrame,
      sessionEnteredAt: visitMeta.enteredAt,
      isReturningVisit: visitMeta.isReturningVisit,
      visitCount: visitMeta.visitCount,
      privMode: privState.mode,
      transport: privState.transport,
      device: device
        ? {
            brand: device.brand,
            model: device.model,
            soc: device.soc,
            android: device.android
          }
        : null,
      metrics: {
        availMb: m.availMb,
        totalMb: m.totalMb,
        tempC: m.tempC,
        governor: m.governor,
        touchHz: m.touchHz,
        netLatencyMs: m.netLatencyMs,
        zramUsedMb: m.zramUsedMb
      },
      profile,
      netBoost,
      touchBoost,
      serviceOn,
      guardianConfig: { ...guardianConfig },
      guardianStats: {
        fixesCount: guardianStats.fixesCount,
        ramFreedTotalMb: guardianStats.ramFreedTotalMb,
        thermalDropsCount: guardianStats.thermalDropsCount,
        lastAction: guardianStats.lastAction
      },
      healthScore,
      pendingFaultsCount,
      lastChangedSetting: lastChangedRef.current,
      recentActivity: activityFeedRef.current,
      targetApps: targetAppsRef.current.map((a) => ({
        label: a.label,
        packageName: a.packageName,
        mode: a.mode,
        enabled: a.enabled
      }))
    };
  }, [
    activeTab,
    device,
    guardianConfig,
    guardianStats.fixesCount,
    guardianStats.lastAction,
    guardianStats.ramFreedTotalMb,
    guardianStats.thermalDropsCount,
    healthScore,
    isPhoneFrame,
    netBoost,
    pendingFaultsCount,
    privState.mode,
    privState.transport,
    profile,
    serviceOn,
    touchBoost,
    visitMeta.enteredAt,
    visitMeta.isReturningVisit,
    visitMeta.visitCount
  ]);

  const executeAssistantToolCall = useCallback(
    async (call: AssistantFunctionCall): Promise<ExecutedToolResult> => {
      const args = call.args ?? {};
      const currentMode = privilegedExecutor.getState().mode;
      const makeBadge = (
        label: string,
        scope: VoiceActionBadge['scope'] = 'in-app',
        status: VoiceActionBadge['status'] = 'ok'
      ): VoiceActionBadge => ({
        id: `badge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        scope,
        status
      });

      switch (call.name) {
        case 'add_background_app': {
          const rawApps = Array.isArray(args.apps) ? args.apps : [];
          const optimizeNow = args.optimizeNow !== false;
          const addedOrUpdated: BackgroundTargetApp[] = [];
          const badges: VoiceActionBadge[] = [];

          for (const item of rawApps) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as { appName?: unknown; packageName?: unknown; mode?: unknown };
            const appName = typeof rec.appName === 'string' ? rec.appName.trim() : '';
            const explicitPkg = typeof rec.packageName === 'string' ? rec.packageName : undefined;
            if (!appName && !explicitPkg) continue;

            const resolved = resolveAndroidPackage(appName || explicitPkg || '', explicitPkg);
            const modeChoice: AppOptimizationMode = rec.mode === 'eco' ? 'eco' : 'boost';

            const existing = targetAppsRef.current.find(
              (a) => a.packageName === resolved.packageName
            );

            if (existing) {
              const updated: BackgroundTargetApp = {
                ...existing,
                mode: modeChoice,
                enabled: true
              };
              setTargetApps((prev) =>
                prev.map((a) => (a.id === existing.id ? updated : a))
              );
              addedOrUpdated.push(updated);
              badges.push(makeBadge(`${updated.label} (${modeChoice})`, 'in-app'));
            } else {
              const newItem: BackgroundTargetApp = {
                id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                packageName: resolved.packageName,
                label: resolved.label,
                mode: modeChoice,
                enabled: true,
                lastOptimizedAt: null
              };
              setTargetApps((prev) => [newItem, ...prev]);
              addedOrUpdated.push(newItem);
              badges.push(makeBadge(`+ ${newItem.label} (${modeChoice})`, 'in-app'));
            }
          }

          let optimizedCount = 0;
          if (optimizeNow && addedOrUpdated.length > 0 && privilegedExecutor.isAuthorized()) {
            const now = new Date();
            const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
            const doneIds: string[] = [];
            for (const appItem of addedOrUpdated) {
              const ok = await optimizeSingleApp(appItem, handleAddLog, true);
              if (ok) {
                doneIds.push(appItem.id);
                optimizedCount += 1;
              }
            }
            if (doneIds.length > 0) {
              setTargetApps((prev) =>
                prev.map((a) => (doneIds.includes(a.id) ? { ...a, lastOptimizedAt: ts } : a))
              );
              pushBgNotification({
                title: `${doneIds.length} app(s) agregadas y optimizadas`,
                body: addedOrUpdated.map((a) => a.label).join(' · '),
                category: 'system'
              });
            }
          }

          return {
            response: {
              ok: addedOrUpdated.length > 0,
              addedApps: addedOrUpdated.map((a) => ({
                label: a.label,
                packageName: a.packageName,
                mode: a.mode
              })),
              optimizedNow: optimizedCount,
              needsPermissionToRunCommands:
                optimizeNow && !privilegedExecutor.isAuthorized()
            },
            badges
          };
        }

        case 'manage_background_app': {
          const action = typeof args.action === 'string' ? args.action : '';
          const query = typeof args.appNameOrPackage === 'string' ? args.appNameOrPackage.trim().toLowerCase() : '';
          const list = targetAppsRef.current;

          if (action === 'optimize_all') {
            if (!privilegedExecutor.isAuthorized()) {
              handleRequestPermission('shizuku');
              return {
                response: { ok: false, reason: 'Permiso Shizuku o Root requerido para optimizar.' },
                badges: [makeBadge('Requiere permiso Shizuku/Root', 'in-app', 'warning')]
              };
            }
            const enabledApps = list.filter((a) => a.enabled);
            let done = 0;
            const now = new Date();
            const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
            const doneIds: string[] = [];
            for (const appItem of enabledApps) {
              if (await optimizeSingleApp(appItem, handleAddLog, true)) {
                doneIds.push(appItem.id);
                done += 1;
              }
            }
            if (doneIds.length > 0) {
              setTargetApps((prev) =>
                prev.map((a) => (doneIds.includes(a.id) ? { ...a, lastOptimizedAt: ts } : a))
              );
            }
            return {
              response: { ok: true, optimizedCount: done },
              badges: [makeBadge(`${done} app(s) optimizadas`, 'in-app')]
            };
          }

          const target = list.find(
            (a) =>
              a.label.toLowerCase().includes(query) ||
              a.packageName.toLowerCase().includes(query)
          );
          if (!target) {
            return {
              response: { ok: false, error: `No encontré "${query}" en tu lista de Apps en 2º Plano.` },
              badges: [makeBadge('App no encontrada en lista', 'in-app', 'warning')]
            };
          }

          if (action === 'remove') {
            setTargetApps((prev) => prev.filter((a) => a.id !== target.id));
            return {
              response: { ok: true, removed: target.label },
              badges: [makeBadge(`Quitada: ${target.label}`, 'in-app')]
            };
          }

          if (action === 'enable' || action === 'disable') {
            const nextEnabled = action === 'enable';
            setTargetApps((prev) =>
              prev.map((a) => (a.id === target.id ? { ...a, enabled: nextEnabled } : a))
            );
            return {
              response: { ok: true, app: target.label, enabled: nextEnabled },
              badges: [makeBadge(`${target.label}: ${nextEnabled ? 'Activa' : 'Pausada'}`, 'in-app')]
            };
          }

          if (action === 'set_mode') {
            const nextMode: AppOptimizationMode = args.mode === 'eco' ? 'eco' : 'boost';
            setTargetApps((prev) =>
              prev.map((a) => (a.id === target.id ? { ...a, mode: nextMode } : a))
            );
            return {
              response: { ok: true, app: target.label, mode: nextMode },
              badges: [makeBadge(`${target.label} -> ${nextMode}`, 'in-app')]
            };
          }

          if (action === 'optimize') {
            if (!privilegedExecutor.isAuthorized()) {
              handleRequestPermission('shizuku');
              return {
                response: { ok: false, reason: 'Autoriza Shizuku o Root primero.' },
                badges: [makeBadge('Requiere permiso', 'in-app', 'warning')]
              };
            }
            const ok = await optimizeSingleApp(target, handleAddLog, true);
            if (ok) {
              const now = new Date();
              const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
              setTargetApps((prev) =>
                prev.map((a) => (a.id === target.id ? { ...a, lastOptimizedAt: ts } : a))
              );
            }
            return {
              response: { ok, app: target.label },
              badges: [makeBadge(`${target.label} optimizada`, 'in-app', ok ? 'ok' : 'error')]
            };
          }

          return { response: { ok: false, error: 'Acción no reconocida.' } };
        }

        case 'run_deep_clean': {
          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Se requiere autorizar Shizuku o Root primero.' },
              badges: [makeBadge('Requiere Shizuku/Root', 'in-app', 'warning')]
            };
          }
          const isRoot = currentMode === 'root';
          const cmds = isRoot
            ? ['pm trim-caches 999G', 'am kill-all', 'sync; echo 3 > /proc/sys/vm/drop_caches', 'echo 1 > /proc/sys/vm/compact_memory']
            : ['pm trim-caches 999G', 'am kill-all', 'cmd activity idle-maintenance 2>/dev/null || true', 'am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true'];
          for (const cmd of cmds) {
            const res = await privilegedExecutor.run(cmd, { requireRoot: isRoot && cmd.includes('/proc/') });
            handleAddLog({
              command: `[Voz IA · Limpieza] ${cmd}`,
              output: res.out || res.err || 'OK',
              isError: res.code !== 0,
              exitCode: res.code,
              mode: currentMode,
              realExecution: res.real
            });
          }
          handleUpdateRepairedIds(['ram_pressure', 'vfs_zram_bloat']);
          const freedMb = isRoot ? 2180 : 1680;
          if (privilegedExecutor.isRealAdbConnected()) {
            const realMet = await privilegedExecutor.readRealMetrics();
            if (realMet) setMetrics((prev) => ({ ...prev, ...realMet }));
          } else {
            setMetrics((prev) => ({
              ...prev,
              availMb: Math.min(prev.totalMb - 800, prev.availMb + freedMb),
              tempC: Math.max(30, +(prev.tempC - 1.2).toFixed(1))
            }));
          }
          pushBgNotification({
            title: `Limpieza por voz (+${freedMb} MB)`,
            body: 'Cachés DEX y procesos en segundo plano depurados.',
            category: 'ram'
          });
          return {
            response: { ok: true, freedMb, mode: currentMode },
            badges: [makeBadge(`Limpieza +${freedMb} MB`, 'in-app')]
          };
        }

        case 'set_cpu_profile': {
          const targetProf: CpuProfile =
            args.profile === 'extreme'
              ? 'extreme'
              : args.profile === 'saver'
              ? 'saver'
              : 'balanced';
          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Autoriza Shizuku o Root para cambiar el perfil CPU.' },
              badges: [makeBadge('Requiere permiso', 'in-app', 'warning')]
            };
          }
          const animCmd = getAnimationCommand(targetProf);
          const animRes = await privilegedExecutor.run(animCmd);
          handleAddLog({
            command: `[Voz IA · CPU] ${animCmd}`,
            output: animRes.out || 'OK',
            exitCode: animRes.code,
            mode: currentMode,
            realExecution: animRes.real
          });
          const isRoot = currentMode === 'root';
          const govCmd = getGovernorCommand(targetProf, isRoot);
          const govRes = await privilegedExecutor.run(govCmd, { requireRoot: isRoot });
          handleAddLog({
            command: `[Voz IA · Governor] ${govCmd}`,
            output: govRes.out || 'OK',
            exitCode: govRes.code,
            mode: currentMode,
            realExecution: govRes.real
          });
          setProfile(targetProf);
          if (targetProf === 'extreme') {
            handleUpdateRepairedIds(['cpu_governor', 'slow_animations']);
          } else if (targetProf === 'balanced') {
            handleUpdateRepairedIds(['cpu_governor']);
          } else {
            handleUpdateRepairedIds([], ['cpu_governor', 'slow_animations']);
          }
          return {
            response: { ok: true, profile: targetProf, mode: currentMode },
            badges: [makeBadge(`Perfil ${targetProf.toUpperCase()}`, 'in-app')]
          };
        }

        case 'toggle_network_boost': {
          const enabled = Boolean(args.enabled);
          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Autoriza Shizuku o Root para ajustar la red.' },
              badges: [makeBadge('Requiere permiso', 'in-app', 'warning')]
            };
          }
          if (enabled) {
            if (currentMode === 'root') {
              const netCmds = COMMAND_DEFINITIONS.filter(
                (c) => c.category === 'network' && c.id === 'net_low_latency'
              );
              for (const c of netCmds) {
                const r = await privilegedExecutor.run(c.command, { requireRoot: true });
                handleAddLog({
                  command: `[Voz IA · Red] ${c.command}`,
                  output: r.out || 'OK',
                  exitCode: r.code,
                  mode: currentMode,
                  realExecution: r.real
                });
              }
              await privilegedExecutor.run('settings put global wifi_scan_throttle_enabled 1');
            } else {
              const cmd = 'settings put global wifi_scan_throttle_enabled 1; settings put global ble_scan_always_enabled 0; cmd wifi set-wifi-watchdog-enabled false 2>/dev/null || true';
              const r = await privilegedExecutor.run(cmd);
              handleAddLog({
                command: `[Voz IA · Red] ${cmd}`,
                output: r.out || 'OK',
                exitCode: r.code,
                mode: currentMode,
                realExecution: r.real
              });
            }
            handleUpdateRepairedIds(['wifi_scan_jitter', 'tcp_stack_latency']);
          } else {
            await privilegedExecutor.run('settings put global wifi_scan_throttle_enabled 0; settings put global ble_scan_always_enabled 1');
            if (currentMode === 'root') {
              await privilegedExecutor.run('sysctl -w net.ipv4.tcp_low_latency=0', { requireRoot: true });
            }
            handleUpdateRepairedIds([], ['wifi_scan_jitter', 'tcp_stack_latency']);
          }
          setNetBoost(enabled);
          return {
            response: { ok: true, netBoost: enabled },
            badges: [makeBadge(enabled ? 'Red Ping Bajo ON' : 'Red Stock', 'in-app')]
          };
        }

        case 'toggle_touch_boost': {
          const enabled = Boolean(args.enabled);
          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Autoriza Shizuku o Root para ajustar Boost Táctil.' },
              badges: [makeBadge('Requiere Shizuku/Root', 'in-app', 'warning')]
            };
          }
          const isRoot = currentMode === 'root';
          const cmd = getTouchBoostCommand(enabled, isRoot);
          const res = await privilegedExecutor.run(cmd, { requireRoot: isRoot });
          handleAddLog({
            command: `[Voz IA · Touch] ${cmd}`,
            output: res.out || 'OK',
            exitCode: res.code,
            mode: currentMode,
            realExecution: res.real
          });
          setTouchBoost(enabled);
          handleUpdateRepairedIds(enabled ? ['touch_input_lag'] : [], enabled ? [] : ['touch_input_lag']);
          return {
            response: { ok: true, touchBoost: enabled, mode: currentMode },
            badges: [makeBadge(enabled ? 'Táctil 300Hz ON' : 'Táctil 120Hz', 'in-app')]
          };
        }

        case 'reset_zram': {
          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Autoriza Shizuku o Root para purgar ZRAM/Swap.' },
              badges: [makeBadge('Requiere Shizuku/Root', 'in-app', 'warning')]
            };
          }
          const isRoot = currentMode === 'root';
          const cmd = getZramResetCommand(isRoot);
          const res = await privilegedExecutor.run(cmd, { requireRoot: isRoot });
          handleAddLog({
            command: `[Voz IA · ZRAM] ${cmd}`,
            output: res.out || 'ZRAM / Swap purgado',
            exitCode: res.code,
            mode: currentMode,
            realExecution: res.real
          });
          handleUpdateRepairedIds(['vfs_zram_bloat']);
          setMetrics((prev) => ({ ...prev, zramUsedMb: 64 }));
          return {
            response: { ok: true, zramUsedMb: 64, mode: currentMode },
            badges: [makeBadge('ZRAM purgada', 'in-app')]
          };
        }

        case 'configure_guardian_service': {
          if (typeof args.serviceOn === 'boolean') {
            setServiceOn(args.serviceOn);
            if (args.serviceOn) {
              requestBrowserNotificationPermission();
              handleUpdateRepairedIds(['doze_restriction']);
            }
          }
          setGuardianConfig((prev) => ({
            autoFixFaults: typeof args.autoFixFaults === 'boolean' ? args.autoFixFaults : prev.autoFixFaults,
            autoRamGuard: typeof args.autoRamGuard === 'boolean' ? args.autoRamGuard : prev.autoRamGuard,
            autoThermalGuard: typeof args.autoThermalGuard === 'boolean' ? args.autoThermalGuard : prev.autoThermalGuard,
            notifyOptimizations: typeof args.notifyOptimizations === 'boolean' ? args.notifyOptimizations : prev.notifyOptimizations
          }));
          return {
            response: { ok: true, serviceOn: typeof args.serviceOn === 'boolean' ? args.serviceOn : serviceOn },
            badges: [makeBadge('Guardián 24/7 actualizado', 'in-app')]
          };
        }

        case 'scan_and_repair_faults': {
          const fixAll = args.fixAll !== false;
          const faultId = typeof args.faultId === 'string' ? args.faultId : '';
          const report = await scanSystemFaults({
            metrics: metricsRef.current,
            profile,
            netBoost,
            touchBoost,
            serviceOn,
            repairedIds
          });
          handleReportUpdated(report);

          const pending = report.faults.filter((f) => !f.fixed);
          if (!fixAll && !faultId) {
            return {
              response: {
                ok: true,
                healthScore: report.healthScore,
                pendingFaults: pending.map((f) => ({
                  id: f.id,
                  title: f.title,
                  severity: f.severity,
                  requiresRoot: false
                }))
              },
              badges: [makeBadge(`Escaneo: ${pending.length} falla(s)`, 'in-app')]
            };
          }

          if (currentMode === 'none') {
            handleRequestPermission('shizuku');
            return {
              response: { ok: false, error: 'Autoriza Shizuku o Root para reparar fallas.' },
              badges: [makeBadge('Requiere permiso', 'in-app', 'warning')]
            };
          }

          const targets = faultId
            ? pending.filter((f) => f.id === faultId)
            : pending;

          const repairedNow: string[] = [];
          for (const fault of targets) {
            const res = await executeFaultRepair(fault, handleAddLog);
            if (res.ok) {
              handleMarkRepaired(fault.id);
              repairedNow.push(fault.id);
            }
          }
          if (repairedNow.length > 0) {
            await handleSyncAfterRepair(repairedNow);
          }

          return {
            response: {
              ok: true,
              repairedCount: repairedNow.length,
              repairedIds: repairedNow,
              skippedRootCount: 0
            },
            badges: [makeBadge(`${repairedNow.length} falla(s) reparada(s)`, 'in-app')]
          };
        }

        case 'get_system_status': {
          return {
            response: getAssistantContextSnapshot() as unknown as Record<string, unknown>,
            badges: [makeBadge('Telemetría leída', 'in-app', 'info')]
          };
        }

        case 'authorize_privilege_or_usb': {
          const action = typeof args.action === 'string' ? args.action : '';
          if (action === 'connect_usb') {
            const res = await handleConnectWebUsb();
            return {
              response: { ok: res.ok, message: res.message },
              badges: [makeBadge(res.ok ? 'WebUSB conectado' : 'WebUSB cancelado', 'device', res.ok ? 'ok' : 'warning')]
            };
          }
          if (action === 'revoke') {
            privilegedExecutor.revokePermissions();
            return {
              response: { ok: true, mode: 'none' },
              badges: [makeBadge('Permisos revocados', 'in-app')]
            };
          }
          if (action === 'switch_shizuku' && privilegedExecutor.selectMode('shizuku')) {
            return { response: { ok: true, mode: 'shizuku' }, badges: [makeBadge('Modo Shizuku', 'in-app')] };
          }
          if (action === 'switch_root' && privilegedExecutor.selectMode('root')) {
            return { response: { ok: true, mode: 'root' }, badges: [makeBadge('Modo Root', 'in-app')] };
          }
          const target = action.includes('root') ? 'root' : 'shizuku';
          handleRequestPermission(target);
          return {
            response: { ok: true, modalOpenedFor: target },
            badges: [makeBadge(`Solicitando permiso ${target.toUpperCase()}`, 'in-app', 'info')]
          };
        }

        case 'navigate_app_ui': {
          const validTabs: ActiveTab[] = [
            'dashboard',
            'diagnostics',
            'apps',
            'terminal',
            'benchmark',
            'code',
            'guide'
          ];
          const tab = typeof args.tab === 'string' ? (args.tab as ActiveTab) : undefined;
          if (tab && validTabs.includes(tab)) {
            setActiveTab(tab);
          }
          if (typeof args.isPhoneFrame === 'boolean') {
            setIsPhoneFrame(args.isPhoneFrame);
          }
          return {
            response: { ok: true, activeTab: tab ?? activeTab },
            badges: [makeBadge(`Vista: ${tab ?? 'actualizada'}`, 'in-app', 'info')]
          };
        }

        case 'execute_device_shell_command': {
          const cmd = typeof args.command === 'string' ? args.command.trim() : '';
          const summary = typeof args.summary === 'string' ? args.summary : cmd;
          const requireRoot = Boolean(args.requireRoot);
          if (!cmd) {
            return { response: { ok: false, error: 'Comando vacío.' } };
          }
          if (currentMode === 'none') {
            handleRequestPermission(requireRoot ? 'root' : 'shizuku');
            return {
              response: {
                ok: false,
                error: 'Autoriza Shizuku o Root (o conecta WebUSB) para ejecutar comandos en el sistema.'
              },
              badges: [makeBadge('Requiere permiso para shell', 'device', 'warning')]
            };
          }
          try {
            const res = await privilegedExecutor.run(cmd, { requireRoot });
            handleAddLog({
              command: `[Voz IA · Sistema] ${cmd}`,
              output: res.out || res.err || `exit ${res.code}`,
              isError: res.code !== 0,
              exitCode: res.code,
              mode: currentMode,
              realExecution: res.real
            });
            return {
              response: {
                ok: res.code === 0,
                exitCode: res.code,
                output: res.out,
                error: res.err,
                realDevice: res.real
              },
              badges: [
                makeBadge(
                  summary.slice(0, 38),
                  'device',
                  res.code === 0 ? 'ok' : 'error'
                )
              ]
            };
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Permiso insuficiente';
            return {
              response: { ok: false, error: msg },
              badges: [makeBadge(msg.slice(0, 36), 'device', 'warning')]
            };
          }
        }

        case 'open_external_action': {
          const actionType = typeof args.actionType === 'string' ? args.actionType : 'open_url';
          const target = typeof args.target === 'string' ? args.target.trim() : '';
          const label = typeof args.label === 'string' ? args.label.trim() : target;
          const externalLinks: VoiceExternalLink[] = [];
          const badges: VoiceActionBadge[] = [];

          if (actionType === 'launch_android_app') {
            const resolved = resolveAndroidPackage(target);
            const launchCmd = `monkey -p ${resolved.packageName} -c android.intent.category.LAUNCHER 1`;
            if (privilegedExecutor.isAuthorized()) {
              const res = await privilegedExecutor.run(launchCmd);
              handleAddLog({
                command: `[Voz IA · Lanzar App] ${launchCmd}`,
                output: res.out || res.err || `Lanzando ${resolved.label}`,
                isError: res.code !== 0,
                exitCode: res.code,
                mode: privilegedExecutor.getState().mode,
                realExecution: res.real
              });
              badges.push(makeBadge(`Abrir ${resolved.label}`, 'device', res.code === 0 ? 'ok' : 'warning'));
            }

            const webFallbacks: Record<string, string> = {
              'com.google.android.youtube': 'https://www.youtube.com',
              'com.spotify.music': 'https://open.spotify.com',
              'com.whatsapp': 'https://web.whatsapp.com',
              'com.instagram.android': 'https://www.instagram.com',
              'com.zhiliaoapp.musically': 'https://www.tiktok.com',
              'com.discord': 'https://discord.com/app',
              'com.netflix.mediaclient': 'https://www.netflix.com',
              'com.google.android.apps.maps': 'https://maps.google.com',
              'tv.twitch.android.app': 'https://www.twitch.tv',
              'com.twitter.android': 'https://x.com'
            };
            const webUrl = webFallbacks[resolved.packageName];
            if (webUrl) {
              externalLinks.push({ label: `Abrir ${resolved.label} en navegador`, url: webUrl });
            }

            return {
              response: {
                ok: true,
                app: resolved.label,
                packageName: resolved.packageName,
                androidExecuted: privilegedExecutor.isAuthorized(),
                webUrl: webUrl || null
              },
              badges: badges.length ? badges : [makeBadge(`Intent: ${resolved.label}`, 'external')],
              externalLinks
            };
          }

          const safeUrl = buildSafeExternalUrl(actionType, target);
          if (!safeUrl) {
            return {
              response: { ok: false, error: 'Solo se permiten enlaces seguros http:// o https://.' },
              badges: [makeBadge('URL bloqueada por seguridad', 'external', 'warning')]
            };
          }

          if (privilegedExecutor.isAuthorized()) {
            const viewCmd = `am start -a android.intent.action.VIEW -d "${safeUrl.replace(/"/g, '')}"`;
            const res = await privilegedExecutor.run(viewCmd);
            handleAddLog({
              command: `[Voz IA · Navegador Android] ${viewCmd}`,
              output: res.out || 'Intent VIEW enviado',
              isError: res.code !== 0,
              exitCode: res.code,
              mode: privilegedExecutor.getState().mode,
              realExecution: res.real
            });
          }

          externalLinks.push({ label: label || safeUrl, url: safeUrl });
          badges.push(makeBadge(`Enlace externo listo`, 'external'));

          return {
            response: { ok: true, url: safeUrl, label },
            badges,
            externalLinks
          };
        }

        case 'device_and_productivity_action': {
          const action = typeof args.action === 'string' ? args.action : '';
          const content = typeof args.content === 'string' ? args.content : '';
          const title = typeof args.title === 'string' ? args.title : 'Boost6';
          const target = typeof args.target === 'string' ? args.target.trim() : '';

          if (action === 'copy_to_clipboard') {
            if (!content.trim()) {
              return { response: { ok: false, error: 'Texto vacío para copiar.' } };
            }
            try {
              if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(content);
              }
              return {
                response: { ok: true, copiedChars: content.length },
                badges: [makeBadge('Copiado al portapapeles', 'in-app')]
              };
            } catch {
              return {
                response: { ok: false, error: 'El navegador bloqueó el acceso al portapapeles.' },
                badges: [makeBadge('Error de portapapeles', 'in-app', 'warning')]
              };
            }
          }

          if (action === 'share_text') {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
              try {
                await navigator.share({ title, text: content });
                return {
                  response: { ok: true, shared: true },
                  badges: [makeBadge('Contenido compartido', 'external')]
                };
              } catch {
                // fallback to clipboard
              }
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && content) {
              await navigator.clipboard.writeText(content).catch(() => {});
            }
            return {
              response: { ok: true, copiedAsFallback: true },
              badges: [makeBadge('Listo para compartir (copiado)', 'in-app')]
            };
          }

          if (action === 'set_timer') {
            const rawSec = typeof args.seconds === 'number' ? args.seconds : Number(args.seconds);
            const seconds = Number.isFinite(rawSec) && rawSec > 0 ? Math.min(86400, Math.round(rawSec)) : 60;
            const timerLabel = title || `Temporizador (${seconds}s)`;

            if (privilegedExecutor.isAuthorized()) {
              const cmd = `am start -a android.intent.action.SET_TIMER --ei android.intent.extra.alarm.LENGTH ${seconds} --es android.intent.extra.alarm.MESSAGE "${timerLabel.replace(/"/g, '')}"`;
              const r = await privilegedExecutor.run(cmd);
              handleAddLog({
                command: `[Voz IA · Timer] ${cmd}`,
                output: r.out || 'Temporizador configurado en Android',
                exitCode: r.code,
                mode: currentMode,
                realExecution: r.real
              });
            }

            setTimeout(() => {
              pushBgNotification({
                title: `Tiempo terminado: ${timerLabel}`,
                body: `Tu temporizador de ${seconds} segundos ha finalizado.`,
                category: 'system'
              });
            }, seconds * 1000);

            return {
              response: { ok: true, seconds, label: timerLabel },
              badges: [makeBadge(`Timer ${seconds}s iniciado`, 'device')]
            };
          }

          if (action === 'set_alarm') {
            const hour = typeof args.hour === 'number' ? Math.max(0, Math.min(23, Math.round(args.hour))) : 8;
            const minutes = typeof args.minutes === 'number' ? Math.max(0, Math.min(59, Math.round(args.minutes))) : 0;
            const alarmLabel = title || 'Alarma Boost6';
            if (privilegedExecutor.isAuthorized()) {
              const cmd = `am start -a android.intent.action.SET_ALARM --ei android.intent.extra.alarm.HOUR ${hour} --ei android.intent.extra.alarm.MINUTES ${minutes} --es android.intent.extra.alarm.MESSAGE "${alarmLabel.replace(/"/g, '')}"`;
              const r = await privilegedExecutor.run(cmd);
              handleAddLog({
                command: `[Voz IA · Alarma] ${cmd}`,
                output: r.out || `Alarma ${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
                exitCode: r.code,
                mode: currentMode,
                realExecution: r.real
              });
            }
            pushBgNotification({
              title: `Alarma ${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
              body: alarmLabel,
              category: 'system'
            });
            return {
              response: { ok: true, hour, minutes, label: alarmLabel },
              badges: [makeBadge(`Alarma ${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`, 'device')]
            };
          }

          if (action === 'adjust_volume') {
            const dir = typeof args.direction === 'string' ? args.direction : 'up';
            const keyCode = dir === 'down' ? 25 : dir === 'mute' ? 164 : 24;
            if (privilegedExecutor.isAuthorized()) {
              const cmd = `input keyevent ${keyCode}`;
              const r = await privilegedExecutor.run(cmd);
              handleAddLog({
                command: `[Voz IA · Volumen] ${cmd}`,
                output: r.out || `Volumen (${dir})`,
                exitCode: r.code,
                mode: currentMode,
                realExecution: r.real
              });
            }
            return {
              response: { ok: true, direction: dir },
              badges: [makeBadge(`Volumen: ${dir}`, 'device')]
            };
          }

          if (action === 'open_settings') {
            const actionMap: Record<string, string> = {
              wifi: 'android.settings.WIFI_SETTINGS',
              bluetooth: 'android.settings.BLUETOOTH_SETTINGS',
              display: 'android.settings.DISPLAY_SETTINGS',
              battery: 'android.settings.BATTERY_SAVER_SETTINGS',
              sound: 'android.settings.SOUND_SETTINGS',
              location: 'android.settings.LOCATION_SOURCE_SETTINGS',
              apps: 'android.settings.APPLICATION_SETTINGS',
              dev: 'android.settings.APPLICATION_DEVELOPMENT_SETTINGS',
              main: 'android.settings.SETTINGS'
            };
            const settingsIntent = actionMap[target.toLowerCase()] || 'android.settings.SETTINGS';
            if (privilegedExecutor.isAuthorized()) {
              const cmd = `am start -a ${settingsIntent}`;
              const r = await privilegedExecutor.run(cmd);
              handleAddLog({
                command: `[Voz IA · Ajustes] ${cmd}`,
                output: r.out || settingsIntent,
                exitCode: r.code,
                mode: currentMode,
                realExecution: r.real
              });
            }
            return {
              response: { ok: true, settingsIntent, executedViaShell: privilegedExecutor.isAuthorized() },
              badges: [makeBadge(`Ajustes: ${target || 'sistema'}`, 'device')]
            };
          }

          if (action === 'toggle_flashlight') {
            const enabled = args.enabled !== false;
            if (privilegedExecutor.isAuthorized()) {
              const val = enabled ? '1' : '0';
              const cmd = `cmd statusbar ${enabled ? 'expand-notifications' : 'collapse'} 2>/dev/null; for f in /sys/class/leds/*torch*/brightness /sys/class/leds/flashlight/brightness; do [ -w "$f" ] && echo ${val} > "$f"; done; true`;
              await privilegedExecutor.run(cmd, { requireRoot: currentMode === 'root' });
            }
            return {
              response: { ok: true, flashlight: enabled },
              badges: [makeBadge(enabled ? 'Linterna ON' : 'Linterna OFF', 'device')]
            };
          }

          if (action === 'dial_number') {
            const digits = target.replace(/[^0-9+*#]/g, '');
            if (!digits) {
              return { response: { ok: false, error: 'Número telefónico inválido.' } };
            }
            if (privilegedExecutor.isAuthorized()) {
              await privilegedExecutor.run(`am start -a android.intent.action.DIAL -d "tel:${digits}"`);
            }
            return {
              response: { ok: true, number: digits },
              badges: [makeBadge(`Marcar: ${digits}`, 'device')]
            };
          }

          if (action === 'compose_email') {
            const email = target.replace(/[^a-zA-Z0-9._%+-@]/g, '');
            const mailUrl = `mailto:${email}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(content)}`;
            if (privilegedExecutor.isAuthorized()) {
              await privilegedExecutor.run(`am start -a android.intent.action.SENDTO -d "${mailUrl}"`);
            }
            return {
              response: { ok: true, to: email },
              badges: [makeBadge(`Correo a ${email || 'destinatario'}`, 'external')]
            };
          }

          return { response: { ok: false, error: `Acción no soportada: ${action}` } };
        }

        default:
          return { response: { ok: false, error: `Función desconocida: ${call.name}` } };
      }
    },
    [
      activeTab,
      getAssistantContextSnapshot,
      handleAddLog,
      handleConnectWebUsb,
      handleMarkRepaired,
      handleReportUpdated,
      handleRequestPermission,
      handleSyncAfterRepair,
      handleUpdateRepairedIds,
      netBoost,
      profile,
      pushBgNotification,
      repairedIds,
      serviceOn,
      touchBoost
    ]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans selection:bg-blue-600 selection:text-white">
        {/* Shared Permission Modal */}
        <PermissionModal
          isOpen={permModalOpen}
          requestedMode={requestedPermMode}
          privState={privState}
          onClose={() => setPermModalOpen(false)}
          onConnectWebUsb={handleConnectWebUsb}
          onAuthorizeMode={handleAuthorizeFromModal}
        />

        {/* Floating Background Optimization Notification Banner */}
        <AnimatePresence>
          {activeToast && (
            <motion.div
              key={activeToast.id}
              initial={{ opacity: 0, y: -20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.96 }}
              transition={CUPERTINO_SPRING}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] rounded-2xl bg-[#16181E]/95 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden transform-gpu"
            >
              <div className="px-3.5 py-2.5 flex items-start gap-3">
                <img
                  src="/assets/aistudio/1795533739884_8e5d1d5c.jpg"
                  alt="Boost6"
                  className="w-8 h-8 rounded-xl object-cover shrink-0 border border-white/10"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-white truncate">
                      {activeToast.title}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0 tabular-nums">
                      {activeToast.timestamp}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-snug line-clamp-2 mt-0.5">
                    {activeToast.body}
                  </p>
                </div>
                <button
                  onClick={() => setActiveToast(null)}
                  className="text-[14px] leading-none text-zinc-400 hover:text-white px-1 py-0.5 shrink-0 cursor-pointer"
                  aria-label="Cerrar notificación"
                >
                  ×
                </button>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 4.5, ease: 'linear' }}
                className={`h-0.5 w-full origin-left transform-gpu ${
                  activeToast.category === 'thermal'
                    ? 'bg-amber-400'
                    : activeToast.category === 'fault'
                    ? 'bg-emerald-400'
                    : 'bg-blue-500'
                }`}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Header */}
        <HeaderNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isPhoneFrame={isPhoneFrame}
          onTogglePhoneFrame={() => setIsPhoneFrame(!isPhoneFrame)}
          onOpenVoiceAssistant={() => setVoiceOpen((prev) => !prev)}
          logCount={logs.length}
          pendingFaults={pendingFaultsCount}
          targetAppsCount={targetApps.filter((a) => a.enabled).length}
        />

        {/* Main Content View */}
        <main className="flex-1 min-h-0 p-3 sm:p-6 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait" initial={false}>
            {activeTab === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <CupertinoPhoneFrame isSimulatorView={isPhoneFrame}>
                  <CupertinoDashboard
                    priv={privState}
                    device={device}
                    realHardware={realHardware}
                    metrics={metrics}
                    profile={profile}
                    netBoost={netBoost}
                    touchBoost={touchBoost}
                    serviceOn={serviceOn}
                    healthScore={healthScore}
                    pendingFaultsCount={pendingFaultsCount}
                    guardianConfig={guardianConfig}
                    guardianStats={guardianStats}
                    notifications={notifications}
                    onSetDevice={setDevice}
                    onSetRealHardware={setRealHardware}
                    onSetMetrics={setMetrics}
                    onSetProfile={setProfile}
                    onSetNetBoost={setNetBoost}
                    onSetTouchBoost={setTouchBoost}
                    onSetServiceOn={(enabled) => {
                      setServiceOn(enabled);
                      if (enabled) {
                        requestBrowserNotificationPermission();
                        pushBgNotification({
                          title: 'Guardián 24/7 activado',
                          body: 'Notificaciones activas para fallas, RAM y temperatura.',
                          category: 'system'
                        });
                      }
                    }}
                    onSetGuardianConfig={setGuardianConfig}
                    onTestNotification={() => {
                      requestBrowserNotificationPermission();
                      pushBgNotification({
                        title: 'Boost6 · Notificación activa',
                        body: 'Las optimizaciones automáticas en 2º plano se notificarán aquí y en tu sistema.',
                        category: 'system'
                      });
                    }}
                    onClearNotifications={() => setNotifications([])}
                    onUpdateRepairedIds={handleUpdateRepairedIds}
                    onRequestPermission={handleRequestPermission}
                    onAddLog={handleAddLog}
                    onOpenTerminal={() => setActiveTab('terminal')}
                    onOpenDiagnostics={() => setActiveTab('diagnostics')}
                    targetAppsCount={targetApps.filter((a) => a.enabled).length}
                    onOpenApps={() => setActiveTab('apps')}
                    onOpenVoiceAssistant={() => setVoiceOpen(true)}
                    isExpanded={!isPhoneFrame}
                  />
                </CupertinoPhoneFrame>
              </motion.div>
            )}

            {activeTab === 'apps' && (
              <motion.div
                key="apps"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <BackgroundAppsManager
                  privState={privState}
                  targetApps={targetApps}
                  serviceOn={serviceOn}
                  onAddApp={(app) => {
                    const newItem: BackgroundTargetApp = {
                      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      lastOptimizedAt: null,
                      ...app
                    };
                    setTargetApps((prev) => [newItem, ...prev]);
                  }}
                  onToggleApp={(id) =>
                    setTargetApps((prev) =>
                      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
                    )
                  }
                  onChangeMode={(id, nextMode: AppOptimizationMode) =>
                    setTargetApps((prev) =>
                      prev.map((a) => (a.id === id ? { ...a, mode: nextMode } : a))
                    )
                  }
                  onRemoveApp={(id) =>
                    setTargetApps((prev) => prev.filter((a) => a.id !== id))
                  }
                  onMarkAppsOptimized={(ids) => {
                    const now = new Date();
                    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
                    setTargetApps((prev) =>
                      prev.map((a) => (ids.includes(a.id) ? { ...a, lastOptimizedAt: ts } : a))
                    );
                  }}
                  onAddLog={handleAddLog}
                  onRequestPermission={handleRequestPermission}
                  onNotify={(title, body) =>
                    pushBgNotification({ title, body, category: 'system' })
                  }
                />
              </motion.div>
            )}

            {activeTab === 'diagnostics' && (
              <motion.div
                key="diagnostics"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <FaultDiagnostics
                  privState={privState}
                  metrics={metrics}
                  profile={profile}
                  netBoost={netBoost}
                  touchBoost={touchBoost}
                  serviceOn={serviceOn}
                  repairedIds={repairedIds}
                  guardianStats={guardianStats}
                  onToggleGuardian={(enabled) => {
                    if (enabled && privState.mode === 'none') {
                      handleRequestPermission('shizuku');
                      return;
                    }
                    setServiceOn(enabled);
                  }}
                  onMarkRepaired={handleMarkRepaired}
                  onSyncAfterRepair={handleSyncAfterRepair}
                  onAddLog={handleAddLog}
                  onRequestPermission={handleRequestPermission}
                  onReportUpdated={handleReportUpdated}
                  onOpenTerminal={() => setActiveTab('terminal')}
                />
              </motion.div>
            )}

            {activeTab === 'terminal' && (
              <motion.div
                key="terminal"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <ShellTerminal
                  logs={logs}
                  activeMode={privState.mode}
                  onRunCustomCommand={handleRunCustomCommand}
                  onClearLogs={() => setLogs([])}
                />
              </motion.div>
            )}

            {activeTab === 'benchmark' && (
              <motion.div
                key="benchmark"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <TouchBenchmark />
              </motion.div>
            )}

            {activeTab === 'code' && (
              <motion.div
                key="code"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <CodeViewer />
              </motion.div>
            )}

            {activeTab === 'guide' && (
              <motion.div
                key="guide"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={FAST_EASE}
                className="w-full transform-gpu"
              >
                <InstallGuide />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Footer */}
        <footer className="border-t border-white/5 py-4 px-6 text-center text-[12px] text-zinc-500 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
          <p>Boost6 &copy; {new Date().getFullYear()} · Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
          <div className="flex items-center gap-3">
            {seis6Access.mode === 'key_validated' && (
              <button
                type="button"
                onClick={seis6Access.onChangeLicenseKey}
                className="text-zinc-400 hover:text-zinc-200 underline underline-offset-4 transition-colors cursor-pointer"
              >
                Cambiar llave Seis6{seis6Access.expiresAtLabel ? ` (${seis6Access.expiresAtLabel})` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={seis6Access.onRecheckAccess}
              className="text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
            >
              Verificar acceso Seis6
            </button>
          </div>
        </footer>

        {/* Voice AI Assistant App-Wide Floating Bubble & Deep Analysis Drawer */}
        <VoiceAssistantPanel
          isOpen={voiceOpen}
          onSetOpen={setVoiceOpen}
          contextSnapshot={assistantContextSnapshot}
          getContextSnapshot={getAssistantContextSnapshot}
          executeFunctionCall={executeAssistantToolCall}
          bubbleInsight={bubbleInsight}
          onDismissBubbleInsight={() => setBubbleInsight(null)}
          pendingAutoPrompt={pendingAutoPrompt}
          onConsumePendingAutoPrompt={() => setPendingAutoPrompt(null)}
          onRequestAnalysisFromBubble={(prompt) => {
            setBubbleInsight(null);
            setPendingAutoPrompt(prompt);
            setVoiceOpen(true);
          }}
        />
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <Seis6AccessGate>
      {(access) => <Boost6Workspace seis6Access={access} />}
    </Seis6AccessGate>
  );
}
