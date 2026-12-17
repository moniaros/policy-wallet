import { describe, expect, it } from "vitest"
import { questionnaireProgress } from "@/lib/questionnaires/progress"

describe("Questionnaire submission", () => {
    const fields = [{ id: "amount", type: "number" }, { id: "choice", type: "boolean", required: true }, { id: "name" }]
    it("counts zero and false but rejects missing choices and blank drafts", () => {
        expect(questionnaireProgress(fields, { amount: 0, choice: false })).toEqual({ answeredCount: 2, progress: 67, canSubmit: true })
        expect(questionnaireProgress(fields, { choice: false, name: " ", stale: "yes" }).canSubmit).toBe(false)
        expect(questionnaireProgress(fields, { amount: 2, name: "ok", choice: "false" }).canSubmit).toBe(false)
    })
    it("handles old wrapped values and empty templates", () => {
        expect(questionnaireProgress(fields, { choice: { value: true }, name: "x" }).canSubmit).toBe(true)
        expect(questionnaireProgress([], {})).toEqual({ answeredCount: 0, progress: 0, canSubmit: false })
    })
})
