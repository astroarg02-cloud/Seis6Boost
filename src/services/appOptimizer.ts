import { privilegedExecutor } from './privilegedExecutor';
import { BackgroundTargetApp, LogEntry } from '../types/opticboost';

export interface PresetAppItem {
  packageName: string;
  label: string;
  category: string;
}

export const POPULAR_ANDROID_APPS: PresetAppItem[] = [
  { packageName: 'com.dts.freefireth', label: 'Free Fire', category: 'Juego' },
  { packageName: 'com.dts.freefiremax', label: 'Free Fire MAX', category: 'Juego' },
  { packageName: 'com.activision.callofduty.shooter', label: 'Call of Duty Mobile', category: 'Juego' },
  { packageName: 'com.tencent.ig', label: 'PUBG Mobile', category: 'Juego' },
  { packageName: 'com.mobile.legends', label: 'Mobile Legends', category: 'Juego' },
  { packageName: 'com.roblox.client', label: 'Roblox', category: 'Juego' },
  { packageName: 'com.whatsapp', label: 'WhatsApp', category: 'Social' },
  { packageName: 'com.instagram.android', label: 'Instagram', category: 'Social' },
  { packageName: 'com.spotify.music', label: 'Spotify', category: 'Media' },
  { packageName: 'com.google.android.youtube', label: 'YouTube', category: 'Media' }
];

export function sanitizePackageName(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._]/g, '');
}

const EXTRA_LABELS: Record<string, string> = {
  'com.zhiliaoapp.musically': 'TikTok',
  'com.ss.android.ugc.trill': 'TikTok',
  'com.discord': 'Discord',
  'org.telegram.messenger': 'Telegram',
  'com.netflix.mediaclient': 'Netflix',
  'com.facebook.katana': 'Facebook',
  'com.facebook.orca': 'Messenger',
  'com.android.chrome': 'Chrome',
  'com.twitter.android': 'X',
  'com.supercell.brawlstars': 'Brawl Stars',
  'com.supercell.clashroyale': 'Clash Royale',
  'com.miHoYo.GenshinImpact': 'Genshin Impact'
};

export function formatPackageLabel(pkg: string): string {
  const known = POPULAR_ANDROID_APPS.find((p) => p.packageName === pkg);
  if (known) return known.label;
  if (EXTRA_LABELS[pkg]) return EXTRA_LABELS[pkg];
  const parts = pkg.split('.');
  const last = parts[parts.length - 1] || pkg;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

export function buildAppOptimizationCommands(
  app: BackgroundTargetApp,
  isRoot: boolean,
  includeCompile = false
): string[] {
  const pkg = sanitizePackageName(app.packageName);
  if (!pkg) return [];

  if (app.mode === 'boost') {
    const cmds = [
      `dumpsys deviceidle whitelist +${pkg}`,
      `am set-standby-bucket ${pkg} active`,
      `cmd appops set ${pkg} RUN_IN_BACKGROUND allow`,
      `cmd appops set ${pkg} RUN_ANY_IN_BACKGROUND allow`
    ];
    if (includeCompile) {
      cmds.push(`pm compile -m speed-profile -f ${pkg}`);
    }
    if (isRoot) {
      cmds.push(
        `for p in $(pidof ${pkg} 2>/dev/null); do renice -n -5 -p "$p" 2>/dev/null; echo -100 > /proc/"$p"/oom_score_adj 2>/dev/null; done; true`
      );
    }
    return cmds;
  }

  // 'eco' mode: keeps RAM/thermal footprint controlled while preventing background stutter
  const ecoCmds = [
    `am set-standby-bucket ${pkg} working_set`,
    `cmd appops set ${pkg} RUN_ANY_IN_BACKGROUND ignore`
  ];
  if (isRoot) {
    ecoCmds.push(
      `for p in $(pidof ${pkg} 2>/dev/null); do renice -n 2 -p "$p" 2>/dev/null; done; true`
    );
  }
  return ecoCmds;
}

export async function scanInstalledThirdPartyPackages(): Promise<{
  packages: PresetAppItem[];
  fromRealDevice: boolean;
}> {
  const mode = privilegedExecutor.getState().mode;
  if (privilegedExecutor.isRealAdbConnected() && mode !== 'none') {
    const res = await privilegedExecutor.run('pm list packages -3');
    if (res.code === 0 && res.out) {
      const parsed = res.out
        .split('\n')
        .map((line) => line.replace(/^package:/, '').trim())
        .filter((pkg) => pkg.includes('.'))
        .sort((a, b) => a.localeCompare(b))
        .map((pkg) => ({
          packageName: pkg,
          label: formatPackageLabel(pkg),
          category: 'Instalada'
        }));
      if (parsed.length > 0) {
        return { packages: parsed, fromRealDevice: true };
      }
    }
  }
  return { packages: POPULAR_ANDROID_APPS, fromRealDevice: false };
}

export async function optimizeSingleApp(
  app: BackgroundTargetApp,
  onAddLog: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void,
  includeCompile = true
): Promise<boolean> {
  const state = privilegedExecutor.getState();
  if (state.mode === 'none') return false;

  const isRoot = state.mode === 'root';
  const cmds = buildAppOptimizationCommands(app, isRoot, includeCompile);
  let allOk = true;

  for (const cmd of cmds) {
    const needsRoot = cmd.includes('/proc/') || cmd.includes('renice');
    const res = await privilegedExecutor.run(cmd, { requireRoot: needsRoot });
    onAddLog({
      command: `[App 2º Plano · ${app.label}] ${cmd}`,
      output: res.out || res.err || 'Optimización por app aplicada ✓',
      isError: res.code !== 0,
      exitCode: res.code,
      mode: state.mode,
      realExecution: res.real
    });
    if (res.code !== 0) allOk = false;
  }
  return allOk;
}
