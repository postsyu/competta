// ハンデの名簿（4.11）：入力の読み取りと検査
export interface RosterItem {
  name: string;
  handicap: number | null; // プラスハンデはマイナスの値
}

const toHalf = (s: string) =>
  s
    .replace(/[０-９．＋－，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/ー|−/g, '-')
    .replace(/,/g, '.'); // 小数点がカンマのキーボード（地域の設定による）でも読める

/** 入力補助：先頭の「+」（プラスハンデ）を付け外しする */
export function togglePlus(text: string): string {
  const s = text.trim();
  return /^[+＋]/.test(s) ? s.replace(/^[+＋]\s*/, '') : `+${s.replace(/^[-－]/, '')}`;
}

/** 入力補助：小数点を付ける（もう付いていれば何もしない） */
export function addDot(text: string): string {
  const s = text.trim();
  if (/[.．,，]/.test(s)) return s;
  return `${s === '' || s === '+' ? `${s}0` : s}.`;
}

/** 画面で入力したハンデの文字（「12.4」「+2」「＋２．０」）を値に。空は null、読めなければ undefined */
export function parseHandicap(text: string): number | null | undefined {
  const s = toHalf(text.trim());
  if (!s) return null;
  if (!/^[+-]?\d{1,2}(\.\d)?$/.test(s)) return undefined;
  const n = Number(s.replace(/^\+/, ''));
  const v = s.startsWith('+') ? -n : n; // 「+2」はプラスハンデ（内部はマイナス）
  if (v < -10 || v > 54) return undefined;
  return Math.round(v * 10) / 10;
}

/** 値を入力欄の文字に（プラスハンデは「+2.0」） */
export function handicapText(v: number | null | undefined): string {
  if (v === null || v === undefined) return '';
  return v < 0 ? `+${(-v).toFixed(1)}` : String(v);
}

/** 一括入力：1行1人。「名前 ハンデ」（ハンデは省略可、名前とハンデの間は半角・全角の空白） */
export function parseRosterLines(text: string): { items: RosterItem[]; errors: { line: number; text: string }[] } {
  const items: RosterItem[] = [];
  const errors: { line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/^[\s　]+|[\s　]+$/g, '');
    if (!line) return;
    const m = /^(.+?)[\s　]+([+＋\-－]?[0-9０-９]{1,2}(?:[.．][0-9０-９])?)$/.exec(line);
    const name = (m ? m[1] : line).trim();
    const hc = m ? parseHandicap(m[2]) : null;
    if (!name || [...name].length > 30 || hc === undefined) errors.push({ line: i + 1, text: line });
    else items.push({ name, handicap: hc });
  });
  return { items, errors };
}
