// 準備チェックリスト（要件定義書 4.10）の型と、期限の表示・判定
export type DueMode = 'offset' | 'date' | 'none';

/** 主催者の基本設定の1項目（期限は開催日からの日数。null は期限なし） */
export interface TemplateItem {
  name: string;
  memo: string;
  offset_days: number | null;
}

/** コンペのチェックリストの1項目（api_checklist） */
export interface ChecklistItem {
  id?: string;
  name: string;
  memo: string;
  due_mode: DueMode;
  offset_days: number | null;
  due_date: string | null;
  due?: string | null; // サーバーが計算した期限（YYYY-MM-DD）
  checked_at?: string | null;
  checked?: boolean; // 保存するときに使う
}

export interface ChecklistData {
  id: string;
  name: string;
  event_date: string;
  status: string;
  enabled: boolean;
  today: string;
  max: number;
  items: ChecklistItem[];
}

export const NAME_MAX = 40;
export const MEMO_MAX = 200;
export const OFFSET_MAX = 365;

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/** 'YYYY-MM-DD' に日数を足す（タイムゾーンの影響を受けないよう UTC で計算） */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → '11/20（金）' */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}/${d}（${WEEK[w]}）`;
}

/** チェックした日時（ISO）→ 日本時間の '11/20' */
export function checkedDate(iso: string): string {
  const p = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' }).formatToParts(
    new Date(iso),
  );
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? '';
  return `${get('month')}/${get('day')}`;
}

/** 開催日からの日数 → 「開催日の14日前」「開催日の当日」「開催日の3日後」 */
export function offsetText(days: number): string {
  if (days === 0) return '開催日当日';
  if (days === -1) return '開催日の前日';
  if (days === 1) return '開催日の翌日';
  return days < 0 ? `開催日の${-days}日前` : `開催日の${days}日後`;
}

/** 項目の期限（YYYY-MM-DD）。期限なしは null */
export function dueOf(item: ChecklistItem, eventDate: string): string | null {
  if (item.due_mode === 'offset' && item.offset_days !== null) return addDays(eventDate, item.offset_days);
  if (item.due_mode === 'date' && item.due_date) return item.due_date;
  return null;
}

export type DueState = 'done' | 'overdue' | 'soon' | 'normal' | 'none';

/** 期限の状態：チェック済み／期限切れ（今日より前）／もうすぐ（今日・明日）／通常／期限なし */
export function dueState(item: ChecklistItem, eventDate: string, today: string): DueState {
  if (item.checked_at || item.checked) return 'done';
  const due = dueOf(item, eventDate);
  if (!due) return 'none';
  if (due < today) return 'overdue';
  if (due <= addDays(today, 1)) return 'soon';
  return 'normal';
}

/** 期限の表示：「11/20（金）・開催日の14日前」「11/20（金）」「期限なし」 */
export function dueLabel(item: ChecklistItem, eventDate: string): string {
  const due = dueOf(item, eventDate);
  if (!due) return '期限なし';
  return item.due_mode === 'offset' && item.offset_days !== null
    ? `${shortDate(due)}・${offsetText(item.offset_days)}`
    : shortDate(due);
}

/** 残り件数と期限切れの件数 */
export function progress(items: ChecklistItem[], eventDate: string, today: string) {
  const remaining = items.filter((i) => !i.checked_at && !i.checked).length;
  const overdue = items.filter((i) => dueState(i, eventDate, today) === 'overdue').length;
  return { total: items.length, remaining, overdue };
}

/** 保存前の検査。問題があればエラーの文言のキーを返す */
export function validateItems(items: { name: string; memo: string; due_mode?: DueMode; offset_days: number | null; due_date?: string | null }[], max: number):
  | 'checklistTooMany'
  | 'checklistNameRequired'
  | 'checklistNameTooLong'
  | 'checklistMemoTooLong'
  | 'checklistOffsetInvalid'
  | 'checklistDateRequired'
  | null {
  if (items.length > max) return 'checklistTooMany';
  for (const i of items) {
    const name = i.name.trim();
    if (!name) return 'checklistNameRequired';
    if ([...name].length > NAME_MAX) return 'checklistNameTooLong';
    if ([...i.memo].length > MEMO_MAX) return 'checklistMemoTooLong';
    const mode = i.due_mode ?? (i.offset_days === null ? 'none' : 'offset');
    if (mode === 'offset' && (i.offset_days === null || !Number.isInteger(i.offset_days) || Math.abs(i.offset_days) > OFFSET_MAX))
      return 'checklistOffsetInvalid';
    if (mode === 'date' && !i.due_date) return 'checklistDateRequired';
  }
  return null;
}
