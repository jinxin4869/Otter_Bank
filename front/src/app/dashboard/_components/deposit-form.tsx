"use client"

import { useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatYen, parseYen } from "@/lib/yen"
import type { SavingsGoal } from "@/types/savings-goal"
import YenField from "./yen-field"

type DepositFormProps = {
  goal: SavingsGoal
  onDeposit: (amount: number) => Promise<boolean>
}

export default function DepositForm({ goal, onDeposit }: DepositFormProps) {
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const remaining = goal.targetAmount - goal.currentAmount

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseYen(value)
    if (amount === null) {
      setError("1 円以上の金額を入力してください。例：5000")
      return
    }
    if (amount > remaining) {
      setError(`目標まであと ${formatYen(remaining)}です。それ以下の金額にしてください。`)
      return
    }
    setIsSaving(true)
    try {
      await onDeposit(amount)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <YenField
        id="deposit-amount"
        label="積み立てる金額"
        value={value}
        onChange={(v) => {
          setValue(v)
          setError(null)
        }}
        error={error}
        hint={`目標まであと ${formatYen(remaining)}`}
        autoFocus
      />
      <Button type="submit" className="h-11 w-full" disabled={isSaving}>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        積み立てる
      </Button>
    </form>
  )
}
