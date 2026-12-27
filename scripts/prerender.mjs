// トップとサンプルページの本文を HTML に書き出す（npm run build の最後に動く）。
//  - index.html … トップ（本文入り）
//  - demo.html  … サンプルページ（本文入り、/demo）
//  - app.html   … 本文が空の HTML。ログイン後の画面などは public/_redirects でこれに割り当てる
// 表示は今までどおり、読み込み後に React が置き換える
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const SITE = 'https://golfcompetta.com';
const OUT = 'dist';
const TMP = 'node_modules/.prerender';
const ROOT = '<div id="root"></div>';

// 書き出しでは通信しない。ログインボタンは形だけの値を渡し、空の枠として書き出す（「未設定」の案内を HTML に残さない）
process.env.VITE_SUPABASE_URL = '';
process.env.VITE_SUPABASE_ANON_KEY = '';
process.env.VITE_GOOGLE_CLIENT_ID = '0-prerender.apps.googleusercontent.com';
await build({ logLevel: 'warn', build: { ssr: 'src/prerender.tsx', outDir: TMP, emptyOutDir: true, copyPublicDir: false } });
const { pages } = await import(pathToFileURL(resolve(TMP, 'prerender.js')).href);

const esc = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 1か所だけ置き換える。見つからなければビルドを止める */
function replaceOnce(html, from, to) {
  const hit = typeof from === 'string' ? html.includes(from) : from.test(html);
  if (!hit) throw new Error(`書き出しに失敗：${from} が見つかりません`);
  return html.replace(from, () => to);
}

const shell = readFileSync(join(OUT, 'index.html'), 'utf8');
const canonical = `<link rel="canonical" href="${SITE}/" />`;
writeFileSync(join(OUT, 'app.html'), replaceOnce(shell, canonical, '<meta name="robots" content="noindex" />'));
for (const p of pages) {
  let html = replaceOnce(shell, ROOT, `<div id="root">${p.html()}</div>`);
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`);
  html = replaceOnce(html, canonical, `<link rel="canonical" href="${SITE}${p.path}" />`);
  if (p.description) html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(p.description)}" />`);
  writeFileSync(join(OUT, p.file), html);
}
rmSync(TMP, { recursive: true, force: true });
console.log(`書き出し：${pages.map((p) => p.file).join('、')}、app.html`);
