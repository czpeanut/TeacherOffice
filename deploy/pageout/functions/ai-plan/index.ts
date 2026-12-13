// Supabase Edge Function: ai-plan
// Parses a teacher's natural-language request into a structured PageOut handout/exam plan using Gemini.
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
  prompt: string;
  selectedAudience?: string;
  textbookModules: CandidateModule[];
  bankUnits?: CandidateBankUnit[];
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    docMode: { type: 'STRING', enum: ['handout', 'exam'] },
    title: { type: 'STRING' },
    subject: { type: 'STRING', enum: ['math', 'science', 'chinese', 'english', 'social'] },
    grade: { type: 'INTEGER' },
    layout: {
      type: 'STRING',
      enum: ['handout', 'booklet', 'worksheet', 'exam-single', 'exam-a4', 'exam-b4'],
    },
    styleTheme: {
      type: 'STRING',
      enum: ['buxiban', 'magazine', 'notebook', 'textbook', 'academic'],
    },
    audience: { type: 'STRING' },
    selectedModulePaths: { type: 'ARRAY', items: { type: 'STRING' } },
    bankUnitIds: { type: 'ARRAY', items: { type: 'STRING' } },
    examLevels: {
      type: 'ARRAY',
      items: { type: 'STRING', enum: ['basic', 'intermediate', 'advanced'] },
    },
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
    'title',
    'subject',
    'grade',
    'layout',
    'styleTheme',
    'selectedModulePaths',
    'bankUnitIds',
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

    // Enforce beta allowlist if deployed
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
      '請根據老師的需求，從提供的課本觀念模組清單（selectedModulePaths）與段考題庫章節清單（bankUnitIds）中挑選出最符合的項目，並設定版面、題型配比與難度。',
      '規則：',
      '1. 只能從提供的清單挑選 path 或 id，不可捏造不存在的路徑或 ID。',
      '2. 若老師要出「考卷／小考／隨堂考／段考」，docMode 設為 "exam"，layout 依需求選 exam-single（預設）、exam-a4（雙欄小考）或 exam-b4（B4 橫式段考）。',
      '3. 若老師要出「講義／複習講義／重點整理」，docMode 設為 "handout"，layout 選 handout（預設）、booklet 或 worksheet。',
      '4. 若老師未指定難度，examLevels 預設 ["basic", "intermediate"]；偏基礎則 ["basic"]；進階／資優則 ["intermediate", "advanced"]。',
      '5. 若老師提到「不要出寫過的／避開練習過的」，avoidPracticed 設為 true（預設 true）。',
      '6. 若老師未指定版本（康軒/翰林/南一）而題庫有多版本，請選最常見版本並在 warnings 提醒老師可微調。',
      '7. reasoning 請用繁體中文簡短說明你選了哪些章節與配題邏輯（1～2 句）。',
    ].join('\n');

    const userContent = [
      `老師需求：${prompt}`,
      body.selectedAudience ? `目前預設施測對象：${body.selectedAudience}` : '目前預設施測對象：未指定',
      '',
      '【可選課本觀念模組 (path | grade subject | title)】',
      modulesText || '（無）',
      '',
      '【可選歷屆段考題庫章節 (id | grade subject publisher | chapter)】',
      bankText || '（未登入雲端題庫或無候選章節）',
    ].join('\n');

    const candidateModels = [
      geminiModel,
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.5-flash-lite',
    ].filter((m, i, arr) => m && arr.indexOf(m) === i);

    let geminiRes: Response | null = null;
    let usedModel = geminiModel;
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
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      });
      if (res.ok) {
        geminiRes = res;
        break;
      }
      lastErrText = await res.text();
      if (res.status !== 404 && res.status !== 400) {
        return new Response(JSON.stringify({ error: 'gemini_api_error', detail: lastErrText.slice(0, 400) }), {
          status: 502,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
    }

    if (!geminiRes) {
      return new Response(JSON.stringify({ error: 'gemini_api_error', detail: lastErrText.slice(0, 400) }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const geminiJson = await geminiRes.json();
    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const plan = JSON.parse(rawText);
    const usage = geminiJson?.usageMetadata ?? {};

    return new Response(
      JSON.stringify({
        plan,
        model: usedModel,
        usage: {
          promptTokens: usage.promptTokenCount ?? 0,
          candidatesTokens: usage.candidatesTokenCount ?? 0,
        },
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      },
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
