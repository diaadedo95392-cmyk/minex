/**
 * Vercel may inject Blob credentials as:
 * - BLOB_STORE_ID + runtime OIDC (Connect to Project)
 * - BLOB_READ_WRITE_TOKEN (legacy / fallback)
 * - Prefixed names when store has a custom prefix (e.g. BLOB22_STORE_ID)
 */
export function discoverBlobEnv() {
  if (!process.env.VERCEL) return false;

  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    return true;
  }

  for (const key of Object.keys(process.env)) {
    const tokenMatch = key.match(/^(.+)_READ_WRITE_TOKEN$/);
    if (!tokenMatch || !process.env[key]) continue;
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      process.env.BLOB_READ_WRITE_TOKEN = process.env[key];
    }
    const storeKey = `${tokenMatch[1]}_STORE_ID`;
    if (process.env[storeKey] && !process.env.BLOB_STORE_ID) {
      process.env.BLOB_STORE_ID = process.env[storeKey];
    }
    return true;
  }

  for (const key of Object.keys(process.env)) {
    if (!key.endsWith('_STORE_ID') || !key.includes('BLOB')) continue;
    if (!process.env[key]) continue;
    if (!process.env.BLOB_STORE_ID) {
      process.env.BLOB_STORE_ID = process.env[key];
    }
    return true;
  }

  return false;
}

export function hasBlobCredentials() {
  if (!process.env.VERCEL) return false;
  discoverBlobEnv();
  return !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export function getBlobCredentialMode() {
  discoverBlobEnv();
  if (process.env.BLOB_STORE_ID) return 'oidc';
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'token';
  return 'none';
}
