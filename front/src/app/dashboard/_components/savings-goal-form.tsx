"use client"

import { useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { SavingsGoalParams } from "@/lib/api"
import { parseYen } from "@/lib/yen"
import type { SavingsGoal } from "@/types/savings-goal"
import YenField from "./yen-field"

type SavingsGoalFormProps = {
  initialGoal?: SavingsGoal
  onSave: (params: SavingsGoalParams) => Promise<boolean>
}

type Errors = Partial<Record<"title" | "target" | "current" | "deadline", string>>

export default function SavingsGoalForm({ initialGoal, onSave }: SavingsGoalFormProps) {
  const [title, setTitle] = useState(initialGoal?.title ?? "")
  const [target, setTarget] = useState(initialGoal ? String(initialGoal.targetAmount) : "")
  const [current, setCurrent] = useState(initialGoal ? String(initialGoal.currentAmount) : "")
  const [deadline, setDeadline] = useState(initialGoal?.deadline ?? "")
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const targetAmount = parseYen(target)
    // まだ貯めていないときは、空欄か 0
    const currentAmount = /^[0０]*$/.test(current.trim()) ? 0 : parseYen(current)

    const next: Errors = {}
    if (!title.trim()) next.title = "何のために貯めるかを入力してください。例：沖縄旅行"
    if (targetAmount === null) next.target = "1 円以上の金額を入力してください。例：100000"
    if (currentAmount === null) next.current = "数字を入力してください。例：20000"
    else if (targetAmount !== null && currentAmount > targetAmount) next.current = "目標の金額以下にしてください。"
    if (!deadline) next.deadline = "いつまでに貯めるかを選んでください。"
    setErrors(next)
    if (targetAmount === null || currentAmount === null || Object.keys(next).length > 0) return

    setIsSaving(true)
    try {
      await onSave({ title: title.trim(), target_amount: targetAmount, current_amount: currentAmount, deadline })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="goal-title">何のために貯める？</Label>
        <Input
          id="goal-title"
          className="h-11"
          placeholder="沖縄旅行"
          maxLength={50}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={errors.title !== undefined}
          aria-describedby={errors.title ? "goal-title-error" : undefined}
        />
        {errors.title && (
          <p id="goal-title-error" role="alert" className="text-sm text-destructive">
            {errors.title}
          </p>
        )}
      </div>
      <YenField id="goal-target" label="目標の金額" value={target} onChange={setTarget} error={errors.target ?? null} />
      <YenField
        id="goal-current"
        label="もう貯まっている金額"
        value={current}
        onChange={setCurrent}
        error={errors.current ?? null}
        hint={initialGoal ? undefined : "まだ無ければ空欄のままで大丈夫です。"}
      />
      <div className="space-y-2">
        <Label htmlFor="goal-deadline">いつまでに？</Label>
        <Input
          id="goal-deadline"
          type="date"
          className="h-11"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          aria-invalid={errors.deadline !== undefined}
          aria-describedby={errors.deadline ? "goal-deadline-error" : undefined}
        />
        {errors.deadline && (
          <p id="goal-deadline-error" role="alert" className="text-sm text-destructive">
            {errors.deadline}
          </p>
        )}
      </div>
      <Button type="submit" className="h-11 w-full" disabled={isSaving}>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        {initialGoal ? "保存" : "目標を追加"}
      </Button>
    </form>
  )
}
