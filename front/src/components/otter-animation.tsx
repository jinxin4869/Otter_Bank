"use client"

import { useEffect, useState, type ReactNode } from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"
import type { OtterGrowthStage } from "@/types/achievement"
import { TIER_CONFIG, TierIcon } from "@/lib/tier"

// カワウソの気分。excited は実績解除直後、sleeping は長期未ログイン時に使用する
export type OtterMood = "happy" | "neutral" | "sad" | "excited" | "sleeping"

// 画像の代替テキスト（スクリーンリーダー向け）
const MOOD_ALT: Record<OtterMood, string> = {
  happy: "喜んでいるカワウソ",
  neutral: "落ち着いているカワウソ",
  sad: "心配しているカワウソ",
  excited: "大喜びしているカワウソ",
  sleeping: "眠っているカワウソ",
}

type OtterAnimationProps = {
  mood: OtterMood
  customMessage?: string
  // 解除実績数に応じた成長ステージ。未取得（読み込み中）は undefined とし、none と区別する
  growthStage?: OtterGrowthStage
  // 渡すと、カワウソの右に並べる（ダッシュボードの「今月あと○円」）
  children?: ReactNode
}

// 各 mood のセリフ候補。表示時にランダムで1つ選ぶことで単調さを避ける
const MOOD_MESSAGES: Record<OtterMood, string[]> = {
  happy: [
    "お金が貯まってきたね！このまま頑張ろう！",
    "いい調子だよ！貯金が増えてきたね🦦",
    "順調そのもの！この調子でいこう！",
    "やったね、黒字だよ！えらいえらい！",
  ],
  neutral: [
    "収支のバランスが取れているよ。もう少し節約できるといいね！",
    "まずまずかな。無理なく続けていこう！",
    "悪くないバランスだね。この調子でいこう。",
    "今のところ安定してるよ。油断は禁物！",
  ],
  sad: [
    "支出が多いみたい...節約を心がけよう。",
    "ちょっと使いすぎかも？一緒に見直そう。",
    "うーん、今月は赤字だね...次は頑張ろう。",
    "お財布がさみしそう...無駄遣いに気をつけて。",
  ],
  excited: [
    "やったー！実績解除だよ！すごいすごい！🎉",
    "おめでとう！新しいバッジをゲットしたね！",
    "うわーい！また一つ達成したね！最高！",
    "きみは本当にすごいよ！どんどんいこう！",
  ],
  sleeping: [
    "すぴー...zzz",
    "ふぁ...おかえり。ちょっとうたた寝してたよ...",
    "んん...久しぶりだね。会いたかったよ。",
    "zzz...あ、起きた！また一緒に頑張ろう！",
  ],
}

export default function OtterAnimation({ mood, customMessage, growthStage, children }: OtterAnimationProps) {
  const [message, setMessage] = useState("")
  const [isAnimating, setIsAnimating] = useState(false)

  useEffect(() => {
    if (customMessage) {
      setMessage(customMessage)
    } else {
      const pool = MOOD_MESSAGES[mood]
      setMessage(pool[Math.floor(Math.random() * pool.length)])
    }

    setIsAnimating(true)
    const timer = setTimeout(() => {
      setIsAnimating(false)
    }, 1000)

    return () => clearTimeout(timer)
  }, [mood, customMessage])

  // 装備の見た目（none と読み込み中は装備なし）。装備画像の素材ができるまでは、
  // ティア色のリング枠と右下のバッジで表す。表情（mood）とは独立した軸として重ねる
  const equipment = growthStage && growthStage !== "none" ? TIER_CONFIG[growthStage] : null
  const equipmentLabel = equipment ? `${equipment.label}装備` : null

  return (
    <div className="flex flex-col items-center w-full" data-growth-stage={growthStage}>
      <div className={cn("mb-2", children && "mb-4 flex w-full items-center gap-4 sm:gap-8")}>
        <div
          className={cn(
            "relative h-32 w-32 shrink-0 transition-all duration-500",
            children && "h-24 w-24 sm:h-32 sm:w-32",
            equipment && ["rounded-full ring-4 ring-offset-2 ring-offset-background", equipment.ring],
            isAnimating && (mood === "happy" || mood === "sad") && "animate-pulse",
            isAnimating && mood === "excited" && "animate-bounce",
            // sleeping はアニメーションなし（静止させて就寝感を演出する）
          )}
        >
          <Image
            src={`/otter/mood/${mood}.png`}
            alt={MOOD_ALT[mood]}
            fill
            className={cn("object-contain transition-all duration-300", isAnimating && "scale-110")}
          />
          {equipment && growthStage && growthStage !== "none" && (
            <span
              role="img"
              aria-label={`成長ステージ: ${equipmentLabel}`}
              title={equipmentLabel ?? undefined}
              className={cn(
                "absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 shadow-sm",
                equipment.bg,
                equipment.text,
                equipment.border,
              )}
            >
              <TierIcon tier={growthStage} className="h-4 w-4" />
            </span>
          )}
        </div>
        {children && <div className="min-w-0 flex-1">{children}</div>}
      </div>
      <div
        className={cn(
          "bg-primary/10 p-2 rounded-lg w-full text-center text-sm",
          mood === "happy" && "bg-category-4/15",
          mood === "neutral" && "bg-muted",
          mood === "sad" && "bg-category-6/15",
          mood === "excited" && "bg-category-2/20",
          mood === "sleeping" && "bg-secondary",
        )}
      >
        <p className="text-center">{message}</p>
      </div>
    </div>
  )
}
