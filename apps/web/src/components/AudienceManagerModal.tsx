import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import type { StorageAdapter } from '@lectern/model';
import { Button } from '@lectern/ui';
import {
  addSavedAudience,
  deleteAudienceEverywhere,
  loadAllAudienceStats,
  renameAudienceEverywhere,
  type AudienceStat,
} from '../practice/usePracticeHistory';

interface AudienceManagerModalProps {
  open: boolean;
  storage: StorageAdapter;
  selectedAudience: string;
  onSelectAudience: (name: string) => void;
  onChanged: () => void;
  onClose: () => void;
}

export function AudienceManagerModal({
  open,
  storage,
  selectedAudience,
  onSelectAudience,
  onChanged,
  onClose,
}: AudienceManagerModalProps) {
  const [stats, setStats] = useState<AudienceStat[]>([]);
  const [newName, setNewName] = useState('');
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const list = await loadAllAudienceStats(storage);
    setStats(list);
  };

  useEffect(() => {
    if (!open) return;
    void reload();
    setNewName('');
    setEditingName(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleAdd = async () => {
    const trimmed = newName.trim().slice(0, 40);
    if (!trimmed) return;
    addSavedAudience(trimmed);
    setNewName('');
    onSelectAudience(trimmed);
    onChanged();
    await reload();
  };

  const handleRename = async (oldName: string) => {
    const trimmed = editDraft.trim().slice(0, 40);
    if (!trimmed || trimmed === oldName) {
      setEditingName(null);
      return;
    }
    setBusy(true);
    try {
      await renameAudienceEverywhere(storage, oldName, trimmed);
      if (selectedAudience === oldName) {
        onSelectAudience(trimmed);
      }
      setEditingName(null);
      onChanged();
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (name: string, projectCount: number) => {
    const msg =
      projectCount > 0
        ? `確定要刪除施測對象「${name}」嗎？\n（已關聯的 ${projectCount} 份講義／考卷不會被刪除，僅會移除其班級標記）`
        : `確定要刪除施測對象「${name}」嗎？`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      await deleteAudienceEverywhere(storage, name);
      if (selectedAudience === name) {
        onSelectAudience('');
      }
      onChanged();
      await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 lectern-enter">
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col border-2 border-slate-900 bg-white shadow-[10px_10px_0px_#0f172a]">
        <div className="h-1.5 w-full lectern-gradient-bar" />
        <div className="flex items-center justify-between border-b border-slate-300 px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#12766e]" />
            <h2 className="text-sm font-extrabold text-slate-950">施測對象管理</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉施測對象管理"
            className="border border-slate-300 p-1 text-slate-500 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add new audience */}
        <div className="border-b border-slate-200 bg-slate-50 p-4">
          <label className="mb-1.5 block text-xs font-bold text-slate-700">新增施測對象（班級／群組）</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              maxLength={40}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              placeholder="例如：801、九年三班、高二數A加強班"
              className="h-9 flex-1 border border-slate-300 bg-white px-3 text-sm focus:border-slate-900 focus:outline-none"
              data-audience-manager-add-input=""
            />
            <Button
              type="button"
              size="sm"
              disabled={!newName.trim() || busy}
              onClick={() => void handleAdd()}
              data-audience-manager-add-btn=""
            >
              <Plus className="h-4 w-4" /> 新增
            </Button>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {stats.length === 0 ? (
            <div className="border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              尚未建立任何施測對象。您可以在上方輸入班級名稱新增，或直接不選擇對象開始出卷。
            </div>
          ) : (
            stats.map((item) => {
              const isSelected = selectedAudience === item.name;
              const isEditing = editingName === item.name;
              return (
                <div
                  key={item.name}
                  className={`flex items-center justify-between gap-2 border p-2.5 ${
                    isSelected ? 'border-[#12766e] bg-teal-50/40' : 'border-slate-300 bg-white'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={editDraft}
                        maxLength={40}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRename(item.name);
                          if (e.key === 'Escape') setEditingName(null);
                        }}
                        className="h-8 flex-1 border border-slate-900 bg-white px-2 text-sm focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRename(item.name)}
                        className="border border-[#12766e] bg-[#12766e] p-1.5 text-white hover:opacity-90 cursor-pointer"
                        title="儲存名稱"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingName(null)}
                        className="border border-slate-300 bg-white p-1.5 text-slate-600 hover:border-slate-900 cursor-pointer"
                        title="取消"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-slate-900">{item.name}</span>
                          {isSelected && (
                            <span className="border border-[#12766e] bg-[#12766e] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              目前選用
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.projectCount > 0
                            ? `已建立 ${item.projectCount} 份講義／考卷`
                            : '尚無出卷紀錄'}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAudience(isSelected ? '' : item.name);
                            onClose();
                          }}
                          className={`border px-2 py-1 text-xs font-medium cursor-pointer ${
                            isSelected
                              ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              : 'border-[#12766e] bg-[#12766e] text-white hover:opacity-90'
                          }`}
                        >
                          {isSelected ? '取消選用' : '選用'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingName(item.name);
                            setEditDraft(item.name);
                          }}
                          title="重新命名"
                          className="border border-slate-300 bg-white p-1.5 text-slate-600 hover:border-slate-900 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(item.name, item.projectCount)}
                          title="刪除"
                          className="border border-slate-300 bg-white p-1.5 text-rose-600 hover:border-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-300 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              onSelectAudience('');
              onClose();
            }}
            className="border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-900 cursor-pointer"
          >
            不選擇對象
          </button>
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            完成
          </Button>
        </div>
      </div>
    </div>
  );
}
