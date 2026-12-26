"use client"

import { useState, type FormEvent } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { parseYen } from "@/lib/yen"
import YenField from "./yen-field"

type BudgetFormProps = {
  id: string
  initialAmount: number | null
  hint?: string
  submitLabel: string
  // 保存に成功したら true
  onSave: (amount: number) => Promise<boolean>
}

export default function BudgetForm({ id, initialAmount, hint, submitLabel, onSave }: BudgetFormProps) {
  const [value, setValue] = useState(initialAmount === null ? "" : String(initialAmount))
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseYen(value)
    if (amount === null) {
      setError("1 円以上の金額を入力してください。例：150000")
      return
    }
    setIsSaving(true)
    try {
      await onSave(amount)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <YenField
        id={id}
        label="今月の予算"
        value={value}
        onChange={(v) => {
          setValue(v)
          setError(null)
        }}
        error={error}
        hint={hint}
      />
      <Button type="submit" className="h-11 w-full" disabled={isSaving}>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  )
}
