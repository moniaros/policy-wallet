"use client"
import { useActionState } from "react"
import { saveReview } from "./actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { translator } from "@/lib/i18n/review"

export function Form({
    children,
    remove = false,
    actionLabel = "save",
}: {
    children: React.ReactNode
    remove?: boolean
    actionLabel?: "checkNow" | "save" | "revoke" | "finishActivity" | "reopenActivity" | "requestCalendar" | "acceptCalendar" | "cancelCalendar" | "leaveCalendar"
}) {
    const [state, submit, pending] = useActionState(saveReview, "")
    const { language } = useLanguage()
    const t = translator(language)
    return (
        <form action={submit} className="mt-3 space-y-3">
            {children}
            <button type="submit" className={remove ? "pw-soft-button" : "pw-primary-button"} disabled={pending}>
                {pending ? t("saving") : remove ? t("remove") : t(actionLabel)}
            </button>
            <p role="status" className="text-sm">
                {state ? t(state) : null}
            </p>
        </form>
    )
}

export function Download({ text, name }: { text: string; name: string }) {
    const { language } = useLanguage()
    return (
        <button
            type="button"
            className="pw-soft-button"
            onClick={() => {
                if (name === "renewal") void interaction("report").catch(() => {})
                const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }))
                const a = document.createElement("a")
                a.href = url
                a.download = "PolicyWallet-" + name + ".txt"
                a.click()
                setTimeout(() => URL.revokeObjectURL(url), 2000)
            }}
        >
            {translator(language)("download")}
        </button>
    )
}

import { useState } from "react"
import { downloadRecord } from "./actions"
export function Attachment({ id }: { id: string }) {
    const { language } = useLanguage()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(false)
    return (
        <>
            <button
                type="button"
                className="pw-soft-button"
                disabled={busy}
                onClick={async () => {
                    setBusy(true)
                    setError(false)
                    try {
                        const r = await downloadRecord(id)
                        if (!r) throw Error()
                        const url = URL.createObjectURL(
                            new Blob([Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))], {
                                type: "application/octet-stream",
                            }),
                        )
                        const a = document.createElement("a")
                        a.href = url
                        a.download = "PolicyWallet." + r.ext
                        a.click()
                        setTimeout(() => URL.revokeObjectURL(url), 2000)
                    } catch {
                        setError(true)
                    } finally {
                        setBusy(false)
                    }
                }}
            >
                {translator(language)("evidence")}
            </button>
            {error && <p role="alert">{translator(language)("denied")}</p>}
        </>
    )
}

import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { UpgradeModal } from "@/components/monetization/UpgradeModal"
import { interaction } from "./actions"
export function UpgradeOptions({ family }: { family: boolean }) {
    const [open, setOpen] = useState(false)
    const params = useSearchParams()
    const { language } = useLanguage()
    return (
        <>
            <button
                type="button"
                className="pw-primary-button"
                onClick={() => {
                    setOpen(true)
                    void interaction("upgrade")
                }}
            >
                {translator(language)("available")}
            </button>
            {open && (
                <UpgradeModal
                    isOpen={open}
                    onClose={() => setOpen(false)}
                    featureKey={family ? "household_review" : "insurance_review"}
                    triggerSource="insurance_review"
                    returnTo={"/review?" + params.toString().slice(0, 420)}
                />
            )}
        </>
    )
}
// Only open an existing owner-rendered case. The URL alone cannot load a record.
export function LinkedClaim() {
    useEffect(() => {
        function reveal() {
            const id = window.location.hash.slice(1)
            if (!id.startsWith("record-")) return
            const target = document.getElementById(id)
            if (!(target instanceof HTMLDetailsElement)) return
            target.open = true
            const heading = target.querySelector("summary")
            heading?.focus({ preventScroll: true })
            heading?.scrollIntoView({ block: "center" })
        }
        reveal()
        window.addEventListener("hashchange", reveal)
        return () => window.removeEventListener("hashchange", reveal)
    }, [])
    return null
}

export function Visit({ kind }: { kind: Parameters<typeof interaction>[0] }) {
    useEffect(() => {
        void interaction(kind).catch(() => {})
    }, [kind])
    return null
}

export function CasePackage({ ids, text }: { ids: string[]; text: string }) {
    const { language } = useLanguage()
    const t = translator(language)
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState(false)
    if (!ids.length) return <Download text={text} name="claim" />
    async function download() {
        setBusy(true)
        setFailed(false)
        try {
            const { zipSync, strToU8 } = await import("fflate")
            const files: Record<string, Uint8Array> = { "PolicyWallet.txt": strToU8(text) }
            for (const [index, id] of ids.entries()) {
                const file = await downloadRecord(id)
                if (!file) throw Error()
                files["evidence-" + (index + 1) + "." + file.ext] = Uint8Array.from(atob(file.base64), (c) =>
                    c.charCodeAt(0),
                )
            }
            const url = URL.createObjectURL(
                new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" }),
            )
            const a = document.createElement("a")
            a.href = url
            a.download = "PolicyWallet-claim.zip"
            a.click()
            setTimeout(() => URL.revokeObjectURL(url), 2000)
        } catch {
            setFailed(true)
        } finally {
            setBusy(false)
        }
    }
    return (
        <>
            <button type="button" className="pw-soft-button" disabled={busy} onClick={download}>
                {t("casePackage")}
            </button>
            {failed && <p role="alert">{t("caseError")}</p>}
        </>
    )
}
