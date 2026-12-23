// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/
//
// This is the ONLY client-side Sentry init. Next 16 loads `instrumentation-client.ts`
// automatically; the old `sentry.client.config.ts` convention is not read at all,
// which is why the noise filter and the development drop that used to live there
// were silently inert — every local `npm run dev` error was reaching the
// production Sentry project, and the ignore-list nobody thought to question was
// never applied.

import * as Sentry from "@sentry/nextjs";
import { scrubEventForBrowser, scrubEvent, scrubBreadcrumb, scrubReplayRecorder, scrubReplayRecordingEvent, replayEventScrub, isLocalTelemetryOrigin, resolveSentryDsn, resolveSentryEnvironment } from "./lib/observability/sentry-scrub";

// Our Content-Security-Policy forbids evaluating strings. Zod tries it once before
// its first check, which logs a violation on every form page. Zod keeps an existing
// config, so setting it here costs no page the ~5 KB of importing `z.config`.
(globalThis as { __zod_globalConfig?: { jitless?: boolean } }).__zod_globalConfig = { jitless: true };

if (!isLocalTelemetryOrigin(typeof location === "undefined" ? undefined : location.origin, process.env.NEXT_PUBLIC_SITE_URL)) Sentry.init({
  dsn: resolveSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN)
    || "https://7f85e67c475b91e81dc9de9214b36cd4@o4510750648303616.ingest.de.sentry.io/4510750671634512",

  // Must match what the SERVER runtimes report for the same deployment, or a
  // filter on `environment` cannot answer "is this affecting customers?".
  // NODE_ENV is "production" on a preview build too — see resolveSentryEnvironment.
  environment: resolveSentryEnvironment({
    sentryEnvironment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    vercelEnv: process.env.NEXT_PUBLIC_VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
  }),

  // A developer's own broken branch is not a production incident. Reporting it
  // to the shared project buries the real ones.
  enabled: process.env.NODE_ENV === "production",

  // Session Replay is attached EAGERLY (owner decision, 2026-07-20). #178 had
  // made it lazy to save ~125 KB raw / ~40 KB gzip of first-load JS on every
  // route, but that left the `replaysOnErrorSampleRate` buffer blind to
  // anything thrown before it attached — early-load and hydration errors lost
  // their replay. Full error-replay coverage is worth the bytes here.
  //
  // Masking is explicit rather than inherited: a replay of an insurance wallet
  // shows policy numbers, premiums and names, and relying on a library default
  // for that is not a decision anyone made.
  //
  // Masking hides text, not addresses: the recording quotes the page URL, and a
  // reset, verify or invite link IS the credential. Three hooks, because a
  // replay passes none of the `before*` ones below — see sentry-scrub.ts.
  integrations: [
    scrubReplayRecorder(Sentry.replayIntegration({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
      beforeAddRecordingEvent: scrubReplayRecordingEvent,
    })),
    replayEventScrub,
  ],

  // 10% traced in production; override with NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE.
  tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Every session that hits an error is replayed; ordinary sessions are not,
  // unless NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE says so. The fixed 10%
  // replayed anonymous marketing visitors too, through the /monitoring tunnel
  // (a function invocation each), for research nobody was reading
  // (platform-costs-2026-11-25 B8). Error replays are the ones that diagnose.
  replaysSessionSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE ?? 0),
  replaysOnErrorSampleRate: 1.0,

  // GDPR: no PII to Sentry by default.
  sendDefaultPii: false,

  // Noise that is never actionable: browser extensions injecting into the page,
  // and the network failures that are a user's train entering a tunnel rather
  // than a defect of ours.
  ignoreErrors: [
    // Browser extensions and injected scripts
    "top.GLOBALS",
    "originalCreateNotification",
    "canvas.contentDocument",
    "MyApp_RemoveAllHighlights",
    "fb_xd_fragment",
    // ISP "optimizing" proxies
    "bmi_SafeAddOnload",
    "EBCallBackMessageReceived",
    "Can't find variable: ZiteReader",
    "jigsaw is not defined",
    "ComboSearch is not defined",
    // Connectivity, not correctness
    "NetworkError",
    "Network request failed",
    "Failed to fetch",
    "AbortError",
    "The operation was aborted",
  ],

  // Same PII net as the server and edge runtimes.
  beforeSend: scrubEventForBrowser,
  // Transactions quote the same request URL (a pageload of a verify link
  // carries its token), and breadcrumbs quote every URL navigated or fetched.
  // Query values for token/email/code are filtered on all three paths.
  beforeSendTransaction: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
