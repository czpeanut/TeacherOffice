import { compileExpression, compileTemplateText, ExprError } from './expression.js';

/**
 * 課頁動態幾何的 JSON 建構格式（與 JSXGraph 解耦，未來可換引擎）。
 * 數值欄位可為數字或算式字串；算式可引用滑桿 id、X(點)/Y(點)/ANG(a,b,c)/DIST(a,b)。
 */
export type GeoNum = number | string;

export interface GeoStyle {
  id: string;
  /** 顯示標籤（點名、滑桿名）；省略時使用 id */
  name?: string;
  color?: string;
  hidden?: boolean;
  dash?: boolean;
  /** 是否顯示標籤（點預設顯示，其餘預設不顯示） */
  label?: boolean;
}

export type GeoTransform =
  | { kind: 'translate'; dx: GeoNum; dy: GeoNum }
  | { kind: 'rotate'; angle: GeoNum; center: string }
  | { kind: 'reflect'; line: string }
  | { kind: 'scale'; factor: GeoNum; center: string };

export type GeoElement =
  | (GeoStyle & { type: 'point'; x: GeoNum; y: GeoNum })
  | (GeoStyle & {
      type: 'slider';
      min: number;
      max: number;
      value: number;
      step?: number;
      /** 滑桿位置 [x1, y1, x2]（使用者座標）；省略時自動排在左上角 */
      at?: [number, number, number];
    })
  | (GeoStyle & { type: 'glider'; on: string; x: number; y: number })
  | (GeoStyle & { type: 'segment' | 'line' | 'ray'; of: [string, string] })
  | (GeoStyle & { type: 'circle'; center: string; through?: string; radius?: GeoNum })
  | (GeoStyle & { type: 'polygon'; of: string[]; fill?: string })
  | (GeoStyle & { type: 'midpoint'; of: [string, string] })
  | (GeoStyle & { type: 'intersection'; of: [string, string]; index?: 0 | 1 })
  | (GeoStyle & { type: 'perpendicular' | 'parallel'; line: string; through: string })
  | (GeoStyle & { type: 'perpendicularBisector'; of: [string, string] })
  | (GeoStyle & {
      type:
        | 'angleBisector'
        | 'circumcenter'
        | 'incenter'
        | 'centroid'
        | 'orthocenter'
        | 'circumcircle'
        | 'incircle'
        | 'angle';
      of: [string, string, string];
    })
  | (GeoStyle & { type: 'function'; expr: string; domain?: [number, number] })
  | (GeoStyle & { type: 'text'; x: number; y: number; text: string; size?: number })
  | (GeoStyle & { type: 'image'; of: string; transform: GeoTransform; suffix?: string });

export type GeoElementType = GeoElement['type'];

export interface GeoConstruction {
  version: 1;
  /** [xmin, ymax, xmax, ymin] */
  bbox: [number, number, number, number];
  axis?: boolean;
  grid?: boolean;
  elements: GeoElement[];
}

const POINT_TYPES = new Set<GeoElementType>([
  'point',
  'glider',
  'midpoint',
  'intersection',
  'circumcenter',
  'incenter',
  'centroid',
  'orthocenter',
]);
const LINE_TYPES = new Set<GeoElementType>([
  'segment',
  'line',
  'ray',
  'perpendicular',
  'parallel',
  'perpendicularBisector',
  'angleBisector',
]);
const CURVE_TYPES = new Set<GeoElementType>(['circle', 'circumcircle', 'incircle', 'function']);

export function isPointType(type: GeoElementType): boolean {
  return POINT_TYPES.has(type);
}
export function isLineType(type: GeoElementType): boolean {
  return LINE_TYPES.has(type);
}

export class GeoValidationError extends Error {}

/** 參照：依元素類型列出其引用的其他元素 id */
export function referencesOf(el: GeoElement): string[] {
  switch (el.type) {
    case 'glider':
      return [el.on];
    case 'segment':
    case 'line':
    case 'ray':
    case 'midpoint':
    case 'intersection':
    case 'perpendicularBisector':
    case 'angleBisector':
    case 'circumcenter':
    case 'incenter':
    case 'centroid':
    case 'orthocenter':
    case 'circumcircle':
    case 'incircle':
    case 'angle':
    case 'polygon':
      return [...el.of];
    case 'circle':
      return el.through ? [el.center, el.through] : [el.center];
    case 'perpendicular':
    case 'parallel':
      return [el.line, el.through];
    case 'image': {
      const t = el.transform;
      const extra = t.kind === 'reflect' ? [t.line] : t.kind === 'translate' ? [] : [t.center];
      return [el.of, ...extra];
    }
    default:
      return [];
  }
}

/**
 * 檢查建構：id 唯一、引用存在且在前方定義、引用類型正確、算式可編譯。
 * 回傳錯誤訊息陣列（空陣列代表通過）。
 */
export function validateConstruction(input: unknown): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return ['建構內容必須是 JSON 物件'];
  const c = input as Partial<GeoConstruction>;
  if (c.version !== 1) errors.push('version 必須為 1');
  if (
    !Array.isArray(c.bbox) ||
    c.bbox.length !== 4 ||
    !c.bbox.every((n) => typeof n === 'number' && Number.isFinite(n)) ||
    !(c.bbox[0] < c.bbox[2] && c.bbox[3] < c.bbox[1])
  ) {
    errors.push('bbox 必須為 [xmin, ymax, xmax, ymin]');
  }
  if (!Array.isArray(c.elements)) {
    errors.push('elements 必須是陣列');
    return errors;
  }
  const seen = new Map<string, GeoElementType>();
  const sliders: string[] = [];
  const points: string[] = [];
  const allPoints = c.elements
    .filter((el) => el && (isPointType(el.type) || el.type === 'image'))
    .map((el) => el.id);
  const check = (src: GeoNum, label: string, allowX = false) => {
    if (typeof src === 'number') return;
    if (typeof src !== 'string') {
      errors.push(`${label} 必須是數字或算式`);
      return;
    }
    try {
      compileExpression(src, { sliders, points: allPoints, allowX });
    } catch (err) {
      errors.push(`${label}：${err instanceof ExprError ? err.message : String(err)}`);
    }
  };
  c.elements.forEach((el, idx) => {
    const where = `第 ${idx + 1} 個元素`;
    if (!el || typeof el !== 'object' || typeof el.id !== 'string' || !el.id) {
      errors.push(`${where}缺少 id`);
      return;
    }
    if (seen.has(el.id)) errors.push(`id「${el.id}」重複`);
    for (const ref of referencesOf(el)) {
      if (!seen.has(ref)) errors.push(`「${el.id}」引用的「${ref}」不存在或定義在後面`);
    }
    const expectRef = (ref: string, ok: (t: GeoElementType) => boolean, what: string) => {
      const t = seen.get(ref);
      if (t && !ok(t)) errors.push(`「${el.id}」的「${ref}」必須是${what}`);
    };
    switch (el.type) {
      case 'point':
        check(el.x, `「${el.id}」x`);
        check(el.y, `「${el.id}」y`);
        break;
      case 'slider':
        if (!(el.min < el.max)) errors.push(`滑桿「${el.id}」min 必須小於 max`);
        break;
      case 'glider':
        expectRef(el.on, (t) => LINE_TYPES.has(t) || CURVE_TYPES.has(t) || t === 'polygon', '線或曲線');
        break;
      case 'polygon':
        if (el.of.length < 3) errors.push(`多邊形「${el.id}」至少需 3 個點`);
        el.of.forEach((r) => expectRef(r, isPointType, '點'));
        break;
      case 'perpendicular':
      case 'parallel':
        expectRef(el.line, isLineType, '直線');
        expectRef(el.through, isPointType, '點');
        break;
      case 'circle':
        expectRef(el.center, isPointType, '點');
        if (el.through) expectRef(el.through, isPointType, '點');
        else if (el.radius === undefined) errors.push(`圓「${el.id}」需指定 through 或 radius`);
        else check(el.radius, `「${el.id}」radius`);
        break;
      case 'function':
        check(el.expr, `函數「${el.id}」`, true);
        break;
      case 'text':
        try {
          compileTemplateText(el.text, { sliders, points: allPoints });
        } catch (err) {
          errors.push(`文字「${el.id}」：${err instanceof Error ? err.message : String(err)}`);
        }
        break;
      case 'image': {
        expectRef(el.of, (t) => t === 'polygon' || isPointType(t), '多邊形或點');
        const t = el.transform;
        if (t.kind === 'translate') {
          check(t.dx, `「${el.id}」dx`);
          check(t.dy, `「${el.id}」dy`);
        } else if (t.kind === 'rotate') {
          check(t.angle, `「${el.id}」angle`);
        } else if (t.kind === 'scale') {
          check(t.factor, `「${el.id}」factor`);
        } else if (t.kind === 'reflect') {
          expectRef(t.line, isLineType, '直線');
        }
        break;
      }
      default:
        if ('of' in el) {
          const needPoints = el.type !== 'intersection';
          if (needPoints) el.of.forEach((r) => expectRef(r, isPointType, '點'));
        }
    }
    seen.set(el.id, el.type);
    if (el.type === 'slider') sliders.push(el.id);
    if (isPointType(el.type)) points.push(el.id);
  });
  return errors;
}

export function parseConstruction(json: string): GeoConstruction {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new GeoValidationError('JSON 格式錯誤');
  }
  const errors = validateConstruction(data);
  if (errors.length) throw new GeoValidationError(errors.join('；'));
  return data as GeoConstruction;
}

/** 依容器長寬比放大 bbox，使 x、y 單位長相同（圓不變形）。 */
export function fitBBox(
  bbox: [number, number, number, number],
  width: number,
  height: number,
): [number, number, number, number] {
  const [xmin, ymax, xmax, ymin] = bbox;
  if (width <= 0 || height <= 0) return bbox;
  const w = xmax - xmin;
  const h = ymax - ymin;
  const target = width / height;
  if (w / h > target) {
    const nh = w / target;
    const cy = (ymax + ymin) / 2;
    return [xmin, cy + nh / 2, xmax, cy - nh / 2];
  }
  const nw = h * target;
  const cx = (xmax + xmin) / 2;
  return [cx - nw / 2, ymax, cx + nw / 2, ymin];
}

/** 互動後的狀態：自由點／滑動點座標與滑桿數值 */
export interface GeoState {
  points: Record<string, [number, number]>;
  sliders: Record<string, number>;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** 將互動狀態寫回建構（只更新自由點、滑動點、滑桿；未變動時回傳原物件）。 */
export function applyState(construction: GeoConstruction, state: GeoState): GeoConstruction {
  let changed = false;
  const elements = construction.elements.map((el) => {
    if ((el.type === 'point' && typeof el.x === 'number' && typeof el.y === 'number') || el.type === 'glider') {
      const p = state.points[el.id];
      if (!p) return el;
      const [x, y] = [round(p[0]), round(p[1])];
      if (x === el.x && y === el.y) return el;
      changed = true;
      return { ...el, x, y };
    }
    if (el.type === 'slider') {
      const v = state.sliders[el.id];
      if (v === undefined) return el;
      const value = round(v);
      if (value === el.value) return el;
      changed = true;
      return { ...el, value };
    }
    return el;
  });
  return changed ? { ...construction, elements } : construction;
}
