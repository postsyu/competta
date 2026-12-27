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

const FEATURES = [
  ['💧', 'featPenaltyT', 'featPenaltyD'],
  ['🎯', 'featContestT', 'featContestD'],
  ['🥇', 'featOlympicT', 'featOlympicD'],
  ['📊', 'featDashT', 'featDashD'],
  ['🏆', 'featAwardsT', 'featAwardsD'],
  ['☑', 'featChecklistT', 'featChecklistD'],
] as const;

const FAQ = [
  ['faqFreeQ', 'faqFreeA'],
  ['faqPlayerQ', 'faqPlayerA'],
  ['faqGoogleQ', 'faqGoogleA'],
  ['faqScoreQ', 'faqScoreA'],
  ['faqDataQ', 'faqDataA'],
  ['faqDeviceQ', 'faqDeviceA'],
] as const;

const ARTICLES = [
  ['live', 'artLiveT', 'artLiveD'],
  ['kanji', 'artKanjiT', 'artKanjiD'],
  ['annai', 'artAnnaiT', 'artAnnaiD'],
  ['rules', 'artRulesT', 'artRulesD'],
  ['hyosho', 'artHyoshoT', 'artHyoshoD'],
] as const;

/** トップページ（サービス紹介・Googleでログイン）。F-34 */
export default function Top() {
  const { session } = useSession();
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  useEffect(() => {
    rpc<PublicSettings>('api_public_settings').then(setSettings, () => setSettings(null));
  }, []);

  return (
    <div className="page">
      {/* 緑の部分は説明だけ。押せるものは、その下の白い枠に「誰が押すか」で分けて置く */}
      <section className="hero">
        <div className="login-logo">⛳</div>
        <h1>{t('appName')}</h1>
        <p>{t('tagline')}</p>
        <ul className="hero-points">
          <li>{t('badgeFree')}</li>
          <li>{t('badgeNoSignup')}</li>
          <li>{t('badgeNoApp')}</li>
        </ul>
      </section>
      <section className="start">
        {session ? (
          <div className="start-row">
            <h2>{t('startLoggedIn')}</h2>
            <Link href="/my" className="btn primary big block">
              {t('toMyPage')}
            </Link>
            <Link href="/demo" className="link start-sub">
              {t('tryDemoLong')} ›
            </Link>
          </div>
        ) : (
          <>
            <div className="start-row">
              <h2>{t('startFirst')}</h2>
              <p>{t('startFirstD')}</p>
              <Link href="/demo" className="btn primary big block">
                {t('tryDemo')} ›
              </Link>
            </div>
            <div className="start-row">
              <h2>{t('startOrganizer')}</h2>
              <p>{t('startOrganizerD')}</p>
              {settings && !settings.recruiting_open && <p className="notice">{t('recruitingClosed')}</p>}
              <GoogleLogin next={'/my'} className="btn big" />
              <a href="#google" className="link start-sub">
                {t('heroGoogleNote')}
              </a>
            </div>
            <div className="start-row">
              <h2>{t('startPlayer')}</h2>
              <p>{t('startPlayerD')}</p>
            </div>
          </>
        )}
      </section>
      <main className="content">
        <section className="card manga">
          <h2>{t('mangaTitle')}</h2>
          <a href="/img/manga.webp" target="_blank" rel="noopener">
            <img src="/img/manga.webp" width={1024} height={1536} loading="lazy" decoding="async" alt={t('mangaAlt')} />
          </a>
        </section>

        <section className="card">
          <h2>{t('featuresTitle')}</h2>
          <div className="feat-grid">
            {FEATURES.map(([icon, title, desc]) => (
              <div key={title} className="feat">
                <span className="feat-icon" aria-hidden="true">
                  {icon}
                </span>
                <strong>{t(title)}</strong>
                <span>{t(desc)}</span>
              </div>
            ))}
          </div>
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
          <p className="center">
            <Link href="/demo" className="btn">
              {t('tryDemoLong')}
            </Link>
          </p>
        </section>

        <AdSlot />

        <section className="card">
          <h2>{t('howTitle')}</h2>
          <h3 className="how-who">{t('howOrganizer')}</h3>
          <ol className="how-steps">
            <li>
              <strong>{t('how1T')}</strong>
              <span>{t('how1D')}</span>
            </li>
            <li>
              <strong>{t('how2T')}</strong>
              <span>{t('how2D')}</span>
            </li>
            <li>
              <strong>{t('how3T')}</strong>
              <span>{t('how3D')}</span>
            </li>
            <li>
              <strong>{t('how4T')}</strong>
              <span>{t('how4D')}</span>
            </li>
          </ol>
          <h3 className="how-who">{t('howPlayer')}</h3>
          <p className="how-player">{t('howPlayerD')}</p>
        </section>

        <section className="card price">
          <h2>{t('priceTitle')}</h2>
          <p className="price-big">
            <span>0</span>円
          </p>
          <p>{t('priceLead')}</p>
          <ul className="check-list">
            <li>{t('price1')}</li>
            <li>{t('price2')}</li>
            <li>{t('price3')}</li>
          </ul>
        </section>

        <section className="card" id="google">
          <h2>{t('googleTitle')}</h2>
          <p>{t('googleLead')}</p>
          <div className="recv">
            <div className="recv-col ok">
              <h3>{t('googleGetTitle')}</h3>
              <ul>
                <li>{t('googleGet1')}</li>
                <li>{t('googleGet2')}</li>
                <li>{t('googleGet3')}</li>
                <li>{t('googleGet4')}</li>
              </ul>
            </div>
            <div className="recv-col ng">
              <h3>{t('googleNoTitle')}</h3>
              <ul>
                <li>{t('googleNo1')}</li>
                <li>{t('googleNo2')}</li>
                <li>{t('googleNo3')}</li>
                <li>{t('googleNo4')}</li>
              </ul>
            </div>
          </div>
          <p className="small-text">{t('googlePlayers')}</p>
          <p className="small-text">{t('googleData')}</p>
          <p className="small-text">
            <Link href="/privacy">{t('privacy')} ›</Link>
          </p>
        </section>

        <section className="card">
          <h2>{t('faqTitle')}</h2>
          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{t(q)}</summary>
                <p>{t(a)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>{t('articles')}</h2>
          <p className="muted small-text">{t('articlesLead')}</p>
          <ul className="article-list">
            {ARTICLES.map(([slug, title, desc]) => (
              <li key={slug}>
                <a href={`/help/${slug}`}>
                  <strong>{t(title)}</strong>
                  <span>{t(desc)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        {!session && (
          <section className="card center cta">
            <h2>{t('ctaTitle')}</h2>
            <p className="small-text">{t('ctaLead')}</p>
            <GoogleLogin next={'/my'} className="btn primary big" />
          </section>
        )}

        <p className="center">
          <a href="/help/">{t('quickGuide')}</a>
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
