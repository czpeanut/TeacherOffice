#!/usr/bin/env node
// 將 OLE-QS 匯出快照（data/export、data/export_senior）轉成課頁「依章節切分」的段考題庫。
// 用法：node scripts/oleqs/build-bank.mjs <OLE-QS repo 路徑>
// 輸出：apps/web/public/oleqs/{manifest.json, index/<J7|S10…>.json, units/<id>.json}
// 附圖題：先跑本腳本產生 apps/web/public/oleqs-img/needed.json，再跑 fetch-images.py 下載，最後重跑本腳本。
//        附圖不進 git（見 .gitignore），部署時由 GitHub Release「oleqs-img」下載；流程見 scripts/oleqs/README.md。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');
const src = resolve(process.argv[2] ?? join(repoRoot, '../czpeanut/ole-qs'));
const outDir = join(repoRoot, 'apps/web/public/oleqs');
const imgDir = join(repoRoot, 'apps/web/public/oleqs-img');
const imgSizes = existsSync(join(imgDir, 'sizes.json')) ? JSON.parse(readFileSync(join(imgDir, 'sizes.json'), 'utf8')) : {};
const imagesNeeded = new Set();
function imageKey(file) {
  return createHash('sha1').update(file.replace(/\\/g, '/').replace(/^\/+/, '')).digest('hex').slice(0, 16);
}

const SUBJECT_KEY = {
  數學: 'math',
  英語: 'english',
  國文: 'chinese',
  歷史: 'history',
  地理: 'geography',
  公民: 'civics',
  公民與社會: 'civics',
  生物: 'biology',
  理化: 'science',
  地科: 'earth_science',
  物理: 'physics',
  化學: 'chemistry',
};
const TYPE_KEY = {
  single: 'single_choice',
  multiple: 'multi_choice',
  fill: 'fill_in',
  calc: 'calculation',
  essay: 'short_answer',
};
const TYPES = ['single_choice', 'multi_choice', 'fill_in', 'calculation', 'short_answer'];
const LEVELS = ['basic', 'intermediate', 'advanced'];
const GRADE_LABEL = { 7: '七', 8: '八', 9: '九', 10: '高一', 11: '高二', 12: '高三' };
// 只收答案可信者：原卷答案卷，或兩個模型獨立作答一致（抽驗約 95%）
const TRUSTED_SOURCES = new Set(['answer_key_vlm', 'source_answer_key', 'answer_key', 'ai:gemini+qwen']);

function load(file) {
  return gunzipSync(readFileSync(file))
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function subjectKeyOf(q, level) {
  if (q.subject === '自然' && level === 'J' && q.sub_subject === '地科') return 'science';
  return SUBJECT_KEY[q.sub_subject ?? ''] ?? SUBJECT_KEY[q.subject] ?? null;
}

/** 題幹清理：去掉原卷殘留的「(　) 10.」題號與作答括號 */
function cleanStem(stem) {
  return stem
    .replace(/^\s*[（(]\s*[）)]\s*/, '')
    .replace(/^\s*\d{1,3}\s*[.．、]\s*/, '')
    .replace(/^\s*[（(]\s*[）)]\s*/, '')
    .trim();
}

function answerText(q, type) {
  const a = (q.answer ?? []).map((x) => String(x).trim()).filter(Boolean);
  if (a.length === 0) return '';
  if (type === 'single_choice' || type === 'multi_choice') return a.map((x) => `(${x.toUpperCase()})`).join('');
  return a.join('；');
}

function levelOf(q, rank) {
  if (typeof q.difficulty === 'number') return q.difficulty <= 2 ? 'basic' : q.difficulty === 3 ? 'intermediate' : 'advanced';
  // 無難度標記：依在原卷大題中的位置（段考題多半由易到難）
  return rank < 0.4 ? 'basic' : rank < 0.8 ? 'intermediate' : 'advanced';
}

function sourceLabel(q) {
  const sem = q.semester === 1 ? '上' : q.semester === 2 ? '下' : '';
  const g = GRADE_LABEL[q.grade] ?? `${q.grade}年級`;
  return `${q.year ?? ''} ${q.city ?? ''}${q.school_short ?? ''} ${g}${sem}第${q.exam_seq ?? ''}次段考`.trim();
}

const naturalCode = (s) => s.replace(/\d+/g, (d) => d.padStart(4, '0'));

if (!existsSync(join(src, 'data/export/questions.jsonl.gz'))) {
  console.error(`找不到 OLE-QS 快照：${src}/data/export`);
  process.exit(1);
}

const units = new Map();
const stats = { read: 0, kept: 0, withImage: 0, imageMissing: 0, image: 0, group: 0, untrusted: 0, figureText: 0, noUnit: 0, type: 0, dup: 0, rejected: 0 };
const manifestSrc = {};

for (const [level, dir] of [
  ['J', 'data/export'],
  ['S', 'data/export_senior'],
]) {
  const qs = load(join(src, dir, 'questions.jsonl.gz'));
  manifestSrc[level] = JSON.parse(readFileSync(join(src, dir, 'manifest.json'), 'utf8')).exported_at;
  // 原卷各大題題數，用來估計位置難度
  const sectionSize = new Map();
  for (const q of qs) {
    const k = `${q.paper_id}|${q.section}`;
    sectionSize.set(k, Math.max(sectionSize.get(k) ?? 0, q.number ?? 0));
  }
  const sectionOrder = new Map();
  for (const q of [...qs].sort((a, b) => (a.number ?? 0) - (b.number ?? 0))) {
    const k = `${q.paper_id}|${q.section}`;
    const list = sectionOrder.get(k) ?? [];
    list.push(q.id);
    sectionOrder.set(k, list);
  }

  for (const q of qs) {
    stats.read++;
    if (q.status === 'rejected' || q.status === 'held') { stats.rejected++; continue; }
    if (q.group_id) { stats.group++; continue; }
    // 選項是圖的題目暫不收；題幹／共用附圖轉成 figure
    if ((q.options ?? []).some((o) => o.image)) { stats.image++; continue; }
    const stemImages = [...(q.shared_images ?? []), ...(q.images ?? [])].map((i) => i.file);
    if (!q.unit?.code || !q.unit?.title) { stats.noUnit++; continue; }
    const type = TYPE_KEY[q.type];
    if (!type) { stats.type++; continue; }
    if (q.answer_status === 'disputed' || !TRUSTED_SOURCES.has(q.answer_source ?? '') || !(q.answer ?? []).length) {
      stats.untrusted++;
      continue;
    }
    // 題幹提到附圖但沒有圖（擷取時漏圖），不收
    if (!stemImages.length && /如圖|附圖|下圖|右圖|左圖|上圖|圖中|圖\s*\(?[一二三四1-9]/.test(q.stem)) { stats.figureText++; continue; }
    const options = (q.options ?? []).map((o) => `(${o.label}) ${String(o.text ?? '').trim()}`);
    if ((type === 'single_choice' || type === 'multi_choice') && options.length < 2) { stats.type++; continue; }
    const subj = subjectKeyOf(q, level);
    if (!subj) { stats.type++; continue; }
    let im;
    if (stemImages.length) {
      stemImages.forEach((f) => imagesNeeded.add(f));
      im = stemImages.map((f) => {
        const key = imageKey(f);
        const size = imgSizes[key];
        return size ? [key, size[0], size[1]] : null;
      });
      if (im.some((x) => !x)) { stats.imageMissing++; continue; }
    }

    const u = q.unit;
    const key = [level, q.grade, level === 'J' ? q.semester : 0, subj, u.publisher ?? '', u.book ?? '', u.code, u.title].join('|');
    let unit = units.get(key);
    if (!unit) {
      const hash = createHash('sha1').update(key).digest('hex').slice(0, 10);
      unit = {
        id: `${level}${q.grade}-${hash}`,
        lv: level,
        g: q.grade,
        s: level === 'J' ? q.semester : 0,
        subj,
        pub: u.publisher && u.publisher !== '標準' ? u.publisher : '',
        book: u.book ?? '',
        ch: u.chapter ?? '',
        code: u.code,
        title: u.title,
        questions: [],
        papers: [],
        paperIndex: new Map(),
        seen: new Set(),
      };
      units.set(key, unit);
    }
    const stem = cleanStem(q.stem);
    const sig = (stem + options.join('')).replace(/\s+/g, '');
    if (unit.seen.has(sig)) { stats.dup++; continue; }
    unit.seen.add(sig);

    const secKey = `${q.paper_id}|${q.section}`;
    const order = sectionOrder.get(secKey) ?? [q.id];
    const rank = order.length > 1 ? order.indexOf(q.id) / (order.length - 1) : 0;
    const verified = q.answer_status === 'verified';
    let pi = unit.paperIndex.get(q.paper_id);
    if (pi === undefined) {
      pi = unit.papers.length;
      unit.papers.push([q.paper_id, sourceLabel(q)]);
      unit.paperIndex.set(q.paper_id, pi);
    }
    const item = {
      k: q.id.startsWith(`${q.paper_id}_`) ? q.id.slice(q.paper_id.length + 1) : q.id,
      p: pi,
      t: type,
      l: levelOf(q, rank),
      q: stem,
      a: answerText(q, type),
    };
    if (options.length) item.o = options;
    if (q.explanation) item.e = q.explanation;
    if (verified) item.v = 1;
    if (im) { item.im = im; stats.withImage++; }
    unit.questions.push(item);
    stats.kept++;
  }
}

// 輸出（先寫到暫存資料夾，完成後替換）
const tmp = `${outDir}.tmp`;
rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, 'units'), { recursive: true });
mkdirSync(join(tmp, 'index'), { recursive: true });
const byIndex = new Map();
for (const unit of units.values()) {
  const counts = Object.fromEntries(TYPES.map((t) => [t, [0, 0, 0]]));
  unit.questions.sort((a, b) => LEVELS.indexOf(a.l) - LEVELS.indexOf(b.l) || a.p - b.p || a.k.localeCompare(b.k));
  for (const q of unit.questions) counts[q.t][LEVELS.indexOf(q.l)]++;
  const n = Object.fromEntries(Object.entries(counts).filter(([, v]) => v.some(Boolean)));
  const { questions, papers, seen: _seen, paperIndex: _pi, ...meta } = unit;
  writeFileSync(join(tmp, 'units', `${unit.id}.json`), JSON.stringify({ ...meta, papers, questions }));
  const idxKey = `${unit.lv}${unit.g}`;
  const list = byIndex.get(idxKey) ?? [];
  list.push({ ...meta, n, total: questions.length });
  byIndex.set(idxKey, list);
}
const indexFiles = {};
for (const [k, list] of byIndex) {
  list.sort(
    (a, b) =>
      a.subj.localeCompare(b.subj) ||
      a.pub.localeCompare(b.pub) ||
      a.s - b.s ||
      a.book.localeCompare(b.book) ||
      naturalCode(a.code).localeCompare(naturalCode(b.code)),
  );
  writeFileSync(join(tmp, 'index', `${k}.json`), JSON.stringify({ units: list }));
  indexFiles[k] = list.length;
}
writeFileSync(
  join(tmp, 'manifest.json'),
  JSON.stringify(
    {
      schema: 1,
      source: 'czpeanut/OLE-QS data/export*',
      exported_at: manifestSrc,
      questions: stats.kept,
      units: units.size,
      index: indexFiles,
      images: stats.withImage,
      filters: '排除選項附圖題、缺圖題、題組、品管剔除、爭議答案與非「答案卷／雙模型一致」答案',
    },
    null,
    1,
  ),
);
rmSync(outDir, { recursive: true, force: true });
renameSync(tmp, outDir);
mkdirSync(imgDir, { recursive: true });
writeFileSync(join(imgDir, 'needed.json'), JSON.stringify([...imagesNeeded].sort()));
console.log(JSON.stringify({ ...stats, units: units.size, indexFiles }, null, 1));
