import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import DashboardPage from "@/app/dashboard/page"
import { api } from "@/lib/api"

const refetch = jest.fn()
let summary: { growthStage: { stage: string } } | null = null

const push = jest.fn()
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
jest.mock("next/dynamic", () => () => () => null)
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
type AuthState = {
  user: { lastSignInAt: null } | null
  token: string | null
  isLoading: boolean
  isAuthenticated: boolean
  hasLoggedOut: boolean
}
const signedIn: AuthState = {
  user: { lastSignInAt: null },
  token: "test-token",
  isLoading: false,
  isAuthenticated: true,
  hasLoggedOut: false,
}
let authState: AuthState = signedIn
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => authState }))
jest.mock("@/hooks/useAchievements", () => ({
  useAchievements: () => ({ achievements: [], achievementSummary: summary, refetch }),
}))
jest.mock("@/lib/api", () => ({
  api: {
    transactions: { list: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn(), monthlySummary: jest.fn() },
    budgets: { current: jest.fn(), create: jest.fn(), update: jest.fn() },
    savingsGoals: { list: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  },
}))
jest.mock("@/components/tutorial", () => ({ Tutorial: () => null }))
// 日付の選択は Radix の Popover + カレンダー操作になるため、固定日を選ぶボタンに差し替える
jest.mock("@/components/ui/popover", () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
jest.mock("@/components/ui/calendar", () => ({
  Calendar: ({ onSelect }: { onSelect: (d: Date) => void }) => (
    <button type="button" onClick={() => onSelect(new Date(2020, 0, 15))}>
      2020-01-15 を選ぶ
    </button>
  ),
}))
jest.mock("@/components/achievement-unlock-modal", () => ({ AchievementUnlockModal: () => null }))
// Radix の Select は jsdom で操作しづらいため、ネイティブの select に差し替える
jest.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value }: { value: string }) => <option value={value}>{value}</option>,
}))

const create = api.transactions.create as jest.Mock
const list = api.transactions.list as jest.Mock
const update = api.transactions.update as jest.Mock
const monthlySummary = api.transactions.monthlySummary as jest.Mock
const currentBudget = api.budgets.current as jest.Mock

const noBudget = { budget: null, total_expense: "0.0", previous_amount: null, newly_unlocked_achievements: [] }

beforeEach(() => {
  currentBudget.mockReset().mockResolvedValue(noBudget)
  ;(api.savingsGoals.list as jest.Mock).mockReset().mockResolvedValue([])
})

const apiTransaction = {
  id: 1, amount: 500, description: "", transaction_type: "expense", category: "food",
  date: "2026-09-21", created_at: "2026-09-21T00:00:00Z", updated_at: "2026-09-21T00:00:00Z",
}
const unlocked = {
  id: 1, title: "はじめての貯金", description: "d", tier: "bronze", category: "savings", reward: "", image_url: null,
}

const submitTransaction = async () => {
  const { container } = render(<DashboardPage />)
  await waitFor(() => expect(list).toHaveBeenCalled())
  fireEvent.change(container.querySelector("#amount")!, { target: { value: "500" } })
  // 取引フォームのカテゴリ選択（food の option を持つ select）
  const categorySelect = Array.from(container.querySelectorAll("select")).find((el) =>
    el.querySelector('option[value="food"]')
  )!
  fireEvent.change(categorySelect, { target: { value: "food" } })
  fireEvent.click(screen.getByRole("button", { name: /登録|追加|保存/ }))
  return container
}

describe("DashboardPage 実績解除後の再取得", () => {
  beforeEach(() => {
    refetch.mockReset()
    create.mockReset()
    list.mockReset()
    list.mockResolvedValue({ transactions: [] })
    summary = { growthStage: { stage: "bronze" } }
    jest.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => jest.restoreAllMocks())

  it("実績が解除されたら silent で再取得する", async () => {
    create.mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [unlocked] })
    await submitTransaction()
    await waitFor(() => expect(refetch).toHaveBeenCalledWith({ silent: true }))
  })

  it("実績が解除されなければ再取得しない", async () => {
    create.mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [] })
    await submitTransaction()
    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(refetch).not.toHaveBeenCalled()
  })

  it("取得済みの成長ステージをカワウソへ渡す", async () => {
    const { container } = render(<DashboardPage />)
    await waitFor(() => expect(list).toHaveBeenCalled())
    expect(container.querySelector("[data-growth-stage]")).toHaveAttribute("data-growth-stage", "bronze")
  })

  it("実績サマリー未取得の間は成長ステージを渡さない", async () => {
    summary = null
    const { container } = render(<DashboardPage />)
    await waitFor(() => expect(list).toHaveBeenCalled())
    expect(container.querySelector("[data-growth-stage]")).toBeNull()
  })
})

describe("DashboardPage 記録シート", () => {
  const { toast } = jest.requireMock("sonner") as { toast: { success: jest.Mock } }

  beforeEach(() => {
    create.mockReset()
    list.mockReset()
    list.mockResolvedValue({ transactions: [] })
    toast.success.mockClear()
    jest.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => jest.restoreAllMocks())

  const recordInSheet = async () => {
    render(<DashboardPage />)
    await waitFor(() => expect(list).toHaveBeenCalled())
    await act(async () => {}) // 月ごとの集計の反映を待つ
    await fillAndSubmit()
  }

  const fillAndSubmit = async () => {
    fireEvent.click(screen.getByRole("button", { name: "記録する" }))
    const sheet = within(await screen.findByRole("dialog"))
    expect(sheet.getByLabelText("金額（円）")).toHaveFocus()
    fireEvent.change(sheet.getByLabelText("金額（円）"), { target: { value: "1280" } })
    fireEvent.click(sheet.getByRole("radio", { name: "食費" }))
    fireEvent.click(sheet.getByRole("button", { name: "記録する" }))
    await waitFor(() => expect(create).toHaveBeenCalled())
  }

  it("金額とカテゴリーを選んで記録すると、シートを閉じて一言を出す", async () => {
    create.mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [] })
    await recordInSheet()

    expect(create).toHaveBeenCalledWith(
      "test-token",
      expect.objectContaining({ amount: 1280, transaction_type: "expense", category: "food" })
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(toast.success).toHaveBeenCalledWith("食費 1,280円、記録したよ", expect.anything())
  })

  it("実績が解除されたときは、解除の知らせだけを出す", async () => {
    create.mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [unlocked] })
    await recordInSheet()

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith("実績解除: はじめての貯金", expect.anything())
  })

  it("続けて記録したときは、直前の分が入っていない古い合計を出さない", async () => {
    const now = new Date()
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    monthlySummary.mockReset()
    monthlySummary.mockResolvedValueOnce([{ month, income: 0, expense: 1000 }])
    monthlySummary.mockReturnValue(new Promise(() => {})) // 記録後の取り直しがまだ終わらない
    create.mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [] })

    await recordInSheet()
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.success.mock.calls[0][1].description).toBe("今月の支出は 2,280円")

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await fillAndSubmit()
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2))
    expect(toast.success.mock.calls[1][1].description).toBeUndefined()
    monthlySummary.mockReset()
  })

  it("カテゴリーを選ばずに記録しようとしても、送信しない", async () => {
    render(<DashboardPage />)
    fireEvent.click(await screen.findByRole("button", { name: "記録する" }))
    const sheet = within(await screen.findByRole("dialog"))
    fireEvent.change(sheet.getByLabelText("金額（円）"), { target: { value: "1280" } })
    fireEvent.click(sheet.getByRole("button", { name: "記録する" }))
    expect(create).not.toHaveBeenCalled()
  })

  it("送信中は Esc を押しても閉じない", async () => {
    let finish: (v: unknown) => void = () => {}
    create.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await recordInSheet()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    finish({ transaction: apiTransaction, newly_unlocked_achievements: [] })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("記録に失敗したら、シートを閉じずに入力を残す", async () => {
    create.mockRejectedValue(new Error("サーバーエラー"))
    await recordInSheet()

    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "記録する" })).toBeEnabled())
    expect(screen.getByLabelText("金額（円）")).toHaveValue("1280")
    expect(toast.success).not.toHaveBeenCalled()
  })
})

describe("DashboardPage 未ログイン時の遷移", () => {
  const signedOut = { user: null, token: null, isLoading: false, isAuthenticated: false }

  beforeEach(() => {
    push.mockReset()
    list.mockReset()
  })

  afterEach(() => {
    authState = signedIn
  })

  it("未ログインで来たらログイン画面へ移動する", async () => {
    authState = { ...signedOut, hasLoggedOut: false }
    render(<DashboardPage />)
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"))
  })

  it("自分でログアウトした直後はログイン画面へ移動しない（遷移先は useAuth がトップにする）", async () => {
    authState = { ...signedOut, hasLoggedOut: true }
    render(<DashboardPage />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(push).not.toHaveBeenCalledWith("/login")
  })
})

describe("DashboardPage 取引の編集", () => {
  // 表示中の期間（今月）に入るよう、今日の日付の取引にする
  const today = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  const existing = { ...apiTransaction, id: 7, amount: 500, date: todayStr }

  beforeEach(() => {
    refetch.mockReset()
    update.mockReset()
    list.mockReset()
    list.mockResolvedValue({ transactions: [existing] })
    summary = null
    jest.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => jest.restoreAllMocks())

  const openEditDialog = async () => {
    render(<DashboardPage />)
    fireEvent.click(await screen.findByRole("button", { name: /を編集$/ }))
    return screen.findByRole("dialog")
  }

  it("編集ダイアログに現在の値が入り、保存すると PATCH して一覧を更新する", async () => {
    update.mockResolvedValue({
      transaction: { ...existing, amount: 1200 },
      newly_unlocked_achievements: [],
    })
    const dialog = await openEditDialog()
    // 更新後は表示中の期間を取り直すので、サーバーも更新後の値を返すようにする
    list.mockResolvedValue({ transactions: [{ ...existing, amount: 1200 }] })
    const amountInput = dialog.querySelector("#edit-amount") as HTMLInputElement
    expect(amountInput.value).toBe("500")

    fireEvent.change(amountInput, { target: { value: "1200" } })
    fireEvent.click(screen.getByRole("button", { name: "保存" }))

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("test-token", "7", {
        amount: 1200,
        transaction_type: "expense",
        category: "food",
        description: "",
        date: todayStr,
      })
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    // 一覧の行が新しい金額に置き換わる（収支カードにも同じ金額が出るので、編集ボタンのある行の中で探す）
    const row = screen.getByRole("button", { name: /を編集$/ }).parentElement!
    expect(within(row).getByText("-1,200 円")).toBeInTheDocument()
  })

  it("編集・削除ボタンは行ごとに区別できる名前を持つ", async () => {
    render(<DashboardPage />)
    const [month, day] = [today.getMonth() + 1, today.getDate()]
    expect(await screen.findByRole("button", { name: `${month}月${day}日の食費を編集` })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: `${month}月${day}日の食費を削除` })).toBeInTheDocument()
  })

  it("取引を削除したら、実績を silent で取り直す", async () => {
    ;(api.transactions.delete as jest.Mock).mockResolvedValue(undefined)
    render(<DashboardPage />)
    fireEvent.click(await screen.findByRole("button", { name: /を削除$/ }))
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }))

    await waitFor(() => expect(refetch).toHaveBeenCalledWith({ silent: true }))
    expect(api.transactions.delete).toHaveBeenCalledWith("test-token", "7")
  })

  it("表示中の期間の外へ日付を移したら、そのことをトーストで伝える", async () => {
    update.mockImplementation(async (_t: string, _id: string, params: { date: string }) => ({
      transaction: { ...existing, date: params.date },
      newly_unlocked_achievements: [],
    }))
    const { toast } = jest.requireMock("sonner") as { toast: { success: jest.Mock } }
    toast.success.mockClear()
    const dialog = await openEditDialog()

    fireEvent.click(within(dialog).getByRole("button", { name: "2020-01-15 を選ぶ" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }))

    await waitFor(() => expect(update).toHaveBeenCalledWith("test-token", "7", expect.objectContaining({ date: "2020-01-15" })))
    expect(toast.success).toHaveBeenCalledWith("取引を更新しました", { description: "表示中の期間の外に移動しました" })
  })

  it("更新に失敗したらダイアログを閉じない", async () => {
    update.mockRejectedValue(new Error("サーバーエラー"))
    await openEditDialog()
    fireEvent.click(screen.getByRole("button", { name: "保存" }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("更新で実績が解除されたら silent で再取得する", async () => {
    update.mockResolvedValue({ transaction: existing, newly_unlocked_achievements: [unlocked] })
    await openEditDialog()
    fireEvent.click(screen.getByRole("button", { name: "保存" }))

    await waitFor(() => expect(refetch).toHaveBeenCalledWith({ silent: true }))
  })
})

describe("DashboardPage 期間ごとの取得", () => {
  const today = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const thisMonth = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`

  beforeEach(() => {
    list.mockReset()
    monthlySummary.mockReset()
    list.mockResolvedValue({ transactions: [], has_more: false })
    monthlySummary.mockResolvedValue([])
    summary = null
  })

  it("表示中の月の初日から末日までを指定して取得する", async () => {
    render(<DashboardPage />)
    await waitFor(() => expect(list).toHaveBeenCalled())
    const [, range] = list.mock.calls[0]
    expect(range.startDate).toBe(`${thisMonth}-01`)
    expect(range.endDate.startsWith(thisMonth)).toBe(true)
  })

  it("前の月へ移ると、その月を取得する", async () => {
    render(<DashboardPage />)
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole("button", { name: "前へ" }))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(list.mock.calls[1][1].startDate).not.toBe(`${thisMonth}-01`)
  })

  it("カワウソの気分は、表示中の期間ではなく今月の集計で決める", async () => {
    monthlySummary.mockResolvedValue([{ month: thisMonth, income: 1000, expense: 5000 }])
    render(<DashboardPage />)
    expect(await screen.findByAltText("心配しているカワウソ")).toBeInTheDocument()
  })

  it("合計カードは、件数上限で切られた一覧ではなくサーバーの期間全体の合計を使う", async () => {
    list.mockResolvedValue({
      transactions: [],
      has_more: true,
      summary: { total_income: "250000.0", total_expense: "12345.0", balance: "237655.0" },
    })
    render(<DashboardPage />)
    expect(await screen.findByText("+250,000円")).toBeInTheDocument()
    expect(screen.getByText("−12,345円")).toBeInTheDocument()
  })

  it("件数上限で一部しか受け取れなかったときは、そのことを表示する", async () => {
    list.mockResolvedValue({ transactions: [], has_more: true })
    render(<DashboardPage />)
    expect(await screen.findByRole("status")).toHaveTextContent("一部だけを表示しています")
  })
})

describe("DashboardPage 今月の予算", () => {
  const today = new Date()
  const budget = { id: 3, year: today.getFullYear(), month: today.getMonth() + 1, amount: "150000.0" }

  beforeEach(() => {
    refetch.mockReset()
    list.mockReset()
    list.mockResolvedValue({ transactions: [] })
    monthlySummary.mockReset()
    monthlySummary.mockResolvedValue([])
    summary = null
  })

  it("残りは、表示中の期間ではなく今月の支出から計算する", async () => {
    currentBudget.mockResolvedValue({ ...noBudget, budget, total_expense: "100000.0" })
    render(<DashboardPage />)
    expect(await screen.findByText("50,000円")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "前へ" }))
    expect(screen.getByText("50,000円")).toBeInTheDocument()
  })

  it("取引を削除したら、残りを取り直す", async () => {
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`
    list.mockResolvedValue({ transactions: [{ ...apiTransaction, date: day }] })
    ;(api.transactions.delete as jest.Mock).mockResolvedValue(undefined)
    currentBudget.mockResolvedValueOnce({ ...noBudget, budget, total_expense: "100000.0" })
    currentBudget.mockResolvedValue({ ...noBudget, budget, total_expense: "99500.0" })
    render(<DashboardPage />)
    expect(await screen.findByText("50,000円")).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: /を削除$/ }))
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }))
    expect(await screen.findByText("50,500円")).toBeInTheDocument()
  })

  it("取り直しに失敗したら、金額が古いかもしれないことを伝える", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    currentBudget.mockResolvedValueOnce({ ...noBudget, budget, total_expense: "100000.0" })
    currentBudget.mockRejectedValue(new Error("サーバーエラー"))
    create.mockReset().mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [] })
    await submitTransaction()
    expect(await screen.findByText(/残りの金額が古いかもしれません/)).toBeInTheDocument()
    jest.restoreAllMocks()
  })

  it("同じ実績の解除が 2 回届いても、1 回だけ知らせる", async () => {
    const { toast } = jest.requireMock("sonner") as { toast: { success: jest.Mock } }
    toast.success.mockClear()
    currentBudget.mockResolvedValue({ ...noBudget, newly_unlocked_achievements: [unlocked] })
    create.mockReset().mockResolvedValue({ transaction: apiTransaction, newly_unlocked_achievements: [unlocked] })
    await submitTransaction()
    await waitFor(() => expect(currentBudget).toHaveBeenCalledTimes(2))
    expect(toast.success.mock.calls.filter(([title]) => title === "実績解除: はじめての貯金")).toHaveLength(1)
  })

  it("開いたときに先月の結果で実績が解除されたら知らせる", async () => {
    currentBudget.mockResolvedValue({ ...noBudget, newly_unlocked_achievements: [unlocked] })
    render(<DashboardPage />)
    await waitFor(() => expect(refetch).toHaveBeenCalledWith({ silent: true }))
  })

  it("予算が無ければ前の月の金額を初期値にして、設定すると残りを出す", async () => {
    currentBudget.mockResolvedValue({ ...noBudget, previous_amount: "80000.0" })
    ;(api.budgets.create as jest.Mock).mockResolvedValue({ budget: { ...budget, amount: "80000.0" }, newly_unlocked_achievements: [] })
    render(<DashboardPage />)
    expect(await screen.findByLabelText("今月の予算（円）")).toHaveValue("80000")
    fireEvent.click(screen.getByRole("button", { name: "この予算で始める" }))

    expect(await screen.findByText("今月あと")).toBeInTheDocument()
    expect(api.budgets.create).toHaveBeenCalledWith("test-token", { year: budget.year, month: budget.month, amount: 80000 })
  })

  it("予算を読み込めなかったら、もう一度読み込める", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    currentBudget.mockRejectedValueOnce(new Error("サーバーエラー"))
    render(<DashboardPage />)
    fireEvent.click(await screen.findByRole("button", { name: "もう一度読み込む" }))
    expect(await screen.findByLabelText("今月の予算（円）")).toBeInTheDocument()
    jest.restoreAllMocks()
  })
})
