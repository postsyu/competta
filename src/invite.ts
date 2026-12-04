import { dashboardUrl, inviteUrl } from './api';
import { t } from './i18n';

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
    t('inviteMessage', { name: c.name, date: c.event_date, url: inviteUrl(c.invite_token) }) +
    (c.join_mode === 'password' ? t('inviteMessagePw', { pw: c.join_password ?? '' }) : '') +
    t('inviteMessageDash', { dash: dashboardUrl(c.public_token) })
  );
}
