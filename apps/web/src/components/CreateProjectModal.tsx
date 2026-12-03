import { useState, type FormEvent } from 'react';
import {
  RECOMMENDED_PACKS_BY_SUBJECT,
  type CreateProjectInput,
  type LayoutPreset,
  type Subject,
  type SubjectPack,
} from '@lectern/model';
import { Button } from '@lectern/ui';
import { X } from 'lucide-react';
import { LAYOUT_LABELS, PACK_LABELS, SUBJECT_LABELS } from '../labels.js';

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateProjectInput) => Promise<void>;
}

const SUBJECTS = Object.keys(SUBJECT_LABELS) as Subject[];
const PACKS = Object.keys(PACK_LABELS) as SubjectPack[];
const LAYOUTS = Object.keys(LAYOUT_LABELS) as LayoutPreset[];

export function CreateProjectModal({ open, onClose, onCreate }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [subject, setSubject] = useState<Subject>('general');
  const [enabledPacks, setEnabledPacks] = useState<SubjectPack[]>([]);
  const [layout, setLayout] = useState<LayoutPreset>('handout');
  const [authorCredit, setAuthorCredit] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubjectChange = (next: Subject) => {
    setSubject(next);
    setEnabledPacks(RECOMMENDED_PACKS_BY_SUBJECT[next]);
  };

  const togglePack = (pack: SubjectPack) => {
    setEnabledPacks((prev) =>
      prev.includes(pack) ? prev.filter((p) => p !== pack) : [...prev, pack],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        subject,
        enabledPacks,
        layout,
        authorCredit: authorCredit.trim(),
      });
      setName('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">新建教材／考卷專案</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">專案／教材名稱</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：114上高一國文第一次段考、國二數學總複習"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">主要科目</label>
              <select
                value={subject}
                onChange={(e) => handleSubjectChange(e.target.value as Subject)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {SUBJECT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">預設列印版型</label>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as LayoutPreset)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                {LAYOUTS.map((l) => (
                  <option key={l} value={l}>
                    {LAYOUT_LABELS[l]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              啟用學科積木包（可複選）
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PACKS.map((pack) => {
                const checked = enabledPacks.includes(pack);
                return (
                  <label
                    key={pack}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePack(pack)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <div className="text-sm font-medium text-slate-800">
                        {PACK_LABELS[pack].name}
                      </div>
                      <div className="text-xs text-slate-500">{PACK_LABELS[pack].desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              編製署名（選填）
            </label>
            <input
              type="text"
              value={authorCredit}
              onChange={(e) => setAuthorCredit(e.target.value)}
              placeholder="例如：群翊數學　編製"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!name.trim() || submitting}>
              {submitting ? '建立中…' : '建立專案'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
