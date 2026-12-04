import { useEffect, useState } from 'react';
import { rpc } from '../api';
import { useSession } from '../auth';
import { Footer, Link } from '../components';
import AdSlot from '../AdSlot';
import GoogleLogin from '../GoogleLogin';
import { t } from '../i18n';

interface PublicSettings {
  recruiting_open: boolean;
  terms_version: string;
  contact_url: string;
}

/** トップページ（サービス紹介・Googleでログイン）。F-34 */
export default function Top() {
  const { session } = useSession();
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  useEffect(() => {
    rpc<PublicSettings>('api_public_settings').then(setSettings, () => setSettings(null));
  }, []);

  return (
    <div className="page">
      <section className="hero">
        <div className="login-logo">⛳</div>
        <h1>{t('appName')}</h1>
        <p>{t('tagline')}</p>
        {session ? (
          <Link href="/my" className="btn big">
            {t('toMyPage')}
          </Link>
        ) : (
          <GoogleLogin next={'/my'} className="btn big" />
        )}
        {settings && !settings.recruiting_open && !session && <p className="notice">{t('recruitingClosed')}</p>}
      </section>
      <main className="content">
        <section className="card manga">
          <h2>{t('mangaTitle')}</h2>
          <a href="/img/manga.webp" target="_blank" rel="noopener">
            <img
              src="/img/manga.webp"
              width={1024}
              height={1536}
              loading="lazy"
              decoding="async"
              alt={t('mangaAlt')}
            />
          </a>
        </section>
        <section className="card">
          <h2>{t('screensTitle')}</h2>
          <p className="muted small-text">{t('screensLead')}</p>
          <div className="screens" role="list">
            {(
              [
                ['home', 'screenHome'],
                ['input', 'screenInput'],
                ['dashboard', 'screenDashboard'],
                ['awards', 'screenAwards'],
                ['checklist', 'screenChecklist'],
              ] as const
            ).map(([img, cap]) => (
              <figure key={img} className="screen" role="listitem">
                <img src={`/img/screens/${img}.webp`} width={390} height={780} loading="lazy" decoding="async" alt={t(cap)} />
                <figcaption>{t(cap)}</figcaption>
              </figure>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>{t('featuresTitle')}</h2>
          <ul className="feature-list">
            <li>{t('feature1')}</li>
            <li>{t('feature2')}</li>
            <li>{t('feature3')}</li>
            <li>{t('feature4')}</li>
          </ul>
        </section>
        <AdSlot />
        <section className="card">
          <h2>{t('stepsTitle')}</h2>
          <ol className="steps">
            <li>{t('step1')}</li>
            <li>{t('step2')}</li>
            <li>{t('step3')}</li>
          </ol>
          <p className="muted">{t('freeNote')}</p>
        </section>
        <p className="center">
          <a href="/help/">{t('quickGuide')}</a>
          {'　'}
          <a href="/help/#articles">{t('articles')}</a>
        </p>
        <AdSlot />
        {settings?.contact_url && (
          <p className="center">
            <a href={settings.contact_url} target="_blank" rel="noopener noreferrer">
              {t('contact')}
            </a>
          </p>
        )}
      </main>
      <Footer />
    </div>
  );
}
