import { describe, expect, it } from 'vitest';
import { computeResults, formatHandicap, presentationOrder, resultsText, type ScoreRow } from './awards';
import type { CompeBody } from './types';

const body = (players: { id: string; name: string; h: number | null }[], extra: Partial<CompeBody> = {}) =>
  ({
    groups: [],
    players: players.map((p) => ({ member_id: p.id, name: p.name, group_id: null, handicap: p.h })),
    penalty_types: [
      { id: 'ike', name: '池ポチャ', english_only: false, custom: false, visible: true },
      { id: 'ob', name: 'OB', english_only: false, custom: false, visible: true },
      { id: 'hid', name: '隠し', english_only: false, custom: true, visible: false },
    ],
    holes: { english: [], longest: [5], nearest: [3] },
    counts: [],
    leaders: [],
    display: { longest: true, nearest: true },
    olympic: { enabled: false, sand: true, kuzutetsu: true },
    olympic_results: [],
    scoring: { enabled: true, published: true, tobi: [5], scores: null },
    ...extra,
  }) as CompeBody & { scoring: { enabled: boolean; published: boolean; tobi: number[]; scores: null } };

const s = (id: string, front: number | null, back: number | null, withdrawn = false): ScoreRow => ({ member_id: id, front, back, withdrawn });

describe('表彰式の結果', () => {
  it('ハンデの表示（プラスハンデ）', () => {
    expect(formatHandicap(12.4)).toBe('12.4');
    expect(formatHandicap(-2)).toBe('+2.0');
    expect(formatHandicap(0)).toBe('0.0');
    expect(formatHandicap(null)).toBe('—');
  });

  it('グロス：同じ打数は後半の少ない人が上、それも同じなら同順位', () => {
    const b = body([
      { id: 'a', name: 'A', h: 0 },
      { id: 'b', name: 'B', h: 0 },
      { id: 'c', name: 'C', h: 0 },
      { id: 'd', name: 'D', h: 0 },
    ]);
    const r = computeResults(b, [s('a', 45, 45), s('b', 46, 44), s('c', 46, 44), s('d', 42, 48)]);
    expect(r.gross.map((x) => `${x.name}${x.rank}`)).toEqual(['B1', 'C1', 'A3', 'D4']);
  });

  it('NET：グロス−ハンデ（プラスハンデは足す）。同じならハンデの少ない人（プラスハンデが上）', () => {
    const b = body([
      { id: 'a', name: 'A', h: 10 },
      { id: 'b', name: 'B', h: 20 },
      { id: 'c', name: 'C', h: -2 },
    ]);
    const r = computeResults(b, [s('a', 40, 40), s('b', 45, 45), s('c', 34, 34)]);
    expect(r.net.map((x) => `${x.name}:${x.net}:${x.rank}`)).toEqual(['C:70:1', 'A:70:2', 'B:70:3']);
  });

  it('小数のハンデ（誤差なく小数1桁）', () => {
    const r = computeResults(body([{ id: 'a', name: 'A', h: 12.4 }]), [s('a', 50, 49)]);
    expect(r.net[0].net).toBe(86.6);
  });

  it('棄権・未入力は順位から外す', () => {
    const b = body([
      { id: 'a', name: 'A', h: 0 },
      { id: 'b', name: 'B', h: 0 },
      { id: 'c', name: 'C', h: 0 },
    ]);
    const r = computeResults(b, [s('a', 45, 45), s('b', 45, null, true), s('c', 45, null)]);
    expect(r.net.map((x) => x.name)).toEqual(['A']);
    expect(r.withdrawn.map((x) => x.name)).toEqual(['B']);
    expect(r.pending.map((x) => x.name)).toEqual(['C']);
  });

  it('各賞：上位・ベストグロス・飛び賞・ブービー・大波小波・ドラコン・重複', () => {
    const ps = 'abcdefg'.split('').map((id, i) => ({ id, name: id.toUpperCase(), h: i * 2 }));
    const b = body(ps, { leaders: [{ hole: 5, kind: 'longest', member_id: 'a', updated_by: null }] });
    // A:72(0) B:80(2)=78 C:85(4)=81 D:90(6)=84 E:95(8)=87 F:100(10)=90 G:110(12)=98
    const r = computeResults(b, [s('a', 36, 36), s('b', 38, 42), s('c', 40, 45), s('d', 45, 45), s('e', 50, 45), s('f', 55, 45), s('g', 52, 58)]);
    const t = (k: string) => r.awards.find((a) => a.key === k)?.winners.map((w) => w.name + (w.dup ? '*' : '')).join(',');
    expect(t('rank1')).toBe('A');
    expect(t('rank2')).toBe('B');
    expect(t('bestgross')).toBe('A*');
    expect(t('tobi5')).toBe('E');
    expect(t('booby')).toBe('F');
    expect(t('boobymaker')).toBe('G');
    expect(t('onami')).toBe('F*');
    expect(t('konami')).toBe('A*,D');
    expect(t('longest5')).toBe('A*');
    expect(r.awards.find((a) => a.key === 'nearest3')).toBeUndefined();
    const order = presentationOrder(r).map((a) => a.key);
    expect(order.indexOf('boobymaker')).toBeLessThan(order.indexOf('booby'));
    expect(order[order.length - 1]).toBe('rank1');
  });

  it('罰ゲーム：種類ごとの最多と合計の最多（非表示の罰は数えない）', () => {
    const b = body(
      [
        { id: 'a', name: 'A', h: 0 },
        { id: 'b', name: 'B', h: 0 },
      ],
      {
        counts: [
          { member_id: 'a', hole: 1, type_id: 'ike', count: 2, updated_by: null },
          { member_id: 'b', hole: 2, type_id: 'ike', count: 2, updated_by: null },
          { member_id: 'b', hole: 3, type_id: 'ob', count: 1, updated_by: null },
          { member_id: 'a', hole: 4, type_id: 'hid', count: 9, updated_by: null },
        ],
      },
    );
    const r = computeResults(b, []);
    expect(r.penalties.map((a) => `${a.title}:${a.winners.map((w) => w.name).join(',')}`)).toEqual([
      '池ポチャ 最多:A,B',
      'OB 最多:B',
      '罰ゲーム 合計最多:B',
    ]);
    expect(resultsText('秋のコンペ', '2026/12/20', r)).toContain('■罰ゲーム');
  });
});
