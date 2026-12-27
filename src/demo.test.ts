import { describe, expect, it } from 'vitest';
import { computeResults, presentationOrder } from './awards';
import { demoLeader, demoOlympic, demoPenalty, demoToggleOlympic, initialDemo } from './demo';
import { groupStandings, olympicAvailable, tapPlayer, toggleMade } from './olympic';
import { countOf, penaltyRanking } from './stats';

describe('サンプルページのデータ（4.13）', () => {
  const d = initialDemo();
  it('3組12人で、どの組もオリンピックが使える', () => {
    expect(d.players).toHaveLength(12);
    expect(d.groups.every((g) => olympicAvailable(d, g))).toBe(true);
  });
  it('記録の名前・罰の種類はすべて実在し、記録は前半だけ、英語禁止は対象ホールだけ', () => {
    const ids = new Set(d.players.map((p) => p.member_id));
    for (const x of [...d.counts, ...d.olympic_results, ...d.scores]) expect(ids.has(x.member_id)).toBe(true);
    expect(d.counts.every((c) => d.penalty_types.some((p) => p.id === c.type_id))).toBe(true);
    expect([...d.counts, ...d.olympic_results].every((c) => c.hole <= 9)).toBe(true);
    expect(d.counts.filter((c) => c.type_id === 'english').every((c) => d.holes.english.includes(c.hole))).toBe(true);
  });
  it('オリンピックの記録は1ホールにつき同じ組の全員分', () => {
    for (const hole of new Set(d.olympic_results.map((r) => r.hole)))
      for (const g of d.groups) {
        const rows = d.olympic_results.filter((r) => r.hole === hole && d.players.find((p) => p.member_id === r.member_id)?.group_id === g.id);
        expect([0, 4]).toContain(rows.length);
      }
  });
  it('ページの説明文と集計が合っている（鈴木さん7回で単独トップ、上田さん英語4回、ニアピン清水さん、ドラコン工藤さん）', () => {
    const [first, second] = penaltyRanking(d);
    expect([first.name, first.total]).toEqual(['鈴木 一平', 7]);
    expect(second.total).toBeLessThan(7);
    expect(countOf(d, 'ueda', 7, 'english')?.count).toBe(4);
    expect(d.leaders).toMatchObject([{ hole: 3, member_id: 'shimizu' }, { hole: 5, member_id: 'kudo' }]);
  });
  it('表彰式は全員分の結果があり、最後の発表は優勝が1人', () => {
    const r = computeResults(d, d.scores);
    expect(r.pending).toEqual([]);
    const last = presentationOrder(r).at(-1)!;
    expect(last.title).toBe('優勝');
    expect(last.winners).toHaveLength(1);
  });
});

describe('サンプルページの操作', () => {
  it('罰の＋／−。0より下にはならず、元の状態は変えない', () => {
    const d = initialDemo();
    const a = demoPenalty(d, 'aoki', 12, 'ob', 1, 'あなた');
    expect(countOf(a, 'aoki', 12, 'ob')).toMatchObject({ count: 1, updated_by: 'あなた' });
    expect(countOf(demoPenalty(a, 'aoki', 12, 'ob', -1, 'あなた'), 'aoki', 12, 'ob')).toBeUndefined();
    expect(demoPenalty(d, 'aoki', 12, 'ob', -1, 'あなた').counts).toEqual(d.counts);
    expect(d).toEqual(initialDemo());
  });
  it('ニアピンを決めると表彰式に出て、「なし」で消える', () => {
    const a = demoLeader(initialDemo(), 12, 'nearest', 'ueda', 'あなた');
    const title = (x: typeof a) => computeResults(x, x.scores).awards.find((w) => w.key === 'nearest12')?.winners[0].name;
    expect(title(a)).toBe('上田 真理');
    expect(title(demoLeader(a, 12, 'nearest', '', 'あなた'))).toBeUndefined();
  });
  it('オリンピックは選んだ組・ホールだけが変わる', () => {
    const d = initialDemo();
    const a = demoOlympic(d, 1, 'g1', toggleMade(tapPlayer([], 'aoki'), 'aoki'), 'あなた');
    expect(groupStandings(a, a.groups[1])).toEqual(groupStandings(d, d.groups[1]));
    expect(a.olympic_results.filter((r) => r.hole === 1 && r.updated_by === 'あなた')).toHaveLength(1);
    expect(demoToggleOlympic(d, 'g2', false).groups.map((g) => g.olympic_on)).toEqual([true, false, true]);
  });
});
