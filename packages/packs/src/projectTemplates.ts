import type { ChapterDoc, LayoutPreset, Subject, SubjectPack } from '@lectern/model';

export interface ProjectTemplate {
  id: string;
  name: string;
  desc: string;
  subject: Subject;
  layout: LayoutPreset;
  enabledPacks: SubjectPack[];
  defaultScope: string;
  buildChapterContent: (scope: string) => ChapterDoc['content'];
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'blank',
    name: '空白講義／文件',
    desc: '乾淨空白的 A4 編輯頁，自由從零編寫',
    subject: 'general',
    layout: 'handout',
    enabledPacks: [],
    defaultScope: '第一單元講義',
    buildChapterContent: (scope) => [
      {
        type: 'section',
        attrs: { level: 1, numbered: true },
        content: [{ type: 'text', text: scope || '第 1 章' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '在此開始編寫您的教材內容…' }],
      },
    ],
  },
  {
    id: 'exam-standard',
    name: '段考／小考標準試卷',
    desc: '含校名標頭、單選題、行內填空、素養題組與教師詳解',
    subject: 'general',
    layout: 'exam-a4',
    enabledPacks: [],
    defaultScope: '114上第一次段考',
    buildChapterContent: (scope) => [
      {
        type: 'examHeader',
        attrs: {
          schoolName: '範例中學',
          examTitle: scope || '114學年度第1學期第一次段考',
          subjectLabel: '試卷',
          showStudentFields: true,
          showScoreBox: true,
          bindingLine: true,
        },
      },
      {
        type: 'section',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '一、單一選擇題（每題 5 分，共 20 分）' }],
      },
      {
        type: 'exercise',
        attrs: { id: 'ex-tpl-1', points: 5 },
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '請在此輸入第一題題目敘述，點擊下方選項左側即可設定正解：' }],
          },
          {
            type: 'choices',
            attrs: {
              multiple: false,
              columns: 2,
              items: [
                { id: 'a', content: [{ type: 'text', text: '選項 A' }], isCorrect: true },
                { id: 'b', content: [{ type: 'text', text: '選項 B' }], isCorrect: false },
                { id: 'c', content: [{ type: 'text', text: '選項 C' }], isCorrect: false },
                { id: 'd', content: [{ type: 'text', text: '選項 D' }], isCorrect: false },
              ],
            },
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '(A)' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '教師詳解：切換上方「學生版／教師版」即可隱藏或顯示此區塊。' }] }],
          },
        ],
      },
      {
        type: 'section',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '二、填充題（每格 5 分）' }],
      },
      {
        type: 'exercise',
        attrs: { id: 'ex-tpl-2', points: 5 },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '臺灣最高峰為 ' },
              { type: 'cloze', attrs: { answer: '玉山', index: 1 } },
              { type: 'text', text: '，海拔約 3952 公尺。' },
            ],
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '玉山' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '學生版會自動顯示空格，教師版顯示紅字答案。' }] }],
          },
        ],
      },
      {
        type: 'section',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '三、素養題組與計算題' }],
      },
      {
        type: 'questionGroup',
        attrs: { id: 'qg-tpl-1', title: '閱讀情境題組', keepTogether: true },
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '請在此貼上題組共用文章、圖表或數據資料…' }],
          },
          {
            type: 'exercise',
            attrs: { id: 'ex-tpl-3', points: 10 },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '(1) 請說明您的推論過程：' }] },
              { type: 'answerSpace', attrs: { mode: 'lines', amount: 4 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'math-handout',
    name: '數學單元講義範本',
    desc: '含重點公式框、例題示範、隨堂練習與計算作答空間',
    subject: 'math',
    layout: 'handout',
    enabledPacks: ['math'],
    defaultScope: '第一章：多項式與根式運算',
    buildChapterContent: (scope) => [
      {
        type: 'section',
        attrs: { level: 1, numbered: true },
        content: [{ type: 'text', text: scope || '第一章：數學單元講義' }],
      },
      {
        type: 'callout',
        attrs: { variant: 'formula', title: '重點一：核心公式整理' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '一元二次方程式 ' },
              { type: 'mathInline', attrs: { latex: 'ax^2 + bx + c = 0' } },
              { type: 'text', text: ' 的公式解為：' },
            ],
          },
        ],
      },
      {
        type: 'mathBlock',
        attrs: { latex: 'x = \\dfrac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', numbered: false },
      },
      {
        type: 'example',
        attrs: { id: 'ex-math-1', title: '基礎計算示範' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '解方程式 ' },
              { type: 'mathInline', attrs: { latex: 'x^2 - 5x + 6 = 0' } },
              { type: 'text', text: '。' },
            ],
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: 'x = 2 或 3' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: '因式分解得 ' },
                  { type: 'mathInline', attrs: { latex: '(x - 2)(x - 3) = 0' } },
                  { type: 'text', text: '，故 x = 2 或 3。' },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'exercise',
        attrs: { id: 'q-math-1', points: 10 },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '【隨堂練習】解方程式 ' },
              { type: 'mathInline', attrs: { latex: '2x^2 - 3x - 2 = 0' } },
              { type: 'text', text: '。' },
            ],
          },
          { type: 'answerSpace', attrs: { mode: 'lines', amount: 5 } },
        ],
      },
    ],
  },
  {
    id: 'chinese-handout',
    name: '國文課文講義範本',
    desc: '含題解作者、原文注釋對照框、注音標註與作文方格紙',
    subject: 'chinese',
    layout: 'handout',
    enabledPacks: ['chinese'],
    defaultScope: '第一課：古文選讀講義',
    buildChapterContent: (scope) => [
      {
        type: 'section',
        attrs: { level: 1, numbered: true },
        content: [{ type: 'text', text: scope || '第一課：課文講義' }],
      },
      {
        type: 'callout',
        attrs: { variant: 'keypoint', title: '一、題解與作者簡介' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '請在此填寫本課寫作背景、題旨與作者生平重點。' }] },
        ],
      },
      {
        type: 'callout',
        attrs: { variant: 'classical-note', title: '二、課文原文與注釋對照' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '【原文】請輸入課文段落，例如：' },
              { type: 'zhuyin', attrs: { base: '學', bopomofo: 'ㄒㄩㄝˊ', vertical: false } },
              { type: 'text', text: '而時習之，不亦說乎？' },
            ],
          },
          { type: 'paragraph', content: [{ type: 'text', text: '【注釋】說：通「悅」，喜悅。' }] },
        ],
      },
      {
        type: 'exercise',
        attrs: { id: 'q-chi-1', points: 10 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '【短文寫作練習】請用 50 字說明本段給你的啟發：' }] },
          { type: 'answerSpace', attrs: { mode: 'grid-chinese', amount: 4 } },
        ],
      },
    ],
  },
  {
    id: 'english-handout',
    name: '英文單元與克漏字範本',
    desc: '含單字片語、連動克漏字題組、四選一選項與四線練習格',
    subject: 'english',
    layout: 'handout',
    enabledPacks: ['english'],
    defaultScope: 'Unit 1 Reading & Cloze',
    buildChapterContent: (scope) => [
      {
        type: 'section',
        attrs: { level: 1, numbered: true },
        content: [{ type: 'text', text: scope || 'Unit 1: Reading & Grammar' }],
      },
      {
        type: 'callout',
        attrs: { variant: 'keypoint', title: 'Part A. Key Vocabulary & Phrases' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '1. essential (adj.) 必要的；不可或缺的' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '2. take advantage of 善加利用' }] },
        ],
      },
      {
        type: 'questionGroup',
        attrs: { id: 'qg-eng-1', title: 'Part B. Cloze Test 克漏字測驗', keepTogether: true },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Developing a daily reading habit is ' },
              { type: 'cloze', attrs: { answer: 'essential', index: 1 } },
              { type: 'text', text: ' for building strong vocabulary.' },
            ],
          },
          {
            type: 'exercise',
            attrs: { id: 'q-eng-1', points: 2 },
            content: [
              {
                type: 'choices',
                attrs: {
                  multiple: false,
                  columns: 4,
                  items: [
                    { id: 'a', content: [{ type: 'text', text: 'essential' }], isCorrect: true },
                    { id: 'b', content: [{ type: 'text', text: 'harmful' }], isCorrect: false },
                    { id: 'c', content: [{ type: 'text', text: 'careless' }], isCorrect: false },
                    { id: 'd', content: [{ type: 'text', text: 'trivial' }], isCorrect: false },
                  ],
                },
              },
            ],
          },
        ],
      },
      {
        type: 'exercise',
        attrs: { id: 'q-eng-2', points: 5 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Part C. Sentence Writing Practice:' }] },
          { type: 'answerSpace', attrs: { mode: 'four-line-english', amount: 3 } },
        ],
      },
    ],
  },
  {
    id: 'science-handout',
    name: '自然／理化複習講義範本',
    desc: '含 mhchem 化學反應式、實驗器材步驟框與素養練習題',
    subject: 'science',
    layout: 'handout',
    enabledPacks: ['science', 'math'],
    defaultScope: '單元三：酸鹼鹽與化學反應',
    buildChapterContent: (scope) => [
      {
        type: 'section',
        attrs: { level: 1, numbered: true },
        content: [{ type: 'text', text: scope || '單元三：酸鹼中和反應' }],
      },
      {
        type: 'callout',
        attrs: { variant: 'keypoint', title: '實驗目的與器材清單' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '器材：錐形瓶、滴定管、酚酞指示劑、稀鹽酸、氫氧化鈉溶液。' }] },
        ],
      },
      {
        type: 'mathBlock',
        attrs: { latex: 'HCl + NaOH -> NaCl + H2O', chemistry: true, numbered: false },
      },
      {
        type: 'exercise',
        attrs: { id: 'q-sci-1', points: 5 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '酸鹼中和反應屬於吸熱還是放熱反應？請簡述原因：' }] },
          { type: 'answerSpace', attrs: { mode: 'lines', amount: 3 } },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '放熱反應' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '酸鹼中和會釋放熱量，使溶液溫度上升，屬於放熱反應。' }] }],
          },
        ],
      },
    ],
  },
];
