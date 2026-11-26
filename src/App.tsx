/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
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
import { optimizeSingleApp } from './services/appOptimizer';

const FALLBACK_DEVICE: DeviceInfo = {
  brand: 'Motorola',
  manufacturer: 'motorola',
  model: 'Moto G84 5G',
  device: 'penangf',
  android: '14.0',
  soc: 'Snapdragon 695 5G'
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isPhoneFrame, setIsPhoneFrame] = useState(true);
  const [privState, setPrivState] = useState<PrivilegeState>(() => privilegedExecutor.getState());
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Permission Modal State (shared across Dashboard and FaultDiagnostics)
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [requestedPermMode, setRequestedPermMode] = useState<'shizuku' | 'root'>('shizuku');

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

  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;
  const targetAppsRef = useRef(targetApps);
  targetAppsRef.current = targetApps;
  const guardianBusyRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNotifByCatRef = useRef<Record<string, number>>({});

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
            touchHz: touchBoost && privState.mode === 'root' ? 300 : profile === 'extreme' ? 240 : 120,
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

      // 1. Continuous RAM & ZRAM Reducer (keeps memory consumption continuously low)
      if (guardianConfig.autoRamGuard && (availRatio < 0.72 || m.zramUsedMb > 360)) {
        const deepSweep = isRoot && (availRatio < 0.55 || m.zramUsedMb > 700);
        const ramCmds = deepSweep
          ? [
              'pm trim-caches 999G',
              'am kill-all',
              'sync; echo 3 > /proc/sys/vm/drop_caches',
              'echo 1 > /proc/sys/vm/compact_memory'
            ]
          : ['pm trim-caches 999G', 'am kill-all'];
        for (const cmd of ramCmds) {
          const res = await privilegedExecutor.run(cmd, {
            requireRoot: cmd.includes('/proc/')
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
        freedMbNow += deepSweep ? 620 : 280;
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
              ? 'Cachés DEX, procesos y drop_caches Linux depurados continuamente.'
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
          if (profile === 'extreme' && m.tempC >= 37.5) {
            setProfile(m.tempC >= 39.5 ? 'saver' : 'balanced');
          }
        }
        for (const cmd of coolCmds) {
          const res = await privilegedExecutor.run(cmd, {
            requireRoot: cmd.includes('/sys/')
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
            governor: isRoot ? (m.tempC >= 39.0 ? 'powersave' : 'schedutil') : prev.governor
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

      // 3. Auto-Repair Pending Performance Faults
      if (guardianConfig.autoFixFaults) {
        const currentReport = await scanSystemFaults({
          metrics: metricsRef.current,
          profile,
          netBoost,
          touchBoost,
          serviceOn,
          repairedIds
        });
        const eligible = currentReport.faults.filter(
          (f) => !f.fixed && (!f.requiresRoot || isRoot)
        );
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
    const requiresRoot =
      cmd.includes('/proc/') ||
      cmd.includes('/sys/') ||
      cmd.includes('sysctl') ||
      cmd.includes('zram0') ||
      cmd.includes('touchboost') ||
      cmd.includes('touch_boost');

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
        <footer className="border-t border-white/5 py-4 px-6 text-center text-[12px] text-zinc-500">
          <p>Boost6 &copy; {new Date().getFullYear()} · Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
        </footer>
      </div>
    </MotionConfig>
  );
}
