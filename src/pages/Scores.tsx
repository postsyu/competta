import { Fragment, useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Link, Loading, Page, Switch, toast } from '../components';
import GoogleLogin from '../GoogleLogin';
import { errorMessage, t } from '../i18n';
import { handicapText, parseHandicap } from '../roster';
import { HcKeys } from '../HcKeys';
import { formatDate } from '../stats';

interface ScoreMember {
  member_id: string;
  name: string;
  group: number | null;
  handicap: number | null;
  front: number | null;
  back: number | null;
  withdrawn: boolean;
}
interface ScoresData {
  id: string;
  name: string;
  event_date: string;
  enabled: boolean;
  published: boolean;
  tobi: number[];
  members: ScoreMember[];
}
interface Row {
  member_id: string;
  name: string;
  group: number | null;
  hc: string;
  front: string;
  back: string;
  withdrawn: boolean;
  removed: boolean; // 保存のときに参加者から削除する
}
interface MyCompe {
  id: string;
  name: string;
  event_date: string;
}

const toRows = (d: ScoresData): Row[] =>
  d.members.map((m) => ({
    member_id: m.member_id,
    name: m.name,
    group: m.group,
    hc: handicapText(m.handicap),
    front: m.front?.toString() ?? '',
    back: m.back?.toString() ?? '',
    withdrawn: m.withdrawn,
    removed: false,
  }));

const scoreOf = (s: string): number | null | undefined => {
  const v = s.trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!v) return null;
  if (!/^\d{1,2}$/.test(v) || Number(v) < 1) return undefined;
  return Number(v);
};

/** ラウンド後の結果の入力（主催者だけ。4.11） */
export default function Scores({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [data, setData] = useState<ScoresData | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [hcFocus, setHcFocus] = useState<number | null>(null);
  const [tobi, setTobi] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compes, setCompes] = useState<MyCompe[]>([]);
  const [source, setSource] = useState('roster');

  const load = useCallback(() => {
    setError(null);
    rpc<ScoresData>('api_scores', { p_id: id }).then(
      (d) => {
        setData(d);
        setRows(toRows(d));
        setTobi(d.tobi.join(', '));
        setDirty(false);
      },
      (e) => setError(e instanceof ApiError ? e.code : 'unknown'),
    );
    rpc<{ competitions: MyCompe[] }>('api_my_competitions').then(
      (d) => setCompes(d.competitions.filter((c) => c.id !== id)),
      () => setCompes([]),
    );
  }, [id]);
  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [dirty]);

  const set = (i: number, p: Partial<Row>) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
    setDirty(true);
  };

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const out: { member_id: string; handicap: number | null; front: number | null; back: number | null; withdrawn: boolean }[] = [];
    const removed = rows.filter((r) => r.removed);
    for (const r of rows.filter((x) => !x.removed)) {
      const h = parseHandicap(r.hc);
      const f = scoreOf(r.front);
      const b = scoreOf(r.back);
      if (h === undefined) return toast(t('handicapInvalid', { name: r.name }), 'error');
      if (f === undefined || b === undefined) return toast(t('scoreInvalid', { name: r.name }), 'error');
      out.push({ member_id: r.member_id, handicap: h, front: f, back: b, withdrawn: r.withdrawn });
    }
    const tobiList = tobi
      .split(/[,、\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map(Number);
    if (tobiList.some((n) => !Number.isInteger(n) || n < 2 || n > 100) || tobiList.length > 20) {
      return toast(t('tobiInvalid'), 'error');
    }
    if (removed.length && !window.confirm(t('removeMembersConfirm', { names: removed.map((r) => r.name).join('、') }))) return;
    await run(
      () => rpc('api_save_scores', { p_id: id, p_rows: out, p_tobi: tobiList, p_remove: removed.map((r) => r.member_id) }),
      t('saved'),
    );
  }

  async function copy() {
    if (dirty && !window.confirm(t('copyDiscardConfirm'))) return;
    if (!window.confirm(t('copyHandicapConfirm'))) return;
    setBusy(true);
    try {
      const r = await rpc<{ added: number; updated: number }>('api_copy_handicaps', { p_id: id, p_source: source });
      toast(t('copyHandicapDone', { added: r.added, updated: r.updated }));
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toRoster() {
    if (dirty) return toast(t('saveFirst'), 'error');
    if (!window.confirm(t('rosterWriteConfirm'))) return;
    setBusy(true);
    try {
      const r = await rpc<{ added: number; updated: number }>('api_roster_from_compe', { p_id: id });
      toast(t('rosterWriteDone', { added: r.added, updated: r.updated }));
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  const back = `/c/${id}/home`;
  if (ready && !session) {
    return (
      <Page help="manual#scoring" title={t('scoresTitle')} back="/my">
        <div className="card center">
          <p>{t('organizerOnly')}</p>
          <GoogleLogin next={`/c/${id}/scores`} className="btn primary big" />
        </div>
      </Page>
    );
  }
  if (error) {
    return (
      <Page help="manual#scoring" title={t('scoresTitle')} back="/my">
        <ErrorBox code={error} onRetry={error === 'forbidden' || error === 'not_found' ? undefined : load} />
      </Page>
    );
  }
  if (!data) {
    return (
      <Page help="manual#scoring" title={t('scoresTitle')} back={back}>
        <Loading />
      </Page>
    );
  }
  if (!data.enabled) {
    return (
      <Page help="manual#scoring" title={t('scoresTitle')} back={back}>
        <section className="card center">
          <h2>{data.name}</h2>
          <p>{t('scoringOff')}</p>
          <button className="btn primary" disabled={busy} onClick={() => run(() => rpc('api_set_scoring', { p_id: id, p_on: true }))}>
            {t('scoringTurnOn')}
          </button>
        </section>
      </Page>
    );
  }

  return (
    <Page help="manual#scoring"
      title={t('scoresTitle')}
      back={back}
      footer={
        <div className="sticky-footer">
          {dirty && <p className="hint center-text">{t('unsaved')}</p>}
          <button className="btn primary big block" disabled={busy || !dirty} onClick={save}>
            {busy ? t('saving') : t('save')}
          </button>
        </div>
      }
    >
      <section className="card">
        <h2>{data.name}</h2>
        <p className="muted">{formatDate(data.event_date)}</p>
        <p className="small-text">{t('scoresLead')}</p>
        <Link href={`/c/${id}/awards`} className="btn primary block">
          🏆 {t('openAwards')}
        </Link>
      </section>

      <section className="card">
        <h2>{t('publishTitle')}</h2>
        <fieldset disabled={busy || dirty} className="plain-fieldset">
          <Switch
            label={t('publishResults')}
            on={data.published}
            onChange={(on) => run(() => rpc('api_publish_results', { p_id: id, p_on: on }), t(on ? 'publishedDone' : 'unpublishedDone'))}
          />
        </fieldset>
        <p className="hint">{dirty ? t('saveFirst') : t('publishHint')}</p>
      </section>

      <section className="card form">
        <h2>{t('copyHandicapTitle')}</h2>
        <p className="hint">{t('copyHandicapLead')}</p>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label={t('copyHandicapTitle')}>
          <option value="roster">{t('copyFromRoster')}</option>
          {compes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.event_date} {c.name}
            </option>
          ))}
        </select>
        <button className="btn block" disabled={busy} onClick={copy}>
          {t('copyHandicapRun')}
        </button>
        <p className="muted small-text">
          <Link href="/my/roster">{t('rosterLink')}</Link>
        </p>
      </section>

      <section className="card">
        <h2>{t('scoreInputTitle')}</h2>
        <p className="hint">{t('handicapHint')}</p>
        {rows.length === 0 && <p className="muted">{t('scoresNoMembers')}</p>}
        <div className="score-grid">
          <div className="score-head">
            <span>{t('nameCol')}</span>
            <span>HC</span>
            <span>{t('frontCol')}</span>
            <span>{t('backCol')}</span>
            <span>{t('withdrawnCol')}</span>
          </div>
          {rows.map((r, i) => {
            const bad = parseHandicap(r.hc) === undefined;
            return (
              <Fragment key={r.member_id}>
              {r.removed ? (
                <div className="score-row removed">
                  <span className="score-name">
                    {r.group !== null && <small className="muted">{r.group}組 </small>}
                    <s>{r.name}</s>
                  </span>
                  <span className="removed-note">
                    {t('removeMemberPending')}
                    <button type="button" className="link-btn" onClick={() => set(i, { removed: false })}>
                      {t('undo')}
                    </button>
                  </span>
                </div>
              ) : (
              <div className={r.withdrawn ? 'score-row withdrawn' : 'score-row'}>
                <span className="score-name">
                  <button
                    type="button"
                    className="row-del"
                    aria-label={t('removeMemberLabel', { name: r.name })}
                    onClick={() => set(i, { removed: true })}
                  >
                    ✕
                  </button>
                  {r.group !== null && <small className="muted">{r.group}組 </small>}
                  {r.name}
                </span>
                <input
                  aria-label={`${r.name} ${t('handicapCol')}`}
                  className={bad ? 'invalid' : ''}
                  inputMode="decimal"
                  value={r.hc}
                  onFocus={() => setHcFocus(i)}
                  onBlur={() => setHcFocus((f) => (f === i ? null : f))}
                  onChange={(e) => set(i, { hc: e.target.value })}
                />
                <input
                  aria-label={`${r.name} ${t('frontCol')}`}
                  className={scoreOf(r.front) === undefined ? 'invalid' : ''}
                  inputMode="numeric"
                  value={r.front}
                  onChange={(e) => set(i, { front: e.target.value })}
                />
                <input
                  aria-label={`${r.name} ${t('backCol')}`}
                  className={scoreOf(r.back) === undefined ? 'invalid' : ''}
                  inputMode="numeric"
                  value={r.back}
                  onChange={(e) => set(i, { back: e.target.value })}
                />
                <input
                  type="checkbox"
                  aria-label={`${r.name} ${t('withdrawnCol')}`}
                  checked={r.withdrawn}
                  onChange={(e) => set(i, { withdrawn: e.target.checked })}
                />
              </div>
              )}
              {!r.removed && hcFocus === i && <HcKeys value={r.hc} onChange={(v) => set(i, { hc: v })} />}
              </Fragment>
            );
          })}
        </div>
      </section>

      <section className="card form">
        <h2>{t('tobiTitle')}</h2>
        <label>
          {t('tobiLabel')}
          <input value={tobi} inputMode="numeric" placeholder="5, 10, 15" onChange={(e) => (setTobi(e.target.value), setDirty(true))} />
        </label>
        <p className="hint">{t('tobiHint')}</p>
      </section>

      <section className="card">
        <h2>{t('rosterWriteTitle')}</h2>
        <p className="hint">{t('rosterWriteLead')}</p>
        <button className="btn block" disabled={busy} onClick={toRoster}>
          {t('rosterWriteRun')}
        </button>
      </section>
    </Page>
  );
}
