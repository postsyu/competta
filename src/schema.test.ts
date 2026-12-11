import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 本番（Supabase）は API からの呼び出しで、WHERE のない DELETE・UPDATE を拒否する（pg-safeupdate）。
// 手元のテスト用データベースでは再現しないので、schema.sql を読んで確かめる
describe('schema.sql', () => {
  it('DELETE・UPDATE にはすべて WHERE がある（ON CONFLICT DO UPDATE は除く）', () => {
    const sql = readFileSync('supabase/schema.sql', 'utf8').replace(/--[^\n]*/g, '');
    const bad: string[] = [];
    for (const m of sql.matchAll(/\b(delete\s+from|update)\s+[\w.]+[^;]*;/gi)) {
      const stmt = m[0];
      if (/^update\s+set\b/i.test(stmt)) continue; // on conflict ... do update set
      if (!/\bwhere\b/i.test(stmt)) bad.push(stmt.slice(0, 80));
    }
    expect(bad).toEqual([]);
  });
});
