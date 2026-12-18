import { acceptAttribute } from "@/lib/security/file-upload"
import Link from "next/link"
import { randomUUID } from "node:crypto"
import { formatCurrency } from "@/lib/i18n/format"
import { translator, type Key } from "@/lib/i18n/review"
import { getCanonicalPlanForTier } from "@/lib/pricing/plan-catalog"
import type { Overview } from "@/lib/review/service"
import type { Kind } from "@/lib/review/rules"
import { Form, UpgradeOptions, Visit } from "./Form"

export type Lang = "el" | "en"
export type Props = { v: Overview; lang: Lang }
export type Entry = Overview["records"][number]
export const card = "pw-card pw-pad min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]"
export const link =
    "inline-flex min-h-11 items-center gap-2 py-2 font-semibold text-primary underline underline-offset-4 dark:text-mint"
export const input = "pw-input mt-1 w-full min-w-0 max-w-full text-base"
export function Field({
    label,
    name,
    type = "text",
    value,
    required = false,
    min,
    max,
}: {
    label: string
    name: string
    type?: string
    value?: string | number
    required?: boolean
    min?: string
    max?: string
}) {
    return (
        <label className="block">
            {label}
            <input
                className={input}
                name={name}
                type={type}
                required={required}
                min={min}
                max={max}
                defaultValue={value}
                maxLength={90}
            />
        </label>
    )
}
export function Check({
    name,
    text,
    on,
    required = false,
    value,
}: {
    name: string
    text: string
    on?: boolean
    required?: boolean
    value?: string
}) {
    return (
        <label className="flex min-h-11 items-start gap-3 py-2">
            <input
                className="mt-0.5 size-5 shrink-0"
                type="checkbox"
                name={name}
                key={String(on)}
                defaultChecked={on}
                value={value}
                required={required}
            />
            {text}
        </label>
    )
}
export function Select({
    name,
    options,
    label,
    lang,
    value,
}: {
    name: string
    options: readonly Key[]
    label: Key
    lang: Lang
    value?: string
}) {
    return (
        <label className="block">
            {translator(lang)(label)}
            <select key={value} className={input} name={name} defaultValue={value}>
                {options.map((k) => (
                    <option key={k} value={k}>
                        {translator(lang)(k)}
                    </option>
                ))}
            </select>
        </label>
    )
}
export function Meta({ row, kind, policyId }: { row?: Entry; kind: Kind; policyId?: string }) {
    return (
        <>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="token" value={randomUUID()} />
            <input type="hidden" name="policyId" value={policyId ?? ""} />
            <input type="hidden" name="id" value={row?.id ?? ""} />
            <input type="hidden" name="version" value={row?.updatedAt.toISOString() ?? ""} />
        </>
    )
}
export function Notes({
    lang,
    value,
    attachment = false,
    notes = true,
}: {
    lang: Lang
    value?: string
    attachment?: boolean
    notes?: boolean
}) {
    const t = translator(lang)
    return (
        <>
            {notes && (
                <label className="block">
                    {t("note")}
                    <textarea className={input} maxLength={800} name="note" defaultValue={value} />
                </label>
            )}
            {attachment && (
                <label className="block">
                    {t("attachment")}
                    <input
                        type="file"
                        name="attachment"
                        accept={acceptAttribute("review")}
                        className="block w-full py-3"
                    />
                </label>
            )}
            <Check text={t("consent")} name="consent" required />
        </>
    )
}
export function Remove({ row, lang }: { row: Entry; lang: Lang }) {
    return (
        <details>
            <summary className="cursor-pointer py-3">{translator(lang)("remove")}</summary>
            <Form remove>
                <input type="hidden" name="action" value="remove" />
                <input type="hidden" name="id" value={row.id} />
            </Form>
        </details>
    )
}
export async function Upgrade({ family = false, lang, message }: { family?: boolean; lang: Lang; message?: Key }) {
    const t = translator(lang)
    const plan = await getCanonicalPlanForTier(family ? "pro" : "plus")
    return (
        <details open className={card}>
            <Visit kind="preview" />
            <summary className="cursor-pointer py-2 font-semibold">
                {t(message ?? (family ? "familyPreview" : "preview"))}
            </summary>
            {plan?.isActive && plan.isPublic && (
                <p>
                    {plan.displayName} · {formatCurrency(plan.effectiveAnnualEur, lang)} {t("annual")}
                </p>
            )}
            <div>
                <UpgradeOptions family={family} />
            </div>
            <Link className={link} href="/pricing" target="_blank" rel="noopener">
                {t("plans")}
            </Link>
        </details>
    )
}
