import { useCallback, useEffect, useRef, useState } from "react"
import { format } from "date-fns"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { mapApiBudget, mapApiCurrentBudget, type CurrentBudget } from "@/types/budget"
import { mapApiNewlyUnlockedAchievement, type NewlyUnlockedAchievement } from "@/types/achievement"

const monthOf = (date: Date) => format(date, "yyyy-MM")

// 今月の予算と支出の取得、予算の設定・変更。取引を変えたら reload を呼ぶ（支出の合計はサーバーが計算する）。
// 取得したときに先月までの結果で実績が解除されることがあるので、onUnlocked で知らせる（useCallback で固定する）
export function useBudget(
  token: string | null,
  isAuthenticated: boolean,
  onUnlocked: (achievements: NewlyUnlockedAchievement[]) => void
) {
  const [fetched, setFetched] = useState<{ month: string; data: CurrentBudget } | null>(null)
  const [hasError, setHasError] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  // 新しい取得や保存のあとに届いた古い応答で、画面を上書きしない
  const requestIdRef = useRef(0)
  const thisMonth = monthOf(new Date())

  useEffect(() => {
    if (!isAuthenticated || !token) return
    const requestId = ++requestIdRef.current
    const fetchCurrent = async () => {
      try {
        const response = await api.budgets.current(token)
        if (!response) throw new Error("予算を受け取れませんでした")
        const { current: data, newlyUnlocked } = mapApiCurrentBudget(response)
        // 解除は 1 回しか返らないので、古い応答でも知らせる
        onUnlocked(newlyUnlocked)
        if (requestId !== requestIdRef.current) return
        setFetched({ month: thisMonth, data })
        setHasError(false)
      } catch (err) {
        console.error("予算の取得エラー:", err)
        if (requestId === requestIdRef.current) setHasError(true)
      }
    }
    void fetchCurrent()
  }, [token, isAuthenticated, onUnlocked, reloadTick, thisMonth])

  // 開いたまま月が変わったら、先月の値は見せずに取り直しを待つ
  const current = fetched?.month === thisMonth ? fetched.data : null
  const reload = useCallback(() => setReloadTick((n) => n + 1), [])

  /** 今月の予算を設定・変更する。成功したら true。失敗はトーストで知らせる */
  const saveBudget = useCallback(
    async (amount: number): Promise<boolean> => {
      if (!token || !fetched) return false
      const now = new Date()
      if (fetched.month !== monthOf(now)) {
        // 先月の予算を書き換えてしまわないように、今月の分を取り直してから入力してもらう
        toast.error("月が変わりました", { description: "今月の予算を読み込み直したので、もう一度入力してください" })
        reload()
        return false
      }
      try {
        const { budget } = fetched.data
        const result = budget
          ? await api.budgets.update(token, budget.id, amount)
          : await api.budgets.create(token, { year: now.getFullYear(), month: now.getMonth() + 1, amount })
        if (!result) throw new Error("保存した予算を受け取れませんでした")
        const saved = mapApiBudget(result.budget)
        requestIdRef.current++
        setHasError(false)
        setFetched((prev) => prev && { ...prev, data: { ...prev.data, budget: saved } })
        onUnlocked((result.newly_unlocked_achievements ?? []).map(mapApiNewlyUnlockedAchievement))
        return true
      } catch (err) {
        console.error("予算の保存エラー:", err)
        toast.error("予算を保存できませんでした", {
          description: err instanceof Error ? err.message : "時間をおいて再度お試しください",
        })
        // 別のタブで先に設定していた場合など、画面が古いと何度やっても失敗するので取り直す
        reload()
        return false
      }
    },
    [token, fetched, onUnlocked, reload]
  )

  return { current, hasError, reload, saveBudget }
}
