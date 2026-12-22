/**
 * One quoted CSV cell that a spreadsheet shows as text. A cell starting with
 * = + - @ (or a tab / return) runs as a formula when the file is opened, and
 * these cells hold names people typed about themselves — so those get a leading
 * apostrophe. A phone number (+30…) is data, not a formula, and stays as it is.
 */
export function csvCell(value: unknown): string {
    const text = String(value ?? "")
    const runs = /^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d\s().-]+$/.test(text)
    return `"${(runs ? `'${text}` : text).replace(/"/g, '""')}"`
}
