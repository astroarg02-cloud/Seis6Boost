import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLicenseKeyUrl,
  buildNativeAppStatusUrl,
  evaluateFirestoreLicenseDoc,
  formatLocalDateIso,
  isLicenseDateValid,
  normalizeLicenseKey,
  parseFirestoreAppStatus,
  resolveRealtimeStateAfterSync,
  validateSeis6LicenseKey,
  type Seis6StartupAccessState
} from './seis6AccessService.ts';

describe('seis6AccessService', () => {
  it('normalizes license keys by stripping whitespace and uppercasing', () => {
    assert.equal(normalizeLicenseKey('  seis6-abc 123\t '), 'SEIS6-ABC123');
    assert.equal(normalizeLicenseKey('boost6_key'), 'BOOST6_KEY');
    assert.equal(normalizeLicenseKey('   '), '');
  });

  it('builds exact Seis6 Firestore REST endpoints for boost6 and licenseKeys', () => {
    const appUrl = buildNativeAppStatusUrl('boost6');
    assert.ok(
      appUrl.includes(
        '/projects/hardy-realm-3lcf1/databases/ai-studio-fivecitymobileop-506103e3-7d77-44d4-b52e-c6f278f10196/documents/nativeApps/boost6?key='
      )
    );

    const keyUrl = buildLicenseKeyUrl('SEIS6-PRO-1');
    assert.ok(keyUrl.includes('/documents/licenseKeys/SEIS6-PRO-1?key='));
  });

  it('parses nativeApps/boost6 free access, key required, metadata, and maintenance states', () => {
    const freeRes = parseFirestoreAppStatus(200, {
      fields: {
        name: { stringValue: 'Boost6' },
        version: { stringValue: 'v1.8' },
        downloadUrl: { stringValue: 'https://www.mediafire.com/file/3hi1qbmbeo3sm46/Boost6.apk/file' },
        status: { stringValue: 'active' },
        requireKey: { booleanValue: false }
      }
    });
    assert.deepEqual(freeRes, {
      ok: true,
      appId: 'boost6',
      status: 'active',
      requireKey: false,
      meta: {
        appName: 'Boost6',
        version: 'v1.8',
        downloadUrl: 'https://www.mediafire.com/file/3hi1qbmbeo3sm46/Boost6.apk/file',
        updatedAt: undefined
      }
    });

    const keyedRes = parseFirestoreAppStatus(200, {
      fields: {
        status: { stringValue: 'active' },
        requireKey: { booleanValue: true }
      }
    });
    assert.deepEqual(keyedRes, {
      ok: true,
      appId: 'boost6',
      status: 'active',
      requireKey: true,
      meta: {
        appName: undefined,
        version: undefined,
        downloadUrl: undefined,
        updatedAt: undefined
      }
    });

    const deniedRes = parseFirestoreAppStatus(403, {
      error: { code: 403, message: 'Missing or insufficient permissions.' }
    });
    assert.equal(deniedRes.ok, false);
    if (!deniedRes.ok) {
      assert.equal(deniedRes.kind, 'maintenance');
    }

    const maintRes = parseFirestoreAppStatus(200, {
      fields: {
        status: { stringValue: 'maintenance' },
        requireKey: { booleanValue: false }
      }
    });
    assert.equal(maintRes.ok, false);
  });

  it('validates LIFETIME and YYYY-MM-DD expiration dates accurately', () => {
    const refDate = new Date(2026, 11, 17); // 2026-12-17 local
    assert.equal(formatLocalDateIso(refDate), '2026-12-17');
    assert.equal(isLicenseDateValid('LIFETIME', refDate), true);
    assert.equal(isLicenseDateValid('lifetime', refDate), true);
    assert.equal(isLicenseDateValid('2026-12-17', refDate), true);
    assert.equal(isLicenseDateValid('2027-01-05', refDate), true);
    assert.equal(isLicenseDateValid('2026-12-16', refDate), false);
    assert.equal(isLicenseDateValid('2026-02-30', refDate), false);
    assert.equal(isLicenseDateValid('', refDate), false);
  });

  it('evaluates all 3 licenseKeys conditions: active status, appId all/boost6, and expiry', () => {
    const refDate = new Date(2026, 11, 17);

    const missing = evaluateFirestoreLicenseDoc(404, null, 'BAD-KEY', 'boost6', refDate);
    assert.equal(missing.valid, false);
    if (!missing.valid) assert.equal(missing.reason, 'not_found_or_revoked');

    const forbidden = evaluateFirestoreLicenseDoc(403, null, 'PAUSED-KEY', 'boost6', refDate);
    assert.equal(forbidden.valid, false);
    if (!forbidden.valid) assert.equal(forbidden.reason, 'not_found_or_revoked');

    const wrongApp = evaluateFirestoreLicenseDoc(
      200,
      {
        fields: {
          status: { stringValue: 'active' },
          appId: { stringValue: 'lua6' },
          expiresAtLabel: { stringValue: 'LIFETIME' }
        }
      },
      'LUA6-ONLY',
      'boost6',
      refDate
    );
    assert.equal(wrongApp.valid, false);
    if (!wrongApp.valid) assert.equal(wrongApp.reason, 'wrong_app');

    const inactive = evaluateFirestoreLicenseDoc(
      200,
      {
        fields: {
          status: { stringValue: 'paused' },
          appId: { stringValue: 'boost6' },
          expiresAtLabel: { stringValue: 'LIFETIME' }
        }
      },
      'PAUSED-1',
      'boost6',
      refDate
    );
    assert.equal(inactive.valid, false);
    if (!inactive.valid) assert.equal(inactive.reason, 'inactive');

    const expired = evaluateFirestoreLicenseDoc(
      200,
      {
        fields: {
          status: { stringValue: 'active' },
          appId: { stringValue: 'all' },
          expiresAtLabel: { stringValue: '2026-12-01' }
        }
      },
      'OLD-KEY',
      'boost6',
      refDate
    );
    assert.equal(expired.valid, false);
    if (!expired.valid) assert.equal(expired.reason, 'expired');

    const validAll = evaluateFirestoreLicenseDoc(
      200,
      {
        fields: {
          status: { stringValue: 'active' },
          appId: { stringValue: 'all' },
          expiresAtLabel: { stringValue: 'LIFETIME' }
        }
      },
      'MASTER-KEY',
      'boost6',
      refDate
    );
    assert.deepEqual(validAll, {
      valid: true,
      key: 'MASTER-KEY',
      appId: 'all',
      expiresAtLabel: 'LIFETIME'
    });

    const validBoost6 = evaluateFirestoreLicenseDoc(
      200,
      {
        fields: {
          status: { stringValue: 'active' },
          appId: { stringValue: 'boost6' },
          expiresAtLabel: { stringValue: '2027-06-30' }
        }
      },
      'BOOST-2027',
      'boost6',
      refDate
    );
    assert.deepEqual(validBoost6, {
      valid: true,
      key: 'BOOST-2027',
      appId: 'boost6',
      expiresAtLabel: '2027-06-30'
    });
  });

  it('normalizes before fetching licenseKey via injected fetch', async () => {
    let requestedUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          fields: {
            status: { stringValue: 'active' },
            appId: { stringValue: 'boost6' },
            expiresAtLabel: { stringValue: 'LIFETIME' }
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await validateSeis6LicenseKey('  abc 123  ', mockFetch, new Date(2026, 11, 17));
    assert.ok(requestedUrl.includes('/documents/licenseKeys/ABC123?key='));
    assert.equal(result.valid, true);
  });

  it('handles real-time sync transitions cleanly without dropping active users on brief network errors', () => {
    const unlockedFree: Seis6StartupAccessState = {
      status: 'unlocked',
      mode: 'free',
      meta: { version: 'v1.8' }
    };

    // Brief network error keeps active user unlocked
    assert.deepEqual(
      resolveRealtimeStateAfterSync(unlockedFree, {
        status: 'maintenance',
        kind: 'network_error',
        message: 'Offline'
      }),
      unlockedFree
    );

    // Explicit maintenance immediately locks user out
    assert.deepEqual(
      resolveRealtimeStateAfterSync(unlockedFree, {
        status: 'maintenance',
        kind: 'maintenance',
        message: 'Mantenimiento activo'
      }),
      {
        status: 'maintenance',
        kind: 'maintenance',
        message: 'Mantenimiento activo'
      }
    );

    // Switching requireKey -> true immediately prompts for key
    assert.deepEqual(
      resolveRealtimeStateAfterSync(unlockedFree, {
        status: 'key_required'
      }),
      {
        status: 'key_required'
      }
    );

    // Key prompt preserves displayed validation error during silent polling
    assert.deepEqual(
      resolveRealtimeStateAfterSync(
        { status: 'key_required', errorMessage: 'La llave no existe' },
        { status: 'key_required' }
      ),
      { status: 'key_required', errorMessage: 'La llave no existe' }
    );

    // Switching requireKey -> false while on key screen immediately unlocks
    assert.deepEqual(
      resolveRealtimeStateAfterSync(
        { status: 'key_required', errorMessage: 'La llave no existe' },
        unlockedFree
      ),
      unlockedFree
    );
  });
});
