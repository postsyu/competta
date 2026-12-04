import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { computeResults, presentationOrder, resultsText, type Results, type ScoreRow } from '../awards';
import { AwardCard, ResultsView } from '../AwardsView';
import { copyText, ErrorBox, Link, Loading, Page, toast } from '../components';
import GoogleLogin from '../GoogleLogin';
import { t } from '../i18n';
import { formatDate, normalizeBody } from '../stats';
import type { CompeState } from '../types';

/** 表彰式（主催者だけ。結果の一覧、めくり発表、LINE用の文章、画像で保存。4.11） */
export default function Awards({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [state, setState] = useState<CompeState | null>(null);
  const [scores, setScores] = useState<ScoreRow[] | null>(null);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([
      rpc<CompeState>('api_competition_state', { p_id: id }).then(normalizeBody),
      rpc<{ published: boolean; members: ScoreRow[] }>('api_scores', { p_id: id }),
    ]).then(
      ([s, sc]) => {
        setState(s);
        setScores(sc.members);
        setPublished(sc.published);
      },
      (e) => setError(e instanceof ApiError ? e.code : 'unknown'),
    );
  }, [id]);
  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  const results = useMemo(() => (state && scores ? computeResults(state, scores) : null), [state, scores]);

  if (ready && !session) {
    return (
      <Page help="manual#scoring" title={t('awardsPageTitle')} back="/my">
        <div className="card center">
          <p>{t('organizerOnly')}</p>
          <GoogleLogin next={`/c/${id}/awards`} className="btn primary big" />
        </div>
      </Page>
    );
  }
  if (error) {
    return (
      <Page help="manual#scoring" title={t('awardsPageTitle')} back="/my">
        <ErrorBox code={error} onRetry={error === 'forbidden' || error === 'not_found' ? undefined : load} />
      </Page>
    );
  }
  if (!state || !results) {
    return (
      <Page help="manual#scoring" title={t('awardsPageTitle')} back={`/c/${id}/home`}>
        <Loading />
      </Page>
    );
  }
  const date = formatDate(state.compe.event_date);
  return (
    <Page help="manual#scoring" title={t('awardsPageTitle')} back={`/c/${id}/home`}>
      <section className="card">
        <h2>{state.compe.name}</h2>
        <p className="muted">{date}</p>
        <p className={published ? 'pub-state on' : 'pub-state'}>{published ? t('resultsPublished') : t('resultsNotPublished')}</p>
        {results.pending.length > 0 && (
          <p className="notice small-text">{t('scoresPending', { names: results.pending.map((p) => p.name).join('、') })}</p>
        )}
        <button className="btn primary big block" disabled={presentationOrder(results).length === 0} onClick={() => setShow(true)}>
          🎉 {t('presentStart')}
        </button>
        <div className="row gap wrap">
          <button className="btn grow" onClick={() => copyText(resultsText(state.compe.name, date, results)).then(() => toast(t('copied')))}>
            {t('copyForLine')}
          </button>
          <button className="btn grow" onClick={() => saveImage(state.compe.name, date, results)}>
            {t('saveImage')}
          </button>
        </div>
        <p className="muted small-text">
          <Link href={`/c/${id}/scores`}>{t('backToScores')}</Link>
        </p>
      </section>
      <ResultsView r={results} />
      {show && <Presentation results={results} onClose={() => setShow(false)} />}
    </Page>
  );
}

/** めくり発表：下位から1つずつ。タップで「賞の名前 → 受賞者」の順に出す */
function Presentation({ results, onClose }: { results: Results; onClose: () => void }) {
  const order = useMemo(() => presentationOrder(results), [results]);
  const [step, setStep] = useState(0); // 偶数：賞の名前だけ、奇数：受賞者も
  const i = Math.floor(step / 2);
  const revealed = step % 2 === 1;
  const a = order[i];
  const last = step >= order.length * 2 - 1;
  return (
    <div className="present" role="dialog" aria-label={t('presentStart')}>
      <div className="present-top">
        <span>
          {i + 1} / {order.length}
        </span>
        <button className="btn small" onClick={onClose}>
          {t('close')}
        </button>
      </div>
      <button className="present-body" onClick={() => !last && setStep(step + 1)} aria-label={t('presentNext')}>
        {revealed ? (
          <AwardCard a={a} big />
        ) : (
          <div className="award award-big">
            <div className="award-title">{a.title}</div>
            <div className="present-tap">{t('presentTap')}</div>
          </div>
        )}
      </button>
      <div className="present-nav">
        <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>
          ‹ {t('presentPrev')}
        </button>
        <button className="btn primary" disabled={last} onClick={() => setStep(step + 1)}>
          {t('presentNext')} ›
        </button>
      </div>
    </div>
  );
}

/** 結果を1枚の画像にして保存（スマホは共有メニュー、PCはダウンロード） */
async function saveImage(name: string, date: string, r: Results) {
  const W = 1080;
  const pad = 56;
  type Line = { text: string; size: number; bold?: boolean; color?: string; gap?: number };
  const lines: Line[] = [
    { text: name, size: 52, bold: true },
    { text: `${date}　表彰式の結果`, size: 32, color: '#56635d', gap: 28 },
  ];
  for (const a of r.awards) {
    lines.push({ text: a.title, size: 30, bold: true, color: '#1f6b46', gap: 8 });
    for (const w of a.winners) lines.push({ text: `${w.name}　${w.detail}${w.dup ? '（重複）' : ''}`, size: 34 });
  }
  if (r.penalties.length) {
    lines.push({ text: '罰ゲーム', size: 30, bold: true, color: '#1f6b46', gap: 20 });
    for (const a of r.penalties) lines.push({ text: `${a.title}：${a.winners.map((w) => `${w.name}（${w.detail}）`).join('、')}`, size: 30 });
  }
  if (r.net.length) {
    lines.push({ text: 'NET順位', size: 30, bold: true, color: '#1f6b46', gap: 20 });
    for (const x of r.net) lines.push({ text: `${x.rank}位　${x.name}　NET ${x.net.toFixed(1)}（${x.gross}）`, size: 30 });
  }
  lines.push({ text: 'Competta で集計　golfcompetta.com', size: 26, color: '#56635d', gap: 28 });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const font = (l: Line) => `${l.bold ? 'bold ' : ''}${l.size}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
  // 長い行は折り返す
  const wrapped: Line[] = [];
  for (const l of lines) {
    ctx.font = font(l);
    let cur = '';
    for (const ch of [...l.text]) {
      if (ctx.measureText(cur + ch).width > W - pad * 2) {
        wrapped.push({ ...l, text: cur, gap: 0 });
        cur = ch;
      } else cur += ch;
    }
    wrapped.push({ ...l, text: cur });
  }
  const H = pad * 2 + wrapped.reduce((s, l) => s + l.size * 1.5 + (l.gap ?? 0), 0);
  canvas.width = W;
  canvas.height = Math.ceil(H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1f6b46';
  ctx.fillRect(0, 0, W, 16);
  let y = pad;
  for (const l of wrapped) {
    y += (l.gap ?? 0) + l.size * 1.2;
    ctx.font = font(l);
    ctx.fillStyle = l.color ?? '#1d2622';
    ctx.fillText(l.text, pad, y);
    y += l.size * 0.3;
  }
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], `competta-${date.replace(/[^\d]/g, '')}.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch {
      /* 共有をやめたときはダウンロードにしない */
      return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
