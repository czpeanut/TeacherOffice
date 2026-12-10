import { useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Settings2, Trash2 } from 'lucide-react';
import {
  GeoEditorPanel,
  GeoView,
  cloneTemplateConstruction,
  validateConstruction,
  type GeoConstruction,
} from '@lectern/geometry';
import { MathEditableText } from './TeacherNodes.js';

const HEIGHTS = [220, 300, 380, 460];

function readConstruction(raw: unknown): GeoConstruction {
  if (raw && typeof raw === 'object' && validateConstruction(raw).length === 0) {
    return raw as GeoConstruction;
  }
  return cloneTemplateConstruction('triangle-centers');
}

function GeoGraphView({ node, updateAttributes, deleteNode, editor, getPos }: NodeViewProps) {
  const construction = readConstruction(node.attrs.construction);
  const svg = String(node.attrs.svg ?? '');
  const height = Number(node.attrs.height ?? 300);
  const caption = String(node.attrs.caption ?? '');
  const editable = editor.isEditable;
  const [panelOpen, setPanelOpen] = useState(false);

  const saveSnapshot = (next: string) => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') return;
    // 快照只是衍生資料，不進入復原堆疊
    editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'svg', next).setMeta('addToHistory', false));
  };

  return (
    <NodeViewWrapper
      className="my-3 border border-slate-300 bg-white p-2"
      contentEditable={false}
      data-type="geoGraph"
    >
      {/* 標頭與圖說在唯讀（預覽／列印）也保留，確保與編輯器版面完全相同；列印時以 visibility 隱藏 */}
      <div data-lp-chrome="" className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
        <span className="font-bold text-[#12766e]">動態幾何（可拖曳點與滑桿）</span>
        <div className="flex items-center gap-2">
          <select
            aria-label="圖高"
            className="border border-slate-300 bg-white px-1 py-0.5 text-xs"
            value={height}
            onChange={(e) => updateAttributes({ height: Number(e.target.value) })}
          >
            {HEIGHTS.map((h) => (
              <option key={h} value={h}>
                高 {h}px
              </option>
            ))}
          </select>
          <button
            type="button"
            title="幾何設定"
            className={`border px-1.5 py-0.5 ${panelOpen ? 'border-[#12766e] text-[#12766e]' : 'border-slate-300'}`}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="刪除" onClick={deleteNode} className="text-rose-500">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {editable && panelOpen ? (
        <GeoEditorPanel
          className="mb-2 border border-slate-200 bg-slate-50 p-2"
          construction={construction}
          onChange={(next) => updateAttributes({ construction: next })}
        />
      ) : null}
      {editable || !svg ? (
        <div data-stop-pm="true">
          <GeoView
            construction={construction}
            height={height}
            interactive={editable}
            fallbackSvg={svg || undefined}
            onChange={(next) => updateAttributes({ construction: next })}
            onSnapshot={editable ? saveSnapshot : undefined}
          />
        </div>
      ) : (
        <div
          data-geo-snapshot=""
          className="[&_svg]:h-full [&_svg]:w-full"
          style={{ height: `${height}px` }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      <MathEditableText
        value={caption}
        onChange={(val) => updateAttributes({ caption: val })}
        placeholder="輸入圖說（選填）"
        align="center"
        className="mt-1.5 inline-flex w-full justify-center text-xs text-slate-600"
        inputClassName="mt-1.5 w-full text-center text-xs text-slate-600 focus:bg-slate-50 focus:outline-none"
      />
    </NodeViewWrapper>
  );
}

export const GeoGraphExtension = Node.create({
  name: 'geoGraph',
  group: 'block',
  atom: true,
  draggable: false,
  addAttributes() {
    return {
      construction: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          try {
            return JSON.parse(el.getAttribute('data-construction') ?? 'null');
          } catch {
            return null;
          }
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.construction ? { 'data-construction': JSON.stringify(attrs.construction) } : {},
      },
      svg: { default: '', rendered: false },
      height: { default: 300 },
      caption: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="geoGraph"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'geoGraph' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GeoGraphView, {
      stopEvent: ({ event }: { event: Event }) => {
        const target = event.target;
        if (!(target instanceof Element)) return false;
        return Boolean(target.closest('input, textarea, select, button, [data-geo-view], [data-geo-panel]'));
      },
    });
  },
});
