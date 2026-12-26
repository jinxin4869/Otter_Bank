"use client"

import { useRef, useState } from "react"
import { Loader2 } from "lucide-react"
import OtterAnimation, { type OtterMood } from "@/components/otter-animation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { getBudgetStatus, type BudgetStatus } from "@/lib/budget-status"
import type { FinancialMood } from "@/lib/otter-mood"
import { formatYen } from "@/lib/yen"
import type { CurrentBudget } from "@/types/budget"
import type { OtterGrowthStage } from "@/types/achievement"
import BudgetForm from "./budget-form"

type BudgetHeroProps = {
  current: CurrentBudget | null // null は読み込み中
  hasError: boolean
  // 実績の解除直後・久しぶりのログイン。予算の状況より優先する
  specialMood: "excited" | "sleeping" | null
  // 予算が無いときの気分（今月の収支で決める）
  fallbackMood: FinancialMood
  growthStage?: OtterGrowthStage
  onSave: (amount: number) => Promise<boolean>
  onRetry: () => void
}

// 使いすぎても責めず、次の行動につなげる
const statusMessage = ({ mood, daysLeft }: BudgetStatus): string => {
  if (mood === "sad") return "予算を超えちゃったね。来月の予算を一緒に見直そう！"
  if (mood === "neutral") return `ちょっと速いペースかも。あと${daysLeft}日、ゆっくりいこう！`
  return "いいペースだよ。この調子でいこう！"
}

/** ダッシュボードの先頭。今月あといくら使えるかを、カワウソと一緒に見せる（表示中の期間に関係なく今月） */
export default function BudgetHero({
  current,
  hasError,
  specialMood,
  fallbackMood,
  growthStage,
  onSave,
  onRetry,
}: BudgetHeroProps) {
  const [isEditing, setIsEditing] = useState(false)
  const amountRef = useRef<HTMLParagraphElement>(null)
  const spent = current?.totalExpense ?? 0
  const budget = current?.budget ?? null
  const status = budget ? getBudgetStatus(budget.amount, spent, new Date()) : null

  const mood: OtterMood = specialMood ?? status?.mood ?? fallbackMood
  const message = specialMood
    ? undefined
    : status
      ? statusMessage(status)
      : current
        ? "今月使う金額を決めると、残りがすぐわかるよ！"
        : undefined

  const handleSave = async (amount: number) => {
    const ok = await onSave(amount)
    if (ok) {
      setIsEditing(false)
      // 初めて設定したときは入力欄が消えるので、代わりに出た残りの金額へフォーカスを移す
      if (!budget) setTimeout(() => amountRef.current?.focus())
    }
    return ok
  }

  return (
    <Card className="px-4 md:px-6">
      <OtterAnimation mood={mood} customMessage={message} growthStage={growthStage}>
        {budget && status ? (
          <section aria-labelledby="budget-heading" className="space-y-1">
            <h2 id="budget-heading" className="text-sm text-muted-foreground">
              {status.remaining >= 0 ? "今月あと" : "今月の予算を超えた額"}
            </h2>
            <p ref={amountRef} tabIndex={-1} className="text-3xl font-bold tabular-nums text-foreground outline-none sm:text-5xl">
              {formatYen(Math.abs(status.remaining))}
            </p>
            {status.remaining >= 0 && (
              <p className="text-sm text-foreground">
                残り{status.daysLeft}日 ・ 1日あたり {formatYen(status.perDay)}
              </p>
            )}
          </section>
        ) : hasError ? (
          <div className="space-y-2">
            <h2 className="text-base font-semibold">今月の予算を読み込めませんでした</h2>
            <Button variant="outline" className="h-11" onClick={onRetry}>
              もう一度読み込む
            </Button>
          </div>
        ) : current ? (
          <h2 className="text-lg font-bold sm:text-2xl">今月はいくらまで使う？</h2>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-primary" role="status" aria-label="今月の予算を読み込み中" />
        )}
      </OtterAnimation>

      {budget && status && (
        <div className="space-y-2">
          {hasError && (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm">
              <p>最新の支出を読み込めませんでした。残りの金額が古いかもしれません。</p>
              <Button variant="outline" className="h-11" onClick={onRetry}>
                もう一度読み込む
              </Button>
            </div>
          )}
          <Progress value={status.usedPercent} className="h-3" aria-label="今月の予算を使った割合" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground tabular-nums">
              予算 {formatYen(budget.amount)}のうち {formatYen(spent)}を使ったよ
            </p>
            <Dialog open={isEditing} onOpenChange={setIsEditing}>
              <DialogTrigger asChild>
                <Button variant="outline" className="h-11">
                  予算を変える
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>今月の予算を変える</DialogTitle>
                  <DialogDescription>変えた金額は、今月の残りにすぐ反映されます。</DialogDescription>
                </DialogHeader>
                <BudgetForm id="budget-edit" initialAmount={budget.amount} submitLabel="保存" onSave={handleSave} />
              </DialogContent>
            </Dialog>
          </div>
        </div>
      )}

      {current && !budget && (
        <BudgetForm
          id="budget-new"
          initialAmount={current.previousAmount}
          hint={
            current.previousAmount === null
              ? "家賃や光熱費も含めた、1 か月の支出の目安です。あとで変えられます。"
              : "前に決めた予算と同じ金額を入れておいたよ。"
          }
          submitLabel="この予算で始める"
          onSave={handleSave}
        />
      )}
    </Card>
  )
}
