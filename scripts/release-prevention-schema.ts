/** Bounded release operation: only the reviewed, additive prevention and review migrations. */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { assertReviewedPreventionMigration, reviewedPreventionMigrations } from './prevention-release-migrations'

async function main() {
    const expectedProject = process.env.EXPECTED_DB_PROJECT
    if (!['lzqvtvjggylcujenlelh', 'cquudefwfwrmvpftuhyl'].includes(expectedProject ?? '')) throw new Error('Explicit known project required')
    const url = new URL(process.env.DIRECT_URL || '')
    if (!url.username.includes(expectedProject!) && !url.hostname.includes(expectedProject!)) throw new Error('Wrong database project')
    // Prisma migration advisory locks require a session, not transaction pooling.
    if (url.hostname.endsWith('.pooler.supabase.com')) url.port = '5432'
    url.searchParams.delete('pgbouncer')
    url.searchParams.set('connection_limit', '2')
    url.searchParams.set('pool_timeout', '20')
    process.env.DIRECT_URL = url.toString()
    process.env.DATABASE_URL = url.toString()
    delete process.env.POOLED_DATABASE_URL
    const { db } = await import('../lib/db')
    const local = readdirSync('prisma/migrations').filter(name => /^\d/.test(name))
    const allowed = new Set(Object.keys(reviewedPreventionMigrations))
    // Validate the real SQL even when dev has already applied it. Otherwise
    // a defective pending-migration check can hide behind an up-to-date dev DB.
    for (const name of allowed) {
        assertReviewedPreventionMigration(name, readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8'))
    }
    const checksum = (name: string) => createHash('sha256').update(readFileSync(`prisma/migrations/${name}/migration.sql`)).digest('hex')
    const inspect = async () => {
        const rows = await db.$queryRaw<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`
        if (rows.some(row => !row.finished_at && !row.rolled_back_at)) throw new Error('Unresolved failed migration')
        const applied = rows.filter(row => row.finished_at && !row.rolled_back_at)
        if (applied.some(row => !local.includes(row.migration_name) || checksum(row.migration_name) !== row.checksum)) throw new Error('Migration checksum or history drift')
        return { applied: applied.length, pending: local.filter(name => !applied.some(row => row.migration_name === name)) }
    }
    try {
        const before = await inspect()
        console.log(JSON.stringify({ project: expectedProject, phase: 'before', ...before }))
        if (before.pending.some(name => !allowed.has(name))) throw new Error('Unexpected pending migration; release must be reviewed')
        if (before.pending.length) {
            if (!process.argv.includes('--apply')) throw new Error('Pending migrations; explicit --apply required')
            await db.$disconnect()
            execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { stdio: 'inherit', env: process.env })
        }
        const after = await inspect()
        if (after.pending.length) throw new Error('Migrations still pending')
        const tables = await db.$queryRaw<Array<{ relname: string; relrowsecurity: boolean }>>`SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('prevention_progress','prevention_check_ins','prevention_benefit_uses') ORDER BY relname`
        const columns = await db.$queryRaw<Array<{ column_name: string }>>`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('prevention_progress','prevention_check_ins','prevention_benefit_uses')`
        const fks = await db.$queryRaw<Array<{ confdeltype: string }>>`SELECT confdeltype FROM pg_constraint WHERE conrelid IN ('prevention_progress'::regclass,'prevention_check_ins'::regclass,'prevention_benefit_uses'::regclass) AND contype = 'f'`
        if (tables.length !== 3 || tables.some(table => !table.relrowsecurity) || columns.length !== 34 || fks.length !== 5 || fks.some(fk => fk.confdeltype !== 'c')) throw new Error('Prevention schema verification failed')
        // The journal is server-only. No Data API policy should make it visible.
        const [journal] = await db.$queryRaw<Array<{ rls: boolean; private: boolean; keys: boolean; uniqueIndex: boolean; columns: boolean }>>`
            SELECT c.relrowsecurity AS rls,
                NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = c.oid) AS private,
                (SELECT count(*) = 3 FROM pg_constraint WHERE conrelid = c.oid AND contype = 'f' AND confdeltype = 'c' AND convalidated) AS keys,
                EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisunique AND i.indisvalid
                    AND i.indexrelid = 'public.review_entries_user_id_kind_key_key'::regclass) AS "uniqueIndex",
                (SELECT count(*) = 10 FROM pg_attribute WHERE attrelid = c.oid AND attnum > 0 AND NOT attisdropped
                    AND attname IN ('id','user_id','policy_id','recipient_id','kind','key','details','attachment','created_at','updated_at')) AS columns
            FROM pg_class c WHERE c.oid = 'public.review_entries'::regclass
        `
        if (!journal?.rls || !journal.private || !journal.keys || !journal.uniqueIndex || !journal.columns) throw new Error('Review schema verification failed')
        console.log(JSON.stringify({ project: expectedProject, phase: 'verified', ...after, tables, columns: columns.length, cascadeForeignKeys: fks.length, journal }))
    } finally { await db.$disconnect() }
}

main().catch(error => {
    const message = error instanceof Error ? error.message : 'Schema release failed'
    console.error(message.replace(/postgres(?:ql)?:\/\/\S+/g, '[redacted connection]'))
    process.exitCode = 1
})
