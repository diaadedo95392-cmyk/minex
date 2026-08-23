import { head, put } from '@vercel/blob';
import { writeFileSync, existsSync, statSync } from 'fs';
import { createReadStream } from 'fs';
import { discoverBlobEnv, hasBlobCredentials, getBlobCredentialMode } from './blobEnv.js';

const BLOB_PATHNAME = 'minex-db/minex.db';
const BACKUP_PATHNAME = 'minex-db/backups/latest.db';
const MIN_DB_BYTES = 8192;
let syncTimer = null;
let dbFilePath = '';
let cloudBlobExists = false;
let cloudRestoreOk = false;
let syncEnabled = false;
let blobSyncAllowed = false;
let sessionLoadedFromCloud = false;
let cloudCorrupt = false;
let userCountFn = () => 0;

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
        new Promise((_, reject) => setTimeout(() => reject(new Error('blob head timeout')), 8000))
      ]);
    } catch (e) {
      if (i >= retries - 1) throw e;
      await new Promise(r => setTimeout(r, 1000 * (i + 1)));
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
    throw new Error('Cloud database file is too small — refusing empty overwrite');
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

  try {
    let mainMeta = null;
    try {
      mainMeta = await headPath(BLOB_PATHNAME);
    } catch (e) {
      console.error('Blob head main failed:', e.message);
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
    console.error('Blob load failed:', e.message);
    return { loaded: false, existed: false, degraded: true };
  }
}

export function enableBlobSyncAfterFirstWrite() {
  if (!hasBlobCredentials()) return;
  if (blobSyncAllowed) return;
  blobSyncAllowed = true;
  scheduleDbSync();
}

export function scheduleDbSync() {
  if (!blobSyncAllowed) return;
  if (!hasBlobCredentials() || !dbFilePath || !syncEnabled) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncDbToBlob().catch(e => console.error('DB blob sync:', e.message));
  }, 1200);
}

export async function syncDbToBlob() {
  if (!blobSyncAllowed) return;
  if (!hasBlobCredentials() || !dbFilePath || !syncEnabled) return;
  if (!existsSync(dbFilePath)) return;

  const localSize = statSync(dbFilePath).size;
  const userCount = userCountFn();

  if (localSize < MIN_DB_BYTES && userCount === 0) {
    console.warn('Skip blob sync — local DB empty');
    return;
  }

  try {
    let cloudMeta = null;
    try {
      cloudMeta = await headPath(BLOB_PATHNAME, 2);
    } catch {
      cloudMeta = null;
    }

    if (cloudMeta?.url) {
      const cloudSize = Number(cloudMeta.size) || 0;
      if (userCount === 0 && cloudSize >= MIN_DB_BYTES && !sessionLoadedFromCloud && !cloudCorrupt) {
        console.error('Refusing sync — would overwrite cloud DB with empty local copy');
        return;
      }
      if (cloudSize > localSize + 2048 && userCount <= 1 && !sessionLoadedFromCloud && !cloudCorrupt) {
        console.error('Refusing sync — cloud DB is larger than local (possible stale instance)');
        return;
      }
    }

    const stream = createReadStream(dbFilePath);
    await put(BLOB_PATHNAME, stream, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true
    });
    cloudBlobExists = true;
    cloudRestoreOk = true;

    if (userCount > 0) {
      const backupStream = createReadStream(dbFilePath);
      await put(BACKUP_PATHNAME, backupStream, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true
      });
    }
  } catch (e) {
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
