import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { CloudProjectSummary } from '@lectern/cloud';
import type { ProjectMeta, StorageAdapter } from '@lectern/model';
import { Badge, Button, RollingTriangleLoader } from '@lectern/ui';
import { CloudDownload, CloudUpload, LogOut, ShieldCheck, Trash2, X } from 'lucide-react';
import type { CloudApi } from './useCloud.js';

export interface CloudPanelProps {
  cloud: CloudApi;
  storage: StorageAdapter;
  localProjects: ProjectMeta[];
  onClose: () => void;
  /** 下載後重新整理本機清單 */
  onLocalChanged: () => Promise<void> | void;
}

const LEGAL_BASE = './legal';

function formatTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-TW');
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z" />
    </svg>
  );
}

/** 雲端帳號：Google 登入、同意條款、手動上傳／下載專案 */
export function CloudPanel({ cloud, storage, localProjects, onClose, onLocalChanged }: CloudPanelProps) {
  const [cloudProjects, setCloudProjects] = useState<CloudProjectSummary[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [school, setSchool] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [recordExams, setRecordExams] = useState(true);

  const { load } = cloud;
  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  useEffect(() => {
    if (cloud.user?.name && !displayName) setDisplayName(cloud.user.name);
  }, [cloud.user, displayName]);

  const refreshCloud = useCallback(async () => {
    const h = cloud.handles.current;
    if (!h || !cloud.teacher) return;
    setCloudProjects(await h.sync.listProjects());
  }, [cloud.handles, cloud.teacher]);

  useEffect(() => {
    void refreshCloud().catch((err) => setNotice(`讀取雲端清單失敗：${err instanceof Error ? err.message : err}`));
  }, [refreshCloud]);

  const run = async (label: string, task: () => Promise<string | void>) => {
    setBusy(label);
    setNotice(null);
    try {
      const msg = await task();
      if (msg) setNotice(msg);
    } catch (err) {
      setNotice(`${label}失敗：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const register = () =>
    run('建立雲端帳號', async () => {
      const h = await cloud.load();
      await h.sync.register({ displayName, school, recordExams });
      await cloud.refreshTeacher();
      return '雲端帳號已建立，可以開始上傳講義與考卷。';
    });

  const upload = (proj: ProjectMeta) =>
    run(`上傳「${proj.name}」`, async () => {
      const h = await cloud.load();
      const zip = await storage.exportZip(proj.id);
      let result = await h.sync.uploadProject(zip);
      if (result.status === 'conflict') {
        const ok = window.confirm(
          `雲端上的「${proj.name}」在 ${formatTime(result.cloudUpdatedAt)} 被其他裝置更新過。\n\n要用這台裝置的版本覆蓋雲端嗎？（雲端那份會被取代）`,
        );
        if (!ok) return '已取消上傳。可以先從雲端下載較新的版本。';
        result = await h.sync.uploadProject(zip, { force: true });
      }
      await refreshCloud();
      if (result.status !== 'uploaded') return '上傳時雲端又被更新，請再試一次。';
      const extra = result.images ? `（新增 ${result.images} 張圖片）` : '';
      return `已上傳「${proj.name}」${extra}。板書錄音仍保留在本機，不會上傳。`;
    });

  const download = (item: CloudProjectSummary) =>
    run(`下載「${item.title}」`, async () => {
      const h = await cloud.load();
      const result = await h.sync.downloadProject(item.id);
      const local = localProjects.find((p) => p.id === result.localId);
      if (local) {
        const ok = window.confirm(
          `這台裝置已經有「${local.name}」（最後修改 ${formatTime(local.updatedAt)}）。\n\n要用雲端版本取代嗎？本機的板書錄音會保留。`,
        );
        if (!ok) return '已取消下載。';
        // 板書錄音不在雲端，先保留本機的再取代
        const recordings = local.recordings ?? [];
        const kept: Array<{ path: string; data: Uint8Array }> = [];
        for (const r of recordings) {
          for (const path of [r.dataAsset, r.audioAsset]) {
            if (!path) continue;
            const data = await storage.loadAsset(local.id, path);
            if (data) kept.push({ path, data });
          }
        }
        await storage.deleteProject(local.id);
        const imported = await storage.importZip(result.zip);
        for (const k of kept) await storage.saveAsset(imported.id, k.path, k.data);
        if (recordings.length) await storage.saveProjectMeta({ ...imported, recordings });
      } else {
        await storage.importZip(result.zip);
      }
      await onLocalChanged();
      return `已下載「${item.title}」到這台裝置。`;
    });

  const removeCloud = (item: CloudProjectSummary) => {
    if (!window.confirm(`從雲端刪除「${item.title}」？這台裝置上的檔案不受影響。`)) return;
    void run('刪除雲端專案', async () => {
      const h = await cloud.load();
      await h.sync.deleteCloudProject(item.id);
      await refreshCloud();
      return `已從雲端刪除「${item.title}」。`;
    });
  };

  const deleteAll = () => {
    if (
      !window.confirm(
        '刪除你在雲端的全部資料（講義、考卷紀錄、圖片與帳號設定）？\n\n這台裝置上的檔案不受影響。刪除後無法復原。',
      )
    )
      return;
    void run('刪除雲端資料', async () => {
      const h = await cloud.load();
      await h.sync.deleteAllMyData();
      await cloud.refreshTeacher();
      setCloudProjects([]);
      await cloud.signOut();
      return '已刪除你在雲端的全部資料並登出。';
    });
  };

  const cloudByLocal = new Map(cloudProjects.filter((c) => c.local_id).map((c) => [c.local_id as string, c]));
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;

  let body: ReactNode;
  if (cloud.status === 'idle' || cloud.status === 'loading') {
    body = (
      <div className="py-10">
        <RollingTriangleLoader compact label="連線雲端中…" />
      </div>
    );
  } else if (cloud.status === 'error' && !cloud.user) {
    body = (
      <div className="space-y-3 py-6 text-sm text-slate-700">
        <p>無法連線雲端：{cloud.error}</p>
        <p className="text-slate-500">請確認網路連線後再試一次。離線時仍可照常編輯，檔案存在這台裝置。</p>
      </div>
    );
  } else if (!cloud.user) {
    body = (
      <div className="space-y-4 py-2">
        <p className="text-sm leading-relaxed text-slate-700">
          登入後可以把講義與考卷備份到雲端，換電腦也能取回。檔案仍會先存在這台裝置，上課沒有網路也能使用。
        </p>
        <ul className="space-y-1.5 text-sm text-slate-600">
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#12766e]" /> 只有你自己看得到自己的資料。
          </li>
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#12766e]" /> 只讀取 Google 帳號的姓名與 email，不會存取你的雲端硬碟。
          </li>
        </ul>
        <Button
          variant="secondary"
          size="lg"
          className="w-full"
          disabled={offline || busy !== null}
          onClick={() => void run('Google 登入', async () => cloud.signIn())}
          data-cloud-signin=""
        >
          <GoogleMark /> 使用 Google 帳號登入
        </Button>
        <p className="text-xs text-slate-500">
          登入即表示你已閱讀
          <a className="mx-1 text-[#12766e] underline" href={`${LEGAL_BASE}/terms.html`} target="_blank" rel="noreferrer">
            使用條款
          </a>
          與
          <a className="mx-1 text-[#12766e] underline" href={`${LEGAL_BASE}/privacy.html`} target="_blank" rel="noreferrer">
            隱私權政策
          </a>
          。Google 畫面上顯示的網址為雲端服務 supabase.co。
        </p>
      </div>
    );
  } else if (cloud.beta === 'denied') {
    body = (
      <div className="space-y-4 py-4 text-sm text-slate-700" data-cloud-beta-denied="">
        <p className="text-base font-bold text-slate-900">開發中，暫未開放</p>
        <p>
          課頁雲端功能（雲端備份、歷屆段考題庫）目前僅開放內測帳號，你登入的帳號 {cloud.user.email} 尚未開放。
        </p>
        <p className="text-slate-500">不登入仍可照常使用編輯器、白板與課本練習題，檔案存在這台裝置。</p>
        <Button variant="ghost" onClick={() => void cloud.signOut()}>
          登出
        </Button>
      </div>
    );
  } else if (!cloud.teacher) {
    body = (
      <div className="space-y-4 py-2" data-cloud-consent="">
        <p className="text-sm text-slate-700">
          歡迎，{cloud.user.email}。第一次使用雲端，請確認以下資料：
        </p>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">顯示名稱</span>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-10 w-full border border-slate-300 px-3"
            maxLength={40}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">任教學校（選填）</span>
          <input
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            className="h-10 w-full border border-slate-300 px-3"
            maxLength={60}
          />
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={recordExams} onChange={(e) => setRecordExams(e.target.checked)} />
          <span>
            記錄我列印或匯出的考卷與題型（用於題型統計與服務改善，可隨時在設定中關閉）
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} data-cloud-agree="" />
          <span>
            我已閱讀並同意
            <a className="mx-1 text-[#12766e] underline" href={`${LEGAL_BASE}/terms.html`} target="_blank" rel="noreferrer">
              使用條款
            </a>
            與
            <a className="mx-1 text-[#12766e] underline" href={`${LEGAL_BASE}/privacy.html`} target="_blank" rel="noreferrer">
              隱私權政策
            </a>
            。考卷內容不放學生姓名、成績等個人資料。
          </span>
        </label>
        <div className="flex gap-2">
          <Button disabled={!agreed || busy !== null} onClick={() => void register()} data-cloud-register="">
            建立雲端帳號
          </Button>
          <Button variant="ghost" onClick={() => void cloud.signOut()}>
            取消並登出
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="space-y-5" data-cloud-ready="">
        <section>
          <h3 className="mb-2 text-sm font-bold text-slate-800">這台裝置的講義與考卷</h3>
          {localProjects.length === 0 ? (
            <p className="text-sm text-slate-500">這台裝置上還沒有講義。</p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200">
              {localProjects.map((p) => {
                const remote = cloudByLocal.get(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        本機修改 {formatTime(p.updatedAt)}
                        {remote ? ` · 雲端 ${formatTime(remote.updated_at)}` : ' · 尚未上傳'}
                      </div>
                    </div>
                    {remote ? <Badge tone="emerald">已上傳</Badge> : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null || offline}
                      onClick={() => void upload(p)}
                      data-cloud-upload={p.id}
                    >
                      <CloudUpload className="h-4 w-4" /> 上傳
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section>
          <h3 className="mb-2 text-sm font-bold text-slate-800">雲端上的講義與考卷</h3>
          {cloudProjects.length === 0 ? (
            <p className="text-sm text-slate-500">雲端還沒有檔案。按上方「上傳」備份。</p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200">
              {cloudProjects.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{c.title}</div>
                    <div className="text-xs text-slate-500">雲端更新 {formatTime(c.updated_at)}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy !== null || offline}
                    onClick={() => void download(c)}
                    data-cloud-download={c.id}
                  >
                    <CloudDownload className="h-4 w-4" /> 下載
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => removeCloud(c)}
                    className="text-rose-600 hover:bg-rose-50"
                    aria-label="從雲端刪除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <span>
            {cloud.teacher.display_name ?? cloud.user.email}（{cloud.user.email}）
          </span>
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => void cloud.signOut()}>
              <LogOut className="h-4 w-4" /> 登出
            </Button>
            <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={deleteAll}>
              刪除我的雲端資料
            </Button>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="雲端備份">
      <div className="w-full max-w-2xl border border-slate-300 bg-white shadow-2xl" data-cloud-panel="">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-extrabold text-slate-950">雲端備份</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer" aria-label="關閉">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-4 py-4">
          {cloud.error && cloud.user ? <p className="mb-3 text-sm text-rose-700">{cloud.error}</p> : null}
          {cloud.error && !cloud.user && cloud.status === 'signedOut' ? (
            <p className="mb-3 text-sm text-rose-700">{cloud.error}</p>
          ) : null}
          {offline ? <p className="mb-3 text-sm text-amber-700">目前離線，連上網路後才能上傳或下載。</p> : null}
          {body}
          {busy ? (
            <div className="mt-4">
              <RollingTriangleLoader compact label={`${busy}中…`} />
            </div>
          ) : null}
          {notice ? (
            <p className="mt-4 border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700" role="status">
              {notice}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
