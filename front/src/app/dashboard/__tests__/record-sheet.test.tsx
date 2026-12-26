import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import RecordSheet from "@/app/dashboard/_components/record-sheet"

// page.test.tsx と違い、Radix の Popover とカレンダーを差し替えない。
// Dialog と Popover の内部パッケージ（react-dismissable-layer）の版がずれると、互いの重なりを知らず、
// 日付を押したつもりがダイアログの外側を押した扱いになって閉じる。userEvent は pointer-events を見るので検出できる
describe("RecordSheet の日付選択", () => {
  it("カレンダーで日付を選んでもシートは閉じず、入力が残る", async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockResolvedValue(true)
    render(<RecordSheet onSubmit={onSubmit} />)
    await user.click(screen.getByRole("button", { name: "記録する" }))
    await user.type(screen.getByLabelText("金額（円）"), "1280")
    await user.click(screen.getByRole("radio", { name: "食費" }))

    await user.click(screen.getByRole("button", { name: /^日付 / }))
    const calendar = document.querySelector<HTMLElement>('[data-slot="popover-content"]')!
    await user.click(within(calendar).getByText("15"))

    const sheet = within(screen.getByRole("dialog"))
    expect(sheet.getByRole("button", { name: /^日付 \d+月15日$/ })).toBeInTheDocument()
    await user.click(sheet.getByRole("button", { name: "記録する" }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1280, category: "food", date: expect.stringMatching(/-15$/) })
    )
  })
})
