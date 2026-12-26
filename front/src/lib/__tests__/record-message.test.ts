import { getRecordMessage } from "@/lib/record-message"

const today = new Date(2026, 11, 26)
const summary = [
  { month: "2026-11", income: 1, expense: 1 },
  { month: "2026-12", income: 248000, expense: 102830 },
]
const expense = { amount: 1280, transaction_type: "expense" as const, category: "food", date: "2026-12-26" }

describe("getRecordMessage", () => {
  it("支出は、記録した分を足した今月の支出の合計を伝える", () => {
    expect(getRecordMessage(expense, summary, today)).toEqual({
      title: "食費 1,280円、記録したよ",
      description: "今月の支出は 104,110円",
    })
  })

  it("収入は、記録した分を足した今月の収入の合計を伝える", () => {
    const income = { ...expense, amount: 2000, transaction_type: "income" as const, category: "salary" }
    expect(getRecordMessage(income, summary, today)).toEqual({
      title: "給料 2,000円、記録したよ",
      description: "今月の収入は 250,000円",
    })
  })

  it("今月以外の日付なら、合計ではなく記録した日を伝える", () => {
    expect(getRecordMessage({ ...expense, date: "2026-11-03" }, summary, today).description).toBe("2026年11月3日の分だよ")
  })

  it("月ごとの集計を受け取れていなければ、合計を出さない", () => {
    expect(getRecordMessage(expense, [], today)).toEqual({ title: "食費 1,280円、記録したよ" })
  })
})
