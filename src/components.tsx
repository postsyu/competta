import { useEffect, useState, type ReactNode } from 'react';
import { errorMessage, t } from './i18n';
import { onLinkClick } from './router';

/** アプリ内のリンク（画面を読み直さずに移動する） */
export function Link({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} className={className} onClick={onLinkClick}>
      {children}
    </a>
  );
}

export function Page({
  title,
  back,
  right,
  help,
  children,
  footer,
}: {
  title: string;
  back?: string;
  right?: ReactNode;
  /** ヘルプの該当する説明（例：'manual#scoring'）。右上に「？」を出す */
  help?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="page">
      <header className="appbar">
        {back ? (
          <Link href={back} className="icon-btn appbar-back">
            ‹
          </Link>
        ) : (
          <span className="appbar-logo">⛳</span>
        )}
        <h1 className="appbar-title">{title}</h1>
        <div className="appbar-right">
          {right}
          {help && (
            <a
              href={`/help/${help}`}
              target="_blank"
              rel="noopener"
              className="icon-btn appbar-help"
              aria-label={t('helpLink')}
              title={t('helpLink')}
            >
              ？
            </a>
          )}
        </div>
      </header>
      <main className="content">{children}</main>
      <Footer />
      {footer}
      <ToastHost />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <a href="/help/">{t('quickGuide')}</a>
      <Link href="/about">{t('aboutLink')}</Link>
      <Link href="/terms">{t('terms')}</Link>
      <Link href="/privacy">{t('privacy')}</Link>
    </footer>
  );
}

export function Loading() {
  return <p className="center muted">{t('loading')}</p>;
}

export function ErrorBox({ code, onRetry }: { code: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <span>{errorMessage(code)}</span>
      {onRetry && (
        <button className="btn small" onClick={onRetry}>
          ↻
        </button>
      )}
    </div>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-ui" aria-hidden="true" />
    </label>
  );
}

// ---- トースト（画面下に一瞬出るお知らせ） ----------------------------------
const TOAST_EVENT = 'competta-toast';

export function toast(message: string, kind: 'info' | 'error' = 'info') {
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message, kind } }));
}

function ToastHost() {
  const [msg, setMsg] = useState<{ message: string; kind: string } | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const on = (e: Event) => {
      setMsg((e as CustomEvent).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMsg(null), 3000);
    };
    window.addEventListener(TOAST_EVENT, on);
    return () => {
      window.removeEventListener(TOAST_EVENT, on);
      window.clearTimeout(timer);
    };
  }, []);
  if (!msg) return null;
  return (
    <div className={`toast toast-${msg.kind}`} role="status">
      {msg.message}
    </div>
  );
}

/** クリップボードにコピー（使えない環境では選択用の入力欄で代用） */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('copied'));
  } catch {
    window.prompt(t('copyManually'), text);
  }
}
