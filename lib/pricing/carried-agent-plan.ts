/** Paid agent plans that can be bought without a conversation. */
const NAMES = { "agent-starter": "Agent Starter", "agent-pro": "Agent Pro" } as const

export type CarriedAgentPlan = { id: keyof typeof NAMES; name: string; href: string }

/**
 * The paid plan an advisor picked on /pricing, from what sign-up recorded on
 * their identity. The value is theirs to edit, so only known plans count, and
 * all it does is choose which plan the link points at.
 */
export function carriedAgentPlan(plan: unknown, billing?: unknown): CarriedAgentPlan | null {
    if (plan !== "agent-starter" && plan !== "agent-pro") return null
    return { id: plan, name: NAMES[plan], href: `/agent/pricing${billing === "annual" ? "?billing=annual" : ""}#plan-${plan}` }
}
