"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { format } from "date-fns"
import { ja } from "date-fns/locale"
import { Loader2, Trophy } from "lucide-react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Tutorial } from "@/components/tutorial"
import { AchievementUnlockModal } from "@/components/achievement-unlock-modal"
import { useAuth } from "@/hooks/useAuth"
import { useAchievements } from "@/hooks/useAchievements"
import { useBudget } from "@/hooks/useBudget"
import { useSavingsGoals } from "@/hooks/useSavingsGoals"
import { useTransactions } from "@/hooks/useTransactions"
import { getFinancialMood, type FinancialMood } from "@/lib/otter-mood"
import { showOtterToast } from "@/lib/otter-toast"
import { getRecordMessage } from "@/lib/record-message"
import { TIER_CONFIG } from "@/lib/tier"
import { filterByPeriod, summarize, shiftPeriod, periodRange, type PeriodView } from "@/lib/transaction-period"
import type { TransactionParams } from "@/lib/api"
import type { NewlyUnlockedAchievement } from "@/types/achievement"
import type { Transaction } from "@/types/transaction"
import BudgetHero from "./_components/budget-hero"
import PeriodSummary from "./_components/period-summary"
import RecordSheet from "./_components/record-sheet"
import SavingsGoalsCard from "./_components/savings-goals-card"
import TransactionForm from "./_components/transaction-form"
import TransactionList from "./_components/transaction-list"

const ExpensePieChart = dynamic(() => import("@/components/expense-pie-chart"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  ),
})

const MonthlyTrend = dynamic(() => import("@/components/monthly-trend"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  ),
})

const VIEW_TITLE_FORMAT: Record<PeriodView, string> = {
  day: "yyyy年MM月dd日",
  month: "yyyy年MM月",
  year: "yyyy年",
}

export default function DashboardPage() {
  const [currentView, setCurrentView] = useState<PeriodView>("month")
  const [currentDate, setCurrentDate] = useState<Date>(new Date())
  const [celebratingSignal, setCelebratingSignal] = useState(0)
  const [achievementQueue, setAchievementQueue] = useState<NewlyUnlockedAchievement[]>([])
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const router = useRouter()
  const { user, token, isLoading: authIsLoading, isAuthenticated, hasLoggedOut } = useAuth()
  const { achievements, achievementSummary, refetch: refetchAchievements } = useAchievements()
  // 表示中の期間（日・月・年）の取引だけを取得する
  const range = useMemo(() => periodRange(currentView, currentDate), [currentView, currentDate])
  const {
    transactions,
    hasMore,
    summary: periodSummary,
    isLoading: isDataLoading,
    monthlySummary,
    isMonthlySummaryStale,
    addTransaction,
    updateTransaction,
    deleteTransaction,
  } = useTransactions(token, isAuthenticated, range)

  const currentAchievement = achievementQueue[0] ?? null
  const celebratedIdsRef = useRef(new Set<number>())

  // 登録・更新で新たに解除された実績を知らせる
  const celebrateUnlocked = useCallback(
    (unlocked: NewlyUnlockedAchievement[]) => {
      // 取得が並行すると同じ解除が 2 回届くことがあるので、知らせ済みのものは除く
      const newlyUnlocked = unlocked.filter((ach) => !celebratedIdsRef.current.has(ach.id))
      if (newlyUnlocked.length === 0) return
      newlyUnlocked.forEach((ach) => celebratedIdsRef.current.add(ach.id))
      newlyUnlocked.forEach((ach) => {
        toast.success(`実績解除: ${ach.title}`, { description: ach.description })
      })
      setAchievementQueue((prev) => [...prev, ...newlyUnlocked])
      setCelebratingSignal((n) => n + 1)
      // 解除で成長ステージが変わる可能性があるため、表示を変えずに再取得する
      void refetchAchievements({ silent: true })
    },
    [refetchAchievements]
  )

  const budget = useBudget(token, isAuthenticated, celebrateUnlocked)
  const { reload: reloadBudget } = budget
  const savingsGoals = useSavingsGoals(token, isAuthenticated, celebrateUnlocked)

  // 前回サインインから7日以上経過していれば sleeping とみなす
  const isSleeping = useMemo(() => {
    if (!user?.lastSignInAt) return false
    const lastSignIn = new Date(user.lastSignInAt).getTime()
    if (Number.isNaN(lastSignIn)) return false
    const daysSinceSignIn = (Date.now() - lastSignIn) / (1000 * 60 * 60 * 24)
    return daysSinceSignIn >= 7
  }, [user])


  const handleAchievementClose = useCallback(() => {
    setAchievementQueue((prev) => prev.slice(1))
  }, [])

  const recentAchievements = useMemo(
    () =>
      [...achievements]
        .filter((a) => a.unlocked && a.unlockedAt)
        .sort((a, b) => new Date(b.unlockedAt!).getTime() - new Date(a.unlockedAt!).getTime())
        .slice(0, 3),
    [achievements]
  )

  useEffect(() => {
    // 自分でログアウトした場合は useAuth がトップへ移動させるので、ここでは /login へ飛ばさない
    if (!authIsLoading && !isAuthenticated && !hasLoggedOut) {
      router.push("/login")
    }
  }, [authIsLoading, isAuthenticated, hasLoggedOut, router])

  // 予算が無いときのカワウソの気分は、今月の収支で決める。表示中の期間に関係なく今月で見るため、月ごとの集計を使う
  const thisMonth = monthlySummary.find((m) => m.month === format(new Date(), "yyyy-MM"))
  const financialMood: FinancialMood = thisMonth ? getFinancialMood(thisMonth.income, thisMonth.expense) : "neutral"
  // 気分の優先順位: excited（実績解除直後） > sleeping（長期未ログイン） > 予算の状況（無ければ今月の収支）
  const specialMood = celebratingSignal > 0 ? "excited" : isSleeping ? "sleeping" : null

  // 実績解除の高揚状態は一定時間で解除し、通常の mood に戻す
  // カウンター方式にすることで連続解除時も毎回タイマーが再起動される
  useEffect(() => {
    if (celebratingSignal === 0) return
    const timer = setTimeout(() => setCelebratingSignal(0), 6000)
    return () => clearTimeout(timer)
  }, [celebratingSignal])

  const handleSubmit = useCallback(
    async (params: TransactionParams) => {
      const newlyUnlocked = await addTransaction(params)
      if (newlyUnlocked === null) return false
      reloadBudget()
      if (newlyUnlocked.length > 0) {
        // 実績を解除したときはモーダルとトーストが出るので、記録の一言は重ねない
        celebrateUnlocked(newlyUnlocked)
      } else {
        // 直前の変更がまだ集計に入っていないときは、合計を出さない（続けて記録したときに少なく見えるため）
        const summaryBefore = isMonthlySummaryStale ? [] : monthlySummary
        showOtterToast(getRecordMessage(params, summaryBefore, new Date()))
      }
      return true
    },
    [addTransaction, celebrateUnlocked, monthlySummary, isMonthlySummaryStale, reloadBudget]
  )

  const handleUpdate = useCallback(
    async (params: TransactionParams) => {
      if (!editingTransaction) return false
      const newlyUnlocked = await updateTransaction(editingTransaction.id, params)
      if (newlyUnlocked === null) return false
      reloadBudget()
      // 日付を変えて表示中の期間から外れると一覧から消えるので、消えた理由を伝える
      const movedOut = filterByPeriod([{ ...editingTransaction, date: params.date }], currentView, currentDate).length === 0
      toast.success("取引を更新しました", movedOut ? { description: "表示中の期間の外に移動しました" } : undefined)
      setEditingTransaction(null)
      celebrateUnlocked(newlyUnlocked)
      return true
    },
    [editingTransaction, updateTransaction, celebrateUnlocked, currentView, currentDate, reloadBudget]
  )

  // 削除で貯金額（収入 − 支出）が変わり、実績の進捗や解除も変わるので、実績を取り直す
  const handleDelete = useCallback(
    async (id: string) => {
      await deleteTransaction(id)
      reloadBudget()
      void refetchAchievements({ silent: true })
    },
    [deleteTransaction, refetchAchievements, reloadBudget]
  )

  const filteredTransactions = useMemo(
    () => filterByPeriod(transactions, currentView, currentDate),
    [transactions, currentView, currentDate]
  )
  // 合計はサーバーが期間全体で出した値を使う（件数上限で一覧が切られても正しい）。取得中・変更直後は一覧から計算する
  const { income: totalIncome, expense: totalExpense, balance } = periodSummary ?? summarize(filteredTransactions)

  if (authIsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return null
  }

  const userName = user?.name || user?.username || "ユーザー"

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-8">
      <AchievementUnlockModal achievement={currentAchievement} onClose={handleAchievementClose} />

      <Dialog
        open={editingTransaction !== null}
        onOpenChange={(open) => {
          if (!open) setEditingTransaction(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>取引を編集</DialogTitle>
            <DialogDescription>金額・種別・カテゴリー・日付を直せます。実績の進捗も再計算されます。</DialogDescription>
          </DialogHeader>
          {editingTransaction && (
            // key で取引ごとにフォームを作り直し、初期値を確実に入れ替える
            <TransactionForm key={editingTransaction.id} initialTransaction={editingTransaction} onSubmit={handleUpdate} />
          )}
        </DialogContent>
      </Dialog>
      <Tutorial />

      <h1 className="text-3xl font-bold">{userName ? `${userName}の家計簿` : "家計簿"}</h1>

      <BudgetHero
        current={budget.current}
        hasError={budget.hasError}
        specialMood={specialMood}
        fallbackMood={financialMood}
        growthStage={achievementSummary?.growthStage.stage}
        onSave={budget.saveBudget}
        onRetry={budget.reload}
      />

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setCurrentDate(shiftPeriod(currentDate, currentView, "prev"))}>
            前へ
          </Button>

          <div className="font-medium">{format(currentDate, VIEW_TITLE_FORMAT[currentView], { locale: ja })}</div>

          <Button variant="outline" size="sm" onClick={() => setCurrentDate(shiftPeriod(currentDate, currentView, "next"))}>
            次へ
          </Button>

          <Select value={currentView} onValueChange={(value: string) => setCurrentView(value as PeriodView)}>
            <SelectTrigger className="w-[100px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">日別</SelectItem>
              <SelectItem value="month">月別</SelectItem>
              <SelectItem value="year">年別</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <PeriodSummary income={totalIncome} expense={totalExpense} balance={balance} />
      </div>

      <SavingsGoalsCard
        goals={savingsGoals.goals}
        hasError={savingsGoals.hasError}
        onRetry={savingsGoals.reload}
        onCreate={savingsGoals.createGoal}
        onUpdate={savingsGoals.updateGoal}
        onDeposit={savingsGoals.depositToGoal}
        onDelete={savingsGoals.deleteGoal}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>取引履歴</CardTitle>
          </CardHeader>
          <CardContent>
            {hasMore && (
              <p role="status" className="mb-3 text-sm text-muted-foreground">
                この期間の取引が多いため、新しいものから一部だけを表示しています。日別・月別に切り替えると全件を確認できます。
              </p>
            )}
            <TransactionList
              transactions={filteredTransactions}
              isLoading={isDataLoading}
              onEdit={setEditingTransaction}
              onDelete={handleDelete}
            />
          </CardContent>
        </Card>

        {/* lg 未満ではこのカードが履歴の下に回り込んで遠くなるので、代わりに RecordSheet を使う */}
        <Card className="hidden lg:flex">
          <CardHeader>
            <CardTitle>新規取引</CardTitle>
          </CardHeader>
          <CardContent>
            <TransactionForm onSubmit={handleSubmit} />
          </CardContent>
        </Card>
      </div>

      {/* 最近解除した実績バッジ */}
      {recentAchievements.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              最近解除した実績
            </CardTitle>
            <CardDescription>直近で達成した実績（最大3件）</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3">
              {recentAchievements.map((ach) => (
                <div key={ach.id} className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2 shadow-sm">
                  <Trophy className="h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <p className="text-sm font-medium leading-none">{ach.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{ach.description}</p>
                  </div>
                  <Badge variant="secondary" className="ml-2 shrink-0 text-xs">
                    {TIER_CONFIG[ach.tier].label}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>支出カテゴリー分析</CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            <ExpensePieChart transactions={filteredTransactions} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>月次推移</CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            <MonthlyTrend data={monthlySummary} />
          </CardContent>
        </Card>
      </div>

      <RecordSheet onSubmit={handleSubmit} />
    </div>
  )
}
