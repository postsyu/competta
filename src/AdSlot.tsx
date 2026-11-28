import { useEffect, useRef } from 'react';

/**
 * 広告枠（Google AdSense の手動の広告ユニット。要件定義書 9章）
 *  - VITE_ADSENSE_CLIENT・VITE_ADSENSE_SLOT が設定されていないときは何も表示しない（審査前・本番以外）
 *  - 開発環境では配置確認用の灰色の箱を表示する（AD-6）
 *  - 画面を開いたときに1回だけ読み込む。ダッシュボードの自動更新では読み直さない（AD-2）
 *  - 高さを確保して、読み込み後に本文がずれないようにする（AD-3）
 *  - 入力画面・参加画面・設定画面には置かない（AD-1、9.2）
 */
const CLIENT = (import.meta.env.VITE_ADSENSE_CLIENT ?? '').trim();
const SLOT = (import.meta.env.VITE_ADSENSE_SLOT ?? '').trim();
const ENABLED = /^ca-pub-\d{10,20}$/.test(CLIENT) && /^\d{6,20}$/.test(SLOT);

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

let scriptAdded = false;
function loadScript() {
  if (scriptAdded) return;
  scriptAdded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CLIENT)}`;
  document.head.appendChild(s);
}

export default function AdSlot() {
  const ref = useRef<HTMLModElement>(null);
  const pushed = useRef(false);

  useEffect(() => {
    if (!ENABLED || pushed.current || !ref.current) return;
    pushed.current = true;
    loadScript();
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* 広告の読み込みに失敗しても画面には影響させない */
    }
  }, []);

  if (!ENABLED) {
    if (!import.meta.env.DEV) return null;
    return (
      <aside className="ad-slot ad-placeholder" aria-hidden="true">
        広告枠（開発環境のみ表示）
      </aside>
    );
  }
  return (
    <aside className="ad-slot" aria-label="広告">
      <span className="ad-label">広告</span>
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={CLIENT}
        data-ad-slot={SLOT}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
