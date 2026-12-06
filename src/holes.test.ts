import { describe, expect, it } from 'vitest';
import { backNumber, holeText } from './holes';

describe('後半ホールの表示', () => {
  it('オフなら通し番号だけ', () => {
    expect(holeText(12, false)).toBe('12');
    expect(backNumber(12, undefined)).toBeNull();
  });
  it('オンなら10番以降に後半の番号を添える', () => {
    expect(holeText(9, true)).toBe('9');
    expect(holeText(10, true)).toBe('10(1)');
    expect(holeText(18, true)).toBe('18(9)');
  });
});
