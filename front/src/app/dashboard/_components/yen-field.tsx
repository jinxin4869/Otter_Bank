"use client"

import type { ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type YenFieldProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error: string | null
  hint?: ReactNode
  autoFocus?: boolean
}

/** 金額の入力欄。数字キーボードを開き、エラーを欄の下に出して読み上げにも伝える */
export default function YenField({ id, label, value, onChange, error, hint, autoFocus }: YenFieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ")
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}（円）</Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error !== null}
        aria-describedby={describedBy || undefined}
        className={cn("h-11 text-lg font-bold tabular-nums md:text-lg", error && "border-destructive")}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
