import { useEffect, useState } from 'react';
import { rpc } from '../api';
import { Link, Page } from '../components';
import { t } from '../i18n';
import { OPERATOR } from '../legal';

/** 運営者について（/about）。本文はビルド時に HTML へ書き出す（別紙 4.13） */
export default function About() {
  const [contactUrl, setContactUrl] = useState('');
  useEffect(() => {
    document.title = t('aboutDocTitle');
    rpc<{ contact_url: string }>('api_public_settings').then((s) => setContactUrl(s.contact_url), () => setContactUrl(''));
  }, []);
  return (
    <Page title={t('aboutTitle')} back="/">
      <article className="card legal">
        <h2>{t('aboutWhatT')}</h2>
        <p>{t('aboutWhat')}</p>
        <h2>{t('aboutWhyT')}</h2>
        <p>{t('aboutWhy1')}</p>
        <p>{t('aboutWhy2')}</p>
        <p>
          <a className="link" href="/help/live">
            {t('artLiveT')} ›
          </a>
        </p>
        <h2>{t('aboutPolicyT')}</h2>
        <ul>
          <li>{t('aboutPolicy1')}</li>
          <li>{t('aboutPolicy2')}</li>
          <li>{t('aboutPolicy3')}</li>
          <li>{t('aboutPolicy4')}</li>
        </ul>
        <h2>{t('aboutInfoT')}</h2>
        <ul>
          <li>{t('aboutOperator', { name: OPERATOR })}</li>
          <li>{t('aboutSince')}</li>
          <li>{t('aboutCost')}</li>
        </ul>
        <h2>{t('contact')}</h2>
        <p>{t('aboutContact')}</p>
        {contactUrl && (
          <p className="center">
            <a className="btn" href={contactUrl} target="_blank" rel="noopener noreferrer">
              {t('contact')}
            </a>
          </p>
        )}
        <p>
          <Link className="link" href="/privacy">
            {t('privacy')} ›
          </Link>
        </p>
      </article>
    </Page>
  );
}
