"use client"

import type React from "react"
import { useState } from "react"
import { format, parseISO } from "date-fns"
import { ja } from "date-fns/locale"
import { CalendarIcon, Loader2, PlusCircle, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { categoriesFor } from "@/lib/transaction-categories"
import type { TransactionParams } from "@/lib/api"
import type { Transaction } from "@/types/transaction"

type TransactionFormProps = {
  // 登録・更新に成功したら true を返す。新規登録では成功時だけフォームを初期化する
  onSubmit: (params: TransactionParams) => Promise<boolean>
  // 渡すと編集モード（初期値を入れ、送信後も入力を残す）
  initialTransaction?: Transaction
  // sheet: スマホの記録シート。金額を大きくし、カテゴリーは一覧から 1 回のタップで選ぶ
  layout?: "card" | "sheet"
}

export default function TransactionForm({ onSubmit, initialTransaction, layout = "card" }: TransactionFormProps) {
  const isEditing = initialTransaction !== undefined
  const isSheet = layout === "sheet"
  const [amount, setAmount] = useState(initialTransaction ? String(initialTransaction.amount) : "")
  const [amountError, setAmountError] = useState<string | null>(null)
  const [type, setType] = useState<"income" | "expense">(initialTransaction?.type ?? "expense")
  const [category, setCategory] = useState(initialTransaction?.category ?? "")
  const [description, setDescription] = useState(initialTransaction?.description ?? "")
  // "yyyy-MM-dd" を new Date() に渡すと UTC として解釈され日付がずれうるため、parseISO でローカル日付にする
  const [date, setDate] = useState<Date>(() =>
    initialTransaction?.date ? parseISO(initialTransaction.date) : new Date()
  )
  const [isCalendarOpen, setIsCalendarOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // 編集ダイアログと記録シートは新規フォームと同じ画面に出るので、label と input を結ぶ id が重複しないようにする
  const fieldId = (name: string) => (isEditing ? `edit-${name}` : isSheet ? `sheet-${name}` : name)

  const validateAmount = (value: string) => {
    if (!value) {
      setAmountError(null)
      return true
    }

    const numericValue = value.replace(/,/g, "")
    if (!/^\d+(\.\d{0,2})?$/.test(numericValue)) {
      setAmountError("数字を入力してください。例：1000")
      return false
    }

    setAmountError(null)
    return true
  }

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setAmount(value)
    validateAmount(value)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount || !category || !validateAmount(amount)) return

    setIsSubmitting(true)
    let ok = false
    try {
      ok = await onSubmit({
        amount: Number.parseFloat(amount.replace(/,/g, "")),
        transaction_type: type,
        category,
        description,
        date: format(date, "yyyy-MM-dd"),
      })
    } finally {
      setIsSubmitting(false)
    }
    if (!ok || isEditing) return

    setAmount("")
    setAmountError(null)
    setDescription("")
    setDate(new Date())
  }

  const amountField = (
    <div className="space-y-2">
      <Label htmlFor={fieldId("amount")}>金額{isSheet && "（円）"}</Label>
      <Input
        id={fieldId("amount")}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="1000"
        value={amount}
        onChange={handleAmountChange}
        required
        aria-invalid={amountError !== null}
        aria-describedby={amountError ? fieldId("amount-error") : undefined}
        className={cn(amountError && "border-destructive", isSheet && "h-14 text-2xl font-bold tabular-nums md:text-2xl")}
      />
      {amountError && <p id={fieldId("amount-error")} role="alert" className="text-sm text-destructive">{amountError}</p>}
    </div>
  )

  const typeField = (
    <div className="space-y-2">
      <Label>タイプ</Label>
      <div className="flex gap-2">
        <Button
          type="button"
          variant={type === "expense" ? "default" : "outline"}
          aria-pressed={type === "expense"}
          className={cn("flex-1", isSheet && "h-11", type === "expense" && "bg-expense hover:bg-expense/90 text-white dark:text-primary-foreground")}
          onClick={() => {
            setType("expense")
            setCategory("")
          }}
        >
          支出
        </Button>
        <Button
          type="button"
          variant={type === "income" ? "default" : "outline"}
          aria-pressed={type === "income"}
          className={cn("flex-1", isSheet && "h-11", type === "income" && "bg-income hover:bg-income/90 text-white dark:text-primary-foreground")}
          onClick={() => {
            setType("income")
            setCategory("")
          }}
        >
          収入
        </Button>
      </div>
    </div>
  )

  const categorySelect = (
    <div className="space-y-2">
      <Label htmlFor={fieldId("category")}>カテゴリー</Label>
      <Select value={category} onValueChange={setCategory} required>
        <SelectTrigger id={fieldId("category")} className="w-full">
          <SelectValue placeholder="カテゴリーを選択" />
        </SelectTrigger>
        <SelectContent position="item-aligned" align="start" side="bottom" sideOffset={5}>
          {categoriesFor(type).map((cat) => (
            <SelectItem
              key={cat.value}
              value={cat.value}
              className={cn("cursor-pointer", type === "income" ? "text-income" : "text-expense")}
            >
              <div className="flex items-center gap-2">
                <cat.icon className="h-4 w-4" />
                <span>{cat.label}</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  // ネイティブのラジオボタンなので、矢印キーでの移動・未選択のまま送信したときの案内はブラウザに任せられる
  const categoryGrid = (
    <fieldset>
      <legend className="mb-2 text-sm leading-none font-medium">カテゴリー</legend>
      <div className="grid grid-cols-4 gap-2">
        {categoriesFor(type).map((cat) => (
          <label
            key={cat.value}
            className="relative flex min-h-15 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-border bg-card px-1 py-2 text-center text-xs text-card-foreground has-checked:border-primary has-checked:bg-primary/10 has-checked:font-bold has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2"
          >
            <input
              type="radio"
              name={fieldId("category")}
              value={cat.value}
              checked={category === cat.value}
              onChange={() => setCategory(cat.value)}
              required
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <cat.icon className="h-5 w-5" aria-hidden="true" />
            {cat.label}
          </label>
        ))}
      </div>
    </fieldset>
  )

  const descriptionField = (
    <div className="space-y-2">
      <Label htmlFor={fieldId("description")}>詳細 (任意)</Label>
      <Input
        id={fieldId("description")}
        placeholder="取引の詳細"
        className={cn(isSheet && "h-11")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
    </div>
  )

  const dateField = (
    <div className="space-y-2">
      <Label id={fieldId("date-label")} htmlFor={fieldId("date")}>
        日付
      </Label>
      <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
        <PopoverTrigger asChild>
          <Button
            id={fieldId("date")}
            // 「日付」だけでなく、選んでいる日付も読み上げる
            aria-labelledby={`${fieldId("date-label")} ${fieldId("date-value")}`}
            variant="outline"
            className={cn("w-full justify-start text-left font-normal", isSheet && "h-11")}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            <span id={fieldId("date-value")}>{format(date, isSheet ? "M月d日" : "yyyy年MM月dd日", { locale: ja })}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            mode="single"
            selected={date}
            onSelect={(d) => {
              if (d) setDate(d)
              setIsCalendarOpen(false)
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  )

  if (isSheet) {
    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        {typeField}
        {amountField}
        {categoryGrid}
        <div className="grid grid-cols-[2fr_3fr] gap-3">
          {dateField}
          {descriptionField}
        </div>
        <Button type="submit" className="h-12 w-full text-base" disabled={!!amountError || isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-1 h-5 w-5 animate-spin" /> : <PlusCircle className="mr-1 h-5 w-5" />}
          記録する
        </Button>
      </form>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {amountField}
      {typeField}
      {categorySelect}
      {descriptionField}
      {dateField}

      <Button type="submit" className="w-full" disabled={!!amountError || isSubmitting}>
        {isEditing ? <Save className="mr-2 h-4 w-4" /> : <PlusCircle className="mr-2 h-4 w-4" />}
        {isEditing ? "保存" : "追加"}
      </Button>
    </form>
  )
}
