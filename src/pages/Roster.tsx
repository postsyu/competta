import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Loading, Page, toast } from '../components';
import GoogleLogin from '../GoogleLogin';
import { errorMessage, t } from '../i18n';
import { navigate } from '../router';
import { handicapText, parseHandicap, parseRosterLines, type RosterItem } from '../roster';
import { HcKeys } from '../HcKeys';

interface Row {
  key: string;
  name: string;
  hc: string; // 入力中の文字
}
let seq = 0;
const key = () => `r${++seq}`;

/** ハンデの名簿（主催者ごと。4.11） */
export default function Roster() {
  const { session, ready } = useSession();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [max, setMax] = useState(200);
  const [hcFocus, setHcFocus] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulk, setBulk] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    rpc<{ items: RosterItem[]; max: number }>('api_roster').then(
      (d) => {
        setRows(d.items.map((x) => ({ key: key(), name: x.name, hc: handicapText(x.handicap) })));
        setMax(d.max);
        setDirty(false);
      },
      (e) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        if (code === 'not_registered') navigate('/register?next=/my/roster', { replace: true });
        else setError(code);
      },
    );
  }, []);
  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };

  function addBulk() {
    if (!rows) return;
    const { items, errors } = parseRosterLines(bulk);
    if (errors.length) {
      toast(t('rosterBulkError', { lines: errors.map((e) => e.line).join('、') }), 'error');
      return;
    }
    // 同じ名前の人はハンデを上書き、いなければ追加
    const next = [...rows];
    for (const it of items) {
      const i = next.findIndex((r) => r.name === it.name);
      if (i >= 0) next[i] = { ...next[i], hc: handicapText(it.handicap) };
      else next.push({ key: key(), name: it.name, hc: handicapText(it.handicap) });
    }
    if (next.length > max) {
      toast(t('rosterTooMany', { max }), 'error');
      return;
    }
    change(next);
    setBulk('');
  }

  async function save() {
    if (!rows) return;
    const items: RosterItem[] = [];
    const names = new Set<string>();
    for (const r of rows) {
      const name = r.name.trim();
      const h = parseHandicap(r.hc);
      if (!name) return toast(t('rosterNameRequired'), 'error');
      if (names.has(name)) return toast(t('rosterDuplicate', { name }), 'error');
      if (h === undefined) return toast(t('handicapInvalid', { name }), 'error');
      names.add(name);
      items.push({ name, handicap: h });
    }
    setBusy(true);
    try {
      await rpc('api_save_roster', { p_items: items });
      toast(t('saved'));
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (ready && !session) {
    return (
      <Page help="manual#scoring" title={t('rosterTitle')} back="/my">
        <div className="card center">
          <GoogleLogin next="/my/roster" className="btn primary big" />
        </div>
      </Page>
    );
  }

  return (
    <Page help="manual#scoring"
      title={t('rosterTitle')}
      back="/my"
      footer={
        rows && (
          <div className="sticky-footer">
            {dirty && <p className="hint center-text">{t('unsaved')}</p>}
            <button className="btn primary big block" disabled={busy || !dirty} onClick={save}>
              {busy ? t('saving') : t('save')}
            </button>
          </div>
        )
      }
    >
      {error && <ErrorBox code={error} onRetry={load} />}
      {!rows ? (
        !error && <Loading />
      ) : (
        <>
          <section className="card">
            <p>{t('rosterLead')}</p>
            <p className="muted small-text">{t('handicapHint')}</p>
          </section>
          <section className="card form">
            <h2>{t('rosterBulkTitle')}</h2>
            <textarea rows={4} value={bulk} placeholder={t('rosterBulkPlaceholder')} onChange={(e) => setBulk(e.target.value)} />
            <button className="btn block" disabled={!bulk.trim()} onClick={addBulk}>
              {t('rosterBulkAdd')}
            </button>
          </section>
          <section className="card">
            <h2>
              {t('rosterListTitle')}（{rows.length}/{max}）
            </h2>
            {rows.length === 0 && <p className="muted">{t('rosterEmpty')}</p>}
            <ul className="roster-list">
              {rows.map((r, i) => (
                <li key={r.key} className="roster-row">
                  <input
                    aria-label={t('nameCol')}
                    value={r.name}
                    maxLength={30}
                    onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                  <input
                    aria-label={t('handicapCol')}
                    className={parseHandicap(r.hc) === undefined ? 'hc-input invalid' : 'hc-input'}
                    inputMode="decimal"
                    placeholder="HC"
                    value={r.hc}
                    onFocus={() => setHcFocus(i)}
                    onBlur={() => setHcFocus((f) => (f === i ? null : f))}
                    onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, hc: e.target.value } : x)))}
                  />
                  <button className="icon-btn" aria-label={t('checklistRemove')} onClick={() => change(rows.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                  {hcFocus === i && (
                    <HcKeys value={r.hc} onChange={(v) => change(rows.map((x, j) => (j === i ? { ...x, hc: v } : x)))} />
                  )}
                </li>
              ))}
            </ul>
            <button
              className="btn block"
              disabled={rows.length >= max}
              onClick={() => change([...rows, { key: key(), name: '', hc: '' }])}
            >
              {t('rosterAdd')}
            </button>
          </section>
        </>
      )}
    </Page>
  );
}
