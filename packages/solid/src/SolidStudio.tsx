import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Box, Eye, FilePlus2, RotateCcw, Scissors } from 'lucide-react';
import {
  createBuiltInSolid,
  renderSolidToWireframeSvg,
  type SolidKind,
} from './solidMath.js';

export interface SolidStudioProps {
  onInsertSvgToHandout?: (svgMarkup: string, caption: string) => void;
}

const SOLID_OPTIONS: Array<{ kind: SolidKind; label: string }> = [
  { kind: 'cube', label: '正方體' },
  { kind: 'triangular-prism', label: '三角柱' },
  { kind: 'hexagonal-prism', label: '六角柱' },
  { kind: 'square-pyramid', label: '四角錐' },
  { kind: 'tetrahedron', label: '正四面體' },
  { kind: 'octahedron', label: '正八面體' },
];

export function SolidStudio({ onInsertSvgToHandout }: SolidStudioProps) {
  const [kind, setKind] = useState<SolidKind>('cube');
  const [yaw, setYaw] = useState(0.55);
  const [pitch, setPitch] = useState(0.38);
  const [showHidden, setShowHidden] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [enableSlice, setEnableSlice] = useState(false);
  const [sliceY, setSliceY] = useState(0);

  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const mesh = useMemo(() => createBuiltInSolid(kind), [kind]);
  const svgMarkup = useMemo(
    () =>
      renderSolidToWireframeSvg(mesh, {
        yaw,
        pitch,
        showHiddenLines: showHidden,
        showVertexLabels: showLabels,
        sliceY: enableSlice ? sliceY : null,
        size: 360,
      }),
    [mesh, yaw, pitch, showHidden, showLabels, enableSlice, sliceY],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, yaw, pitch };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setYaw(dragRef.current.yaw + dx * 0.01);
    setPitch(dragRef.current.pitch + dy * 0.01);
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Box className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">3D 立體與三視圖／截面教學</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setYaw(0);
              setPitch(0);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 cursor-pointer"
          >
            正視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(Math.PI / 2);
              setPitch(0);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 cursor-pointer"
          >
            側視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(0);
              setPitch(Math.PI / 2);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 cursor-pointer"
          >
            俯視圖
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(0.55);
              setPitch(0.38);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 重設
          </button>
          {onInsertSvgToHandout && (
            <button
              type="button"
              onClick={() => onInsertSvgToHandout(svgMarkup, `${mesh.name}線稿`)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5" /> 線稿插入講義
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">內建立體</label>
            <div className="grid grid-cols-2 gap-1.5">
              {SOLID_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => setKind(opt.kind)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    kind === opt.kind
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showHidden}
                onChange={(e) => setShowHidden(e.target.checked)}
              />
              <Eye className="h-3.5 w-3.5 text-slate-500" />
              顯示隱藏線（虛線）
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showLabels}
                onChange={(e) => setShowLabels(e.target.checked)}
              />
              顯示頂點標記（A, B, C…）
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSlice}
                onChange={(e) => setEnableSlice(e.target.checked)}
              />
              <Scissors className="h-3.5 w-3.5 text-indigo-600" />
              顯示水平截面
            </label>
            {enableSlice && (
              <div className="pt-1">
                <input
                  type="range"
                  min={-0.9}
                  max={0.9}
                  step={0.05}
                  value={sliceY}
                  onChange={(e) => setSliceY(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}
          </div>
        </div>

        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="md:col-span-2 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 p-4 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div dangerouslySetInnerHTML={{ __html: svgMarkup }} />
          <p className="mt-2 text-xs text-slate-400">拖曳旋轉視角 · 可直接點擊「線稿插入講義」</p>
        </div>
      </div>
    </div>
  );
}
