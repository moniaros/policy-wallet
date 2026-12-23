import type { AgentTier } from "@/types/subscription-entitlements"

/** An agent plan's name as the reader sees it; the tier key is never shown. */
const AGENT_TIER_LABELS: Record<AgentTier, { en: string; el: string }> = {
    agent_free: { en: "Free", el: "Δωρεάν" },
    agent_starter: { en: "Starter", el: "Starter" },
    agent_pro: { en: "Pro", el: "Pro" },
    agency: { en: "Agency", el: "Πρακτορείο" },
}

export const agentTierLabel = (tier: AgentTier, language: "el" | "en") => AGENT_TIER_LABELS[tier][language]
