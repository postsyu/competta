import { useEffect, useState, type MouseEvent } from 'react';

/**
 * パス方式のルーティング（例：/c/xxxx）。
 * アプリの画面のパスは public/_redirects で app.html に割り当てている（再読み込みしても開ける）。
 * 画面のパスを増やすときは _redirects にも足すこと。それ以外の存在しないパスは 404.html になる
 */
const EVENT = 'competta-route';

export function useRoute(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener('popstate', on);
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener(EVENT, on);
    };
  }, []);
  return path;
}

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, '', path);
  else if (location.pathname + location.search !== path) history.pushState(null, '', path);
  window.dispatchEvent(new Event(EVENT));
  // 「#members」のような移動先があれば、その画面で読み込みのあとに移る（scrollToHash）
  if (!path.includes('#')) window.scrollTo(0, 0);
}

/** 読み込みが終わったら、URL の「#名前」の場所（id="sec-名前"）まで移る */
export function scrollToHash() {
  const h = location.hash.slice(1);
  if (!h) return;
  setTimeout(() => document.getElementById(`sec-${h}`)?.scrollIntoView({ block: 'start' }), 50);
}

/** <a href> をアプリ内の移動にする（新しいタブで開く操作などはそのまま） */
export function onLinkClick(e: MouseEvent<HTMLAnchorElement>) {
  const a = e.currentTarget;
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.target || a.origin !== location.origin || a.pathname.startsWith('/help/')) return;
  e.preventDefault();
  navigate(a.pathname + a.search + a.hash);
}

/** "/c/:id" のようなパターンに一致したらパラメータを返す */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/');
  const a = path.replace(/\/+$/, '').split('/');
  if (pattern === '/' && (path === '/' || path === '')) return {};
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}
