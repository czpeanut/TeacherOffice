import { useEffect, useState } from 'react';
import { validateConstruction, type GeoConstruction } from './construction.js';
import { GEO_TEMPLATES, cloneTemplateConstruction } from './templates.js';

export interface GeoEditorPanelProps {
  construction: GeoConstruction;
  onChange: (next: GeoConstruction) => void;
  className?: string;
}

/** 範本切換、座標軸／格線開關與 JSON 建構編輯（講義節點與白板共用） */
export function GeoEditorPanel({ construction, onChange, className }: GeoEditorPanelProps) {
  const json = JSON.stringify(construction, null, 2);
  const [draft, setDraft] = useState(json);
  const [showJson, setShowJson] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setDraft(json);
    setErrors([]);
  }, [json]);

  const apply = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft);
    } catch {
      setErrors(['JSON 格式錯誤']);
      return;
    }
    const found = validateConstruction(parsed);
    setErrors(found);
    if (!found.length) onChange(parsed as GeoConstruction);
  };

  return (
    <div className={className} data-lp-chrome="" data-geo-panel="">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select
          aria-label="動態幾何範本"
          className="min-w-0 max-w-full border border-slate-300 bg-white px-1.5 py-1 text-xs"
          value=""
          onChange={(e) => {
            if (e.target.value) onChange(cloneTemplateConstruction(e.target.value));
          }}
        >
          <option value="">套用範本…</option>
          {GEO_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={Boolean(construction.axis)}
            onChange={(e) => onChange({ ...construction, axis: e.target.checked })}
          />
          座標軸
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={Boolean(construction.grid)}
            onChange={(e) => onChange({ ...construction, grid: e.target.checked })}
          />
          格線
        </label>
        <button
          type="button"
          className="border border-slate-300 bg-white px-2 py-1 hover:border-[#12766e]"
          onClick={() => setShowJson((v) => !v)}
        >
          {showJson ? '收合建構 JSON' : '編輯建構 JSON'}
        </button>
      </div>
      {showJson ? (
        <div className="mt-2 space-y-1">
          <textarea
            aria-label="建構 JSON"
            className="h-48 w-full border border-slate-300 p-2 font-mono text-[11px] leading-snug"
            spellCheck={false}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="border border-[#12766e] bg-[#12766e] px-2 py-1 text-xs font-bold text-white"
              onClick={apply}
            >
              套用
            </button>
            <span className="text-[11px] text-slate-500">
              數值可寫算式，例：-b/(2a)、X(A)、ANG(A, C, B)；文字用 {'{算式}'} 即時顯示數值。
            </span>
          </div>
          {errors.length ? (
            <ul className="list-disc pl-5 text-[11px] text-red-700">
              {errors.slice(0, 6).map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
