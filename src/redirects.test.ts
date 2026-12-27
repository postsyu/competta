import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// 存在しない URL は 404 になるので、App.tsx の画面はすべて _redirects か書き出した HTML で開けること
it('App.tsx のすべての画面のパスが公開設定にある', () => {
  const rules = readFileSync('public/_redirects', 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('/'))
    .map((l) => l.split(/\s+/)[0]);
  const html = ['/', '/demo', '/about', '/terms', '/privacy']; // ビルドで HTML ができるページ
  const paths = [...readFileSync('src/App.tsx', 'utf8').matchAll(/match\('([^']+)'/g)].map((m) => m[1]);
  expect(paths.length).toBeGreaterThan(10);
  const ok = (p: string) => html.includes(p) || rules.some((r) => (r.endsWith('/*') ? p.startsWith(r.slice(0, -1)) : r === p));
  expect(paths.filter((p) => !ok(p))).toEqual([]);
});
