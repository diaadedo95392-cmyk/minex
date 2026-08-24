import { head, put } from '@vercel/blob';
import { readFileSync, writeFileSync, existsSync, statSync } from 'fs';
import { discoverBlobEnv, hasBlobCredentials, getBlobCredentialMode } from './blobEnv.js';

const BLOB_PATHNAME = 'minex-db/minex.db';
const BACKUP_PATHNAME = 'minex-db/backups/latest.db';
const MIN_DB_BYTES = 4096;
let dbFilePath = '';
let cloudBlobExists = false;
let cloudRestoreOk = false;
let syncEnabled = false;
let blobSyncAllowed = false;
let sessionLoadedFromCloud = false;
let cloudCorrupt = false;
let userCountFn = () => 0;
let syncQueued = false;
let syncRunning = false;
let lastSyncAt = 0;
let lastSyncError = '';

export function setDbFilePath(path) {
  dbFilePath = path;
}

export function setUserCountFn(fn) {
  userCountFn = fn;
}

export function setBlobSyncAllowed(allowed) {
  blobSyncAllowed = allowed;
}

export function isCloudDbReady() {
  return cloudRestoreOk || syncEnabled;
}

export function getPersistStatus() {
  discoverBlobEnv();
  return {
    hasBlobToken: hasBlobCredentials(),
    blobMode: getBlobCredentialMode(),
    cloudRestoreOk,
    cloudBlobExists,
    syncEnabled,
    blobSyncAllowed,
    sessionLoadedFromCloud,
    cloudCorrupt,
    lastSyncAt,
    lastSyncError,
    dbPath: dbFilePath ? existsSync(dbFilePath) : false,
    localBytes: dbFilePath && existsSync(dbFilePath) ? statSync(dbFilePath).size : 0,
    users: userCountFn()
  };
}

async function headPath(pathname, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      return await Promise.race([
        head(pathname),
        new Promise((_, reject) => setTimeout(() => reject(new Error('blob head timeout')), 10000))
      ]);
    } catch (e) {
      if (i >= retries - 1) throw e;
      await new Promise(r => setTimeout(r, 800 * (i + 1)));
    }
  }
  return null;
}

async function downloadBlobToFile(meta, targetPath) {
  const res = await fetch(meta.url);
  if (!res.ok) {
    throw new Error(`Blob download failed (${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_DB_BYTES) {
    throw new Error('Cloud database file is too small');
  }
  writeFileSync(targetPath, buf);
  return buf.length;
}

async function tryLoadPath(pathname, targetPath) {
  const meta = await headPath(pathname);
  if (!meta?.url) return { loaded: false, existed: false };

  const bytes = await downloadBlobToFile(meta, targetPath);
  console.log(`Loaded database from blob ${pathname}`, bytes, 'bytes');
  return { loaded: true, existed: true, bytes, pathname };
}

export async function loadDbFromBlob(targetPath) {
  if (!hasBlobCredentials()) {
    return { loaded: false, existed: false };
  }

  syncEnabled = true;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      let mainMeta = null;
      try {
        mainMeta = await headPath(BLOB_PATHNAME);
      } catch (e) {
        console.error('Blob head main failed:', e.message);
        if (attempt < 2) {
          await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        return { loaded: false, existed: false, degraded: true };
      }

      if (mainMeta?.url) {
        cloudBlobExists = true;
        try {
          const main = await tryLoadPath(BLOB_PATHNAME, targetPath);
          if (main.loaded) {
            cloudRestoreOk = true;
            sessionLoadedFromCloud = true;
            blobSyncAllowed = true;
            cloudCorrupt = false;
            return main;
          }
        } catch (e) {
          console.error('Blob main load failed:', e.message);
          cloudCorrupt = true;
        }
      }

      try {
        const backup = await tryLoadPath(BACKUP_PATHNAME, targetPath);
        if (backup.loaded) {
          cloudBlobExists = true;
          cloudRestoreOk = true;
          sessionLoadedFromCloud = true;
          cloudCorrupt = false;
          blobSyncAllowed = true;
          return { ...backup, fromBackup: true };
        }
      } catch (e) {
        console.warn('Blob backup load failed:', e.message);
      }

      if (mainMeta?.url) {
        console.warn('Cloud DB unreadable — starting fresh local database');
        cloudCorrupt = true;
        return { loaded: false, existed: true, corrupt: true };
      }

      cloudBlobExists = false;
      return { loaded: false, existed: false };
    } catch (e) {
      console.error('Blob load attempt failed:', e.message);
      if (attempt < 2) await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }

  return { loaded: false, existed: false, degraded: true };
}

export function enableBlobSyncAfterFirstWrite() {
  if (!hasBlobCredentials()) return;
  if (!blobSyncAllowed) blobSyncAllowed = true;
  scheduleDbSync();
}

function readDbBuffer() {
  if (!dbFilePath || !existsSync(dbFilePath)) return null;
  return readFileSync(dbFilePath);
}

export function scheduleDbSync() {
  if (!blobSyncAllowed) return;
  if (!hasBlobCredentials() || !dbFilePath || !syncEnabled) return;
  syncQueued = true;
  runSyncQueue().catch(e => console.error('DB sync queue:', e.message));
}

export async function flushDbSync() {
  if (!blobSyncAllowed) return false;
  syncQueued = true;
  await runSyncQueue();
  return !lastSyncError;
}

async function runSyncQueue() {
  if (syncRunning) return;
  syncRunning = true;
  try {
    while (syncQueued) {
      syncQueued = false;
      await syncDbToBlob();
    }
  } finally {
    syncRunning = false;
    if (syncQueued) runSyncQueue().catch(e => console.error('DB sync queue:', e.message));
  }
}

export async function syncDbToBlob() {
  if (!blobSyncAllowed) return;
  if (!hasBlobCredentials() || !dbFilePath || !syncEnabled) return;
  if (!existsSync(dbFilePath)) return;

  const localSize = statSync(dbFilePath).size;
  const userCount = userCountFn();

  if (localSize < MIN_DB_BYTES && userCount === 0) {
    return;
  }

  try {
    const buf = readDbBuffer();
    if (!buf || (buf.length < MIN_DB_BYTES && userCount === 0)) return;

    let cloudMeta = null;
    try {
      cloudMeta = await headPath(BLOB_PATHNAME, 2);
    } catch {
      cloudMeta = null;
    }

    if (cloudMeta?.url) {
      const cloudSize = Number(cloudMeta.size) || 0;
      if (userCount === 0 && cloudSize >= MIN_DB_BYTES && !sessionLoadedFromCloud && !cloudCorrupt) {
        lastSyncError = 'refused_empty_overwrite';
        console.error('Refusing sync — would overwrite cloud DB with empty local copy');
        return;
      }
      if (
        cloudSize > buf.length + 2048 &&
        userCount <= 1 &&
        !sessionLoadedFromCloud &&
        !cloudCorrupt
      ) {
        lastSyncError = 'refused_stale_local';
        console.error('Refusing sync — cloud DB is larger than local');
        return;
      }
    }

    await put(BLOB_PATHNAME, buf, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/octet-stream'
    });
    cloudBlobExists = true;
    cloudRestoreOk = true;
    sessionLoadedFromCloud = true;
    cloudCorrupt = false;
    lastSyncAt = Date.now();
    lastSyncError = '';

    if (userCount > 0) {
      await put(BACKUP_PATHNAME, buf, {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/octet-stream'
      });
    }
    console.log('DB synced to blob', buf.length, 'bytes', userCount, 'users');
  } catch (e) {
    lastSyncError = e.message;
    console.error('DB blob sync failed:', e.message);
  }
}

export function hookDbPersist(database) {
  if (!hasBlobCredentials()) return;

  const originalPrepare = database.prepare.bind(database);
  const originalExec = database.exec.bind(database);

  database.prepare = function wrappedPrepare(sql) {
    const stmt = originalPrepare(sql);
    return {
      run(...args) {
        const result = stmt.run(...args);
        scheduleDbSync();
        return result;
      },
      get(...args) {
        return stmt.get(...args);
      },
      all(...args) {
        return stmt.all(...args);
      }
    };
  };

  database.exec = function wrappedExec(sql) {
    const result = originalExec(sql);
    scheduleDbSync();
    return result;
  };
}
