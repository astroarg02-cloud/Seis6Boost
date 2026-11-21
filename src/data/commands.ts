import { CpuProfile } from '../types/opticboost';

export interface CommandDefinition {
  id: string;
  title: string;
  command: string;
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
    title: 'Drop Caches de Linux (Kernel)',
    command: 'sync; echo 3 > /proc/sys/vm/drop_caches',
    requiresRoot: true,
    category: 'ram',
    description: 'Fuerza la sincronización con disco y descarga pagecache, dentries e inodes en el kernel Linux.',
    effect: 'Vacia caches profundas de RAM a nivel de subsistema VFS.'
  },
  {
    id: 'compact_memory',
    title: 'Compactación de Memoria Virtual',
    command: 'echo 1 > /proc/sys/vm/compact_memory',
    requiresRoot: true,
    category: 'ram',
    description: 'Inicia compactación de memoria proactiva en el allocator de páginas del kernel.',
    effect: 'Reduce la fragmentación de páginas de RAM para asignaciones continuas más rápidas.'
  },
  {
    id: 'zram_reset',
    title: 'Reinicio y Purga de ZRAM / Swap',
    command: 'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0',
    requiresRoot: true,
    category: 'ram',
    description: 'Desactiva la compresión ZRAM, reinicia el bloque y reactiva el swap comprimido limpio.',
    effect: 'Elimina páginas comprimidas zombi en memoria swap.'
  },
  {
    id: 'cpu_governor_powersave',
    title: 'Gobernador CPU: Ahorro de Energía',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw powersave $c/scaling_available_governors; then echo powersave > $c/scaling_governor; else echo schedutil > $c/scaling_governor; fi; done',
    requiresRoot: true,
    category: 'cpu',
    description: 'Fija el gobernador a powersave en todas las políticas del clúster de CPU.',
    effect: 'Baja las frecuencias al mínimo térmico para maximizar batería.'
  },
  {
    id: 'cpu_governor_performance',
    title: 'Gobernador CPU: Rendimiento Extremo',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw performance $c/scaling_available_governors; then echo performance > $c/scaling_governor; else echo schedutil > $c/scaling_governor; fi; done',
    requiresRoot: true,
    category: 'cpu',
    description: 'Fija el gobernador a performance en todas las políticas de CPU.',
    effect: 'Elimina throttling y mantiene frecuencias de reloj al pico máximo para gaming.'
  },
  {
    id: 'cpu_governor_schedutil',
    title: 'Gobernador CPU: Balance Dinámico (Schedutil)',
    command: 'for c in /sys/devices/system/cpu/cpufreq/policy*; do echo schedutil > $c/scaling_governor; done',
    requiresRoot: true,
    category: 'cpu',
    description: 'Utiliza la señal de utilización del planificador CFS/PELT del kernel para ajustar la frecuencia.',
    effect: 'Equilibrio perfecto entre fluidez táctil y consumo energético.'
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
    title: 'Parámetros TCP Sysctl Baja Latencia (Root)',
    command: 'sysctl -w net.ipv4.tcp_low_latency=1; sysctl -w net.ipv4.tcp_fastopen=3; sysctl -w net.ipv4.tcp_sack=1; sysctl -w net.ipv4.tcp_timestamps=0; sysctl -w net.ipv4.tcp_no_metrics_save=1; sysctl -w net.core.netdev_max_backlog=5000; sysctl -w net.ipv4.tcp_congestion_control=bbr 2>/dev/null || sysctl -w net.ipv4.tcp_congestion_control=cubic',
    requiresRoot: true,
    category: 'network',
    description: 'Aplica optimizaciones al stack TCP/IP del kernel Linux: Fast Open, buffer backlog extendido y BBR.',
    effect: 'Reduce el ping en juegos multijugador y acelera la apertura de sockets TCP.'
  },
  {
    id: 'net_shizuku',
    title: 'Throttle de escaneo WiFi (Shizuku)',
    command: 'settings put global wifi_scan_throttle_enabled 1',
    requiresRoot: false,
    category: 'network',
    description: 'Evita que escaneos WiFi continuos provoquen microcortes de conexión o latencia de red.',
    effect: 'Estabilidad de ping durante sesiones de juego por WiFi.'
  },
  {
    id: 'touch_boost',
    title: 'Boost Táctil y Tasa de Muestreo (300Hz)',
    command: 'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w "$f" ] && echo 1 > "$f"; done; true',
    requiresRoot: true,
    category: 'touch',
    description: 'Desactiva filtros de jitter, eleva el despacho de eventos de WindowManager a 300/seg y reduce touch slop a 2px.',
    effect: 'Respuesta táctil instantánea sin retraso de arrastre ni deadzones.'
  }
];

export const getGovernorCommand = (profile: CpuProfile): string => {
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
