// Supabase Edge Function: ai-plan
// Parses a teacher's natural-language request into a structured PageOut handout/exam plan using Gemini.
// Supports 2-step flow:
//   1) mode: 'classify' -> Gemini infers subject, stage, grade, docMode, layout, counts (no catalog needed)
//   2) mode: 'select'   -> Gemini picks exact textbookModules & bankUnits from the full stage+subject catalog
// Deploy: supabase functions deploy ai-plan
// Secret: supabase secrets set GEMINI_API_KEY=your_key

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface CandidateModule {
  id: string;
  path: string;
  grade: number;
  subject: string;
  title: string;
}

interface CandidateBankUnit {
  id: string;
  grade: number;
  subject: string;
  publisher: string;
  chapter: string;
}

interface PlanRequestBody {
  mode?: 'classify' | 'select' | 'full';
  prompt: string;
  selectedAudience?: string;
  intent?: Record<string, unknown>;
  textbookModules?: CandidateModule[];
  bankUnits?: CandidateBankUnit[];
}

const CLASSIFY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    docMode: { type: 'STRING', enum: ['handout', 'exam'] },
    subject: { type: 'STRING', enum: ['math', 'science', 'chinese', 'english', 'social'] },
    stage: { type: 'STRING', enum: ['junior_high', 'senior_high'] },
    grade: { type: 'INTEGER' },
    publisher: { type: 'STRING' },
    title: { type: 'STRING' },
    layout: {
      type: 'STRING',
      enum: ['handout', 'booklet', 'worksheet', 'exam-single', 'exam-a4', 'exam-b4'],
    },
    styleTheme: {
      type: 'STRING',
      enum: ['buxiban', 'magazine', 'notebook', 'textbook', 'academic'],
    },
    audience: { type: 'STRING' },
    examLevels: {
      type: 'ARRAY',
      items: { type: 'STRING', enum: ['basic', 'intermediate', 'advanced'] },
    },
    basicCount: { type: 'INTEGER' },
    intermediateCount: { type: 'INTEGER' },
    advancedCount: { type: 'INTEGER' },
    singleChoice: { type: 'INTEGER' },
    multiChoice: { type: 'INTEGER' },
    fillIn: { type: 'INTEGER' },
    shortAnswer: { type: 'INTEGER' },
    calculation: { type: 'INTEGER' },
    trueFalse: { type: 'INTEGER' },
    includeExamples: { type: 'BOOLEAN' },
    includeBasicExercises: { type: 'BOOLEAN' },
    includeDetail: { type: 'BOOLEAN' },
    avoidPracticed: { type: 'BOOLEAN' },
    reasoning: { type: 'STRING' },
    warnings: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: [
    'docMode',
    'subject',
    'stage',
    'grade',
    'title',
    'layout',
    'styleTheme',
    'examLevels',
    'singleChoice',
    'fillIn',
    'calculation',
    'includeExamples',
    'includeBasicExercises',
    'includeDetail',
    'avoidPracticed',
    'reasoning',
  ],
};

const SELECT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    selectedModulePaths: { type: 'ARRAY', items: { type: 'STRING' } },
    bankUnitIds: { type: 'ARRAY', items: { type: 'STRING' } },
    title: { type: 'STRING' },
    reasoning: { type: 'STRING' },
    warnings: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['selectedModulePaths', 'bankUnitIds', 'title', 'reasoning'],
};

const FULL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    ...CLASSIFY_SCHEMA.properties,
    selectedModulePaths: { type: 'ARRAY', items: { type: 'STRING' } },
    bankUnitIds: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: [...CLASSIFY_SCHEMA.required, 'selectedModulePaths', 'bankUnitIds'],
};

async function callGemini(
  geminiKey: string,
  candidateModels: string[],
  systemPrompt: string,
  userContent: string,
  responseSchema: Record<string, unknown>,
) {
  let geminiRes: Response | null = null;
  let usedModel = candidateModels[0] ?? 'gemini-3.5-flash-lite';
  let lastErrText = '';

  for (const model of candidateModels) {
    usedModel = model;
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const res = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userContent }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    });
    if (res.ok) {
      geminiRes = res;
      break;
    }
    lastErrText = await res.text();
    if (res.status !== 404 && res.status !== 400) {
      return { ok: false as const, error: lastErrText.slice(0, 400) };
    }
  }

  if (!geminiRes) {
    return { ok: false as const, error: lastErrText.slice(0, 400) };
  }

  const geminiJson = await geminiRes.json();
  const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  const parsed = JSON.parse(rawText);
  const usage = geminiJson?.usageMetadata ?? {};
  return {
    ok: true as const,
    parsed,
    model: usedModel,
    usage: {
      promptTokens: usage.promptTokenCount ?? 0,
      candidatesTokens: usage.candidatesTokenCount ?? 0,
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'missing_authorization' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
    const geminiModel = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'gemini_not_configured' }), {
        status: 503,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !userData?.user) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const { data: allowed, error: betaErr } = await supabase.schema('pageout').rpc('beta_allowed');
    if (!betaErr && allowed === false) {
      return new Response(JSON.stringify({ error: 'beta_not_allowed' }), {
        status: 403,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as PlanRequestBody;
    const prompt = String(body.prompt ?? '').trim();
    if (!prompt) {
      return new Response(JSON.stringify({ error: 'empty_prompt' }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const candidateModels = [
      geminiModel,
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.5-flash-lite',
    ].filter((m, i, arr) => m && arr.indexOf(m) === i);

    const mode = body.mode ?? 'full';

    if (mode === 'classify') {
      const systemPrompt = [
        '你是「課頁 PageOut」的台灣國高中（108課綱）講義與考卷規劃師。',
        '請直接從老師的自然語言需求中，精準判讀：',
        '1. docMode：若提到「考卷／小考／隨堂考／測驗／段考／複習卷」設為 "exam"，否則（講義／重點／複習講義）設為 "handout"。',
        '2. subject：從數學（math）、自然（science，含物理/化學/生物/地科）、國文（chinese）、英文（english）、社會（social，含歷史/地理/公民）中擇一。',
        '3. stage 與 grade：國中為 junior_high（7=國七, 8=國八, 9=國九），高中為 senior_high（10=高一, 11=高二, 12=高三）。若未指明但單元明顯屬高中（如向量、微積分、指對數）請選 senior_high。',
        '4. layout：exam 預設 exam-single（雙欄小考選 exam-a4，B4 段考選 exam-b4）；handout 預設 handout。',
        '5. examLevels 與難度配比（basicCount, intermediateCount, advancedCount）：若老師指定各難度題數（例如「五題基礎，兩題中等，三題困難」），請分別填入 basicCount=5, intermediateCount=2, advancedCount=3，並將所有非零難度放入 examLevels；若未指定配比則三者皆為 0，examLevels 預設 ["basic", "intermediate"]（偏基礎 ["basic"]；進階／資優 ["intermediate", "advanced"]）。',
        '6. 題型題數（singleChoice, multiChoice, fillIn, shortAnswer, calculation, trueFalse）：若為 exam 且未指定題數，預設出約 12–15 題合理配比；若為 handout 題數皆為 0。',
        '7. includeDetail：預設為 false（只出題目與簡答）；只有當老師明確要求「附詳解／含詳解／附解析」時才設為 true。',
        '8. avoidPracticed：預設 true（除非老師說不避開寫過的）。',
        '9. audience：只有當老師明確指定班級代號（如 801班、高一忠）或上方已有預設施測對象時才填入；若只說「國二」「高一」則留空字串 ""。',
        '10. publisher：若老師有提到康軒／翰林／南一／龍騰／三民／泰宇則填入，否則空字串。',
        '11. warnings：此步驟尚未載入題庫清單，請固定回傳空陣列 []，勿警告題庫為空。',
      ].join('\n');

      const userContent = [
        `老師需求：${prompt}`,
        body.selectedAudience ? `目前預設施測對象：${body.selectedAudience}` : '目前預設施測對象：未指定',
      ].join('\n');

      const result = await callGemini(geminiKey, candidateModels, systemPrompt, userContent, CLASSIFY_SCHEMA);
      if (!result.ok) {
        return new Response(JSON.stringify({ error: 'gemini_api_error', detail: result.error }), {
          status: 502,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ plan: result.parsed, model: result.model, usage: result.usage }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
      );
    }

    if (mode === 'select') {
      const modulesText = (body.textbookModules ?? [])
        .map((m) => `${m.path}|g${m.grade}|${m.title}`)
        .join('\n');

      const bankText = (body.bankUnits ?? [])
        .map((u) => `${u.id}|g${u.grade}|${u.publisher || '-'}|${u.chapter}`)
        .join('\n');

      const systemPrompt = [
        '你是「課頁 PageOut」的台灣國高中講義與考卷規劃師。',
        '請從下方提供的【完整同科課綱觀念模組】與【歷屆段考題庫章節】中，精準挑出最符合老師需求的項目：',
        '1. 只能從提供的清單挑選 path 或 id，不可捏造。',
        '2. 即使老師說錯年級（例如把高二「平面向量」說成高一），只要單元內容相符仍應選取該模組與對應題庫章節。',
        '3. 觀念模組（selectedModulePaths）通常選 1～3 個最核心的節次；題庫章節（bankUnitIds）可選 1～4 個相符章節（若多版本擇一常見版本並在 warnings 說明）。',
        '4. reasoning 請用繁體中文 1～2 句簡述選取的單元與理由。',
      ].join('\n');

      const userContent = [
        `老師需求：${prompt}`,
        body.intent ? `已解析規格：${JSON.stringify(body.intent)}` : '',
        '',
        '【可選課本觀念模組 (path|grade|title)】',
        modulesText || '（無）',
        '',
        '【可選歷屆段考題庫章節 (id|grade|publisher|chapter)】',
        bankText || '（無）',
      ].join('\n');

      const result = await callGemini(geminiKey, candidateModels, systemPrompt, userContent, SELECT_SCHEMA);
      if (!result.ok) {
        return new Response(JSON.stringify({ error: 'gemini_api_error', detail: result.error }), {
          status: 502,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ plan: result.parsed, model: result.model, usage: result.usage }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
      );
    }

    // Backwards-compatible single-shot fallback
    const modulesText = (body.textbookModules ?? [])
      .slice(0, 120)
      .map((m) => `${m.path} | g${m.grade} ${m.subject} | ${m.title}`)
      .join('\n');

    const bankText = (body.bankUnits ?? [])
      .slice(0, 120)
      .map((u) => `${u.id} | g${u.grade} ${u.subject} ${u.publisher} | ${u.chapter}`)
      .join('\n');

    const systemPrompt = [
      '你是「課頁 PageOut」的台灣國高中講義與考卷規劃師。',
      '請根據老師的需求，從提供的課本觀念模組清單與段考題庫章節清單中挑選出最符合的項目，並設定版面、題型配比與難度。',
    ].join('\n');

    const userContent = [
      `老師需求：${prompt}`,
      body.selectedAudience ? `目前預設施測對象：${body.selectedAudience}` : '目前預設施測對象：未指定',
      '',
      '【可選課本觀念模組】',
      modulesText || '（無）',
      '',
      '【可選歷屆段考題庫章節】',
      bankText || '（無）',
    ].join('\n');

    const result = await callGemini(geminiKey, candidateModels, systemPrompt, userContent, FULL_SCHEMA);
    if (!result.ok) {
      return new Response(JSON.stringify({ error: 'gemini_api_error', detail: result.error }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({ plan: result.parsed, model: result.model, usage: result.usage }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'internal_error', detail: err instanceof Error ? err.message : String(err) }),
      {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      },
    );
  }
});
