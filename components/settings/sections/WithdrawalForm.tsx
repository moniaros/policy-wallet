"use client"

import { useState } from "react"
import { submitWithdrawal } from "@/app/(protected)/account/withdrawal"
import { describeContract, withdrawalCopy, type WithdrawalDetails } from "@/lib/billing/withdrawal-copy"
import { siteConfig } from "@/lib/seo/site"

export function WithdrawalForm({ details, language, initiallyOpen, renewing }: {
    details: WithdrawalDetails
    language: "el" | "en"
    initiallyOpen: boolean
    /** Automatic renewal is on: a declaration does not stop it, so the result says so. */
    renewing: boolean
}) {
    const copy = withdrawalCopy[language]
    const [name, setName] = useState(details.name)
    const [id, setId] = useState(details.contracts[0]?.id)
    const [review, setReview] = useState(false)
    const [busy, setBusy] = useState(false)
    const [result, setResult] = useState<Awaited<ReturnType<typeof submitWithdrawal>> | null>(null)
    const contract = details.contracts.find(entry => entry.id === id)
    if (!contract) return null
    const support = <a className="font-semibold underline" href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>
    return (
        <details open={initiallyOpen} id="withdrawal" className="scroll-mt-24 mt-4 rounded-xl border border-border p-4 text-sm [overflow-wrap:anywhere]">
            <summary className="cursor-pointer py-2 font-semibold">{copy.open}</summary>
            {result && result.status !== "failed" ? (
                <div className="grid gap-3" role="status">
                    <p>{copy[result.status]} {result.status === "pending" && support}</p>
                    {renewing && (
                        <p className="font-semibold">
                            {copy.renewalOn}{" "}
                            <a href="#renewal" className="inline-block min-h-6 underline underline-offset-4">{copy.renewalLink}</a>
                        </p>
                    )}
                    <p className="whitespace-pre-line">{result.receipt}</p>
                    <a className="pw-soft-button" href={`data:text/plain;charset=utf-8,${encodeURIComponent(result.receipt)}`}
                        download="PolicyWallet-receipt.txt">{copy.save}</a>
                </div>
            ) : (
                <form className="grid min-w-0 gap-4" onSubmit={async event => {
                    event.preventDefault()
                    if (!name.trim() || busy) return
                    if (!review) {
                        setReview(true)
                        return
                    }
                    setBusy(true)
                    try {
                        setResult(await submitWithdrawal({ id, name: name.trim(), email: details.email, language, confirmed: true }))
                    } catch {
                        setResult({ status: "failed" })
                    } finally {
                        setBusy(false)
                    }
                }}>
                    <p>{copy.note}</p>
                    {review && <p className="font-semibold" role="status">{copy.statement}</p>}
                    <label className="grid min-w-0 gap-1">{copy.name}
                        <input required autoComplete="name" maxLength={150} readOnly={review} value={name}
                            onChange={event => setName(event.target.value)} className="pw-input w-full min-w-0" />
                    </label>
                    <label className="grid min-w-0 gap-1">{copy.contract}
                        {review || details.contracts.length === 1 ? <span>{describeContract(contract, language)}</span> : (
                            <select className="pw-input w-full min-w-0" value={id} onChange={event => setId(event.target.value)}>
                                {details.contracts.map(entry => <option key={entry.id} value={entry.id}>{describeContract(entry, language)}</option>)}
                            </select>
                        )}
                    </label>
                    <p>{copy.email} <strong>{details.email}</strong></p>
                    {review && <p>{copy.notice}</p>}
                    {result?.status === "failed" && <p role="alert">{copy.failed} {support}</p>}
                    <div className="flex flex-wrap gap-2">
                        {review && <button type="button" className="pw-soft-button" disabled={busy}
                            onClick={() => { setReview(false); setResult(null) }}>{copy.edit}</button>}
                        <button key={review ? "confirm" : "review"} className="pw-primary-button" type="submit"
                            aria-busy={busy} disabled={busy || !name.trim()}>{review ? copy.confirm : copy.review}</button>
                    </div>
                </form>
            )}
        </details>
    )
}
