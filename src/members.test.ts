import { describe, expect, it } from 'vitest';
import { parseMemberLines } from './members';

describe('parseMemberLines', () => {
  it('1行1人で読み、空行と前後の空白を無視する', () => {
    const r = parseMemberLines('  山田 \n\n佐藤\n　鈴木　\n');
    expect(r.members).toEqual([
      { name: '山田', group: null },
      { name: '佐藤', group: null },
      { name: '鈴木', group: null },
    ]);
    expect(r.errors).toEqual([]);
  });

  it('行頭の数字（全角も可）で組を指定できる', () => {
    const r = parseMemberLines('1 山田\n１　佐藤\n12 鈴木');
    expect(r.members).toEqual([
      { name: '山田', group: 1 },
      { name: '佐藤', group: 1 },
      { name: '鈴木', group: 12 },
    ]);
  });

  it('数字だけの名前や、数字で始まる名前（空白なし）は名前として扱う', () => {
    const r = parseMemberLines('007\n3パット王');
    expect(r.members.map((m) => m.name)).toEqual(['007', '3パット王']);
    expect(r.members.every((m) => m.group === null)).toBe(true);
  });

  it('30文字を超える名前はエラー', () => {
    const r = parseMemberLines('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ\nあいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほま');
    expect(r.members).toHaveLength(1);
    expect(r.errors).toEqual([{ line: 2, text: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほま', reason: 'too_long' }]);
  });

  it('同じ名前（既存の参加者を含む）はエラー', () => {
    const r = parseMemberLines('山田\n佐藤\n山田', ['佐藤']);
    expect(r.members).toEqual([{ name: '山田', group: null }]);
    expect(r.errors.map((e) => [e.line, e.reason])).toEqual([
      [2, 'duplicate'],
      [3, 'duplicate'],
    ]);
  });

  it('組番号の範囲外はエラー', () => {
    const r = parseMemberLines('0 山田\n31 佐藤', [], 30);
    expect(r.members).toEqual([]);
    expect(r.errors.map((e) => e.reason)).toEqual(['bad_group', 'bad_group']);
  });
});
