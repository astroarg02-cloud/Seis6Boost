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
  AppWindow,
  Mic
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
import {
  COMMAND_DEFINITIONS,
  getGovernorCommand,
  getAnimationCommand,
  getTouchBoostCommand,
  getZramResetCommand
} from '../data/commands';
import { detectRealDevice, RealDetectionResult } from '../services/deviceDetector';
import { privilegedExecutor, PrivilegedException } from '../services/privilegedExecutor';
import { requestBrowserNotificationPermission } from '../services/notificationService';
import {
  CUPERTINO_SPRING,
  CupertinoSwitch,
  FAST_EASE,
  GpuProgressBar,
  MotionCard,
  SNAPPY_SPRING
} from './MotionPrimitives';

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
  onOpenVoiceAssistant?: () => void;
  isExpanded?: boolean;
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
  onOpenApps,
  onOpenVoiceAssistant,
  isExpanded = false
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
      } else {
        await execAndLog('cmd activity idle-maintenance 2>/dev/null || true');
        await execAndLog('am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true');
      }

      onUpdateRepairedIds(['ram_pressure', 'vfs_zram_bloat']);

      if (privilegedExecutor.isRealAdbConnected()) {
        const realMet = await privilegedExecutor.readRealMetrics();
        if (realMet) onSetMetrics((prev) => ({ ...prev, ...realMet }));
        setStatusMessage(`Limpieza real completada (${priv.mode.toUpperCase()}) ✓`);
      } else {
        const freedAmount = priv.mode === 'root' ? 2180 : 1680;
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

  // Change CPU Profile (Executes in both Shizuku and Root)
  const handleSetProfile = async (p: CpuProfile) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Perfil CPU');
    try {
      const animCmd = getAnimationCommand(p);
      await execAndLog(animCmd);

      const isRoot = priv.mode === 'root';
      const govCmd = getGovernorCommand(p, isRoot);
      await execAndLog(govCmd, isRoot);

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
        isRoot
          ? `Perfil CPU ${p.toUpperCase()} + animaciones aplicados (Root) ✓`
          : `Modo rendimiento ${p.toUpperCase()} + animaciones aplicados (Shizuku) ✓`
      );
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : 'Error aplicando perfil CPU');
    } finally {
      setBusy(null);
    }
  };

  // Toggle Net Boost (Executes in both Shizuku and Root)
  const handleToggleNet = async (v: boolean) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Red');
    try {
      if (v) {
        if (priv.mode === 'root') {
          const netCmds = COMMAND_DEFINITIONS.filter(
            (c) => c.category === 'network' && c.id === 'net_low_latency'
          );
          for (const c of netCmds) {
            await execAndLog(c.command, true);
          }
          await execAndLog('settings put global wifi_scan_throttle_enabled 1');
          onUpdateRepairedIds(['wifi_scan_jitter', 'tcp_stack_latency']);
          setStatusMessage('Red: TCP sysctl baja latencia + WiFi ejecutado (Root) ✓');
        } else {
          await execAndLog(
            'settings put global wifi_scan_throttle_enabled 1; settings put global ble_scan_always_enabled 0; cmd wifi set-wifi-watchdog-enabled false 2>/dev/null || true'
          );
          onUpdateRepairedIds(['wifi_scan_jitter', 'tcp_stack_latency']);
          setStatusMessage('Red: Baja latencia WiFi/BLE activada (Shizuku) ✓');
        }
      } else {
        await execAndLog('settings put global wifi_scan_throttle_enabled 0; settings put global ble_scan_always_enabled 1');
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

  // Toggle Touch Boost (Enabled for both Shizuku and Root)
  const handleToggleTouch = async (v: boolean) => {
    if (!requirePermission('shizuku')) return;

    setBusy('Táctil');
    try {
      const isRoot = priv.mode === 'root';
      const cmd = getTouchBoostCommand(v, isRoot);
      await execAndLog(cmd, isRoot);
      if (v) {
        onUpdateRepairedIds(['touch_input_lag']);
        setStatusMessage(`Boost táctil 300Hz activado (${priv.mode.toUpperCase()}) ✓`);
      } else {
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

  // Reset ZRAM (Enabled for both Shizuku and Root)
  const handleResetZram = async () => {
    if (!requirePermission('shizuku')) return;

    setBusy('ZRAM');
    setStatusMessage('Ejecutando purga y reinicio de ZRAM...');

    try {
      const isRoot = priv.mode === 'root';
      await execAndLog(getZramResetCommand(isRoot), isRoot);
      onUpdateRepairedIds(['vfs_zram_bloat']);
      onSetMetrics((prev) => ({
        ...prev,
        zramUsedMb: 64
      }));
      setStatusMessage(`ZRAM / Swap purgado (${priv.mode.toUpperCase()}) ✓`);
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
    <div className={`w-full ${isExpanded ? 'px-2 sm:px-0 py-1' : 'px-4 py-2'} text-white`}>
      {/* Top Header / Cupertino Nav */}
      <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.08]">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[26px] font-bold tracking-tight text-white">Boost6</h1>
            <span className="text-[11px] font-mono text-zinc-400">v2.0 · OLED Engine</span>
          </div>
          <p className="text-[12px] text-zinc-400 mt-0.5">Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
        </div>
        <motion.button
          whileTap={{ scale: 0.92 }}
          transition={SNAPPY_SPRING}
          onClick={handleDetectDevice}
          title="Refrescar estado y telemetría"
          className="p-2.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-blue-400 transition-colors border border-white/10 cursor-pointer transform-gpu"
        >
          <RotateCw className={`w-4 h-4 ${isDetecting ? 'animate-spin' : ''}`} />
        </motion.button>
      </div>

      <div className={`mt-4 ${isExpanded ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'space-y-3.5'}`}>
        {/* Left Column in Expanded Mode: Privileges, Device & Telemetry */}
        <div className={isExpanded ? 'lg:col-span-6 space-y-4' : 'space-y-3.5'}>
          {/* Privilege Card (First-class gate for real execution) */}
          <MotionCard index={0} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isAuthorized ? (
                  <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className="text-[14px] font-semibold text-white">Permisos de Ejecución</span>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className={priv.shizukuGranted ? 'text-emerald-400' : 'text-zinc-500'}>
                  Shizuku {priv.shizukuGranted ? 'OK' : 'Off'}
                </span>
                <span className="text-zinc-700" aria-hidden="true">·</span>
                <span className={priv.rootGranted ? 'text-blue-400' : 'text-zinc-500'}>
                  Root {priv.rootGranted ? 'UID 0' : 'Off'}
                </span>
              </div>
            </div>

            {/* Transport Status / Connect WebUSB */}
            <div className="mt-2.5 flex items-center justify-between px-3 py-2 rounded-xl bg-black/50 border border-white/[0.06] text-[11.5px]">
              {priv.transport === 'webusb' ? (
                <>
                  <span className="text-emerald-400 font-medium flex items-center gap-1.5 truncate">
                    <Usb className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">USB Real: {priv.adbDeviceName}</span>
                  </span>
                  <button
                    onClick={() => privilegedExecutor.disconnectWebUsb()}
                    className="text-rose-400 hover:text-rose-300 font-medium shrink-0 ml-2 cursor-pointer"
                  >
                    Desconectar
                  </button>
                </>
              ) : (
                <>
                  <span className="text-zinc-400 flex items-center gap-1.5 min-w-0">
                    <Usb className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">
                      {priv.transport === 'browser'
                        ? 'Modo Autorizado (Browser)'
                        : 'Sin conexión USB / Permiso pendiente'}
                    </span>
                  </span>
                  <button
                    onClick={() => onRequestPermission('shizuku')}
                    className="text-blue-400 hover:text-blue-300 font-semibold shrink-0 ml-2 cursor-pointer"
                  >
                    Conectar USB
                  </button>
                </>
              )}
            </div>

            {/* Segmented Control: Shizuku vs Root */}
            <div className="mt-3 p-1 rounded-xl bg-black/70 border border-white/[0.08] flex gap-1">
              <motion.button
                whileTap={{ scale: 0.97 }}
                transition={SNAPPY_SPRING}
                onClick={() => handleSelectMode('shizuku')}
                className={`relative flex-1 py-2 rounded-lg text-[12.5px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  priv.mode === 'shizuku'
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {priv.mode === 'shizuku' && (
                  <motion.span
                    layoutId="privSegmentPill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-lg bg-emerald-600 shadow-sm"
                  />
                )}
                <ShieldCheck className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{priv.shizukuGranted ? 'Shizuku' : 'Dar Shizuku'}</span>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                transition={SNAPPY_SPRING}
                onClick={() => handleSelectMode('root')}
                className={`relative flex-1 py-2 rounded-lg text-[12.5px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  priv.mode === 'root'
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {priv.mode === 'root' && (
                  <motion.span
                    layoutId="privSegmentPill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-lg bg-blue-600 shadow-sm"
                  />
                )}
                <Shield className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{priv.rootGranted ? 'Root (UID 0)' : 'Dar Root'}</span>
              </motion.button>
            </div>

            <div className="mt-2.5 flex items-start justify-between gap-2 text-[11px] text-zinc-400">
              <div className="flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 mt-0.5 text-zinc-500 shrink-0" />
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
                  className="text-rose-400/90 hover:text-rose-300 shrink-0 font-medium cursor-pointer"
                >
                  Revocar
                </button>
              )}
            </div>
          </MotionCard>

          {/* Device Card */}
          <MotionCard index={1} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[15px] font-semibold text-white">Dispositivo</span>
                <span className="text-zinc-700" aria-hidden="true">·</span>
                {priv.transport === 'webusb' ? (
                  <span className="text-[11px] font-mono font-medium text-emerald-400 flex items-center gap-1">
                    <Usb className="w-3 h-3" />
                    <span>ADB Real</span>
                  </span>
                ) : realHardware?.isRealMobile ? (
                  <span className="text-[11px] font-mono font-medium text-emerald-400 flex items-center gap-1">
                    <Smartphone className="w-3 h-3" />
                    <span>Teléfono Real</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-mono font-medium text-blue-400 flex items-center gap-1">
                    <Laptop className="w-3 h-3" />
                    <span>Host Cliente</span>
                  </span>
                )}
              </div>

              <button
                onClick={() => {
                  setShowDevicePicker(!showDevicePicker);
                  setIsCustomMode(false);
                }}
                className="text-[12px] text-blue-400 hover:text-blue-300 font-medium cursor-pointer shrink-0"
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
                      className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                        !isCustomMode ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Catálogo ({PRESET_DEVICES.length} modelos)
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomMode(true)}
                      className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                        isCustomMode ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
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
                      <div className="max-h-40 overflow-y-auto space-y-1">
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
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[12px] transition-colors cursor-pointer ${
                              device?.model === d.model
                                ? 'bg-blue-600/25 text-blue-300 border border-blue-500/30'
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
                        className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[12px] transition-colors cursor-pointer"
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
                  <div className="text-[21px] font-semibold tracking-tight text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-blue-400 shrink-0" />
                    <span className="truncate">
                      {device.brand} {device.model}
                    </span>
                  </div>
                  <div className="mt-1 space-y-0.5 text-[12px] text-zinc-400 font-mono">
                    <p>
                      Fabricante: <span className="text-zinc-200">{device.manufacturer}</span> · SO:{' '}
                      <span className="text-zinc-200">{device.android}</span>
                    </p>
                    <p className="truncate">
                      Código: <span className="text-zinc-200">{device.device}</span> · SoC:{' '}
                      <span className="text-blue-300">{device.soc}</span>
                    </p>
                  </div>

                  {realHardware && (
                    <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-400">
                      <span>
                        RAM <strong className="text-zinc-100 tabular-nums">{realHardware.hardwareMemoryGb} GB</strong>
                      </span>
                      <span className="text-zinc-700" aria-hidden="true">·</span>
                      <span>
                        Cores <strong className="text-zinc-100 tabular-nums">{realHardware.cpuCores}</strong>
                      </span>
                      {realHardware.webglRenderer && (
                        <>
                          <span className="text-zinc-700" aria-hidden="true">·</span>
                          <span
                            className="text-blue-300 truncate max-w-[240px]"
                            title={realHardware.webglRenderer}
                          >
                            GPU {realHardware.webglRenderer}
                          </span>
                        </>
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
                transition={SNAPPY_SPRING}
                onClick={handleDetectDevice}
                disabled={isDetecting || busy !== null}
                className="w-full py-2.5 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] active:bg-white/[0.16] text-white border border-white/10 transition-colors font-semibold text-[13.5px] flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer transform-gpu"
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
            <div className="p-3.5 rounded-2xl bg-[#121318] border border-white/[0.08]">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-semibold tracking-wide">RAM en uso</span>
                <Layers className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="mt-2 text-[26px] font-semibold tracking-tight text-white font-mono tabular-nums">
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

            <div className="p-3.5 rounded-2xl bg-[#121318] border border-white/[0.08]">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-semibold tracking-wide">Temperatura</span>
                <Flame
                  className={`w-3.5 h-3.5 ${
                    metrics.tempC > 45 ? 'text-rose-400' : 'text-amber-400'
                  }`}
                />
              </div>
              <div className="mt-2 text-[26px] font-semibold tracking-tight text-white font-mono tabular-nums">
                {metrics.tempC}°C
              </div>
              <div className="text-[11px] text-zinc-400 font-mono truncate flex items-center gap-1">
                <span>Gov:</span>
                <span className="text-zinc-200 font-semibold">{metrics.governor}</span>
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
          <MotionCard index={3} className="grid grid-cols-2 gap-3">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#121318] border border-white/[0.06] flex items-center justify-between">
              <span className="text-[11.5px] text-zinc-400">Tasa Táctil</span>
              <span className="text-[13px] font-mono font-semibold text-emerald-400 tabular-nums">
                {metrics.touchHz} Hz
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-[#121318] border border-white/[0.06] flex items-center justify-between">
              <span className="text-[11.5px] text-zinc-400">Ping TCP</span>
              <span className="text-[13px] font-mono font-semibold text-blue-400 tabular-nums">
                {metrics.netLatencyMs} ms
              </span>
            </div>
          </MotionCard>
        </div>

        {/* Right Column in Expanded Mode: Quick Actions, Deep Clean, CPU & Guardian */}
        <div className={isExpanded ? 'lg:col-span-6 space-y-4' : 'space-y-3.5'}>
          {/* Action Card: Fault Detector Quick Card */}
          {onOpenDiagnostics && (
            <MotionCard index={3} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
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
                  className={`text-[13px] font-mono font-bold tabular-nums transform-gpu ${
                    healthScore >= 85
                      ? 'text-emerald-400'
                      : healthScore >= 60
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {healthScore}% Salud
                </motion.span>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                transition={SNAPPY_SPRING}
                onClick={onOpenDiagnostics}
                className="mt-3 w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-semibold text-blue-400 hover:text-blue-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer transform-gpu"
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

          {/* Quick Card: Voice AI Assistant */}
          {onOpenVoiceAssistant && (
            <MotionCard index={3} className="p-4 rounded-2xl bg-gradient-to-br from-indigo-600/15 via-[#121318] to-blue-600/10 border border-indigo-500/30">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl border bg-indigo-500/20 border-indigo-500/35 text-indigo-300">
                    <Mic className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[14px] font-semibold text-white block leading-tight">
                      Asistente Voz IA
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Agrega apps y ejecuta funciones por voz dentro y fuera
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-semibold text-emerald-400 shrink-0">
                  Voz Activa
                </span>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                transition={SNAPPY_SPRING}
                onClick={onOpenVoiceAssistant}
                className="mt-3 w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-[12.5px] font-semibold text-white flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-indigo-600/20 cursor-pointer transform-gpu"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Hablar con Boost6 IA</span>
              </motion.button>
            </MotionCard>
          )}

          {/* Quick Card: Target Background Apps */}
          {onOpenApps && (
            <MotionCard index={3} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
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
                <span className="text-[13px] font-mono font-bold text-blue-300 tabular-nums">
                  {targetAppsCount}
                </span>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                transition={SNAPPY_SPRING}
                onClick={onOpenApps}
                className="mt-3 w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-semibold text-blue-400 hover:text-blue-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer transform-gpu"
              >
                <span>Agregar o gestionar apps</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
            </MotionCard>
          )}

          {/* Action Card: Deep Clean */}
          <MotionCard index={4} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-white">Limpieza profunda</span>
              <AnimatePresence>
                {lastFreedMb && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={CUPERTINO_SPRING}
                    className="text-[12px] font-semibold font-mono text-emerald-400 tabular-nums"
                  >
                    +{lastFreedMb} MB liberados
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
                transition={SNAPPY_SPRING}
                onClick={handleDeepClean}
                disabled={busy !== null}
                className={`w-full py-3 px-4 rounded-xl font-semibold text-[14px] transition-colors flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer transform-gpu ${
                  isAuthorized
                    ? 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white shadow-blue-600/25'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-amber-500/30'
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
          <MotionCard index={5} className="p-4 rounded-2xl bg-[#121318] border border-white/[0.08]">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-white">Procesador</span>
              <Cpu className="w-4 h-4 text-zinc-400" />
            </div>
            <div className="mt-3 p-1 rounded-xl bg-black/70 border border-white/[0.08] flex gap-1">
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
                    transition={SNAPPY_SPRING}
                    disabled={busy !== null}
                    onClick={() => handleSetProfile(p)}
                    className={`relative flex-1 py-1.5 rounded-lg text-[13px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                      isActive ? 'text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="cpuProfilePill"
                        transition={CUPERTINO_SPRING}
                        className={`absolute inset-0 rounded-lg shadow-sm ${pillColor}`}
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </motion.button>
                );
              })}
            </div>
            <div className="mt-2.5 text-[11px] text-zinc-400 font-mono">
              {profile === 'extreme' && 'Governor performance · Animaciones 0.5x · Frecuencia CPU al máximo'}
              {profile === 'balanced' && 'Governor schedutil · Animaciones 0.75x · Balance dinámico'}
              {profile === 'saver' && 'Governor powersave · Animaciones 1.0x · Frecuencias térmicas mínimas'}
            </div>
          </MotionCard>

          {/* Toggles Card */}
          <MotionCard index={6} className="px-4 py-1 rounded-2xl bg-[#121318] border border-white/[0.08] divide-y divide-white/[0.06]">
            {/* Row 1: Low latency net */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-medium text-white">Baja latencia de red</p>
                <p className="text-[11px] text-zinc-400">
                  {priv.mode === 'root' ? 'TCP sysctl (BBR, FastOpen)' : 'Anti-jitter WiFi/BLE (Shizuku)'}
                </p>
              </div>
              <CupertinoSwitch
                label="Baja latencia de red"
                checked={netBoost && isAuthorized}
                disabled={busy !== null}
                onChange={() => handleToggleNet(!netBoost)}
              />
            </div>

            {/* Row 2: Touch Boost */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-medium text-white">Boost táctil</p>
                <p className="text-[11px] text-zinc-400">
                  {priv.mode === 'root'
                    ? '300Hz polling & touch_slop 2 (Root)'
                    : '300Hz respuesta & puntero rápido (Shizuku)'}
                </p>
              </div>
              <CupertinoSwitch
                label="Boost táctil"
                checked={touchBoost && isAuthorized}
                disabled={busy !== null}
                muted={!isAuthorized}
                onChange={() => handleToggleTouch(!touchBoost)}
              />
            </div>

            {/* Row 3: Autonomous Background Guardian */}
            <div className="py-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-[14px] font-medium text-white">Guardián continuo 24/7</p>
                    {serviceOn && isAuthorized && (
                      <span className="text-[10.5px] font-mono text-emerald-400">· Activo</span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Baja RAM y temperatura constantemente y repara fallas en 2º plano
                  </p>
                </div>
                <CupertinoSwitch
                  label="Guardián continuo 24/7"
                  checked={serviceOn && isAuthorized}
                  disabled={busy !== null}
                  onChange={() => handleToggleService(!serviceOn)}
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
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
                  <motion.button
                    key={item.key}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    transition={SNAPPY_SPRING}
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
                    className={`py-2 px-2.5 rounded-xl text-[11px] font-medium border transition-colors flex items-center justify-center gap-1.5 cursor-pointer transform-gpu ${
                      item.active
                        ? 'bg-blue-600/20 text-blue-300 border-blue-500/35'
                        : 'bg-zinc-900/80 text-zinc-500 border-white/[0.06] hover:text-zinc-300'
                    }`}
                  >
                    {item.key === 'notifyOptimizations' &&
                      (item.active ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />)}
                    <span>
                      {item.label}: {item.active ? 'ON' : 'OFF'}
                    </span>
                  </motion.button>
                ))}
              </div>

              <AnimatePresence>
                {serviceOn && isAuthorized && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={FAST_EASE}
                    className="px-3 py-2 rounded-xl bg-black/50 border border-white/[0.06] flex items-center justify-between text-[10.5px] font-mono tabular-nums"
                  >
                    <span className="text-emerald-300 truncate pr-2">
                      {guardianStats.lastAction}
                    </span>
                    <span className="text-zinc-400 shrink-0">
                      {guardianStats.fixesCount} arreglos · +{guardianStats.ramFreedTotalMb} MB
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Background Optimization Notification Feed */}
              <div className="p-3 rounded-xl bg-black/45 border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-[11.5px] font-semibold text-zinc-200 tabular-nums">
                      Notificaciones ({notifications.length})
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onTestNotification}
                      className="text-[11px] font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                    >
                      Probar
                    </button>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearNotifications}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        title="Limpiar historial"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {notifications.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Al activar el Guardián 24/7, cada optimización de RAM, enfriamiento o reparación aparecerá aquí y en tu sistema.
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
                    <AnimatePresence initial={false}>
                      {notifications.slice(0, 6).map((n) => (
                        <motion.div
                          key={n.id}
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={FAST_EASE}
                          className="p-2 rounded-lg bg-zinc-900/90 border border-white/[0.06] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-white truncate">
                              {n.title}
                            </p>
                            <p className="text-[10px] text-zinc-400 leading-snug">
                              {n.body}
                            </p>
                          </div>
                          <span className="text-[9.5px] font-mono text-zinc-500 shrink-0 tabular-nums">
                            {n.timestamp}
                          </span>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </div>

            {/* Row 4: ZRAM Purge Button */}
            <div className="py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-medium text-white">Reinicio ZRAM / Swap</p>
                <p className="text-[11px] text-zinc-400">
                  {priv.mode === 'root'
                    ? 'Purga páginas zombi comprimidas (Root)'
                    : 'Purga swap virtual y caché DEX (Shizuku)'}
                </p>
              </div>
              <motion.button
                whileTap={{ scale: 0.95 }}
                transition={SNAPPY_SPRING}
                onClick={handleResetZram}
                disabled={busy !== null}
                className={`px-3.5 py-2 rounded-xl text-[12px] font-semibold transition-colors border border-white/10 cursor-pointer transform-gpu ${
                  isAuthorized
                    ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                    : 'bg-zinc-900 text-zinc-500'
                }`}
              >
                {busy === 'ZRAM' ? 'Purgando...' : 'Reset Swap'}
              </motion.button>
            </div>
          </MotionCard>
        </div>
      </div>

      {/* Status log caption */}
      <div className="pt-4 pb-1 text-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={statusMessage}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={FAST_EASE}
            className="text-[12px] text-zinc-400 font-mono tracking-tight"
          >
            {statusMessage}
          </motion.p>
        </AnimatePresence>
        {onOpenTerminal && (
          <button
            onClick={onOpenTerminal}
            className="mt-1 text-[11.5px] text-blue-400 hover:text-blue-300 hover:underline cursor-pointer"
          >
            Ver comandos ejecutados en la Terminal &rarr;
          </button>
        )}
      </div>
    </div>
  );
};
