import { useEffect, useId, useRef, useState } from 'react';
import { RollingTriangleLoader } from '@lectern/ui';
import { applyState, validateConstruction, type GeoConstruction } from './construction.js';
import { buildConstruction, loadJsxGraph, type BuiltGeo, type JxgNamespace } from './build.js';

export interface GeoViewProps {
  construction: GeoConstruction;
  /** 拖曳點或滑桿放開後回傳更新的建構 */
  onChange?: (next: GeoConstruction) => void;
  /** 每次重繪後回傳 SVG 快照（供列印與縮圖使用） */
  onSnapshot?: (svg: string) => void;
  /** 先前儲存的快照：JSXGraph 載入前先顯示 */
  fallbackSvg?: string;
  interactive?: boolean;
  height: number;
  /** 固定寬度；省略時依容器寬度 */
  width?: number;
  className?: string;
}

/** JSXGraph 會在容器內插入自己的節點，因此用獨立 div 包住，不交給 React 管理子節點 */
export function GeoView({
  construction,
  onChange,
  onSnapshot,
  fallbackSvg,
  interactive = true,
  height,
  width,
  className,
}: GeoViewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const builtRef = useRef<BuiltGeo | null>(null);
  const jxgRef = useRef<JxgNamespace | null>(null);
  const lastKeyRef = useRef('');
  const lastEmittedRef = useRef('');
  const lastSnapshotRef = useRef(fallbackSvg ?? '');
  const constructionRef = useRef(construction);
  const callbacksRef = useRef({ onChange, onSnapshot });
  callbacksRef.current = { onChange, onSnapshot };
  constructionRef.current = construction;

  const [jxgReady, setJxgReady] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [measuredWidth, setMeasuredWidth] = useState(width ?? 0);
  const [error, setError] = useState<string | null>(null);
  const reactId = useId();
  const hostId = `lectern-geo-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    let cancelled = false;
    loadJsxGraph()
      .then((JXG) => {
        if (cancelled) return;
        jxgRef.current = JXG;
        setJxgReady(true);
      })
      .catch((err: unknown) => setError(`無法載入動態幾何引擎：${String(err)}`));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (width) {
      setMeasuredWidth(width);
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.clientWidth);
      if (w > 0) setMeasuredWidth((prev) => (Math.abs(prev - w) > 2 ? w : prev));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  const constructionJson = JSON.stringify(construction);

  useEffect(() => {
    const JXG = jxgRef.current;
    const host = hostRef.current;
    if (!jxgReady || !JXG || !host || measuredWidth <= 0) return;
    const key = `${measuredWidth}x${height}|${interactive ? 1 : 0}`;
    // 自己剛回傳的變更不需重建（避免拖曳後跳動）
    if (key === lastKeyRef.current && constructionJson === lastEmittedRef.current && builtRef.current) return;

    const errors = validateConstruction(constructionRef.current);
    if (errors.length) {
      setError(errors.slice(0, 3).join('；'));
      return;
    }
    if (builtRef.current) {
      JXG.JSXGraph.freeBoard(builtRef.current.board);
      builtRef.current = null;
    }
    host.innerHTML = '';
    const inner = document.createElement('div');
    inner.id = hostId;
    inner.style.width = `${measuredWidth}px`;
    inner.style.height = `${height}px`;
    host.appendChild(inner);
    try {
      const built = buildConstruction(JXG, inner, constructionRef.current, {
        width: measuredWidth,
        height,
        interactive,
      });
      builtRef.current = built;
      lastKeyRef.current = key;
      lastEmittedRef.current = constructionJson;
      setError(null);
      setDrawn(true);
      const emitSnapshot = () => {
        const svg = built.snapshot();
        if (svg && svg !== lastSnapshotRef.current) {
          lastSnapshotRef.current = svg;
          callbacksRef.current.onSnapshot?.(svg);
        }
      };
      emitSnapshot();
      built.board.on('up', () => {
        const next = applyState(constructionRef.current, built.readState());
        if (next !== constructionRef.current) {
          lastEmittedRef.current = JSON.stringify(next);
          constructionRef.current = next;
          callbacksRef.current.onChange?.(next);
        }
        emitSnapshot();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [jxgReady, measuredWidth, height, interactive, constructionJson, hostId]);

  useEffect(
    () => () => {
      if (builtRef.current && jxgRef.current) {
        jxgRef.current.JSXGraph.freeBoard(builtRef.current.board);
        builtRef.current = null;
      }
    },
    [],
  );

  const showFallback = !drawn;
  return (
    <div
      ref={outerRef}
      className={className}
      data-geo-view=""
      style={{ position: 'relative', width: width ? `${width}px` : '100%', height: `${height}px` }}
      onPointerDown={interactive ? (e) => e.stopPropagation() : undefined}
    >
      <div ref={hostRef} style={{ position: 'absolute', inset: 0, touchAction: 'none' }} />
      {showFallback && !error ? (
        fallbackSvg ? (
          <div
            style={{ position: 'absolute', inset: 0 }}
            dangerouslySetInnerHTML={{ __html: fallbackSvg }}
          />
        ) : (
          <div style={{ position: 'absolute', inset: 0 }} className="flex items-center justify-center">
            <RollingTriangleLoader compact label="載入動態幾何…" />
          </div>
        )
      ) : null}
      {error ? (
        <div
          data-lp-chrome=""
          className="absolute inset-x-0 bottom-0 border-t border-red-300 bg-red-50 px-2 py-1 text-xs text-red-700"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
