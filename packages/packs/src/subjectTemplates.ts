import type { SubjectPack } from '@lectern/model';

export interface PackSnippet {
  id: string;
  pack: SubjectPack;
  label: string;
  desc: string;
  node: Record<string, unknown>;
}

export const SUBJECT_PACK_SNIPPETS: PackSnippet[] = [
  {
    id: 'chinese-classical',
    pack: 'chinese',
    label: '古文原文與注釋框',
    desc: '插入古文原文、注釋與白話翻譯對照框',
    node: {
      type: 'callout',
      attrs: { variant: 'classical-note', title: '原文與注釋對照' },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '【原文】請輸入古文段落…' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '【注釋】重點字詞解釋…' }] },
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
