import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { checkedDate, dueLabel, dueState, progress, validateItems, type ChecklistData } from '../checklist';
import { ChecklistEditor, ChecklistPrivacyNote, newKey, type DraftItem } from '../ChecklistEditor';
import { ErrorBox, Link, Loading, Page, toast } from '../components';
import GoogleLogin from '../GoogleLogin';
import { errorMessage, t } from '../i18n';

/** コンペの準備チェックリスト（主催者だけ。F-43〜F-50） */
export default function Checklist({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [data, setData] = useState<ChecklistData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DraftItem[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    rpc<ChecklistData>('api_checklist', { p_id: id }).then(setData, (e) => setError(e instanceof ApiError ? e.code : 'unknown'));
  }, [id]);

  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  // 編集中に画面を閉じようとしたら確認する
  useEffect(() => {
    if (!editing) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [editing]);

  async function toggle(itemId: string, checked: boolean) {
    if (!data) return;
    // 押したらすぐ画面に反映し、失敗したら元に戻す
    const before = data;
    setData({
      ...data,
      items: data.items.map((x) => (x.id === itemId ? { ...x, checked_at: checked ? new Date().toISOString() : null } : x)),
    });
    try {
      setData(await rpc<ChecklistData>('api_check_checklist_item', { p_id: id, p_item_id: itemId, p_checked: checked }));
    } catch (e) {
      setData(before);
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    }
  }

  async function enable() {
    setBusy(true);
    try {
      await rpc('api_set_checklist_enabled', { p_id: id, p_on: true });
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!data || !editing) return;
    const bad = validateItems(editing, data.max);
    if (bad) {
      toast(t(bad, { max: data.max }), 'error');
      return;
    }
    setBusy(true);
    try {
      const next = await rpc<ChecklistData>('api_save_checklist', {
        p_id: id,
        p_items: editing.map((x) => ({
          id: x.id ?? null,
          name: x.name.trim(),
          memo: x.memo,
          due_mode: x.due_mode,
          offset_days: x.due_mode === 'offset' ? x.offset_days : null,
          due_date: x.due_mode === 'date' ? x.due_date : null,
          checked: !!x.checked_at,
        })),
      });
      setData(next);
      setEditing(null);
      toast(t('saved'));
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  const back = `/c/${id}/home`;
  if (ready && !session) {
    return (
      <Page help="manual#checklist" title={t('checklistTitle')} back="/my">
        <div className="card center">
          <p>{t('organizerOnly')}</p>
          <GoogleLogin next={`/c/${id}/checklist`} className="btn primary big" />
        </div>
      </Page>
    );
  }
  if (error) {
    return (
      <Page help="manual#checklist" title={t('checklistTitle')} back="/my">
        <ErrorBox code={error} onRetry={error === 'forbidden' || error === 'not_found' ? undefined : load} />
      </Page>
    );
  }
  if (!data) {
    return (
      <Page help="manual#checklist" title={t('checklistTitle')} back={back}>
        <Loading />
      </Page>
    );
  }

  if (!data.enabled) {
    return (
      <Page help="manual#checklist" title={t('checklistTitle')} back={back}>
        <section className="card center">
          <h2>{data.name}</h2>
          <p>{t('checklistOff')}</p>
          <button className="btn primary" disabled={busy} onClick={enable}>
            {t('checklistTurnOn')}
          </button>
        </section>
      </Page>
    );
  }

  if (editing) {
    return (
      <Page help="manual#checklist"
        title={t('checklistEditTitle')}
        back={back}
        footer={
          <div className="sticky-footer row gap">
            <button className="btn" disabled={busy} onClick={() => setEditing(null)}>
              {t('cancel')}
            </button>
            <button className="btn primary grow" disabled={busy} onClick={save}>
              {busy ? t('saving') : t('save')}
            </button>
          </div>
        }
      >
        <section className="card">
          <h2>{data.name}</h2>
          <p className="muted">{t('eventDateIs', { date: data.event_date })}</p>
          <ChecklistPrivacyNote />
        </section>
        <section className="card form">
          <ChecklistEditor items={editing} onChange={setEditing} max={data.max} allowDate />
        </section>
      </Page>
    );
  }

  const p = progress(data.items, data.event_date, data.today);
  return (
    <Page help="manual#checklist" title={t('checklistTitle')} back={back}>
      <section className="card">
        <h2>{data.name}</h2>
        <p className="muted">{t('eventDateIs', { date: data.event_date })}</p>
        <p className={p.overdue > 0 ? 'cl-summary overdue' : 'cl-summary'}>
          {p.total === 0
            ? t('checklistEmpty')
            : p.remaining === 0
              ? t('checklistAllDone')
              : p.overdue > 0
                ? t('checklistRemainingOverdue', { n: p.remaining, m: p.overdue })
                : t('checklistRemaining', { n: p.remaining })}
        </p>
      </section>
      <section className="card">
        <ul className="cl-list">
          {data.items.map((it) => {
            const st = dueState(it, data.event_date, data.today);
            return (
              <li key={it.id} className={`cl-item cl-${st}`}>
                <label className="cl-check">
                  <input type="checkbox" checked={!!it.checked_at} onChange={(e) => toggle(it.id!, e.target.checked)} />
                  <span className="cl-body">
                    <span className="cl-name">{it.name}</span>
                    <span className="cl-meta">
                      {st === 'overdue' && <span className="cl-tag overdue">{t('overdue')}</span>}
                      {st === 'soon' && <span className="cl-tag soon">{t('dueSoon')}</span>}
                      {dueLabel(it, data.event_date)}
                      {it.checked_at && <span className="cl-done-on">・{t('doneOn', { date: checkedDate(it.checked_at) })}</span>}
                    </span>
                    {it.memo && <span className="cl-memo">{it.memo}</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <button
          className="btn block"
          onClick={() => setEditing(data.items.map((x) => ({ ...x, key: newKey() })))}
        >
          {t('checklistEdit')}
        </button>
      </section>
      <section className="card">
        <ChecklistPrivacyNote />
        <p className="muted small-text">
          {t('checklistTemplateHint')} <Link href="/my/checklist">{t('checklistTemplateTitle')}</Link>
        </p>
      </section>
    </Page>
  );
}
