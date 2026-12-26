"use client"

import { useRef, useState } from "react"
import Image from "next/image"
import { format, parseISO } from "date-fns"
import { CheckCircle2, Loader2, Plus } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import type { SavingsGoalParams } from "@/lib/api"
import { showOtterToast } from "@/lib/otter-toast"
import { formatYen } from "@/lib/yen"
import type { SavingsGoal } from "@/types/savings-goal"
import DepositForm from "./deposit-form"
import SavingsGoalForm from "./savings-goal-form"

type SavingsGoalsCardProps = {
  goals: SavingsGoal[] | null // null は読み込み中
  hasError: boolean
  onRetry: () => void
  onCreate: (params: SavingsGoalParams) => Promise<boolean>
  onUpdate: (id: string, params: Partial<SavingsGoalParams>) => Promise<boolean>
  // 成功したら積み立てたあとの目標を返す
  onDeposit: (id: string, amount: number) => Promise<SavingsGoal | null>
  onDelete: (id: string) => Promise<boolean>
}

type OpenDialog = { type: "create" } | { type: "edit" | "deposit"; goal: SavingsGoal }

const DIALOG_TEXT = {
  create: { title: "貯金目標を追加", description: "目的と金額を決めると、あといくらかがいつでも見られます。" },
  edit: { title: "貯金目標を編集", description: "目標の名前・金額・期限を直せます。" },
  deposit: { title: "積み立てる", description: "目標に貯めた金額を足します。家計簿の取引には記録されません。" },
}

// 編集では変えた項目だけを送る。名前だけを直したときに、画面の古い金額で別の端末の積み立てを消さないため
const changedParams = (goal: SavingsGoal, params: SavingsGoalParams): Partial<SavingsGoalParams> => ({
  ...(params.title !== goal.title && { title: params.title }),
  ...(params.target_amount !== goal.targetAmount && { target_amount: params.target_amount }),
  ...(params.current_amount !== goal.currentAmount && { current_amount: params.current_amount }),
  ...(params.deadline !== goal.deadline && { deadline: params.deadline }),
})

export default function SavingsGoalsCard({ goals, hasError, onRetry, onCreate, onUpdate, onDeposit, onDelete }: SavingsGoalsCardProps) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const openerRef = useRef<Element | null>(null)

  const open = (next: OpenDialog) => {
    openerRef.current = document.activeElement
    setDialog(next)
  }
  const close = () => setDialog(null)

  // 1 つのダイアログを複数のボタンで開くので、フォーカスを自分で戻す。ボタンが無くなっていたら（削除・達成）見出しへ
  const restoreFocus = (e: Event) => {
    e.preventDefault()
    const opener = openerRef.current
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    else headingRef.current?.focus()
  }

  const handleSave = async (params: SavingsGoalParams) => {
    let ok: boolean
    if (dialog?.type === "edit") {
      const changed = changedParams(dialog.goal, params)
      ok = Object.keys(changed).length === 0 || (await onUpdate(dialog.goal.id, changed))
    } else {
      ok = await onCreate(params)
    }
    if (ok) close()
    return ok
  }

  const handleDeposit = async (goal: SavingsGoal, amount: number) => {
    const saved = await onDeposit(goal.id, amount)
    if (!saved) return false
    close()
    const remaining = saved.targetAmount - saved.currentAmount
    showOtterToast({
      title: `${goal.title}に ${formatYen(amount)}、積み立てたよ`,
      description: remaining > 0 ? `目標まであと ${formatYen(remaining)}` : "目標達成！おめでとう！",
    })
    return true
  }

  const handleDelete = async (goal: SavingsGoal) => {
    setIsDeleting(true)
    try {
      if (await onDelete(goal.id)) close()
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <h2 ref={headingRef} tabIndex={-1} className="leading-none font-semibold outline-none">貯金目標</h2>
        {goals && goals.length > 0 && (
          <Button variant="outline" className="h-11" onClick={() => open({ type: "create" })}>
            <Plus className="h-4 w-4" />
            追加
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {goals === null ? (
          hasError ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">貯金目標を読み込めませんでした</p>
              <Button variant="outline" className="h-11" onClick={onRetry}>
                もう一度読み込む
              </Button>
            </div>
          ) : (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" role="status" aria-label="貯金目標を読み込み中" />
          )
        ) : goals.length === 0 ? (
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <Image src="/otter/scene/together.png" alt="" width={112} height={112} />
            <div className="space-y-3">
              <p>旅行や引っ越し、欲しいもの。貯めたい理由を決めると続けやすいよ。</p>
              <Button className="h-11" onClick={() => open({ type: "create" })}>
                <Plus className="h-4 w-4" />
                最初の目標を決める
              </Button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {goals.map((goal) => {
              const remaining = goal.targetAmount - goal.currentAmount
              const achieved = remaining <= 0
              return (
                <li key={goal.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="min-w-0 font-semibold wrap-anywhere">{goal.title}</h3>
                    {achieved ? (
                      <p className="flex shrink-0 items-center gap-1 font-bold text-primary">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        達成！
                      </p>
                    ) : (
                      <p className="shrink-0 font-bold tabular-nums">あと {formatYen(remaining)}</p>
                    )}
                  </div>
                  <Progress
                    value={Math.min(100, Math.floor((goal.currentAmount / goal.targetAmount) * 100))}
                    className="h-3"
                    aria-label={`${goal.title}の達成率`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {formatYen(goal.currentAmount)} / {formatYen(goal.targetAmount)}
                      <br />
                      {format(parseISO(goal.deadline), "yyyy年M月d日")}まで
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        className="h-11"
                        aria-label={`${goal.title}を編集`}
                        onClick={() => open({ type: "edit", goal })}
                      >
                        編集
                      </Button>
                      {!achieved && (
                        <Button
                          variant="secondary"
                          className="h-11"
                          aria-label={`${goal.title}に積み立てる`}
                          onClick={() => open({ type: "deposit", goal })}
                        >
                          積み立てる
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>

      <Dialog open={dialog !== null} onOpenChange={(isOpen) => !isOpen && close()}>
        {dialog && (
          <DialogContent className="max-h-[92dvh] overflow-y-auto" onCloseAutoFocus={restoreFocus}>
            <DialogHeader>
              <DialogTitle>{DIALOG_TEXT[dialog.type].title}</DialogTitle>
              <DialogDescription>{DIALOG_TEXT[dialog.type].description}</DialogDescription>
            </DialogHeader>
            {dialog.type === "deposit" ? (
              <DepositForm goal={dialog.goal} onDeposit={(amount) => handleDeposit(dialog.goal, amount)} />
            ) : (
              <SavingsGoalForm initialGoal={dialog.type === "edit" ? dialog.goal : undefined} onSave={handleSave} />
            )}
            {dialog.type === "edit" && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" className="h-11 text-destructive hover:text-destructive" disabled={isDeleting}>
                    この目標を削除
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="wrap-anywhere">「{dialog.goal.title}」を削除しますか？</AlertDialogTitle>
                    <AlertDialogDescription>この操作は取り消せません。積み立てた金額の記録も消えます。</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>キャンセル</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => void handleDelete(dialog.goal)}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      削除する
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </DialogContent>
        )}
      </Dialog>
    </Card>
  )
}
