import { Renewals } from "./Renewals"
import { Value } from "./Value"
import { Monitor, Digest } from "./Monitor"
import { Assistance } from "./Assistance"
import { Family, Protection } from "./Family"
import { Packets } from "./Packets"
import { Records } from "./Records"
import { Visit, LinkedClaim } from "./Form"
import {
    ArrowUpRight,
    CalendarCheck,
    Wallet,
    ClipboardList,
    MessageCircle,
    HeartHandshake,
    FileSearch,
    Bell,
    UsersRound,
} from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getAuthenticatedUser } from "@/lib/auth-helpers"
import { resolveUserLanguage } from "@/lib/i18n/resolve-language"
import { translator } from "@/lib/i18n/review"
import { overview } from "@/lib/review/service"
import { Agenda, Benefits } from "./Agenda"
import { link } from "./UI"

export default async function Review({
    searchParams,
}: {
    searchParams: Promise<{ view?: string; period?: string; topic?: string; digest?: string; policy?: string }>
}) {
    const { dbUser } = await getAuthenticatedUser()
    const lang = resolveUserLanguage(dbUser.preferredLanguage)
    const t = translator(lang)
    const params = await searchParams
    // The emergency contacts became a guide of their own; saved links still land on it.
    if (params.view === "help") redirect("/incident")
    const tabs = [
        "review",
        "cost",
        "value",
        "settings",
        "scenario",
        "claim",
        "family",
        "packet",
        "benefits",
    ] as const
    const view = tabs.find((k) => k === params.view) ?? "review"
    const v = await overview(dbUser.id, new Date(), ["review", "cost", "value", "packet"].includes(view), lang)
    const icons = {
        benefits: HeartHandshake,
        cost: FileSearch,
        value: Wallet,
        scenario: MessageCircle,
        claim: ClipboardList,
        family: UsersRound,
        packet: ArrowUpRight,
        settings: Bell,
        review: CalendarCheck,
    }
    const tools = (
        <nav aria-label={t("explore")} className="grid gap-2 sm:grid-cols-2">
            {(
                ["benefits", "cost", "value", "settings", "scenario", "claim", "family", "packet"] as const
            ).map((key) => {
                const Icon = icons[key]
                return (
                    <Link
                        key={key}
                        prefetch={false}
                        href={"/review?view=" + key}
                        className="pw-card flex min-h-14 items-center gap-3 px-4 py-3 text-sm font-semibold hover:underline"
                    >
                        <Icon className="size-5 shrink-0 text-primary dark:text-mint" aria-hidden />
                        {t(key)}
                    </Link>
                )
            })}
        </nav>
    )
    return (
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 pb-32">
            {view === "claim" && <LinkedClaim />}
            {params.digest === "1" && v.permission.monitor && <Visit kind="digest" />}
            {view === "benefits" &&
                v.benefits.some(
                    (b) => b.item.state === "documented" && !b.item.activationUnconfirmed && !b.stale,
                ) && <Visit kind="benefit_discovered" />}
            {view === "review" ? (
                <>
                    <header>
                        <h1 className="text-h3 font-semibold tracking-tight">{t("title")}</h1>
                        <p className="mt-1 text-sm text-muted-foreground">{t("lead")}</p>
                    </header>
                </>
            ) : (
                <>
                    <Link href="/review" className={link}>
                        ← {t("returnTo")}
                    </Link>
                    <h1 className="text-h3 font-semibold tracking-tight">{t(view)}</h1>
                </>
            )}
            {!v.active.length && (
                <p>
                    {t("noPolicy")}{" "}
                    <Link href="/wallet" className={link}>
                        {t("wallet")}
                    </Link>
                </p>
            )}
            {view === "review" && (
                <>
                    {params.digest === "1" && <Digest v={v} lang={lang} fromAlert />}
                    <Agenda v={v} lang={lang} />
                    <h2 className="text-title font-semibold">{t("explore")}</h2>
                    {tools}
                    {params.digest !== "1" && <Digest v={v} lang={lang} />}
                    <Protection v={v} lang={lang} />
                    <Records v={v} lang={lang} />
                </>
            )}
            {view === "cost" && <Renewals v={v} lang={lang} />}
            {view === "value" && <Value v={v} lang={lang} period={params.period} />}
            {view === "settings" && <Monitor v={v} lang={lang} />}
            {(view === "scenario" || view === "claim") && (
                <Assistance v={v} lang={lang} view={view} topic={params.topic} policyId={params.policy} />
            )}
            {view === "family" && <Family v={v} lang={lang} />}
            {view === "packet" && <Packets v={v} lang={lang} />}
            {view === "benefits" && <Benefits v={v} lang={lang} />}
        </div>
    )
}
