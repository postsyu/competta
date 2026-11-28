// 参加者の一括登録（F-10・F-11）：テキストを1行1人で読み取る
//  - 空行と前後の空白は無視
//  - 行頭に組番号を書くと組も入る（例：「1 山田」「１　山田」）。番号と名前の間は半角・全角の空白
//  - 名前は1〜30文字。長すぎる名前と、同じ名前（既存の参加者も含む）はエラーとして返す

export const MEMBER_NAME_MAX = 30;

export interface ParsedMember {
  name: string;
  group: number | null;
}

export interface ParseResult {
  members: ParsedMember[];
  errors: { line: number; text: string; reason: 'too_long' | 'duplicate' | 'bad_group' }[];
}

/** 全角数字を半角に */
const toHalfDigits = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

export function parseMemberLines(text: string, existingNames: string[] = [], maxGroup = 99): ParseResult {
  const seen = new Set(existingNames);
  const result: ParseResult = { members: [], errors: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/^[\s　]+|[\s　]+$/g, '');
    if (!line) return;
    let group: number | null = null;
    let name = line;
    const m = /^([0-9０-９]{1,2})[\s　]+(.+)$/.exec(line);
    if (m) {
      group = Number(toHalfDigits(m[1]));
      name = m[2].replace(/^[\s　]+/, '');
      if (group < 1 || group > maxGroup) {
        result.errors.push({ line: i + 1, text: line, reason: 'bad_group' });
        return;
      }
    }
    if ([...name].length > MEMBER_NAME_MAX) {
      result.errors.push({ line: i + 1, text: line, reason: 'too_long' });
      return;
    }
    if (seen.has(name)) {
      result.errors.push({ line: i + 1, text: line, reason: 'duplicate' });
      return;
    }
    seen.add(name);
    result.members.push({ name, group });
  });
  return result;
}
