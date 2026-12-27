import { renderToString } from 'react-dom/server';
import { t } from './i18n';
import About from './pages/About';
import Demo from './pages/Demo';
import Top from './pages/Top';

// ビルド時に HTML へ書き出すページ（scripts/prerender.mjs が使う。ブラウザには配らない）
export const pages = [
  { file: 'index.html', path: '/', title: t('topDocTitle'), description: null, html: () => renderToString(<Top />) },
  {
    file: 'demo.html',
    path: '/demo',
    title: t('demoDocTitle'),
    description:
      'ゴルフコンペの罰ゲーム・ニアピン・オリンピックの入力、ダッシュボード、表彰式のめくり発表を、登録なしで試せるサンプルページです。',
    html: () => renderToString(<Demo />),
  },
  {
    file: 'about.html',
    path: '/about',
    title: t('aboutDocTitle'),
    description: 'ゴルフコンペの記録サービス Competta（コンペッタ）を作ったきっかけ、大切にしていること、運営者とお問い合わせ先。',
    html: () => renderToString(<About />),
  },
];
