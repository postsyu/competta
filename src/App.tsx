import { Link, Page } from './components';
import { t } from './i18n';
import { match, useRoute } from './router';
import Account from './pages/Account';
import Admin from './pages/Admin';
import AuthCallback from './pages/AuthCallback';
import CompeEdit from './pages/CompeEdit';
import CompeInput from './pages/CompeInput';
import Dashboard from './pages/Dashboard';
import Join from './pages/Join';
import Logs from './pages/Logs';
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
  if (match('/my/settings', path)) return <Account />;
  let m;
  if ((m = match('/c/:id/edit', path))) return <CompeEdit key={m.id} id={m.id} />;
  if ((m = match('/c/:id/logs', path))) return <Logs key={m.id} id={m.id} />;
  if ((m = match('/c/:id', path))) return <CompeInput key={m.id} id={m.id} />;
  if ((m = match('/j/:token', path))) return <Join key={m.token} token={m.token} />;
  if ((m = match('/d/:token', path))) return <Dashboard key={m.token} token={m.token} />;
  if (match('/admin', path)) return <Admin />;
  if (match('/terms', path)) return <ComingSoon title={t('terms')} />;
  if (match('/privacy', path)) return <ComingSoon title={t('privacy')} />;
  return <NotFound />;
}
