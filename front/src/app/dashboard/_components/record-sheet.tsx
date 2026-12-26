"use client"

import { useRef, useState } from "react"
import { PlusCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import type { TransactionParams } from "@/lib/api"
import TransactionForm from "./transaction-form"

type RecordSheetProps = {
  // 登録に成功したら true を返す。成功したらシートを閉じ、失敗したら入力を残す
  onSubmit: (params: TransactionParams) => Promise<boolean>
}

/**
 * スマホ・タブレット用の記録ボタンと、下から出る入力欄。lg 以上では右側の「新規取引」カードを使うので出さない。
 * ボタンは sticky なので、ダッシュボードの一番下に置く（fixed と違い、フッターを隠さない）
 */
export default function RecordSheet({ onSubmit }: RecordSheetProps) {
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  const handleSubmit = async (params: TransactionParams) => {
    setIsSubmitting(true)
    try {
      const ok = await onSubmit(params)
      if (ok) setOpen(false)
      return ok
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    // 送信中は閉じない。閉じて開き直すと、前の送信の完了で入力中のシートが閉じたり、同じ内容を二重に送れたりする
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && setOpen(next)}>
      {/* data-record-bar: トーストをボタンの上に出すための目印（globals.css の --toast-bottom） */}
      <div
        data-record-bar
        className="sticky bottom-0 z-40 -mx-4 -mb-4 border-t border-border bg-background px-4 py-3 md:-mx-6 md:-mb-6 md:px-6 lg:hidden"
      >
        <DialogTrigger asChild>
          <Button className="h-12 w-full text-base">
            <PlusCircle className="mr-1 h-5 w-5" />
            記録する
          </Button>
        </DialogTrigger>
      </div>
      <DialogContent
        ref={contentRef}
        className="inset-x-0 top-auto bottom-0 mx-auto max-h-[92dvh] max-w-lg translate-x-0 translate-y-0 overflow-y-auto rounded-t-2xl rounded-b-none px-4 pt-5 pb-4 data-[state=closed]:slide-out-to-bottom data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-bottom data-[state=open]:zoom-in-100 motion-reduce:animate-none! [&>button]:top-1 [&>button]:right-1 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center"
        onOpenAutoFocus={(e) => {
          // 開いたらすぐ金額を打てるようにする（既定では先頭の「支出」ボタンに移る）
          e.preventDefault()
          contentRef.current?.querySelector<HTMLInputElement>("#sheet-amount")?.focus()
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle>取引を記録</DialogTitle>
          <DialogDescription className="sr-only">金額とカテゴリーを選んで記録します。</DialogDescription>
        </DialogHeader>
        <TransactionForm layout="sheet" onSubmit={handleSubmit} />
      </DialogContent>
    </Dialog>
  )
}
