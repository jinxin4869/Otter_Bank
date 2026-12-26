import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { formatYen } from "@/lib/yen"

type PeriodSummaryProps = { income: number; expense: number; balance: number }

// 0 円には符号を付けない
const signed = (sign: "+" | "−", amount: number) => `${amount === 0 ? "" : sign}${formatYen(amount)}`

/** 表示中の期間の収入・支出・収支。色だけに頼らず、符号でも区別する */
export default function PeriodSummary({ income, expense, balance }: PeriodSummaryProps) {
  const items = [
    { label: "収入", text: signed("+", income), className: "text-income" },
    { label: "支出", text: signed("−", expense), className: "text-expense" },
    {
      label: "収支",
      text: signed(balance < 0 ? "−" : "+", Math.abs(balance)),
      className: balance < 0 ? "text-expense" : "text-income",
    },
  ]
  return (
    <Card className="px-4 py-4 md:px-6">
      <dl className="grid gap-2 sm:grid-cols-3 sm:gap-6">
        {items.map((item) => (
          <div key={item.label} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className={cn("text-xl font-bold tabular-nums md:text-2xl", item.className)}>{item.text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
