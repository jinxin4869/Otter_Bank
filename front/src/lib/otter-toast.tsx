import Image from "next/image"
import { toast } from "sonner"

/** 記録や積み立てのたびに出す、カワウソの顔つきの短い一言。操作を止めないよう数秒で消える */
export function showOtterToast({ title, description }: { title: string; description?: string }) {
  toast.success(title, {
    description,
    duration: 3500,
    icon: <Image src="/otter/mood/happy.png" alt="" width={40} height={40} />,
    classNames: { icon: "size-10! mr-2!" },
  })
}
