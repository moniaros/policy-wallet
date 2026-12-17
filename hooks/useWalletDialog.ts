"use client"

import { useEffect } from "react"
import { useDialog } from "./useDialog"

/** For wallet dialogs rendered outside the page shell in a body portal. */
export function useWalletDialog(onClose: () => void, isOpen: boolean, covered = false) {
    useEffect(() => {
        if (!isOpen) return
        const shell = document.querySelector<HTMLElement>("[data-workspace]")
        const wasInert = shell?.inert
        const overflow = document.body.style.overflow
        if (shell) shell.inert = true
        document.body.style.overflow = "hidden"
        return () => {
            if (shell) shell.inert = Boolean(wasInert)
            document.body.style.overflow = overflow
        }
    }, [isOpen])
    return useDialog<HTMLDivElement>(onClose, isOpen && !covered)
}
