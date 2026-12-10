import type { GeoConstruction, GeoElement, GeoNum, GeoState } from './construction.js';
import { fitBBox, isPointType } from './construction.js';
import { compileExpression, compileTemplateText, type ExprContext } from './expression.js';

/** JSXGraph 的最小型別介面（避免依賴其不完整的官方型別） */
export interface JxgElement {
  id: string;
  X(): number;
  Y(): number;
  Value(): number;
}
export interface JxgBoard {
  create(type: string, parents: unknown[], attrs?: Record<string, unknown>): JxgElement;
  on(event: string, handler: () => void): void;
  suspendUpdate(): void;
  unsuspendUpdate(): void;
  renderer: { svgRoot?: SVGSVGElement };
}
export interface JxgNamespace {
  JSXGraph: {
    initBoard(container: HTMLElement | string, attrs: Record<string, unknown>): JxgBoard;
    freeBoard(board: JxgBoard): void;
  };
  Options: Record<string, Record<string, unknown>>;
}

let loading: Promise<JxgNamespace> | null = null;

/** 延遲載入 JSXGraph（Vite 會切成獨立 chunk，未使用動態幾何時不下載） */
export function loadJsxGraph(): Promise<JxgNamespace> {
  if (!loading) {
    loading = import('jsxgraph').then((mod) => {
      const JXG = (mod as unknown as { default: JxgNamespace }).default;
      // 標籤與文字改用 SVG <text>，讓快照與列印不依賴 HTML 疊層
      JXG.Options.text = { ...JXG.Options.text, display: 'internal' };
      JXG.Options.label = { ...JXG.Options.label, display: 'internal' };
      return JXG;
    });
  }
  return loading;
}

const INK = '#0f172a';

/** 三點外心座標（共線時回傳 NaN） */
export function circumcenterOf(a: number[], b: number[], c: number[]): [number, number] {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-12) return [NaN, NaN];
  const a2 = a[0] ** 2 + a[1] ** 2;
  const b2 = b[0] ** 2 + b[1] ** 2;
  const c2 = c[0] ** 2 + c[1] ** 2;
  return [
    (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d,
    (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d,
  ];
}

export interface BuiltGeo {
  board: JxgBoard;
  readState(): GeoState;
  snapshot(): string;
}

export interface BuildOptions {
  width: number;
  height: number;
  interactive: boolean;
}

export function buildConstruction(
  JXG: JxgNamespace,
  container: HTMLElement,
  construction: GeoConstruction,
  options: BuildOptions,
): BuiltGeo {
  const bbox = fitBBox(construction.bbox, options.width, options.height);
  const board = JXG.JSXGraph.initBoard(container, {
    boundingbox: bbox,
    axis: Boolean(construction.axis),
    grid: Boolean(construction.grid),
    keepAspectRatio: true,
    showCopyright: false,
    showNavigation: false,
    pan: { enabled: false },
    zoom: { enabled: false },
    renderer: 'svg',
    defaultAxes: {
      x: {
        strokeColor: '#475569',
        ticks: {
          strokeColor: '#cbd5e1',
          label: { display: 'internal', fontSize: 11 },
        },
      },
      y: {
        strokeColor: '#475569',
        ticks: {
          strokeColor: '#cbd5e1',
          label: { display: 'internal', fontSize: 11 },
        },
      },
    },
  });

  // JSXGraph 只補償 CSS transform；白板以 SVG viewBox 縮放 foreignObject，需改用實際顯示尺寸換算滑鼠座標
  const patchable = board as unknown as {
    containerObj: HTMLElement;
    cssTransMat: number[][];
    updateCSSTransforms: () => unknown;
  };
  patchable.updateCSSTransforms = function updateCSSTransforms() {
    const el = patchable.containerObj;
    const rect = el.getBoundingClientRect();
    const sx = el.offsetWidth && rect.width ? rect.width / el.offsetWidth : 1;
    const sy = el.offsetHeight && rect.height ? rect.height / el.offsetHeight : 1;
    patchable.cssTransMat = [
      [1, 0, 0],
      [0, 1 / sx, 0],
      [0, 0, 1 / sy],
    ];
    return board;
  };

  const els = new Map<string, JxgElement>();
  const defs = new Map<string, GeoElement>();
  const sliderIds: string[] = [];
  const pointIds = construction.elements
    .filter((el) => isPointType(el.type) || el.type === 'image')
    .map((el) => el.id);

  const ctxBase: Omit<ExprContext, 'x'> = {
    value: (id) => els.get(id)?.Value() ?? NaN,
    coord: (id, axis) => {
      const el = els.get(id);
      if (!el) return NaN;
      return axis === 'x' ? el.X() : el.Y();
    },
    angle: (a, b, c) => {
      const pa = els.get(a);
      const pb = els.get(b);
      const pc = els.get(c);
      if (!pa || !pb || !pc) return NaN;
      const v1 = [pa.X() - pb.X(), pa.Y() - pb.Y()];
      const v2 = [pc.X() - pb.X(), pc.Y() - pb.Y()];
      const dot = v1[0] * v2[0] + v1[1] * v2[1];
      const len = Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]);
      return len ? (Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI : NaN;
    },
    distance: (a, b) => {
      const pa = els.get(a);
      const pb = els.get(b);
      return pa && pb ? Math.hypot(pa.X() - pb.X(), pa.Y() - pb.Y()) : NaN;
    },
  };
  const ctx: ExprContext = { ...ctxBase, x: 0 };
  const num = (src: GeoNum): number | (() => number) => {
    if (typeof src === 'number') return src;
    const fn = compileExpression(src, { sliders: sliderIds, points: pointIds });
    return () => fn(ctx);
  };

  const sliderCount = construction.elements.filter((el) => el.type === 'slider').length;
  let sliderIdx = 0;
  const [bx0, by1, bx1, by0] = bbox;
  const bw = bx1 - bx0;
  const bh = by1 - by0;

  const style = (el: GeoElement, extra: Record<string, unknown> = {}) => ({
    name: el.name ?? el.id,
    strokeColor: el.color ?? INK,
    visible: !el.hidden,
    dash: el.dash ? 2 : 0,
    strokeWidth: 1.6,
    withLabel: el.label ?? false,
    highlight: options.interactive,
    ...extra,
  });
  const pointStyle = (el: GeoElement, free: boolean) =>
    style(el, {
      fillColor: el.color ?? INK,
      strokeColor: el.color ?? INK,
      size: free ? 3 : 2.5,
      face: 'o',
      withLabel: el.label ?? true,
      fixed: !free || !options.interactive,
      label: { offset: [6, 8], fontSize: 14, strokeColor: el.color ?? INK },
    });
  const need = (id: string) => {
    const el = els.get(id);
    if (!el) throw new Error(`找不到元素「${id}」`);
    return el;
  };

  board.suspendUpdate();
  try {
    for (const def of construction.elements) {
      defs.set(def.id, def);
      let created: JxgElement | null = null;
      switch (def.type) {
        case 'point': {
          const free = typeof def.x === 'number' && typeof def.y === 'number';
          created = board.create('point', [num(def.x), num(def.y)], pointStyle(def, free));
          break;
        }
        case 'slider': {
          const [x1, y1, x2] = def.at ?? [
            bx0 + bw * 0.04,
            by1 - bh * (0.07 + 0.075 * sliderIdx),
            bx0 + bw * 0.04 + bw * (sliderCount > 0 ? 0.28 : 0.3),
          ];
          sliderIdx += 1;
          created = board.create(
            'slider',
            [
              [x1, y1],
              [x2, y1],
              [def.min, def.value, def.max],
            ],
            {
              name: def.name ?? def.id,
              snapWidth: def.step ?? -1,
              precision: 2,
              fixed: !options.interactive,
              strokeColor: '#12766e',
              fillColor: '#12766e',
              highlightFillColor: '#0d4b46',
              baseline: { strokeColor: '#94a3b8' },
              highline: { strokeColor: '#12766e' },
              label: { fontSize: 13, strokeColor: INK },
              visible: !def.hidden,
              point1: { fixed: true },
              point2: { fixed: true },
            },
          );
          sliderIds.push(def.id);
          break;
        }
        case 'glider':
          created = board.create('glider', [def.x, def.y, need(def.on)], pointStyle(def, true));
          break;
        case 'segment':
          created = board.create('segment', def.of.map(need), style(def));
          break;
        case 'line':
          created = board.create('line', def.of.map(need), style(def));
          break;
        case 'ray':
          created = board.create(
            'line',
            def.of.map(need),
            style(def, { straightFirst: false, straightLast: true }),
          );
          break;
        case 'circle': {
          const center = need(def.center);
          const second = def.through ? need(def.through) : num(def.radius ?? 1);
          created = board.create('circle', [center, second], style(def));
          break;
        }
        case 'polygon':
          created = board.create('polygon', def.of.map(need), {
            ...style(def),
            fillColor: def.fill ?? def.color ?? '#12766e',
            fillOpacity: 0.08,
            borders: {
              strokeColor: def.color ?? INK,
              strokeWidth: 1.6,
              dash: def.dash ? 2 : 0,
              highlight: false,
            },
            vertices: { visible: false },
            hasInnerPoints: false,
            highlight: false,
          });
          break;
        case 'midpoint':
          created = board.create('midpoint', def.of.map(need), pointStyle(def, false));
          break;
        case 'intersection':
          created = board.create(
            'intersection',
            [need(def.of[0]), need(def.of[1]), def.index ?? 0],
            pointStyle(def, false),
          );
          break;
        case 'perpendicular':
        case 'parallel':
          created = board.create(def.type, [need(def.line), need(def.through)], {
            ...style(def),
            point: { visible: false, withLabel: false },
          });
          break;
        case 'perpendicularBisector': {
          const [a, b] = def.of.map(need);
          const mid = board.create('midpoint', [a, b], {
            visible: false,
            withLabel: false,
          });
          const base = board.create('line', [a, b], { visible: false });
          created = board.create('perpendicular', [base, mid], {
            ...style(def),
            point: { visible: false, withLabel: false },
          });
          break;
        }
        case 'angleBisector':
          created = board.create('bisector', def.of.map(need), style(def));
          break;
        case 'circumcenter':
        case 'incenter':
          created = board.create(def.type, def.of.map(need), pointStyle(def, false));
          break;
        case 'orthocenter': {
          // JSXGraph 沒有垂心元素：H = A + B + C − 2O（O 為外心）
          const pts = def.of.map(need);
          const coords = () => {
            const [a, b, c] = pts.map((pt) => [pt.X(), pt.Y()]);
            const o = circumcenterOf(a, b, c);
            return [a[0] + b[0] + c[0] - 2 * o[0], a[1] + b[1] + c[1] - 2 * o[1]];
          };
          created = board.create('point', [() => coords()[0], () => coords()[1]], pointStyle(def, false));
          break;
        }
        case 'centroid': {
          const pts = def.of.map(need);
          created = board.create(
            'point',
            [
              () => (pts[0].X() + pts[1].X() + pts[2].X()) / 3,
              () => (pts[0].Y() + pts[1].Y() + pts[2].Y()) / 3,
            ],
            pointStyle(def, false),
          );
          break;
        }
        case 'circumcircle':
        case 'incircle':
          created = board.create(def.type, def.of.map(need), {
            ...style(def),
            center: { visible: false, withLabel: false },
          });
          break;
        case 'angle':
          created = board.create('nonreflexangle', def.of.map(need), {
            ...style(def),
            radius: Math.min(bw, bh) * 0.06,
            fillColor: def.color ?? '#12766e',
            fillOpacity: 0.15,
            withLabel: false,
            name: '',
          });
          break;
        case 'function': {
          const fn = compileExpression(def.expr, {
            sliders: sliderIds,
            points: pointIds,
            allowX: true,
          });
          const parents: unknown[] = [(x: number) => fn({ ...ctxBase, x })];
          if (def.domain) parents.push(def.domain[0], def.domain[1]);
          created = board.create('functiongraph', parents, {
            ...style(def),
            strokeWidth: 2.2,
          });
          break;
        }
        case 'text': {
          const render = compileTemplateText(def.text, {
            sliders: sliderIds,
            points: pointIds,
          });
          created = board.create('text', [def.x, def.y, () => render(ctx)], {
            fontSize: def.size ?? 14,
            strokeColor: def.color ?? INK,
            display: 'internal',
            fixed: true,
            highlight: false,
            visible: !def.hidden,
          });
          break;
        }
        case 'image': {
          const t = def.transform;
          const transforms: unknown[] = [];
          if (t.kind === 'rotate') {
            const angle = num(t.angle);
            const rad = typeof angle === 'number' ? (angle * Math.PI) / 180 : () => (angle() * Math.PI) / 180;
            transforms.push(
              board.create('transform', [rad, need(t.center)], {
                type: 'rotate',
              }),
            );
          } else if (t.kind === 'translate') {
            transforms.push(
              board.create('transform', [num(t.dx), num(t.dy)], {
                type: 'translate',
              }),
            );
          } else if (t.kind === 'reflect') {
            transforms.push(board.create('transform', [need(t.line)], { type: 'reflect' }));
          } else {
            const c = need(t.center);
            const f = num(t.factor);
            const fv = typeof f === 'number' ? () => f : f;
            transforms.push(
              board.create('transform', [() => -c.X(), () => -c.Y()], {
                type: 'translate',
              }),
              board.create('transform', [fv, fv], { type: 'scale' }),
              board.create('transform', [() => c.X(), () => c.Y()], {
                type: 'translate',
              }),
            );
          }
          const source = defs.get(def.of);
          const sourceIds = source?.type === 'polygon' ? source.of : [def.of];
          const suffix = def.suffix ?? "'";
          const images = sourceIds.map((sid) => {
            const sdef = defs.get(sid);
            const image = board.create('point', [need(sid), transforms], {
              ...pointStyle(def, false),
              name: `${sdef?.name ?? sid}${suffix}`,
            });
            els.set(`${def.id}.${sid}`, image);
            return image;
          });
          created =
            images.length >= 3
              ? board.create('polygon', images, {
                  fillColor: def.color ?? '#12766e',
                  fillOpacity: 0.12,
                  borders: {
                    strokeColor: def.color ?? INK,
                    strokeWidth: 1.6,
                    dash: def.dash ? 2 : 0,
                    highlight: false,
                  },
                  vertices: { visible: false },
                  highlight: false,
                  visible: !def.hidden,
                })
              : images[0];
          break;
        }
      }
      if (created) els.set(def.id, created);
    }
  } finally {
    board.unsuspendUpdate();
  }

  const readState = (): GeoState => {
    const state: GeoState = { points: {}, sliders: {} };
    for (const def of construction.elements) {
      const el = els.get(def.id);
      if (!el) continue;
      if (
        (def.type === 'point' && typeof def.x === 'number' && typeof def.y === 'number') ||
        def.type === 'glider'
      ) {
        state.points[def.id] = [el.X(), el.Y()];
      } else if (def.type === 'slider') {
        state.sliders[def.id] = el.Value();
      }
    }
    return state;
  };

  const snapshot = (): string => {
    const root = board.renderer.svgRoot;
    if (!root) return '';
    const clone = root.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('viewBox', `0 0 ${options.width} ${options.height}`);
    clone.setAttribute('width', String(options.width));
    clone.setAttribute('height', String(options.height));
    clone.removeAttribute('style');
    clone.setAttribute('font-family', 'sans-serif');
    return new XMLSerializer().serializeToString(clone);
  };

  return { board, readState, snapshot };
}
