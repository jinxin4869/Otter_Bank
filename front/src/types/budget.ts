import { mapApiNewlyUnlockedAchievement, type ApiNewlyUnlockedAchievement, type NewlyUnlockedAchievement } from "@/types/achievement"

/** Rails API レスポンス型 */
export type ApiBudget = { id: number; year: number; month: number; amount: number | string }

export type ApiCurrentBudget = {
  budget: ApiBudget | null
  total_expense: number | string
  previous_amount: number | string | null
  newly_unlocked_achievements: ApiNewlyUnlockedAchievement[]
}

export type MonthBudget = { id: string; amount: number }

/** 今月の予算（フロント内部型）。budget は未設定なら null */
export type CurrentBudget = {
  budget: MonthBudget | null
  totalExpense: number
  // 今月より前で、いちばん新しい予算額（新しい月の初期値に使う）
  previousAmount: number | null
}

export const mapApiBudget = (b: ApiBudget): MonthBudget => ({
  id: String(b.id),
  amount: Number(b.amount),
})

export const mapApiCurrentBudget = (
  c: ApiCurrentBudget
): { current: CurrentBudget; newlyUnlocked: NewlyUnlockedAchievement[] } => ({
  current: {
    budget: c.budget ? mapApiBudget(c.budget) : null,
    totalExpense: Number(c.total_expense),
    previousAmount: c.previous_amount == null ? null : Number(c.previous_amount),
  },
  newlyUnlocked: (c.newly_unlocked_achievements ?? []).map(mapApiNewlyUnlockedAchievement),
})
