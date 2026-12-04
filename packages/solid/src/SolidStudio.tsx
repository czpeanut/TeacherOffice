import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Box, Eye, FilePlus2, Move, RotateCcw, Scissors } from 'lucide-react';
import {
  createBuiltInSolid,
  projectSolidVertices,
  renderSolidToWireframeSvg,
  type SolidDimensions,
  type SolidKind,
  type VertexLabelConfig,
} from './solidMath.js';

export interface SolidStudioProps {
  onInsertSvgToHandout?: (svgMarkup: string, caption: string) => void;
}

const SOLID_OPTIONS: Array<{ kind: SolidKind; label: string }> = [
  { kind: 'cube', label: '長／正方體' },
  { kind: 'prism', label: 'n 角柱' },
  { kind: 'pyramid', label: 'n 角錐' },
  { kind: 'cylinder', label: '圓柱' },
  { kind: 'cone', label: '圓錐' },
  { kind: 'tetrahedron', label: '正四面體' },
  { kind: 'octahedron', label: '正八面體' },
];

export function SolidStudio({ onInsertSvgToHandout }: SolidStudioProps) {
  const [kind, setKind] = useState<SolidKind>('cube');
  const [dims, setDims] = useState<SolidDimensions>({
    width: 1,
    height: 1,
    depth: 1,
    sides: 3,
  });
  const [yaw, setYaw] = useState(0.55);
  const [pitch, setPitch] = useState(0.38);
  const [showHidden, setShowHidden] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [labelFontSize, setLabelFontSize] = useState(14);
  const [vertexLabels, setVertexLabels] = useState<VertexLabelConfig[]>([]);
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number>(0);
  const [enableSlice, setEnableSlice] = useState(false);
  const [sliceY, setSliceY] = useState(0);

  const svgSize = 400;
  const containerRef = useRef<HTMLDivElement>(null);
  const dragOrbitRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const dragLabelRef = useRef<{ idx: number; startX: number; startY: number; origDx: number; origDy: number } | null>(null);

  const mesh = useMemo(() => createBuiltInSolid(kind, dims), [kind, dims]);
  const projected = useMemo(
    () => projectSolidVertices(mesh, { yaw, pitch, size: svgSize }),
    [mesh, yaw, pitch],
  );

  // Sync vertex label configs when vertex count changes
  useEffect(() => {
    setVertexLabels((prev) => {
      const count = Math.min(mesh.vertices.length, 26);
      return Array.from({ length: count }, (_, i) => {
        if (prev[i]) return prev[i];
        return {
          text: String.fromCharCode(65 + i),
          dx: 10,
          dy: -8,
          visible: true,
        };
      });
    });
    setSelectedVertexIdx(0);
  }, [mesh.vertices.length]);

  const svgMarkup = useMemo(
    () =>
      renderSolidToWireframeSvg(mesh, {
        yaw,
        pitch,
        showHiddenLines: showHidden,
        showVertexLabels: showLabels,
        vertexLabels,
        labelFontSize,
        sliceY: enableSlice ? sliceY : null,
        size: svgSize,
      }),
    [mesh, yaw, pitch, showHidden, showLabels, vertexLabels, labelFontSize, enableSlice, sliceY],
  );

  const onCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOrbitRef.current = { x: e.clientX, y: e.clientY, yaw, pitch };
  };

  const onCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragLabelRef.current) {
      const { idx, startX, startY, origDx, origDy } = dragLabelRef.current;
      const dx = Math.round(origDx + (e.clientX - startX));
      const dy = Math.round(origDy + (e.clientY - startY));
      setVertexLabels((prev) =>
        prev.map((cfg, i) => (i === idx ? { ...cfg, dx, dy } : cfg)),
      );
      return;
    }
    if (!dragOrbitRef.current) return;
    const dx = e.clientX - dragOrbitRef.current.x;
    const dy = e.clientY - dragOrbitRef.current.y;
    setYaw(dragOrbitRef.current.yaw + dx * 0.01);
    setPitch(dragOrbitRef.current.pitch + dy * 0.01);
  };

  const onCanvasPointerUp = () => {
    dragOrbitRef.current = null;
    dragLabelRef.current = null;
  };

  const updateSelectedLabel = (patch: Partial<VertexLabelConfig>) => {
    setVertexLabels((prev) =>
      prev.map((cfg, i) => (i === selectedVertexIdx ? { ...cfg, ...patch } : cfg)),
    );
  };

  const activeLabel = vertexLabels[selectedVertexIdx];

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-5">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2.5">
          <Box className="h-6 w-6 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">3D 立體圖形編輯器</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setYaw(0);
              setPitch(0);
            }}
            className="h-10 rounded-md border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            正視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(Math.PI / 2);
              setPitch(0);
            }}
            className="h-10 rounded-md border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            側視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(0);
              setPitch(Math.PI / 2);
            }}
            className="h-10 rounded-md border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            俯視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(0.55);
              setPitch(0.38);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" /> 重設視角
          </button>
          {onInsertSvgToHandout && (
            <button
              type="button"
              onClick={() => onInsertSvgToHandout(svgMarkup, `${mesh.name}線稿`)}
              className="inline-flex h-10 items-center gap-1.5 rounded-md bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <FilePlus2 className="h-4 w-4" /> 線稿插入講義
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-5 lg:col-span-5">
          {/* Shape Selector */}
          <div>
            <label className="mb-2 block text-sm font-bold text-slate-700">立體形狀</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {SOLID_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => setKind(opt.kind)}
                  className={`h-10 rounded-md border px-3 text-sm font-medium cursor-pointer ${
                    kind === opt.kind
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dimensions */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-sm font-bold text-slate-800">尺寸與比例</div>
            {(kind === 'prism' || kind === 'pyramid') && (
              <div>
                <div className="mb-1 flex justify-between text-sm text-slate-700">
                  <span>底面邊數</span>
                  <span className="font-bold text-indigo-700">{dims.sides} 邊形</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={10}
                  step={1}
                  value={dims.sides}
                  onChange={(e) => setDims((d) => ({ ...d, sides: Number(e.target.value) }))}
                  className="h-3 w-full cursor-pointer accent-indigo-600"
                />
              </div>
            )}
            <div>
              <div className="mb-1 flex justify-between text-sm text-slate-700">
                <span>寬度（左右）</span>
                <span className="font-semibold">{dims.width.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={dims.width}
                onChange={(e) => setDims((d) => ({ ...d, width: Number(e.target.value) }))}
                className="h-3 w-full cursor-pointer accent-indigo-600"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm text-slate-700">
                <span>高度（上下）</span>
                <span className="font-semibold">{dims.height.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={dims.height}
                onChange={(e) => setDims((d) => ({ ...d, height: Number(e.target.value) }))}
                className="h-3 w-full cursor-pointer accent-indigo-600"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm text-slate-700">
                <span>深度（前後）</span>
                <span className="font-semibold">{dims.depth.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={dims.depth}
                onChange={(e) => setDims((d) => ({ ...d, depth: Number(e.target.value) }))}
                className="h-3 w-full cursor-pointer accent-indigo-600"
              />
            </div>
          </div>

          {/* Display & Slice Options */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={showHidden}
                onChange={(e) => setShowHidden(e.target.checked)}
                className="h-5 w-5 accent-indigo-600"
              />
              <Eye className="h-4 w-4 text-slate-600" />
              <span>顯示隱藏線（虛線）</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={showLabels}
                onChange={(e) => setShowLabels(e.target.checked)}
                className="h-5 w-5 accent-indigo-600"
              />
              <span>顯示頂點文字標籤</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSlice}
                onChange={(e) => setEnableSlice(e.target.checked)}
                className="h-5 w-5 accent-indigo-600"
              />
              <Scissors className="h-4 w-4 text-indigo-600" />
              <span>顯示水平截面</span>
            </label>
            {enableSlice && (
              <input
                type="range"
                min={-0.9}
                max={0.9}
                step={0.05}
                value={sliceY}
                onChange={(e) => setSliceY(Number(e.target.value))}
                className="h-3 w-full cursor-pointer accent-indigo-600"
              />
            )}
          </div>

          {/* Vertex Label Position & Text Editor */}
          {showLabels && vertexLabels.length > 0 && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">文字標籤位置與內容</span>
                <span className="text-xs text-slate-500">可直接在右圖拖曳紅字</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {vertexLabels.map((cfg, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSelectedVertexIdx(i)}
                    className={`h-9 min-w-[2.25rem] rounded-md border px-2 text-sm font-bold cursor-pointer ${
                      selectedVertexIdx === i
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : cfg.visible
                          ? 'border-slate-300 bg-white text-slate-800'
                          : 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                    }`}
                  >
                    {cfg.text || `#${i + 1}`}
                  </button>
                ))}
              </div>

              {activeLabel && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">標籤文字</label>
                    <input
                      type="text"
                      value={activeLabel.text}
                      onChange={(e) => updateSelectedLabel({ text: e.target.value })}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="flex h-9 items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeLabel.visible}
                        onChange={(e) => updateSelectedLabel({ visible: e.target.checked })}
                        className="h-5 w-5 accent-indigo-600"
                      />
                      <span>顯示此標籤</span>
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">
                      水平偏移 ({activeLabel.dx}px)
                    </label>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={activeLabel.dx}
                      onChange={(e) => updateSelectedLabel({ dx: Number(e.target.value) })}
                      className="h-3 w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">
                      垂直偏移 ({activeLabel.dy}px)
                    </label>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={activeLabel.dy}
                      onChange={(e) => updateSelectedLabel({ dy: Number(e.target.value) })}
                      className="h-3 w-full accent-indigo-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1 flex justify-between text-xs text-slate-600">
                  <span>標籤字體大小</span>
                  <span>{labelFontSize}px</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={24}
                  value={labelFontSize}
                  onChange={(e) => setLabelFontSize(Number(e.target.value))}
                  className="h-3 w-full accent-indigo-600"
                />
              </div>
            </div>
          )}
        </div>

        {/* Right 3D Interactive Viewport */}
        <div
          ref={containerRef}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          className="lg:col-span-7 flex flex-col items-center justify-center rounded-lg border border-slate-300 bg-slate-50 p-4 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="relative" style={{ width: svgSize, height: svgSize }}>
            <div dangerouslySetInnerHTML={{ __html: svgMarkup }} />
            {/* Interactive drag handles over vertex labels */}
            {showLabels &&
              vertexLabels.map((cfg, i) => {
                const pt = projected[i];
                if (!pt || !cfg.visible) return null;
                return (
                  <div
                    key={i}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedVertexIdx(i);
                      containerRef.current?.setPointerCapture(e.pointerId);
                      dragLabelRef.current = {
                        idx: i,
                        startX: e.clientX,
                        startY: e.clientY,
                        origDx: cfg.dx,
                        origDy: cfg.dy,
                      };
                    }}
                    title={`拖曳調整 ${cfg.text} 位置`}
                    style={{
                      left: pt.x + cfg.dx - 10,
                      top: pt.y + cfg.dy - 18,
                    }}
                    className={`absolute h-7 w-7 rounded-full border-2 cursor-move flex items-center justify-center ${
                      selectedVertexIdx === i
                        ? 'border-indigo-500 bg-indigo-500/15'
                        : 'border-transparent hover:border-slate-400/60'
                    }`}
                  />
                );
              })}
          </div>
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-slate-600">
            <Move className="h-4 w-4" />
            拖曳空白處旋轉立體；直接拖曳紅色頂點標籤可微調位置
          </p>
        </div>
      </div>
    </div>
  );
}
