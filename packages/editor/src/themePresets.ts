import type { DocumentStyleTheme } from '@lectern/model';

export interface DocumentStylePreset {
  id: DocumentStyleTheme;
  name: string;
  shortName: string;
  desc: string;
  swatchBg: string;
  swatchBorder: string;
  swatchAccent: string;
  paperClass: string;
}

export const DOCUMENT_STYLE_THEMES: Record<DocumentStyleTheme, DocumentStylePreset> = {
  buxiban: {
    id: 'buxiban',
    name: '台式補習班講義',
    shortName: '補習班經典',
    desc: '雙線方印標題框＋梯形段標＋角標觀念框＋左側豎條例題區',
    swatchBg: '#ffffff',
    swatchBorder: '#0f172a',
    swatchAccent: '#0f172a',
    paperClass: 'bg-white text-slate-950',
  },
  magazine: {
    id: 'magazine',
    name: '日系雜誌編輯風',
    shortName: '雜誌編輯',
    desc: '大字序號標題＋細線留白＋引文雙線觀念區＋圓圈編號例題',
    swatchBg: '#f9f6ef',
    swatchBorder: '#78716c',
    swatchAccent: '#292524',
    paperClass: 'bg-[#faf7f0] text-stone-900 font-serif',
  },
  notebook: {
    id: 'notebook',
    name: '手寫筆記便利貼',
    shortName: '筆記便利貼',
    desc: '膠帶虛線卡＋螢光筆底線副標＋橫線便條觀念卡＋硬陰影框',
    swatchBg: '#fef9c3',
    swatchBorder: '#1e293b',
    swatchAccent: '#f59e0b',
    paperClass: 'bg-[#fffefb] text-slate-900',
  },
  textbook: {
    id: 'textbook',
    name: '現代教科書模組',
    shortName: '現代教科書',
    desc: '雙色幾何分割標頭＋圓形步驟標＋滿版色條觀念卡＋分欄解題',
    swatchBg: '#eff6ff',
    swatchBorder: '#155e75',
    swatchAccent: '#0e7490',
    paperClass: 'bg-white text-slate-900',
  },
  academic: {
    id: 'academic',
    name: '極簡學術／LaTeX',
    shortName: '極簡學術',
    desc: '置中襯線標題＋方括號段落＋左細線定理區塊＋懸掛縮排例題',
    swatchBg: '#ffffff',
    swatchBorder: '#cbd5e1',
    swatchAccent: '#334155',
    paperClass: 'bg-white text-slate-950 font-serif',
  },
};

export const DOCUMENT_STYLE_THEME_LIST: DocumentStylePreset[] = Object.values(DOCUMENT_STYLE_THEMES);

export function resolveStyleTheme(raw?: string): DocumentStyleTheme {
  if (raw && raw in DOCUMENT_STYLE_THEMES) {
    return raw as DocumentStyleTheme;
  }
  return 'buxiban';
}
