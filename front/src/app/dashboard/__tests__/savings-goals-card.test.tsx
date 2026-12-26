import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import SavingsGoalsCard from "@/app/dashboard/_components/savings-goals-card"
import { toast } from "sonner"
import type { SavingsGoal } from "@/types/savings-goal"

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

const trip: SavingsGoal = { id: "1", title: "沖縄旅行", targetAmount: 100000, currentAmount: 40000, deadline: "2027-03-31" }

const setup = (goals: SavingsGoal[] | null, hasError = false) => {
  const props = {
    onRetry: jest.fn(),
    onCreate: jest.fn().mockResolvedValue(true),
    onUpdate: jest.fn().mockResolvedValue(true),
    onDeposit: jest.fn(),
    onDelete: jest.fn().mockResolvedValue(true),
  }
  render(<SavingsGoalsCard goals={goals} hasError={hasError} {...props} />)
  return { user: userEvent.setup(), ...props }
}

describe("SavingsGoalsCard", () => {
  it("積み立てる金額だけを送り、サーバーが返した残りを伝える", async () => {
    const { user, onDeposit } = setup([trip])
    // 別の端末で 5,000 円積み立て済みだった場合
    onDeposit.mockResolvedValue({ ...trip, currentAmount: 55000 })
    await user.click(screen.getByRole("button", { name: "沖縄旅行に積み立てる" }))
    await user.type(screen.getByLabelText("積み立てる金額（円）"), "10,000")
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "積み立てる" }))
    expect(onDeposit).toHaveBeenCalledWith("1", 10000)
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(toast.success).toHaveBeenCalledWith(
      "沖縄旅行に 10,000円、積み立てたよ",
      expect.objectContaining({ description: "目標まであと 45,000円" })
    )
    await waitFor(() => expect(screen.getByRole("button", { name: "沖縄旅行に積み立てる" })).toHaveFocus())
  })

  it("編集では、変えた項目だけを送る", async () => {
    const { user, onUpdate } = setup([trip])
    await user.click(screen.getByRole("button", { name: "沖縄旅行を編集" }))
    await user.type(screen.getByLabelText("何のために貯める？"), "2027")
    await user.click(screen.getByRole("button", { name: "保存" }))
    expect(onUpdate).toHaveBeenCalledWith("1", { title: "沖縄旅行2027" })
  })

  it("目標を超える積み立ては、残りの金額を伝えて送らない", async () => {
    const { user, onDeposit } = setup([trip])
    await user.click(screen.getByRole("button", { name: "沖縄旅行に積み立てる" }))
    await user.type(screen.getByLabelText("積み立てる金額（円）"), "60001")
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "積み立てる" }))
    expect(screen.getByRole("alert")).toHaveTextContent("目標まであと 60,000円です")
    expect(onDeposit).not.toHaveBeenCalled()
  })

  it("保存に失敗したら、ダイアログを閉じずに入力を残す", async () => {
    const { user, onDeposit } = setup([trip])
    onDeposit.mockResolvedValue(null)
    await user.click(screen.getByRole("button", { name: "沖縄旅行に積み立てる" }))
    await user.type(screen.getByLabelText("積み立てる金額（円）"), "500")
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "積み立てる" }))
    expect(screen.getByLabelText("積み立てる金額（円）")).toHaveValue("500")
  })

  it("目標が無いときは最初の目標を決められ、足りない項目は欄ごとに伝える", async () => {
    const { user, onCreate } = setup([])
    await user.click(screen.getByRole("button", { name: "最初の目標を決める" }))
    await user.click(screen.getByRole("button", { name: "目標を追加" }))
    expect(screen.getAllByRole("alert")).toHaveLength(3) // 名前・目標の金額・期限
    expect(onCreate).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText("何のために貯める？"), "引っ越し")
    await user.type(screen.getByLabelText("目標の金額（円）"), "200000")
    await user.type(screen.getByLabelText("いつまでに？"), "2027-06-30")
    await user.click(screen.getByRole("button", { name: "目標を追加" }))
    expect(onCreate).toHaveBeenCalledWith({ title: "引っ越し", target_amount: 200000, current_amount: 0, deadline: "2027-06-30" })
  })

  it("達成した目標には積み立てるボタンを出さない", () => {
    setup([{ ...trip, currentAmount: 100000 }])
    expect(screen.getByText("達成！")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "沖縄旅行に積み立てる" })).toBeNull()
  })

  it("確認してから削除する", async () => {
    const { user, onDelete } = setup([trip])
    await user.click(screen.getByRole("button", { name: "沖縄旅行を編集" }))
    await user.click(screen.getByRole("button", { name: "この目標を削除" }))
    expect(onDelete).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "削除する" }))
    expect(onDelete).toHaveBeenCalledWith("1")
  })

  it("読み込めなかったら、もう一度読み込める", async () => {
    const { user, onRetry } = setup(null, true)
    await user.click(screen.getByRole("button", { name: "もう一度読み込む" }))
    expect(onRetry).toHaveBeenCalled()
  })
})
