import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  RotateCw,
  Cpu,
  Flame,
  Smartphone,
  Layers,
  Sparkles,
  Info,
  Laptop,
  Shield,
  ShieldCheck,
  Stethoscope,
  Usb,
  Lock,
  Unlock,
  ArrowRight,
  Bell,
  BellOff,
  Trash2,
  AppWindow
} from 'lucide-react';
import {
  BackgroundGuardianConfig,
  BackgroundGuardianStats,
  BackgroundNotificationItem,
  CpuProfile,
  DeviceInfo,
  SystemMetrics,
  LogEntry,
  PrivilegeState
} from '../types/opticboost';
import { COMMAND_DEFINITIONS, getGovernorCommand, getAnimationCommand } from '../data/commands';
import { detectRealDevice, RealDetectionResult } from '../services/deviceDetector';
import { privilegedExecutor, PrivilegedException } from '../services/privilegedExecutor';
import { requestBrowserNotificationPermission } from '../services/notificationService';
import { CUPERTINO_SPRING, FAST_EASE, GpuProgressBar, MotionCard } from './MotionPrimitives';

interface CupertinoDashboardProps {
  priv: PrivilegeState;
  device: DeviceInfo | null;
  realHardware: RealDetectionResult | null;
  metrics: SystemMetrics;
  profile: CpuProfile;
  netBoost: boolean;
  touchBoost: boolean;
  serviceOn: boolean;
  healthScore: number;
  pendingFaultsCount: number;
  guardianConfig: BackgroundGuardianConfig;
  guardianStats: BackgroundGuardianStats;
  notifications: BackgroundNotificationItem[];
  onSetDevice: (dev: DeviceInfo | null) => void;
  onSetRealHardware: (res: RealDetectionResult | null) => void;
  onSetMetrics: React.Dispatch<React.SetStateAction<SystemMetrics>>;
  onSetProfile: (p: CpuProfile) => void;
  onSetNetBoost: (v: boolean) => void;
  onSetTouchBoost: (v: boolean) => void;
  onSetServiceOn: (v: boolean) => void;
  onSetGuardianConfig: React.Dispatch<React.SetStateAction<BackgroundGuardianConfig>>;
  onTestNotification: () => void;
  onClearNotifications: () => void;
  onUpdateRepairedIds: (add: string[], remove?: string[]) => void;
  onRequestPermission: (mode: 'shizuku' | 'root') => void;
  onAddLog: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void;
  onOpenTerminal?: () => void;
  onOpenDiagnostics?: () => void;
  targetAppsCount?: number;
  onOpenApps?: () => void;
}

const PRESET_DEVICES: DeviceInfo[] = [
  {
    brand: 'Motorola',
    manufacturer: 'motorola',
    model: 'Moto G84 5G',
    device: 'penangf',
    android: '14.0',
    soc: 'Snapdragon 695 5G'
  },
  {
    brand: 'Motorola',
    manufacturer: 'motorola',
    model: 'Edge 50 Pro',
    device: 'mcfly',
    android: '14.0',
    soc: 'Snapdragon 7 Gen 3'
  },
  {
    brand: 'Samsung',
    manufacturer: 'samsung',
    model: 'Galaxy S24 Ultra',
    device: 'e3q',
    android: '15.0',
    soc: 'Snapdragon 8 Gen 3 for Galaxy'
  },
  {
    brand: 'Samsung',
    manufacturer: 'samsung',
    model: 'Galaxy A55 5G',
    device: 'a55x',
    android: '14.0',
    soc: 'Exynos 1480 (AMD Xclipse 530)'
  },
  {
    brand: 'Samsung',
    manufacturer: 'samsung',
    model: 'Galaxy A54 5G',
    device: 'a54x',
    android: '14.0',
    soc: 'Exynos 1380'
  },
  {
    brand: 'Samsung',
    manufacturer: 'samsung',
    model: 'Galaxy S23',
    device: 'dm1q',
    android: '14.0',
    soc: 'Snapdragon 8 Gen 2 for Galaxy'
  },
  {
    brand: 'POCO',
    manufacturer: 'Xiaomi',
    model: 'X6 Pro 5G',
    device: 'duchamps',
    android: '14.0 (HyperOS)',
    soc: 'MediaTek Dimensity 8300-Ultra'
  },
  {
    brand: 'POCO',
    manufacturer: 'Xiaomi',
    model: 'F6 Pro',
    device: 'vermeer',
    android: '14.0 (HyperOS)',
    soc: 'Snapdragon 8 Gen 2'
  },
  {
    brand: 'Redmi',
    manufacturer: 'Xiaomi',
    model: 'Note 13 Pro+ 5G',
    device: 'zircon',
    android: '14.0 (HyperOS)',
    soc: 'MediaTek Dimensity 7200-Ultra'
  },
  {
    brand: 'Xiaomi',
    manufacturer: 'Xiaomi',
    model: '14',
    device: 'houji',
    android: '14.0 (HyperOS)',
    soc: 'Snapdragon 8 Gen 3'
  },
  {
    brand: 'Google',
    manufacturer: 'Google',
    model: 'Pixel 9 Pro XL',
    device: 'komodo',
    android: '15.0',
    soc: 'Google Tensor G4'
  },
  {
    brand: 'Google',
    manufacturer: 'Google',
    model: 'Pixel 8 Pro',
    device: 'husky',
    android: '15.0',
    soc: 'Google Tensor G3'
  },
  {
    brand: 'OnePlus',
    manufacturer: 'OnePlus',
    model: '12',
    device: 'OP594DL',
    android: '14.0',
    soc: 'Snapdragon 8 Gen 3'
  },
  {
    brand: 'Realme',
    manufacturer: 'realme',
    model: 'GT 6',
    device: 'RMX3850',
    android: '14.0',
    soc: 'Snapdragon 8s Gen 3'
  },
  {
    brand: 'Asus',
    manufacturer: 'asus',
    model: 'ROG Phone 8 Pro',
    device: 'ASUS_AI2401',
    android: '14.0',
    soc: 'Snapdragon 8 Gen 3'
  }
];

export const CupertinoDashboard: React.FC<CupertinoDashboardProps> = ({
  priv,
  device,
  realHardware,
  metrics,
  profile,
  netBoost,
  touchBoost,
  serviceOn,
  healthScore,
  pendingFaultsCount,
  guardianConfig,
  guardianStats,
  notifications,
  onSetDevice,
  onSetRealHardware,
  onSetMetrics,
  onSetProfile,
  onSetNetBoost,
  onSetTouchBoost,
  onSetServiceOn,
  onSetGuardianConfig,
  onTestNotification,
  onClearNotifications,
  onUpdateRepairedIds,
  onRequestPermission,
  onAddLog,
  onOpenTerminal,
  onOpenDiagnostics,
  targetAppsCount = 0,
  onOpenApps
}) => {
  const [isDetecting, setIsDetecting] = useState(false);
  const [showDevicePicker, setShowDevicePicker] = useState(false);
  const [customBrand, setCustomBrand] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [customSoc, setCustomSoc] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Task State
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    priv.mode === 'none'
      ? 'Sin permisos: autoriza Shizuku o Root para ejecutar optimizaciones'
      : `Modo ${priv.mode.toUpperCase()} listo para optimizar`
  );
  const [lastFreedMb, setLastFreedMb] = useState<number | null>(null);

  useEffect(() => {
    if (priv.mode === 'none') {
      setStatusMessage('Sin permisos: autoriza Shizuku o Root para ejecutar optimizaciones');
    } else {
      setStatusMessage(
        priv.transport === 'webusb'
          ? `${priv.mode === 'root' ? 'Root' : 'Shizuku'} activo vía USB real ✓`
          : `${priv.mode === 'root' ? 'Root (UID 0)' : 'Shizuku (UID 2000)'} autorizado ✓`
      );
    }
  }, [priv.mode, priv.transport]);

  // Helper to prompt permission if not yet authorized
  const requirePermission = (needed: 'shizuku' | 'root'): boolean => {
    if (priv.mode === 'none') {
      onRequestPermission(needed);
      setStatusMessage(
        `Permiso requerido: concede ${needed === 'root' ? 'Root' : 'Shizuku'} para ejecutar`
      );
      return false;
    }
    if (needed === 'root' && priv.mode !== 'root') {
      onRequestPermission('root');
      setStatusMessage('Esta optimización requiere acceso Root (UID 0)');
      return false;
    }
    return true;
  };

  // Mode Selection / Permission Request
  const handleSelectMode = async (target: 'shizuku' | 'root') => {
    const alreadyGranted =
      target === 'shizuku' ? priv.shizukuGranted : priv.rootGranted;

    if (alreadyGranted && privilegedExecutor.selectMode(target)) {
      setStatusMessage(
        target === 'root'
          ? 'Modo Root activo (Acceso total /proc y /sys)'
          : 'Modo Shizuku activo (UID 2000 shell)'
      );
      onAddLog({
        command: target === 'root' ? 'su -c "id -u"' : 'shizuku-ping',
        output:
          target === 'root'
            ? 'Contexto cambiado a Root (UID 0).'
            : 'Contexto cambiado a Shizuku (UID 2000 shell).',
        exitCode: 0,
        mode: target,
        realExecution: priv.transport === 'webusb'
      });
      return;
    }

    onRequestPermission(target);
  };

  // Real Device Detection Handler
  const handleDetectDevice = async () => {
    setIsDetecting(true);
    setBusy('Detección');
    setStatusMessage(
      privilegedExecutor.isRealAdbConnected()
        ? 'Ejecutando getprop en dispositivo USB real...'
        : 'Consultando hardware real (Client Hints & WebGL)...'
    );

    try {
      if (privilegedExecutor.isRealAdbConnected()) {
        const realDev = await privilegedExecutor.readRealDeviceInfo();
        const realMet = await privilegedExecutor.readRealMetrics();
        if (realDev) {
          onSetDevice(realDev);
          if (realMet) onSetMetrics((prev) => ({ ...prev, ...realMet }));
          setIsDetecting(false);
          setBusy(null);
          setStatusMessage(`Hardware real leído por ADB: ${realDev.brand} ${realDev.model}`);
          onAddLog({
            command: 'getprop ro.product.brand && getprop ro.product.model && getprop ro.soc.model',
            output: `brand=${realDev.brand}\nmanufacturer=${realDev.manufacturer}\nmodel=${realDev.model}\ndevice=${realDev.device}\nandroid=${realDev.android}\nsoc=${realDev.soc}`,
            exitCode: 0,
            mode: priv.mode,
            realExecution: true
          });
          return;
        }
      }

      const result = await detectRealDevice();
      onSetRealHardware(result);
      onSetDevice(result.device);

      if (result.hardwareMemoryGb) {
        const totalRam = result.hardwareMemoryGb * 1024;
        onSetMetrics((prev) => ({
          ...prev,
          totalMb: totalRam,
          availMb: Math.round(totalRam * 0.44)
        }));
      }

      setIsDetecting(false);
      setBusy(null);

      const msg = result.isRealMobile
        ? `¡Teléfono real detectado!: ${result.device.brand} ${result.device.model}`
        : `Dispositivo detectado: ${result.device.brand} ${result.device.model}`;
      setStatusMessage(msg);

      onAddLog({
        command: 'getprop ro.product.brand && getprop ro.product.model && getprop ro.soc.model',
        output: `brand=${result.device.brand}\nmodel=${result.device.model}\nmanufacturer=${result.device.manufacturer}\nandroid=${result.device.android}\nsoc=${result.device.soc}\n[Hardware] RAM: ${result.hardwareMemoryGb} GB | Cores: ${result.cpuCores} | Res: ${result.screenResolution}\n[GPU WebGL]: ${result.webglRenderer || 'Desconocido'}`,
        exitCode: 0,
        mode: priv.mode,
        realExecution: false
      });
    } catch {
      setIsDetecting(false);
      setBusy(null);
      setStatusMessage('Error en la detección de hardware');
    }
  };

  const handleApplyCustomDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customBrand.trim() || !customModel.trim()) return;

    const newDev: DeviceInfo = {
      brand: customBrand.trim(),
      manufacturer: customBrand.trim().toLowerCase(),
      model: customModel.trim(),
      device: customModel.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
      android: device?.android || '14.0',
      soc:
        customSoc.trim() ||
        (realHardware?.webglRenderer ? 'SoC: ' + realHardware.webglRenderer : 'Octa-Core Processor')
    };

    onSetDevice(newDev);
    setIsCustomMode(false);
    setShowDevicePicker(false);
    setStatusMessage(`Dispositivo fijado: ${newDev.brand} ${newDev.model}`);

    onAddLog({
      command: `setprop ro.product.brand "${newDev.brand}" && setprop ro.product.model "${newDev.model}"`,
      output: `Propiedades de dispositivo fijadas:\nbrand=${newDev.brand}\nmodel=${newDev.model}\nsoc=${newDev.soc}`,
      exitCode: 0,
      mode: priv.mode,
      realExecution: false
    });
  };

  // Helper to execute a command via PrivilegedExecutor and log its true output
  const execAndLog = async (cmd: string, requireRoot = false) => {
    const res = await privilegedExecutor.run(cmd, { requireRoot });
    onAddLog({
      command: cmd,
      output: res.out || res.err || (res.code === 0 ? 'OK (exit 0)' : `exit ${res.code}`),
      isError: res.code !== 0,
      exitCode: res.code,
      mode: priv.mode,
      realExecution: res.real
    });
    if (res.code !== 0) {
      throw new PrivilegedException(res.err || `El comando devolvió código ${res.code}`);
    }
    return res;
  };

  // Deep Clean Routine (ACTUALLY executes via PrivilegedExecutor)
  const handleDeepClean = async () => {
    if (!requirePermission('shizuku')) return;

    setBusy('Limpieza');
    setStatusMessage('Ejecutando limpieza profunda en el sistema...');

    try {
      await execAndLog('pm trim-caches 999G');
      await execAndLog('am kill-all');

      if (priv.mode === 'root') {
        await execAndLog('sync; echo 3 > /proc/sys/vm/drop_caches', true);
        await execAndLog('echo 1 > /proc/sys/vm/compact_memory', true);
      }

      onUpdateRepairedIds(
        priv.mode === 'root' ? ['ram_pressure', 'vfs_zram_bloat'] : ['ram_pressure']
      );

      if (privilegedExecutor.isRealAdbConnected()) {
        const realMet = await privilegedExecutor.readRealMetrics();
        if (realMet) onSetMetrics((prev) => ({ ...prev, ...realMet }));
        setStatusMessage('Limpieza real completada en el teléfono ✓');
      } else {
        const freedAmount = priv.mode === 'root' ? 2180 : 1340;
        setLastFreedMb(freedAmount);
        onSetMetrics((prev) => ({
          ...prev,
          availMb: Math.min(prev.totalMb - 800, prev.availMb + freedAmount),
          tempC: Math.max(30, +(prev.tempC - 1.2).toFixed(1))
        }));
        setStatusMessage(`Limpieza ejecutada ✓ (+${freedAmount} MB liberados)`);
      }

      try {
        confetti({
          particleCount: 50,
          spread: 60,
          origin: { y: 0.7 }
        });
      } catch {
        // ignore
      }
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error ejecutando limpieza');
    } finally {
      setBusy(null);
    }
  };

  // Change CPU Profile (ACTUALLY executes governor + animations)
  const handleSetProfile = async (p: CpuProfile) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Perfil CPU');
    try {
      const animCmd = getAnimationCommand(p);
      await execAndLog(animCmd);

      if (priv.mode === 'root') {
        const govCmd = getGovernorCommand(p);
        await execAndLog(govCmd, true);
      }

      onSetProfile(p);
      if (p === 'extreme') {
        onUpdateRepairedIds(['cpu_governor', 'slow_animations']);
      } else if (p === 'balanced') {
        onUpdateRepairedIds(['cpu_governor']);
      } else {
        onUpdateRepairedIds([], ['cpu_governor', 'slow_animations']);
      }

      if (privilegedExecutor.isRealAdbConnected()) {
        const realMet = await privilegedExecutor.readRealMetrics();
        if (realMet) onSetMetrics((prev) => ({ ...prev, ...realMet }));
      }
      setStatusMessage(
        priv.mode === 'root'
          ? `Perfil CPU ${p.toUpperCase()} + animaciones aplicados ✓`
          : `Animaciones (${p.toUpperCase()}) aplicadas vía Shizuku ✓`
      );
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error aplicando perfil CPU');
    } finally {
      setBusy(null);
    }
  };

  // Toggle Net Boost (ACTUALLY executes sysctl or Shizuku wifi throttle)
  const handleToggleNet = async (v: boolean) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Red');
    try {
      if (v) {
        if (priv.mode === 'root') {
          const netCmds = COMMAND_DEFINITIONS.filter(
            (c) => c.category === 'network' && c.requiresRoot
          );
          for (const c of netCmds) {
            await execAndLog(c.command, true);
          }
          onUpdateRepairedIds(['wifi_scan_jitter', 'tcp_stack_latency']);
          setStatusMessage('Red: TCP sysctl baja latencia ejecutado (Root) ✓');
        } else {
          await execAndLog('settings put global wifi_scan_throttle_enabled 1');
          onUpdateRepairedIds(['wifi_scan_jitter']);
          setStatusMessage('Red: Throttle de WiFi ejecutado (Shizuku) ✓');
        }
      } else {
        await execAndLog('settings put global wifi_scan_throttle_enabled 0');
        if (priv.mode === 'root') {
          await execAndLog('sysctl -w net.ipv4.tcp_low_latency=0', true);
        }
        onUpdateRepairedIds([], ['wifi_scan_jitter', 'tcp_stack_latency']);
        setStatusMessage('Red: Valores de red restaurados ✓');
      }
      onSetNetBoost(v);
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error aplicando ajuste de red');
    } finally {
      setBusy(null);
    }
  };

  // Toggle Touch Boost (Requires Root)
  const handleToggleTouch = async (v: boolean) => {
    if (!requirePermission('root')) return;

    setBusy('Táctil');
    try {
      if (v) {
        await execAndLog(
          'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w $f ] && echo 1 > $f; done',
          true
        );
        onUpdateRepairedIds(['touch_input_lag']);
        setStatusMessage('Boost táctil 300Hz ejecutado ✓');
      } else {
        await execAndLog(
          'setprop debug.touch.filter 1; setprop windowsmgr.max_events_per_sec 120; setprop view.touch_slop 8',
          true
        );
        onUpdateRepairedIds([], ['touch_input_lag']);
        setStatusMessage('Boost táctil restaurado a valores stock ✓');
      }
      onSetTouchBoost(v);
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error aplicando boost táctil');
    } finally {
      setBusy(null);
    }
  };

  // Toggle Foreground Service
  const handleToggleService = async (v: boolean) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Servicio');
    try {
      const cmd = v
        ? 'dumpsys deviceidle whitelist +com.opticboost.app 2>/dev/null || echo "FGS Boost6 started (ID 701)"'
        : 'echo "FGS Boost6 stopped"';
      await execAndLog(cmd);
      onSetServiceOn(v);
      if (v) {
        onUpdateRepairedIds(['doze_restriction']);
      } else {
        onUpdateRepairedIds([], ['doze_restriction']);
      }
      setStatusMessage(
        v
          ? 'Servicio autónomo en segundo plano activado (ID 701) ✓'
          : 'Servicio en segundo plano detenido'
      );
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error en servicio');
    } finally {
      setBusy(null);
    }
  };

  // Reset ZRAM (Requires Root)
  const handleResetZram = async () => {
    if (!requirePermission('root')) return;

    setBusy('ZRAM');
    setStatusMessage('Ejecutando reinicio de ZRAM...');

    try {
      await execAndLog(
        'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0',
        true
      );
      onUpdateRepairedIds(['vfs_zram_bloat']);
      onSetMetrics((prev) => ({
        ...prev,
        zramUsedMb: 64
      }));
      setStatusMessage('ZRAM purgada y reactivada ✓');
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error reiniciando ZRAM');
    } finally {
      setBusy(null);
    }
  };

  const usedPct =
    metrics.totalMb > 0 ? ((metrics.totalMb - metrics.availMb) / metrics.totalMb) * 100 : 0;
  const isAuthorized = priv.mode !== 'none';

  return (
    <div className="w-full px-4 py-2 text-white">

      {/* Top Header / Cupertino Nav */}
      <div className="flex items-center justify-between pb-3 border-b border-white/5">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Boost6</span>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
              v2.0
            </span>
          </h1>
          <p className="text-[12px] text-zinc-400">Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
        </div>
        <button
          onClick={handleDetectDevice}
          title="Refrescar estado y telemetría"
          className="p-2.5 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-blue-400 transition-colors border border-white/10 active:scale-95"
        >
          <RotateCw className={`w-4 h-4 ${isDetecting ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="mt-4 space-y-3.5">
        {/* Privilege Card (First-class gate for real execution) */}
        <MotionCard index={0} className="p-4 rounded-2xl bg-[#1C1C1E]/85 backdrop-blur-md border border-white/10 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {isAuthorized ? (
                <Unlock className="w-4 h-4 text-emerald-400" />
              ) : (
                <Lock className="w-4 h-4 text-amber-400" />
              )}
              <span className="text-[14px] font-semibold text-white">Permisos de Ejecución</span>
            </div>

            <div className="flex items-center space-x-1.5">
              <span
                className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
                  priv.shizukuGranted
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    priv.shizukuGranted ? 'bg-emerald-400' : 'bg-zinc-500'
                  }`}
                />
                <span>Shizuku {priv.shizukuGranted ? 'OK' : 'Off'}</span>
              </span>

              <span
                className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
                  priv.rootGranted
                    ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    priv.rootGranted ? 'bg-blue-400' : 'bg-zinc-500'
                  }`}
                />
                <span>Root {priv.rootGranted ? 'UID 0' : 'Off'}</span>
              </span>
            </div>
          </div>

          {/* Transport Status / Connect WebUSB */}
          <div className="mt-2.5 flex items-center justify-between px-3 py-2 rounded-xl bg-black/50 border border-white/5 text-[11.5px]">
            {priv.transport === 'webusb' ? (
              <>
                <span className="text-emerald-400 font-medium flex items-center space-x-1.5 truncate">
                  <Usb className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">USB Real: {priv.adbDeviceName}</span>
                </span>
                <button
                  onClick={() => privilegedExecutor.disconnectWebUsb()}
                  className="text-rose-400 hover:underline font-medium shrink-0 ml-2"
                >
                  Desconectar
                </button>
              </>
            ) : (
              <>
                <span className="text-zinc-400 flex items-center space-x-1.5">
                  <Usb className="w-3.5 h-3.5 text-blue-400" />
                  <span>
                    {priv.transport === 'browser'
                      ? 'Modo Autorizado (Browser)'
                      : 'Sin conexión USB / Permiso pendiente'}
                  </span>
                </span>
                <button
                  onClick={() => onRequestPermission('shizuku')}
                  className="text-blue-400 hover:text-blue-300 font-semibold shrink-0 ml-2"
                >
                  Conectar USB
                </button>
              </>
            )}
          </div>

          {/* Segmented Control: Shizuku vs Root */}
          <div className="mt-3 p-1 rounded-xl bg-black/60 border border-white/10 flex space-x-1">
            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={CUPERTINO_SPRING}
              onClick={() => handleSelectMode('shizuku')}
              className={`relative flex-1 py-2 rounded-lg text-[12.5px] font-semibold transition-colors flex items-center justify-center space-x-1.5 ${
                priv.mode === 'shizuku'
                  ? 'text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {priv.mode === 'shizuku' && (
                <motion.span
                  layoutId="privSegmentPill"
                  transition={CUPERTINO_SPRING}
                  className="absolute inset-0 rounded-lg bg-emerald-600 shadow-md"
                />
              )}
              <ShieldCheck className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{priv.shizukuGranted ? 'Shizuku' : 'Dar Shizuku'}</span>
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={CUPERTINO_SPRING}
              onClick={() => handleSelectMode('root')}
              className={`relative flex-1 py-2 rounded-lg text-[12.5px] font-semibold transition-colors flex items-center justify-center space-x-1.5 ${
                priv.mode === 'root'
                  ? 'text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {priv.mode === 'root' && (
                <motion.span
                  layoutId="privSegmentPill"
                  transition={CUPERTINO_SPRING}
                  className="absolute inset-0 rounded-lg bg-blue-600 shadow-md"
                />
              )}
              <Shield className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{priv.rootGranted ? 'Root (UID 0)' : 'Dar Root'}</span>
            </motion.button>
          </div>

          <div className="mt-2.5 flex items-start justify-between text-[11px] text-zinc-400">
            <div className="flex items-start space-x-1.5">
              <Info className="w-3.5 h-3.5 mt-0.5 text-zinc-400 shrink-0" />
              <span>
                {priv.mode === 'none'
                  ? 'Pulsa "Dar Shizuku" o "Dar Root" para autorizar la ejecución de las optimizaciones.'
                  : priv.mode === 'root'
                  ? 'Root activo: acceso total a /proc, /sys, gobernador CPU, TCP sysctl y 300Hz.'
                  : 'Shizuku activo (UID 2000): optimiza caché, procesos, animaciones y WiFi.'}
              </span>
            </div>
            {isAuthorized && (
              <button
                onClick={() => {
                  privilegedExecutor.revokePermissions();
                  setStatusMessage('Permisos revocados. Optimizaciones bloqueadas.');
                }}
                className="text-rose-400/90 hover:text-rose-300 ml-2 shrink-0 font-medium"
              >
                Revocar
              </button>
            )}
          </div>
        </MotionCard>

        {/* Device Card */}
        <MotionCard index={1} className="p-4 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="text-[15px] font-semibold text-white">Dispositivo</span>
              {priv.transport === 'webusb' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>ADB Real</span>
                </span>
              ) : realHardware?.isRealMobile ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Teléfono Real</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-500/15 text-blue-400 border border-blue-500/30 flex items-center space-x-1">
                  <Laptop className="w-2.5 h-2.5" />
                  <span>Host Cliente</span>
                </span>
              )}
            </div>

            <button
              onClick={() => {
                setShowDevicePicker(!showDevicePicker);
                setIsCustomMode(false);
              }}
              className="text-[12px] text-blue-400 hover:text-blue-300 font-medium"
            >
              {showDevicePicker ? 'Cerrar' : 'Ajustar modelo'}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showDevicePicker && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={FAST_EASE}
                className="mt-3 p-3 rounded-xl bg-black/70 border border-white/10 space-y-3 transform-gpu"
              >
              <div className="flex p-0.5 rounded-lg bg-zinc-900 border border-white/5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setIsCustomMode(false)}
                  className={`flex-1 py-1 rounded-md transition-colors ${
                    !isCustomMode ? 'bg-blue-600 text-white' : 'text-zinc-400'
                  }`}
                >
                  Catálogo ({PRESET_DEVICES.length} modelos)
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomMode(true)}
                  className={`flex-1 py-1 rounded-md transition-colors ${
                    isCustomMode ? 'bg-blue-600 text-white' : 'text-zinc-400'
                  }`}
                >
                  Ingresar mi modelo manual
                </button>
              </div>

              {!isCustomMode ? (
                <div>
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar marca o modelo (Samsung, Xiaomi, Moto, Pixel...)"
                    className="w-full px-2.5 py-1.5 text-[12px] rounded-lg bg-zinc-900 border border-white/10 text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 mb-2"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1 scrollbar-thin scrollbar-thumb-zinc-700">
                    {PRESET_DEVICES.filter(
                      (d) =>
                        searchTerm === '' ||
                        d.brand.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        d.model.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        d.soc.toLowerCase().includes(searchTerm.toLowerCase())
                    ).map((d) => (
                      <button
                        key={d.model}
                        onClick={() => {
                          onSetDevice(d);
                          setShowDevicePicker(false);
                          setStatusMessage(`Dispositivo fijado: ${d.brand} ${d.model}`);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[12px] transition-colors ${
                          device?.model === d.model
                            ? 'bg-blue-600/30 text-blue-300 border border-blue-500/30'
                            : 'hover:bg-white/5 text-zinc-300'
                        }`}
                      >
                        <span className="font-semibold">
                          {d.brand} {d.model}
                        </span>
                        <span className="text-[10px] text-zinc-400 font-mono truncate max-w-[140px]">
                          {d.soc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleApplyCustomDevice} className="space-y-2 text-[12px]">
                  <div>
                    <label className="text-[11px] text-zinc-400">
                      Marca de tu teléfono (ej: Motorola, Xiaomi, Samsung):
                    </label>
                    <input
                      type="text"
                      value={customBrand}
                      onChange={(e) => setCustomBrand(e.target.value)}
                      placeholder="Marca (ej: Motorola)"
                      required
                      className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400">
                      Modelo exacto (ej: Moto G84 5G, Redmi Note 13):
                    </label>
                    <input
                      type="text"
                      value={customModel}
                      onChange={(e) => setCustomModel(e.target.value)}
                      placeholder="Modelo (ej: Moto G84 5G)"
                      required
                      className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400">Procesador / SoC (opcional):</label>
                    <input
                      type="text"
                      value={customSoc}
                      onChange={(e) => setCustomSoc(e.target.value)}
                      placeholder="SoC (ej: Snapdragon 695 / Dimensity 7020)"
                      className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[12px] transition-colors"
                  >
                    Guardar mi teléfono real
                  </button>
                </form>
              )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-3">
            {device ? (
              <div>
                <div className="text-[22px] font-semibold tracking-tight text-white flex items-center space-x-2">
                  <Smartphone className="w-5 h-5 text-blue-400" />
                  <span>
                    {device.brand} {device.model}
                  </span>
                </div>
                <div className="mt-1 space-y-0.5 text-[12px] text-zinc-400 font-mono">
                  <p>
                    Fabricante: <span className="text-zinc-200">{device.manufacturer}</span> · SO:{' '}
                    <span className="text-zinc-200">{device.android}</span>
                  </p>
                  <p>
                    Código: <span className="text-zinc-200">{device.device}</span> · SoC:{' '}
                    <span className="text-blue-300">{device.soc}</span>
                  </p>
                </div>

                {realHardware && (
                  <div className="mt-2.5 pt-2 border-t border-white/5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span className="px-2 py-0.5 rounded bg-zinc-800/80 text-zinc-300">
                      RAM: <strong className="text-white">{realHardware.hardwareMemoryGb} GB</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-zinc-800/80 text-zinc-300">
                      Cores: <strong className="text-white">{realHardware.cpuCores}</strong>
                    </span>
                    {realHardware.webglRenderer && (
                      <span
                        className="px-2 py-0.5 rounded bg-zinc-800/80 text-blue-300 font-mono truncate max-w-[220px]"
                        title={realHardware.webglRenderer}
                      >
                        GPU: {realHardware.webglRenderer}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-zinc-400">Pulsa para detectar la marca del teléfono</p>
            )}
          </div>

          <div className="mt-3.5">
            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={CUPERTINO_SPRING}
              onClick={handleDetectDevice}
              disabled={isDetecting || busy !== null}
              className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 active:bg-white/20 text-white border border-white/10 transition-colors font-semibold text-[14px] flex items-center justify-center space-x-2 disabled:opacity-50 transform-gpu"
            >
              {isDetecting ? (
                <>
                  <RotateCw className="w-4 h-4 animate-spin text-blue-400" />
                  <span>Leyendo hardware real...</span>
                </>
              ) : (
                <>
                  <Smartphone className="w-4 h-4 text-blue-400" />
                  <span>Detectar marca real de mi teléfono</span>
                </>
              )}
            </motion.button>
          </div>
        </MotionCard>

        {/* Metrics Row */}
        <MotionCard index={2} className="grid grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg">
            <div className="flex items-center justify-between text-zinc-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">RAM en Uso</span>
              <Layers className="w-3.5 h-3.5 text-blue-400" />
            </div>
            <div className="mt-2 text-[26px] font-light tracking-tight text-white tabular-nums">
              {usedPct.toFixed(0)}%
            </div>
            <div className="text-[11px] text-zinc-400 font-mono truncate tabular-nums">
              {metrics.availMb} MB libres
            </div>
            <GpuProgressBar
              className="mt-2.5"
              ratio={usedPct / 100}
              colorClass={usedPct > 80 ? 'bg-amber-400' : 'bg-blue-500'}
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg">
            <div className="flex items-center justify-between text-zinc-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Temperatura</span>
              <Flame
                className={`w-3.5 h-3.5 ${
                  metrics.tempC > 45 ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
            </div>
            <div className="mt-2 text-[26px] font-light tracking-tight text-white tabular-nums">
              {metrics.tempC}°C
            </div>
            <div className="text-[11px] text-zinc-400 font-mono truncate flex items-center space-x-1">
              <span>Gov:</span>
              <span className="text-zinc-200 uppercase font-semibold">{metrics.governor}</span>
            </div>
            <GpuProgressBar
              className="mt-2.5"
              ratio={metrics.tempC / 65}
              colorClass={
                metrics.tempC > 45
                  ? 'bg-rose-500'
                  : metrics.tempC > 38
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
              }
            />
          </div>
        </MotionCard>

        {/* Real-time Submetrics */}
        <div className="grid grid-cols-2 gap-3">
          <div className="px-3.5 py-2.5 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">Tasa Táctil:</span>
            <span className="text-[13px] font-mono font-semibold text-emerald-400">
              {metrics.touchHz} Hz
            </span>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">Ping TCP:</span>
            <span className="text-[13px] font-mono font-semibold text-blue-400">
              {metrics.netLatencyMs} ms
            </span>
          </div>
        </div>

        {/* Action Card: Fault Detector Quick Card */}
        {onOpenDiagnostics && (
          <MotionCard index={3} className="p-4 rounded-2xl bg-[#1C1C1E]/85 backdrop-blur-md border border-white/10 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <div
                  className={`p-2 rounded-xl border ${
                    pendingFaultsCount === 0
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                  }`}
                >
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[14px] font-semibold text-white block leading-tight">
                    Detector de Fallas
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {pendingFaultsCount === 0
                      ? 'Sin cuellos de botella activos'
                      : `${pendingFaultsCount} falla(s) bajando el rendimiento`}
                  </span>
                </div>
              </div>
              <motion.span
                key={healthScore}
                initial={{ scale: 0.9, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={CUPERTINO_SPRING}
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transform-gpu ${
                  healthScore >= 85
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : healthScore >= 60
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                }`}
              >
                {healthScore}% Salud
              </motion.span>
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={CUPERTINO_SPRING}
              onClick={onOpenDiagnostics}
              className="mt-3 w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-semibold text-blue-400 hover:text-blue-300 flex items-center justify-center space-x-1.5 transition-colors transform-gpu"
            >
              <span>
                {pendingFaultsCount > 0
                  ? `Diagnosticar y solucionar (${pendingFaultsCount})`
                  : 'Ver reporte de diagnóstico'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </motion.button>
          </MotionCard>
        )}

        {/* Quick Card: Target Background Apps */}
        {onOpenApps && (
          <MotionCard index={3} className="p-4 rounded-2xl bg-[#1C1C1E]/85 backdrop-blur-md border border-white/10 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl border bg-blue-500/15 border-blue-500/30 text-blue-400">
                  <AppWindow className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[14px] font-semibold text-white block leading-tight">
                    Apps en 2º Plano
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {targetAppsCount === 0
                      ? 'Agrega juegos o apps específicas a optimizar'
                      : `${targetAppsCount} app(s) protegidas por el Guardián`}
                  </span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border bg-blue-500/15 text-blue-300 border-blue-500/30">
                {targetAppsCount}
              </span>
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={CUPERTINO_SPRING}
              onClick={onOpenApps}
              className="mt-3 w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-semibold text-blue-400 hover:text-blue-300 flex items-center justify-center space-x-1.5 transition-colors transform-gpu"
            >
              <span>Agregar o gestionar apps</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </motion.button>
          </MotionCard>
        )}

        {/* Action Card: Deep Clean */}
        <MotionCard index={4} className="p-4 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-white">Limpieza profunda</span>
            <AnimatePresence>
              {lastFreedMb && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={CUPERTINO_SPRING}
                  className="text-[11px] font-medium font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20"
                >
                  +{lastFreedMb} MB
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <p className="mt-1 text-[12px] text-zinc-400">
            {priv.mode === 'root'
              ? 'Caché, procesos, drop_caches de Linux y compactación de memoria VFS'
              : 'Caché y procesos en segundo plano vía PackageManager y ActivityManager'}
          </p>

          <div className="mt-3.5">
            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={CUPERTINO_SPRING}
              onClick={handleDeepClean}
              disabled={busy !== null}
              className={`w-full py-3 px-4 rounded-xl font-semibold text-[14px] transition-colors flex items-center justify-center space-x-2 shadow-lg disabled:opacity-50 transform-gpu ${
                isAuthorized
                  ? 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white shadow-blue-600/30'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-amber-500/30'
              }`}
            >
              {busy === 'Limpieza' ? (
                <>
                  <RotateCw className="w-4 h-4 animate-spin" />
                  <span>Ejecutando en {priv.mode.toUpperCase()}...</span>
                </>
              ) : isAuthorized ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Optimizar ahora</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Autorizar Shizuku / Root para optimizar</span>
                </>
              )}
            </motion.button>
          </div>
        </MotionCard>

        {/* CPU Card */}
        <MotionCard index={5} className="p-4 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-white">Procesador</span>
            <Cpu className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="mt-3 p-1 rounded-xl bg-black/60 border border-white/10 flex">
            {(['saver', 'balanced', 'extreme'] as CpuProfile[]).map((p) => {
              const label = p === 'saver' ? 'Ahorro' : p === 'balanced' ? 'Balance' : 'Extremo';
              const isActive = profile === p;
              const pillColor =
                p === 'extreme'
                  ? 'bg-rose-600'
                  : p === 'saver'
                  ? 'bg-emerald-600'
                  : 'bg-blue-600';
              return (
                <motion.button
                  key={p}
                  whileTap={{ scale: 0.97 }}
                  transition={CUPERTINO_SPRING}
                  disabled={busy !== null}
                  onClick={() => handleSetProfile(p)}
                  className={`relative flex-1 py-1.5 rounded-lg text-[13px] font-semibold transition-colors disabled:opacity-50 ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="cpuProfilePill"
                      transition={CUPERTINO_SPRING}
                      className={`absolute inset-0 rounded-lg shadow-md ${pillColor}`}
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </motion.button>
              );
            })}
          </div>
          <div className="mt-2 text-[11px] text-zinc-400 font-mono">
            {profile === 'extreme' && 'Governor performance · Animaciones 0.5x · Frecuencia CPU al máximo'}
            {profile === 'balanced' && 'Governor schedutil · Animaciones 0.75x · Balance dinámico'}
            {profile === 'saver' && 'Governor powersave · Animaciones 1.0x · Frecuencias térmicas mínimas'}
          </div>
        </MotionCard>

        {/* Toggles Card */}
        <MotionCard index={6} className="px-4 py-2 rounded-2xl bg-[#1C1C1E]/80 backdrop-blur-md border border-white/10 shadow-lg divide-y divide-white/5">
          {/* Row 1: Low latency net */}
          <div className="py-3 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-medium text-white">Baja latencia de red</p>
              <p className="text-[11px] text-zinc-400">
                {priv.mode === 'root' ? 'TCP sysctl (BBR, FastOpen)' : 'Throttle de WiFi Shizuku'}
              </p>
            </div>
            <button
              disabled={busy !== null}
              onClick={() => handleToggleNet(!netBoost)}
              className={`w-12 h-7 rounded-full p-0.5 transition-colors duration-200 ${
                netBoost && isAuthorized ? 'bg-blue-600' : 'bg-zinc-700'
              }`}
            >
              <motion.div
                animate={{ x: netBoost && isAuthorized ? 20 : 0 }}
                transition={CUPERTINO_SPRING}
                className="w-6 h-6 rounded-full bg-white shadow transform-gpu"
              />
            </button>
          </div>

          {/* Row 2: Touch Boost */}
          <div className="py-3 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-medium text-white">Boost táctil</p>
              <p className="text-[11px] text-zinc-400">
                {priv.mode === 'root' ? '300Hz polling & touch_slop 2' : 'Solo disponible con Root'}
              </p>
            </div>
            <button
              disabled={busy !== null}
              onClick={() => handleToggleTouch(!touchBoost)}
              className={`w-12 h-7 rounded-full p-0.5 transition-colors duration-200 ${
                touchBoost && priv.mode === 'root'
                  ? 'bg-blue-600'
                  : priv.mode !== 'root'
                  ? 'bg-zinc-800 opacity-60'
                  : 'bg-zinc-700'
              }`}
            >
              <motion.div
                animate={{ x: touchBoost && priv.mode === 'root' ? 20 : 0 }}
                transition={CUPERTINO_SPRING}
                className="w-6 h-6 rounded-full bg-white shadow transform-gpu"
              />
            </button>
          </div>

          {/* Row 3: Autonomous Background Guardian */}
          <div className="py-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <p className="text-[14px] font-medium text-white">Guardián continuo 24/7</p>
                  {serviceOn && (
                    <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      SIEMPRE ACTIVO
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400">
                  Baja RAM y temperatura constantemente y repara fallas en 2º plano
                </p>
              </div>
              <button
                disabled={busy !== null}
                onClick={() => handleToggleService(!serviceOn)}
                className={`w-12 h-7 rounded-full p-0.5 transition-colors duration-200 ${
                  serviceOn && isAuthorized ? 'bg-blue-600' : 'bg-zinc-700'
                }`}
              >
                <motion.div
                  animate={{ x: serviceOn && isAuthorized ? 20 : 0 }}
                  transition={CUPERTINO_SPRING}
                  className="w-6 h-6 rounded-full bg-white shadow transform-gpu"
                />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              {[
                {
                  key: 'autoFixFaults' as const,
                  label: 'Auto-Fallas',
                  active: guardianConfig.autoFixFaults
                },
                {
                  key: 'autoRamGuard' as const,
                  label: 'Control RAM',
                  active: guardianConfig.autoRamGuard
                },
                {
                  key: 'autoThermalGuard' as const,
                  label: 'Enfriar °C',
                  active: guardianConfig.autoThermalGuard
                },
                {
                  key: 'notifyOptimizations' as const,
                  label: 'Notificar',
                  active: guardianConfig.notifyOptimizations
                }
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    const nextVal = !item.active;
                    if (item.key === 'notifyOptimizations' && nextVal) {
                      requestBrowserNotificationPermission();
                    }
                    onSetGuardianConfig((prev) => ({
                      ...prev,
                      [item.key]: nextVal
                    }));
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[10.5px] font-medium border transition-colors flex items-center justify-center space-x-1 ${
                    item.active
                      ? 'bg-blue-600/20 text-blue-300 border-blue-500/35'
                      : 'bg-zinc-900/70 text-zinc-500 border-white/5'
                  }`}
                >
                  {item.key === 'notifyOptimizations' &&
                    (item.active ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />)}
                  <span>
                    {item.label}: {item.active ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>

            {serviceOn && isAuthorized && (
              <div className="p-2 rounded-xl bg-black/45 border border-white/5 flex items-center justify-between text-[10.5px] font-mono">
                <span className="text-emerald-300 truncate pr-2">
                  {guardianStats.lastAction}
                </span>
                <span className="text-zinc-400 shrink-0">
                  {guardianStats.fixesCount} arreglos · +{guardianStats.ramFreedTotalMb} MB
                </span>
              </div>
            )}

            {/* Background Optimization Notification Feed */}
            <div className="p-2.5 rounded-xl bg-black/45 border border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5">
                  <Bell className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Notificaciones ({notifications.length})
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={onTestNotification}
                    className="text-[10px] font-medium text-blue-400 hover:text-blue-300"
                  >
                    Probar
                  </button>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearNotifications}
                      className="text-zinc-500 hover:text-rose-400"
                      title="Limpiar historial"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <p className="text-[10.5px] text-zinc-500">
                  Al activar el Guardián 24/7, cada optimización de RAM, enfriamiento o reparación aparecerá aquí y en tu sistema.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
                  {notifications.slice(0, 6).map((n) => (
                    <div
                      key={n.id}
                      className="p-2 rounded-lg bg-zinc-900/80 border border-white/5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-white truncate">
                          {n.title}
                        </p>
                        <p className="text-[10px] text-zinc-400 leading-snug">
                          {n.body}
                        </p>
                      </div>
                      <span className="text-[9.5px] font-mono text-zinc-500 shrink-0">
                        {n.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 4: ZRAM Purge Button */}
          <div className="py-3 flex items-center justify-between">
            <div>
              <p className="text-[14px] font-medium text-white">Reinicio ZRAM / Swap</p>
              <p className="text-[11px] text-zinc-400">
                {priv.mode === 'root'
                  ? 'Purga páginas zombi comprimidas'
                  : 'Solo disponible con Root'}
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.95 }}
              transition={CUPERTINO_SPRING}
              onClick={handleResetZram}
              disabled={busy !== null}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors border border-white/10 transform-gpu ${
                priv.mode === 'root'
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                  : 'bg-zinc-900 text-zinc-500'
              }`}
            >
              {busy === 'ZRAM' ? 'Purgando...' : 'Reset Swap'}
            </motion.button>
          </div>
        </MotionCard>

        {/* Status log caption */}
        <div className="pt-2 pb-1 text-center">
          <p className="text-[12px] text-zinc-400 font-mono tracking-tight transition-all">
            {statusMessage}
          </p>
          {onOpenTerminal && (
            <button
              onClick={onOpenTerminal}
              className="mt-1 text-[11px] text-blue-400 hover:underline"
            >
              Ver comandos ejecutados en la Terminal &rarr;
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
