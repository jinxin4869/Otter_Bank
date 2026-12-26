import { format, parseISO } from "date-fns"
import type { TransactionParams } from "@/lib/api"
import type { MonthlySummary } from "@/types/transaction"
import { getCategoryLabel } from "@/lib/transaction-categories"

export type RecordMessage = { title: string; description?: string }

/**
 * 取引を記録した直後の一言。summaryBefore は記録する前の月ごとの集計で、
 * 記録した分を足して今月の合計を出す（取り直しを待たずに見せるため）。支出が多くても責めない
 */
export function getRecordMessage(
  params: Pick<TransactionParams, "amount" | "transaction_type" | "category" | "date">,
  summaryBefore: MonthlySummary[],
  today: Date
): RecordMessage {
  const { amount, transaction_type: type, category, date } = params
  const title = `${getCategoryLabel(category, type)} ${amount.toLocaleString()}円、記録したよ`

  const thisMonth = format(today, "yyyy-MM")
  if (!date.startsWith(thisMonth)) {
    return { title, description: `${format(parseISO(date), "yyyy年M月d日")}の分だよ` }
  }

  // 集計をまだ受け取れていないときは、間違った合計を出さない
  const month = summaryBefore.find((m) => m.month === thisMonth)
  if (!month) return { title }
  return type === "expense"
    ? { title, description: `今月の支出は ${(month.expense + amount).toLocaleString()}円` }
    : { title, description: `今月の収入は ${(month.income + amount).toLocaleString()}円` }
}
