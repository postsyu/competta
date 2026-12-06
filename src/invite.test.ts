import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('location', { origin: 'https://golfcompetta.com' });
import { inviteMessage, jpDate } from './invite';

describe('招待の案内文', () => {
  it('開催日は「2026年12月29日（火）」の形', () => {
    expect(jpDate('2026-12-29')).toBe('2026年12月29日（火）');
  });
  it('コンペ概要のお知らせとして、URL・パスワード・ダッシュボードを並べる', () => {
    const m = inviteMessage({ name: 'テストコンペ', event_date: '2026-12-29', invite_token: 'inv', public_token: 'pub', join_mode: 'password', join_password: '9404' });
    expect(m).toBe(
      '2026年12月29日（火）開催予定のコンペ概要についてお知らせします。\n' +
        'コンペ名：テストコンペ\n' +
        'コンペ概要は以下のページでご確認ください。（開いて自分の名前を選んでください。）\n' +
        `https://golfcompetta.com/j/inv\n` +
        'パスワード：9404\n\n' +
        '結果はこちらで見られます（ログイン不要）\n' +
        `https://golfcompetta.com/d/pub`,
    );
  });
  it('パスワードなしなら、パスワードの行を出さない', () => {
    const m = inviteMessage({ name: 'A', event_date: '2026-12-29', invite_token: 'inv', public_token: 'pub', join_mode: 'none', join_password: null });
    expect(m).not.toContain('パスワード');
  });
});
