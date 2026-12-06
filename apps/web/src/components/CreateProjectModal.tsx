import { useState, type FormEvent } from 'react';
import {
  RECOMMENDED_PACKS_BY_SUBJECT,
  type CreateProjectInput,
  type LayoutPreset,
  type Subject,
  type SubjectPack,
} from '@lectern/model';
import {
  CURRICULUM_CONCEPTS,
  PROJECT_TEMPLATES,
  type ProjectTemplate,
} from '@lectern/packs';
import { Button } from '@lectern/ui';
import { X } from 'lucide-react';
import { LAYOUT_LABELS, PACK_LABELS, SUBJECT_LABELS } from '../labels.js';

export interface CreateProjectWithTemplateInput extends CreateProjectInput {
  templateId: string;
  scope: string;
  conceptId?: string;
}

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateProjectWithTemplateInput) => Promise<void>;
}

const SUBJECTS = Object.keys(SUBJECT_LABELS) as Subject[];
const PACKS = Object.keys(PACK_LABELS) as SubjectPack[];
const LAYOUTS = Object.keys(LAYOUT_LABELS) as LayoutPreset[];

export function CreateProjectModal({ open, onClose, onCreate }: CreateProjectModalProps) {
  const [selectedTpl, setSelectedTpl] = useState<ProjectTemplate>(PROJECT_TEMPLATES[0]);
  const [selectedConceptId, setSelectedConceptId] = useState('');
  const [name, setName] = useState(PROJECT_TEMPLATES[0].defaultScope);
  const [scope, setScope] = useState(PROJECT_TEMPLATES[0].defaultScope);
  const [subject, setSubject] = useState<Subject>(PROJECT_TEMPLATES[0].subject);
  const [enabledPacks, setEnabledPacks] = useState<SubjectPack[]>(PROJECT_TEMPLATES[0].enabledPacks);
  const [layout, setLayout] = useState<LayoutPreset>(PROJECT_TEMPLATES[0].layout);
  const [authorCredit, setAuthorCredit] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSelectTemplate = (tpl: ProjectTemplate) => {
    setSelectedTpl(tpl);
    setSelectedConceptId('');
    setSubject(tpl.subject);
    setLayout(tpl.layout);
    setEnabledPacks(tpl.enabledPacks);
    setScope(tpl.defaultScope);
    setName(tpl.defaultScope);
  };

  const handleSelectConcept = (conceptId: string) => {
    setSelectedConceptId(conceptId);
    const concept = CURRICULUM_CONCEPTS.find((c) => c.id === conceptId);
    if (!concept) return;
    setSubject(concept.subject);
    setEnabledPacks(RECOMMENDED_PACKS_BY_SUBJECT[concept.subject]);
    setLayout('handout');
    const title = `${concept.gradeLabel}｜${concept.conceptTitle}`;
    setName(title);
    setScope(title);
  };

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
        templateId: selectedTpl.id,
        scope: scope.trim() || name.trim(),
        conceptId: selectedConceptId || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-lg border border-slate-300 bg-white p-6">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-900">新建教材／考卷專案</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Pre-built Templates */}
          <div>
            <label className="mb-2 block text-sm font-bold text-slate-800">
              1. 選擇預製範本（可直接套用或選空白）
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PROJECT_TEMPLATES.map((tpl) => {
                const active = selectedTpl.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`rounded-md border p-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-600 bg-indigo-50'
                        : 'border-slate-300 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-sm font-bold text-slate-900">{tpl.name}</div>
                    <div className="mt-0.5 text-xs text-slate-600">{tpl.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-bold text-slate-800">
              或直接選擇國高中章節觀念（自動生成基礎觀念講義）
            </label>
            <select
              value={selectedConceptId}
              onChange={(e) => handleSelectConcept(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none"
            >
              <option value="">（選填）依國高中章節觀念建立基礎講義…</option>
              <optgroup label="國中（7–9 年級）">
                {CURRICULUM_CONCEPTS.filter((c) => c.stage === 'junior').map((c) => (
                  <option key={c.id} value={c.id}>
                    【{c.gradeLabel}・{c.subjectLabel}】{c.chapter} — {c.conceptTitle}
                  </option>
                ))}
              </optgroup>
              <optgroup label="高中（10–12 年級）">
                {CURRICULUM_CONCEPTS.filter((c) => c.stage === 'senior').map((c) => (
                  <option key={c.id} value={c.id}>
                    【{c.gradeLabel}・{c.subjectLabel}】{c.chapter} — {c.conceptTitle}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Scope & Project Name */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                2. 專案／檔案名稱
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：114上高一國文第一次段考"
                className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">
                單元／考試範圍標題
              </label>
              <input
                type="text"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                placeholder="例如：第一章 多項式、第一～三課"
                className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">主要科目</label>
              <select
                value={subject}
                onChange={(e) => handleSubjectChange(e.target.value as Subject)}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-indigo-600 focus:outline-none"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {SUBJECT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700">預設列印版型</label>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as LayoutPreset)}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-indigo-600 focus:outline-none"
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
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              啟用學科積木包（可複選）
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PACKS.map((pack) => {
                const checked = enabledPacks.includes(pack);
                return (
                  <label
                    key={pack}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-left ${
                      checked
                        ? 'border-indigo-600 bg-indigo-50'
                        : 'border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePack(pack)}
                      className="mt-0.5 h-5 w-5 accent-indigo-600"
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
            <label className="mb-1 block text-sm font-semibold text-slate-700">
              編製署名（選填）
            </label>
            <input
              type="text"
              value={authorCredit}
              onChange={(e) => setAuthorCredit(e.target.value)}
              placeholder="例如：群翊數學　編製"
              className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!name.trim() || submitting}>
              {submitting ? '建立中…' : '套用範本並建立'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
