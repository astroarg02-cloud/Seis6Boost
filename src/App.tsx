/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { HeaderNav, ActiveTab } from './components/HeaderNav';
import { FAST_EASE } from './components/MotionPrimitives';
import { CupertinoPhoneFrame } from './components/CupertinoPhoneFrame';
import { CupertinoDashboard } from './components/CupertinoDashboard';
import { FaultDiagnostics } from './components/FaultDiagnostics';
import { ShellTerminal } from './components/ShellTerminal';
import { TouchBenchmark } from './components/TouchBenchmark';
import { CodeViewer } from './components/CodeViewer';
import { InstallGuide } from './components/InstallGuide';
import { PermissionModal } from './components/PermissionModal';
import {
  CpuProfile,
  DeviceInfo,
  LogEntry,
  PrivMode,
  PrivilegeState,
  SystemMetrics
} from './types/opticboost';
import { privilegedExecutor } from './services/privilegedExecutor';
import { detectRealDevice, RealDetectionResult } from './services/deviceDetector';
import { DiagnosticReport, scanSystemFaults } from './services/faultDiagnostics';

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
  const [serviceOn, setServiceOn] = useState(false);
  const [repairedIds, setRepairedIds] = useState<Set<string>>(() => new Set());
  const [healthScore, setHealthScore] = useState<number>(60);
  const [pendingFaultsCount, setPendingFaultsCount] = useState<number>(5);

  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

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

        const newAvail = Math.max(
          1200,
          Math.min(prev.totalMb - 1000, Math.round(prev.availMb + jitter))
        );
        const newTemp = +(
          Math.max(28, Math.min(65, prev.tempC * 0.9 + (baseTemp + tempDelta) * 0.1))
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
          tempC: newTemp,
          governor: targetGov,
          cpuUsagePct: cpuUsage,
          touchHz: targetHz,
          netLatencyMs: netLatency
        };
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [profile, touchBoost, netBoost, privState.mode, privState.transport]);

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

        {/* Top Header */}
        <HeaderNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isPhoneFrame={isPhoneFrame}
          onTogglePhoneFrame={() => setIsPhoneFrame(!isPhoneFrame)}
          logCount={logs.length}
          pendingFaults={pendingFaultsCount}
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
                    onSetDevice={setDevice}
                    onSetRealHardware={setRealHardware}
                    onSetMetrics={setMetrics}
                    onSetProfile={setProfile}
                    onSetNetBoost={setNetBoost}
                    onSetTouchBoost={setTouchBoost}
                    onSetServiceOn={setServiceOn}
                    onUpdateRepairedIds={handleUpdateRepairedIds}
                    onRequestPermission={handleRequestPermission}
                    onAddLog={handleAddLog}
                    onOpenTerminal={() => setActiveTab('terminal')}
                    onOpenDiagnostics={() => setActiveTab('diagnostics')}
                  />
                </CupertinoPhoneFrame>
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
          <p>Seis6 Boost &copy; {new Date().getFullYear()} · Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
        </footer>
      </div>
    </MotionConfig>
  );
}
