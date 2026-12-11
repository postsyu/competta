import { t } from './i18n';
import { addDot, togglePlus } from './roster';

/**
 * ハンデの入力補助（iPhone の数字キーボードには「+」がなく、小数点が出ないこともあるため）
 * ハンデの欄を選んでいる間だけ、その行の下に「＋（プラスハンデ）」「．（小数点）」のボタンを出す。
 * ボタンを押しても入力欄から外れないように、pointerdown の既定の動作を止める。
 */
export function HcKeys({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const plus = /^[+＋]/.test(value.trim());
  return (
    <div className="hc-keys">
      <button type="button" className={plus ? 'on' : ''} aria-pressed={plus} onPointerDown={keep} onMouseDown={keep} onClick={() => onChange(togglePlus(value))}>
        {t('hcPlusKey')}
      </button>
      <button type="button" onPointerDown={keep} onMouseDown={keep} onClick={() => onChange(addDot(value))}>
        {t('hcDotKey')}
      </button>
    </div>
  );
}
