#!/usr/bin/env node
// 把 build-bank.mjs 的產物（.oleqs-build/bank、.oleqs-build/img）寫入 Supabase：
//   pageout.bank_unit／bank_question（同批次 upsert 後刪除舊批次）、bucket pageout-bank 的 img/<鍵>.webp。
// 需要環境變數（或 repo 根目錄 .env.local，不提交）：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY。
// 正式同步由 GitHub Actions「Sync OLE-QS bank」執行；金鑰放 GitHub Secrets，不貼到對話。
// 用法：node scripts/oleqs/upload-bank.mjs [--dry-run]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bankDir = join(repoRoot, '.oleqs-build/bank');
const imgDir = join(repoRoot, '.oleqs-build/img');
const dryRun = process.argv.includes('--dry-run');
const BUCKET = 'pageout-bank';

function loadEnv() {
  const file = join(repoRoot, '.env.local');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

// ---------- 讀取建置產物 ----------
const manifest = JSON.parse(readFileSync(join(bankDir, 'manifest.json'), 'utf8'));
const batch = new Date().toISOString();
const unitRows = [];
const questionRows = [];
const imageKeys = new Set();
for (const file of readdirSync(join(bankDir, 'index')).sort()) {
  const { units } = JSON.parse(readFileSync(join(bankDir, 'index', file), 'utf8'));
  units.forEach((meta, ord) => {
    const unit = JSON.parse(readFileSync(join(bankDir, 'units', `${meta.id}.json`), 'utf8'));
    unitRows.push({
      id: meta.id, lv: meta.lv, g: meta.g, s: meta.s, subj: meta.subj, pub: meta.pub, book: meta.book,
      ch: meta.ch, code: meta.code, title: meta.title, n: meta.n, total: meta.total, ord, batch,
    });
    for (const q of unit.questions) {
      const [paperId, label] = unit.papers[q.p] ?? ['', ''];
      (q.im ?? []).forEach(([key]) => imageKeys.add(key));
      questionRows.push({
        id: paperId && !q.k.startsWith(paperId) ? `${paperId}_${q.k}` : q.k,
        unit_id: meta.id, t: q.t, l: q.l, src: label, q: q.q, o: q.o ?? null, a: q.a, e: q.e ?? null,
        v: q.v === 1, im: q.im ?? null, batch,
      });
    }
  });
}
const missing = [...imageKeys].filter((k) => !existsSync(join(imgDir, `${k}.webp`)));
console.log(JSON.stringify({ units: unitRows.length, questions: questionRows.length, images: imageKeys.size, missing: missing.length }));
if (missing.length) {
  console.error('缺少附圖檔，請先跑 fetch-images.py 再重跑 build-bank.mjs');
  process.exit(1);
}
if (new Set(questionRows.map((q) => q.id)).size !== questionRows.length) {
  console.error('題目 id 重複');
  process.exit(1);
}
if (dryRun) process.exit(0);

// ---------- Supabase REST ----------
loadEnv();
const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('需要 SUPABASE_URL 與 SUPABASE_SERVICE_ROLE_KEY（GitHub Secrets 或 .env.local）');
  process.exit(1);
}
const auth = { apikey: key, Authorization: `Bearer ${key}` };

async function call(path, init, attempt = 0) {
  const res = await fetch(`${url}${path}`, { ...init, headers: { ...auth, ...init.headers } });
  if (res.ok) return res;
  const body = await res.text();
  if (attempt < 3 && (res.status >= 500 || res.status === 429)) {
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    return call(path, init, attempt + 1);
  }
  throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${body.slice(0, 300)}`);
}

const db = (path, init = {}) =>
  call(`/rest/v1/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'Content-Profile': 'pageout', 'Accept-Profile': 'pageout', ...init.headers },
  });

async function upsert(table, rows, size) {
  for (let i = 0; i < rows.length; i += size) {
    await db(table, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + size)),
    });
    if ((i / size) % 20 === 0) console.log(`${table} ${Math.min(i + size, rows.length)}/${rows.length}`);
  }
}

async function listImages() {
  const have = new Set();
  for (let offset = 0; ; offset += 1000) {
    const res = await call(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: 'img', limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    const items = await res.json();
    items.forEach((it) => have.add(it.name.replace(/\.webp$/, '')));
    if (items.length < 1000) return have;
  }
}

async function uploadImages() {
  const have = await listImages();
  const todo = [...imageKeys].filter((k) => !have.has(k));
  console.log(`附圖：已有 ${have.size}，需上傳 ${todo.length}`);
  let done = 0;
  const worker = async () => {
    for (let k = todo.pop(); k; k = todo.pop()) {
      await call(`/storage/v1/object/${BUCKET}/img/${k}.webp`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/webp', 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' },
        body: readFileSync(join(imgDir, `${k}.webp`)),
      });
      if (++done % 1000 === 0) console.log(`附圖 ${done}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}

await uploadImages();
await upsert('bank_unit', unitRows, 500);
await upsert('bank_question', questionRows, 1000);
await db(`bank_question?batch=neq.${encodeURIComponent(batch)}`, { method: 'DELETE' });
await db(`bank_unit?batch=neq.${encodeURIComponent(batch)}`, { method: 'DELETE' });
await upsert('bank_meta', [{ k: 'snapshot', v: { ...manifest, images: imageKeys.size, synced_at: batch } }], 1);
console.log('同步完成');
