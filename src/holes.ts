// 後半ホールの表示（4.12・F-88〜F-90）
// 東・中・西コースのように後半も1番から数えるコースでは、10〜18番を「10(1)」のように表す。記録は通し番号のまま
export function backNumber(hole: number, restart: boolean | undefined): number | null {
  return restart && hole >= 10 ? hole - 9 : null;
}

/** 文字だけで表すとき（賞の名前・LINE の文章など）：「10(1)」 */
export function holeText(hole: number, restart: boolean | undefined): string {
  const b = backNumber(hole, restart);
  return b === null ? String(hole) : `${hole}(${b})`;
}
