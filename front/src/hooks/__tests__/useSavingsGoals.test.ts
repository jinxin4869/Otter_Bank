import { act, renderHook, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import { useSavingsGoals } from "@/hooks/useSavingsGoals"
import { api } from "@/lib/api"

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/lib/api", () => ({
  api: { savingsGoals: { list: jest.fn(), create: jest.fn(), update: jest.fn(), deposit: jest.fn(), delete: jest.fn() } },
}))

const goalsApi = api.savingsGoals as unknown as Record<"list" | "create" | "update" | "deposit" | "delete", jest.Mock>
const goal = (id: number, current: number) => ({
  id, title: `目標${id}`, target_amount: "100000.0", current_amount: String(current), deadline: "2027-03-31",
})
const unlocked = { id: 9, title: "目標達成者", description: "", tier: "gold", category: "special", reward: "", image_url: null }
const onUnlocked = jest.fn()

const setup = async () => {
  const hook = renderHook(() => useSavingsGoals("t", true, onUnlocked))
  await waitFor(() => expect(hook.result.current.goals).toHaveLength(2))
  return hook
}

describe("useSavingsGoals", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, "error").mockImplementation(() => {})
    goalsApi.list.mockResolvedValue([goal(1, 40000), goal(2, 0)])
  })
  afterEach(() => (console.error as jest.Mock).mockRestore())

  it("積み立てたら、サーバーが返した金額に置き換えて、解除を知らせる", async () => {
    const { result } = await setup()
    goalsApi.deposit.mockResolvedValue({ savings_goal: goal(1, 55000), newly_unlocked_achievements: [unlocked] })
    await act(async () => void (await result.current.depositToGoal("1", 5000)))
    expect(goalsApi.deposit).toHaveBeenCalledWith("t", "1", 5000)
    expect(result.current.goals?.map((g) => g.currentAmount)).toEqual([55000, 0])
    expect(onUnlocked).toHaveBeenCalledWith([expect.objectContaining({ title: "目標達成者" })])
  })

  it("追加は先頭に入れ、削除は取り除く", async () => {
    const { result } = await setup()
    goalsApi.create.mockResolvedValue({ savings_goal: goal(3, 0), newly_unlocked_achievements: [] })
    const params = { title: "目標3", target_amount: 1, current_amount: 0, deadline: "2027-03-31" }
    await act(async () => void (await result.current.createGoal(params)))
    goalsApi.delete.mockResolvedValue(undefined)
    await act(async () => void (await result.current.deleteGoal("1")))
    expect(result.current.goals?.map((g) => g.id)).toEqual(["3", "2"])
  })

  it("失敗したら false を返してトーストで知らせ、一覧は変えない", async () => {
    const { result } = await setup()
    goalsApi.update.mockRejectedValue(new Error("サーバーエラー"))
    let ok: boolean | undefined
    await act(async () => void (ok = await result.current.updateGoal("1", { title: "x" })))
    expect(ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith("貯金目標を保存できませんでした", { description: "サーバーエラー" })
    expect(result.current.goals?.[0].title).toBe("目標1")
  })

  it("積み立てたあとに届いた古い一覧で、金額を戻さない", async () => {
    const { result } = await setup()
    let finishOld: (v: unknown) => void = () => {}
    goalsApi.list.mockReturnValue(new Promise((resolve) => (finishOld = resolve)))
    act(() => result.current.reload())
    goalsApi.deposit.mockResolvedValue({ savings_goal: goal(1, 50000), newly_unlocked_achievements: [] })
    await act(async () => void (await result.current.depositToGoal("1", 10000)))
    await act(async () => finishOld([goal(1, 40000), goal(2, 0)]))
    expect(result.current.goals?.[0].currentAmount).toBe(50000)
  })
})
