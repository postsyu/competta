import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRIVACY, TERMS, type LegalSection } from './src/legal';

const SITE = 'https://golfcompetta.com';

/**
 * Google AdSense（要件定義書 9章）。VITE_ADSENSE_CLIENT（ca-pub-...）が設定されているときだけ、
 *  - index.html の <head> に AdSense のアカウント確認用の meta タグを入れる（審査で使う）
 *  - /ads.txt を出力する
 * 設定されていなければ何もしない（開発環境・審査前）
 */
function adsense(client: string): Plugin {
  const valid = /^ca-pub-\d{10,20}$/.test(client);
  return {
    name: 'competta-adsense',
    transformIndexHtml(html) {
      if (!valid) return html;
      return html.replace('</head>', `    <meta name="google-adsense-account" content="${client}" />\n  </head>`);
    },
    generateBundle() {
      if (!valid) return;
      this.emitFile({
        type: 'asset',
        fileName: 'ads.txt',
        source: `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`,
      });
    },
  };
}

/**
 * 検索エンジン向け（Search Console「重複しています。ユーザーにより、正規ページとして選択されていません」の対策）
 *  - index.html に正規URL（https://golfcompetta.com/）を入れる。/register など、HTML を共有するほかの画面はトップの重複として扱われる
 *  - /terms と /privacy は、本文を書き出した terms.html・privacy.html を作り、それぞれ自分の正規URL・タイトル・説明を持たせる
 *    （JavaScript を動かす前から中身が違うページとして読まれる。表示は今までどおり React が置き換える）
 */
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function legalHtml(doc: { title: string; updated: string; intro: string; sections: LegalSection[] }): string {
  const body = (lines: string[]) => {
    const out: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (list.length) out.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`);
      list = [];
    };
    for (const l of lines) {
      if (l.startsWith('・')) list.push(l.slice(1));
      else {
        flush();
        out.push(`<p>${esc(l)}</p>`);
      }
    }
    flush();
    return out.join('');
  };
  return (
    `<main><h1>${esc(doc.title)}</h1><p>${esc(doc.updated)}</p><p>${esc(doc.intro)}</p>` +
    doc.sections.map((s) => `<section><h2>${esc(s.title)}</h2>${body(s.body)}</section>`).join('') +
    `<p><a href="/">Competta トップへ</a></p></main>`
  );
}

function seoPages(): Plugin {
  let outDir = 'dist';
  return {
    name: 'competta-seo-pages',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml(html) {
      return html.replace('</head>', `    <link rel="canonical" href="${SITE}/" />\n  </head>`);
    },
    writeBundle() {
      const index = readFileSync(join(outDir, 'index.html'), 'utf8');
      for (const [file, path, doc] of [
        ['terms.html', '/terms', TERMS],
        ['privacy.html', '/privacy', PRIVACY],
      ] as const) {
        const title = `${doc.title}｜Competta`;
        const desc = `ゴルフコンペの記録サービス Competta（コンペッタ）の${doc.title}です。`;
        const html = index
          .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
          .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(desc)}" />`)
          .replace(`<link rel="canonical" href="${SITE}/" />`, `<link rel="canonical" href="${SITE}${path}" />`)
          .replace('<div id="root"></div>', `<div id="root">${legalHtml(doc)}</div>`);
        if (!html.includes(`${SITE}${path}"`) || !html.includes(doc.sections[0].title)) {
          throw new Error(`${file} を作れませんでした`);
        }
        writeFileSync(join(outDir, file), html);
      }
    },
  };
}

// Cloudflare（Workers の静的ファイル配信）で独自ドメインの直下（https://golfcompetta.com/）に公開する
export default defineConfig(({ mode, isSsrBuild }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    // scripts/prerender.mjs の書き出し用ビルド（SSR）では、HTML を扱うプラグインは使わない
    plugins: isSsrBuild ? [react()] : [react(), adsense((env.VITE_ADSENSE_CLIENT ?? '').trim()), seoPages()],
    base: '/',
    server: { port: 5173, strictPort: true },
  };
});
