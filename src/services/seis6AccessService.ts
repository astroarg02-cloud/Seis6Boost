export const SEIS6_PROJECT_ID = 'hardy-realm-3lcf1';
export const SEIS6_DATABASE_ID = 'ai-studio-fivecitymobileop-506103e3-7d77-44d4-b52e-c6f278f10196';
export const SEIS6_API_KEY = 'AIzaSyBLu0n-HmAusJiGwTRZixBmfcUD24vtTOw';
export const SEIS6_APP_ID = 'boost6';
export const SEIS6_STORAGE_KEY = 'seis6_boost6_license_key';
export const SEIS6_REALTIME_SYNC_INTERVAL_MS = 5000;

const FIRESTORE_DOCUMENTS_BASE = `https://firestore.googleapis.com/v1/projects/${SEIS6_PROJECT_ID}/databases/${SEIS6_DATABASE_ID}/documents`;

export interface FirestoreStringValue {
  stringValue?: string;
}

export interface FirestoreBooleanValue {
  booleanValue?: boolean;
}

export interface FirestoreTimestampValue {
  timestampValue?: string;
}

export interface FirestoreDocument {
  name?: string;
  fields?: Record<
    string,
    FirestoreStringValue &
      FirestoreBooleanValue &
      FirestoreTimestampValue &
      Record<string, unknown>
  >;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface Seis6RemoteAppMeta {
  appName?: string;
  version?: string;
  downloadUrl?: string;
  updatedAt?: string;
}

export type Seis6AppStatusResult =
  | {
      ok: true;
      appId: string;
      status: 'active';
      requireKey: boolean;
      meta: Seis6RemoteAppMeta;
    }
  | {
      ok: false;
      kind: 'maintenance' | 'network_error';
      httpStatus?: number;
      status?: string;
      message: string;
    };

export type Seis6LicenseResult =
  | {
      valid: true;
      key: string;
      appId: string;
      expiresAtLabel: string;
    }
  | {
      valid: false;
      reason:
        | 'empty'
        | 'not_found_or_revoked'
        | 'inactive'
        | 'wrong_app'
        | 'expired'
        | 'network_error';
      message: string;
    };

export type Seis6StartupAccessState =
  | {
      status: 'unlocked';
      mode: 'free' | 'key_validated';
      licenseKey?: string;
      expiresAtLabel?: string;
      meta?: Seis6RemoteAppMeta;
    }
  | {
      status: 'key_required';
      errorMessage?: string;
      meta?: Seis6RemoteAppMeta;
    }
  | {
      status: 'maintenance';
      kind: 'maintenance' | 'network_error';
      message: string;
    };

export function buildNativeAppStatusUrl(appId: string = SEIS6_APP_ID): string {
  return `${FIRESTORE_DOCUMENTS_BASE}/nativeApps/${encodeURIComponent(appId)}?key=${encodeURIComponent(SEIS6_API_KEY)}`;
}

export function buildLicenseKeyUrl(normalizedCode: string): string {
  return `${FIRESTORE_DOCUMENTS_BASE}/licenseKeys/${encodeURIComponent(normalizedCode)}?key=${encodeURIComponent(SEIS6_API_KEY)}`;
}

export function normalizeLicenseKey(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function isLicenseDateValid(
  expiresAtLabel: string | undefined | null,
  referenceDate: Date = new Date()
): boolean {
  if (!expiresAtLabel) return false;
  const trimmed = expiresAtLabel.trim();
  if (!trimmed) return false;
  if (trimmed.toUpperCase() === 'LIFETIME') {
    return true;
  }
  if (!isValidIsoCalendarDate(trimmed)) {
    return false;
  }
  const todayIso = formatLocalDateIso(referenceDate);
  return trimmed >= todayIso;
}

export function extractRemoteAppMeta(
  payload: FirestoreDocument | null | undefined
): Seis6RemoteAppMeta {
  const fields = payload?.fields;
  if (!fields) return {};
  const appName = fields.name?.stringValue?.trim() || undefined;
  const version = fields.version?.stringValue?.trim() || undefined;
  const rawDownload = fields.downloadUrl?.stringValue?.trim() || '';
  const downloadUrl =
    rawDownload.startsWith('https://') || rawDownload.startsWith('http://')
      ? rawDownload
      : undefined;
  const updatedAt = fields.updatedAt?.timestampValue?.trim() || undefined;
  return { appName, version, downloadUrl, updatedAt };
}

export function parseFirestoreAppStatus(
  httpStatus: number,
  payload: FirestoreDocument | null | undefined,
  appId: string = SEIS6_APP_ID
): Seis6AppStatusResult {
  if (httpStatus !== 200 || !payload || !payload.fields) {
    return {
      ok: false,
      kind: 'maintenance',
      httpStatus,
      message:
        'Boost6 se encuentra en mantenimiento o desactivada en Seis6 en este momento.'
    };
  }

  const rawStatus = payload.fields.status?.stringValue?.trim().toLowerCase() ?? '';
  if (rawStatus !== 'active') {
    return {
      ok: false,
      kind: 'maintenance',
      httpStatus,
      status: rawStatus || 'inactive',
      message:
        rawStatus === 'maintenance'
          ? 'Boost6 está en mantenimiento desde el Panel Admin de Seis6.'
          : 'Boost6 está desactivada temporalmente en Seis6.'
    };
  }

  const requireKey = payload.fields.requireKey?.booleanValue === true;
  return {
    ok: true,
    appId,
    status: 'active',
    requireKey,
    meta: extractRemoteAppMeta(payload)
  };
}

export function evaluateFirestoreLicenseDoc(
  httpStatus: number,
  payload: FirestoreDocument | null | undefined,
  normalizedCode: string,
  expectedAppId: string = SEIS6_APP_ID,
  referenceDate: Date = new Date()
): Seis6LicenseResult {
  if (httpStatus === 403 || httpStatus === 404) {
    return {
      valid: false,
      reason: 'not_found_or_revoked',
      message: 'La llave no existe, está pausada o fue revocada.'
    };
  }

  if (httpStatus !== 200 || !payload || !payload.fields) {
    return {
      valid: false,
      reason: 'network_error',
      message: 'No se pudo validar la llave con Seis6. Intenta nuevamente.'
    };
  }

  const statusValue = payload.fields.status?.stringValue?.trim().toLowerCase() ?? '';
  if (statusValue !== 'active') {
    return {
      valid: false,
      reason: 'inactive',
      message: 'Esta llave está pausada, revocada o inactiva.'
    };
  }

  const keyAppId = payload.fields.appId?.stringValue?.trim().toLowerCase() ?? '';
  const targetAppId = expectedAppId.trim().toLowerCase();
  if (keyAppId !== 'all' && keyAppId !== targetAppId) {
    return {
      valid: false,
      reason: 'wrong_app',
      message: 'Esta llave pertenece a otra aplicación y no es válida para Boost6.'
    };
  }

  const expiresAtLabel = payload.fields.expiresAtLabel?.stringValue?.trim() ?? '';
  if (!isLicenseDateValid(expiresAtLabel, referenceDate)) {
    return {
      valid: false,
      reason: 'expired',
      message: 'Esta llave ha expirado o su fecha de vigencia no es válida.'
    };
  }

  return {
    valid: true,
    key: normalizedCode,
    appId: keyAppId,
    expiresAtLabel:
      expiresAtLabel.toUpperCase() === 'LIFETIME' ? 'LIFETIME' : expiresAtLabel
  };
}

export function getSavedSeis6LicenseKey(): string | null {
  try {
    const raw = window.localStorage.getItem(SEIS6_STORAGE_KEY);
    if (!raw) return null;
    const normalized = normalizeLicenseKey(raw);
    return normalized || null;
  } catch {
    return null;
  }
}

export function saveSeis6LicenseKey(key: string): void {
  try {
    window.localStorage.setItem(SEIS6_STORAGE_KEY, normalizeLicenseKey(key));
  } catch {
    // Ignore storage restriction errors
  }
}

export function clearSavedSeis6LicenseKey(): void {
  try {
    window.localStorage.removeItem(SEIS6_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}

export async function fetchSeis6AppStatus(
  fetchImpl: typeof fetch = fetch
): Promise<Seis6AppStatusResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetchImpl(buildNativeAppStatusUrl(SEIS6_APP_ID), {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });
      let json: FirestoreDocument | null = null;
      try {
        json = (await response.json()) as FirestoreDocument;
      } catch {
        json = null;
      }
      return parseFirestoreAppStatus(response.status, json, SEIS6_APP_ID);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return {
      ok: false,
      kind: 'network_error',
      message:
        'No se pudo conectar con Seis6 para verificar el acceso. Revisa tu conexión e inténtalo de nuevo.'
    };
  }
}

export async function validateSeis6LicenseKey(
  rawCode: string,
  fetchImpl: typeof fetch = fetch,
  referenceDate: Date = new Date()
): Promise<Seis6LicenseResult> {
  const normalizedCode = normalizeLicenseKey(rawCode);
  if (!normalizedCode) {
    return {
      valid: false,
      reason: 'empty',
      message: 'Ingresa una llave de acceso válida.'
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetchImpl(buildLicenseKeyUrl(normalizedCode), {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });
      let json: FirestoreDocument | null = null;
      try {
        json = (await response.json()) as FirestoreDocument;
      } catch {
        json = null;
      }
      return evaluateFirestoreLicenseDoc(
        response.status,
        json,
        normalizedCode,
        SEIS6_APP_ID,
        referenceDate
      );
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return {
      valid: false,
      reason: 'network_error',
      message: 'Error de red al validar la llave con Seis6.'
    };
  }
}

export async function resolveStartupSeis6Access(
  fetchImpl: typeof fetch = fetch
): Promise<Seis6StartupAccessState> {
  const appStatus = await fetchSeis6AppStatus(fetchImpl);
  if (!appStatus.ok) {
    return {
      status: 'maintenance',
      kind: appStatus.kind,
      message: appStatus.message
    };
  }

  if (!appStatus.requireKey) {
    return {
      status: 'unlocked',
      mode: 'free',
      meta: appStatus.meta
    };
  }

  const savedKey = getSavedSeis6LicenseKey();
  if (!savedKey) {
    return {
      status: 'key_required',
      meta: appStatus.meta
    };
  }

  const validation = await validateSeis6LicenseKey(savedKey, fetchImpl);
  if (validation.valid) {
    return {
      status: 'unlocked',
      mode: 'key_validated',
      licenseKey: validation.key,
      expiresAtLabel: validation.expiresAtLabel,
      meta: appStatus.meta
    };
  }

  if (validation.reason === 'network_error') {
    return {
      status: 'maintenance',
      kind: 'network_error',
      message: validation.message
    };
  }

  clearSavedSeis6LicenseKey();
  return {
    status: 'key_required',
    errorMessage: `Tu llave guardada ya no es válida: ${validation.message}`,
    meta: appStatus.meta
  };
}

export function resolveRealtimeStateAfterSync(
  previous: Seis6StartupAccessState | null,
  fresh: Seis6StartupAccessState
): Seis6StartupAccessState {
  if (!previous) {
    return fresh;
  }

  // Do not interrupt an active unlocked session or key form on transient network blips
  if (fresh.status === 'maintenance' && fresh.kind === 'network_error') {
    if (previous.status === 'unlocked' || previous.status === 'key_required') {
      return previous;
    }
  }

  // Preserve current validation error message while staying in key_required
  if (
    previous.status === 'key_required' &&
    fresh.status === 'key_required' &&
    previous.errorMessage &&
    !fresh.errorMessage
  ) {
    return {
      ...fresh,
      errorMessage: previous.errorMessage
    };
  }

  return fresh;
}
