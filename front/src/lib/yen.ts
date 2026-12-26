/** 金額の入力を 0 より大きい整数にする。全角の数字と桁区切りも受け付け、読み取れなければ null を返す */
export function parseYen(input: string): number | null {
  const normalized = input.normalize("NFKC").replace(/[,、\s]/g, "")
  if (!/^\d{1,12}$/.test(normalized)) return null
  const value = Number(normalized)
  return value > 0 ? value : null
}

export const formatYen = (amount: number): string => `${amount.toLocaleString("ja-JP")}円`
