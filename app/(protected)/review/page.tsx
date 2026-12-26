import { Renewals } from "./Renewals"
import { Value } from "./Value"
import { Monitor, Digest } from "./Monitor"
import { Assistance } from "./Assistance"
import { Family, Protection } from "./Family"
import { Packets } from "./Packets"
import { Records } from "./Records"
import { Visit, LinkedClaim } from "./Form"
import {
    ArrowLeft,
    ArrowUpRight,
    CalendarCheck,
    ChevronRight,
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
import { DecisionLink } from "@/components/decisions/DecisionLink"
import { decisionCopy } from "@/lib/i18n/decision-tools"
import { WorkspacePage } from "@/components/ui/WorkspacePage"

const TOOL_HINT = {
    benefits: "hintBenefits",
    cost: "hintCost",
    value: "hintValue",
    settings: "hintSettings",
    scenario: "hintScenario",
    claim: "hintClaim",
    family: "hintFamily",
    packet: "hintPacket",
} as const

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
            <DecisionLink icon="year" href="/wallet/year" title={decisionCopy[lang].entry.year} lead={decisionCopy[lang].entry.yearLead} />
            <DecisionLink icon="claim" href="/incident/claim-check" title={decisionCopy[lang].entry.claim} lead={decisionCopy[lang].entry.claimLead} />
            {(
                ["benefits", "cost", "value", "settings", "scenario", "claim", "family", "packet"] as const
            ).map((key) => {
                const Icon = icons[key]
                return (
                    <Link
                        key={key}
                        prefetch={false}
                        href={"/review?view=" + key}
                        className="pw-card group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <span className="pw-card-chip" aria-hidden>
                            <Icon className="size-4" strokeWidth={1.75} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-foreground">{t(key)}</span>
                            <span className="mt-0.5 block text-caption leading-snug text-muted-foreground">
                                {t(TOOL_HINT[key])}
                            </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                )
            })}
        </nav>
    )
    return (
        <WorkspacePage
            title={t(view === "review" ? "title" : view)}
            lead={view === "review" ? t("lead") : t(TOOL_HINT[view])}
            back={
                view !== "review" && (
                    <Link href="/review" className={link}>
                        <ArrowLeft className="size-4" aria-hidden />
                        {t("returnTo")}
                    </Link>
                )
            }
        >
            {view === "claim" && <LinkedClaim />}
            {params.digest === "1" && v.permission.monitor && <Visit kind="digest" />}
            {view === "benefits" &&
                v.benefits.some(
                    (b) => b.item.state === "documented" && !b.item.activationUnconfirmed && !b.stale,
                ) && <Visit kind="benefit_discovered" />}
            {/* On the landing the next-step banner says this itself. */}
            {!v.active.length && view !== "review" && (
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
                    <h2 className="pt-2 text-body-lg font-semibold tracking-tight">{t("explore")}</h2>
                    {tools}
                    {/* Without the monitoring plan this was a sales card in the middle of the
                        page; «Έλεγχος και ειδοποιήσεις» above opens the same offer. */}
                    {params.digest !== "1" && v.permission.monitor && <Digest v={v} lang={lang} />}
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
        </WorkspacePage>
    )
}
