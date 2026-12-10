import type { GeoConstruction } from './construction.js';

export interface GeoTemplate {
  id: string;
  title: string;
  description: string;
  construction: GeoConstruction;
}

const ACCENT = '#12766e';
const MUTED = '#64748b';

export const GEO_TEMPLATES: GeoTemplate[] = [
  {
    id: 'quadratic',
    title: '二次函數 y = ax² + bx + c',
    description: '拖曳滑桿 a、b、c 觀察開口、對稱軸與頂點變化',
    construction: {
      version: 1,
      bbox: [-6, 9, 6, -5],
      axis: true,
      grid: true,
      elements: [
        { id: 'a', type: 'slider', min: -3, max: 3, value: 1, step: 0.1 },
        { id: 'b', type: 'slider', min: -6, max: 6, value: -2, step: 0.1 },
        { id: 'c', type: 'slider', min: -5, max: 5, value: -1, step: 0.1 },
        { id: 'f', type: 'function', expr: 'a x^2 + b x + c', color: ACCENT },
        { id: 'V', type: 'point', name: '頂點', x: '-b/(2a)', y: 'c - b^2/(4a)', color: ACCENT },
        { id: 'V2', type: 'point', x: '-b/(2a)', y: 'c - b^2/(4a) + 1', hidden: true },
        { id: 'axisLine', type: 'line', of: ['V', 'V2'], dash: true, color: MUTED },
        { id: 'info', type: 'text', x: 1.2, y: 8, text: '對稱軸 x = {-b/(2a)}，頂點 ({-b/(2a)}, {c - b^2/(4a)})' },
      ],
    },
  },
  {
    id: 'triangle-centers',
    title: '三角形的外心、內心、重心、垂心',
    description: '拖曳 A、B、C 觀察四心位置與尤拉線',
    construction: {
      version: 1,
      bbox: [-6, 6, 6, -5],
      elements: [
        { id: 'A', type: 'point', x: -3.5, y: -2.5 },
        { id: 'B', type: 'point', x: 3.5, y: -2.5 },
        { id: 'C', type: 'point', x: 0.8, y: 3.2 },
        { id: 'tri', type: 'polygon', of: ['A', 'B', 'C'] },
        { id: 'O', type: 'circumcenter', of: ['A', 'B', 'C'], name: 'O', color: '#b91c1c' },
        { id: 'oc', type: 'circumcircle', of: ['A', 'B', 'C'], dash: true, color: '#b91c1c' },
        { id: 'I', type: 'incenter', of: ['A', 'B', 'C'], name: 'I', color: '#1d4ed8' },
        { id: 'ic', type: 'incircle', of: ['A', 'B', 'C'], dash: true, color: '#1d4ed8' },
        { id: 'G', type: 'centroid', of: ['A', 'B', 'C'], name: 'G', color: ACCENT },
        { id: 'H', type: 'orthocenter', of: ['A', 'B', 'C'], name: 'H', color: '#7c3aed' },
        { id: 'euler', type: 'line', of: ['O', 'H'], dash: true, color: MUTED },
        { id: 'note', type: 'text', x: -5.6, y: 5.5, text: 'O 外心　I 內心　G 重心　H 垂心（O、G、H 共線）' },
      ],
    },
  },
  {
    id: 'inscribed-angle',
    title: '圓周角定理',
    description: '拖曳圓上的 A、B、C，同弧所對圓周角恆為圓心角的一半',
    construction: {
      version: 1,
      bbox: [-5, 5, 5, -5],
      elements: [
        { id: 'O', type: 'point', x: 0, y: 0, name: 'O' },
        { id: 'circ', type: 'circle', center: 'O', radius: 3.5 },
        { id: 'A', type: 'glider', on: 'circ', x: -3, y: -1.8 },
        { id: 'B', type: 'glider', on: 'circ', x: 3, y: -1.8 },
        { id: 'C', type: 'glider', on: 'circ', x: 0.6, y: 3.4 },
        { id: 'CA', type: 'segment', of: ['C', 'A'] },
        { id: 'CB', type: 'segment', of: ['C', 'B'] },
        { id: 'OA', type: 'segment', of: ['O', 'A'], color: ACCENT },
        { id: 'OB', type: 'segment', of: ['O', 'B'], color: ACCENT },
        { id: 'angC', type: 'angle', of: ['A', 'C', 'B'] },
        { id: 'angO', type: 'angle', of: ['A', 'O', 'B'], color: ACCENT },
        { id: 'info', type: 'text', x: -4.8, y: 4.6, text: '∠ACB = {ANG(A, C, B)}°　∠AOB = {ANG(A, O, B)}°' },
      ],
    },
  },
  {
    id: 'transformations',
    title: '圖形變換：旋轉與鏡射',
    description: '調整旋轉角 θ、拖曳旋轉中心 P 與對稱軸，觀察全等圖形',
    construction: {
      version: 1,
      bbox: [-7, 6, 7, -6],
      axis: true,
      grid: true,
      elements: [
        { id: 't', type: 'slider', name: 'θ', min: 0, max: 360, value: 90, step: 1 },
        { id: 'A', type: 'point', x: 1, y: 1 },
        { id: 'B', type: 'point', x: 4, y: 1 },
        { id: 'C', type: 'point', x: 2, y: 3 },
        { id: 'tri', type: 'polygon', of: ['A', 'B', 'C'] },
        { id: 'P', type: 'point', x: 0, y: 0, name: 'P', color: '#b91c1c' },
        { id: 'rot', type: 'image', of: 'tri', suffix: "'", transform: { kind: 'rotate', angle: 't', center: 'P' }, color: ACCENT },
        { id: 'L1', type: 'point', x: -6, y: 0, name: 'L₁', color: MUTED },
        { id: 'L2', type: 'point', x: 6, y: -2, name: 'L₂', color: MUTED },
        { id: 'mirror', type: 'line', of: ['L1', 'L2'], dash: true, color: MUTED },
        { id: 'ref', type: 'image', of: 'tri', suffix: '"', transform: { kind: 'reflect', line: 'mirror' }, color: '#7c3aed' },
      ],
    },
  },
];

export function getGeoTemplate(id: string): GeoTemplate | undefined {
  return GEO_TEMPLATES.find((t) => t.id === id);
}

/** 深拷貝範本建構，避免共用參考被修改 */
export function cloneTemplateConstruction(id: string): GeoConstruction {
  const tpl = getGeoTemplate(id) ?? GEO_TEMPLATES[0];
  return JSON.parse(JSON.stringify(tpl.construction)) as GeoConstruction;
}
