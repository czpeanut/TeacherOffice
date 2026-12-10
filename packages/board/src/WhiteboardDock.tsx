import { useState, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Clock,
  Dices,
  Eraser,
  Expand,
  FilePlus,
  Grid3x3,
  Highlighter,
  LogOut,
  MousePointer,
  Pen,
  Redo2,
  Ruler,
  Shrink,
  Trash2,
  Undo2,
} from 'lucide-react';

export type DockTool = 'pen' | 'highlighter' | 'eraser' | 'select' | 'laser';

export interface WhiteboardDockProps {
  tool: DockTool;
  onTool: (tool: DockTool) => void;
  colors: string[];
  color: string;
  onColor: (color: string) => void;
  widths: number[];
  width: number;
  onWidth: (width: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearInk: () => void;
  pageIdx: number;
  pageCount: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onAddPage: () => void;
  backgroundLabel: string;
  onCycleBackground: () => void;
  showRuler: boolean;
  onToggleRuler: () => void;
  timerLabel: string;
  onToggleTimer: () => void;
  pickLabel: string;
  onPick: () => void;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
  onExit: () => void;
  recording: ReactNode;
}

const sep = <div className="mx-1 h-8 w-px shrink-0 bg-slate-600" />;

/** 電子白板模式的底部大按鈕工具列（觸控友善：48px 按鈕） */
export function WhiteboardDock(props: WhiteboardDockProps) {
  const [collapsed, setCollapsed] = useState(false);
  const btn = (active: boolean) =>
    `flex h-12 min-w-12 shrink-0 items-center justify-center gap-1 px-2 text-sm cursor-pointer ${
      active ? 'bg-[#12766e] text-white' : 'text-slate-100 hover:bg-slate-700'
    }`;

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center" data-whiteboard-dock="collapsed">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="pointer-events-auto flex h-10 items-center gap-1.5 bg-slate-900/90 px-4 text-sm text-white shadow-lg"
          title="展開工具列"
        >
          <ChevronsUp className="h-5 w-5" /> 工具列
        </button>
      </div>
    );
  }

  const tools: Array<[DockTool, ReactNode, string]> = [
    ['pen', <Pen key="p" className="h-6 w-6" />, '手寫筆'],
    ['highlighter', <Highlighter key="h" className="h-6 w-6" />, '螢光筆'],
    ['eraser', <Eraser key="e" className="h-6 w-6" />, '橡皮擦（點擊物件刪除）'],
    ['select', <MousePointer key="s" className="h-6 w-6" />, '選取／移動／操作幾何'],
    ['laser', <span key="l" className="h-3.5 w-3.5 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />, '雷射筆'],
  ];

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center px-2" data-whiteboard-dock="">
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 bg-slate-900/92 p-1 shadow-2xl backdrop-blur">
        {tools.map(([id, icon, label]) => (
          <button key={id} type="button" title={label} aria-label={label} onClick={() => props.onTool(id)} className={btn(props.tool === id)}>
            {icon}
          </button>
        ))}
        {sep}
        {props.colors.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`筆色 ${c}`}
            onClick={() => props.onColor(c)}
            className="flex h-12 w-10 shrink-0 items-center justify-center cursor-pointer"
          >
            <span
              className={`block h-7 w-7 border-2 ${props.color === c ? 'border-white outline outline-2 outline-[#12766e]' : 'border-slate-600'}`}
              style={{ backgroundColor: c }}
            />
          </button>
        ))}
        {props.widths.map((w) => (
          <button key={w} type="button" title={`筆寬 ${w}px`} onClick={() => props.onWidth(w)} className={btn(props.width === w)}>
            <span className="block bg-current" style={{ width: 22, height: Math.max(2, w * 0.9) }} />
          </button>
        ))}
        {sep}
        <button type="button" title="復原（Ctrl+Z）" aria-label="復原" disabled={!props.canUndo} onClick={props.onUndo} className={`${btn(false)} disabled:opacity-35`}>
          <Undo2 className="h-6 w-6" />
        </button>
        <button type="button" title="重做（Ctrl+Y）" aria-label="重做" disabled={!props.canRedo} onClick={props.onRedo} className={`${btn(false)} disabled:opacity-35`}>
          <Redo2 className="h-6 w-6" />
        </button>
        <button type="button" title="清除本頁筆跡" aria-label="清除本頁筆跡" onClick={props.onClearInk} className={btn(false)}>
          <Trash2 className="h-6 w-6" />
        </button>
        {sep}
        <button type="button" title="上一頁（PageUp）" aria-label="上一頁" disabled={props.pageIdx === 0} onClick={props.onPrevPage} className={`${btn(false)} disabled:opacity-35`}>
          <ChevronLeft className="h-6 w-6" />
        </button>
        <span className="min-w-14 text-center text-sm tabular-nums text-slate-200" data-whiteboard-page="">
          {props.pageIdx + 1} / {props.pageCount}
        </span>
        <button type="button" title="下一頁（PageDown）" aria-label="下一頁" disabled={props.pageIdx >= props.pageCount - 1} onClick={props.onNextPage} className={`${btn(false)} disabled:opacity-35`}>
          <ChevronRight className="h-6 w-6" />
        </button>
        <button type="button" title="新增白板頁" aria-label="新增白板頁" onClick={props.onAddPage} className={btn(false)}>
          <FilePlus className="h-6 w-6" />
        </button>
        <button type="button" title="切換背景" onClick={props.onCycleBackground} className={btn(false)}>
          <Grid3x3 className="h-6 w-6" />
          <span className="text-xs">{props.backgroundLabel}</span>
        </button>
        {sep}
        <button type="button" title="直尺" aria-label="直尺" onClick={props.onToggleRuler} className={btn(props.showRuler)}>
          <Ruler className="h-6 w-6" />
        </button>
        <button type="button" title="倒數計時" onClick={props.onToggleTimer} className={btn(false)}>
          <Clock className="h-6 w-6" />
          <span className="text-xs tabular-nums">{props.timerLabel}</span>
        </button>
        <button type="button" title="抽籤" onClick={props.onPick} className={btn(false)}>
          <Dices className="h-6 w-6" />
          <span className="text-xs">{props.pickLabel}</span>
        </button>
        {sep}
        {props.recording}
        {sep}
        {props.fullscreenSupported ? (
          <button
            type="button"
            title={props.isFullscreen ? '離開全螢幕（保留大畫面）' : '全螢幕'}
            aria-label={props.isFullscreen ? '離開全螢幕' : '全螢幕'}
            onClick={props.onToggleFullscreen}
            className={btn(false)}
          >
            {props.isFullscreen ? <Shrink className="h-6 w-6" /> : <Expand className="h-6 w-6" />}
          </button>
        ) : null}
        <button type="button" title="收合工具列" aria-label="收合工具列" onClick={() => setCollapsed(true)} className={btn(false)}>
          <ChevronsDown className="h-6 w-6" />
        </button>
        <button type="button" title="離開電子白板" onClick={props.onExit} className={`${btn(false)} text-rose-300`}>
          <LogOut className="h-6 w-6" />
          <span>離開</span>
        </button>
      </div>
    </div>
  );
}
