import { test, expect } from '@playwright/test';

/**
 * Agent portal smoke journey — runs under the `agent-chromium` project only
 * (agent auth state from global-setup provisioning). Assertions are
 * bilingual: the provisioned agent's UI defaults to Greek.
 */

test.describe('Agent Journey', () => {
    test('agent dashboard renders with the KPI strip', async ({ page }) => {
        await page.goto('/dashboard/agent');

        await expect(page).toHaveURL(/dashboard\/agent/);
        // Header CTA + book-of-business KPI strip
        await expect(page.getByText(/Νέος Πελάτης|New Client/i).first()).toBeVisible({ timeout: 20000 });
        await expect(page.getByText(/Σύνολο πελατών|Total clients/i).first()).toBeVisible();
    });

    test('client directory renders with the CRM table', async ({ page }) => {
        await page.goto('/customers');

        await expect(page).toHaveURL(/\/customers/);
        await expect(
            page.getByRole('heading', { name: /client directory|πελατολόγιο|πελάτες|πελατών|clients/i }).first()
        ).toBeVisible({ timeout: 20000 });
    });

    test('opportunities page is reachable', async ({ page }) => {
        await page.goto('/opportunities');

        await expect(page).not.toHaveURL(/auth\/signin/);
        await expect(
            page.getByText(/ευκαιρί|opportunit/i).first()
        ).toBeVisible({ timeout: 20000 });
    });

    test('renewals pipeline is reachable', async ({ page }) => {
        await page.goto('/renewals');

        await expect(page).not.toHaveURL(/auth\/signin/);
        await expect(page.getByText(/ανανεώσ|renewal/i).first()).toBeVisible({ timeout: 20000 });
    });
    test('questionnaire manager lists the professional system templates', async ({ page }) => {
        await page.goto('/questionnaires');

        await expect(page).toHaveURL(/questionnaires/);
        const templates = [
            /Motor Insurance Intake|Στοιχεία ασφάλισης οχήματος/,
            /Home Insurance Assessment|Έλεγχος αναγκών κατοικίας/,
            /Health Insurance Needs Analysis|Ανάγκες ασφάλισης υγείας/,
            /Life Insurance Review|Έλεγχος ασφάλισης ζωής/,
            /Pet Insurance Questionnaire|Ασφάλιση κατοικιδίου/,
            /Travel Insurance Intake|Στοιχεία ταξιδιωτικής ασφάλισης/,
            /Annual Insurance Needs Review|Ετήσιος έλεγχος ασφαλιστικών αναγκών/,
        ];
        for (const name of templates) {
            await expect(page.getByText(name).first()).toBeVisible({ timeout: 20000 });
        }
        // Retired English-only seed placeholders must not surface.
        await expect(page.getByText('Motor Risk Assessment')).toHaveCount(0);
        await expect(page.getByText('Health & Lifestyle Assessment')).toHaveCount(0);
    });
});

/**
 * MEDIC evidence ladder — the blueprint's own E2E verification list:
 * confirm a gap (probable → confirmed) on the agent customer-policy view, see
 * the opportunity carry the Pain + transparent score, and log a discovery note.
 * Fixtures mirror scripts/seed-agent-demo.mjs row shapes (relationship +
 * manage grant + gap on the provisioned E2E-MOT-001 policy).
 */
test.describe('MEDIC evidence ladder', () => {
    test.describe.configure({ mode: 'serial' });

    let agentId: string;
    let phId: string;
    let policyId: string;
    let gapId: string;
    let oppId: string;

    async function prismaClient() {
        const { PrismaClient } = await import('@prisma/client');
        return new PrismaClient();
    }

    test.beforeAll(async () => {
        const db = await prismaClient();
        try {
            const [agent, ph] = await Promise.all([
                db.user.findFirstOrThrow({ where: { email: 'e2e-agent@policywallet.test' }, select: { id: true } }),
                db.user.findFirstOrThrow({ where: { email: 'e2e-ph@policywallet.test' }, select: { id: true } }),
            ]);
            agentId = agent.id;
            phId = ph.id;

            const policy = await db.policy.findFirstOrThrow({
                where: { ownerUserId: phId, policyNumber: 'E2E-MOT-001' },
                select: { id: true, lineOfBusiness: true },
            });
            policyId = policy.id;

            let rel = await db.customerRelationship.findFirst({
                where: { agentUserId: agentId, policyholderUserId: phId },
                select: { id: true },
            });
            if (rel) {
                await db.customerRelationship.update({
                    where: { id: rel.id },
                    data: { status: 'active', activationStatus: 'active' },
                });
            } else {
                rel = await db.customerRelationship.create({
                    data: { agentUserId: agentId, policyholderUserId: phId, status: 'active', activationStatus: 'active' },
                    select: { id: true },
                });
            }

            // confirmGap gates on canWrite: a manage-level policy-scoped grant.
            const scope = `policy:${policyId}`;
            const grant = await db.accessGrant.findFirst({
                where: { granterUserId: phId, granteeUserId: agentId, scope, status: 'active' },
                select: { id: true, permissions: true },
            });
            if (!grant) {
                await db.accessGrant.create({
                    data: { granterUserId: phId, granteeUserId: agentId, scope, permissions: 'manage', status: 'active' },
                });
            } else if (grant.permissions !== 'manage') {
                await db.accessGrant.update({ where: { id: grant.id }, data: { permissions: 'manage' } });
            }

            const def = await db.gapDefinition.findFirstOrThrow({ select: { id: true } });
            // Every gap row records the run that produced it (B0.2); a fixture
            // row gets a completed fixture run rather than a provenance hole.
            const fixtureRun = await db.policyAnalysisRun.create({
                data: {
                    policyId,
                    userId: phId,
                    provider: 'fixture',
                    model: 'e2e-medic-ladder',
                    status: 'completed',
                    startedAt: new Date(),
                    finishedAt: new Date(),
                },
                select: { id: true },
            });
            const gap = await db.gapInstance.create({
                data: {
                    policyId,
                    analysisRunId: fixtureRun.id,
                    lineOfBusiness: policy.lineOfBusiness,
                    gapDefinitionId: def.id,
                    severity: 'high',
                    status: 'open',
                    validationState: 'probable',
                    aiExplanation: 'E2E MEDIC ladder fixture gap',
                    aiExplanationEl: 'Δοκιμαστικό κενό για τη σκάλα τεκμηρίωσης',
                },
                select: { id: true },
            });
            gapId = gap.id;

            const opp = await db.opportunity.create({
                data: {
                    relationshipId: rel.id,
                    policyId,
                    gapInstanceId: gapId,
                    ownerAgentUserId: agentId,
                    status: 'open',
                    notes: 'E2E MEDIC fixture opportunity',
                    medic: {
                        pain: {
                            category: 'coverage_gap',
                            gapInstanceIds: [gapId],
                            summary: 'Δοκιμαστικό κενό',
                            severity: 'high',
                            validationState: 'probable',
                        },
                    },
                    medicScore: 17,
                    medicUpdatedAt: new Date(),
                },
                select: { id: true },
            });
            oppId = opp.id;
        } finally {
            await db.$disconnect();
        }
    });

    test.afterAll(async () => {
        const db = await prismaClient();
        try {
            const thread = await db.collaborationThread.findFirst({
                where: { linkedOpportunityId: oppId },
                select: { id: true },
            });
            if (thread) {
                await db.collaborationMessage.deleteMany({ where: { threadId: thread.id } });
                await db.collaborationThread.delete({ where: { id: thread.id } });
            }
            if (oppId) await db.opportunity.deleteMany({ where: { id: oppId } });
            if (gapId) await db.gapInstance.deleteMany({ where: { id: gapId } });
        } finally {
            await db.$disconnect();
        }
    });

    test('advisor confirms an AI-probable gap (probable → confirmed)', async ({ page }) => {
        test.setTimeout(90_000); // remote-pooler page loads
        await page.goto(`/customers/${phId}/policy/${policyId}`);

        // The AI-probable chip renders on the fixture gap…
        await expect(page.getByText(/^Πιθανό$|^Probable$/).first()).toBeVisible({ timeout: 30000 });
        // …and the advisor's forward-only confirm action flips it.
        await page.getByRole('button', { name: /Επιβεβαίωση κενού|Confirm gap/i }).first().click();
        await expect(page.getByText(/^Επιβεβαιωμένο$|^Confirmed$/).first()).toBeVisible({ timeout: 15000 });

        // The observable contract: the ladder advanced in the DB — and the
        // linked opportunity's medic mirror + score advanced WITH it.
        const db = await prismaClient();
        try {
            await expect
                .poll(async () => {
                    const g = await db.gapInstance.findUnique({ where: { id: gapId }, select: { validationState: true } });
                    return g?.validationState;
                }, { timeout: 15000 })
                .toBe('confirmed');
            await expect
                .poll(async () => {
                    const o = await db.opportunity.findUnique({ where: { id: oppId }, select: { medic: true } });
                    return (o?.medic as any)?.pain?.validationState;
                }, { timeout: 15000 })
                .toBe('confirmed');
        } finally {
            await db.$disconnect();
        }
    });

    test('opportunity modal shows the scorecard and logs a discovery note', async ({ page }) => {
        test.setTimeout(90_000);
        await page.goto('/opportunities');

        // Open the fixture opportunity's update modal (row actions reveal on hover;
        // Playwright hovers implicitly on click).
        await page.getByRole('button', { name: /Ενημέρωση|Update/i }).first().click();

        // Scorecard behind progressive disclosure — open it and see the transparent
        // ratings (the pain dimension carries the seeded evidence).
        await page.getByText(/Προβολή αξιολόγησης|Show qualification/i).click();
        await expect(page.getByText(/Ανάγκη|^Need$/).first()).toBeVisible();
        await expect(page.getByText(/Ελλιπής εικόνα|Incomplete picture/i).first()).toBeVisible();

        // Log a discovery note (the §I capture path) and verify it persisted as a
        // private note message on the lazily-created linked thread.
        await page.locator('#opp-log-note').fill('E2E: ο σύζυγος αποφασίζει για τα οικονομικά');
        await page.getByRole('button', { name: /Αποθήκευση σημείωσης|Save note/i }).click();
        await expect(page.getByText(/Η σημείωση αποθηκεύτηκε|Note saved/i).first()).toBeVisible({ timeout: 15000 });

        const db = await prismaClient();
        try {
            await expect
                .poll(async () => {
                    const thread = await db.collaborationThread.findFirst({
                        where: { linkedOpportunityId: oppId },
                        select: { id: true },
                    });
                    if (!thread) return 0;
                    return db.collaborationMessage.count({ where: { threadId: thread.id, messageType: 'note' } });
                }, { timeout: 15000 })
                .toBeGreaterThan(0);
        } finally {
            await db.$disconnect();
        }
    });

    test('§F inline fields make the opportunity qualified («Πλήρης εικόνα»)', async ({ page }) => {
        test.setTimeout(90_000);
        // Depends on test 1 (serial): pain is now confirmed. With the € figure
        // and an identified economic buyer added here, the transparent gate
        // (pain≥confirmed + €metric + EB + score≥50) must flip to qualified —
        // this state was UNREACHABLE before the patch path existed.
        await page.goto('/opportunities');
        await page.getByRole('button', { name: /Ενημέρωση|Update/i }).first().click();
        await page.getByText(/Προβολή αξιολόγησης|Show qualification/i).click();
        await expect(page.getByText(/Ελλιπής εικόνα|Incomplete picture/i).first()).toBeVisible();

        // Metrics: € value-at-risk inline field.
        await page.locator('#medic-var').fill('25000');
        await page.locator('#medic-var-save').click();
        await expect(page.getByText(/25[.,]000\s*€|€\s*25[.,]000/).first()).toBeVisible({ timeout: 15000 });

        // Economic buyer: named by the advisor = identified.
        await page.locator('#medic-eb-name').fill('Μαρία Ε2Ε');
        await page.locator('#medic-eb-save').click();

        // The badge flips in place (medicView refresh, no reload).
        await expect(page.getByText(/Πλήρης εικόνα|Full picture/i).first()).toBeVisible({ timeout: 15000 });

        // Staleness guard: closing and reopening must NOT resurrect pre-patch
        // data — the modal re-seeds from the list row, so the row must have
        // been updated too (onMedicChange). Regression: saved € and EB looked
        // lost on reopen.
        await page.getByRole('dialog').getByRole('button', { name: /Κλείσιμο|Close/i }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.getByRole('button', { name: /Ενημέρωση|Update/i }).first().click();
        await page.getByText(/Προβολή αξιολόγησης|Show qualification/i).click();
        await expect(page.getByText(/Πλήρης εικόνα|Full picture/i).first()).toBeVisible({ timeout: 15000 });
        await expect(page.getByText(/25[.,]000\s*€|€\s*25[.,]000/).first()).toBeVisible();

        // Observable contract in the DB: score crossed the gate + EB persisted.
        const db = await prismaClient();
        try {
            await expect
                .poll(async () => {
                    const o = await db.opportunity.findUnique({
                        where: { id: oppId },
                        select: { medicScore: true, medic: true },
                    });
                    const eb = (o?.medic as any)?.stakeholders?.find((s: any) => s.stance === 'economic_buyer');
                    return o?.medicScore != null && o.medicScore >= 50 && eb?.identified === true;
                }, { timeout: 15000 })
                .toBe(true);
        } finally {
            await db.$disconnect();
        }
    });

    test('opening the modal + edit strip logs nothing to the console', async ({ page }) => {
        test.setTimeout(90_000);
        // Lives here rather than in agent-console-clean.spec.ts because that
        // spec has no opportunity fixture and would silently SKIP — a check
        // that stops measuring must not look like a pass.
        const problems: string[] = [];
        const ignorable = [
            /_vercel\//i,
            /va\.vercel-scripts/i,
            /Invalid Sentry Dsn/i,
            /Download the React DevTools/i,
            // Reported with its URL by the response listener below instead.
            /Failed to load resource/i,
        ];
        const real = (t: string) => !ignorable.some((re) => re.test(t));
        page.on('console', (msg) => {
            if ((msg.type() === 'error' || msg.type() === 'warning') && real(msg.text())) {
                problems.push(`[${msg.type()}] ${msg.text()}`);
            }
        });
        page.on('pageerror', (err) => problems.push(`[pageerror] ${err.message}`));
        page.on('response', (res) => {
            if (res.status() >= 400 && real(res.url())) {
                problems.push(`[http ${res.status()}] ${res.request().method()} ${res.url()}`);
            }
        });

        await page.goto('/opportunities');
        await page.getByRole('button', { name: /Ενημέρωση|Update/i }).first().click();
        await page.getByText(/Προβολή αξιολόγησης|Show qualification/i).click();
        await expect(page.locator('#medic-var')).toBeVisible();
        // Typing into the controlled inputs is where a React warning surfaces.
        await page.locator('#medic-var').fill('4321');
        await page.locator('#medic-eb-name').count();
        await page.waitForTimeout(500);

        expect(problems, `console problems:\n${problems.join('\n')}`).toEqual([]);
    });

    test('scorecard edit strip fits a 320px phone', async ({ page }) => {
        test.setTimeout(90_000);
        // The audit's viewport spec covers agent LIST pages at >=375px; the
        // modal's §F edit strip had never rendered at phone widths. 320 is the
        // narrowest supported width and the one Greek compounds break first.
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto('/opportunities');
        await page.getByRole('button', { name: /Ενημέρωση|Update/i }).first().click();
        await page.getByText(/Προβολή αξιολόγησης|Show qualification/i).click();
        await expect(page.locator('#medic-var')).toBeVisible();

        // No sideways scroll with the modal + scorecard open.
        const overflow = await page.evaluate(() => ({
            scrollW: document.documentElement.scrollWidth,
            clientW: document.documentElement.clientWidth,
        }));
        expect(overflow.scrollW, 'horizontal overflow with edit strip open').toBeLessThanOrEqual(overflow.clientW + 1);

        // The controls sit inside the viewport and meet the 24px tap floor.
        const input = await page.locator('#medic-var').boundingBox();
        const save = await page.locator('#medic-var-save').boundingBox();
        expect(input && save).toBeTruthy();
        expect(input!.x + input!.width).toBeLessThanOrEqual(320);
        expect(save!.x + save!.width).toBeLessThanOrEqual(320);
        expect(save!.height).toBeGreaterThanOrEqual(24);
    });
});

test.describe('Risk tools for an advisor', () => {
    let db: import('@prisma/client').PrismaClient
    test.beforeAll(async () => { db = new (await import('@prisma/client')).PrismaClient() })
    test.afterAll(async () => { await db.$disconnect() })

    test('a client risk decision is saved, put in the tasks, and printed', async ({ page }) => {
        const agent = await db.user.findUniqueOrThrow({ where: { email: 'e2e-agent@policywallet.test' }, select: { id: true } })
        const relationship = await db.customerRelationship.findFirstOrThrow({ where: { agentUserId: agent.id, status: { notIn: ['inactive', 'terminated'] } }, select: { policyholderUserId: true } })
        const mine = { userId: agent.id, kind: { in: ['riskDecision', 'riskFigures'] }, recipientId: relationship.policyholderUserId }
        const clean = async () => {
            await db.reviewEntry.deleteMany({ where: mine })
            await db.userTask.deleteMany({ where: { userId: agent.id, id: { startsWith: 'risk_' } } })
        }
        await clean()
        try {
            await page.goto(`/customers/${relationship.policyholderUserId}/risk`)
            // Without a risk that waits for a decision, the first folded group is opened.
            await expect(page.getByText(/πιθανότητες|probabilities/)).toBeVisible()
            await page.locator('main details').evaluateAll((all) => all.forEach((d) => { (d as HTMLDetailsElement).open = true }))
            await page.getByRole('button', { name: /^(Απόφαση|Decide): / }).first().click()
            await page.getByRole('radio', { name: /Μείωση|Reduce/ }).check()
            await page.locator('input[type="date"]').fill('2030-05-20')
            await page.getByRole('button', { name: /^(Αποθήκευση|Save)$/ }).click()
            await expect.poll(() => db.reviewEntry.count({ where: { ...mine, kind: 'riskDecision' } })).toBe(1)
            await expect(page.getByText(/Επανέλεγχος 20\/05\/2030|Review 20\/05\/2030/)).toBeVisible()
            expect(await db.userTask.count({ where: { userId: agent.id, id: { startsWith: 'risk_' }, status: 'pending' } })).toBe(1)

            await page.goto(`/customers/${relationship.policyholderUserId}/risk?view=loss`)
            await page.getByRole('button', { name: /Νοσηλεία|Hospital stay/ }).click()
            await page.getByLabel(/Λογαριασμός νοσηλείας|Hospital bill/).fill('12000')
            await page.getByRole('button', { name: /Αποθήκευση ποσών|Save amounts/ }).click()
            await expect.poll(() => db.reviewEntry.count({ where: { ...mine, kind: 'riskFigures' } })).toBe(1)

            await page.goto(`/customers/${relationship.policyholderUserId}/risk/report`)
            await expect(page.locator('#risk-sheet')).toContainText(/12[.,]000/)
            await page.emulateMedia({ media: 'print' })
            await expect(page.locator('#risk-sheet')).toBeVisible()
            await expect(page.locator('aside, nav').first()).toBeHidden()
        } finally { await clean() }
    })

    test('a client of someone else has no risk page', async ({ page }) => {
        await page.goto('/customers/not-a-client/risk')
        await expect(page.locator('body')).not.toContainText(/Σχέδιο|Risk plan/)
    })

    test('the register lists the client, and a meeting is recorded with its next contact', async ({ page }) => {
        const agent = await db.user.findUniqueOrThrow({ where: { email: 'e2e-agent@policywallet.test' }, select: { id: true } })
        const relationship = await db.customerRelationship.findFirstOrThrow({ where: { agentUserId: agent.id, status: { notIn: ['inactive', 'terminated'] } }, select: { policyholderUserId: true } })
        const client = relationship.policyholderUserId
        const mine = { userId: agent.id, kind: 'clientMeeting', recipientId: client }
        const clean = async () => {
            await db.reviewEntry.deleteMany({ where: mine })
            await db.userTask.deleteMany({ where: { userId: agent.id, id: { startsWith: 'meeting_' } } })
        }
        await clean()
        try {
            await page.goto('/insights/book?view=client')
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Μητρώο κινδύνων|Risk register/)
            await page.locator(`a[href="/customers/${client}/risk?view=meeting"]`).click()
            await page.waitForURL(/view=meeting/)
            await page.getByRole('checkbox').first().check()
            await page.getByLabel(/Σημειώσεις|Notes/).fill('E2E meeting')
            await page.getByLabel(/Επόμενη επικοινωνία|Next contact/).fill('2030-05-20')
            await page.getByRole('button', { name: /^(Αποθήκευση|Save)$/ }).click()
            await expect.poll(() => db.reviewEntry.count({ where: mine })).toBe(1)
            expect(await db.userTask.count({ where: { userId: agent.id, id: { startsWith: 'meeting_' }, status: 'pending' } })).toBe(1)
            await expect(page.getByRole('listitem').filter({ hasText: 'E2E meeting' })).toBeVisible()
            await page.getByRole('button', { name: /^(Διαγραφή|Delete): / }).click()
            await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: /^(Διαγραφή|Delete)$/ }).click()
            await expect.poll(() => db.reviewEntry.count({ where: mine })).toBe(0)
            expect(await db.userTask.count({ where: { userId: agent.id, id: { startsWith: 'meeting_' } } })).toBe(0)
        } finally { await clean() }
    })

    test('the business test saves what the advisor will do, with a reminder', async ({ page }) => {
        const agent = await db.user.findUniqueOrThrow({ where: { email: 'e2e-agent@policywallet.test' }, select: { id: true } })
        const mine = { userId: agent.id, kind: 'businessPlan' }
        const clean = async () => {
            await db.reviewEntry.deleteMany({ where: mine })
            await db.userTask.deleteMany({ where: { userId: agent.id, id: { startsWith: 'business_' } } })
        }
        await clean()
        try {
            await page.goto('/insights/business')
            await page.getByRole('button', { name: /Φεύγουν μεγάλοι πελάτες|Large clients leave/ }).click()
            await page.getByRole('textbox', { name: /Ενέργειες|Actions/ }).fill('E2E plan')
            await page.locator('input[type="date"]').fill('2030-05-20')
            await page.getByRole('button', { name: /Αποθήκευση σχεδίου|Save plan/ }).click()
            await expect.poll(() => db.reviewEntry.count({ where: mine })).toBe(1)
            await expect(page.locator('#plans')).toContainText('E2E plan')
            expect(await db.userTask.count({ where: { userId: agent.id, id: { startsWith: 'business_' }, status: 'pending' } })).toBe(1)
        } finally { await clean() }
    })

    test('the area view answers for an area', async ({ page }) => {
        await page.goto('/insights/exposure?peril=flood')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Έκθεση ανά περιοχή|Exposure by area/)
    })
})
