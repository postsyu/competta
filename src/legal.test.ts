import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRIVACY, TERMS, TERMS_VERSION } from './legal';

describe('利用規約・プライバシーポリシー', () => {
  it('規約の版がデータベースの既定値と一致している（主催者登録で同意した版として記録するため）', () => {
    const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
    expect(schema).toContain(`terms_version         text not null default '${TERMS_VERSION}'`);
  });

  it('運営者名と保存期間（1年）が書かれている', () => {
    const text = (d: typeof TERMS) => [d.intro, ...d.sections.flatMap((s) => s.body)].join('\n');
    expect(text(TERMS)).toContain('Competta運営事務局');
    expect(text(PRIVACY)).toContain('Competta運営事務局');
    expect(text(TERMS)).toContain('開催日の1年後に自動で削除');
    expect(text(PRIVACY)).toContain('開催日の1年後に自動で削除');
  });
});
