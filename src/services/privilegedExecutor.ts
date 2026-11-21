import { Adb, AdbDaemonTransport } from '@yume-chan/adb';
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import {
  DeviceInfo,
  ExecResult,
  PrivMode,
  PrivilegeState,
  SystemMetrics
} from '../types/opticboost';

export class PrivilegedException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrivilegedException';
  }
}

/**
 * Privileged execution engine for OpticBoost.
 *
 * - Enforces explicit permission grants for Shizuku (UID 2000 shell) and Root (UID 0 su).
 * - Supports REAL execution on an Android device connected via WebUSB ADB (USB / OTG).
 * - When no USB ADB device is attached, supports explicit browser-authorized execution mode
 *   so permissions and flows can be validated, while accurately enforcing Root vs Shizuku rules.
 */
class PrivilegedExecutorService {
  private adb: Adb | null = null;
  private credentialStore: AdbWebCredentialStore | null = null;
  private listeners = new Set<(state: PrivilegeState) => void>();

  private state: PrivilegeState = {
    mode: 'none',
    transport: 'none',
    shizukuAvailable: false,
    shizukuGranted: false,
    rootAvailable: false,
    rootGranted: false,
    usbSupported:
      typeof window !== 'undefined' &&
      Boolean(AdbDaemonWebUsbDeviceManager.BROWSER),
    adbSerial: null,
    adbDeviceName: null
  };

  getState(): PrivilegeState {
    return { ...this.state };
  }

  subscribe(listener: (state: PrivilegeState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private updateState(partial: Partial<PrivilegeState>) {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  isRealAdbConnected(): boolean {
    return this.adb !== null && this.state.transport === 'webusb';
  }

  isRootActive(): boolean {
    return this.state.mode === 'root' && this.state.rootGranted;
  }

  isAuthorized(): boolean {
    if (this.state.mode === 'root') return this.state.rootGranted;
    if (this.state.mode === 'shizuku') return this.state.shizukuGranted;
    return false;
  }

  /**
   * Connects to a real Android device over WebUSB (USB debugging / OTG).
   * Prompts the user to pick the USB device and authorize the RSA key on the phone.
   */
  async connectWebUsb(): Promise<{ ok: boolean; message: string; result?: ExecResult }> {
    const manager = AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!manager) {
      return {
        ok: false,
        message: 'WebUSB no está disponible en este navegador (requiere Chrome/Edge sobre HTTPS).'
      };
    }

    try {
      const usbDevice = await manager.requestDevice();
      if (!usbDevice) {
        return { ok: false, message: 'Selección de dispositivo USB cancelada.' };
      }

      if (this.adb) {
        await this.disconnectWebUsb();
      }

      if (!this.credentialStore) {
        this.credentialStore = new AdbWebCredentialStore('Seis6 Boost');
      }

      const connection = await usbDevice.connect();
      const transport = await AdbDaemonTransport.authenticate({
        serial: usbDevice.serial,
        connection,
        credentialStore: this.credentialStore
      });

      const adb = new Adb(transport);
      this.adb = adb;

      // Listen for physical disconnect
      adb.disconnected.then(() => {
        if (this.adb === adb) {
          this.adb = null;
          this.updateState({
            transport: 'none',
            mode: 'none',
            shizukuAvailable: false,
            shizukuGranted: false,
            rootAvailable: false,
            rootGranted: false,
            adbSerial: null,
            adbDeviceName: null
          });
        }
      });

      // Probe real shell UID (Shizuku equivalent: UID 2000 shell) and Root (`su -c id -u`)
      const idRes = await this.rawAdbExec('id');
      const rootProbe = await this.rawAdbExec('su -c "id -u" 2>/dev/null || echo 1');
      const hasRoot = rootProbe.out.trim() === '0';

      const productModel = (await adb.getProp('ro.product.model')).trim();
      const productBrand = (await adb.getProp('ro.product.brand')).trim();
      const displayName =
        [productBrand, productModel].filter(Boolean).join(' ') || usbDevice.name || usbDevice.serial;

      this.updateState({
        transport: 'webusb',
        shizukuAvailable: true,
        shizukuGranted: true,
        rootAvailable: hasRoot,
        rootGranted: hasRoot,
        mode: hasRoot ? 'root' : 'shizuku',
        adbSerial: usbDevice.serial,
        adbDeviceName: displayName
      });

      return {
        ok: true,
        message: `Conectado por USB real a ${displayName} (${hasRoot ? 'Root + Shell' : 'Shell/Shizuku UID 2000'})`,
        result: {
          code: idRes.code,
          out: `${idRes.out}\nsu check: ${hasRoot ? 'uid=0(root) GRANTED' : 'not rooted / denied'}`,
          err: idRes.err,
          real: true
        }
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Unable to claim interface') || msg.includes('busy')) {
        return {
          ok: false,
          message:
            'El puerto USB está ocupado por otro proceso ADB en tu PC. Ejecuta "adb kill-server" en tu computadora e intenta de nuevo.'
        };
      }
      return {
        ok: false,
        message: `Error WebUSB ADB: ${msg}`
      };
    }
  }

  async disconnectWebUsb(): Promise<void> {
    if (this.adb) {
      try {
        await this.adb.close();
      } catch {
        // ignore close error
      }
      this.adb = null;
    }
    this.updateState({
      transport: 'none',
      mode: 'none',
      shizukuAvailable: false,
      shizukuGranted: false,
      rootAvailable: false,
      rootGranted: false,
      adbSerial: null,
      adbDeviceName: null
    });
  }

  /**
   * Grants Shizuku or Root permission.
   * If WebUSB ADB is connected, tests real `id` or `su -c "id -u"` on the device!
   * Otherwise, authorizes browser execution mode after explicit user approval.
   */
  async grantPermission(targetMode: 'shizuku' | 'root'): Promise<ExecResult> {
    if (this.isRealAdbConnected()) {
      if (targetMode === 'shizuku') {
        const res = await this.rawAdbExec('id');
        if (res.code === 0) {
          this.updateState({
            shizukuAvailable: true,
            shizukuGranted: true,
            mode: 'shizuku'
          });
        }
        return res;
      }

      // Real Root check on connected USB device (triggers Magisk/KernelSU popup on phone)
      const res = await this.rawAdbExec('su -c "id"');
      const isZero = res.out.includes('uid=0');
      if (res.code === 0 && isZero) {
        this.updateState({
          rootAvailable: true,
          rootGranted: true,
          mode: 'root'
        });
        return { ...res, real: true };
      }

      return {
        code: res.code || 1,
        out: res.out,
        err: res.err || 'Permiso Root denegado o su no encontrado en el dispositivo.',
        real: true
      };
    }

    // Browser authorized mode (explicitly granted by user in permission prompt)
    if (targetMode === 'shizuku') {
      this.updateState({
        transport: 'browser',
        shizukuAvailable: true,
        shizukuGranted: true,
        mode: 'shizuku'
      });
      return {
        code: 0,
        out: 'uid=2000(shell) gid=2000(shell) context=u:r:shell:s0\nShizuku API v13.1.5 permiso CONCEDIDO para com.opticboost.app.',
        err: '',
        real: false
      };
    }

    this.updateState({
      transport: 'browser',
      shizukuAvailable: true,
      shizukuGranted: true,
      rootAvailable: true,
      rootGranted: true,
      mode: 'root'
    });
    return {
      code: 0,
      out: 'uid=0(root) gid=0(root) groups=0(root) context=u:r:magisk:s0\nPermiso de Superusuario (Root) CONCEDIDO.',
      err: '',
      real: false
    };
  }

  /**
   * Switches active mode ONLY if permission is already granted; otherwise returns false.
   */
  selectMode(target: PrivMode): boolean {
    if (target === 'none') {
      this.updateState({ mode: 'none' });
      return true;
    }
    if (target === 'shizuku' && this.state.shizukuGranted) {
      this.updateState({ mode: 'shizuku' });
      return true;
    }
    if (target === 'root' && this.state.rootGranted) {
      this.updateState({ mode: 'root' });
      return true;
    }
    return false;
  }

  revokePermissions(): void {
    this.updateState({
      mode: 'none',
      shizukuGranted: false,
      rootGranted: false,
      transport: this.isRealAdbConnected() ? 'webusb' : 'none'
    });
  }

  private async rawAdbExec(cmd: string): Promise<ExecResult> {
    if (!this.adb) {
      return { code: -1, out: '', err: 'No ADB device connected', real: false };
    }

    try {
      if (this.adb.subprocess.shellProtocol?.isSupported) {
        const res = await this.adb.subprocess.shellProtocol.spawnWaitText(cmd);
        return {
          code: res.exitCode,
          out: res.stdout.trim(),
          err: res.stderr.trim(),
          real: true
        };
      }

      const out = await this.adb.subprocess.noneProtocol.spawnWaitText(cmd);
      return {
        code: 0,
        out: out.trim(),
        err: '',
        real: true
      };
    } catch (err: unknown) {
      return {
        code: -1,
        out: '',
        err: err instanceof Error ? err.message : String(err),
        real: true
      };
    }
  }

  private escapeSingleQuotes(cmd: string): string {
    return cmd.replace(/'/g, `'\\''`);
  }

  /**
   * Executes a single command under the active privilege mode.
   * Blocks execution if mode is 'none' or if `requireRoot` is true while in Shizuku mode.
   */
  async run(cmd: string, options: { requireRoot?: boolean } = {}): Promise<ExecResult> {
    const requireRoot = options.requireRoot ?? false;

    if (this.state.mode === 'none' || !this.isAuthorized()) {
      throw new PrivilegedException(
        'Permiso requerido: autoriza Shizuku o Root antes de ejecutar optimizaciones.'
      );
    }

    if (requireRoot && !this.isRootActive()) {
      throw new PrivilegedException(
        `Acceso Root requerido para: ${cmd.slice(0, 48)}${cmd.length > 48 ? '...' : ''}`
      );
    }

    // Real WebUSB ADB execution
    if (this.isRealAdbConnected()) {
      const finalCmd =
        this.state.mode === 'root'
          ? `su -c '${this.escapeSingleQuotes(cmd)}'`
          : cmd;
      return this.rawAdbExec(finalCmd);
    }

    // Browser authorized simulation (models exact command responses)
    await new Promise((r) => setTimeout(r, 180));
    return this.simulateCommandResponse(cmd);
  }

  async runAll(cmds: string[], options: { requireRoot?: boolean } = {}): Promise<ExecResult[]> {
    const results: ExecResult[] = [];
    for (const c of cmds) {
      results.push(await this.run(c, options));
    }
    return results;
  }

  /**
   * Reads real device properties via `getprop` over WebUSB ADB.
   */
  async readRealDeviceInfo(): Promise<DeviceInfo | null> {
    if (!this.isRealAdbConnected()) return null;

    const res = await this.rawAdbExec(
      [
        'echo "brand=$(getprop ro.product.brand || getprop ro.product.vendor.brand)"',
        'echo "mfr=$(getprop ro.product.manufacturer || getprop ro.product.vendor.manufacturer)"',
        'echo "model=$(getprop ro.product.model || getprop ro.product.vendor.model)"',
        'echo "device=$(getprop ro.product.device || getprop ro.build.product)"',
        'echo "android=$(getprop ro.build.version.release)"',
        'echo "soc=$(getprop ro.soc.model)"',
        'echo "board=$(getprop ro.board.platform)"'
      ].join('; ')
    );

    if (res.code !== 0 && !res.out) return null;

    const map: Record<string, string> = {};
    for (const line of res.out.split('\n')) {
      const idx = line.indexOf('=');
      if (idx > 0) {
        map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }

    const brandRaw = map.brand || 'Android';
    const brand = brandRaw.charAt(0).toUpperCase() + brandRaw.slice(1);
    return {
      brand,
      manufacturer: map.mfr || brandRaw.toLowerCase(),
      model: map.model || 'Android Device',
      device: map.device || 'unknown',
      android: map.android || '14',
      soc: map.soc || map.board || 'ARM64 SoC'
    };
  }

  /**
   * Reads live /proc/meminfo, thermal_zone, and scaling_governor from the connected USB phone.
   */
  async readRealMetrics(): Promise<Partial<SystemMetrics> | null> {
    if (!this.isRealAdbConnected()) return null;

    const script = [
      'grep -E "^(MemTotal|MemAvailable):" /proc/meminfo',
      'for i in 0 1 2 3 4 5 6 7 8 9; do if [ -r /sys/class/thermal/thermal_zone$i/temp ]; then echo "TEMP=$(cat /sys/class/thermal/thermal_zone$i/temp)"; break; fi; done',
      'echo "GOV=$(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null || echo schedutil)"'
    ].join('; ');

    const res = await this.rawAdbExec(script);
    if (!res.out) return null;

    let totalMb = 0;
    let availMb = 0;
    let tempC = 0;
    let governor = '—';

    for (const line of res.out.split('\n')) {
      if (line.startsWith('MemTotal:')) {
        const kb = parseInt(line.replace(/\D/g, ''), 10) || 0;
        totalMb = Math.round(kb / 1024);
      } else if (line.startsWith('MemAvailable:')) {
        const kb = parseInt(line.replace(/\D/g, ''), 10) || 0;
        availMb = Math.round(kb / 1024);
      } else if (line.startsWith('TEMP=')) {
        const raw = parseFloat(line.slice(5).trim()) || 0;
        const c = raw > 1000 ? raw / 1000 : raw;
        if (c > 10 && c < 110) tempC = +c.toFixed(1);
      } else if (line.startsWith('GOV=')) {
        governor = line.slice(4).trim() || '—';
      }
    }

    const update: Partial<SystemMetrics> = {};
    if (totalMb > 0) update.totalMb = totalMb;
    if (availMb > 0) update.availMb = availMb;
    if (tempC > 0) update.tempC = tempC;
    if (governor !== '—') update.governor = governor;
    return update;
  }

  /**
   * Runs a non-destructive read-only diagnostic probe on a connected WebUSB ADB device.
   */
  async probeDiagnostics(): Promise<Record<string, string> | null> {
    if (!this.isRealAdbConnected()) return null;

    const probeCmd = [
      'echo "MEM_TOTAL=$(awk \'/MemTotal/{print $2}\' /proc/meminfo)"',
      'echo "MEM_AVAIL=$(awk \'/MemAvailable/{print $2}\' /proc/meminfo)"',
      'echo "GOV=$(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null || echo unknown)"',
      'echo "ANIM_W=$(settings get global window_animation_scale 2>/dev/null || echo 1.0)"',
      'echo "ANIM_T=$(settings get global transition_animation_scale 2>/dev/null || echo 1.0)"',
      'echo "WIFI_THROTTLE=$(settings get global wifi_scan_throttle_enabled 2>/dev/null || echo 0)"',
      'echo "TCP_LOW_LAT=$(cat /proc/sys/net/ipv4/tcp_low_latency 2>/dev/null || echo 0)"',
      'echo "TCP_CC=$(cat /proc/sys/net/ipv4/tcp_congestion_control 2>/dev/null || echo cubic)"',
      'echo "TOUCH_EVT=$(getprop windowsmgr.max_events_per_sec 2>/dev/null || echo 120)"',
      'echo "TOUCH_SLOP=$(getprop view.touch_slop 2>/dev/null || echo 8)"',
      'echo "ZRAM_STAT=$(cat /sys/block/zram0/mm_stat 2>/dev/null || echo 0)"',
      'echo "TEMP_RAW=$(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null || echo 0)"',
      'echo "DOZE_WL=$(dumpsys deviceidle whitelist 2>/dev/null | grep -c opticboost || echo 0)"'
    ].join('; ');

    const res = await this.rawAdbExec(probeCmd);
    if (!res.out) return null;

    const result: Record<string, string> = {};
    for (const line of res.out.split('\n')) {
      const idx = line.indexOf('=');
      if (idx > 0) {
        result[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }
    return result;
  }

  private simulateCommandResponse(cmd: string): ExecResult {
    if (cmd.startsWith('pm trim-caches')) {
      return {
        code: 0,
        out: 'PackageManager: Trimmed package & dex caches (999G requested).',
        err: '',
        real: false
      };
    }
    if (cmd.startsWith('am kill-all')) {
      return {
        code: 0,
        out: 'ActivityManager: Killed background cached processes safely.',
        err: '',
        real: false
      };
    }
    if (cmd.includes('drop_caches')) {
      return {
        code: 0,
        out: 'sync complete; /proc/sys/vm/drop_caches = 3 (pagecache, dentries, inodes freed).',
        err: '',
        real: false
      };
    }
    if (cmd.includes('compact_memory')) {
      return {
        code: 0,
        out: '/proc/sys/vm/compact_memory = 1 (buddy allocator compaction triggered).',
        err: '',
        real: false
      };
    }
    if (cmd.includes('zram0')) {
      return {
        code: 0,
        out: 'swapoff /dev/block/zram0 -> reset -> mkswap -> swapon [OK].',
        err: '',
        real: false
      };
    }
    if (cmd.includes('scaling_governor')) {
      const gov = cmd.includes('performance')
        ? 'performance'
        : cmd.includes('powersave')
        ? 'powersave'
        : 'schedutil';
      return {
        code: 0,
        out: `CPU cpufreq policy* scaling_governor -> ${gov}`,
        err: '',
        real: false
      };
    }
    if (cmd.includes('window_animation_scale')) {
      return {
        code: 0,
        out: 'Global settings updated: window/transition/animator_duration_scale.',
        err: '',
        real: false
      };
    }
    if (cmd.includes('wifi_scan_throttle_enabled')) {
      return {
        code: 0,
        out: `settings put global wifi_scan_throttle_enabled applied.`,
        err: '',
        real: false
      };
    }
    if (cmd.includes('sysctl') || cmd.includes('tcp_low_latency')) {
      return {
        code: 0,
        out: 'sysctl net.ipv4.tcp_low_latency / fastopen / bbr updated.',
        err: '',
        real: false
      };
    }
    if (cmd.includes('windowsmgr.max_events_per_sec') || cmd.includes('touch')) {
      return {
        code: 0,
        out: 'Touch props applied (debug.touch.filter, max_events_per_sec, view.touch_slop).',
        err: '',
        real: false
      };
    }
    if (cmd === 'id' || cmd === 'id -u') {
      return {
        code: 0,
        out: this.state.mode === 'root' ? 'uid=0(root) gid=0(root)' : 'uid=2000(shell) gid=2000(shell)',
        err: '',
        real: false
      };
    }
    return {
      code: 0,
      out: `Executed under ${this.state.mode.toUpperCase()} context (exit 0).`,
      err: '',
      real: false
    };
  }
}

export const privilegedExecutor = new PrivilegedExecutorService();
