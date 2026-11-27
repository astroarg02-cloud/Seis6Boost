import { CpuProfile } from '../types/opticboost';

export interface CommandDefinition {
  id: string;
  title: string;
  command: string;
  shizukuCommand?: string;
  requiresRoot: boolean;
  category: 'ram' | 'cpu' | 'network' | 'touch' | 'system';
  description: string;
  effect: string;
}

export const COMMAND_DEFINITIONS: CommandDefinition[] = [
  {
    id: 'trim_caches',
    title: 'Recortar cachés del sistema',
    command: 'pm trim-caches 999G',
    requiresRoot: false,
    category: 'ram',
    description: 'Solicita al Package Manager de Android liberar todas las cachés y archivos temporales de aplicaciones.',
    effect: 'Libera memoria flash y RAM ocupada por caché de dex y paquetes.'
  },
  {
    id: 'kill_background',
    title: 'Finalizar procesos en segundo plano',
    command: 'am kill-all',
    requiresRoot: false,
    category: 'ram',
    description: 'Comando del Activity Manager que liquida procesos en segundo plano seguros sin matar foreground apps.',
    effect: 'Recupera RAM inmediatamente sin causar cierres forzados de la app activa.'
  },
  {
    id: 'drop_caches',
    title: 'Purgar Cachés VFS / Memoria Activa',
    command: 'sync; echo 3 > /proc/sys/vm/drop_caches',
    shizukuCommand: 'pm trim-caches 999G && cmd activity idle-maintenance 2>/dev/null || true',
    requiresRoot: false,
    category: 'ram',
    description: 'En Root descarga pagecache/dentries/inodes del kernel; en Shizuku ejecuta idle-maintenance y recorte de cachés.',
    effect: 'Vacía cachés profundas de RAM y libera páginas inactivas.'
  },
  {
    id: 'compact_memory',
    title: 'Compactación de Memoria Virtual',
    command: 'echo 1 > /proc/sys/vm/compact_memory',
    shizukuCommand: 'am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || am kill-all',
    requiresRoot: false,
    category: 'ram',
    description: 'Inicia compactación de páginas en Root o envía señal TRIM_MEMORY_RUNNING_CRITICAL en Shizuku.',
    effect: 'Reduce la fragmentación de memoria para asignaciones más rápidas.'
  },
  {
    id: 'zram_reset',
    title: 'Reinicio y Purga de ZRAM / Swap',
    command: 'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0',
    shizukuCommand: 'pm trim-caches 999G && am kill-all && (cmd activity idle-maintenance 2>/dev/null || am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true)',
    requiresRoot: false,
    category: 'ram',
    description: 'Reinicia el bloque ZRAM en Root o purga memoria comprimida y cachés DEX vía Shizuku UID 2000.',
    effect: 'Elimina páginas zombi acumuladas y mejora la fluidez.'
  },
  {
    id: 'cpu_governor_powersave',
    title: 'Perfil CPU: Ahorro de Energía',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw powersave $c/scaling_available_governors; then echo powersave > $c/scaling_governor; else echo schedutil > $c/scaling_governor; fi; done',
    shizukuCommand: 'cmd power set-fixed-performance-mode-enabled false 2>/dev/null || true; cmd power set-adaptive-power-saver-enabled true 2>/dev/null || true',
    requiresRoot: false,
    category: 'cpu',
    description: 'Fija powersave en Root o activa el modo de ahorro adaptativo del sistema vía Shizuku.',
    effect: 'Baja frecuencias térmicas y reduce consumo energético.'
  },
  {
    id: 'cpu_governor_performance',
    title: 'Perfil CPU: Rendimiento Extremo',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw performance $c/scaling_available_governors; then echo performance > $c/scaling_governor; else echo schedutil > $c/scaling_governor; fi; done',
    shizukuCommand: 'cmd power set-fixed-performance-mode-enabled true 2>/dev/null || true; settings put global cached_apps_freezer enabled',
    requiresRoot: false,
    category: 'cpu',
    description: 'Activa governor performance en Root o Fixed Performance Mode nativo en Android vía Shizuku.',
    effect: 'Elimina throttling y prioriza frecuencias altas para gaming.'
  },
  {
    id: 'cpu_governor_schedutil',
    title: 'Perfil CPU: Balance Dinámico',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do echo schedutil > $c/scaling_governor; done',
    shizukuCommand: 'cmd power set-fixed-performance-mode-enabled false 2>/dev/null || true',
    requiresRoot: false,
    category: 'cpu',
    description: 'Restaura escalado dinámico schedutil en Root o balance estándar de energía vía Shizuku.',
    effect: 'Equilibrio óptimo entre fluidez y temperatura.'
  },
  {
    id: 'animation_scale_fast',
    title: 'Escala de Animaciones Ultrarrápida (0.5x)',
    command: 'settings put global window_animation_scale 0.5; settings put global transition_animation_scale 0.5; settings put global animator_duration_scale 0.5',
    requiresRoot: false,
    category: 'system',
    description: 'Modifica las escalas de animación del WindowManager de Android.',
    effect: 'Transiciones de pantalla dos veces más rápidas, sensación de velocidad inmediata.'
  },
  {
    id: 'net_low_latency',
    title: 'Red Baja Latencia (TCP / WiFi)',
    command: 'sysctl -w net.ipv4.tcp_low_latency=1; sysctl -w net.ipv4.tcp_fastopen=3; sysctl -w net.ipv4.tcp_sack=1; sysctl -w net.ipv4.tcp_timestamps=0; sysctl -w net.ipv4.tcp_no_metrics_save=1; sysctl -w net.core.netdev_max_backlog=5000; sysctl -w net.ipv4.tcp_congestion_control=bbr 2>/dev/null || sysctl -w net.ipv4.tcp_congestion_control=cubic',
    shizukuCommand: 'settings put global wifi_scan_throttle_enabled 1; settings put global ble_scan_always_enabled 0; cmd wifi set-wifi-watchdog-enabled false 2>/dev/null || true',
    requiresRoot: false,
    category: 'network',
    description: 'Optimiza stack TCP/BBR en Root y desactiva escaneos WiFi/BLE en segundo plano vía Shizuku.',
    effect: 'Reduce el ping y estabiliza la conexión en partidas multijugador.'
  },
  {
    id: 'net_shizuku',
    title: 'Throttle de escaneo WiFi',
    command: 'settings put global wifi_scan_throttle_enabled 1',
    requiresRoot: false,
    category: 'network',
    description: 'Evita que escaneos WiFi continuos provoquen microcortes de conexión o latencia de red.',
    effect: 'Estabilidad de ping durante sesiones de juego por WiFi.'
  },
  {
    id: 'touch_boost',
    title: 'Boost Táctil y Respuesta 300Hz',
    command: 'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w "$f" ] && echo 1 > "$f"; done; true',
    shizukuCommand: 'settings put secure long_press_timeout 250; settings put system pointer_speed 7; (setprop windowsmgr.max_events_per_sec 300 2>/dev/null; setprop view.touch_slop 2 2>/dev/null; setprop debug.touch.filter 0 2>/dev/null; true)',
    requiresRoot: false,
    category: 'touch',
    description: 'Reduce tiempo de pulsación, eleva puntero y ajusta propiedades de muestreo táctil tanto en Shizuku como Root.',
    effect: 'Respuesta táctil instantánea sin retraso de arrastre ni deadzones.'
  }
];

export const getGovernorCommand = (profile: CpuProfile, isRoot = true): string => {
  if (!isRoot) {
    if (profile === 'extreme') {
      return 'cmd power set-fixed-performance-mode-enabled true 2>/dev/null || true; settings put global cached_apps_freezer enabled';
    }
    if (profile === 'saver') {
      return 'cmd power set-fixed-performance-mode-enabled false 2>/dev/null || true; cmd power set-adaptive-power-saver-enabled true 2>/dev/null || true';
    }
    return 'cmd power set-fixed-performance-mode-enabled false 2>/dev/null || true';
  }

  const g = {
    saver: 'powersave',
    balanced: 'schedutil',
    extreme: 'performance'
  }[profile];

  return `for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw ${g} $c/scaling_available_governors; then echo ${g} > $c/scaling_governor; else echo schedutil > $c/scaling_governor; fi; done`;
};

export const getAnimationCommand = (profile: CpuProfile): string => {
  const s = profile === 'extreme' ? 0.5 : profile === 'saver' ? 1.0 : 0.75;
  return `settings put global window_animation_scale ${s}; settings put global transition_animation_scale ${s}; settings put global animator_duration_scale ${s}`;
};

export const getTouchBoostCommand = (enabled: boolean, isRoot: boolean): string => {
  if (isRoot) {
    return enabled
      ? 'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w "$f" ] && echo 1 > "$f"; done; true'
      : 'setprop debug.touch.filter 1; setprop windowsmgr.max_events_per_sec 120; setprop view.touch_slop 8';
  }
  return enabled
    ? 'settings put secure long_press_timeout 250; settings put system pointer_speed 7; (setprop windowsmgr.max_events_per_sec 300 2>/dev/null; setprop view.touch_slop 2 2>/dev/null; setprop debug.touch.filter 0 2>/dev/null; true)'
    : 'settings put secure long_press_timeout 400; settings put system pointer_speed 0; (setprop debug.touch.filter 1 2>/dev/null; setprop windowsmgr.max_events_per_sec 120 2>/dev/null; setprop view.touch_slop 8 2>/dev/null; true)';
};

export const getZramResetCommand = (isRoot: boolean): string => {
  return isRoot
    ? 'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0'
    : 'pm trim-caches 999G && am kill-all && (cmd activity idle-maintenance 2>/dev/null || am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true)';
};

