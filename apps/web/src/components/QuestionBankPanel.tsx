import { useCallback, useEffect, useMemo, useState } from 'react';
import { drawRandomQuestions, QuestionBankStore, type BankItem } from '@lectern/packs';
import { Badge, Button, Card } from '@lectern/ui';
import { Dices, Trash2 } from 'lucide-react';

interface QuestionBankPanelProps {
  onInsertNodesToEditor: (nodes: Array<Record<string, unknown>>) => void;
}

/** 個人本機題庫（歷屆段考題改由編輯器右側「題庫抽題」抽屜向雲端取題） */
export function QuestionBankPanel({ onInsertNodesToEditor }: QuestionBankPanelProps) {
  const [drawCount, setDrawCount] = useState(5);
  const bankStore = useMemo(() => new QuestionBankStore(), []);
  const [localItems, setLocalItems] = useState<BankItem[]>([]);
  const [localQuery, setLocalQuery] = useState('');

  const refreshLocal = useCallback(
    async (q = localQuery) => {
      const items = await bankStore.listItems(q);
      setLocalItems(items);
    },
    [bankStore, localQuery],
  );

  useEffect(() => {
    void refreshLocal();
  }, [refreshLocal]);

  const handleDrawRandomFromLocal = () => {
    const picked = drawRandomQuestions(localItems, drawCount);
    if (picked.length === 0) return;
    onInsertNodesToEditor(picked.map((item) => item.nodeJson));
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">個人本機題庫</h2>
          <p className="text-xs text-slate-500">
            在教材編輯器點擊題目右上角「存題庫」，即可在此搜尋或從篩選範圍隨機抽題插入。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={localQuery}
            onChange={(e) => {
              setLocalQuery(e.target.value);
              refreshLocal(e.target.value);
            }}
            placeholder="搜尋題目關鍵字或標籤…"
            className="h-10 w-56 border border-slate-300 px-3 text-sm"
          />
          <input
            type="number"
            min={1}
            max={30}
            value={drawCount}
            onChange={(e) => setDrawCount(Math.max(1, Number(e.target.value) || 1))}
            className="h-10 w-16 border border-slate-300 px-2 text-sm text-center"
          />
          <Button onClick={handleDrawRandomFromLocal} disabled={localItems.length === 0}>
            <Dices className="h-4 w-4" /> 隨機抽題
          </Button>
        </div>
      </div>

      {localItems.length === 0 ? (
        <div className="border border-dashed border-slate-300 p-10 text-center text-sm text-slate-400">
          本機題庫尚無題目
        </div>
      ) : (
        <div className="space-y-2.5">
          {localItems.map((item) => (
            <div key={item.id} className="flex items-center justify-between border border-slate-200 p-3.5">
              <div>
                <div className="text-sm font-semibold text-slate-800">{item.title}</div>
                <div className="mt-1 flex gap-1.5">
                  {item.tags.map((t) => (
                    <Badge key={t} tone="slate">
                      {t}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => onInsertNodesToEditor([item.nodeJson])}>
                  插入講義
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await bankStore.deleteItem(item.id);
                    refreshLocal();
                  }}
                  className="text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
