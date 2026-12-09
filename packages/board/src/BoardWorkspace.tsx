import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getStroke } from 'perfect-freehand';
import { renderMathToHtml } from '@lectern/math';
import type { Board, BoardObject, BoardPage, InkPoint, SlideLayout } from '@lectern/model';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dices,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer,
  Pen,
  Play,
  Plus,
  Ruler,
  Sigma,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { recognizeShape } from './shapeRecognition.js';

export interface BoardWorkspaceProps {
  board: Board;
  onChange: (updated: Board) => void;
  onExportNotesHtml?: (board: Board) => void;
}

type ToolMode = 'pen' | 'highlighter' | 'eraser' | 'select' | 'laser';

const PEN_COLORS = ['#111827', '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed'];
const PEN_WIDTHS = [3, 6, 10];

function getSvgPathFromStroke(points: number[][]): string {
  if (!points.length) return '';
  const d = points.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...points[0], 'Q'] as (string | number)[],
  );
  d.push('Z');
  return d.join(' ');
}

function genId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtmlText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderSlideTextHtml(raw: string): string {
  const tokens: string[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(escapeHtmlText(raw.slice(lastIdx, match.index)).replaceAll('\n', '<br />'));
    }
    const displayMode = Boolean(match[1]);
    const latex = (match[1] ?? match[2] ?? '').trim();
    tokens.push(renderMathToHtml(latex, { displayMode }));
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < raw.length) {
    tokens.push(escapeHtmlText(raw.slice(lastIdx)).replaceAll('\n', '<br />'));
  }
  return tokens.join('');
}

export function BoardWorkspace({ board, onChange, onExportNotesHtml }: BoardWorkspaceProps) {
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<ToolMode>('pen');
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [width, setWidth] = useState(PEN_WIDTHS[0]);
  const [shapeAssist, setShapeAssist] = useState(true);
  const [showRuler, setShowRuler] = useState(false);
  const [rulerPos, setRulerPos] = useState({ x: 180, y: 260, angle: 0 });
  const [presentMode, setPresentMode] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(Infinity);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [showNotes, setShowNotes] = useState(true);
  const [activeDraftPoints, setActiveDraftPoints] = useState<InkPoint[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Classroom tools: countdown timer & random student picker
  const [timerOpen, setTimerOpen] = useState(false);
  const [timerSec, setTimerSec] = useState(180);
  const [timerRunning, setTimerRunning] = useState(false);
  const [pickerMax, setPickerMax] = useState(35);
  const [pickedNum, setPickedNum] = useState<number | null>(null);

  // Ink replay
  const [replaying, setReplaying] = useState(false);
  const [replayProgress, setReplayProgress] = useState(1);

  const svgRef = useRef<SVGSVGElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number } | null>(null);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const availW = Math.max(240, el.clientWidth - 24);
      const availH = Math.max(135, el.clientHeight - 24);
      const fitW = Math.min(availW, availH * (16 / 9), 1024);
      const fitH = fitW * (9 / 16);
      setStageBox({ w: Math.round(fitW), h: Math.round(fitH) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [presentMode]);

  const currentPage: BoardPage = board.pages[pageIdx] ?? board.pages[0];

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!presentMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        const totalSteps = currentPage?.steps.length ?? 0;
        if (currentStep < totalSteps) {
          setCurrentStep((s) => s + 1);
        } else if (pageIdx < board.pages.length - 1) {
          setPageIdx((p) => p + 1);
          setCurrentStep(0);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (currentStep > 0) {
          setCurrentStep((s) => s - 1);
        } else if (pageIdx > 0) {
          setPageIdx((p) => p - 1);
          setCurrentStep(Infinity);
        }
      } else if (e.key === 'Escape') {
        setPresentMode(false);
        setCurrentStep(Infinity);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentMode, currentStep, pageIdx, board.pages.length, currentPage?.steps.length]);

  const updateCurrentPage = (updater: (page: BoardPage) => BoardPage) => {
    const nextPages = board.pages.map((p, idx) => (idx === pageIdx ? updater(p) : p));
    onChange({ ...board, pages: nextPages });
  };

  const getSvgCoords = (e: ReactPointerEvent<SVGSVGElement>): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const mapped = pt.matrixTransform(ctm.inverse());
      return [mapped.x, mapped.y];
    }
    const rect = svg.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) / rect.width) * 960,
      ((e.clientY - rect.top) / rect.height) * 540,
    ];
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const [x, y] = getSvgCoords(e);
    if (tool === 'laser') {
      setLaserPos({ x, y });
      return;
    }
    if (tool === 'pen' || tool === 'highlighter') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveDraftPoints([[x, y, e.pressure || 0.5, Date.now()]]);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const [x, y] = getSvgCoords(e);
    if (tool === 'laser') {
      setLaserPos({ x, y });
      return;
    }
    if (dragStateRef.current) {
      const { id, startX, startY, origX, origY } = dragStateRef.current;
      const dx = x - startX;
      const dy = y - startY;
      updateCurrentPage((p) => ({
        ...p,
        objects: p.objects.map((o) => (o.id === id ? { ...o, x: origX + dx, y: origY + dy } : o)),
      }));
      return;
    }
    if (activeDraftPoints && (tool === 'pen' || tool === 'highlighter')) {
      setActiveDraftPoints((prev) =>
        prev ? [...prev, [x, y, e.pressure || 0.5, Date.now()]] : null,
      );
    }
  };

  const handlePointerUp = () => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      return;
    }
    if (!activeDraftPoints || activeDraftPoints.length < 2) {
      setActiveDraftPoints(null);
      return;
    }

    const recognized = shapeAssist && tool === 'pen' ? recognizeShape(activeDraftPoints) : null;
    if (recognized) {
      const shapeObj: BoardObject = {
        id: genId('shape'),
        kind: 'shape',
        x: 0,
        y: 0,
        rotation: 0,
        data: { ...recognized, color, width },
      };
      updateCurrentPage((p) => ({ ...p, objects: [...p.objects, shapeObj] }));
    } else {
      const inkObj: BoardObject = {
        id: genId('ink'),
        kind: 'ink',
        x: 0,
        y: 0,
        rotation: 0,
        data: {
          points: activeDraftPoints,
          color,
          width: tool === 'highlighter' ? width * 3 : width,
          highlighter: tool === 'highlighter',
        },
      };
      updateCurrentPage((p) => ({ ...p, objects: [...p.objects, inkObj] }));
    }
    setActiveDraftPoints(null);
  };

  const addSlide = (layout: SlideLayout = 'blank') => {
    const objects: BoardObject[] = [];
    if (layout === 'title') {
      objects.push(
        { id: genId('txt'), kind: 'text', x: 160, y: 180, width: 640, rotation: 0, data: { text: '課程單元標題', fontSize: 36, bold: true } },
        { id: genId('txt'), kind: 'text', x: 160, y: 260, width: 640, rotation: 0, data: { text: '副標題／授課教師', fontSize: 20 } },
      );
    } else if (layout === 'twoColumn') {
      objects.push(
        { id: genId('txt'), kind: 'text', x: 60, y: 60, width: 400, rotation: 0, data: { text: '左側重點欄位', fontSize: 22 } },
        { id: genId('txt'), kind: 'text', x: 500, y: 60, width: 400, rotation: 0, data: { text: '右側對照／範例', fontSize: 22 } },
      );
    } else if (layout === 'summary') {
      objects.push(
        { id: genId('txt'), kind: 'text', x: 80, y: 50, width: 800, rotation: 0, data: { text: '本節重點歸納', fontSize: 28, bold: true } },
        { id: genId('mask'), kind: 'revealMask', x: 80, y: 140, width: 520, height: 70, rotation: 0, data: { label: '點擊揭曉重點答案' } },
      );
    }

    const newPage: BoardPage = {
      id: genId('page'),
      layout,
      notes: '',
      infinite: false,
      background: { type: 'blank' },
      objects,
      steps: [],
    };
    onChange({ ...board, pages: [...board.pages, newPage] });
    setPageIdx(board.pages.length);
  };

  const addTextObject = () => {
    const obj: BoardObject = {
      id: genId('txt'),
      kind: 'text',
      x: 120,
      y: 120,
      width: 360,
      rotation: 0,
      data: { text: '雙擊或選取編輯文字', fontSize: 22 },
    };
    updateCurrentPage((p) => ({ ...p, objects: [...p.objects, obj] }));
    setTool('select');
    setSelectedId(obj.id);
  };

  const addMathObject = () => {
    const latex = window.prompt('輸入 LaTeX 公式（例：\\dfrac{-b \\pm \\sqrt{b^2-4ac}}{2a}）', 'a^2 + b^2 = c^2');
    if (!latex) return;
    const obj: BoardObject = {
      id: genId('math'),
      kind: 'math',
      x: 160,
      y: 160,
      rotation: 0,
      data: { latex },
    };
    updateCurrentPage((p) => ({ ...p, objects: [...p.objects, obj] }));
  };

  const addRevealMask = () => {
    const obj: BoardObject = {
      id: genId('mask'),
      kind: 'revealMask',
      x: 200,
      y: 200,
      width: 240,
      height: 64,
      rotation: 0,
      data: { label: '點擊揭曉' },
    };
    updateCurrentPage((p) => ({
      ...p,
      objects: [...p.objects, obj],
      steps: [...p.steps, { id: genId('step'), actions: [{ objectId: obj.id, kind: 'reveal' }] }],
    }));
  };

  const startInkReplay = () => {
    setReplaying(true);
    setReplayProgress(0);
    const start = performance.now();
    const duration = 2000;
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      setReplayProgress(p);
      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        setReplaying(false);
      }
    };
    requestAnimationFrame(tick);
  };

  const isObjectVisibleAtStep = (objId: string): boolean => {
    if (!presentMode || currentStep === Infinity) return true;
    const stepIndex = currentPage.steps.findIndex((s) =>
      s.actions.some((a) => a.objectId === objId && a.kind === 'appear'),
    );
    if (stepIndex === -1) return true;
    return currentStep >= stepIndex + 1;
  };

  const backgroundPattern = useMemo(() => {
    const bgType = currentPage?.background.type ?? 'blank';
    if (bgType === 'grid') {
      return (
        <defs>
          <pattern id="lectern-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#e2e8f0" strokeWidth="1" />
          </pattern>
        </defs>
      );
    }
    if (bgType === 'dots') {
      return (
        <defs>
          <pattern id="lectern-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="12" cy="12" r="1.5" fill="#cbd5e1" />
          </pattern>
        </defs>
      );
    }
    if (bgType === 'lines') {
      return (
        <defs>
          <pattern id="lectern-lines" width="960" height="36" patternUnits="userSpaceOnUse">
            <line x1="0" y1="35" x2="960" y2="35" stroke="#cbd5e1" strokeWidth="1" />
          </pattern>
        </defs>
      );
    }
    return null;
  }, [currentPage?.background.type]);

  const bgFill =
    currentPage?.background.type === 'grid'
      ? 'url(#lectern-grid)'
      : currentPage?.background.type === 'dots'
        ? 'url(#lectern-dots)'
        : currentPage?.background.type === 'lines'
          ? 'url(#lectern-lines)'
          : '#ffffff';

  return (
    <div
      className={`flex flex-1 min-h-0 h-full flex-col overflow-hidden border border-slate-300 bg-white ${
        presentMode ? 'fixed inset-0 z-50 border-0 bg-slate-950' : ''
      }`}
    >
      {/* Top Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 ${
          presentMode ? 'border-slate-800 bg-slate-900 text-slate-100' : 'border-slate-300 bg-slate-100 rounded-t-lg'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTool('select')}
            className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${tool === 'select' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-300 hover:bg-slate-50'}`}
            title="選取／移動"
          >
            <MousePointer className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTool('pen')}
            className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${tool === 'pen' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-300 hover:bg-slate-50'}`}
            title="手寫筆"
          >
            <Pen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTool('highlighter')}
            className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${tool === 'highlighter' ? 'bg-amber-500 text-white' : 'bg-white border border-slate-300 hover:bg-slate-50'}`}
            title="螢光筆"
          >
            <Highlighter className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`flex h-9 w-9 items-center justify-center rounded-md cursor-pointer ${tool === 'eraser' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-300 hover:bg-slate-50'}`}
            title="物件橡皮擦（點擊物件刪除）"
          >
            <Eraser className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTool('laser')}
            className={`h-9 rounded-md px-3 text-sm font-medium cursor-pointer ${tool === 'laser' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-300 hover:bg-slate-50'}`}
            title="雷射筆"
          >
            雷射
          </button>

          <div className="mx-1 h-5 w-px bg-slate-300" />
          {PEN_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                color === c ? 'border-indigo-600 scale-110' : 'border-white'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          {PEN_WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWidth(w)}
              className={`h-9 rounded-md px-2.5 text-sm cursor-pointer ${
                width === w ? 'bg-indigo-100 text-indigo-800 font-bold border border-indigo-300' : 'bg-white border border-slate-300 text-slate-600'
              }`}
            >
              {w}px
            </button>
          ))}

          <div className="mx-1 h-5 w-px bg-slate-300" />
          <button
            type="button"
            onClick={addTextObject}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
          >
            <Type className="h-4 w-4" /> 文字
          </button>
          <button
            type="button"
            onClick={addMathObject}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
          >
            <Sigma className="h-4 w-4" /> 公式
          </button>
          <button
            type="button"
            onClick={addRevealMask}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
          >
            <EyeOff className="h-4 w-4" /> 遮罩揭曉
          </button>
          <button
            type="button"
            onClick={() => setShapeAssist((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm cursor-pointer ${
              shapeAssist ? 'border-emerald-300 bg-emerald-100 text-emerald-900 font-medium' : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            <Sparkles className="h-4 w-4" /> 圖形修正
          </button>
          <button
            type="button"
            onClick={() => setShowRuler((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm cursor-pointer ${
              showRuler ? 'border-indigo-300 bg-indigo-100 text-indigo-900 font-medium' : 'border-slate-300 bg-white hover:bg-slate-50'
            }`}
          >
            <Ruler className="h-4 w-4" /> 直尺
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startInkReplay}
            disabled={replaying}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Play className="h-4 w-4" /> 重播板書
          </button>
          <button
            type="button"
            onClick={() => setTimerOpen((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Clock className="h-4 w-4" />
            {Math.floor(timerSec / 60)}:{String(timerSec % 60).padStart(2, '0')}
          </button>
          <button
            type="button"
            onClick={() => setPickedNum(Math.floor(Math.random() * pickerMax) + 1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Dices className="h-4 w-4" />
            {pickedNum ? `抽中 ${pickedNum} 號` : '抽籤'}
          </button>
          {onExportNotesHtml && (
            <button
              type="button"
              onClick={() => onExportNotesHtml(board)}
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              匯出筆記
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPresentMode((v) => !v);
              setCurrentStep(presentMode ? Infinity : 0);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            {presentMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {presentMode ? '結束簡報' : '上課簡報'}
          </button>
        </div>
      </div>

      {/* Timer quick bar */}
      {timerOpen && (
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-amber-900">課堂倒數計時：</span>
            {[60, 180, 300, 600].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  setTimerSec(sec);
                  setTimerRunning(false);
                }}
                className="rounded bg-white px-2 py-0.5 border border-amber-200 cursor-pointer"
              >
                {sec / 60} 分
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="rounded bg-amber-600 px-2.5 py-0.5 font-medium text-white cursor-pointer"
            >
              {timerRunning ? '暫停' : '開始'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span>座號上限：</span>
            <input
              type="number"
              min={1}
              max={99}
              value={pickerMax}
              onChange={(e) => setPickerMax(Number(e.target.value) || 35)}
              className="w-12 rounded border border-amber-300 bg-white px-1 py-0.5"
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Slide Thumbnails Sidebar (hidden in present mode) */}
        {!presentMode && (
          <aside className="flex w-44 shrink-0 flex-col gap-2 border-r border-slate-200 bg-slate-50/70 p-2.5 min-h-0 overflow-hidden">
            <div className="flex shrink-0 items-center justify-between text-xs font-semibold text-slate-600">
              <span>投影片 ({board.pages.length})</span>
              <button
                type="button"
                onClick={() => addSlide('blank')}
                className="bg-indigo-700 p-1 text-white hover:bg-indigo-800 cursor-pointer"
                title="新增空白頁"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => addSlide('title')}
                className="border border-slate-200 bg-white px-1.5 py-1 text-[11px] hover:bg-indigo-50 cursor-pointer"
              >
                + 標題頁
              </button>
              <button
                type="button"
                onClick={() => addSlide('twoColumn')}
                className="border border-slate-200 bg-white px-1.5 py-1 text-[11px] hover:bg-indigo-50 cursor-pointer"
              >
                + 雙欄頁
              </button>
              <button
                type="button"
                onClick={() => addSlide('summary')}
                className="col-span-2 border border-slate-200 bg-white px-1.5 py-1 text-[11px] hover:bg-indigo-50 cursor-pointer"
              >
                + 重點揭曉頁
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {board.pages.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => setPageIdx(idx)}
                  className={`flex items-center justify-between border p-2 text-xs cursor-pointer ${
                    idx === pageIdx
                      ? 'border-indigo-700 bg-indigo-50 text-indigo-800 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>第 {idx + 1} 頁</span>
                  {board.pages.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = board.pages.filter((_, i) => i !== idx);
                        onChange({ ...board, pages: next });
                        setPageIdx(Math.max(0, idx - 1));
                      }}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="shrink-0 border-t border-slate-200 pt-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-500">頁面背景</label>
              <select
                value={currentPage?.background.type ?? 'blank'}
                onChange={(e) =>
                  updateCurrentPage((p) => ({
                    ...p,
                    background: { type: e.target.value as BoardPage['background']['type'] },
                  }))
                }
                className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-xs"
              >
                <option value="blank">空白</option>
                <option value="grid">方格紙</option>
                <option value="dots">點陣</option>
                <option value="lines">橫線</option>
                <option value="coordinate">座標平面</option>
              </select>
            </div>
          </aside>
        )}

        {/* 16:9 Vector Canvas */}
        <div
          ref={stageRef}
          className="flex flex-1 min-h-0 min-w-0 items-center justify-center bg-slate-200/70 p-3 overflow-hidden"
        >
          <div
            className="relative shrink-0 bg-white shadow-lg overflow-hidden border border-slate-300"
            style={
              stageBox
                ? { width: `${stageBox.w}px`, height: `${stageBox.h}px` }
                : { width: '100%', maxWidth: '896px', aspectRatio: '16 / 9' }
            }
          >
            <svg
              ref={svgRef}
              viewBox="0 0 960 540"
              className="h-full w-full touch-none select-none"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => setLaserPos(null)}
            >
              {backgroundPattern}
              <rect x="0" y="0" width="960" height="540" fill={bgFill} />

              {currentPage?.background.type === 'coordinate' && (
                <g stroke="#94a3b8" strokeWidth="1.5">
                  <line x1="40" y1="270" x2="920" y2="270" />
                  <line x1="480" y1="30" x2="480" y2="510" />
                </g>
              )}

              {/* Render Board Objects */}
              {currentPage?.objects.map((obj, objIndex) => {
                if (!isObjectVisibleAtStep(obj.id)) return null;

                if (obj.kind === 'ink') {
                  const rawPts = (obj.data.points as InkPoint[]) ?? [];
                  const maxCount = replaying
                    ? Math.max(2, Math.floor(rawPts.length * replayProgress))
                    : rawPts.length;
                  const sliced = rawPts.slice(0, maxCount);
                  const stroke = getStroke(sliced, {
                    size: Number(obj.data.width ?? 4),
                    thinning: 0.45,
                    smoothing: 0.5,
                    streamline: 0.5,
                  });
                  const pathD = getSvgPathFromStroke(stroke);
                  return (
                    <path
                      key={obj.id}
                      d={pathD}
                      fill={String(obj.data.color ?? '#111827')}
                      opacity={obj.data.highlighter ? 0.35 : 1}
                      onClick={() => {
                        if (tool === 'eraser') {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.filter((o) => o.id !== obj.id),
                          }));
                        }
                      }}
                      className={tool === 'eraser' ? 'cursor-crosshair hover:opacity-50' : ''}
                    />
                  );
                }

                if (obj.kind === 'shape') {
                  const sColor = String(obj.data.color ?? '#111827');
                  const sWidth = Number(obj.data.width ?? 3);
                  const onErase = () => {
                    if (tool === 'eraser') {
                      updateCurrentPage((p) => ({
                        ...p,
                        objects: p.objects.filter((o) => o.id !== obj.id),
                      }));
                    }
                  };
                  if (obj.data.kind === 'line') {
                    return (
                      <line
                        key={obj.id}
                        x1={Number(obj.data.x1)}
                        y1={Number(obj.data.y1)}
                        x2={Number(obj.data.x2)}
                        y2={Number(obj.data.y2)}
                        stroke={sColor}
                        strokeWidth={sWidth}
                        strokeLinecap="round"
                        onClick={onErase}
                      />
                    );
                  }
                  if (obj.data.kind === 'circle') {
                    return (
                      <circle
                        key={obj.id}
                        cx={Number(obj.data.cx)}
                        cy={Number(obj.data.cy)}
                        r={Number(obj.data.r)}
                        fill="none"
                        stroke={sColor}
                        strokeWidth={sWidth}
                        onClick={onErase}
                      />
                    );
                  }
                  if (obj.data.kind === 'rect') {
                    const rectStroke =
                      typeof obj.data.strokeWidth === 'number' ? obj.data.strokeWidth : sWidth;
                    return (
                      <rect
                        key={obj.id}
                        x={Number(obj.data.x)}
                        y={Number(obj.data.y)}
                        width={Number(obj.data.width)}
                        height={Number(obj.data.height)}
                        fill={String(obj.data.fill ?? 'none')}
                        stroke={rectStroke > 0 ? sColor : 'none'}
                        strokeWidth={rectStroke}
                        strokeDasharray={obj.data.dashed ? '6 4' : undefined}
                        onClick={onErase}
                      />
                    );
                  }
                }

                if (obj.kind === 'text') {
                  const boxWidth = Number(obj.width ?? 820);
                  const fontSize = Number(obj.data.fontSize ?? 22);
                  const boxHeight = Number(obj.data.height ?? 380);
                  const textColor = String(obj.data.color ?? '#0f172a');
                  const textAlign = String(obj.data.align ?? 'left') as 'left' | 'center' | 'right';
                  const html = renderSlideTextHtml(String(obj.data.text ?? ''));
                  return (
                    <g
                      key={obj.id}
                      transform={`translate(${obj.x}, ${obj.y})`}
                      onPointerDown={(e) => {
                        if (tool === 'eraser') {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.filter((o) => o.id !== obj.id),
                          }));
                          return;
                        }
                        if (tool === 'select') {
                          e.stopPropagation();
                          const [sx, sy] = getSvgCoords(e as unknown as ReactPointerEvent<SVGSVGElement>);
                          dragStateRef.current = { id: obj.id, startX: sx, startY: sy, origX: obj.x, origY: obj.y };
                          setSelectedId(obj.id);
                        }
                      }}
                      onDoubleClick={() => {
                        const next = window.prompt('編輯文字', String(obj.data.text ?? ''));
                        if (next !== null) {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.map((o) =>
                              o.id === obj.id ? { ...o, data: { ...o.data, text: next } } : o,
                            ),
                          }));
                        }
                      }}
                      className={tool === 'select' ? 'cursor-move' : ''}
                    >
                      <foreignObject x={0} y={0} width={boxWidth} height={boxHeight}>
                        <div
                          className="select-none break-words"
                          style={{
                            fontSize: `${fontSize}px`,
                            fontWeight: obj.data.bold ? 700 : 400,
                            color: textColor,
                            textAlign,
                            lineHeight: 1.55,
                          }}
                          dangerouslySetInnerHTML={{ __html: html }}
                        />
                      </foreignObject>
                      {selectedId === obj.id && (
                        <rect
                          x={-4}
                          y={-4}
                          width={boxWidth + 8}
                          height={Math.min(boxHeight, fontSize * 2.5)}
                          fill="none"
                          stroke="#12766e"
                          strokeDasharray="4 2"
                        />
                      )}
                    </g>
                  );
                }

                if (obj.kind === 'image') {
                  return (
                    <image
                      key={obj.id}
                      href={String(obj.data.src ?? '')}
                      x={obj.x}
                      y={obj.y}
                      width={Number(obj.width ?? 820)}
                      height={Number(obj.data.height ?? 320)}
                      preserveAspectRatio="xMidYMid meet"
                      onClick={() => {
                        if (tool === 'eraser') {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.filter((o) => o.id !== obj.id),
                          }));
                        }
                      }}
                    />
                  );
                }

                if (obj.kind === 'math') {
                  const html = renderMathToHtml(String(obj.data.latex ?? ''), { displayMode: true });
                  return (
                    <foreignObject
                      key={obj.id}
                      x={obj.x}
                      y={obj.y}
                      width={420}
                      height={90}
                      onClick={() => {
                        if (tool === 'eraser') {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.filter((o) => o.id !== obj.id),
                          }));
                        }
                      }}
                    >
                      <div
                        className="inline-block rounded-lg bg-white/90 px-3 py-1 text-slate-900 shadow-xs"
                        dangerouslySetInnerHTML={{ __html: html }}
                      />
                    </foreignObject>
                  );
                }

                if (obj.kind === 'revealMask') {
                  const isRevealed = Boolean(revealedIds[obj.id]);
                  if (isRevealed) return null;
                  return (
                    <g
                      key={obj.id}
                      transform={`translate(${obj.x}, ${obj.y})`}
                      onClick={() => {
                        if (tool === 'eraser') {
                          updateCurrentPage((p) => ({
                            ...p,
                            objects: p.objects.filter((o) => o.id !== obj.id),
                          }));
                        } else {
                          setRevealedIds((prev) => ({ ...prev, [obj.id]: true }));
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        width={obj.width ?? 240}
                        height={obj.height ?? 60}
                        rx={8}
                        fill="#4f46e5"
                        opacity={0.92}
                      />
                      <text
                        x={(obj.width ?? 240) / 2}
                        y={(obj.height ?? 60) / 2 + 5}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize={16}
                        fontWeight="bold"
                      >
                        {String(obj.data.label ?? '點擊揭曉')} #{objIndex + 1}
                      </text>
                    </g>
                  );
                }

                return null;
              })}

              {/* Active Ink Stroke */}
              {activeDraftPoints && (
                <path
                  d={getSvgPathFromStroke(
                    getStroke(activeDraftPoints, {
                      size: tool === 'highlighter' ? width * 3 : width,
                      thinning: 0.45,
                      smoothing: 0.5,
                    }),
                  )}
                  fill={color}
                  opacity={tool === 'highlighter' ? 0.35 : 1}
                />
              )}

              {/* Draggable Ruler Overlay */}
              {showRuler && (
                <g
                  transform={`translate(${rulerPos.x}, ${rulerPos.y}) rotate(${rulerPos.angle})`}
                  onDoubleClick={() => setRulerPos((r) => ({ ...r, angle: (r.angle + 15) % 360 }))}
                  className="cursor-grab"
                >
                  <rect
                    x={0}
                    y={0}
                    width={360}
                    height={46}
                    rx={4}
                    fill="#fef3c7"
                    fillOpacity={0.85}
                    stroke="#d97706"
                    strokeWidth={1.5}
                  />
                  {Array.from({ length: 37 }).map((_, i) => (
                    <line
                      key={i}
                      x1={i * 10}
                      y1={0}
                      x2={i * 10}
                      y2={i % 5 === 0 ? 14 : 8}
                      stroke="#92400e"
                      strokeWidth={1}
                    />
                  ))}
                  <text x={10} y={34} fontSize={11} fill="#92400e">
                    直尺（雙擊旋轉 15°）
                  </text>
                </g>
              )}

              {/* Laser Pointer */}
              {tool === 'laser' && laserPos && (
                <circle
                  cx={laserPos.x}
                  cy={laserPos.y}
                  r={10}
                  fill="#ef4444"
                  opacity={0.8}
                  style={{ pointerEvents: 'none' }}
                />
              )}
            </svg>

            {/* Presentation Mode Bottom Controls */}
            {presentMode && (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/85 px-4 py-1.5 text-xs text-white shadow-lg">
                <button
                  type="button"
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  className="rounded p-1 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span>
                  第 {pageIdx + 1} / {board.pages.length} 頁
                </span>
                <button
                  type="button"
                  onClick={() => setPageIdx((p) => Math.min(board.pages.length - 1, p + 1))}
                  className="rounded p-1 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Step Timeline Panel */}
        {!presentMode && (
          <aside className="hidden w-52 shrink-0 border-l border-slate-200 bg-slate-50/70 p-3 lg:block">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Layers className="h-3.5 w-3.5" /> 動畫步驟 ({currentPage?.steps.length ?? 0})
            </div>
            <p className="mb-2 text-[11px] text-slate-500">
              簡報模式按下 → 或 PageDown 依序執行步驟與揭曉遮罩。
            </p>
            <div className="space-y-1.5">
              {currentPage?.steps.map((step, i) => (
                <div key={step.id} className="rounded border border-slate-200 bg-white px-2 py-1.5 text-xs">
                  步驟 {i + 1}：{step.actions.map((a) => a.kind).join(', ')}
                </div>
              ))}
            </div>
            {Object.keys(revealedIds).length > 0 && (
              <button
                type="button"
                onClick={() => setRevealedIds({})}
                className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs text-indigo-700 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" /> 重新蓋上所有遮罩
              </button>
            )}
          </aside>
        )}
      </div>

      {/* Speaker Notes Drawer */}
      {!presentMode && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 rounded-b-2xl">
          <div className="mb-1 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {showNotes ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> 講師備忘錄（上課僅教師端可見）
                </>
              ) : (
                <>
                  <ChevronRight className="h-3.5 w-3.5" /> 展開講師備忘錄
                </>
              )}
            </button>
          </div>
          {showNotes && (
            <textarea
              rows={2}
              value={currentPage?.notes ?? ''}
              onChange={(e) =>
                updateCurrentPage((p) => ({ ...p, notes: e.target.value }))
              }
              placeholder="輸入本頁教學提示、提問重點或補充說明…"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
            />
          )}
        </div>
      )}
    </div>
  );
}
