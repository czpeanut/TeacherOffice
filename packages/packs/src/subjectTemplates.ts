import type { SubjectPack } from '@lectern/model';

export interface PackSnippet {
  id: string;
  pack: SubjectPack | 'common';
  label: string;
  desc: string;
  node: Record<string, unknown>;
}

export const SUBJECT_PACK_SNIPPETS: PackSnippet[] = [
  {
    id: 'common-title-bar',
    pack: 'common',
    label: '標題列（講義單元標頭）',
    desc: '單元徽章＋主標題＋年級教師資訊，黑白印刷高對比',
    node: {
      type: 'titleBar',
      attrs: {
        unitLabel: '單元 1',
        title: '乘法公式與多項式',
        subtitle: '8年級數學｜教師講義',
      },
    },
  },
  {
    id: 'common-subtitle-bar',
    pack: 'common',
    label: '副標列（段落分隔標頭）',
    desc: '段次標籤＋副標題＋備註欄，黑白印刷清楚分區',
    node: {
      type: 'subtitleBar',
      attrs: {
        tag: '壹',
        title: '核心觀念整理',
        note: '重點必考',
      },
    },
  },
  {
    id: 'common-concept-box',
    pack: 'common',
    label: '觀念框（重點觀念整理）',
    desc: '純白底黑框高對比觀念框，含標題與條列範例',
    node: {
      type: 'callout',
      attrs: { variant: 'concept', title: '核心觀念：和與差的平方公式' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '1. 和的平方：' },
            { type: 'mathInline', attrs: { latex: '(a + b)^2 = a^2 + 2ab + b^2' } },
          ],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '2. 差的平方：' },
            { type: 'mathInline', attrs: { latex: '(a - b)^2 = a^2 - 2ab + b^2' } },
          ],
        },
      ],
    },
  },
  {
    id: 'common-example-area',
    pack: 'common',
    label: '例題區（題幹＋作答＋詳解）',
    desc: '含題目標題、範例算式與教師版詳解的完整例題區',
    node: {
      type: 'example',
      attrs: { title: '基礎觀念演練' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '利用乘法公式計算 ' },
            { type: 'mathInline', attrs: { latex: '199^2' } },
            { type: 'text', text: ' 的值。' },
          ],
        },
        {
          type: 'solution',
          attrs: { teacherOnly: true, shortAnswer: '39601' },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'mathInline', attrs: { latex: '(200 - 1)^2 = 40000 - 400 + 1 = 39601' } },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: 'common-table',
    pack: 'common',
    label: '比較整理表格（3×3）',
    desc: '插入黑白印刷高對比之觀念比較整理表格',
    node: {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: ['項目／概念', '核心特徵／公式', '注意事項'].map((h) => ({
            type: 'tableHeader',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: h }] }],
          })),
        },
        ...[
          ['重點一', '填寫定義或公式', '填寫易錯提醒'],
          ['重點二', '填寫定義或公式', '填寫比較差異'],
        ].map((row) => ({
          type: 'tableRow',
          content: row.map((cell) => ({
            type: 'tableCell',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: cell }] }],
          })),
        })),
      ],
    },
  },
  {
    id: 'common-diagram',
    pack: 'common',
    label: '幾何／流程示意圖示',
    desc: '插入直角坐標／幾何示意 SVG 圖表輔助講解',
    node: {
      type: 'figure',
      attrs: {
        kind: 'svg',
        caption: '圖解示意圖（可修改圖說）',
        svgMarkup: `<svg viewBox="0 0 260 150" width="240" height="138" xmlns="http://www.w3.org/2000/svg"><line x1="20" y1="125" x2="240" y2="125" stroke="#0f172a" stroke-width="1.5"/><line x1="50" y1="15" x2="50" y2="135" stroke="#0f172a" stroke-width="1.5"/><polygon points="50,125 190,125 50,40" fill="#f8fafc" stroke="#0f172a" stroke-width="2"/><polyline points="50,112 63,112 63,125" fill="none" stroke="#0f172a" stroke-width="1.2"/><text x="35" y="85" font-size="12" font-weight="bold">a</text><text x="120" y="142" font-size="12" font-weight="bold">b</text><text x="130" y="75" font-size="12" font-weight="bold">c</text></svg>`,
      },
    },
  },
  {
    id: 'math-example',
    pack: 'math',
    label: '數學例題＋詳解',
    desc: '插入含公式與教師詳解的例題區塊',
    node: {
      type: 'example',
      attrs: { title: '例題演練' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '計算 ' },
            { type: 'mathInline', attrs: { latex: '(a+b)^2 - (a-b)^2' } },
            { type: 'text', text: ' 的值。' },
          ],
        },
        {
          type: 'solution',
          attrs: { teacherOnly: true, shortAnswer: '4ab' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'mathInline', attrs: { latex: '= (a^2+2ab+b^2) - (a^2-2ab+b^2) = 4ab' } }],
            },
          ],
        },
      ],
    },
  },
  {
    id: 'math-exercise-choices',
    pack: 'math',
    label: '數學單選題',
    desc: '插入含四選一選項與配分的考題',
    node: {
      type: 'exercise',
      attrs: { points: 4 },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '若 ' },
            { type: 'mathInline', attrs: { latex: 'x = \\sqrt{3} + 1' } },
            { type: 'text', text: '，則 ' },
            { type: 'mathInline', attrs: { latex: 'x^2 - 2x + 1' } },
            { type: 'text', text: ' 之值為何？' },
          ],
        },
        {
          type: 'choices',
          attrs: {
            columns: 4,
            items: [
              { id: 'a', text: '1', isCorrect: false },
              { id: 'b', text: '2', isCorrect: false },
              { id: 'c', text: '3', isCorrect: true },
              { id: 'd', text: '4', isCorrect: false },
            ],
          },
        },
      ],
    },
  },
  {
    id: 'math-formula-box',
    pack: 'math',
    label: '核心公式重點框',
    desc: '插入一元二次方程式公式解整理框',
    node: {
      type: 'callout',
      attrs: { variant: 'formula', title: '核心公式' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '若 ' },
            { type: 'mathInline', attrs: { latex: 'ax^2+bx+c=0' } },
            { type: 'text', text: '，則 ' },
            { type: 'mathInline', attrs: { latex: 'x = \\dfrac{-b \\pm \\sqrt{b^2-4ac}}{2a}' } },
          ],
        },
      ],
    },
  },
  {
    id: 'chinese-classical',
    pack: 'chinese',
    label: '古文原文與注釋框',
    desc: '插入古文原文、注釋與白話翻譯對照框',
    node: {
      type: 'callout',
      attrs: { variant: 'classical-note', title: '原文與注釋對照' },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '【原文】子曰：「學而時習之，不亦說乎？」' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '【注釋】說：音 ㄩㄝˋ，通「悅」，喜悅。' }] },
      ],
    },
  },
  {
    id: 'chinese-essay-grid',
    pack: 'chinese',
    label: '作文方格紙',
    desc: '插入國文作文練習格',
    node: { type: 'answerSpace', attrs: { mode: 'grid-chinese', amount: 4 } },
  },
  {
    id: 'english-cloze',
    pack: 'english',
    label: '英文克漏字題組',
    desc: '含連動填空編號與四選一選項',
    node: {
      type: 'questionGroup',
      attrs: { title: 'Cloze Test 克漏字測驗' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Reading every day is ' },
            { type: 'cloze', attrs: { answer: 'beneficial', index: 1 } },
            { type: 'text', text: ' to students.' },
          ],
        },
        {
          type: 'exercise',
          content: [{ type: 'choices', attrs: { columns: 4 } }],
        },
      ],
    },
  },
  {
    id: 'english-four-line',
    pack: 'english',
    label: '英文四線格',
    desc: '插入英文單字／句子習字格',
    node: { type: 'answerSpace', attrs: { mode: 'four-line-english', amount: 4 } },
  },
  {
    id: 'science-chem',
    pack: 'science',
    label: '化學反應式 (mhchem)',
    desc: '插入酸鹼中和化學方程式',
    node: {
      type: 'mathBlock',
      attrs: { latex: 'HCl + NaOH -> NaCl + H2O', chemistry: true },
    },
  },
  {
    id: 'science-lab',
    pack: 'science',
    label: '實驗步驟與器材清單',
    desc: '插入自然科實驗紀錄框',
    node: {
      type: 'callout',
      attrs: { variant: 'keypoint', title: '實驗步驟與器材' },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '1. 準備器材：燒杯、試管、滴管' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '2. 觀察並記錄顏色變化…' }] },
      ],
    },
  },
  {
    id: 'social-timeline',
    pack: 'social',
    label: '歷史時間軸整理',
    desc: '插入重大歷史事件時間軸框',
    node: {
      type: 'callout',
      attrs: { variant: 'keypoint', title: '歷史大事年表' },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '1895 年 — 馬關條約簽訂' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '1911 年 — 辛亥革命' }] },
      ],
    },
  },
];
