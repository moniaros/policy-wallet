import { db } from "@/lib/db"
import { translator } from "@/lib/i18n/review"
import { calendarOnly } from "@/lib/invites/family-invites"
import { formatDate } from "@/lib/i18n/format"
import { Form } from "./Form"
import { card, Check, input, type Props } from "./UI"

export async function CalendarAccess({ v, lang }: Props) {
    const t = translator(lang)
    const user = await db.user.findUnique({ where: { id: v.userId }, select: { email: true, emailVerified: true } })
    const contact = { select: { name: true, email: true } }
    const [invites, connections] = await Promise.all([
        db.invite.findMany({
            where: {
                inviteType: calendarOnly,
                consumedAt: null,
                expiresAt: { gt: new Date() },
                OR: [
                    { inviterUserId: v.userId },
                    ...(user?.emailVerified && user.email
                        ? [{ inviteeEmail: { equals: user.email, mode: "insensitive" as const } }]
                        : []),
                ],
            },
            select: { id: true, inviterUserId: true, inviteeEmail: true, expiresAt: true, inviter: contact },
        }),
        db.reviewEntry.findMany({
            where: { kind: "calendarAccess", OR: [{ userId: v.userId }, { recipientId: v.userId }] },
            select: { id: true, userId: true, user: contact, recipient: contact },
        }),
    ])
    if (!v.permission.family && !invites.length && !connections.length) return null
    function choice(id: string, action: "acceptCalendar" | "cancelCalendar" | "leaveCalendar") {
        return (
            <Form actionLabel={action}>
                <input type="hidden" name="action" value={action} />
                <input type="hidden" name="id" value={id} />
                <Check name="consent" text={t(action)} required />
            </Form>
        )
    }
    return (
        <section className={card}>
            <h2 className="font-semibold">{t("requestCalendar")}</h2>
            <p>{t("calendarScope")}</p>
            {invites.map((i) => (
                <article key={i.id} className="border-t py-2">
                    {i.inviterUserId === v.userId ? i.inviteeEmail : i.inviter.name || i.inviter.email} ·{" "}
                    {formatDate(i.expiresAt, lang)}
                    {i.inviterUserId !== v.userId && choice(i.id, "acceptCalendar")}
                    {choice(i.id, "cancelCalendar")}
                </article>
            ))}
            {connections.map((m) => {
                const person = m.userId === v.userId ? m.recipient : m.user
                return (
                    <article className="border-t py-2" key={m.id}>
                        {person?.name || person?.email}
                        {choice(m.id, "leaveCalendar")}
                    </article>
                )
            })}
            {v.permission.family && (
                <details>
                    <summary className="cursor-pointer py-3">{t("requestCalendar")}</summary>
                    <p>{t("inAppInvite")}</p>
                    <Form actionLabel="requestCalendar">
                        <input type="hidden" name="action" value="requestCalendar" />
                        <label>
                            {t("addressForInvite")}
                            <input
                                type="email"
                                name="email"
                                autoComplete="off"
                                required
                                maxLength={254}
                                className={input}
                            />
                        </label>
                        <Check text={t("consent")} name="consent" required />
                    </Form>
                </details>
            )}
        </section>
    )
}
