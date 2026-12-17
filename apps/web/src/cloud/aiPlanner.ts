import {
  RECOMMENDED_PACKS_BY_SUBJECT,
  type DocumentStyleTheme,
  type LayoutPreset,
  type Subject,
} from '@lectern/model';
import {
  fetchTextbookIndex,
  type ExerciseType,
  type OleqsBankUnitMeta,
  type TextbookIndex,
} from '@lectern/packs';
import type { BankAccess } from './bankSource.js';
import type { CreateHandoutSubmitPayload, DocMode, ExerciseLevel } from '../components/CreateProjectModal.js';
import type { SupabaseBackend } from '@lectern/cloud';

export interface CandidateModuleInfo {
  id: string;
  path: string;
  grade: number;
  stage: 'junior_high' | 'senior_high';
  subject: string;
  title: string;
}

export interface AiPlannedSpec {
  source: 'gemini' | 'local-fallback';
  model?: string;
  usage?: { promptTokens: number; candidatesTokens: number };
  docMode: DocMode;
  title: string;
  subject: Subject;
  grade: number;
  stage: 'junior_high' | 'senior_high';
  layout: LayoutPreset;
  styleTheme: DocumentStyleTheme;
  audience: string;
  selectedModulePaths: string[];
  bankUnitIds: string[];
  examLevels: ExerciseLevel[];
  examLevelCounts?: Partial<Record<ExerciseLevel, number>>;
  examTypeCounts: Partial<Record<ExerciseType, number>>;
  includeExamples: boolean;
  includeBasicExercises: boolean;
  includeDetail: boolean;
  avoidPracticed: boolean;
  reasoning: string;
  warnings: string[];
  /** 供確認卡顯示與勾選的候選模組清單 */
  candidateModules: CandidateModuleInfo[];
  /** 供確認卡顯示與勾選的候選題庫章節清單 */
  candidateBankUnits: OleqsBankUnitMeta[];
}

export function normalizeSubjectCode(raw: string): Subject {
  const s = raw.toLowerCase();
  if (s.includes('math') || s.includes('數學')) return 'math';
  if (s.includes('eng') || s.includes('英文') || s.includes('英語')) return 'english';
  if (s.includes('chi') || s.includes('國文') || s.includes('國語')) return 'chinese';
  if (
    s.includes('sci') ||
    s.includes('phy') ||
    s.includes('che') ||
    s.includes('bio') ||
    s.includes('earth') ||
    s.includes('自然') ||
    s.includes('理化') ||
    s.includes('物理') ||
    s.includes('化學') ||
    s.includes('生物') ||
    s.includes('地科')
  ) {
    return 'science';
  }
  if (
    s.includes('soc') ||
    s.includes('his') ||
    s.includes('geo') ||
    s.includes('civ') ||
    s.includes('社會') ||
    s.includes('歷史') ||
    s.includes('地理') ||
    s.includes('公民')
  ) {
    return 'social';
  }
  return 'math';
}

export function detectHintsFromPrompt(prompt: string): {
  docMode: DocMode;
  grade: number | null;
  subject: Subject | null;
  publisher: string | null;
  sectionCodes: string[];
} {
  const p = prompt.trim();
  const isExam = /考卷|小考|隨堂|測驗|段考|複習卷|考試|考題/.test(p);
  const docMode: DocMode = isExam ? 'exam' : 'handout';

  let grade: number | null = null;
  if (/國七|國一|七年級|7年級/.test(p)) grade = 7;
  else if (/國八|國二|八年級|8年級/.test(p)) grade = 8;
  else if (/國九|國三|九年級|9年級/.test(p)) grade = 9;
  else if (/高一|十年級|10年級/.test(p)) grade = 10;
  else if (/高二|十一年級|11年級/.test(p)) grade = 11;
  else if (/高三|十二年級|12年級/.test(p)) grade = 12;

  let subject: Subject | null = null;
  if (
    /數學|代數|幾何|方程式|函數|微積分|機率|三角|數列|向量|內積|外積|矩陣|對數|指數|多項式|圓與直線|圓錐曲線|排列|組合|極限|微分|積分|等差|等比|因式|畢氏|根式|不等式|坐標|統計/.test(
      p,
    )
  ) {
    subject = 'math';
  } else if (
    /理化|自然|物理|化學|生物|地科|地球科學|波動|力學|電學|磁學|光學|熱學|莫耳|酸鹼|氧化|遺傳|細胞|生態|板塊|天文|氣象|牛頓|電磁/.test(
      p,
    )
  ) {
    subject = 'science';
  } else if (/英文|英語|文法|克漏字|閱讀測驗|單字|片語|句型/.test(p)) subject = 'english';
  else if (/國文|文言文|古文|成語|修辭|詩詞|散文|小說/.test(p)) subject = 'chinese';
  else if (/歷史|地理|公民|社會|憲法|經濟|台灣史|中國史|世界史/.test(p)) subject = 'social';

  let publisher: string | null = null;
  if (/康軒/.test(p)) publisher = '康軒';
  else if (/翰林/.test(p)) publisher = '翰林';
  else if (/南一/.test(p)) publisher = '南一';
  else if (/龍騰/.test(p)) publisher = '龍騰';
  else if (/三民/.test(p)) publisher = '三民';
  else if (/泰宇/.test(p)) publisher = '泰宇';

  const sectionCodes = Array.from(p.matchAll(/(\d+-\d+)/g)).map((m) => m[1]);

  return { docMode, grade, subject, publisher, sectionCodes };
}

export function extractPromptKeywords(prompt: string): string[] {
  const cleaned = prompt
    .replace(
      /(幫我|請幫我|請|出一份|出|一份|一個|製作|產生|講義|複習講義|觀念講義|考卷|隨堂考|隨堂測驗|測驗卷|測驗|小考|段考|複習卷|應用|題目|選擇題|單選題|多選題|填充題|計算題|簡答題|單選|多選|填充|計算|簡答|偏基礎|基礎|進階|資優|簡單|困難|詳解|教師版|不要出寫過的|避開練習過的|國七|國八|國九|國一|國二|國三|高一|高二|高三|七年級|八年級|九年級|十年級|十一年級|十二年級|數學|理化|自然|物理|化學|生物|地科|英文|國文|社會|康軒|翰林|南一|龍騰|三民|泰宇|\d+-\d+|\d+\s*題|\d{3}班|[國高七八九十一二三0-9A-Za-z]{1,4}班)/g,
      ' ',
    )
    .replace(/[，。、；：！？（）()[\]\s]+/g, ' ')
    .trim();

  const keywords = new Set<string>();
  for (const chunk of cleaned.split(' ').filter(Boolean)) {
    if (chunk.length >= 2) keywords.add(chunk);
    if (/^[\u4e00-\u9fa5]+$/.test(chunk) && chunk.length > 2) {
      for (let i = 0; i <= chunk.length - 2; i++) {
        keywords.add(chunk.slice(i, i + 2));
        if (i <= chunk.length - 3) keywords.add(chunk.slice(i, i + 3));
      }
    }
  }
  return Array.from(keywords);
}

function scoreTextByKeywords(text: string, keywords: string[], sectionCodes: string[]): number {
  let score = 0;
  for (const code of sectionCodes) {
    if (text.includes(code)) score += 100;
  }
  for (const kw of keywords) {
    if (text.includes(kw)) {
      score += kw.length >= 3 ? 18 : 10;
    }
  }
  return score;
}

function flattenTextbookIndex(index: TextbookIndex): CandidateModuleInfo[] {
  const out: CandidateModuleInfo[] = [];
  for (const g of index.grades ?? []) {
    for (const sub of g.subjects ?? []) {
      const subjCode = normalizeSubjectCode(sub.subject);
      for (const u of sub.units ?? []) {
        for (const sec of u.sections ?? []) {
          out.push({
            id: sec.id,
            path: sec.module_path,
            grade: g.grade,
            stage: g.stage,
            subject: subjCode,
            title: `${sec.section_code} ${sec.section_title}（${u.semester}・${u.unit_title}）`,
          });
        }
      }
    }
  }
  return out;
}

export function filterModulesForPrompt(
  allModules: CandidateModuleInfo[],
  grade: number | null,
  subject: Subject | null,
  prompt: string,
  sectionCodes: string[] = [],
): CandidateModuleInfo[] {
  const keywords = extractPromptKeywords(prompt);
  const targetStage = grade ? (grade >= 10 ? 'senior_high' : 'junior_high') : null;

  let pool = allModules;
  if (subject) pool = pool.filter((m) => m.subject === subject);
  if (pool.length === 0) pool = allModules;

  const scored = pool.map((m) => {
    let score = scoreTextByKeywords(m.title, keywords, sectionCodes);
    if (grade && m.grade === grade) score += 6;
    else if (targetStage && m.stage === targetStage) score += 3;
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 35).map((x) => x.m);
}

function localHeuristicPlan(
  prompt: string,
  selectedAudience: string,
  candidateModules: CandidateModuleInfo[],
  candidateBankUnits: OleqsBankUnitMeta[],
  fallbackReason?: string,
): AiPlannedSpec {
  const hints = detectHintsFromPrompt(prompt);
  const grade = hints.grade ?? candidateModules[0]?.grade ?? 8;
  const stage: 'junior_high' | 'senior_high' = grade >= 10 ? 'senior_high' : 'junior_high';
  const subject: Subject = hints.subject ?? (candidateModules[0]?.subject as Subject) ?? 'math';

  // Match modules by section codes or keywords
  const keywords = extractPromptKeywords(prompt);
  let matchedMods = candidateModules.filter((m) =>
    hints.sectionCodes.some((code) => m.title.startsWith(`${code} `) || m.title.includes(` ${code} `)),
  );
  if (matchedMods.length === 0 && keywords.length > 0) {
    matchedMods = candidateModules
      .map((m) => ({ m, s: scoreTextByKeywords(m.title, keywords, hints.sectionCodes) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.m);
  }
  if (matchedMods.length === 0) {
    matchedMods = candidateModules.slice(0, 2);
  }
  matchedMods = matchedMods.slice(0, 4);

  // Match bank units if available
  let matchedBank = candidateBankUnits.filter((u) => {
    if (hints.publisher && !u.pub.includes(hints.publisher)) return false;
    return hints.sectionCodes.some((code) => u.code.includes(code) || u.ch.includes(code) || u.title.includes(code));
  });
  if (matchedBank.length === 0 && candidateBankUnits.length > 0) {
    matchedBank = candidateBankUnits
      .filter((u) => !hints.publisher || u.pub.includes(hints.publisher))
      .slice(0, 2);
  }
  matchedBank = matchedBank.slice(0, 4);

  // Parse question counts
  const singleMatch = prompt.match(/(?:單選|選擇)[題]?\s*(\d+)/);
  const fillMatch = prompt.match(/填充[題]?\s*(\d+)/);
  const calcMatch = prompt.match(/計算[題]?\s*(\d+)/);
  const shortMatch = prompt.match(/簡答[題]?\s*(\d+)/);
  const totalMatch = prompt.match(/(\d+)\s*題/);

  const examTypeCounts: Partial<Record<ExerciseType, number>> = {};
  if (singleMatch || fillMatch || calcMatch || shortMatch) {
    if (singleMatch) examTypeCounts.single_choice = Number(singleMatch[1]);
    if (fillMatch) examTypeCounts.fill_in = Number(fillMatch[1]);
    if (calcMatch) examTypeCounts.calculation = Number(calcMatch[1]);
    if (shortMatch) examTypeCounts.short_answer = Number(shortMatch[1]);
  } else if (hints.docMode === 'exam') {
    const total = totalMatch ? Math.min(40, Math.max(5, Number(totalMatch[1]))) : 15;
    const single = Math.round(total * 0.6);
    const fill = Math.round(total * 0.25);
    const calc = Math.max(0, total - single - fill);
    examTypeCounts.single_choice = single;
    if (fill > 0) examTypeCounts.fill_in = fill;
    if (calc > 0) examTypeCounts.calculation = calc;
  }

  let layout: LayoutPreset = hints.docMode === 'exam' ? 'exam-single' : 'handout';
  if (/B4|b4|段考/.test(prompt)) layout = 'exam-b4';
  else if (/雙欄/.test(prompt)) layout = 'exam-a4';

  const zhNum: Record<string, number> = {
    一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  };
  const parseCnt = (s: string) => (/^\d+$/.test(s) ? Number(s) : (zhNum[s] ?? 0));
  const extractLvlCnt = (lvlRegex: string): number => {
    const m1 = prompt.match(new RegExp(`(\\d+|[一二兩三四五六七八九十])\\s*題?\\s*(?:${lvlRegex})`));
    if (m1) return parseCnt(m1[1]);
    const m2 = prompt.match(new RegExp(`(?:${lvlRegex})\\s*(\\d+|[一二兩三四五六七八九十])\\s*題?`));
    if (m2) return parseCnt(m2[1]);
    return 0;
  };
  const basicCnt = extractLvlCnt('基礎|簡單');
  const interCnt = extractLvlCnt('中等|普通');
  const advCnt = extractLvlCnt('困難|進階|難|資優');
  const hasLevelCounts = basicCnt > 0 || interCnt > 0 || advCnt > 0;
  const examLevelCounts: Partial<Record<ExerciseLevel, number>> | undefined = hasLevelCounts
    ? {
        ...(basicCnt > 0 ? { basic: basicCnt } : {}),
        ...(interCnt > 0 ? { intermediate: interCnt } : {}),
        ...(advCnt > 0 ? { advanced: advCnt } : {}),
      }
    : undefined;

  const examLevels: ExerciseLevel[] = hasLevelCounts
    ? ([
        ...(basicCnt > 0 ? ['basic'] : []),
        ...(interCnt > 0 ? ['intermediate'] : []),
        ...(advCnt > 0 ? ['advanced'] : []),
      ] as ExerciseLevel[])
    : /進階|難|資優/.test(prompt)
      ? ['intermediate', 'advanced']
      : /基礎|簡單/.test(prompt)
        ? ['basic']
        : ['basic', 'intermediate'];

  const audienceMatch = prompt.match(/([國高七八九十一二三0-9A-Za-z\u4e00-\u9fa5]{2,8}班|\b\d{3}\b)/);
  const audience = selectedAudience || (audienceMatch ? audienceMatch[1] : '');

  const gradeLabels: Record<number, string> = { 7: '國七', 8: '國八', 9: '國九', 10: '高一', 11: '高二', 12: '高三' };
  const subLabels: Record<Subject, string> = {
    general: '綜合',
    math: '數學',
    science: '自然',
    chinese: '國文',
    english: '英文',
    social: '社會',
  };
  const modeLabel = hints.docMode === 'exam' ? '隨堂考卷' : '觀念講義';
  const title = `${gradeLabels[grade] ?? ''}${subLabels[subject]} ${matchedMods[0]?.title.split('（')[0] ?? ''} ${modeLabel}`.trim();

  const warnings: string[] = [
    fallbackReason
      ? `Gemini 呼叫失敗（${fallbackReason}），已自動切換為「本機關鍵字解析（備援）」。`
      : '目前使用「本機關鍵字解析（備援模式）」，您可在下方規格卡直接調整章節與題數。',
  ];
  if (candidateBankUnits.length === 0 && hints.docMode === 'exam') {
    warnings.push('尚未登入雲端段考題庫，將優先使用課本模組內建練習題出題。');
  }

  return {
    source: 'local-fallback',
    docMode: hints.docMode,
    title,
    subject,
    grade,
    stage,
    layout,
    styleTheme: 'buxiban',
    audience,
    selectedModulePaths: matchedMods.map((m) => m.path),
    bankUnitIds: matchedBank.map((u) => u.id),
    examLevels,
    examLevelCounts,
    examTypeCounts,
    includeExamples: true,
    includeBasicExercises: true,
    includeDetail: /詳解|教師版/.test(prompt),
    avoidPracticed: !/不避開|包含寫過/.test(prompt),
    reasoning: `已匹配 ${matchedMods.length} 個課綱觀念模組${matchedBank.length > 0 ? `與 ${matchedBank.length} 個歷屆段考章節` : ''}。`,
    warnings,
    candidateModules: matchedMods.length > 0 ? candidateModules.slice(0, 24) : [],
    candidateBankUnits: candidateBankUnits.slice(0, 24),
  };
}

async function extractEdgeError(error: unknown, data: unknown): Promise<string> {
  if (error) {
    const errObj = error as { message?: string; context?: Response };
    const ctx = errObj.context;
    if (ctx && typeof ctx.text === 'function') {
      const bodyText = await ctx.text().catch(() => '');
      return `HTTP ${ctx.status} ${bodyText || errObj.message || ''}`.trim();
    }
    return errObj.message || String(error);
  }
  const d = data as { error?: string; detail?: string } | null;
  if (d?.error) return `${d.error}${d.detail ? `: ${d.detail}` : ''}`;
  return 'unknown_error';
}

export async function generateAiPlan(params: {
  prompt: string;
  selectedAudience: string;
  bank: BankAccess;
  getBackend?: () => Promise<SupabaseBackend>;
}): Promise<AiPlannedSpec> {
  const { prompt, selectedAudience, bank, getBackend } = params;
  const index = await fetchTextbookIndex();
  const allModules = flattenTextbookIndex(index);

  let fallbackReason: string | undefined;

  // Step 1 & 2: Gemini-first 2-step planning when signed in
  if (getBackend && bank.state === 'ready') {
    try {
      const backend = await getBackend();

      // Step 1: Let Gemini classify intent (docMode, subject, stage, grade, publisher, counts, layout)
      const classifyRes = await backend.client.functions.invoke('ai-plan', {
        body: { mode: 'classify', prompt, selectedAudience },
      });

      if (!classifyRes.error && classifyRes.data?.plan) {
        const intent = classifyRes.data.plan;
        const subject = (intent.subject as Subject) || 'math';
        const grade = Number(intent.grade) || (intent.stage === 'senior_high' ? 10 : 8);
        const stage: 'junior_high' | 'senior_high' =
          intent.stage === 'senior_high' || grade >= 10 ? 'senior_high' : 'junior_high';
        const publisher = String(intent.publisher ?? '').trim();

        // Load FULL catalog for the classified stage + subject (no keyword guessing!)
        const stageModules = allModules.filter((m) => m.subject === subject && m.stage === stage);
        const catalogModules =
          stageModules.length > 0 ? stageModules : allModules.filter((m) => m.subject === subject);

        const gradesToLoad = stage === 'senior_high' ? [10, 11, 12] : [7, 8, 9];
        const lists = await Promise.all(gradesToLoad.map((g) => bank.source.index(g).catch(() => [])));
        let catalogBank = lists.flat().filter((u) => normalizeSubjectCode(u.subj) === subject);
        if (publisher) {
          const pubFiltered = catalogBank.filter((u) => u.pub.includes(publisher));
          if (pubFiltered.length > 0) catalogBank = pubFiltered;
        }
        // Sort matching grade first, keep compact list
        catalogBank.sort((a, b) => (a.g === grade ? 0 : 1) - (b.g === grade ? 0 : 1));
        const bankForSelect = catalogBank.slice(0, 60);

        // Step 2: Let Gemini pick exact module paths & bank unit IDs from the full stage+subject catalog
        const selectRes = await backend.client.functions.invoke('ai-plan', {
          body: {
            mode: 'select',
            prompt,
            intent: { docMode: intent.docMode, subject, stage, grade, publisher },
            textbookModules: catalogModules.map((m) => ({
              id: m.id,
              path: m.path,
              grade: m.grade,
              subject: m.subject,
              title: m.title,
            })),
            bankUnits: bankForSelect.map((u) => ({
              id: u.id,
              grade: u.g,
              subject: u.subj,
              publisher: u.pub,
              chapter: `${u.code} ${u.title}`.trim(),
            })),
          },
        });

        if (!selectRes.error && selectRes.data?.plan) {
          const sel = selectRes.data.plan;
          const typeCounts: Partial<Record<ExerciseType, number>> = {};
          if (Number(intent.singleChoice) > 0) typeCounts.single_choice = Number(intent.singleChoice);
          if (Number(intent.multiChoice) > 0) typeCounts.multi_choice = Number(intent.multiChoice);
          if (Number(intent.fillIn) > 0) typeCounts.fill_in = Number(intent.fillIn);
          if (Number(intent.shortAnswer) > 0) typeCounts.short_answer = Number(intent.shortAnswer);
          if (Number(intent.calculation) > 0) typeCounts.calculation = Number(intent.calculation);
          if (intent.docMode === 'exam' && Object.keys(typeCounts).length === 0) {
            typeCounts.single_choice = 8;
            typeCounts.fill_in = 4;
            typeCounts.calculation = 2;
          }

          const validPaths = new Set(allModules.map((m) => m.path));
          const validBankIds = new Set(catalogBank.map((u) => u.id));
          const selectedModulePaths = Array.isArray(sel.selectedModulePaths)
            ? sel.selectedModulePaths.filter((x: string) => validPaths.has(x))
            : [];
          const bankUnitIds = Array.isArray(sel.bankUnitIds)
            ? sel.bankUnitIds.filter((x: string) => validBankIds.has(x))
            : [];

          const selectedPathSet = new Set(selectedModulePaths);
          const uiModules = [
            ...allModules.filter((m) => selectedPathSet.has(m.path)),
            ...catalogModules.filter((m) => !selectedPathSet.has(m.path)),
          ].slice(0, 30);

          const selectedBankSet = new Set(bankUnitIds);
          const uiBankUnits = [
            ...catalogBank.filter((u) => selectedBankSet.has(u.id)),
            ...catalogBank.filter((u) => !selectedBankSet.has(u.id)),
          ].slice(0, 30);

          const u1 = classifyRes.data.usage ?? { promptTokens: 0, candidatesTokens: 0 };
          const u2 = selectRes.data.usage ?? { promptTokens: 0, candidatesTokens: 0 };

          const bCnt = Math.max(0, Number(intent.basicCount) || 0);
          const iCnt = Math.max(0, Number(intent.intermediateCount) || 0);
          const aCnt = Math.max(0, Number(intent.advancedCount) || 0);
          const hasLevelCounts = bCnt > 0 || iCnt > 0 || aCnt > 0;
          const examLevelCounts: Partial<Record<ExerciseLevel, number>> | undefined = hasLevelCounts
            ? {
                ...(bCnt > 0 ? { basic: bCnt } : {}),
                ...(iCnt > 0 ? { intermediate: iCnt } : {}),
                ...(aCnt > 0 ? { advanced: aCnt } : {}),
              }
            : undefined;
          const baseLevels: ExerciseLevel[] =
            Array.isArray(intent.examLevels) && intent.examLevels.length > 0
              ? intent.examLevels
              : ['basic', 'intermediate'];
          const examLevels: ExerciseLevel[] = hasLevelCounts
            ? ([
                ...(bCnt > 0 ? ['basic'] : []),
                ...(iCnt > 0 ? ['intermediate'] : []),
                ...(aCnt > 0 ? ['advanced'] : []),
              ] as ExerciseLevel[])
            : baseLevels;

          const rawAudience = String(intent.audience ?? selectedAudience ?? '').trim();
          const audience =
            !selectedAudience && /^(國[七八九一二三]|高[一二三]|學生|國二學生|國一學生|國三學生|高一學生|高二學生|高三學生)$/.test(rawAudience)
              ? ''
              : rawAudience;

          return {
            source: 'gemini',
            model: selectRes.data.model ?? classifyRes.data.model ?? 'gemini-3.5-flash-lite',
            usage: {
              promptTokens: (u1.promptTokens ?? 0) + (u2.promptTokens ?? 0),
              candidatesTokens: (u1.candidatesTokens ?? 0) + (u2.candidatesTokens ?? 0),
            },
            docMode: intent.docMode === 'exam' ? 'exam' : 'handout',
            title: String(sel.title || intent.title || 'AI 規劃講義'),
            subject,
            grade,
            stage,
            layout: intent.layout ?? (intent.docMode === 'exam' ? 'exam-single' : 'handout'),
            styleTheme: intent.styleTheme ?? 'buxiban',
            audience,
            selectedModulePaths,
            bankUnitIds,
            examLevels,
            examLevelCounts,
            examTypeCounts: typeCounts,
            includeExamples: intent.includeExamples !== false,
            includeBasicExercises: intent.includeBasicExercises !== false,
            includeDetail: /詳解|解析|含過程/.test(prompt) ? Boolean(intent.includeDetail) : false,
            avoidPracticed: intent.avoidPracticed !== false,
            reasoning: String(sel.reasoning || intent.reasoning || ''),
            warnings: Array.isArray(sel.warnings) ? sel.warnings.map(String) : [],
            candidateModules: uiModules,
            candidateBankUnits: uiBankUnits,
          };
        }
        fallbackReason = await extractEdgeError(selectRes.error, selectRes.data);
      } else {
        fallbackReason = await extractEdgeError(classifyRes.error, classifyRes.data);
      }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err);
    }
  }

  // Offline / unauthenticated / error fallback only
  const hints = detectHintsFromPrompt(prompt);
  const candidateModules = filterModulesForPrompt(
    allModules,
    hints.grade,
    hints.subject,
    prompt,
    hints.sectionCodes,
  );
  const promptKeywords = extractPromptKeywords(prompt);
  let candidateBankUnits: OleqsBankUnitMeta[] = [];
  if (bank.state === 'ready') {
    const gradesToLoad =
      hints.grade && hints.grade >= 10 ? [10, 11, 12] : hints.grade ? [hints.grade] : [8, 10, 11];
    try {
      const lists = await Promise.all(gradesToLoad.map((g) => bank.source.index(g).catch(() => [])));
      const bankList = lists.flat();
      let pool = hints.subject
        ? bankList.filter((u) => normalizeSubjectCode(u.subj) === hints.subject)
        : bankList;
      if (pool.length === 0) pool = bankList;
      candidateBankUnits = pool
        .map((u) => ({
          u,
          score: scoreTextByKeywords(`${u.code} ${u.title} ${u.ch} ${u.book}`, promptKeywords, hints.sectionCodes),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 30)
        .map((x) => x.u);
    } catch {
      candidateBankUnits = [];
    }
  }

  return localHeuristicPlan(prompt, selectedAudience, candidateModules, candidateBankUnits, fallbackReason);
}

export function specToCreatePayload(spec: AiPlannedSpec): CreateHandoutSubmitPayload {
  const selectedSectionIds = spec.candidateModules
    .filter((m) => spec.selectedModulePaths.includes(m.path))
    .map((m) => m.id);

  return {
    docMode: spec.docMode,
    manual: spec.selectedModulePaths.length === 0 && spec.bankUnitIds.length === 0,
    name: spec.title.trim() || 'AI 規劃文件',
    subject: spec.subject,
    enabledPacks: RECOMMENDED_PACKS_BY_SUBJECT[spec.subject] ?? ['math'],
    layout: spec.layout,
    styleTheme: spec.styleTheme,
    authorCredit: '',
    selectedModulePaths: spec.selectedModulePaths,
    selectedSectionIds,
    includeExamples: spec.includeExamples,
    includeBasicExercises: spec.includeBasicExercises,
    includeDetail: spec.includeDetail,
    examLevels: spec.examLevels,
    examLevelCounts: spec.examLevelCounts,
    examTypeCounts: spec.examTypeCounts,
    bankUnitIds: spec.bankUnitIds,
    audience: spec.audience.trim() || undefined,
    grade: spec.grade,
    stage: spec.stage,
  };
}
