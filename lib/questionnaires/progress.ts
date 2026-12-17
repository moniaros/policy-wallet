interface Field { id: string; required?: boolean; type?: string }

export function questionnaireProgress(fields: Field[], answers: Record<string, unknown>) {
    let count = 0
    let missingRequired = false
    for (const field of fields) {
        const entry = Object.hasOwn(answers, field.id) ? answers[field.id] : undefined
        const value = entry && typeof entry === "object" && "value" in entry ? entry.value : entry
        const filled = field.type === "boolean" ? typeof value === "boolean"
            : field.type === "number" ? typeof value === "number" && Number.isFinite(value)
            : typeof value === "string" && value.trim().length > 0
        if (filled) count++
        else if (field.required) missingRequired = true
    }
    return {
        answeredCount: count,
        progress: fields.length ? Math.round(count * 100 / fields.length) : 0,
        canSubmit: fields.length > 0 && !missingRequired && count * 2 >= fields.length,
    }
}
