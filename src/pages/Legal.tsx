import { useEffect, useState } from 'react';
import { rpc } from '../api';
import { Page } from '../components';
import { t } from '../i18n';
import { PRIVACY, TERMS } from '../legal';

/** 利用規約（/terms）・プライバシーポリシー（/privacy）。F-36 */
export default function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const doc = kind === 'terms' ? TERMS : PRIVACY;
  const [contactUrl, setContactUrl] = useState('');

  useEffect(() => {
    document.title = `${doc.title}｜Competta`;
    rpc<{ contact_url: string }>('api_public_settings').then((s) => setContactUrl(s.contact_url), () => setContactUrl(''));
  }, [doc.title]);

  return (
    <Page title={doc.title} back="/">
      <article className="card legal">
        <p className="muted">{doc.updated}</p>
        <p>{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.title}>
            <h2>{s.title}</h2>
            {groupLines(s.body).map((block, i) =>
              Array.isArray(block) ? (
                <ul key={i}>
                  {block.map((li) => (
                    <li key={li}>{li}</li>
                  ))}
                </ul>
              ) : (
                <p key={i}>{block}</p>
              ),
            )}
          </section>
        ))}
        {contactUrl && (
          <p className="center">
            <a className="btn" href={contactUrl} target="_blank" rel="noopener noreferrer">
              {t('contact')}
            </a>
          </p>
        )}
      </article>
    </Page>
  );
}

/** 「・」で始まる連続した行を箇条書きにまとめる */
function groupLines(lines: string[]): (string | string[])[] {
  const out: (string | string[])[] = [];
  for (const line of lines) {
    if (line.startsWith('・')) {
      const last = out[out.length - 1];
      if (Array.isArray(last)) last.push(line.slice(1));
      else out.push([line.slice(1)]);
    } else out.push(line);
  }
  return out;
}
