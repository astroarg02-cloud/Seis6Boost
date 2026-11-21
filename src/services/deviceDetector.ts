import { DeviceInfo, SystemMetrics } from '../types/opticboost';

// Database of known Android model code mappings to commercial names
const MODEL_DATABASE: Record<string, { brand: string; model: string; soc?: string }> = {
  // Samsung Galaxy S series
  'SM-S928B': { brand: 'Samsung', model: 'Galaxy S24 Ultra', soc: 'Snapdragon 8 Gen 3 for Galaxy' },
  'SM-S928U': { brand: 'Samsung', model: 'Galaxy S24 Ultra', soc: 'Snapdragon 8 Gen 3 for Galaxy' },
  'SM-S9280': { brand: 'Samsung', model: 'Galaxy S24 Ultra', soc: 'Snapdragon 8 Gen 3 for Galaxy' },
  'SM-S926B': { brand: 'Samsung', model: 'Galaxy S24+', soc: 'Exynos 2400 / Snapdragon 8 Gen 3' },
  'SM-S921B': { brand: 'Samsung', model: 'Galaxy S24', soc: 'Exynos 2400 / Snapdragon 8 Gen 3' },
  'SM-S918B': { brand: 'Samsung', model: 'Galaxy S23 Ultra', soc: 'Snapdragon 8 Gen 2 for Galaxy' },
  'SM-S918U': { brand: 'Samsung', model: 'Galaxy S23 Ultra', soc: 'Snapdragon 8 Gen 2 for Galaxy' },
  'SM-S916B': { brand: 'Samsung', model: 'Galaxy S23+', soc: 'Snapdragon 8 Gen 2 for Galaxy' },
  'SM-S911B': { brand: 'Samsung', model: 'Galaxy S23', soc: 'Snapdragon 8 Gen 2 for Galaxy' },
  'SM-S908B': { brand: 'Samsung', model: 'Galaxy S22 Ultra', soc: 'Exynos 2200 / Snapdragon 8 Gen 1' },
  'SM-G998B': { brand: 'Samsung', model: 'Galaxy S21 Ultra', soc: 'Exynos 2100 / Snapdragon 888' },
  'SM-G991B': { brand: 'Samsung', model: 'Galaxy S21 5G', soc: 'Exynos 2100 / Snapdragon 888' },
  'SM-G781B': { brand: 'Samsung', model: 'Galaxy S20 FE 5G', soc: 'Snapdragon 865' },

  // Samsung Galaxy A & Z series
  'SM-A556B': { brand: 'Samsung', model: 'Galaxy A55 5G', soc: 'Exynos 1480' },
  'SM-A546B': { brand: 'Samsung', model: 'Galaxy A54 5G', soc: 'Exynos 1380' },
  'SM-A536B': { brand: 'Samsung', model: 'Galaxy A53 5G', soc: 'Exynos 1280' },
  'SM-A528B': { brand: 'Samsung', model: 'Galaxy A52s 5G', soc: 'Snapdragon 778G' },
  'SM-A356B': { brand: 'Samsung', model: 'Galaxy A35 5G', soc: 'Exynos 1380' },
  'SM-A346B': { brand: 'Samsung', model: 'Galaxy A34 5G', soc: 'MediaTek Dimensity 1080' },
  'SM-A155F': { brand: 'Samsung', model: 'Galaxy A15', soc: 'MediaTek Helio G99' },
  'SM-A145P': { brand: 'Samsung', model: 'Galaxy A14', soc: 'MediaTek Helio G80' },
  'SM-F946B': { brand: 'Samsung', model: 'Galaxy Z Fold5', soc: 'Snapdragon 8 Gen 2' },
  'SM-F956B': { brand: 'Samsung', model: 'Galaxy Z Fold6', soc: 'Snapdragon 8 Gen 3' },
  'SM-F731B': { brand: 'Samsung', model: 'Galaxy Z Flip5', soc: 'Snapdragon 8 Gen 2' },
  'SM-F741B': { brand: 'Samsung', model: 'Galaxy Z Flip6', soc: 'Snapdragon 8 Gen 3' },

  // Google Pixel
  'Pixel 9 Pro XL': { brand: 'Google', model: 'Pixel 9 Pro XL', soc: 'Google Tensor G4' },
  'Pixel 9 Pro': { brand: 'Google', model: 'Pixel 9 Pro', soc: 'Google Tensor G4' },
  'Pixel 9': { brand: 'Google', model: 'Pixel 9', soc: 'Google Tensor G4' },
  'Pixel 8 Pro': { brand: 'Google', model: 'Pixel 8 Pro', soc: 'Google Tensor G3' },
  'Pixel 8': { brand: 'Google', model: 'Pixel 8', soc: 'Google Tensor G3' },
  'Pixel 8a': { brand: 'Google', model: 'Pixel 8a', soc: 'Google Tensor G3' },
  'Pixel 7 Pro': { brand: 'Google', model: 'Pixel 7 Pro', soc: 'Google Tensor G2' },
  'Pixel 7': { brand: 'Google', model: 'Pixel 7', soc: 'Google Tensor G2' },
  'Pixel 7a': { brand: 'Google', model: 'Pixel 7a', soc: 'Google Tensor G2' },
  'Pixel 6 Pro': { brand: 'Google', model: 'Pixel 6 Pro', soc: 'Google Tensor G1' },
  'Pixel 6': { brand: 'Google', model: 'Pixel 6', soc: 'Google Tensor G1' },
  'Pixel 6a': { brand: 'Google', model: 'Pixel 6a', soc: 'Google Tensor G1' },

  // Xiaomi / Redmi / POCO
  '23116PN5BC': { brand: 'Xiaomi', model: '14 Pro', soc: 'Snapdragon 8 Gen 3' },
  '23127PN0CG': { brand: 'Xiaomi', model: '14', soc: 'Snapdragon 8 Gen 3' },
  '24030PN60G': { brand: 'Xiaomi', model: '14 Ultra', soc: 'Snapdragon 8 Gen 3' },
  '24069PC21G': { brand: 'POCO', model: 'F6 Pro', soc: 'Snapdragon 8 Gen 2' },
  '24053PY09G': { brand: 'POCO', model: 'X6 Pro 5G', soc: 'MediaTek Dimensity 8300-Ultra' },
  '23122PCD1G': { brand: 'POCO', model: 'X6 5G', soc: 'Snapdragon 7s Gen 2' },
  '23049PCD8G': { brand: 'POCO', model: 'F5 Pro', soc: 'Snapdragon 8+ Gen 1' },
  '23049PCD8I': { brand: 'POCO', model: 'F5', soc: 'Snapdragon 7+ Gen 2' },
  'M2012K11AG': { brand: 'POCO', model: 'F3', soc: 'Snapdragon 870' },
  '23117RA68G': { brand: 'Redmi', model: 'Note 13 Pro+ 5G', soc: 'MediaTek Dimensity 7200-Ultra' },
  '2312DRA50G': { brand: 'Redmi', model: 'Note 13 Pro 5G', soc: 'Snapdragon 7s Gen 2' },
  '23129RAA4G': { brand: 'Redmi', model: 'Note 13 4G', soc: 'Snapdragon 685' },
  '22101316G': { brand: 'Redmi', model: 'Note 12 Pro 5G', soc: 'MediaTek Dimensity 1080' },

  // Motorola
  'moto g84 5g': { brand: 'Motorola', model: 'Moto G84 5G', soc: 'Snapdragon 695' },
  'moto g54 5g': { brand: 'Motorola', model: 'Moto G54 5G', soc: 'MediaTek Dimensity 7020' },
  'motorola edge 50 pro': { brand: 'Motorola', model: 'Edge 50 Pro', soc: 'Snapdragon 7 Gen 3' },
  'motorola edge 50 ultra': { brand: 'Motorola', model: 'Edge 50 Ultra', soc: 'Snapdragon 8s Gen 3' },
  'motorola edge 40': { brand: 'Motorola', model: 'Edge 40', soc: 'MediaTek Dimensity 8020' },
  'motorola edge 30': { brand: 'Motorola', model: 'Edge 30', soc: 'Snapdragon 778G+' },

  // OnePlus
  'CPH2581': { brand: 'OnePlus', model: '12', soc: 'Snapdragon 8 Gen 3' },
  'CPH2583': { brand: 'OnePlus', model: '12R', soc: 'Snapdragon 8 Gen 2' },
  'CPH2449': { brand: 'OnePlus', model: '11 5G', soc: 'Snapdragon 8 Gen 2' },
  'CPH2551': { brand: 'OnePlus', model: 'Open', soc: 'Snapdragon 8 Gen 2' },
  'CPH2493': { brand: 'OnePlus', model: 'Nord 3 5G', soc: 'MediaTek Dimensity 9000' },
  'CPH2609': { brand: 'OnePlus', model: 'Nord 4', soc: 'Snapdragon 7+ Gen 3' },

  // Realme
  'RMX3850': { brand: 'Realme', model: 'GT 6', soc: 'Snapdragon 8s Gen 3' },
  'RMX3851': { brand: 'Realme', model: 'GT 6T', soc: 'Snapdragon 7+ Gen 3' },
  'RMX3771': { brand: 'Realme', model: '11 Pro+ 5G', soc: 'MediaTek Dimensity 7050' },
  'RMX3840': { brand: 'Realme', model: '12 Pro+ 5G', soc: 'Snapdragon 7s Gen 2' },

  // Asus ROG
  'ASUS_AI2401': { brand: 'Asus', model: 'ROG Phone 8 Pro', soc: 'Snapdragon 8 Gen 3' },
  'ASUS_AI2205': { brand: 'Asus', model: 'ROG Phone 7', soc: 'Snapdragon 8 Gen 2' },
  'ASUS_AI2202': { brand: 'Asus', model: 'Zenfone 9', soc: 'Snapdragon 8+ Gen 1' },
  'ASUS_AI2302': { brand: 'Asus', model: 'Zenfone 10', soc: 'Snapdragon 8 Gen 2' },

  // Sony Xperia
  'XQ-EC54': { brand: 'Sony', model: 'Xperia 1 VI', soc: 'Snapdragon 8 Gen 3' },
  'XQ-DQ54': { brand: 'Sony', model: 'Xperia 1 V', soc: 'Snapdragon 8 Gen 2' }
};

export interface RealDetectionResult {
  device: DeviceInfo;
  isRealMobile: boolean;
  detectedFrom: 'userAgentData' | 'userAgent' | 'webgl' | 'fallback';
  webglRenderer: string;
  hardwareMemoryGb: number;
  cpuCores: number;
  screenResolution: string;
  rawModelString: string;
}

/**
 * Detects the real GPU/SoC via WebGL unmasked renderer
 */
function getWebGlDetails(): { renderer: string; socEstimated: string } {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return { renderer: '', socEstimated: '' };

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return { renderer: '', socEstimated: '' };

    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
    let socEstimated = '';

    const lower = renderer.toLowerCase();
    if (lower.includes('adreno (tm) 750')) socEstimated = 'Snapdragon 8 Gen 3';
    else if (lower.includes('adreno (tm) 740')) socEstimated = 'Snapdragon 8 Gen 2';
    else if (lower.includes('adreno (tm) 735') || lower.includes('adreno (tm) 732')) socEstimated = 'Snapdragon 8s Gen 3';
    else if (lower.includes('adreno (tm) 730')) socEstimated = 'Snapdragon 8 Gen 1 / 8+ Gen 1';
    else if (lower.includes('adreno (tm) 725') || lower.includes('adreno (tm) 720')) socEstimated = 'Snapdragon 7+ Gen 2 / 7 Gen 3';
    else if (lower.includes('adreno (tm) 710')) socEstimated = 'Snapdragon 7s Gen 2 / 6 Gen 1';
    else if (lower.includes('adreno (tm) 660')) socEstimated = 'Snapdragon 888 / 888+';
    else if (lower.includes('adreno (tm) 650')) socEstimated = 'Snapdragon 865 / 870';
    else if (lower.includes('adreno (tm) 642') || lower.includes('adreno (tm) 643')) socEstimated = 'Snapdragon 778G / 778G+';
    else if (lower.includes('adreno (tm) 619')) socEstimated = 'Snapdragon 695 5G';
    else if (lower.includes('adreno (tm) 610') || lower.includes('adreno (tm) 618')) socEstimated = 'Snapdragon 680 / 685 / 730G';
    else if (lower.includes('immortalis-g720')) socEstimated = 'MediaTek Dimensity 9300';
    else if (lower.includes('immortalis-g715')) socEstimated = 'MediaTek Dimensity 9200';
    else if (lower.includes('mali-g720')) socEstimated = 'MediaTek Dimensity 8300';
    else if (lower.includes('mali-g710')) socEstimated = 'Google Tensor G2 / Dimensity 9000';
    else if (lower.includes('mali-g715')) socEstimated = 'Google Tensor G3';
    else if (lower.includes('mali-g78')) socEstimated = 'Google Tensor G1 / Exynos 2100';
    else if (lower.includes('mali-g610')) socEstimated = 'MediaTek Dimensity 7200 / 7050';
    else if (lower.includes('mali-g57') || lower.includes('mali-g52')) socEstimated = 'MediaTek Helio G99 / Dimensity 700';
    else if (lower.includes('xclipse 940')) socEstimated = 'Samsung Exynos 2400 (AMD RDNA3)';
    else if (lower.includes('xclipse 920')) socEstimated = 'Samsung Exynos 2200 (AMD RDNA2)';
    else if (lower.includes('xclipse 530')) socEstimated = 'Samsung Exynos 1480 (AMD RDNA)';
    else if (lower.includes('apple')) socEstimated = 'Apple Bionic / Silicon';

    return { renderer, socEstimated };
  } catch {
    return { renderer: '', socEstimated: '' };
  }
}

/**
 * Parses userAgent string specifically looking for Android phone signatures
 */
function parseAndroidUserAgent(ua: string): {
  isAndroid: boolean;
  brand: string;
  model: string;
  androidVersion: string;
  manufacturer: string;
} {
  const isAndroid = /Android/i.test(ua);
  let androidVersion = '14.0';

  const verMatch = ua.match(/Android\s+([0-9\.]+)/i);
  if (verMatch) {
    androidVersion = verMatch[1];
  }

  let brand = 'Android';
  let model = 'Dispositivo';
  let manufacturer = 'Generic';

  // Common patterns in Android User Agents: "Linux; Android 14; <Model> Build/..."
  const match = ua.match(/;\s*([^;]+?)\s+Build\//i) || ua.match(/\(Linux;\s*Android[^;]+;\s*([^)]+)\)/i);
  let rawCandidate = '';

  if (match && match[1]) {
    rawCandidate = match[1].trim();
    // Clean up language tags like "es-es; SM-G991B"
    if (rawCandidate.includes(';')) {
      const parts = rawCandidate.split(';');
      rawCandidate = parts[parts.length - 1].trim();
    }
  }

  // Check known brand prefixes
  const brandKeywords = [
    { key: 'SM-', brand: 'Samsung', mfr: 'samsung' },
    { key: 'SAMSUNG', brand: 'Samsung', mfr: 'samsung' },
    { key: 'Pixel', brand: 'Google', mfr: 'Google' },
    { key: 'Xiaomi', brand: 'Xiaomi', mfr: 'Xiaomi' },
    { key: 'Redmi', brand: 'Redmi', mfr: 'Xiaomi' },
    { key: 'POCO', brand: 'POCO', mfr: 'Xiaomi' },
    { key: '2311', brand: 'Xiaomi', mfr: 'Xiaomi' },
    { key: '2403', brand: 'Xiaomi', mfr: 'Xiaomi' },
    { key: 'moto', brand: 'Motorola', mfr: 'motorola' },
    { key: 'Motorola', brand: 'Motorola', mfr: 'motorola' },
    { key: 'OnePlus', brand: 'OnePlus', mfr: 'OnePlus' },
    { key: 'CPH', brand: 'OnePlus', mfr: 'OnePlus' },
    { key: 'RMX', brand: 'Realme', mfr: 'realme' },
    { key: 'realme', brand: 'Realme', mfr: 'realme' },
    { key: 'ASUS', brand: 'Asus', mfr: 'asus' },
    { key: 'Sony', brand: 'Sony', mfr: 'sony' },
    { key: 'XQ-', brand: 'Sony', mfr: 'sony' },
    { key: 'HONOR', brand: 'Honor', mfr: 'honor' },
    { key: 'HUAWEI', brand: 'Huawei', mfr: 'huawei' }
  ];

  if (rawCandidate) {
    model = rawCandidate;
    for (const b of brandKeywords) {
      if (rawCandidate.toUpperCase().includes(b.key.toUpperCase())) {
        brand = b.brand;
        manufacturer = b.mfr;
        break;
      }
    }
  }

  // Check mapping database
  for (const [code, info] of Object.entries(MODEL_DATABASE)) {
    if (ua.includes(code) || rawCandidate.includes(code)) {
      brand = info.brand;
      model = info.model;
      break;
    }
  }

  return { isAndroid, brand, model, androidVersion, manufacturer };
}

/**
 * Detects the real physical device running this browser session
 */
export async function detectRealDevice(): Promise<RealDetectionResult> {
  const nav = typeof window !== 'undefined' ? window.navigator : ({} as Navigator);
  const ua = nav.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const { renderer, socEstimated } = getWebGlDetails();

  const hardwareMemoryGb = (nav as any).deviceMemory || 8;
  const cpuCores = nav.hardwareConcurrency || 8;
  const screenResolution = typeof window !== 'undefined'
    ? `${window.screen.width * (window.devicePixelRatio || 1)}x${window.screen.height * (window.devicePixelRatio || 1)} (${window.devicePixelRatio || 1}x DPR)`
    : '1080x2400';

  let brand = 'Android';
  let manufacturer = 'Generic';
  let model = 'Dispositivo Móvil';
  let deviceCode = 'generic_arm64';
  let androidVersion = '14.0';
  let soc = socEstimated || 'ARMv8 / ARMv9 Cortex Processor';
  let detectedFrom: RealDetectionResult['detectedFrom'] = 'fallback';
  let rawModelString = '';

  // 1. Try modern User-Agent Client Hints API (Chrome / Edge / Samsung Internet on Android)
  if ((nav as any).userAgentData && typeof (nav as any).userAgentData.getHighEntropyValues === 'function') {
    try {
      const hints = await (nav as any).userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'architecture',
        'bitness',
        'fullVersionList'
      ]);

      if (hints.model) {
        rawModelString = hints.model;
        detectedFrom = 'userAgentData';

        // Check if in database
        const dbHit = MODEL_DATABASE[hints.model];
        if (dbHit) {
          brand = dbHit.brand;
          model = dbHit.model;
          if (dbHit.soc) soc = dbHit.soc;
        } else {
          // Parse model string
          model = hints.model;
          if (model.startsWith('SM-') || model.startsWith('SAMSUNG')) brand = 'Samsung';
          else if (model.toLowerCase().includes('pixel')) brand = 'Google';
          else if (model.toLowerCase().includes('moto')) brand = 'Motorola';
          else if (model.startsWith('CPH')) brand = 'OnePlus';
          else if (model.startsWith('RMX')) brand = 'Realme';
          else if (model.toLowerCase().includes('redmi')) brand = 'Redmi';
          else if (model.toLowerCase().includes('poco')) brand = 'POCO';
          else if (model.toLowerCase().includes('xiaomi')) brand = 'Xiaomi';
          else if (model.startsWith('231') || model.startsWith('240')) brand = 'Xiaomi';
        }

        deviceCode = hints.model.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      }

      if (hints.platformVersion) {
        // Chromium on Android maps platformVersion (e.g. "14.0.0")
        const major = parseInt(hints.platformVersion.split('.')[0], 10);
        if (major >= 10 && major <= 16) {
          androidVersion = `${major}.0`;
        }
      }
    } catch {
      // client hints ignored
    }
  }

  // 2. Fallback to User-Agent Parsing
  if (detectedFrom === 'fallback') {
    const parsed = parseAndroidUserAgent(ua);
    if (parsed.isAndroid) {
      detectedFrom = 'userAgent';
      brand = parsed.brand;
      model = parsed.model;
      manufacturer = parsed.manufacturer;
      androidVersion = parsed.androidVersion;
      deviceCode = parsed.model.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      rawModelString = parsed.model;
    } else if (/iPhone|iPad/i.test(ua)) {
      brand = 'Apple';
      manufacturer = 'Apple Inc.';
      model = 'iPhone (iOS Browser)';
      androidVersion = 'iOS ' + (ua.match(/OS\s+([0-9_]+)/i)?.[1]?.replace(/_/g, '.') || '17');
      soc = 'Apple Bionic / Silicon Neural Engine';
      deviceCode = 'iphone_arm64';
    } else {
      // Desktop / PC browser
      const osMatch = ua.match(/(Windows NT|Macintosh|Linux|CrOS)/i)?.[0] || 'Desktop';
      brand = osMatch.includes('Windows') ? 'PC Windows' : osMatch.includes('Mac') ? 'Apple Mac' : 'Linux PC';
      manufacturer = 'Workstation Host';
      model = `Navegador Web (${osMatch})`;
      deviceCode = 'pc_client_host';
      androidVersion = 'Linux Host (WebADB / Simulator)';
      soc = renderer || 'x86_64 Host Processor';
    }
  }

  // If SoC is still generic but WebGL gave us a recognized GPU
  if (socEstimated && soc === 'ARMv8 / ARMv9 Cortex Processor') {
    soc = socEstimated;
  }

  const finalDevice: DeviceInfo = {
    brand,
    manufacturer: manufacturer === 'Generic' ? brand.toLowerCase() : manufacturer,
    model,
    device: deviceCode,
    android: androidVersion,
    soc
  };

  return {
    device: finalDevice,
    isRealMobile: isMobile,
    detectedFrom,
    webglRenderer: renderer,
    hardwareMemoryGb,
    cpuCores,
    screenResolution,
    rawModelString
  };
}
