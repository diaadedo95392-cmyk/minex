import { head, put } from '@vercel/blob';
import { readFileSync, writeFileSync, existsSync, statSync } from 'fs';
import { createReadStream } from 'fs';

const BLOB_PATHNAME = 'minex-db/minex.db';
const MIN_DB_BYTES = 4096;
let syncTimer = null;
let dbFilePath = '';
let cloudBlobExists = false;
let cloudRestoreOk = false;
let syncEnabled = false;

export function setDbFilePath(path) {
  dbFilePath = path;
}

export function isCloudDbReady() {
  return cloudRestoreOk || syncEnabled;
}

async function headBlob(retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      return await Promise.race([
        head(BLOB_PATHNAME),
        new Promise((_, reject) => setTimeout(() => reject(new Error('blob head timeout')), 12000))
      ]);
    } catch (e) {
      if (i >= retries - 1) throw e;
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  return null;
}

export async function loadDbFromBlob(targetPath) {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN) {
    return { loaded: false, existed: false };
  }

  try {
    const meta = await headBlob();
    if (!meta?.url) {
      cloudBlobExists = false;
      syncEnabled = true;
      return { loaded: false, existed: false };
    }

    cloudBlobExists = true;

    const res = await fetch(meta.url);
    if (!res.ok) {
      throw new Error(`Blob download failed (${res.status})`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < MIN_DB_BYTES) {
      throw new Error('Cloud database file is too small — refusing empty overwrite');
    }
    writeFileSync(targetPath, buf);
    cloudRestoreOk = true;
    syncEnabled = true;
    console.log('Loaded database from Vercel Blob', buf.length, 'bytes');
    return { loaded: true, existed: true };
  } catch (e) {
    console.error('Blob load failed:', e.message);
    if (cloudBlobExists) {
      throw new Error('Could not restore database from cloud storage. Retry in a minute.');
    }
    syncEnabled = true;
    return { loaded: false, existed: false };
  }
}

export function scheduleDbSync() {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN || !dbFilePath || !syncEnabled) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncDbToBlob().catch(e => console.error('DB blob sync:', e.message));
  }, 800);
}

export async function syncDbToBlob() {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN || !dbFilePath || !syncEnabled) return;
  if (!existsSync(dbFilePath)) return;

  try {
    const size = statSync(dbFilePath).size;
    if (cloudBlobExists && size < MIN_DB_BYTES) {
      console.warn('Skip blob sync — local DB too small, would wipe cloud data');
      return;
    }
    const stream = createReadStream(dbFilePath);
    await put(BLOB_PATHNAME, stream, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true
    });
    cloudBlobExists = true;
    cloudRestoreOk = true;
  } catch (e) {
    console.error('DB blob sync failed:', e.message);
  }
}

export function hookDbPersist(database) {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN) return;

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
