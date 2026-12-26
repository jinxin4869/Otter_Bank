import { act, renderHook, waitFor } from "@testing-library/react"
import { useBudget } from "@/hooks/useBudget"
import { api } from "@/lib/api"

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/lib/api", () => ({ api: { budgets: { current: jest.fn(), create: jest.fn(), update: jest.fn() } } }))

const budgets = api.budgets as unknown as Record<"current" | "create" | "update", jest.Mock>
const onUnlocked = jest.fn()
const response = (amount: number) => ({
  budget: { id: 5, year: 2026, month: 12, amount: String(amount) },
  total_expense: "3000.0",
  previous_amount: null,
  newly_unlocked_achievements: [],
})

describe("useBudget", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 31, 23, 50), doNotFake: ["setTimeout", "setInterval", "queueMicrotask"] })
    budgets.current.mockReset().mockResolvedValue(response(50000))
    budgets.create.mockReset()
    budgets.update.mockReset()
  })
  afterEach(() => jest.useRealTimers())

  it("予算があれば変更（PATCH）する", async () => {
    budgets.update.mockResolvedValue({ budget: response(60000).budget })
    const { result } = renderHook(() => useBudget("t", true, onUnlocked))
    await waitFor(() => expect(result.current.current?.budget?.amount).toBe(50000))
    await act(async () => void (await result.current.saveBudget(60000)))
    expect(budgets.update).toHaveBeenCalledWith("t", "5", 60000)
    expect(result.current.current?.budget?.amount).toBe(60000)
  })

  it("開いたまま月が変わったら、先月の予算を書き換えずに今月の分を取り直す", async () => {
    const { result } = renderHook(() => useBudget("t", true, onUnlocked))
    await waitFor(() => expect(result.current.current?.budget).not.toBeNull())
    jest.setSystemTime(new Date(2027, 0, 1, 0, 5))
    budgets.current.mockResolvedValue({ ...response(0), budget: null, total_expense: "0.0", previous_amount: "50000.0" })

    let saved: boolean | undefined
    await act(async () => void (saved = await result.current.saveBudget(60000)))
    expect(saved).toBe(false)
    expect(budgets.update).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.current).toEqual({ budget: null, totalExpense: 0, previousAmount: 50000 }))
  })

  it("保存したあとに届いた古い応答で、保存した金額を戻さない", async () => {
    const { result } = renderHook(() => useBudget("t", true, onUnlocked))
    await waitFor(() => expect(result.current.current?.budget?.amount).toBe(50000))
    let finishOld: (v: unknown) => void = () => {}
    budgets.current.mockReturnValue(new Promise((resolve) => (finishOld = resolve)))
    act(() => result.current.reload())
    budgets.update.mockResolvedValue({ budget: response(60000).budget })
    await act(async () => void (await result.current.saveBudget(60000)))
    await act(async () => finishOld(response(50000)))
    expect(result.current.current?.budget?.amount).toBe(60000)
  })

  it("保存に失敗したら取り直す（別のタブで設定済みだった場合に抜け出せる）", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    budgets.current.mockResolvedValueOnce({ ...response(0), budget: null })
    budgets.create.mockRejectedValue(new Error("すでに登録されています"))
    const { result } = renderHook(() => useBudget("t", true, onUnlocked))
    await waitFor(() => expect(result.current.current).not.toBeNull())
    await act(async () => void (await result.current.saveBudget(1000)))
    await waitFor(() => expect(result.current.current?.budget?.amount).toBe(50000))
    jest.restoreAllMocks()
  })
})
