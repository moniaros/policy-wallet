/**
 * PW-ASSET-01 Stage 1 — the arrangement can never be why a page fails to load.
 *
 * Extracted documents are irregular. The asset arrangement is an additive way
 * of looking at policies a page has already loaded, so on a shape it did not
 * expect the page shows the plain list — and says so in the log, because a
 * fallback nobody can see is a defect nobody will fix.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const flagState = { on: true }
vi.mock("@/lib/flags/config", () => ({
    getFlags: async () => ({ flags: {}, degraded: false }),
    flagEnabled: (_state: unknown, key: string) => key === "wallet.assets" && flagState.on,
}))
const logged: Array<{ level: string; message: string; meta: any }> = []
vi.mock("@/lib/logger", () => ({
    logger: (level: string, message: string, meta: any) => logged.push({ level, message, meta }),
}))

import { walletAssetsEnabled, withAssetArrangement } from "@/lib/assets/assets-flag"
import { FEATURE_FLAGS } from "@/lib/flags/registry"

beforeEach(() => {
    flagState.on = true
    logged.length = 0
})

describe("the wallet.assets flag", () => {
    it("is registered, boolean, and reversible from the console", () => {
        const def = FEATURE_FLAGS["wallet.assets"]
        expect(def.kind).toBe("boolean")
        // Not env-only: an admin can turn it off without a deploy.
        expect(def.envOnly).toBeUndefined()
        expect(def.readAt).toBe("lib/assets/assets-flag.ts walletAssetsEnabled")
    })

    it("reads the flag by its key", async () => {
        expect(await walletAssetsEnabled()).toBe(true)
        flagState.on = false
        expect(await walletAssetsEnabled()).toBe(false)
    })
})

describe("withAssetArrangement", () => {
    it("returns what the builder built when the flag is on", async () => {
        expect(await withAssetArrangement("wallet", () => ["a"])).toEqual(["a"])
        expect(logged).toEqual([])
    })

    it("does not even run the builder when the flag is off", async () => {
        flagState.on = false
        const build = vi.fn(() => ["a"])
        expect(await withAssetArrangement("wallet", build)).toBeNull()
        expect(build).not.toHaveBeenCalled()
    })

    it("falls back to null — the plain list — when the builder throws, and logs where", async () => {
        const result = await withAssetArrangement("home", () => {
            throw new TypeError("acordData.vehicle is not an object")
        })
        expect(result).toBeNull()
        expect(logged).toEqual([
            {
                level: "error",
                message: "asset arrangement failed; rendering the plain policy list",
                meta: { surface: "home", error: "acordData.vehicle is not an object" },
            },
        ])
    })
})
