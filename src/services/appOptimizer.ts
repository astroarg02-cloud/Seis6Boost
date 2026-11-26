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
  'com.miHoYo.GenshinImpact': 'Genshin Impact',
  'com.mojang.minecraftpe': 'Minecraft',
  'com.epicgames.fortnite': 'Fortnite',
  'com.netease.newspike': 'Blood Strike',
  'com.lemon.lvoverseas': 'CapCut',
  'tv.twitch.android.app': 'Twitch',
  'com.riotgames.league.wildrift': 'Wild Rift',
  'com.supercell.clashofclans': 'Clash of Clans',
  'com.kiloo.subwaysurf': 'Subway Surfers',
  'com.kitkagames.fallbuddies': 'Stumble Guys',
  'com.ea.gp.fifamobile': 'EA FC Mobile',
  'jp.konami.pesam': 'eFootball',
  'com.google.android.apps.maps': 'Google Maps',
  'com.snapchat.android': 'Snapchat'
};

const APP_ALIAS_CATALOG: Array<{ aliases: string[]; packageName: string; label: string }> = [
  ...POPULAR_ANDROID_APPS.map((p) => ({
    aliases: [p.label.toLowerCase(), p.packageName.toLowerCase()],
    packageName: p.packageName,
    label: p.label
  })),
  { aliases: ['cod', 'cod mobile', 'call of duty', 'cal of duti', 'warzone'], packageName: 'com.activision.callofduty.shooter', label: 'Call of Duty Mobile' },
  { aliases: ['pubg', 'pubg mobile', 'pabgi', 'pubyi', 'pugb'], packageName: 'com.tencent.ig', label: 'PUBG Mobile' },
  { aliases: ['free fire', 'fri fayer', 'frifayer', 'fri fire', 'free faya'], packageName: 'com.dts.freefireth', label: 'Free Fire' },
  { aliases: ['free fire max', 'fri fayer max'], packageName: 'com.dts.freefiremax', label: 'Free Fire MAX' },
  { aliases: ['whatsapp', 'wasap', 'guatsap', 'watsap', 'whatsap'], packageName: 'com.whatsapp', label: 'WhatsApp' },
  { aliases: ['youtube', 'yutu', 'yutub', 'yotube'], packageName: 'com.google.android.youtube', label: 'YouTube' },
  { aliases: ['spotify', 'espotifai', 'spotifai'], packageName: 'com.spotify.music', label: 'Spotify' },
  { aliases: ['instagram', 'insta', 'istagram'], packageName: 'com.instagram.android', label: 'Instagram' },
  { aliases: ['roblox', 'roblocks', 'roblos'], packageName: 'com.roblox.client', label: 'Roblox' },
  { aliases: ['tiktok', 'tik tok', 'tiktoc'], packageName: 'com.zhiliaoapp.musically', label: 'TikTok' },
  { aliases: ['discord', 'discor'], packageName: 'com.discord', label: 'Discord' },
  { aliases: ['telegram', 'telegam'], packageName: 'org.telegram.messenger', label: 'Telegram' },
  { aliases: ['netflix', 'netflis'], packageName: 'com.netflix.mediaclient', label: 'Netflix' },
  { aliases: ['facebook', 'fb', 'feisbuk', 'feis'], packageName: 'com.facebook.katana', label: 'Facebook' },
  { aliases: ['messenger', 'mesenger'], packageName: 'com.facebook.orca', label: 'Messenger' },
  { aliases: ['chrome', 'google chrome', 'crom'], packageName: 'com.android.chrome', label: 'Chrome' },
  { aliases: ['twitter', 'x', 'tuiter'], packageName: 'com.twitter.android', label: 'X' },
  { aliases: ['brawl stars', 'brawl', 'brol estars'], packageName: 'com.supercell.brawlstars', label: 'Brawl Stars' },
  { aliases: ['clash royale', 'clas royal'], packageName: 'com.supercell.clashroyale', label: 'Clash Royale' },
  { aliases: ['clash of clans', 'clas of clans'], packageName: 'com.supercell.clashofclans', label: 'Clash of Clans' },
  { aliases: ['genshin', 'genshin impact', 'yenshin'], packageName: 'com.miHoYo.GenshinImpact', label: 'Genshin Impact' },
  { aliases: ['minecraft', 'meincraft', 'maincraf'], packageName: 'com.mojang.minecraftpe', label: 'Minecraft' },
  { aliases: ['fortnite', 'fornait', 'fortnait'], packageName: 'com.epicgames.fortnite', label: 'Fortnite' },
  { aliases: ['blood strike', 'bloodstrike', 'blud estraik'], packageName: 'com.netease.newspike', label: 'Blood Strike' },
  { aliases: ['capcut', 'cap cut', 'capcat'], packageName: 'com.lemon.lvoverseas', label: 'CapCut' },
  { aliases: ['twitch', 'tuich'], packageName: 'tv.twitch.android.app', label: 'Twitch' },
  { aliases: ['wild rift', 'lol', 'league of legends'], packageName: 'com.riotgames.league.wildrift', label: 'Wild Rift' },
  { aliases: ['subway surfers', 'sabguei'], packageName: 'com.kiloo.subwaysurf', label: 'Subway Surfers' },
  { aliases: ['stumble guys', 'estambol gais'], packageName: 'com.kitkagames.fallbuddies', label: 'Stumble Guys' },
  { aliases: ['fifa', 'ea fc', 'fc mobile'], packageName: 'com.ea.gp.fifamobile', label: 'EA FC Mobile' },
  { aliases: ['efootball', 'pes'], packageName: 'jp.konami.pesam', label: 'eFootball' },
  { aliases: ['google maps', 'maps', 'mapas'], packageName: 'com.google.android.apps.maps', label: 'Google Maps' },
  { aliases: ['snapchat', 'esnapchat'], packageName: 'com.snapchat.android', label: 'Snapchat' }
];

function normalizePhoneticText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ph/g, 'f')
    .replace(/qu/g, 'k')
    .replace(/sh/g, 'ch')
    .replace(/[^a-z0-9]/g, '');
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function resolveAndroidPackage(
  appName: string,
  explicitPackage?: string
): { packageName: string; label: string } {
  const cleanExplicit = explicitPackage ? sanitizePackageName(explicitPackage) : '';
  if (cleanExplicit && cleanExplicit.includes('.')) {
    return {
      packageName: cleanExplicit,
      label: appName.trim() || formatPackageLabel(cleanExplicit)
    };
  }

  const trimmed = appName.trim();
  const normalized = trimmed.toLowerCase();

  if (normalized.includes('.') && !normalized.includes(' ')) {
    const cleanPkg = sanitizePackageName(trimmed);
    return {
      packageName: cleanPkg,
      label: formatPackageLabel(cleanPkg)
    };
  }

  // Exact or partial alias match (longest alias match first to differentiate Free Fire vs Free Fire MAX)
  const sorted = [...APP_ALIAS_CATALOG].sort((a, b) => {
    const maxA = Math.max(...a.aliases.map((x) => x.length));
    const maxB = Math.max(...b.aliases.map((x) => x.length));
    return maxB - maxA;
  });

  for (const item of sorted) {
    if (item.aliases.some((alias) => normalized === alias || normalized.includes(alias) || alias.includes(normalized))) {
      return { packageName: item.packageName, label: item.label };
    }
  }

  // Phonetic / fuzzy match for accented or mispronounced speech
  const normPhonetic = normalizePhoneticText(trimmed);
  if (normPhonetic.length >= 3) {
    let bestMatch: { packageName: string; label: string; dist: number } | null = null;
    for (const item of sorted) {
      for (const alias of item.aliases) {
        const aliasP = normalizePhoneticText(alias);
        if (!aliasP) continue;
        if (normPhonetic === aliasP || normPhonetic.includes(aliasP) || aliasP.includes(normPhonetic)) {
          return { packageName: item.packageName, label: item.label };
        }
        const dist = editDistance(normPhonetic, aliasP);
        const threshold = Math.max(1, Math.floor(aliasP.length * 0.34));
        if (dist <= threshold && (!bestMatch || dist < bestMatch.dist)) {
          bestMatch = { packageName: item.packageName, label: item.label, dist };
        }
      }
    }
    if (bestMatch) {
      return { packageName: bestMatch.packageName, label: bestMatch.label };
    }
  }

  const slug = normalized.replace(/[^a-z0-9]/g, '') || 'custom';
  return {
    packageName: `com.${slug}.android`,
    label: trimmed || 'App Personalizada'
  };
}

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
