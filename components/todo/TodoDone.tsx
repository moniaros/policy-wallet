"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { updateTaskStatus } from "@/app/(protected)/tasks/taskActions"

/** Ticks off a reminder the person saved from a policy. */
export function TodoDone({ taskId, copy }: { taskId: string; copy: { label: string; aria: string; failed: string } }) {
    const [pending, start] = useTransition()
    const router = useRouter()
    const Icon = pending ? Loader2 : Check
    return (
        <button
            type="button"
            disabled={pending}
            aria-label={copy.aria}
            className="pw-soft-button shrink-0"
            onClick={() =>
                start(async () => {
                    const result = await updateTaskStatus(taskId, "completed").catch(() => null)
                    if (result?.success) router.refresh()
                    else toast.error(copy.failed)
                })
            }
        >
            <Icon className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} aria-hidden="true" />
            {copy.label}
        </button>
    )
}
