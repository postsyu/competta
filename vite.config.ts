import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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

// Cloudflare（Workers の静的ファイル配信）で独自ドメインの直下（https://golfcompetta.com/）に公開する
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react(), adsense((env.VITE_ADSENSE_CLIENT ?? '').trim())],
    base: '/',
    server: { port: 5173, strictPort: true },
  };
});
