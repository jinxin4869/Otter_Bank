import { getBudgetStatus } from "@/lib/budget-status"

const dec26 = new Date(2026, 11, 26)

describe("getBudgetStatus", () => {
  it("残りを、今日を含む残りの日数で割って 1 日あたりを出す", () => {
    expect(getBudgetStatus(150000, 102830, dec26)).toEqual({
      remaining: 47170,
      usedPercent: 69,
      daysLeft: 6,
      perDay: 7861,
      mood: "happy",
    })
  })

  it("月の経過より速く使っていたら neutral", () => {
    expect(getBudgetStatus(150000, 149000, dec26).mood).toBe("neutral")
    expect(getBudgetStatus(150000, 6000, new Date(2026, 11, 1)).mood).toBe("neutral")
  })

  it("ちょうど使い切っても超えたことにしない", () => {
    expect(getBudgetStatus(1000, 1000, new Date(2026, 11, 31))).toMatchObject({ remaining: 0, perDay: 0, daysLeft: 1, mood: "happy" })
  })

  it("超えたら残りはマイナス、棒は 100 で止め、1 日あたりは 0", () => {
    expect(getBudgetStatus(1000, 3000, dec26)).toMatchObject({ remaining: -2000, usedPercent: 100, perDay: 0, mood: "sad" })
  })
})
