import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Loading, Page } from '../components';
import { t } from '../i18n';
import type { LogRow } from '../types';
import { HoleNo } from '../views';

/** 入力ログ（主催者だけ。F-17） */
export default function Logs({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [data, setData] = useState<LogRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    rpc<LogRow[]>('api_logs', { p_compe_id: id }).then(setData, (e) => setError(e instanceof ApiError ? e.code : 'unknown'));
  }, [id]);

  useEffect(() => {
    if (ready && session) load();
    if (ready && !session) setError('not_authenticated');
  }, [ready, session, load]);

  return (
    <Page help="manual#logs"
      title={t('logs')}
      back={`/c/${id}/home`}
      right={
        <button className="btn small ghost" aria-label="更新" onClick={load}>
          ↻
        </button>
      }
    >
      {error && <ErrorBox code={error} onRetry={load} />}
      {!data && !error && <Loading />}
      {data && data.length === 0 && <p className="card muted">{t('noLogs')}</p>}
      {data && data.length > 0 && (
        <ul className="log-list">
          {data.map((l) => (
            <li key={l.id} className="log-item">
              <div className="row between">
                <span className="muted">
                  {new Date(l.at).toLocaleString('ja-JP', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
                <span className="muted">
                  {t('logActor')}: {l.actor || '-'}
                </span>
              </div>
              <div>
                {l.hole != null && <strong><HoleNo hole={l.hole} restart={l.back_restart} suffix="H" /> </strong>}
                {l.item}
                {l.target && ` · ${l.target}`}
              </div>
              <div className="log-change">
                {l.before_val ?? '-'} → <strong>{l.after_val ?? '-'}</strong>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
