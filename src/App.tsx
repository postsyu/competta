import { Link, Page } from './components';
import { t } from './i18n';
import { match, useRoute } from './router';
import About from './pages/About';
import Account from './pages/Account';
import Admin from './pages/Admin';
import AuthCallback from './pages/AuthCallback';
import Awards from './pages/Awards';
import Checklist from './pages/Checklist';
import ChecklistTemplate from './pages/ChecklistTemplate';
import CompeEdit from './pages/CompeEdit';
import CompeHome from './pages/CompeHome';
import Roster from './pages/Roster';
import Scores from './pages/Scores';
import CompeInput from './pages/CompeInput';
import Legal from './pages/Legal';
import Dashboard from './pages/Dashboard';
import Demo from './pages/Demo';
import Join from './pages/Join';
import Logs from './pages/Logs';
import My from './pages/My';
import Register from './pages/Register';
import Top from './pages/Top';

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
  if (match('/demo', path)) return <Demo />;
  if (match('/about', path)) return <About />;
  if (match('/auth/callback', path)) return <AuthCallback />;
  if (match('/register', path)) return <Register />;
  if (match('/my', path)) return <My />;
  if (match('/my/settings', path)) return <Account />;
  if (match('/my/checklist', path)) return <ChecklistTemplate />;
  if (match('/my/roster', path)) return <Roster />;
  let m;
  if ((m = match('/c/:id/edit', path))) return <CompeEdit key={m.id} id={m.id} />;
  if ((m = match('/c/:id/home', path))) return <CompeHome key={m.id} id={m.id} />;
  if ((m = match('/c/:id/checklist', path))) return <Checklist key={m.id} id={m.id} />;
  if ((m = match('/c/:id/scores', path))) return <Scores key={m.id} id={m.id} />;
  if ((m = match('/c/:id/awards', path))) return <Awards key={m.id} id={m.id} />;
  if ((m = match('/c/:id/logs', path))) return <Logs key={m.id} id={m.id} />;
  if ((m = match('/c/:id', path))) return <CompeInput key={m.id} id={m.id} />;
  if ((m = match('/j/:token', path))) return <Join key={m.token} token={m.token} />;
  if ((m = match('/d/:token', path))) return <Dashboard key={m.token} token={m.token} />;
  if (match('/admin', path)) return <Admin />;
  if (match('/terms', path)) return <Legal key="terms" kind="terms" />;
  if (match('/privacy', path)) return <Legal key="privacy" kind="privacy" />;
  return <NotFound />;
}
