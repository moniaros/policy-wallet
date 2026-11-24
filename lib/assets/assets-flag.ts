/**
 * Is the asset arrangement on? (flag `wallet.assets`, PW-ASSET-01 Stage 1.)
 *
 * Server-only: flags resolve database row → env var → code default, and the
 * client never reads one — a page resolves this and passes the result down.
 * `getFlags` never throws; an unreadable flag table falls back to the default.
 */
import { flagEnabled, getFlags } from '@/lib/flags/config'
import { logger } from '@/lib/logger'

export async function walletAssetsEnabled(): Promise<boolean> {
    return flagEnabled(await getFlags(), 'wallet.assets')
}

/**
 * Build the asset arrangement for a page — or return null, and the page
 * renders the list it always rendered.
 *
 * The arrangement is an additive way of LOOKING at policies the page has
 * already loaded. It must never be the reason the home page or the wallet
 * fails to load: extracted documents are irregular, and a shape this code did
 * not expect is a reason to show the plain list, not an error page. The
 * failure is logged with its surface, never swallowed silently.
 */
export async function withAssetArrangement<T>(surface: string, build: () => T): Promise<T | null> {
    if (!(await walletAssetsEnabled())) return null
    try {
        return build()
    } catch (error) {
        logger('error', 'asset arrangement failed; rendering the plain policy list', {
            surface,
            error: error instanceof Error ? error.message : String(error),
        })
        return null
    }
}
