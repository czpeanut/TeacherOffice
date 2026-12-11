#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import JSZip from 'jszip';
import {
  CURRENT_SCHEMA_VERSION,
  migrateChapterDoc,
  migrateProjectMeta,
  type ChapterDoc,
  type LayoutPreset,
} from '@lectern/model';
import { describeWordImportReport, importWordFileWithReport } from '@lectern/packs';
import { renderProjectToPrintHtml, type PrintEdition } from '@lectern/print';

function getArgValue(args: string[], flag: string, fallback?: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(`lectern CLI (schema v${CURRENT_SCHEMA_VERSION})`);
    console.log('Usage:');
    console.log(
      '  lectern export <archive.lectern> [--edition student|teacher|answer-sheet] [--layout handout|exam-a4|exam-b4|exam-single|booklet] [--out out.html]',
    );
    console.log('  lectern import <file.docx> [--out chapter.json]');
    process.exit(0);
  }

  if (cmd === 'export') {
    const inputPath = args[1];
    if (!inputPath) {
      console.error('Missing <archive.lectern> path');
      process.exit(1);
    }
    const edition = (getArgValue(args, '--edition', 'student') ?? 'student') as PrintEdition;
    const layout = getArgValue(args, '--layout') as LayoutPreset | undefined;
    const outPath = getArgValue(args, '--out', `${inputPath}.${edition}.html`)!;

    const bytes = await readFile(inputPath);
    const zip = await JSZip.loadAsync(bytes);
    const metaFile = zip.file('project.json');
    if (!metaFile) throw new Error('Missing project.json in .lectern archive');
    const meta = migrateProjectMeta(JSON.parse(await metaFile.async('string')));

    const chapters: ChapterDoc[] = [];
    for (const chMeta of meta.chapters) {
      const f = zip.file(`chapters/${chMeta.id}.json`);
      if (f) {
        chapters.push(migrateChapterDoc(JSON.parse(await f.async('string'))));
      }
    }

    const html = renderProjectToPrintHtml(meta, chapters, {
      edition,
      layout: layout ?? meta.layout,
    });
    await writeFile(outPath, html, 'utf-8');
    console.log(`Exported ${edition} HTML to ${outPath}`);
    return;
  }

  if (cmd === 'import') {
    const inputPath = args[1];
    if (!inputPath) {
      console.error('Missing <file.docx> path');
      process.exit(1);
    }
    const outPath = getArgValue(args, '--out', `${inputPath}.chapter.json`)!;
    const buf = await readFile(inputPath);
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const { doc, report } = await importWordFileWithReport(arrayBuffer, basename(inputPath));
    await writeFile(outPath, JSON.stringify(doc, null, 2), 'utf-8');
    console.log(`Imported ${inputPath} -> ${outPath} (OMML equations: ${report.ommlEquations}, MathType converted: ${report.mathTypeConverted}, MathType flagged: ${report.mathTypeObjects})`);
    const notice = describeWordImportReport(report);
    if (notice) console.warn(notice);
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
