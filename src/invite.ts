import { dashboardUrl, inviteUrl } from './api';
import { t } from './i18n';

/** 案内文の開催日：「2026年12月29日（火）」 */
export function jpDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const w = '日月火水木金土'[new Date(y, m - 1, d).getDay()];
  return `${y}年${m}月${d}日（${w}）`;
}

/** LINE に貼る招待の案内文（コンペ名・開催日・招待URL・パスワード・ダッシュボード） */
export function inviteMessage(c: {
  name: string;
  event_date: string;
  invite_token: string;
  public_token: string;
  join_mode: string;
  join_password: string | null;
}): string {
  return (
    t('inviteMessage', { name: c.name, date: jpDate(c.event_date), url: inviteUrl(c.invite_token) }) +
    (c.join_mode === 'password' ? t('inviteMessagePw', { pw: c.join_password ?? '' }) : '') +
    t('inviteMessageDash', { dash: dashboardUrl(c.public_token) })
  );
}
