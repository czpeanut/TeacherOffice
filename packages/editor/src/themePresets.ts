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
  titleBarClass: string;
  titleUnitClass: string;
  subtitleBarClass: string;
  subtitleTagClass: string;
  calloutClass: string;
  calloutBadgeClass: string;
  exampleClass: string;
  exampleBadgeClass: string;
  groupClass: string;
  groupBadgeClass: string;
  exerciseClass: string;
  exerciseBadgeClass: string;
  solutionClass: string;
  solutionBadgeClass: string;
}

export const DOCUMENT_STYLE_THEMES: Record<DocumentStyleTheme, DocumentStylePreset> = {
  'classic-bw': {
    id: 'classic-bw',
    name: '經典黑白印刷',
    shortName: '經典黑白',
    desc: '純白底＋銳利黑框線，省碳粉最適合影印／考卷',
    swatchBg: '#ffffff',
    swatchBorder: '#0f172a',
    swatchAccent: '#0f172a',
    paperClass: 'bg-white text-slate-950',
    titleBarClass: 'border-y-2 border-slate-900 bg-white text-slate-950',
    titleUnitClass: 'border-2 border-slate-900 bg-white text-slate-900',
    subtitleBarClass: 'border-b border-slate-900 border-l-4 border-l-slate-900 bg-white text-slate-900',
    subtitleTagClass: 'border border-slate-900 bg-white text-slate-900',
    calloutClass: 'rounded-lg border border-slate-900 border-l-4 bg-white',
    calloutBadgeClass: 'border border-slate-900 bg-white text-slate-900',
    exampleClass: 'rounded-lg border border-slate-900 border-l-4 bg-white',
    exampleBadgeClass: 'border-2 border-slate-900 bg-white text-slate-900',
    groupClass: 'rounded-lg border-2 border-slate-800 bg-white',
    groupBadgeClass: 'border border-slate-900 bg-slate-100 text-slate-900',
    exerciseClass: 'rounded-lg border border-slate-400 bg-white',
    exerciseBadgeClass: 'border border-slate-700 bg-white text-slate-900',
    solutionClass: 'rounded-lg border border-dashed border-slate-800 border-l-4 border-l-slate-900 bg-white',
    solutionBadgeClass: 'border border-slate-900 bg-white text-slate-900',
  },
  'academic-blue': {
    id: 'academic-blue',
    name: '現代學院藍',
    shortName: '學院藍調',
    desc: '深海藍標題＋淡藍重點框，電子講義與投影教學首選',
    swatchBg: '#eff6ff',
    swatchBorder: '#1d4ed8',
    swatchAccent: '#1e3a8a',
    paperClass: 'bg-white text-slate-900',
    titleBarClass: 'rounded-lg border border-blue-900 bg-blue-950 text-white px-4',
    titleUnitClass: 'rounded bg-blue-500 text-white border border-blue-400',
    subtitleBarClass: 'border-b-2 border-blue-700 border-l-4 border-l-blue-700 bg-blue-50/70 text-blue-950',
    subtitleTagClass: 'rounded bg-blue-700 text-white border border-blue-700',
    calloutClass: 'rounded-xl border border-blue-200 border-l-4 border-l-blue-700 bg-blue-50/50',
    calloutBadgeClass: 'rounded bg-blue-700 text-white border border-blue-700',
    exampleClass: 'rounded-xl border border-indigo-200 bg-indigo-50/30',
    exampleBadgeClass: 'rounded-md bg-indigo-600 text-white',
    groupClass: 'rounded-xl border border-sky-300 bg-sky-50/30',
    groupBadgeClass: 'rounded-md bg-sky-700 text-white',
    exerciseClass: 'rounded-xl border border-slate-200 bg-white shadow-xs',
    exerciseBadgeClass: 'rounded-md bg-slate-800 text-white',
    solutionClass: 'rounded-lg border border-amber-200 bg-amber-50/60',
    solutionBadgeClass: 'rounded bg-amber-200/80 text-amber-900',
  },
  'warm-editorial': {
    id: 'warm-editorial',
    name: '文青暖紙風',
    shortName: '文青暖紙',
    desc: '象牙米白紙色＋墨綠深棕排版，適合國文、歷史與閱讀講義',
    swatchBg: '#fbf8f1',
    swatchBorder: '#3f4a3c',
    swatchAccent: '#78350f',
    paperClass: 'bg-[#fcfaf4] text-stone-900 font-serif',
    titleBarClass: 'border-y-2 border-double border-stone-800 bg-[#f6f1e6] text-stone-900',
    titleUnitClass: 'border border-stone-800 bg-stone-800 text-[#fcfaf4]',
    subtitleBarClass: 'border-b border-stone-400 border-l-4 border-l-emerald-900 bg-[#f7f4eb] text-stone-900',
    subtitleTagClass: 'border border-emerald-900 bg-emerald-900 text-white',
    calloutClass: 'rounded-md border border-stone-300 border-l-4 border-l-emerald-900 bg-[#f7f4eb]',
    calloutBadgeClass: 'border border-emerald-900 bg-white text-emerald-950',
    exampleClass: 'rounded-md border border-stone-300 bg-white/80',
    exampleBadgeClass: 'border border-amber-900 bg-amber-900 text-[#fcfaf4]',
    groupClass: 'rounded-md border border-stone-400 bg-[#f9f6ee]',
    groupBadgeClass: 'border border-stone-800 bg-stone-800 text-[#fcfaf4]',
    exerciseClass: 'rounded-md border border-stone-300 bg-white/90',
    exerciseBadgeClass: 'border border-stone-700 bg-stone-100 text-stone-900',
    solutionClass: 'rounded-md border border-dashed border-amber-800/60 bg-[#faf5ea]',
    solutionBadgeClass: 'border border-amber-900 bg-white text-amber-950',
  },
  'coral-note': {
    id: 'coral-note',
    name: '雙色重點筆記',
    shortName: '雙色筆記',
    desc: '珊瑚橘＋翡翠綠雙色重點徽章，活潑醒目適合國中與自然科',
    swatchBg: '#fff7ed',
    swatchBorder: '#ea580c',
    swatchAccent: '#059669',
    paperClass: 'bg-white text-slate-900',
    titleBarClass: 'rounded-xl border-2 border-orange-500 bg-orange-50/60 text-slate-900 px-4',
    titleUnitClass: 'rounded-full bg-orange-500 text-white border border-orange-500',
    subtitleBarClass: 'border-b-2 border-emerald-500 border-l-4 border-l-orange-500 bg-emerald-50/40 text-slate-900',
    subtitleTagClass: 'rounded-full bg-emerald-600 text-white border border-emerald-600',
    calloutClass: 'rounded-xl border-2 border-emerald-300 bg-emerald-50/40',
    calloutBadgeClass: 'rounded-full bg-emerald-600 text-white border border-emerald-600',
    exampleClass: 'rounded-xl border-2 border-orange-200 bg-orange-50/30',
    exampleBadgeClass: 'rounded-full bg-orange-500 text-white',
    groupClass: 'rounded-xl border-2 border-teal-300 bg-teal-50/30',
    groupBadgeClass: 'rounded-full bg-teal-600 text-white',
    exerciseClass: 'rounded-xl border border-slate-300 bg-white',
    exerciseBadgeClass: 'rounded-full bg-slate-800 text-white',
    solutionClass: 'rounded-xl border border-dashed border-orange-400 bg-orange-50/40',
    solutionBadgeClass: 'rounded-full bg-orange-100 text-orange-900 border border-orange-300',
  },
  'minimal-clean': {
    id: 'minimal-clean',
    name: '極簡無框線',
    shortName: '極簡無框',
    desc: '去除多餘外框，乾淨水平分隔線與寬鬆留白，近似教科書排版',
    swatchBg: '#f8fafc',
    swatchBorder: '#94a3b8',
    swatchAccent: '#334155',
    paperClass: 'bg-white text-slate-900',
    titleBarClass: 'border-b-2 border-slate-900 bg-white text-slate-950 pb-3',
    titleUnitClass: 'bg-slate-900 text-white border border-slate-900',
    subtitleBarClass: 'border-b border-slate-300 bg-white text-slate-900 pt-2 pb-1.5',
    subtitleTagClass: 'bg-slate-200 text-slate-900 border border-transparent',
    calloutClass: 'border-l-2 border-slate-900 bg-slate-50/70 pl-4 py-2.5',
    calloutBadgeClass: 'bg-slate-900 text-white border border-slate-900',
    exampleClass: 'border-t border-b border-slate-200 bg-white py-3 px-1',
    exampleBadgeClass: 'bg-slate-900 text-white',
    groupClass: 'border-l-2 border-slate-400 bg-white pl-4 py-2',
    groupBadgeClass: 'bg-slate-700 text-white',
    exerciseClass: 'border-b border-slate-100 bg-white py-3 px-1',
    exerciseBadgeClass: 'border border-slate-400 bg-white text-slate-800',
    solutionClass: 'border-l-2 border-slate-400 bg-slate-50/50 pl-3 py-2',
    solutionBadgeClass: 'bg-slate-200 text-slate-800',
  },
};

export const DOCUMENT_STYLE_THEME_LIST: DocumentStylePreset[] = Object.values(DOCUMENT_STYLE_THEMES);
