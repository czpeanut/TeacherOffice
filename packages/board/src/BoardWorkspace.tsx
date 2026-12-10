import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getStroke } from 'perfect-freehand';
import { renderMathToHtml } from '@lectern/math';
import type { Board, BoardObject, BoardPage, InkPoint, LessonRecordingMeta, SlideLayout } from '@lectern/model';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dices,
  DraftingCompass,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  Layers,
  Maximize2,
  Monitor,
  Redo2,
  Minimize2,
  MousePointer,
  Pause,
  Pen,
  Play,
  Plus,
  Ruler,
  Sigma,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { recognizeShape } from './shapeRecognition.js';
import { useFullscreen } from './fullscreen.js';
import { createHistory, recordHistory, redoHistory, undoHistory } from './history.js';
import { RecordingControl } from './RecordingControl.js';
import { WhiteboardDock } from './WhiteboardDock.js';
import { LessonListButton, LessonPlayerBar, LessonRecordButton } from './LessonControls.js';
import { useLessonRecording, type SavedLessonRecording } from './useLessonRecording.js';
import { useLessonPlayback, type LoadedLesson } from './useLessonPlayback.js';
import {
  GeoEditorPanel,
  GeoView,
  cloneTemplateConstruction,
  validateConstruction,
  type GeoConstruction,
} from '@lectern/geometry';
import {
  STEP_KIND_LABELS,
  buildInkTimeline,
  computeStepView,
  describeObject,
  moveStep,
  removeObjectFromPage,
  stepKindsFor,
  strokeTimes,
  visiblePointCount,
  type StepKind,
} from './steps.js';

export interface BoardWorkspaceProps {
  board: Board;
  onChange: (updated: Board) => void;
  onExportNotesHtml?: (board: Board) => void;
  /** 本白板的板書錄音（筆跡事件＋聲音） */
  lessonRecordings?: LessonRecordingMeta[];
  onSaveLessonRecording?: (rec: SavedLessonRecording) => Promise<void>;
  onLoadLessonRecording?: (meta: LessonRecordingMeta) => Promise<Omit<LoadedLesson, 'meta'>>;
  onDeleteLessonRecording?: (meta: LessonRecordingMeta) => Promise<void>;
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

export function BoardWorkspace({
  board,
  onChange,
  onExportNotesHtml,
  lessonRecordings = [],
  onSaveLessonRecording,
  onLoadLessonRecording,
  onDeleteLessonRecording,
}: BoardWorkspaceProps) {
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<ToolMode>('pen');
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [width, setWidth] = useState(PEN_WIDTHS[0]);
  const [shapeAssist, setShapeAssist] = useState(true);
  const [showRuler, setShowRuler] = useState(false);
  const [rulerPos, setRulerPos] = useState({ x: 180, y: 260, angle: 0 });
  const [presentMode, setPresentMode] = useState(false);
  /** 電子白板模式：全螢幕、大按鈕工具列，所有物件直接顯示 */
  const [whiteboardMode, setWhiteboardMode] = useState(false);
  // 板書錄音重播（重播時白板唯讀，畫面來自錄音時間軸）
  const [lesson, setLesson] = useState<LoadedLesson | null>(null);
  const [lessonLoadingId, setLessonLoadingId] = useState<string | null>(null);
  const playback = useLessonPlayback(lesson);
  const lessonView = lesson ? playback.state : null;
  const lessonActive = Boolean(lesson);
  const immersive = presentMode || whiteboardMode || lessonActive;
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

  // Ink replay (whole page, on its own clock) and step-triggered stroke replays
  const [replayT, setReplayT] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [stepEnteredAt, setStepEnteredAt] = useState(0);
  const [animNow, setAnimNow] = useState(0);

  // Step editing: preview the slide as it looks after N steps (null = show everything)
  const [previewStep, setPreviewStep] = useState<number | null>(null);
  const [newStepKind, setNewStepKind] = useState<StepKind>('appear');
  const [newStepTarget, setNewStepTarget] = useState<'new' | number>('new');

  const svgRef = useRef<SVGSVGElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(rootRef);
  const fsWasActiveRef = useRef(false);
  const recordingPickerOpenRef = useRef(false);
  /** 老師按「離開全螢幕（保留大畫面）」時不結束白板模式 */
  const keepImmersiveRef = useRef(false);

  // 復原／重做（以整份 pages 快照；換白板時重置）
  const historyRef = useRef(createHistory<BoardPage[]>());
  const [historyVersion, setHistoryVersion] = useState(0);
  useEffect(() => {
    historyRef.current = createHistory<BoardPage[]>();
    setHistoryVersion((v) => v + 1);
  }, [board.id]);
  const [stageBox, setStageBox] = useState<{ w: number; h: number } | null>(null);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origDx: number;
    origDy: number;
  } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      // 上課簡報／電子白板不設寬度上限，大型觸控螢幕可滿版
      const pad = immersive ? 8 : 24;
      const availW = Math.max(240, el.clientWidth - pad);
      // 重播控制列固定在底部，畫布讓出它的高度
      const availH = Math.max(135, el.clientHeight - pad - (lessonActive ? 72 : 0));
      const fitW = Math.min(availW, availH * (16 / 9), immersive ? Infinity : 1024);
      const fitH = fitW * (9 / 16);
      setStageBox({ w: Math.round(fitW), h: Math.round(fitH) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [immersive, lessonActive]);

  const livePage: BoardPage = board.pages[pageIdx] ?? board.pages[0];
  const currentPage: BoardPage = lessonView
    ? (lessonView.pages[lessonView.pageIdx] ?? lessonView.pages[0] ?? livePage)
    : livePage;

  // Switching slides in the editor ends any preview, selection or replay of the previous slide.
  useEffect(() => {
    if (presentMode) return;
    setPreviewStep(null);
    setSelectedId(null);
    setReplayT(null);
    setReplayPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIdx]);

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

  const enterStep = (page: number, step: number) => {
    setPageIdx(page);
    setCurrentStep(step);
    setStepEnteredAt(performance.now());
    if (page !== pageIdx) setRevealedIds({});
  };

  /** Next step, or the next slide once every step of this one has run (clicker / → / PageDown). */
  const presentNext = () => {
    const totalSteps = currentPage?.steps.length ?? 0;
    const step = Number.isFinite(currentStep) ? currentStep : totalSteps;
    if (step < totalSteps) enterStep(pageIdx, step + 1);
    else if (pageIdx < board.pages.length - 1) enterStep(pageIdx + 1, 0);
  };

  /** Previous step, or the end state of the previous slide. */
  const presentPrev = () => {
    const step = Number.isFinite(currentStep) ? currentStep : (currentPage?.steps.length ?? 0);
    if (step > 0) enterStep(pageIdx, step - 1);
    else if (pageIdx > 0) enterStep(pageIdx - 1, board.pages[pageIdx - 1]?.steps.length ?? 0);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (lesson) {
        if (e.key === ' ') {
          e.preventDefault();
          playback.toggle();
        } else if (e.key === 'Escape') closeLesson();
        else if (e.key === 'ArrowRight') playback.seek(playback.t + 5000);
        else if (e.key === 'ArrowLeft') playback.seek(playback.t - 5000);
        return;
      }
      if (!presentMode && mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        applyHistory(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if (!presentMode && mod && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        applyHistory('redo');
        return;
      }
      if (whiteboardMode) {
        if (e.key === 'PageDown' && pageIdx < board.pages.length - 1) setPageIdx(pageIdx + 1);
        else if (e.key === 'PageUp' && pageIdx > 0) setPageIdx(pageIdx - 1);
        else if (e.key === 'Escape') exitImmersive();
        else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
          e.preventDefault();
          updateCurrentPage((p) => removeObjectFromPage(p, selectedId));
          setSelectedId(null);
        }
        return;
      }
      if (!presentMode) {
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
          e.preventDefault();
          updateCurrentPage((p) => removeObjectFromPage(p, selectedId));
          setSelectedId(null);
        }
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        presentNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Backspace') {
        e.preventDefault();
        presentPrev();
      } else if (e.key === 'Escape') {
        exitImmersive();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  /** 所有白板變更的出口；history=false 用於衍生資料（如幾何快照） */
  const commitPages = (nextPages: BoardPage[], options: { history?: boolean } = {}) => {
    if (options.history !== false) {
      historyRef.current = recordHistory(historyRef.current, board.pages, performance.now());
      setHistoryVersion((v) => v + 1);
    }
    onChange({ ...board, pages: nextPages });
  };

  const updateCurrentPage = (updater: (page: BoardPage) => BoardPage, options?: { history?: boolean }) => {
    const nextPages = board.pages.map((p, idx) => (idx === pageIdx ? updater(p) : p));
    commitPages(nextPages, options);
  };

  const applyHistory = (direction: 'undo' | 'redo') => {
    const step =
      direction === 'undo'
        ? undoHistory(historyRef.current, board.pages)
        : redoHistory(historyRef.current, board.pages);
    if (!step) return;
    historyRef.current = step.history;
    setHistoryVersion((v) => v + 1);
    setSelectedId(null);
    setPageIdx((idx) => Math.min(idx, step.value.length - 1));
    onChange({ ...board, pages: step.value });
  };
  const canUndo = historyVersion >= 0 && historyRef.current.past.length > 0;
  const canRedo = historyVersion >= 0 && historyRef.current.future.length > 0;

  /** 清除本頁手寫筆跡（保留投影片內容） */
  const clearPageInk = () => {
    const handwritten = (currentPage?.objects ?? []).filter(
      (o) => o.kind === 'ink' || (o.kind === 'shape' && o.data.handDrawn === true),
    );
    if (!handwritten.length) return;
    updateCurrentPage((p) => handwritten.reduce((page, o) => removeObjectFromPage(page, o.id), p));
  };

  const BACKGROUND_CYCLE: Array<[BoardPage['background']['type'], string]> = [
    ['blank', '空白'],
    ['grid', '方格'],
    ['dots', '點陣'],
    ['lines', '橫線'],
  ];
  const backgroundIndex = Math.max(
    0,
    BACKGROUND_CYCLE.findIndex(([t]) => t === currentPage?.background.type),
  );
  const cycleBackground = () => {
    const [next] = BACKGROUND_CYCLE[(backgroundIndex + 1) % BACKGROUND_CYCLE.length];
    updateCurrentPage((p) => ({ ...p, background: { type: next } }));
  };

  const resetPresentationState = () => {
    setRevealedIds({});
    setReplayT(null);
    setReplayPlaying(false);
    setStepEnteredAt(performance.now());
  };

  const enterPresent = () => {
    setWhiteboardMode(false);
    setPresentMode(true);
    setCurrentStep(0);
    resetPresentationState();
    void fullscreen.enter();
  };

  const enterWhiteboard = () => {
    setPresentMode(false);
    setWhiteboardMode(true);
    setCurrentStep(Infinity);
    setPreviewStep(null);
    resetPresentationState();
    if (tool === 'select') setTool('pen');
    void fullscreen.enter();
  };

  const exitImmersive = () => {
    setPresentMode(false);
    setWhiteboardMode(false);
    setCurrentStep(Infinity);
    resetPresentationState();
    void fullscreen.exit();
  };

  // 老師按 Esc 或瀏覽器提示離開全螢幕時，一併結束簡報／白板模式（錄影對話框造成的除外）
  useEffect(() => {
    if (fullscreen.isFullscreen) {
      fsWasActiveRef.current = true;
      return;
    }
    if (fsWasActiveRef.current && immersive && !recordingPickerOpenRef.current && !keepImmersiveRef.current) {
      if (lesson) closeLesson();
      else exitImmersive();
    }
    fsWasActiveRef.current = false;
    keepImmersiveRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen.isFullscreen]);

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
    if (lesson) return;
    const [x, y] = getSvgCoords(e);
    if (tool === 'select') setSelectedId(null);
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
    if (lesson) return;
    const [x, y] = getSvgCoords(e);
    if (tool === 'laser') {
      setLaserPos({ x, y });
      return;
    }
    if (dragStateRef.current) {
      const { id, startX, startY, origX, origY, origDx, origDy } = dragStateRef.current;
      const dx = x - startX;
      const dy = y - startY;
      updateCurrentPage((p) => ({
        ...p,
        objects: p.objects.map((o) => {
          if (o.id !== id) return o;
          const moved = { ...o, x: origX + dx, y: origY + dy };
          // 圖形以 data 內的絕對座標繪製，位移另存於 data.dx/dy，避免與 obj.x/y 重複平移
          return o.kind === 'shape'
            ? { ...moved, data: { ...o.data, dx: origDx + dx, dy: origDy + dy } }
            : moved;
        }),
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
    if (lesson) return;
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
        data: { ...recognized, color, width, handDrawn: true },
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
    commitPages([...board.pages, newPage]);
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

  const addGeoObject = () => {
    const obj: BoardObject = {
      id: genId('geo'),
      kind: 'geo',
      x: 160,
      y: 70,
      width: 640,
      height: 400,
      rotation: 0,
      data: { construction: cloneTemplateConstruction('quadratic') },
    };
    updateCurrentPage((p) => ({ ...p, objects: [...p.objects, obj] }));
    setTool('select');
    setSelectedId(obj.id);
  };

  const updateObjectData = (id: string, patch: Record<string, unknown>, history = true) => {
    updateCurrentPage(
      (p) => ({
        ...p,
        objects: p.objects.map((o) => (o.id === id ? { ...o, data: { ...o.data, ...patch } } : o)),
      }),
      { history },
    );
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

  const inkTimeline = useMemo(() => buildInkTimeline(currentPage?.objects ?? []), [currentPage?.objects]);
  const timelineById = useMemo(() => new Map(inkTimeline.entries.map((e) => [e.id, e])), [inkTimeline]);

  const executedSteps = lessonView
    ? lessonView.mode === 'present'
      ? lessonView.step
      : null
    : presentMode
      ? Number.isFinite(currentStep)
        ? currentStep
        : null
      : previewStep;
  const stepView = useMemo(
    () => (currentPage ? computeStepView(currentPage, executedSteps) : { hidden: new Set<string>(), replayedAt: new Map<string, number>() }),
    [currentPage, executedSteps],
  );

  // Whole-page replay clock
  useEffect(() => {
    if (!replayPlaying) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = (now - last) * replaySpeed;
      last = now;
      let done = false;
      setReplayT((t) => {
        const next = (t ?? 0) + dt;
        if (next >= inkTimeline.total) {
          done = true;
          return inkTimeline.total;
        }
        return next;
      });
      if (done) setReplayPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [replayPlaying, replaySpeed, inkTimeline.total]);

  // Strokes whose replay was triggered by the step just entered draw themselves in.
  const animatingStroke = useMemo(() => {
    if (executedSteps === null || executedSteps === 0) return [];
    return [...stepView.replayedAt].filter(([, step]) => step === executedSteps - 1).map(([id]) => id);
  }, [stepView, executedSteps]);
  useEffect(() => {
    if (animatingStroke.length === 0) return;
    const longest = Math.max(...animatingStroke.map((id) => timelineById.get(id)?.duration ?? 0));
    let raf = 0;
    const tick = (now: number) => {
      setAnimNow(now);
      if (now - stepEnteredAt < longest + 50) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animatingStroke, stepEnteredAt, timelineById]);

  /** Points of an ink object to draw now (full stroke unless a replay is running). */
  const inkPointCount = (objId: string, total: number, points: InkPoint[]): number => {
    if (lessonView) {
      // 重播時筆跡依錄製當下的速度逐點畫出
      const startedAt = lessonView.inkStartedAt.get(objId);
      if (startedAt === undefined) return total;
      return visiblePointCount(strokeTimes(points), playback.t - startedAt);
    }
    const entry = timelineById.get(objId);
    if (!entry) return total;
    if (replayT !== null) return visiblePointCount(entry.times, replayT - entry.start);
    if (animatingStroke.includes(objId)) return visiblePointCount(entry.times, animNow - stepEnteredAt);
    return total;
  };

  const startInkReplay = () => {
    setReplayT(0);
    setReplayPlaying(true);
  };

  const addSelectedToSteps = () => {
    if (!selectedId) return;
    updateCurrentPage((p) => {
      const action = { objectId: selectedId, kind: newStepKind };
      if (newStepTarget === 'new' || !p.steps[newStepTarget]) {
        return { ...p, steps: [...p.steps, { id: genId('step'), actions: [action] }] };
      }
      return {
        ...p,
        steps: p.steps.map((st, i) => (i === newStepTarget ? { ...st, actions: [...st.actions, action] } : st)),
      };
    });
  };

  const removeAction = (stepIndex: number, actionIndex: number) => {
    updateCurrentPage((p) => ({
      ...p,
      steps: p.steps
        .map((st, i) => (i === stepIndex ? { ...st, actions: st.actions.filter((_, j) => j !== actionIndex) } : st))
        .filter((st) => st.actions.length > 0),
    }));
  };

  const selectedObject = currentPage?.objects.find((o) => o.id === selectedId);
  const selectedKinds = selectedObject ? stepKindsFor(selectedObject) : [];
  useEffect(() => {
    if (selectedKinds.length > 0 && !selectedKinds.includes(newStepKind)) setNewStepKind(selectedKinds[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const renderObjectContent = (obj: BoardObject, objIndex: number) => {
    if (obj.kind === 'ink') {
      const rawPts = (obj.data.points as InkPoint[]) ?? [];
      const count = inkPointCount(obj.id, rawPts.length, rawPts);
      if (count === 0) return null;
      const stroke = getStroke(rawPts.slice(0, Math.max(count, 1)), {
        size: Number(obj.data.width ?? 4),
        thinning: 0.45,
        smoothing: 0.5,
        streamline: 0.5,
        last: count >= rawPts.length,
      });
      return (
        <path
          d={getSvgPathFromStroke(stroke)}
          fill={String(obj.data.color ?? '#111827')}
          opacity={obj.data.highlighter ? 0.35 : 1}
        />
      );
    }

    if (obj.kind === 'shape') {
      const sColor = String(obj.data.color ?? '#111827');
      const sWidth = Number(obj.data.width ?? 3);
      if (obj.data.kind === 'line') {
        return (
          <line
            x1={Number(obj.data.x1)}
            y1={Number(obj.data.y1)}
            x2={Number(obj.data.x2)}
            y2={Number(obj.data.y2)}
            stroke={sColor}
            strokeWidth={sWidth}
            strokeLinecap="round"
          />
        );
      }
      if (obj.data.kind === 'circle') {
        return (
          <circle
            cx={Number(obj.data.cx)}
            cy={Number(obj.data.cy)}
            r={Number(obj.data.r)}
            fill="none"
            stroke={sColor}
            strokeWidth={sWidth}
          />
        );
      }
      if (obj.data.kind === 'rect') {
        const rectStroke = typeof obj.data.strokeWidth === 'number' ? obj.data.strokeWidth : sWidth;
        return (
          <rect
            x={Number(obj.data.x)}
            y={Number(obj.data.y)}
            width={Number(obj.data.width)}
            height={Number(obj.data.height)}
            fill={String(obj.data.fill ?? 'none')}
            stroke={rectStroke > 0 ? sColor : 'none'}
            strokeWidth={rectStroke}
            strokeDasharray={obj.data.dashed ? '6 4' : undefined}
          />
        );
      }
      return null;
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
          transform={`translate(${obj.x}, ${obj.y})`}
          onDoubleClick={() => {
            if (presentMode || lesson) return;
            const next = window.prompt('編輯文字', String(obj.data.text ?? ''));
            if (next !== null) {
              updateCurrentPage((p) => ({
                ...p,
                objects: p.objects.map((o) => (o.id === obj.id ? { ...o, data: { ...o.data, text: next } } : o)),
              }));
            }
          }}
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
        </g>
      );
    }

    if (obj.kind === 'image') {
      return (
        <image
          href={String(obj.data.src ?? '')}
          x={obj.x}
          y={obj.y}
          width={Number(obj.width ?? 820)}
          height={Number(obj.data.height ?? 320)}
          preserveAspectRatio="xMidYMid meet"
        />
      );
    }

    if (obj.kind === 'math') {
      const html = renderMathToHtml(String(obj.data.latex ?? ''), { displayMode: true });
      return (
        <foreignObject x={obj.x} y={obj.y} width={420} height={90}>
          <div className="inline-block bg-white/90 px-3 py-1 text-slate-900" dangerouslySetInnerHTML={{ __html: html }} />
        </foreignObject>
      );
    }

    if (obj.kind === 'geo') {
      const w = Number(obj.width ?? 640);
      const h = Number(obj.height ?? 400);
      const raw = obj.data.construction;
      const construction =
        raw && typeof raw === 'object' && validateConstruction(raw).length === 0
          ? (raw as GeoConstruction)
          : cloneTemplateConstruction('quadratic');
      // 選取工具：可拖曳幾何點／滑桿；畫筆類工具：直接在幾何圖上書寫
      const geoInteractive = tool === 'select' && !lesson;
      const passThrough = tool === 'pen' || tool === 'highlighter' || tool === 'laser';
      const handle = !presentMode && !lesson ? 22 : 0;
      return (
        <foreignObject
          x={obj.x}
          y={obj.y - handle}
          width={w}
          height={h + handle}
          style={passThrough ? { pointerEvents: 'none' } : undefined}
        >
          {handle ? (
            <div
              data-geo-handle=""
              className="flex h-[22px] items-center gap-1 bg-[#12766e] px-2 text-[11px] font-bold text-white"
            >
              <DraftingCompass className="h-3 w-3" /> 動態幾何（拖曳此列移動；選取工具下可操作點與滑桿）
            </div>
          ) : null}
          <div className="border border-slate-300 bg-white">
            <GeoView
              construction={construction}
              width={w - 2}
              height={h - 2}
              interactive={geoInteractive}
              fallbackSvg={typeof obj.data.svg === 'string' ? obj.data.svg : undefined}
              onChange={(next) => updateObjectData(obj.id, { construction: next })}
              onSnapshot={(svg) => updateObjectData(obj.id, { svg }, false)}
            />
          </div>
        </foreignObject>
      );
    }

    if (obj.kind === 'revealMask') {
      const w = obj.width ?? 240;
      const h = obj.height ?? 60;
      return (
        <g transform={`translate(${obj.x}, ${obj.y})`}>
          <rect width={w} height={h} fill="#12766e" opacity={0.94} />
          <text x={w / 2} y={h / 2 + 5} textAnchor="middle" fill="#ffffff" fontSize={16} fontWeight="bold">
            {String(obj.data.label ?? '點擊揭曉')} #{objIndex + 1}
          </text>
        </g>
      );
    }

    return null;
  };

  const lessonRec = useLessonRecording({
    boardId: board.id,
    pages: board.pages,
    pageIdx,
    step: presentMode && Number.isFinite(currentStep) ? currentStep : null,
    mode: whiteboardMode ? 'whiteboard' : presentMode ? 'present' : 'edit',
    revealedIds,
    laser: tool === 'laser' ? laserPos : null,
    onSave: onSaveLessonRecording,
  });

  const openLesson = async (meta: LessonRecordingMeta) => {
    if (!onLoadLessonRecording || lessonLoadingId) return;
    setLessonLoadingId(meta.id);
    try {
      const loaded = await onLoadLessonRecording(meta);
      setPresentMode(false);
      setWhiteboardMode(false);
      setSelectedId(null);
      setLesson({ meta, ...loaded });
      void fullscreen.enter();
    } catch (err) {
      window.alert(`無法開啟板書錄音：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLessonLoadingId(null);
    }
  };

  const closeLesson = () => {
    setLesson(null);
    void fullscreen.exit();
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
      ref={rootRef}
      data-board-mode={lesson ? 'playback' : whiteboardMode ? 'whiteboard' : presentMode ? 'present' : 'edit'}
      className={`flex flex-1 min-h-0 h-full flex-col overflow-hidden border border-slate-300 bg-white ${
        immersive ? 'fixed inset-0 z-50 border-0 bg-slate-950' : ''
      }`}
    >
      {/* Top Toolbar（電子白板模式改用底部大按鈕工具列） */}
      {!whiteboardMode && !lesson && (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 ${
          presentMode ? 'border-slate-800 bg-slate-900 text-slate-800' : 'border-slate-300 bg-slate-100'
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
          <button
            type="button"
            onClick={() => applyHistory('undo')}
            disabled={!canUndo}
            className="flex h-9 w-9 items-center justify-center border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            title="復原（Ctrl+Z）"
            aria-label="復原"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => applyHistory('redo')}
            disabled={!canRedo}
            className="flex h-9 w-9 items-center justify-center border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            title="重做（Ctrl+Y）"
            aria-label="重做"
          >
            <Redo2 className="h-4 w-4" />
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
            onClick={addGeoObject}
            title="插入動態幾何（JSXGraph）"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50 cursor-pointer"
          >
            <DraftingCompass className="h-4 w-4" /> 幾何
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
            disabled={inkTimeline.entries.length === 0}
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
          <LessonRecordButton rec={lessonRec} variant="toolbar" />
          {onLoadLessonRecording && !presentMode && (
            <LessonListButton
              recordings={lessonRecordings}
              onPlay={(meta) => void openLesson(meta)}
              onDelete={onDeleteLessonRecording ? (meta) => void onDeleteLessonRecording(meta) : undefined}
              busyId={lessonLoadingId}
            />
          )}
          <RecordingControl
            variant="toolbar"
            getCropTarget={() => canvasRef.current}
            onPickerOpen={() => {
              recordingPickerOpenRef.current = true;
            }}
            onPickerClose={() => {
              recordingPickerOpenRef.current = false;
            }}
          />
          {!presentMode && (
            <button
              type="button"
              onClick={enterWhiteboard}
              className="inline-flex h-9 items-center gap-1.5 border border-[#12766e] bg-white px-3 text-sm font-semibold text-[#12766e] hover:bg-teal-50 cursor-pointer"
              title="全螢幕電子白板：大按鈕工具列、適合觸控大螢幕"
            >
              <Monitor className="h-4 w-4" /> 電子白板
            </button>
          )}
          <button
            type="button"
            onClick={() => (presentMode ? exitImmersive() : enterPresent())}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            {presentMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {presentMode ? '結束簡報' : '上課簡報'}
          </button>
        </div>
      </div>
      )}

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

      {/* Ink replay bar */}
      {replayT !== null && (
        <div className="flex items-center gap-3 border-b border-teal-200 bg-teal-50 px-4 py-1.5 text-xs text-teal-900" data-board-replay="">
          <span className="font-semibold">重播板書</span>
          <button
            type="button"
            onClick={() => {
              if (!replayPlaying && replayT >= inkTimeline.total) setReplayT(0);
              setReplayPlaying((v) => !v);
            }}
            className="inline-flex items-center gap-1 border border-teal-300 bg-white px-2 py-0.5 cursor-pointer"
            title={replayPlaying ? '暫停' : '播放'}
          >
            {replayPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {replayPlaying ? '暫停' : '播放'}
          </button>
          <input
            type="range"
            aria-label="重播進度"
            min={0}
            max={Math.max(1, Math.round(inkTimeline.total))}
            value={Math.round(replayT)}
            onChange={(e) => {
              setReplayPlaying(false);
              setReplayT(Number(e.target.value));
            }}
            className="flex-1 accent-teal-700"
          />
          <span className="w-20 text-right tabular-nums">
            {(replayT / 1000).toFixed(1)} / {(inkTimeline.total / 1000).toFixed(1)} 秒
          </span>
          <select
            aria-label="重播速度"
            value={replaySpeed}
            onChange={(e) => setReplaySpeed(Number(e.target.value))}
            className="border border-teal-300 bg-white px-1 py-0.5"
          >
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setReplayPlaying(false);
              setReplayT(null);
            }}
            className="p-0.5 text-teal-700 hover:text-teal-950 cursor-pointer"
            aria-label="結束重播"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Slide Thumbnails Sidebar (hidden in present / whiteboard mode) */}
        {!immersive && (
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
                        commitPages(next);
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
          className={`relative flex flex-1 min-h-0 min-w-0 items-center justify-center overflow-hidden ${
            immersive ? `bg-slate-800 p-1 ${lessonActive ? 'pb-[72px]' : ''}` : 'bg-slate-200/70 p-3'
          }`}
        >
          <div
            ref={canvasRef}
            data-board-canvas=""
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
                if (stepView.hidden.has(obj.id)) return null;
                if (obj.kind === 'revealMask' && (lessonView ? lessonView.revealed.has(obj.id) : revealedIds[obj.id])) return null;
                const content = renderObjectContent(obj, objIndex);
                if (!content) return null;
                const offsetX = obj.kind === 'ink' ? obj.x : obj.kind === 'shape' ? Number(obj.data.dx ?? 0) : 0;
                const offsetY = obj.kind === 'ink' ? obj.y : obj.kind === 'shape' ? Number(obj.data.dy ?? 0) : 0;
                return (
                  <g
                    key={obj.id}
                    data-board-object={obj.id}
                    transform={offsetX || offsetY ? `translate(${offsetX}, ${offsetY})` : undefined}
                    style={selectedId === obj.id && !presentMode ? { filter: 'drop-shadow(0 0 2px #12766e) drop-shadow(0 0 2px #12766e)' } : undefined}
                    className={tool === 'select' ? 'cursor-move' : tool === 'eraser' ? 'cursor-crosshair' : obj.kind === 'revealMask' ? 'cursor-pointer' : ''}
                    onPointerDown={(e) => {
                      if (lesson) return;
                      if (tool === 'eraser') {
                        e.stopPropagation();
                        updateCurrentPage((p) => removeObjectFromPage(p, obj.id));
                        if (selectedId === obj.id) setSelectedId(null);
                        return;
                      }
                      if (tool === 'select' && !presentMode) {
                        e.stopPropagation();
                        const [sx, sy] = getSvgCoords(e as unknown as ReactPointerEvent<SVGSVGElement>);
                        dragStateRef.current = {
                          id: obj.id,
                          startX: sx,
                          startY: sy,
                          origX: obj.x,
                          origY: obj.y,
                          origDx: Number(obj.data.dx ?? 0),
                          origDy: Number(obj.data.dy ?? 0),
                        };
                        setSelectedId(obj.id);
                        return;
                      }
                      if (obj.kind === 'revealMask' && tool !== 'laser') {
                        // Clicking a mask reveals it instead of starting a stroke.
                        e.stopPropagation();
                        setRevealedIds((prev) => ({ ...prev, [obj.id]: true }));
                      }
                    }}
                  >
                    {content}
                  </g>
                );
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
              {lessonView?.laser && (
                <circle
                  cx={lessonView.laser.x}
                  cy={lessonView.laser.y}
                  r={10}
                  fill="#ef4444"
                  opacity={0.8}
                  style={{ pointerEvents: 'none' }}
                />
              )}
              {!lesson && tool === 'laser' && laserPos && (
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
            {presentMode && !lesson && (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/85 px-4 py-1.5 text-xs text-white shadow-lg">
                <button
                  type="button"
                  onClick={presentPrev}
                  aria-label="上一步"
                  className="p-1 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span data-board-present-status="">
                  第 {pageIdx + 1} / {board.pages.length} 頁
                  {(currentPage?.steps.length ?? 0) > 0 &&
                    ` · 步驟 ${Number.isFinite(currentStep) ? currentStep : currentPage.steps.length} / ${currentPage.steps.length}`}
                </span>
                <button
                  type="button"
                  onClick={presentNext}
                  aria-label="下一步"
                  className="p-1 hover:bg-slate-700 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {lesson && (
            <LessonPlayerBar
              title={lesson.meta.title}
              t={playback.t}
              duration={playback.duration}
              playing={playback.playing}
              speed={playback.speed}
              hasAudio={playback.hasAudio}
              pageLabel={`第 ${(lessonView?.pageIdx ?? 0) + 1} / ${lessonView?.pages.length ?? 1} 頁`}
              onToggle={playback.toggle}
              onSeek={playback.seek}
              onSpeed={playback.setSpeed}
              onClose={closeLesson}
            />
          )}

          {whiteboardMode && !lesson && (
            <WhiteboardDock
              tool={tool}
              onTool={(t) => {
                setTool(t);
                if (t !== 'select') setSelectedId(null);
              }}
              colors={PEN_COLORS}
              color={color}
              onColor={(c) => {
                setColor(c);
                if (tool !== 'pen' && tool !== 'highlighter') setTool('pen');
              }}
              widths={PEN_WIDTHS}
              width={width}
              onWidth={setWidth}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={() => applyHistory('undo')}
              onRedo={() => applyHistory('redo')}
              onClearInk={clearPageInk}
              pageIdx={pageIdx}
              pageCount={board.pages.length}
              onPrevPage={() => setPageIdx((i) => Math.max(0, i - 1))}
              onNextPage={() => setPageIdx((i) => Math.min(board.pages.length - 1, i + 1))}
              onAddPage={() => addSlide('blank')}
              backgroundLabel={BACKGROUND_CYCLE[backgroundIndex][1]}
              onCycleBackground={cycleBackground}
              showRuler={showRuler}
              onToggleRuler={() => setShowRuler((v) => !v)}
              timerLabel={`${Math.floor(timerSec / 60)}:${String(timerSec % 60).padStart(2, '0')}`}
              onToggleTimer={() => setTimerOpen((v) => !v)}
              pickLabel={pickedNum ? `${pickedNum} 號` : '抽籤'}
              onPick={() => setPickedNum(Math.floor(Math.random() * pickerMax) + 1)}
              isFullscreen={fullscreen.isFullscreen}
              fullscreenSupported={fullscreen.supported}
              onToggleFullscreen={() => {
                if (fullscreen.isFullscreen) {
                  keepImmersiveRef.current = true;
                  void fullscreen.exit();
                } else {
                  void fullscreen.enter();
                }
              }}
              onExit={exitImmersive}
              recording={
                <>
                <LessonRecordButton rec={lessonRec} variant="dock" />
                <RecordingControl
                  variant="dock"
                  getCropTarget={() => canvasRef.current}
                  onPickerOpen={() => {
                    recordingPickerOpenRef.current = true;
                  }}
                  onPickerClose={() => {
                    recordingPickerOpenRef.current = false;
                  }}
                />
                </>
              }
            />
          )}
        </div>

        {/* Right Step Timeline Panel */}
        {!immersive && (
          <aside className="hidden w-60 shrink-0 flex-col gap-2 overflow-y-auto border-l border-slate-200 bg-slate-50/70 p-3 lg:flex" data-board-steps="">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Layers className="h-3.5 w-3.5" /> 動畫步驟 ({currentPage?.steps.length ?? 0})
            </div>

            {(currentPage?.steps.length ?? 0) > 0 && (
              <div className="flex items-center justify-between border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">
                <button
                  type="button"
                  onClick={() => setPreviewStep((v) => Math.max(0, (v ?? currentPage.steps.length) - 1))}
                  className="p-0.5 hover:text-slate-900 cursor-pointer"
                  aria-label="預覽上一步"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span>{previewStep === null ? '顯示全部（編輯中）' : `預覽：第 ${previewStep} / ${currentPage.steps.length} 步`}</span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewStep((v) => (v === null ? null : v + 1 >= currentPage.steps.length ? null : v + 1))
                  }
                  className="p-0.5 hover:text-slate-900 cursor-pointer"
                  aria-label="預覽下一步"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              {currentPage?.steps.map((step, i) => (
                <div
                  key={step.id}
                  className={`border bg-white px-2 py-1.5 text-xs ${previewStep !== null && previewStep === i + 1 ? 'border-teal-600' : 'border-slate-200'}`}
                >
                  <div className="mb-1 flex items-center justify-between font-semibold text-slate-700">
                    <span>步驟 {i + 1}</span>
                    <span className="flex items-center gap-0.5 text-slate-400">
                      <button type="button" onClick={() => updateCurrentPage((p) => moveStep(p, i, -1))} className="p-0.5 hover:text-slate-800 cursor-pointer" aria-label="上移步驟">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button type="button" onClick={() => updateCurrentPage((p) => moveStep(p, i, 1))} className="p-0.5 hover:text-slate-800 cursor-pointer" aria-label="下移步驟">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCurrentPage((p) => ({ ...p, steps: p.steps.filter((_, j) => j !== i) }))}
                        className="p-0.5 hover:text-rose-600 cursor-pointer"
                        aria-label="刪除步驟"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  </div>
                  {step.actions.map((action, j) => {
                    const target = currentPage.objects.find((o) => o.id === action.objectId);
                    return (
                      <div
                        key={`${action.objectId}-${j}`}
                        className={`flex items-center justify-between gap-1 py-0.5 ${selectedId === action.objectId ? 'text-teal-800' : 'text-slate-600'}`}
                      >
                        <button
                          type="button"
                          onClick={() => target && setSelectedId(target.id)}
                          className="min-w-0 truncate text-left cursor-pointer"
                          title={describeObject(target)}
                        >
                          <span className="mr-1 font-medium">{STEP_KIND_LABELS[action.kind] ?? action.kind}</span>
                          {describeObject(target)}
                        </button>
                        <button type="button" onClick={() => removeAction(i, j)} className="shrink-0 text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="移除動作">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="border border-dashed border-slate-300 bg-white p-2 text-xs text-slate-600">
              {selectedObject ? (
                <div className="space-y-1.5">
                  <div className="truncate">
                    選取：<span className="font-medium text-slate-800">{describeObject(selectedObject)}</span>
                  </div>
                  {selectedObject.kind === 'geo' ? (
                    <GeoEditorPanel
                      className="border-b border-slate-200 pb-1.5"
                      construction={
                        selectedObject.data.construction &&
                        validateConstruction(selectedObject.data.construction).length === 0
                          ? (selectedObject.data.construction as GeoConstruction)
                          : cloneTemplateConstruction('quadratic')
                      }
                      onChange={(next) => updateObjectData(selectedObject.id, { construction: next })}
                    />
                  ) : null}
                  <div className="flex gap-1">
                    <select
                      aria-label="步驟動作"
                      value={newStepKind}
                      onChange={(e) => setNewStepKind(e.target.value as StepKind)}
                      className="flex-1 border border-slate-300 bg-white px-1 py-0.5"
                    >
                      {selectedKinds.map((k) => (
                        <option key={k} value={k}>
                          {STEP_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="加入哪一步"
                      value={String(newStepTarget)}
                      onChange={(e) => setNewStepTarget(e.target.value === 'new' ? 'new' : Number(e.target.value))}
                      className="flex-1 border border-slate-300 bg-white px-1 py-0.5"
                    >
                      <option value="new">新的一步</option>
                      {currentPage.steps.map((st, i) => (
                        <option key={st.id} value={i}>
                          與步驟 {i + 1} 同時
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={addSelectedToSteps}
                    className="inline-flex w-full items-center justify-center gap-1 bg-teal-700 px-2 py-1 font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> 加入步驟
                  </button>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  用「選取」工具點選投影片上的物件，即可設定它在第幾步出現、消失、揭開或重播筆跡。上課時按 →、空白鍵或翻頁筆逐步播放。
                </p>
              )}
            </div>

            {Object.keys(revealedIds).length > 0 && (
              <button
                type="button"
                onClick={() => setRevealedIds({})}
                className="inline-flex w-full items-center justify-center gap-1 border border-teal-200 bg-teal-50 px-2 py-1 text-xs text-teal-800 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" /> 重新蓋上所有遮罩
              </button>
            )}
          </aside>
        )}
      </div>

      {/* Speaker Notes Drawer */}
      {!immersive && (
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
