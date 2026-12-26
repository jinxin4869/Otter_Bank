import type { ReactNode } from "react"
import type { Viewport } from "next"

// 金額を入力するとき、数字キーボードが記録シートに重ならないよう、画面の高さをキーボードの分だけ縮める
// （対応ブラウザのみ。iOS の Safari は未対応で、これまでどおりの動きになる）
export const viewport: Viewport = { interactiveWidget: "resizes-content" }

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return children
}
