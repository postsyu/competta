import { Link, Page } from './components';
import { t } from './i18n';
import { match, useRoute } from './router';
import AuthCallback from './pages/AuthCallback';
import My from './pages/My';
import Register from './pages/Register';
import Top from './pages/Top';

/** まだ作っていない画面（開発の順番は要件定義書11章） */
function ComingSoon({ title }: { title: string }) {
  return (
    <Page title={title} back="/">
      <div className="card center">
        <p>{t('comingSoon')}</p>
      </div>
    </Page>
  );
}

function NotFound() {
  return (
    <Page title={t('appName')}>
      <div className="card center">
        <p>{t('notFound')}</p>
        <Link href="/" className="btn">
          {t('toTop')}
        </Link>
      </div>
    </Page>
  );
}

export default function App() {
  const path = useRoute();

  if (match('/', path)) return <Top />;
  if (match('/auth/callback', path)) return <AuthCallback />;
  if (match('/register', path)) return <Register />;
  if (match('/my', path)) return <My />;
  if (match('/my/settings', path)) return <ComingSoon title="アカウント" />;
  if (match('/c/:id/edit', path)) return <ComingSoon title="コンペ設定" />;
  if (match('/c/:id/logs', path)) return <ComingSoon title="入力ログ" />;
  if (match('/c/:id', path)) return <ComingSoon title="入力" />;
  if (match('/j/:token', path)) return <ComingSoon title="参加" />;
  if (match('/d/:token', path)) return <ComingSoon title="ダッシュボード" />;
  if (match('/admin', path)) return <ComingSoon title="全体管理" />;
  if (match('/terms', path)) return <ComingSoon title={t('terms')} />;
  if (match('/privacy', path)) return <ComingSoon title={t('privacy')} />;
  return <NotFound />;
}
