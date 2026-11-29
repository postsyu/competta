import { MEMO_MAX, NAME_MAX, OFFSET_MAX, type ChecklistItem, type DueMode } from './checklist';
import { t } from './i18n';

/** 編集中の項目（並べ替えのための key 付き） */
export type DraftItem = ChecklistItem & { key: string };

let seq = 0;
export const newKey = () => `k${++seq}`;

/** 個人情報や機微な情報を書かないようにという注意（チェックリストの画面に必ず出す） */
export function ChecklistPrivacyNote() {
  return (
    <p className="notice small-text" role="note">
      {t('checklistPrivacyNote')}
    </p>
  );
}

/**
 * チェックリストの項目の編集（追加・削除・名前・メモ・期限・並べ替え）。
 * allowDate=false のときは期限に日付を指定できない（主催者の基本設定。開催日が決まっていないため）
 */
export function ChecklistEditor({
  items,
  onChange,
  max,
  allowDate,
}: {
  items: DraftItem[];
  onChange: (items: DraftItem[]) => void;
  max: number;
  allowDate: boolean;
}) {
  const set = (i: number, p: Partial<DraftItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const setMode = (i: number, mode: DueMode) =>
    set(i, {
      due_mode: mode,
      offset_days: mode === 'offset' ? (items[i].offset_days ?? -7) : null,
      due_date: mode === 'date' ? (items[i].due_date ?? items[i].due ?? null) : null,
    });

  return (
    <div className="cl-editor">
      {items.map((it, i) => {
        const days = it.offset_days ?? 0;
        return (
          <div key={it.key} className="cl-edit-item">
            <div className="row between">
              <strong className="muted">{i + 1}</strong>
              <span className="row gap">
                <button type="button" className="icon-btn" aria-label={t('moveUp')} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('moveDown')}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={() => onChange(items.filter((_, j) => j !== i))}
                >
                  {t('checklistRemove')}
                </button>
              </span>
            </div>
            <label>
              {t('checklistItemName')}
              <input value={it.name} maxLength={NAME_MAX} onChange={(e) => set(i, { name: e.target.value })} />
            </label>
            <label>
              {t('checklistMemo')}
              <textarea
                rows={2}
                value={it.memo}
                maxLength={MEMO_MAX}
                placeholder={t('checklistMemoPlaceholder')}
                onChange={(e) => set(i, { memo: e.target.value })}
              />
            </label>
            <div className="cl-due">
              <span className="cl-due-label">{t('checklistDue')}</span>
              <select value={it.due_mode} onChange={(e) => setMode(i, e.target.value as DueMode)} aria-label={t('checklistDue')}>
                <option value="offset">{t('dueModeOffset')}</option>
                {allowDate && <option value="date">{t('dueModeDate')}</option>}
                <option value="none">{t('dueModeNone')}</option>
              </select>
              {it.due_mode === 'offset' && (
                <span className="row gap">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={OFFSET_MAX}
                    className="cl-days"
                    value={Math.abs(days)}
                    aria-label={t('checklistDays')}
                    onChange={(e) => {
                      const n = Math.min(OFFSET_MAX, Math.max(0, Math.trunc(Number(e.target.value) || 0)));
                      set(i, { offset_days: days > 0 ? n : -n });
                    }}
                  />
                  <select
                    value={days > 0 ? 'after' : 'before'}
                    aria-label={t('checklistBeforeAfter')}
                    onChange={(e) => set(i, { offset_days: e.target.value === 'after' ? Math.abs(days) : -Math.abs(days) })}
                  >
                    <option value="before">{t('daysBefore')}</option>
                    <option value="after">{t('daysAfter')}</option>
                  </select>
                </span>
              )}
              {it.due_mode === 'date' && (
                <input
                  type="date"
                  value={it.due_date ?? ''}
                  aria-label={t('dueModeDate')}
                  onChange={(e) => set(i, { due_date: e.target.value || null })}
                />
              )}
            </div>
            {it.due_mode === 'offset' && days === 0 && <small className="muted">{t('daysZeroHint')}</small>}
          </div>
        );
      })}
      <button
        type="button"
        className="btn block"
        disabled={items.length >= max}
        onClick={() =>
          onChange([...items, { key: newKey(), name: '', memo: '', due_mode: 'none', offset_days: null, due_date: null }])
        }
      >
        {t('checklistAdd')}
      </button>
      <p className="muted small-text">{t('checklistLimit', { max, name: NAME_MAX, memo: MEMO_MAX })}</p>
    </div>
  );
}
