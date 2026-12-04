import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { validateItems, type TemplateItem } from '../checklist';
import { ChecklistEditor, ChecklistPrivacyNote, newKey, type DraftItem } from '../ChecklistEditor';
import { ErrorBox, Loading, Page, toast } from '../components';
import GoogleLogin from '../GoogleLogin';
import { errorMessage, t } from '../i18n';
import { navigate } from '../router';

interface TemplateData {
  items: TemplateItem[];
  saved: boolean;
  defaults: TemplateItem[];
  max: number;
}

const toDraft = (items: TemplateItem[]): DraftItem[] =>
  items.map((x) => ({
    key: newKey(),
    name: x.name,
    memo: x.memo ?? '',
    due_mode: x.offset_days === null ? 'none' : 'offset',
    offset_days: x.offset_days,
    due_date: null,
  }));

/** 準備チェックリストの基本設定（主催者ごと。F-42） */
export default function ChecklistTemplate() {
  const { session, ready } = useSession();
  const [data, setData] = useState<TemplateData | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    rpc<TemplateData>('api_checklist_template').then(
      (d) => {
        setData(d);
        setItems(toDraft(d.items));
        setDirty(false);
      },
      (e) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        if (code === 'not_registered') navigate('/register?next=/my/checklist', { replace: true });
        else setError(code);
      },
    );
  }, []);

  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  async function save() {
    if (!data) return;
    const bad = validateItems(items, data.max);
    if (bad) {
      toast(t(bad, { max: data.max }), 'error');
      return;
    }
    setBusy(true);
    try {
      await rpc('api_save_checklist_template', {
        p_items: items.map((x) => ({
          name: x.name.trim(),
          memo: x.memo,
          offset_days: x.due_mode === 'offset' ? x.offset_days : null,
        })),
      });
      toast(t('saved'));
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!window.confirm(t('checklistResetConfirm'))) return;
    setBusy(true);
    try {
      await rpc('api_reset_checklist_template');
      toast(t('checklistResetDone'));
      load();
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (ready && !session) {
    return (
      <Page help="manual#checklist" title={t('checklistTemplateTitle')} back="/my">
        <div className="card center">
          <GoogleLogin next="/my/checklist" className="btn primary big" />
        </div>
      </Page>
    );
  }

  return (
    <Page help="manual#checklist"
      title={t('checklistTemplateTitle')}
      back="/my"
      footer={
        data && (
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
      {!data ? (
        !error && <Loading />
      ) : (
        <>
          <section className="card">
            <p>{t('checklistTemplateLead')}</p>
            <ChecklistPrivacyNote />
          </section>
          <section className="card form">
            <ChecklistEditor
              items={items}
              max={data.max}
              allowDate={false}
              onChange={(next) => {
                setItems(next);
                setDirty(true);
              }}
            />
          </section>
          <section className="card">
            <button className="btn block" disabled={busy} onClick={reset}>
              {t('checklistReset')}
            </button>
          </section>
        </>
      )}
    </Page>
  );
}
