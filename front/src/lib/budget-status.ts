import { getDate, getDaysInMonth } from "date-fns"
import type { FinancialMood } from "@/lib/otter-mood"

export type BudgetStatus = {
  remaining: number // 使いすぎているとマイナス
  usedPercent: number // 0〜100（棒の長さ。超えたら 100 で止める）
  daysLeft: number // 今日を含む
  perDay: number // 残りを daysLeft で割った額（超えていたら 0）
  mood: FinancialMood
}

/**
 * 今月の予算の状況。気分は使った割合と月の経過の割合を比べて決める
 * - sad: 予算を超えた / neutral: 月の経過より速く使っている / happy: 経過より遅い
 */
export function getBudgetStatus(budget: number, spent: number, today: Date): BudgetStatus {
  const days = getDaysInMonth(today)
  const daysLeft = days - getDate(today) + 1
  const remaining = budget - spent
  return {
    remaining,
    usedPercent: Math.min(100, Math.round((spent / budget) * 100)),
    daysLeft,
    perDay: Math.max(0, Math.floor(remaining / daysLeft)),
    mood: remaining < 0 ? "sad" : spent / budget <= getDate(today) / days ? "happy" : "neutral",
  }
}
