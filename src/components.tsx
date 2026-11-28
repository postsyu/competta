import type { ReactNode } from 'react';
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

export function Page({ title, back, right, children }: { title: string; back?: string; right?: ReactNode; children: ReactNode }) {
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
        <div className="appbar-right">{right}</div>
      </header>
      <main className="content">{children}</main>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <a href="/help/quick.html">{t('quickGuide')}</a>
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
    <div className="error-box">
      <span>{errorMessage(code)}</span>
      {onRetry && (
        <button className="btn small" onClick={onRetry}>
          もう一度
        </button>
      )}
    </div>
  );
}
