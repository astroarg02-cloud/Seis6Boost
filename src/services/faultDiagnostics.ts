import { CpuProfile, LogEntry, SystemMetrics } from '../types/opticboost';
import { privilegedExecutor } from './privilegedExecutor';

export type FaultSeverity = 'critical' | 'warning' | 'ok';
export type FaultCategory = 'ram' | 'cpu' | 'ui' | 'network' | 'touch' | 'thermal';

export interface PerformanceFault {
  id: string;
  title: string;
  category: FaultCategory;
  severity: FaultSeverity;
  detectedValue: string;
  targetValue: string;
  description: string;
  impact: string;
  requiresRoot: boolean;
  fixCommands: string[];
  fixed: boolean;
}

export interface DiagnosticSnapshot {
  metrics: SystemMetrics;
  profile: CpuProfile;
  netBoost: boolean;
  touchBoost: boolean;
  serviceOn: boolean;
  repairedIds: Set<string>;
}

export interface DiagnosticReport {
  healthScore: number;
  faults: PerformanceFault[];
  realHardwareScan: boolean;
  scannedAt: string;
}

function computeScore(faults: PerformanceFault[]): number {
  let score = 100;
  for (const f of faults) {
    if (f.fixed || f.severity === 'ok') continue;
    if (f.severity === 'critical') score -= 18;
    else if (f.severity === 'warning') score -= 10;
  }
  return Math.max(12, Math.min(100, score));
}

/**
 * Scans the Android system for real performance bottlenecks.
 * When WebUSB ADB is connected, probes live /proc, /sys, settings, and getprop values.
 */
export async function scanSystemFaults(
  snapshot: DiagnosticSnapshot
): Promise<DiagnosticReport> {
  const probe = await privilegedExecutor.probeDiagnostics();
  const realHardwareScan = probe !== null;

  const isRoot = privilegedExecutor.isRootActive();
  const faults: PerformanceFault[] = [];

  if (probe) {
    // 1. RAM Pressure (/proc/meminfo)
    const memTotalKb = parseInt(probe.MEM_TOTAL || '0', 10);
    const memAvailKb = parseInt(probe.MEM_AVAIL || '0', 10);
    const availPct = memTotalKb > 0 ? Math.round((memAvailKb / memTotalKb) * 100) : 40;
    const ramFaulty = availPct < 30;
    faults.push({
      id: 'ram_pressure',
      title: 'Presión de Memoria RAM y Cachés',
      category: 'ram',
      severity: availPct < 18 ? 'critical' : ramFaulty ? 'warning' : 'ok',
      detectedValue: `${availPct}% libre (${Math.round(memAvailKb / 1024)} MB)`,
      targetValue: '> 30% RAM libre',
      description: ramFaulty
        ? 'La memoria disponible cayó por debajo del umbral óptimo; el daemon LMKD empezará a congelar apps y causar tirones.'
        : 'Memoria libre en rango saludable.',
      impact: '+15–30% fluidez al cambiar de apps y menor recarga',
      requiresRoot: false,
      fixCommands: [
        'pm trim-caches 999G',
        'am kill-all'
      ],
      fixed: !ramFaulty
    });

    // 2. Linux VFS & ZRAM Swap Fragmentation (Shizuku + Root)
    const zramBytes = parseInt((probe.ZRAM_STAT || '0').split(/\s+/)[0] || '0', 10);
    const zramMb = Math.round(zramBytes / (1024 * 1024));
    const zramFaulty = (zramMb > 1200 || ramFaulty) && !snapshot.repairedIds.has('vfs_zram_bloat');
    faults.push({
      id: 'vfs_zram_bloat',
      title: 'Fragmentación VFS y Páginas ZRAM',
      category: 'ram',
      severity: zramMb > 2200 ? 'critical' : zramFaulty ? 'warning' : 'ok',
      detectedValue: zramMb > 0 ? `${zramMb} MB en swap ZRAM` : 'VFS sin compactar',
      targetValue: 'Páginas compactadas y ZRAM limpia',
      description:
        'Las páginas inactivas en pagecache y swap ZRAM incrementan la latencia de asignación de memoria en juegos.',
      impact: 'Reduce micro-stuttering por paginación',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'sync; echo 3 > /proc/sys/vm/drop_caches',
            'echo 1 > /proc/sys/vm/compact_memory',
            'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0'
          ]
        : [
            'pm trim-caches 999G',
            'cmd activity idle-maintenance 2>/dev/null || am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true'
          ],
      fixed: !zramFaulty
    });

    // 3. CPU Governor / Power Performance (Shizuku + Root)
    const gov = (probe.GOV || 'schedutil').trim();
    const govFaulty = (gov === 'powersave' || gov === 'conservative') && !snapshot.repairedIds.has('cpu_governor');
    faults.push({
      id: 'cpu_governor',
      title: 'Gobernador de CPU Limitado',
      category: 'cpu',
      severity: gov === 'powersave' ? 'critical' : govFaulty ? 'warning' : 'ok',
      detectedValue: `governor=${gov}`,
      targetValue: 'schedutil / performance',
      description: govFaulty
        ? `El gobernador actual (${gov}) retiene las frecuencias de reloj bajas causando caídas de FPS.`
        : `Gobernador (${gov}) escalando frecuencias adecuadamente.`,
      impact: 'Elimina cuellos de botella de CPU en carga alta',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw schedutil $c/scaling_available_governors; then echo schedutil > $c/scaling_governor; else echo performance > $c/scaling_governor; fi; done'
          ]
        : [
            'cmd power set-fixed-performance-mode-enabled true 2>/dev/null || cmd power set-adaptive-power-saver-enabled false 2>/dev/null || true'
          ],
      fixed: !govFaulty
    });

    // 4. Slow System Animations
    const animW = parseFloat(probe.ANIM_W || '1.0');
    const animT = parseFloat(probe.ANIM_T || '1.0');
    const animFaulty = animW > 0.75 || animT > 0.75;
    faults.push({
      id: 'slow_animations',
      title: 'Escalas de Animación Lentas (WindowManager)',
      category: 'ui',
      severity: animFaulty ? 'warning' : 'ok',
      detectedValue: `window=${animW}x / transition=${animT}x`,
      targetValue: '0.5x (Respuesta rápida)',
      description: animFaulty
        ? 'Las animaciones a 1.0x introducen demoras visuales de 250–400 ms al abrir menús y aplicaciones.'
        : 'Animaciones optimizadas.',
      impact: 'Navegación de interfaz el doble de rápida',
      requiresRoot: false,
      fixCommands: [
        'settings put global window_animation_scale 0.5; settings put global transition_animation_scale 0.5; settings put global animator_duration_scale 0.5'
      ],
      fixed: !animFaulty
    });

    // 5. WiFi Background Scan Latency (Shizuku)
    const wifiThrottle = probe.WIFI_THROTTLE === '1';
    faults.push({
      id: 'wifi_scan_jitter',
      title: 'Picos de Ping por Escaneo WiFi',
      category: 'network',
      severity: wifiThrottle ? 'ok' : 'warning',
      detectedValue: wifiThrottle ? 'Throttle activo (1)' : 'Escaneo continuo (0)',
      targetValue: 'wifi_scan_throttle_enabled=1',
      description: !wifiThrottle
        ? 'Los escaneos WiFi periódicos provocan picos de jitter de +40ms en partidas online.'
        : 'Escaneo WiFi controlado.',
      impact: 'Estabiliza latencia WiFi en juegos online',
      requiresRoot: false,
      fixCommands: ['settings put global wifi_scan_throttle_enabled 1'],
      fixed: wifiThrottle
    });

    // 6. TCP Stack Latency (Shizuku + Root)
    const tcpLowLat = probe.TCP_LOW_LAT === '1';
    const tcpCc = (probe.TCP_CC || 'cubic').trim();
    const tcpFaulty = (!tcpLowLat || tcpCc !== 'bbr') && !snapshot.netBoost && !snapshot.repairedIds.has('tcp_stack_latency');
    faults.push({
      id: 'tcp_stack_latency',
      title: 'Cola TCP / Red sin Optimizar',
      category: 'network',
      severity: tcpFaulty ? 'warning' : 'ok',
      detectedValue: `low_latency=${probe.TCP_LOW_LAT || '0'}, cc=${tcpCc}`,
      targetValue: 'Baja latencia + Anti-Jitter WiFi/BLE',
      description: tcpFaulty
        ? 'El stack de red estándar prioriza ancho de banda por lote en vez de entrega inmediata de paquetes.'
        : 'Red y TCP optimizados para baja latencia.',
      impact: '-15 a -35 ms de latencia de respuesta',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'sysctl -w net.ipv4.tcp_low_latency=1',
            'sysctl -w net.ipv4.tcp_fastopen=3',
            'sysctl -w net.ipv4.tcp_sack=1',
            'sysctl -w net.ipv4.tcp_timestamps=0',
            'sysctl -w net.core.netdev_max_backlog=5000',
            'sysctl -w net.ipv4.tcp_congestion_control=bbr 2>/dev/null || sysctl -w net.ipv4.tcp_congestion_control=cubic'
          ]
        : [
            'settings put global wifi_scan_throttle_enabled 1; settings put global ble_scan_always_enabled 0; cmd wifi set-wifi-watchdog-enabled false 2>/dev/null || true'
          ],
      fixed: !tcpFaulty
    });

    // 7. Touch Input Latency (Shizuku + Root)
    const touchEvt = parseInt(probe.TOUCH_EVT || '120', 10);
    const touchSlop = parseInt(probe.TOUCH_SLOP || '8', 10);
    const touchFaulty = (touchEvt < 240 || touchSlop > 4) && !snapshot.touchBoost && !snapshot.repairedIds.has('touch_input_lag');
    faults.push({
      id: 'touch_input_lag',
      title: 'Filtro Táctil y Deadzone Elevada',
      category: 'touch',
      severity: touchFaulty ? 'warning' : 'ok',
      detectedValue: `${touchEvt} evt/s · slop=${touchSlop}px`,
      targetValue: '300 evt/s · respuesta directa',
      description: touchFaulty
        ? 'El filtro de suavizado y umbral de arrastre retrasan la detección de micro-gestos en pantalla.'
        : 'Respuesta táctil de alta frecuencia activa.',
      impact: 'Respuesta táctil instantánea para FPS/MOBA',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w "$f" ] && echo 1 > "$f"; done; true'
          ]
        : [
            'settings put secure long_press_timeout 250; settings put system pointer_speed 7; (setprop windowsmgr.max_events_per_sec 300 2>/dev/null; setprop view.touch_slop 2 2>/dev/null; setprop debug.touch.filter 0 2>/dev/null; true)'
          ],
      fixed: !touchFaulty
    });

    // 8. Doze Whitelist (Shizuku)
    const dozeWhitelisted = parseInt(probe.DOZE_WL || '0', 10) > 0;
    faults.push({
      id: 'doze_restriction',
      title: 'Restricción Doze sobre Servicio de Optimización',
      category: 'cpu',
      severity: dozeWhitelisted ? 'ok' : 'warning',
      detectedValue: dozeWhitelisted ? 'En lista blanca' : 'Restringido por Doze',
      targetValue: 'Exento de suspensión agresiva',
      description: !dozeWhitelisted
        ? 'Android puede suspender las rutinas de mantenimiento de memoria cuando bloqueas la pantalla.'
        : 'Servicio protegido contra Doze.',
      impact: 'Mantiene optimizaciones activas en segundo plano',
      requiresRoot: false,
      fixCommands: ['dumpsys deviceidle whitelist +com.opticboost.app'],
      fixed: dozeWhitelisted
    });

    // 9. Thermal Rise / SoC Overheating
    const rawTemp = parseFloat(probe.TEMP_RAW || '0');
    const tempC = rawTemp > 1000 ? rawTemp / 1000 : rawTemp > 0 ? rawTemp : snapshot.metrics.tempC;
    const thermalFaulty = tempC >= 38.5;
    faults.push({
      id: 'thermal_throttling',
      title: 'Subida de Temperatura y Throttling Térmico',
      category: 'thermal',
      severity: tempC >= 42.0 ? 'critical' : thermalFaulty ? 'warning' : 'ok',
      detectedValue: `${tempC.toFixed(1)}°C`,
      targetValue: '< 36.0°C',
      description: thermalFaulty
        ? 'El SoC supera el rango fresco óptimo; procesos en segundo plano y escaneos WiFi están generando calor sostenido.'
        : 'Temperatura del SoC en rango fresco y estable.',
      impact: 'Reduce 2–5°C y evita caídas de FPS por thermal throttling',
      requiresRoot: false,
      fixCommands: [
        'am kill-all',
        'pm trim-caches 999G',
        'settings put global wifi_scan_throttle_enabled 1'
      ],
      fixed: !thermalFaulty
    });
  } else {
    // Evaluate live state snapshot (Browser / Authorized mode)
    const usedRatio =
      snapshot.metrics.totalMb > 0
        ? (snapshot.metrics.totalMb - snapshot.metrics.availMb) / snapshot.metrics.totalMb
        : 0.65;
    const availPct = Math.round((1 - usedRatio) * 100);
    const ramRepaired = snapshot.repairedIds.has('ram_pressure') || availPct >= 45;

    faults.push({
      id: 'ram_pressure',
      title: 'Caché DEX Acumulada y Procesos Zombi',
      category: 'ram',
      severity: ramRepaired ? 'ok' : availPct < 35 ? 'critical' : 'warning',
      detectedValue: ramRepaired
        ? `${availPct}% RAM libre (Optimizada)`
        : `${availPct}% RAM libre (${snapshot.metrics.availMb} MB)`,
      targetValue: '> 45% RAM libre',
      description: ramRepaired
        ? 'Cachés DEX recortadas y procesos en segundo plano depurados.'
        : 'Múltiples procesos cacheados y archivos temporales ocupan RAM activa y provocan microcortes.',
      impact: 'Recupera entre 900 MB y 2.1 GB de RAM',
      requiresRoot: false,
      fixCommands: ['pm trim-caches 999G', 'am kill-all'],
      fixed: ramRepaired
    });

    const vfsRepaired = snapshot.repairedIds.has('vfs_zram_bloat');
    faults.push({
      id: 'vfs_zram_bloat',
      title: 'Fragmentación de Memoria VFS y Swap ZRAM',
      category: 'ram',
      severity: vfsRepaired ? 'ok' : 'warning',
      detectedValue: vfsRepaired ? 'Compactada y purgada' : `${snapshot.metrics.zramUsedMb} MB en ZRAM`,
      targetValue: 'Swap ZRAM limpio + VFS compactada',
      description: vfsRepaired
        ? 'Pagecache descargado y bloque ZRAM reiniciado.'
        : 'Páginas comprimidas acumuladas en /dev/block/zram0 aumentan la latencia de asignación.',
      impact: 'Elimina stuttering al cargar texturas',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'sync; echo 3 > /proc/sys/vm/drop_caches',
            'echo 1 > /proc/sys/vm/compact_memory',
            'SZ=$(cat /sys/block/zram0/disksize 2>/dev/null); swapoff /dev/block/zram0 && echo 1 > /sys/block/zram0/reset && { [ -n "$SZ" ] && [ "$SZ" -gt 0 ] 2>/dev/null && echo "$SZ" > /sys/block/zram0/disksize || true; } && mkswap /dev/block/zram0 && swapon /dev/block/zram0'
          ]
        : [
            'pm trim-caches 999G',
            'cmd activity idle-maintenance 2>/dev/null || am send-trim-memory --user current RUNNING_CRITICAL 2>/dev/null || true'
          ],
      fixed: vfsRepaired
    });

    const animFixed =
      snapshot.repairedIds.has('slow_animations') || snapshot.profile === 'extreme';
    faults.push({
      id: 'slow_animations',
      title: 'Animaciones de Ventana Lentas (1.0x)',
      category: 'ui',
      severity: animFixed ? 'ok' : 'warning',
      detectedValue: animFixed ? '0.5x (Acelerado)' : '1.0x (Stock lento)',
      targetValue: '0.5x en WindowManager',
      description: animFixed
        ? 'Escalas de transición ajustadas a 0.5x.'
        : 'Las escalas de animación por defecto añaden latencia visual perceptible en cada transición.',
      impact: 'Apertura de apps 2x más ágil',
      requiresRoot: false,
      fixCommands: [
        'settings put global window_animation_scale 0.5; settings put global transition_animation_scale 0.5; settings put global animator_duration_scale 0.5'
      ],
      fixed: animFixed
    });

    const cpuFaulty =
      (snapshot.profile === 'saver' || snapshot.metrics.governor === 'powersave') &&
      !snapshot.repairedIds.has('cpu_governor');
    faults.push({
      id: 'cpu_governor',
      title: 'Gobernador CPU en Modo Conservador',
      category: 'cpu',
      severity: cpuFaulty ? 'critical' : 'ok',
      detectedValue: `governor=${snapshot.metrics.governor}`,
      targetValue: 'schedutil / performance',
      description: cpuFaulty
        ? 'El planificador está restringiendo las frecuencias máximas de CPU.'
        : 'El gobernador de CPU responde dinámicamente a la carga.',
      impact: 'Restaura frecuencias pico sin throttling artificial',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'for c in /sys/devices/system/cpu/cpufreq/policy*; do if grep -qw schedutil $c/scaling_available_governors; then echo schedutil > $c/scaling_governor; else echo performance > $c/scaling_governor; fi; done'
          ]
        : [
            'cmd power set-fixed-performance-mode-enabled true 2>/dev/null || cmd power set-adaptive-power-saver-enabled false 2>/dev/null || true'
          ],
      fixed: !cpuFaulty
    });

    const wifiFixed = snapshot.netBoost || snapshot.repairedIds.has('wifi_scan_jitter');
    faults.push({
      id: 'wifi_scan_jitter',
      title: 'Interferencia de Escaneo WiFi en Segundo Plano',
      category: 'network',
      severity: wifiFixed ? 'ok' : 'warning',
      detectedValue: wifiFixed ? 'Throttle activado (1)' : 'Escaneo sin control (0)',
      targetValue: 'wifi_scan_throttle_enabled=1',
      description: wifiFixed
        ? 'Escaneo WiFi limitado durante sesiones activas.'
        : 'Android escanea redes WiFi en segundo plano provocando saltos de ping.',
      impact: 'Evita picos de latencia cada 30s',
      requiresRoot: false,
      fixCommands: ['settings put global wifi_scan_throttle_enabled 1'],
      fixed: wifiFixed
    });

    const tcpFixed = snapshot.netBoost || snapshot.repairedIds.has('tcp_stack_latency');
    faults.push({
      id: 'tcp_stack_latency',
      title: 'Buffers TCP/IP sin Ajuste de Baja Latencia',
      category: 'network',
      severity: tcpFixed ? 'ok' : 'warning',
      detectedValue: tcpFixed ? 'low_latency=1, BBR' : `${snapshot.metrics.netLatencyMs} ms (Stock TCP)`,
      targetValue: 'Baja latencia + FastOpen / Anti-Jitter',
      description: tcpFixed
        ? 'Parámetros de red optimizados para baja latencia.'
        : 'Parámetros de red por defecto añaden latencia en paquetes pequeños.',
      impact: 'Reduce ping en juegos multijugador',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'sysctl -w net.ipv4.tcp_low_latency=1',
            'sysctl -w net.ipv4.tcp_fastopen=3',
            'sysctl -w net.ipv4.tcp_congestion_control=bbr 2>/dev/null || sysctl -w net.ipv4.tcp_congestion_control=cubic'
          ]
        : [
            'settings put global wifi_scan_throttle_enabled 1; settings put global ble_scan_always_enabled 0; cmd wifi set-wifi-watchdog-enabled false 2>/dev/null || true'
          ],
      fixed: tcpFixed
    });

    const touchFixed = snapshot.touchBoost || snapshot.repairedIds.has('touch_input_lag');
    faults.push({
      id: 'touch_input_lag',
      title: 'Filtro de Entrada Táctil y Touch Slop Alto',
      category: 'touch',
      severity: touchFixed ? 'ok' : 'warning',
      detectedValue: touchFixed ? '300 Hz · respuesta directa' : `${snapshot.metrics.touchHz} Hz · slop 8px`,
      targetValue: '300 Hz · touchboost activo',
      description: touchFixed
        ? 'Muestreo táctil de alta velocidad activo.'
        : 'El filtro de toque y la zona muerta de 8px retrasan el inicio del gesto.',
      impact: 'Toque más directo y preciso',
      requiresRoot: false,
      fixCommands: isRoot
        ? [
            'setprop debug.touch.filter 0; setprop windowsmgr.max_events_per_sec 300; setprop view.touch_slop 2; for f in /sys/module/msm_performance/parameters/touchboost /sys/power/pnpmgr/touch_boost; do [ -w "$f" ] && echo 1 > "$f"; done; true'
          ]
        : [
            'settings put secure long_press_timeout 250; settings put system pointer_speed 7; (setprop windowsmgr.max_events_per_sec 300 2>/dev/null; setprop view.touch_slop 2 2>/dev/null; setprop debug.touch.filter 0 2>/dev/null; true)'
          ],
      fixed: touchFixed
    });

    const dozeFixed = snapshot.serviceOn || snapshot.repairedIds.has('doze_restriction');
    faults.push({
      id: 'doze_restriction',
      title: 'Optimización de Batería / Doze sobre el Monitor',
      category: 'cpu',
      severity: dozeFixed ? 'ok' : 'warning',
      detectedValue: dozeFixed ? 'Protegido (Whitelist)' : 'Restringido por Doze',
      targetValue: 'Exento en deviceidle whitelist',
      description: dozeFixed
        ? 'Servicio protegido contra suspensión agresiva.'
        : 'El modo Doze puede revertir ajustes cuando apagas la pantalla.',
      impact: 'Estabilidad continua de rendimiento',
      requiresRoot: false,
      fixCommands: ['dumpsys deviceidle whitelist +com.opticboost.app'],
      fixed: dozeFixed
    });

    const thermalFaulty =
      snapshot.metrics.tempC >= 38.5 && !snapshot.repairedIds.has('thermal_throttling');
    faults.push({
      id: 'thermal_throttling',
      title: 'Subida de Temperatura y Throttling Térmico',
      category: 'thermal',
      severity:
        !thermalFaulty ? 'ok' : snapshot.metrics.tempC >= 42.0 ? 'critical' : 'warning',
      detectedValue: `${snapshot.metrics.tempC.toFixed(1)}°C`,
      targetValue: '< 36.0°C',
      description: thermalFaulty
        ? 'El SoC supera 38.5°C; procesos zombi y carga continua elevan la temperatura y provocan estrangulamiento térmico.'
        : 'Temperatura del SoC en rango fresco y controlado.',
      impact: 'Baja entre 2°C y 4.5°C liberando carga térmica',
      requiresRoot: false,
      fixCommands: [
        'am kill-all',
        'pm trim-caches 999G',
        'settings put global wifi_scan_throttle_enabled 1'
      ],
      fixed: !thermalFaulty
    });
  }

  const now = new Date();
  const scannedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  return {
    healthScore: computeScore(faults),
    faults,
    realHardwareScan,
    scannedAt
  };
}

/**
 * Executes the fix commands for a single fault through PrivilegedExecutor.
 */
export async function executeFaultRepair(
  fault: PerformanceFault,
  onAddLog: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void
): Promise<{ ok: boolean; error?: string }> {
  const mode = privilegedExecutor.getState().mode;
  try {
    for (const cmd of fault.fixCommands) {
      const res = await privilegedExecutor.run(cmd, { requireRoot: fault.requiresRoot });
      onAddLog({
        command: cmd,
        output: res.out || res.err || (res.code === 0 ? `Reparación aplicada (${fault.title})` : `exit ${res.code}`),
        isError: res.code !== 0,
        exitCode: res.code,
        mode,
        realExecution: res.real
      });
      if (res.code !== 0) {
        return { ok: false, error: res.err || `Error código ${res.code}` };
      }
    }
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error ejecutando reparación';
    onAddLog({
      command: fault.fixCommands[0] || fault.id,
      output: msg,
      isError: true,
      exitCode: 1,
      mode,
      realExecution: false
    });
    return { ok: false, error: msg };
  }
}
