import { pageTitle } from "@/lib/i18n/page-title"

// The page itself is a client component, which cannot name its own tab.
export const generateMetadata = pageTitle((t) => t.agentUi.inviteClient)

export default function InviteLayout({ children }: { children: React.ReactNode }) {
    return children
}
