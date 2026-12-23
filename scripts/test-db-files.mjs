// Copies the files of production Storage into the LOCAL test database's Storage.
// Run by scripts/test-db.sh INSIDE the local storage container (docker exec), so
// the files go straight into its volume. Not meant to be run by hand.
//
// stdin: one JSON object per line, from the local storage.objects (restored from
// the production dump): { b: bucket, n: name, v: version, size, mime, cc }.
// env:   PROD_URL, PROD_APIKEY (publishable key), PROD_TOKEN (a signed-in user's
//        access token, read from the production app's session file — never refreshed).
//
// Each file is written where the storage server looks for it —
// <root>/<bucket>/<name>/<version> — so it matches the restored row and stays valid
// across later syncs (the same production object keeps its version). A file that is
// already there with the right size is skipped: only new objects are downloaded.
//
// Production is only read (GET). Exit code 3: the token expired — get a fresh one
// and run again; the files already copied are kept.
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as readline from 'node:readline';

const xattr = await import('/app/node_modules/fs-xattr/index.js');

const ROOT = process.env.STORAGE_ROOT ?? '/mnt/stub/stub';
const { PROD_URL, PROD_APIKEY, PROD_TOKEN } = process.env;
if (!PROD_URL || !PROD_APIKEY || !PROD_TOKEN) {
  console.error('PROD_URL, PROD_APIKEY and PROD_TOKEN are required');
  process.exit(2);
}
const CONCURRENCY = 6;

const objects = [];
for await (const line of readline.createInterface({ input: process.stdin })) {
  if (line.trim()) objects.push(JSON.parse(line));
}

function targetOf(o) {
  const parts = [o.b, ...o.n.split('/')];
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return null;
  const file = path.join(ROOT, ...parts, ...(o.v ? [o.v] : []));
  return file.startsWith(ROOT + '/') ? file : null;
}

const stats = { copied: 0, skipped: 0, missing: 0, failed: 0, bytes: 0 };
const failures = [];
let expired = false;

async function copy(o) {
  const file = targetOf(o);
  if (!file) {
    stats.failed++;
    failures.push(`${o.b}/${o.n}: unsafe path`);
    return;
  }
  try {
    const st = await fsp.stat(file);
    if (o.size == null || st.size === Number(o.size)) {
      stats.skipped++;
      return;
    }
  } catch {
    // not there yet
  }
  const url = `${PROD_URL}/storage/v1/object/authenticated/${encodeURIComponent(o.b)}/${o.n.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, { headers: { apikey: PROD_APIKEY, Authorization: `Bearer ${PROD_TOKEN}` } });
  if (res.status === 401 || res.status === 403) {
    const body = await res.text();
    if (/exp|jwt|token/i.test(body)) {
      expired = true;
      return;
    }
    stats.failed++;
    failures.push(`${o.b}/${o.n}: ${res.status} ${body.slice(0, 120)}`);
    return;
  }
  if (res.status === 404 || res.status === 400) {
    // Listed in the table but gone from production's storage: nothing to copy.
    stats.missing++;
    return;
  }
  if (!res.ok) {
    stats.failed++;
    failures.push(`${o.b}/${o.n}: HTTP ${res.status}`);
    return;
  }
  const data = Buffer.from(await res.arrayBuffer());
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const staged = path.join(path.dirname(file), `.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`);
  await fsp.writeFile(staged, data);
  if (o.mime) xattr.setAttributeSync(staged, 'user.supabase.content-type', o.mime);
  if (o.cc) xattr.setAttributeSync(staged, 'user.supabase.cache-control', o.cc);
  await fsp.rename(staged, file);
  stats.copied++;
  stats.bytes += data.length;
}

let next = 0;
let done = 0;
async function worker() {
  while (!expired && next < objects.length) {
    const o = objects[next++];
    try {
      await copy(o);
    } catch (e) {
      stats.failed++;
      failures.push(`${o.b}/${o.n}: ${e?.message ?? e}`);
    }
    done++;
    if (done % 200 === 0) process.stderr.write(`  ${done}/${objects.length}…\n`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

console.log(JSON.stringify({ total: objects.length, ...stats, expired, failures: failures.slice(0, 20) }));
process.exit(expired ? 3 : 0);
