import { describe, expect, it } from 'vitest';
import { handicapText, parseHandicap, parseRosterLines } from './roster';

describe('ハンデの名簿', () => {
  it('ハンデの読み取り', () => {
    expect(parseHandicap('12.4')).toBe(12.4);
    expect(parseHandicap('１２．４')).toBe(12.4);
    expect(parseHandicap('+2')).toBe(-2);
    expect(parseHandicap('＋２．０')).toBe(-2);
    expect(parseHandicap('')).toBeNull();
    expect(parseHandicap('12.45')).toBeUndefined();
    expect(parseHandicap('55')).toBeUndefined();
    expect(parseHandicap('+11')).toBeUndefined();
    expect(parseHandicap('abc')).toBeUndefined();
    expect(handicapText(-2)).toBe('+2.0');
    expect(handicapText(12.4)).toBe('12.4');
    expect(handicapText(null)).toBe('');
  });
  it('一括入力', () => {
    const r = parseRosterLines('山田 太郎 12.4\n佐藤　+2\n\n鈴木\n高橋 99');
    expect(r.items).toEqual([
      { name: '山田 太郎', handicap: 12.4 },
      { name: '佐藤', handicap: -2 },
      { name: '鈴木', handicap: null },
    ]);
    expect(r.errors.map((e) => e.line)).toEqual([5]);
  });
});
