import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { api, type SavingsGoalParams } from "@/lib/api"
import { mapApiSavingsGoal, type SavingsGoal } from "@/types/savings-goal"
import { mapApiNewlyUnlockedAchievement, type NewlyUnlockedAchievement } from "@/types/achievement"

const describe = (err: unknown) => ({
  description: err instanceof Error ? err.message : "時間をおいて再度お試しください",
})

// 貯金目標の取得・追加・変更・削除。操作は成功したら true を返し、失敗はトーストで知らせる
export function useSavingsGoals(
  token: string | null,
  isAuthenticated: boolean,
  onUnlocked: (achievements: NewlyUnlockedAchievement[]) => void
) {
  const [goals, setGoals] = useState<SavingsGoal[] | null>(null) // null は読み込み中
  const [hasError, setHasError] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  // 新しい取得や保存のあとに届いた古い一覧で、画面を上書きしない
  const requestIdRef = useRef(0)

  useEffect(() => {
    if (!isAuthenticated || !token) return
    const requestId = ++requestIdRef.current
    const fetchGoals = async () => {
      setHasError(false)
      try {
        const data = await api.savingsGoals.list(token)
        if (requestId === requestIdRef.current) setGoals((data ?? []).map(mapApiSavingsGoal))
      } catch (err) {
        console.error("貯金目標の取得エラー:", err)
        if (requestId === requestIdRef.current) setHasError(true)
      }
    }
    void fetchGoals()
  }, [token, isAuthenticated, reloadTick])

  const reload = useCallback(() => setReloadTick((n) => n + 1), [])

  const createGoal = useCallback(
    async (params: SavingsGoalParams): Promise<boolean> => {
      if (!token) return false
      try {
        const result = await api.savingsGoals.create(token, params)
        if (!result) throw new Error("保存した貯金目標を受け取れませんでした")
        const created = mapApiSavingsGoal(result.savings_goal)
        requestIdRef.current++
        setGoals((prev) => [created, ...(prev ?? [])])
        onUnlocked(result.newly_unlocked_achievements.map(mapApiNewlyUnlockedAchievement))
        return true
      } catch (err) {
        console.error("貯金目標の作成エラー:", err)
        toast.error("貯金目標を追加できませんでした", describe(err))
        return false
      }
    },
    [token, onUnlocked]
  )

  // 更新と積み立ては、サーバーが返した目標に置き換えるところまで同じ
  const saveExisting = useCallback(
    async (request: (token: string) => ReturnType<typeof api.savingsGoals.update>, errorTitle: string) => {
      if (!token) return null
      try {
        const result = await request(token)
        if (!result) throw new Error("保存した貯金目標を受け取れませんでした")
        const saved = mapApiSavingsGoal(result.savings_goal)
        requestIdRef.current++
        setGoals((prev) => prev && prev.map((g) => (g.id === saved.id ? saved : g)))
        onUnlocked(result.newly_unlocked_achievements.map(mapApiNewlyUnlockedAchievement))
        return saved
      } catch (err) {
        console.error("貯金目標の保存エラー:", err)
        toast.error(errorTitle, describe(err))
        return null
      }
    },
    [token, onUnlocked]
  )

  const updateGoal = useCallback(
    async (id: string, params: Partial<SavingsGoalParams>): Promise<boolean> =>
      (await saveExisting((t) => api.savingsGoals.update(t, id, params), "貯金目標を保存できませんでした")) !== null,
    [saveExisting]
  )

  /** 積み立てる。成功したら積み立てたあとの目標を返す（別の端末で積み立てた分も入っている） */
  const depositToGoal = useCallback(
    (id: string, amount: number): Promise<SavingsGoal | null> =>
      saveExisting((t) => api.savingsGoals.deposit(t, id, amount), "積み立てできませんでした"),
    [saveExisting]
  )

  const deleteGoal = useCallback(
    async (id: string): Promise<boolean> => {
      if (!token) return false
      try {
        await api.savingsGoals.delete(token, id)
        requestIdRef.current++
        setGoals((prev) => prev && prev.filter((g) => g.id !== id))
        return true
      } catch (err) {
        console.error("貯金目標の削除エラー:", err)
        toast.error("貯金目標を削除できませんでした", describe(err))
        return false
      }
    },
    [token]
  )

  return { goals, hasError, reload, createGoal, updateGoal, depositToGoal, deleteGoal }
}
