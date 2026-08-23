import { head, put } from '@vercel/blob';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { createReadStream } from 'fs';

const BLOB_PATHNAME = 'minex-db/minex.db';
let syncTimer = null;
let dbFilePath = '';

export function setDbFilePath(path) {
  dbFilePath = path;
}

export async function loadDbFromBlob(targetPath) {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN) return false;
  try {
    const meta = await Promise.race([
      head(BLOB_PATHNAME),
      new Promise((_, reject) => setTimeout(() => reject(new Error('blob head timeout')), 8000))
    ]);
    if (!meta?.url) return false;
    const res = await fetch(meta.url);
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(targetPath, buf);
    console.log('Loaded database from Vercel Blob');
    return true;
  } catch (e) {
    console.warn('Blob load skipped:', e.message);
    return false;
  }
}

export function scheduleDbSync() {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN || !dbFilePath) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncDbToBlob().catch(e => console.error('DB blob sync:', e.message));
  }, 1500);
}

export async function syncDbToBlob() {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN || !dbFilePath) return;
  if (!existsSync(dbFilePath)) return;
  try {
    const stream = createReadStream(dbFilePath);
    await put(BLOB_PATHNAME, stream, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true
    });
  } catch (e) {
    console.error('DB blob sync failed:', e.message);
  }
}

export function hookDbPersist(database) {
  if (!process.env.VERCEL || !process.env.BLOB_READ_WRITE_TOKEN) return;
  const originalPrepare = database.prepare.bind(database);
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
}
