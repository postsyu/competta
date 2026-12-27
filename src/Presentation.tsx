import { useMemo, useState } from 'react';
import { presentationOrder, type Results } from './awards';
import { AwardCard } from './AwardsView';
import { t } from './i18n';

/** めくり発表：下位から1つずつ。タップで「賞の名前 → 受賞者」の順に出す */
export default function Presentation({ results, onClose }: { results: Results; onClose: () => void }) {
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
