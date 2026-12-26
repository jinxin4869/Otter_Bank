/** Rails API レスポンス型 */
export type ApiSavingsGoal = {
  id: number
  title: string
  target_amount: number | string
  current_amount: number | string | null
  deadline: string
}

/** フロント内部型 */
export type SavingsGoal = {
  id: string
  title: string
  targetAmount: number
  currentAmount: number
  deadline: string // "yyyy-MM-dd"
}

export const mapApiSavingsGoal = (g: ApiSavingsGoal): SavingsGoal => ({
  id: String(g.id),
  title: g.title,
  targetAmount: Number(g.target_amount),
  currentAmount: Number(g.current_amount ?? 0),
  deadline: g.deadline,
})
