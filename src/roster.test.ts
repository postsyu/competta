import { describe, expect, it } from 'vitest';
import { addDot, handicapText, parseHandicap, parseRosterLines, togglePlus } from './roster';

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

describe('ハンデの入力補助', () => {
  it('「+」を付け外しする', () => {
    expect(togglePlus('2.0')).toBe('+2.0');
    expect(togglePlus('+2.0')).toBe('2.0');
    expect(togglePlus('')).toBe('+');
  });
  it('小数点を付ける（2回押しても1つ）', () => {
    expect(addDot('12')).toBe('12.');
    expect(addDot('12.4')).toBe('12.4');
    expect(addDot('')).toBe('0.');
    expect(addDot('+')).toBe('+0.');
  });
  it('カンマの小数点も読める', () => {
    expect(parseHandicap('12,4')).toBe(12.4);
  });
});
