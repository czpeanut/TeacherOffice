import type { LayoutPreset, Subject, SubjectPack } from '@lectern/model';

export const SUBJECT_LABELS: Record<Subject, string> = {
  general: '通用／跨領域',
  chinese: '國文',
  english: '英文',
  math: '數學',
  science: '自然／理化／生物',
  social: '社會（史／地／公）',
};

export const PACK_LABELS: Record<SubjectPack, { name: string; desc: string }> = {
  math: { name: '數學積木包', desc: '行內／獨立公式、動態幾何、3D 立體圖形' },
  science: { name: '自然理化包', desc: 'mhchem 化學式、實驗步驟、儀器圖示' },
  chinese: { name: '國文積木包', desc: '直書排版、直排注音、古文對照框、作文稿紙' },
  english: { name: '英文積木包', desc: '克漏字連動編號、IPA 音標、四線格、聽力標記' },
  social: { name: '社會積木包', desc: '時間軸積木、地圖／圖表挖空標記' },
};

export const LAYOUT_LABELS: Record<LayoutPreset, string> = {
  handout: '講義（A4）',
  'exam-a4': '考卷（A4 雙欄）',
  'exam-b4': '考卷（B4 雙欄）',
  'exam-single': '考卷（A4 單欄）',
  booklet: '小冊子（A4 對折 A5）',
  worksheet: '學習單',
};
