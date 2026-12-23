/* PolicyWallet service worker.
 *
 * Deliberately minimal: this exists to receive Web Push and to open the right
 * page when someone taps a notification.
 *
 * It caches exactly TWO things (spec v2 §18.1): the /offline page and the
 * /api/v1/me/offline-card JSON — what a person needs at the roadside with no
 * signal: whom to call, the policy number, the reporting deadline the policy
 * states, and general first steps after a crash. Nothing else: an offline copy
 * of the wallet would be a way to show someone stale cover, which is worse than
 * a page that fails honestly. The card carries its own generatedAt so /offline can say
 * how old the numbers are.
 */
const OFFLINE_CACHE = "pw-offline-v1"
const OFFLINE_PAGE = "/offline"
const OFFLINE_CARD = "/api/v1/me/offline-card"

// A Next page needs JS chunks that may never have been visited. Render a small
// script-free document from the same localized copy and cached numbers instead.
function offlineResponse(card, requestedLanguage) {
    const escape = value => String(value).replace(/[&<>"']/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
    const preferred = card?.language === "en" ? "en" : "el"
    const alternate = preferred === "el" ? "en" : "el"
    const lang = card?.alternateCopy && requestedLanguage === alternate ? alternate : preferred
    const copy = lang === preferred ? card?.copy : card.alternateCopy
    const other = lang === "en" ? "el" : "en"
    const switcher = card?.alternateCopy
        ? `<a lang="${other}" href="/offline?lang=${other}">${other === "en" ? "English" : "Ελληνικά"}</a>`
        : ""
    // Match lib/i18n/format.ts even when travelling west of UTC. The worker
    // must render without a network or any application chunks.
    const date = (value, withTime = false) => new Intl.DateTimeFormat(lang === "el" ? "el-GR" : "en-GB", {
        timeZone: "Europe/Athens", day: "2-digit", month: "2-digit", year: "numeric",
        ...(withTime ? { hourCycle: "h23", hour: "2-digit", minute: "2-digit" } : {}),
    }).format(new Date(value))
    const title = copy?.title || "Χωρίς σύνδεση · Offline"
    let content = "<p>Συνδεθείτε για να ενημερώσετε το πορτοφόλι σας.</p><p lang=en>Reconnect to refresh your wallet.</p>"
    if (copy && !card.rows.length) content = `<p>${escape(copy.nothingCached)}</p>`
    // Older saved cards have none of the parts below; each is left out, not guessed.
    const emergency = copy?.emergency
        ? `<section class="sos"><h2>${escape(copy.emergency.title)}</h2><div class="row">${copy.emergency.numbers.map(({ number, label }) =>
            `<a href="tel:${escape(number)}">${escape(number)}<bdi>${escape(label)}</bdi></a>`).join("")}</div></section>`
        : ""
    const steps = copy?.steps
        ? `<details><summary>${escape(copy.steps.title)}</summary><p>${escape(copy.steps.source)}</p><ol>${copy.steps.items.map(step =>
            `<li>${escape(step)}</li>`).join("")}</ol></details>`
        : ""
    if (copy && card.rows.length) {
        content = `<p>${escape(copy.asOf.replace("{when}", date(card.generatedAt, true)))}</p>`
        // A policy can end while the card sits on the phone: decided now, not when it was saved.
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date())
        const ended = row => !!copy.endedOn && !!row.endDate && row.endDate < today
        for (const row of [...card.rows].sort((a, b) => ended(a) - ended(b))) {
            const insurer = `${escape(row.insurer || copy.unknownInsurer)} · ${escape(row.branch[lang])}`
            content += row.title
                ? `<section><h2>${escape(row.title[lang])}</h2><p>${insurer}</p>`
                : `<section><h2>${insurer}</h2>`
            if (row.policyNumber) content += `<p>${escape(copy.policyNumber)} <strong>${escape(row.policyNumber)}</strong></p>`
            if (row.endDate) content += `<p>${escape((ended(row) ? copy.endedOn : copy.endsOn).replace("{date}", date(row.endDate)))}</p>`
            for (const phone of row.phones) {
                const number = phone.number.replace(/[\s().-]+/g, "")
                const label = escape(copy.kinds[phone.kind])
                content += /^\+?\d{3,15}$/.test(number)
                    ? `<a href="tel:${number}">${label}<bdi dir="ltr">${escape(phone.number)}</bdi></a>`
                    : `<p>${label} · ${escape(phone.number)}</p>`
            }
            const deadlines = row.deadlines?.[lang] ?? []
            if (deadlines.length) content += `<h3>${escape(copy.deadline)}</h3>${deadlines.map(text => `<p>${escape(text)}</p>`).join("")}`
            content += "</section>"
        }
        if (card.rows.some(row => row.phones.some(phone => phone.kind === "insurer"))) {
            content += `<p>${escape(copy.insurerNote)}</p>`
        }
    }
    const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
        <title>PolicyWallet · ${escape(title)}</title>
        <style>body{margin:auto;padding:calc(24px + env(safe-area-inset-top)) 16px calc(48px + env(safe-area-inset-bottom));max-width:32rem;background:#f1f5f7;color:#152032;font:1rem/1.5 system-ui;overflow-wrap:anywhere}h1{font-size:1.55rem}h2{font-size:1.1rem;margin:0}h3{font-size:.95rem;margin:16px 0 0}section p{margin:4px 0}ol{padding-left:1.3rem}li{margin:8px 0}summary{font-weight:600;min-height:44px;line-height:44px;cursor:pointer}details{background:white;border-radius:16px;padding:4px 16px;margin:16px 0}.sos{background:#fef2f2}.sos h2{color:#b91c1c}.row{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:8px}.row a{margin:0;background:white;color:#152032;border:1px solid #fecaca}.row bdi{font-weight:400;font-size:.85rem}section{background:white;border-radius:16px;padding:16px;margin:16px 0}a{display:block;color:white;background:#236658;border-radius:14px;padding:12px;margin-top:8px;font-weight:600}
        header{display:flex;align-items:center;justify-content:space-between}
        header a{margin:0;color:#236658;background:transparent}
        bdi{display:block}a:focus-visible{outline:3px solid #152032;outline-offset:3px}</style>
        <main><header><strong>PolicyWallet</strong>${switcher}</header><h1>${escape(title)}</h1>${emergency}${content}${steps}<a href="/wallet">${lang === "el" ? "Επιστροφή στο πορτοφόλι" : "Return to wallet"}</a></main></html>`
    return new Response(html, { headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        "Cache-Control": "no-store",
    } })
}

let generation = 0
let latestRequest = 0
// Serialize Cache API writes. A slow put already in progress when sign-out
// starts must finish before the delete, never after it.
let pending = Promise.resolve()
function changeCard(change) {
    const next = pending.then(change)
    pending = next.catch(() => undefined)
    return next
}

// Only the script-free fallback requires a navigation. Never reload another
// wallet tab or send card contents through messaging.
// A dedicated fallback URL survives worker restarts. Store no personal
// identifiers in the URL or in worker memory.
function isFallbackView(url) {
    return url.pathname === OFFLINE_PAGE && url.searchParams.get("view") === "saved"
}
async function informCardViews(type) {
    if (!self.clients) return
    const windows = await self.clients.matchAll({ type: "window" })
    await Promise.allSettled(windows.map(async client => {
        const url = new URL(client.url)
        if (isFallbackView(url)) {
            url.searchParams.delete("view")
            await client.navigate(url.href)
        } else {
            client.postMessage({ type })
        }
    }))
}

function forgetCard() {
    generation++
    return changeCard(async () => {
        await (await caches.open(OFFLINE_CACHE)).delete(OFFLINE_CARD)
    }).finally(() => informCardViews("OFFLINE_CARD_CLEARED"))
}

self.addEventListener("message", event => {
    if (event.data?.type === "CLEAR_OFFLINE_CARD") event.waitUntil(forgetCard())
})

async function offlineNavigation(url) {
    try {
        await pending
        const started = generation
        const saved = await caches.match(OFFLINE_CARD)
        if (saved) {
            const card = (await saved.json()).data
            if (started !== generation) return offlineResponse(null)
            const requestedLanguage = url.searchParams.get("lang")
            if (!isFallbackView(url)) {
                const target = new URL(OFFLINE_PAGE, url.origin)
                target.searchParams.set("view", "saved")
                if (requestedLanguage === "el" || requestedLanguage === "en") target.searchParams.set("lang", requestedLanguage)
                return Response.redirect(target.href)
            }
            return offlineResponse(card, requestedLanguage)
        }
    } catch {
        // A malformed or outdated entry must not break offline recovery.
    }
    return (await caches.match(OFFLINE_PAGE)) || offlineResponse(null)
}

self.addEventListener("install", (event) => {
    // Take over immediately: a customer who just granted permission should be
    // reachable on the next event, not after their next full page load.
    self.skipWaiting()
    event.waitUntil(caches.open(OFFLINE_CACHE).then((cache) => cache.put(OFFLINE_PAGE, offlineResponse(null))))
})

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim())
})

self.addEventListener("fetch", (event) => {
    const url = new URL(event.request.url)
    if (url.origin !== self.location.origin) return
    // The card: network first, cached copy when the network is gone.
    if (url.pathname === OFFLINE_CARD && event.request.method === "GET") {
        const started = generation
        const requestNumber = ++latestRequest
        const network = fetch(event.request)
        // Clone before the page consumes the body. Keep the write alive, and
        // discard any result overtaken by a sign-out in another tab.
        event.waitUntil(network.then(async response => {
            if (started !== generation || requestNumber !== latestRequest) return
            if (response.redirected || response.status === 401 || response.status === 403) return forgetCard()
            if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return
            const snapshot = response.clone()
            await changeCard(async () => {
                if (started !== generation || requestNumber !== latestRequest) return
                const cache = await caches.open(OFFLINE_CACHE)
                if (started === generation && requestNumber === latestRequest) await cache.put(OFFLINE_CARD, snapshot)
            })
            if (started === generation && requestNumber === latestRequest) await informCardViews("OFFLINE_CARD_SAVED")
        }).catch(() => undefined))
        event.respondWith(network.catch(async () => (await caches.match(OFFLINE_CARD)) || new Response("", { status: 503 })))
        return
    }
    // A page navigation that cannot reach the network lands on /offline.
    if (event.request.mode === "navigate") {
        const path = url.pathname
        const authentication = path === "/auth" || path.startsWith("/auth/")
        if (authentication) event.waitUntil(forgetCard().catch(() => undefined))
        const personal = /^\/(wallet|dashboard|incident|review|offline)(\/|$)/.test(path)
        event.respondWith(fetch(event.request).catch(() => personal ? offlineNavigation(url) : offlineResponse(null)))
    }
})

self.addEventListener("push", (event) => {
    if (!event.data) return

    let payload
    try {
        payload = event.data.json()
    } catch {
        // A push we cannot parse still means something happened; show the raw
        // text rather than swallowing it silently.
        payload = { title: "PolicyWallet", body: event.data.text() }
    }

    const title = payload.title || "PolicyWallet"
    const options = {
        body: payload.body || "",
        icon: "/icons/icon-192x192.png",
        badge: "/icons/icon-192x192.png",
        // Same tag replaces an earlier notification about the same thing
        // instead of stacking duplicates in the tray.
        tag: payload.tag || undefined,
        data: { url: payload.url || "/home" },
        lang: payload.lang || "el",
    }

    event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener("notificationclick", (event) => {
    event.notification.close()
    const target = (event.notification.data && event.notification.data.url) || "/home"

    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
            // Focus an existing tab and navigate it rather than opening a
            // second copy of the app — people end up with a dozen otherwise.
            for (const client of clients) {
                if ("focus" in client) {
                    client.navigate(target)
                    return client.focus()
                }
            }
            return self.clients.openWindow(target)
        })
    )
})
