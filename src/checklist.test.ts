import { describe, expect, it } from 'vitest';
import { addDays, dueLabel, dueOf, dueState, offsetText, progress, shortDate, validateItems, type ChecklistItem } from './checklist';

const item = (p: Partial<ChecklistItem>): ChecklistItem => ({
  name: '項目',
  memo: '',
  due_mode: 'none',
  offset_days: null,
  due_date: null,
  ...p,
});

describe('準備チェックリストの期限', () => {
  it('日数を足す（月・年をまたぐ）', () => {
    expect(addDays('2026-12-01', -14)).toBe('2026-11-17');
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('日付と曜日の表示', () => {
    expect(shortDate('2026-11-20')).toBe('11/20（金）');
  });

  it('開催日からの日数の表示', () => {
    expect(offsetText(-14)).toBe('開催日の14日前');
    expect(offsetText(-1)).toBe('開催日の前日');
    expect(offsetText(0)).toBe('開催日当日');
    expect(offsetText(1)).toBe('開催日の翌日');
    expect(offsetText(3)).toBe('開催日の3日後');
  });

  it('「○日前」は開催日に合わせて動き、日付指定と期限なしは動かない', () => {
    const off = item({ due_mode: 'offset', offset_days: -7 });
    const date = item({ due_mode: 'date', due_date: '2026-11-30' });
    expect(dueOf(off, '2026-12-10')).toBe('2026-12-03');
    expect(dueOf(off, '2026-12-20')).toBe('2026-12-13');
    expect(dueOf(date, '2026-12-20')).toBe('2026-11-30');
    expect(dueOf(item({}), '2026-12-20')).toBeNull();
    expect(dueLabel(off, '2026-12-10')).toBe('12/3（木）・開催日の7日前');
    expect(dueLabel(item({}), '2026-12-10')).toBe('期限なし');
  });

  it('期限切れ・もうすぐ・チェック済みの判定', () => {
    const ev = '2026-12-10';
    expect(dueState(item({ due_mode: 'date', due_date: '2026-11-28' }), ev, '2026-11-29')).toBe('overdue');
    expect(dueState(item({ due_mode: 'date', due_date: '2026-11-29' }), ev, '2026-11-29')).toBe('soon');
    expect(dueState(item({ due_mode: 'date', due_date: '2026-11-30' }), ev, '2026-11-29')).toBe('soon');
    expect(dueState(item({ due_mode: 'date', due_date: '2026-12-01' }), ev, '2026-11-29')).toBe('normal');
    expect(dueState(item({ due_mode: 'date', due_date: '2026-11-01', checked_at: '2026-11-02T00:00:00Z' }), ev, '2026-11-29')).toBe('done');
    expect(dueState(item({}), ev, '2026-11-29')).toBe('none');
    const p = progress(
      [item({ due_mode: 'date', due_date: '2026-11-01' }), item({ checked_at: 'x' }), item({})],
      ev,
      '2026-11-29',
    );
    expect(p).toEqual({ total: 3, remaining: 2, overdue: 1 });
  });

  it('保存前の検査', () => {
    expect(validateItems([{ name: 'a', memo: '', offset_days: -3 }], 30)).toBeNull();
    expect(validateItems([{ name: ' ', memo: '', offset_days: null }], 30)).toBe('checklistNameRequired');
    expect(validateItems([{ name: 'あ'.repeat(41), memo: '', offset_days: null }], 30)).toBe('checklistNameTooLong');
    expect(validateItems([{ name: 'a', memo: 'あ'.repeat(201), offset_days: null }], 30)).toBe('checklistMemoTooLong');
    expect(validateItems([{ name: 'a', memo: '', offset_days: 400 }], 30)).toBe('checklistOffsetInvalid');
    expect(validateItems([{ name: 'a', memo: '', due_mode: 'date', offset_days: null, due_date: null }], 30)).toBe('checklistDateRequired');
    expect(validateItems(Array.from({ length: 31 }, () => ({ name: 'a', memo: '', offset_days: null })), 30)).toBe('checklistTooMany');
  });
});
