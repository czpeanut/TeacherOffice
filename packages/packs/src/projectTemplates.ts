import type { ChapterDoc, LayoutPreset, Subject, SubjectPack } from '@lectern/model';

function makeTableNode(headers: string[], rows: string[][]) {
  return {
    type: 'table' as const,
    content: [
      {
        type: 'tableRow',
        content: headers.map((h) => ({
          type: 'tableHeader',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: h }] }],
        })),
      },
      ...rows.map((row) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: 'tableCell',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: cell }] }],
        })),
      })),
    ],
  };
}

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
    id: 'exam-standard',
    name: '段考／小考標準試卷（含完整範例題）',
    desc: '含校名標頭、真實單選題、填充題、素養題組與教師詳解',
    subject: 'math',
    layout: 'exam-a4',
    enabledPacks: ['math'],
    defaultScope: '114學年度第1學期第一次段考 8年級數學',
    buildChapterContent: (scope) => [
      {
        type: 'examHeader',
        attrs: {
          schoolName: '臺中市立範例國民中學',
          examTitle: scope || '114學年度第1學期第一次定期評量',
          subjectLabel: '數學科',
          showStudentFields: true,
          showScoreBox: true,
          bindingLine: true,
        },
      },
      {
        type: 'heading',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '一、單一選擇題（每題 4 分，共 12 分）' }],
      },
      {
        type: 'exercise',
        attrs: { id: 'ex-tpl-1', points: 4 },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '已知 ' },
              { type: 'mathInline', attrs: { latex: 'a = 2020 \\times 2024' } },
              { type: 'text', text: '、' },
              { type: 'mathInline', attrs: { latex: 'b = 2000^2 + 2000 \\times 44 + 22^2' } },
              { type: 'text', text: '，請比較 ' },
              { type: 'mathInline', attrs: { latex: 'a' } },
              { type: 'text', text: '、' },
              { type: 'mathInline', attrs: { latex: 'b' } },
              { type: 'text', text: ' 的大小關係。' },
            ],
          },
          {
            type: 'choices',
            attrs: {
              multiple: false,
              columns: 4,
              items: [
                { id: 'a', text: 'a > b', isCorrect: false },
                { id: 'b', text: 'a < b', isCorrect: true },
                { id: 'c', text: 'a = b', isCorrect: false },
                { id: 'd', text: '無法比較', isCorrect: false },
              ],
            },
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '(B)' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: '利用乘法公式：' },
                  { type: 'mathInline', attrs: { latex: 'a = (2022 - 2)(2022 + 2) = 2022^2 - 4' } },
                  { type: 'text', text: '，而 ' },
                  { type: 'mathInline', attrs: { latex: 'b = (2000 + 22)^2 = 2022^2' } },
                  { type: 'text', text: '，故 a < b，選 (B)。' },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'exercise',
        attrs: { id: 'ex-tpl-2', points: 4 },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '若多項式 ' },
              { type: 'mathInline', attrs: { latex: 'A = 3x^2 - 5x + 2' } },
              { type: 'text', text: ' 與 ' },
              { type: 'mathInline', attrs: { latex: 'B = -x^2 + 4x - 7' } },
              { type: 'text', text: '，則 ' },
              { type: 'mathInline', attrs: { latex: 'A - B' } },
              { type: 'text', text: ' 的結果為何？' },
            ],
          },
          {
            type: 'choices',
            attrs: {
              multiple: false,
              columns: 2,
              items: [
                { id: 'a', text: '4x² - 9x + 9', isCorrect: true },
                { id: 'b', text: '2x² - x - 5', isCorrect: false },
                { id: 'c', text: '4x² - x - 5', isCorrect: false },
                { id: 'd', text: '2x² - 9x + 9', isCorrect: false },
              ],
            },
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '(A)' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'mathInline', attrs: { latex: 'A - B = (3 - (-1))x^2 + (-5 - 4)x + (2 - (-7)) = 4x^2 - 9x + 9' } },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '二、填充題（每格 4 分）' }],
      },
      {
        type: 'exercise',
        attrs: { id: 'ex-tpl-3', points: 4 },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '計算 ' },
              { type: 'mathInline', attrs: { latex: '\\sqrt{48} - \\sqrt{12} + \\sqrt{27}' } },
              { type: 'text', text: ' 的值為 ' },
              { type: 'cloze', attrs: { answer: '5√3', index: 1 } },
              { type: 'text', text: '。' },
            ],
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '5√3' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'mathInline', attrs: { latex: '4\\sqrt{3} - 2\\sqrt{3} + 3\\sqrt{3} = 5\\sqrt{3}' } },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2, numbered: true },
        content: [{ type: 'text', text: '三、素養題組與計算題' }],
      },
      {
        type: 'questionGroup',
        attrs: { id: 'qg-tpl-1', title: '校園花圃面積設計', keepTogether: true },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '學校計畫在長方形廣場中央開闢一塊邊長為 ' },
              { type: 'mathInline', attrs: { latex: '(x + 5)' } },
              { type: 'text', text: ' 公尺的正方形花圃，周圍鋪設寬度皆為 2 公尺的步道。' },
            ],
          },
          {
            type: 'figure',
            attrs: {
              kind: 'svg',
              widthPercent: 60,
              caption: '花圃與外圍步道平面示意圖（單位：公尺）',
              svgMarkup: `<svg viewBox="0 0 260 170" width="240" height="156" xmlns="http://www.w3.org/2000/svg"><rect x="45" y="15" width="140" height="140" fill="#f1f5f9" stroke="#0f172a" stroke-width="2"/><rect x="75" y="45" width="80" height="80" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="4 3"/><text x="115" y="89" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">花圃 (x+5)</text><text x="115" y="34" text-anchor="middle" font-size="11" fill="#334155">步道寬 2</text><text x="115" y="143" text-anchor="middle" font-size="11" fill="#334155">步道寬 2</text><text x="60" y="89" text-anchor="middle" font-size="11" fill="#334155">2</text><text x="170" y="89" text-anchor="middle" font-size="11" fill="#334155">2</text></svg>`,
            },
          },
          {
            type: 'exercise',
            attrs: { id: 'ex-tpl-4', points: 6 },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '請以 x 的多項式表示步道的總面積，並化簡。' }] },
              { type: 'answerSpace', attrs: { mode: 'lines', amount: 4 } },
              {
                type: 'solution',
                attrs: { teacherOnly: true, shortAnswer: '8x + 56 平方公尺' },
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      { type: 'mathInline', attrs: { latex: '(x + 9)^2 - (x + 5)^2 = 4(2x + 14) = 8x + 56' } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'math-handout',
    name: '數學單元講義範本（含完整例題）',
    desc: '含重點公式框、幾何圖解、比較表、完整例題解析與作答空間',
    subject: 'math',
    layout: 'handout',
    enabledPacks: ['math'],
    defaultScope: '乘法公式與多項式',
    buildChapterContent: (scope) => [
      {
        type: 'titleBar',
        attrs: {
          unitLabel: '單元 1',
          title: scope || '乘法公式與多項式',
          subtitle: '8年級數學｜教師講義',
        },
      },
      {
        type: 'subtitleBar',
        attrs: {
          tag: '壹',
          title: '重點觀念與核心公式',
          note: '必考觀念',
        },
      },
      {
        type: 'callout',
        attrs: { variant: 'concept', title: '觀念一：和與差的平方公式' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '1. 和的平方公式：' },
              { type: 'mathInline', attrs: { latex: '(a + b)^2 = a^2 + 2ab + b^2' } },
            ],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '2. 差的平方公式：' },
              { type: 'mathInline', attrs: { latex: '(a - b)^2 = a^2 - 2ab + b^2' } },
            ],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '3. 平方差公式：' },
              { type: 'mathInline', attrs: { latex: '(a + b)(a - b) = a^2 - b^2' } },
            ],
          },
        ],
      },
      {
        type: 'figure',
        attrs: {
          kind: 'svg',
              widthPercent: 60,
          caption: '圖解：(a + b)² = a² + 2ab + b² 幾何面積分割示意圖',
          svgMarkup: `<svg viewBox="0 0 260 175" width="240" height="160" xmlns="http://www.w3.org/2000/svg"><rect x="40" y="20" width="140" height="140" fill="#ffffff" stroke="#0f172a" stroke-width="2"/><line x1="130" y1="20" x2="130" y2="160" stroke="#0f172a" stroke-width="1.5"/><line x1="40" y1="110" x2="180" y2="110" stroke="#0f172a" stroke-width="1.5"/><rect x="130" y="20" width="50" height="90" fill="#f1f5f9" stroke="#0f172a" stroke-width="1"/><rect x="40" y="110" width="90" height="50" fill="#f1f5f9" stroke="#0f172a" stroke-width="1"/><text x="85" y="13" text-anchor="middle" font-size="12" font-weight="bold">a</text><text x="155" y="13" text-anchor="middle" font-size="12" font-weight="bold">b</text><text x="27" y="68" text-anchor="middle" font-size="12" font-weight="bold">a</text><text x="27" y="138" text-anchor="middle" font-size="12" font-weight="bold">b</text><text x="85" y="70" text-anchor="middle" font-size="15" font-weight="bold">a²</text><text x="155" y="70" text-anchor="middle" font-size="13">ab</text><text x="85" y="140" text-anchor="middle" font-size="13">ab</text><text x="155" y="140" text-anchor="middle" font-size="13" font-weight="bold">b²</text></svg>`,
        },
      },
      makeTableNode(
        ['公式名稱', '標準展開式', '常見易錯點提醒'],
        [
          ['和的平方', '(a + b)² = a² + 2ab + b²', '不可漏掉中間項 +2ab'],
          ['差的平方', '(a - b)² = a² - 2ab + b²', '末項為 +b²，不是 -b²'],
          ['平方差公式', '(a + b)(a - b) = a² - b²', '只有兩項，沒有中間項 2ab'],
        ],
      ),
      {
        type: 'subtitleBar',
        attrs: {
          tag: '貳',
          title: '精選例題演練',
          note: '教師講解＋學生演練',
        },
      },
      {
        type: 'example',
        attrs: { id: 'ex-math-1', title: '利用乘法公式簡化計算' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '計算下列各式的值：(1) ' },
              { type: 'mathInline', attrs: { latex: '199^2' } },
              { type: 'text', text: '　(2) ' },
              { type: 'mathInline', attrs: { latex: '203 \\times 197' } },
            ],
          },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '(1) 39601 (2) 39991' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: '(1) ' },
                  { type: 'mathInline', attrs: { latex: '(200 - 1)^2 = 40000 - 400 + 1 = 39601' } },
                ],
              },
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: '(2) ' },
                  { type: 'mathInline', attrs: { latex: '(200 + 3)(200 - 3) = 40000 - 9 = 39991' } },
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
              { type: 'text', text: '【隨堂練習】計算 ' },
              { type: 'mathInline', attrs: { latex: '998^2 - 4' } },
              { type: 'text', text: ' 的值。' },
            ],
          },
          { type: 'answerSpace', attrs: { mode: 'lines', amount: 4 } },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '996000' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'mathInline', attrs: { latex: '998^2 - 2^2 = (998 + 2)(998 - 2) = 1000 \\times 996 = 996000' } },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'chinese-handout',
    name: '國文課文講義範本（論語選讀）',
    desc: '含題解作者、原文注釋對照框、注音標註、閱讀題組與作文方格紙',
    subject: 'chinese',
    layout: 'handout',
    enabledPacks: ['chinese'],
    defaultScope: '第一課：論語選讀',
    buildChapterContent: (scope) => [
      {
        type: 'titleBar',
        attrs: {
          unitLabel: '第一課',
          title: scope || '論語選讀',
          subtitle: '國中國文｜教師講義',
        },
      },
      {
        type: 'callout',
        attrs: { variant: 'keypoint', title: '一、題解與作者簡介' },
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: '《論語》為儒家重要經典，由孔子弟子及其再傳弟子記錄孔子與弟子應對之言行，全書共二十篇，採語錄體寫成。',
              },
            ],
          },
        ],
      },
      {
        type: 'callout',
        attrs: { variant: 'classical-note', title: '二、課文原文與注釋對照' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '【原文】子曰：「' },
              { type: 'zhuyin', attrs: { base: '學', bopomofo: 'ㄒㄩㄝˊ', vertical: false } },
              { type: 'text', text: '而時習之，不亦' },
              { type: 'zhuyin', attrs: { base: '說', bopomofo: 'ㄩㄝˋ', vertical: false } },
              { type: 'text', text: '乎？有朋自遠方來，不亦樂乎？」' },
            ],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '【注釋】時習：按時溫習。說：音 ㄩㄝˋ，通「悅」，喜悅。' }],
          },
        ],
      },
      makeTableNode(
        ['核心德目', '論語原典金句', '核心精神說明'],
        [
          ['學習態度', '學而時習之，不亦說乎', '溫故知新，體會學習樂趣'],
          ['恕道精神', '己所不欲，勿施於人', '推己及人，尊重他人感受'],
          ['學思並重', '學而不思則罔，思而不學則殆', '學習與思考缺一不可'],
        ],
      ),
      {
        type: 'exercise',
        attrs: { id: 'q-chi-1', points: 10 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '【短文寫作練習】請用 50 字說明「學而時習之」對現代學習的啟發：' }] },
          { type: 'answerSpace', attrs: { mode: 'grid-chinese', amount: 4 } },
        ],
      },
    ],
  },
  {
    id: 'english-handout',
    name: '英文單元與克漏字範本',
    desc: '含核心單字比較表、克漏字題組、四選一選項與英文四線格',
    subject: 'english',
    layout: 'handout',
    enabledPacks: ['english'],
    defaultScope: 'Unit 1: Reading & Cloze Practice',
    buildChapterContent: (scope) => [
      {
        type: 'titleBar',
        attrs: {
          unitLabel: 'Unit 1',
          title: scope || 'Reading & Grammar',
          subtitle: 'English｜Handout',
        },
      },
      {
        type: 'callout',
        attrs: { variant: 'concept', title: 'Part A. Key Vocabulary & Phrases' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '1. essential (adj.) 必要的；不可或缺的' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '2. consistent (adj.) 一致的；持續的' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '3. take advantage of 善加利用' }] },
        ],
      },
      makeTableNode(
        ['單字 / 片語', '詞性', '中文釋義', '衍生詞 / 搭配詞'],
        [
          ['essential', 'adj.', '必要的、不可或缺的', 'be essential for / to...'],
          ['consistent', 'adj.', '一致的、持續的', 'consistently (adv.)'],
          ['take advantage of', 'phr.', '善加利用', 'make good use of'],
        ],
      ),
      {
        type: 'questionGroup',
        attrs: { id: 'qg-eng-1', title: 'Part B. Cloze Test 克漏字測驗', keepTogether: true },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Developing a daily reading habit is ' },
              { type: 'cloze', attrs: { answer: 'essential', index: 1 } },
              { type: 'text', text: ' for building strong vocabulary. When students read consistently, they naturally encounter new words in context.' },
            ],
          },
          {
            type: 'exercise',
            attrs: { id: 'q-eng-1', points: 5 },
            content: [
              {
                type: 'choices',
                attrs: {
                  multiple: false,
                  columns: 4,
                  items: [
                    { id: 'a', text: 'essential', isCorrect: true },
                    { id: 'b', text: 'harmful', isCorrect: false },
                    { id: 'c', text: 'careless', isCorrect: false },
                    { id: 'd', text: 'trivial', isCorrect: false },
                  ],
                },
              },
              {
                type: 'solution',
                attrs: { teacherOnly: true, shortAnswer: '(A)' },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: '句意為「養成每日閱讀習慣對於累積字彙是不可或缺的」，故選 (A) essential。' }] }],
              },
            ],
          },
        ],
      },
      {
        type: 'exercise',
        attrs: { id: 'q-eng-2', points: 5 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Part C. Sentence Writing Practice (請抄寫並造句):' }] },
          { type: 'answerSpace', attrs: { mode: 'four-line-english', amount: 3 } },
        ],
      },
    ],
  },
  {
    id: 'science-handout',
    name: '自然／理化複習講義範本',
    desc: '含化學反應式、酸鹼滴定實驗裝置圖、指示劑變色表與素養練習題',
    subject: 'science',
    layout: 'handout',
    enabledPacks: ['science', 'math'],
    defaultScope: '單元三：酸鹼中和與反應熱',
    buildChapterContent: (scope) => [
      {
        type: 'titleBar',
        attrs: {
          unitLabel: '單元三',
          title: scope || '酸鹼中和反應',
          subtitle: '國中理化｜實驗講義',
        },
      },
      {
        type: 'callout',
        attrs: { variant: 'concept', title: '實驗目的與器材清單' },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '器材：錐形瓶、滴定管、酚酞指示劑、0.1M 稀鹽酸、0.1M 氫氧化鈉溶液。' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '觀察重點：酚酞在酸性中呈無色，在鹼性中呈粉紅色。' }] },
        ],
      },
      {
        type: 'figure',
        attrs: {
          kind: 'svg',
              widthPercent: 60,
          caption: '酸鹼滴定實驗裝置示意圖（滴定管＋錐形瓶）',
          svgMarkup: `<svg viewBox="0 0 280 180" width="260" height="168" xmlns="http://www.w3.org/2000/svg"><line x1="40" y1="165" x2="180" y2="165" stroke="#0f172a" stroke-width="2.5"/><line x1="65" y1="15" x2="65" y2="165" stroke="#0f172a" stroke-width="2.5"/><line x1="65" y1="55" x2="115" y2="55" stroke="#0f172a" stroke-width="2"/><rect x="115" y="18" width="10" height="82" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/><polygon points="118,100 122,100 120,110" fill="#0f172a"/><polygon points="105,120 135,120 148,162 92,162" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8"/><line x1="97" y1="145" x2="143" y2="145" stroke="#64748b" stroke-width="1.2" stroke-dasharray="3 2"/><text x="142" y="38" font-size="11" fill="#0f172a">滴定管 (0.1M NaOH)</text><text x="155" y="146" font-size="11" fill="#0f172a">錐形瓶 (HCl + 酚酞)</text></svg>`,
        },
      },
      makeTableNode(
        ['酸鹼指示劑', '酸性 (pH < 7)', '中性 (pH = 7)', '鹼性 (pH > 7)'],
        [
          ['石蕊試紙', '紅色', '不變色', '藍色'],
          ['酚酞指示劑', '無色', '無色', '粉紅色'],
          ['廣用試紙', '紅／橙／黃', '綠色', '藍／靛／紫'],
        ],
      ),
      {
        type: 'mathBlock',
        attrs: { latex: 'HCl + NaOH -> NaCl + H2O', chemistry: true, numbered: false },
      },
      {
        type: 'exercise',
        attrs: { id: 'q-sci-1', points: 5 },
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '酸鹼中和反應屬於吸熱還是放熱反應？其離子反應淨方程式為何？' }] },
          { type: 'answerSpace', attrs: { mode: 'lines', amount: 3 } },
          {
            type: 'solution',
            attrs: { teacherOnly: true, shortAnswer: '放熱反應；H⁺ + OH⁻ → H₂O' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: '酸鹼中和會釋放熱量，屬於放熱反應；離子淨方程式為 ' },
                  { type: 'mathInline', attrs: { latex: 'H^+ + OH^- -> H2O', chemistry: true } },
                  { type: 'text', text: '。' },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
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
];
