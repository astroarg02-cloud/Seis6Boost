export type PrivMode = 'none' | 'shizuku' | 'root';

export type TransportMode = 'none' | 'webusb' | 'browser';

export type CpuProfile = 'saver' | 'balanced' | 'extreme';

export interface DeviceInfo {
  brand: string;
  manufacturer: string;
  model: string;
  device: string;
  android: string;
  soc: string;
}

export interface SystemMetrics {
  totalMb: number;
  availMb: number;
  tempC: number;
  governor: string;
  cpuUsagePct: number;
  touchHz: number;
  netLatencyMs: number;
  zramUsedMb: number;
}

export interface ExecResult {
  code: number;
  out: string;
  err: string;
  real: boolean;
}

export interface PrivilegeState {
  mode: PrivMode;
  transport: TransportMode;
  shizukuAvailable: boolean;
  shizukuGranted: boolean;
  rootAvailable: boolean;
  rootGranted: boolean;
  usbSupported: boolean;
  adbSerial: string | null;
  adbDeviceName: string | null;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  command: string;
  output: string;
  isError?: boolean;
  exitCode: number;
  mode: PrivMode;
  realExecution?: boolean;
}

export interface BackgroundGuardianConfig {
  autoFixFaults: boolean;
  autoRamGuard: boolean;
  autoThermalGuard: boolean;
  notifyOptimizations: boolean;
}

export interface BackgroundNotificationItem {
  id: string;
  title: string;
  body: string;
  category: 'ram' | 'thermal' | 'fault' | 'system';
  timestamp: string;
}

export type AppOptimizationMode = 'boost' | 'eco';

export interface BackgroundTargetApp {
  id: string;
  packageName: string;
  label: string;
  mode: AppOptimizationMode;
  enabled: boolean;
  lastOptimizedAt: string | null;
}

export interface BackgroundGuardianStats {
  fixesCount: number;
  ramFreedTotalMb: number;
  thermalDropsCount: number;
  lastAction: string;
  lastRunAt: string | null;
}
