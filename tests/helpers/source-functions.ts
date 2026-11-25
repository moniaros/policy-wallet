/**
 * A source walker for guards that attribute a call site to the NAMED function
 * containing it. Copied from the consent guard in
 * tests/unit/ai-processing-consent-gate.test.ts (which keeps its own copy and
 * its own probe); used by tests/unit/extraction-spend-bounds.test.ts.
 * Pure text processing: no imports, no side effects.
 */

const NOT_A_FUNCTION_NAME = new Set([
    'if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'typeof', 'await', 'new', 'else',
    'do', 'try', 'yield', 'delete', 'void', 'throw', 'case', 'import', 'export', 'super', 'this',
    'with', 'in', 'of', 'as', 'instanceof',
])

/**
 * Blank comments, string / template literals and regex literals — keeping
 * every character position (newlines included) so indices map back to the
 * original source. What is left is the code whose braces and identifiers
 * the function walker can trust.
 */
export function blankNonCode(src: string): string {
    const out = src.split('')
    const n = src.length
    const blank = (from: number, to: number) => {
        for (let k = from; k < to && k < n; k++) if (out[k] !== '\n') out[k] = ' '
    }
    let i = 0
    let lastSignificant = ''
    while (i < n) {
        const c = src[i]
        const d = src[i + 1]
        if (c === '/' && d === '/') {
            const e = src.indexOf('\n', i)
            const end = e === -1 ? n : e
            blank(i, end)
            i = end
            continue
        }
        if (c === '/' && d === '*') {
            const e = src.indexOf('*/', i + 2)
            const end = e === -1 ? n : e + 2
            blank(i, end)
            i = end
            continue
        }
        if (c === '"' || c === "'") {
            let j = i + 1
            while (j < n && src[j] !== c && src[j] !== '\n') {
                if (src[j] === '\\') j++
                j++
            }
            blank(i + 1, j)
            i = j + 1
            lastSignificant = c
            continue
        }
        if (c === '`') {
            let j = i + 1
            let depth = 0
            while (j < n) {
                if (src[j] === '\\') { j += 2; continue }
                if (depth === 0 && src[j] === '`') break
                if (src[j] === '$' && src[j + 1] === '{') { depth++; j += 2; continue }
                if (depth > 0 && src[j] === '{') { depth++; j++; continue }
                if (depth > 0 && src[j] === '}') { depth--; j++; continue }
                j++
            }
            blank(i + 1, j)
            i = j + 1
            lastSignificant = c
            continue
        }
        // A regex literal can only follow an operator / opener / keyword, never
        // an operand — that is how `a / b` is told apart from `/\}/`.
        if (c === '/' && /[(,=:[!&|?{};]|^/.test(lastSignificant) && d !== undefined) {
            let j = i + 1
            let inClass = false
            while (j < n && src[j] !== '\n') {
                if (src[j] === '\\') { j += 2; continue }
                if (src[j] === '[') inClass = true
                else if (src[j] === ']') inClass = false
                else if (src[j] === '/' && !inClass) break
                j++
            }
            blank(i + 1, j)
            i = j + 1
            lastSignificant = ')'
            continue
        }
        if (!/\s/.test(c)) {
            // `return /re/` — keep the keyword visible to the regex heuristic.
            if (/[A-Za-z_$\d]/.test(c)) {
                let k = i
                while (k < n && /[A-Za-z_$\d]/.test(src[k])) k++
                const word = src.slice(i, k)
                lastSignificant = word === 'return' || word === 'typeof' || word === 'case' ? '(' : 'a'
                i = k
                continue
            }
            lastSignificant = c
        }
        i++
    }
    return out.join('')
}

export type NamedFunction = { name: string; start: number; open: number; close: number; kind: 'function' | 'statement' }

function matchingClose(code: string, openIdx: number, open: string, close: string): number {
    let depth = 0
    for (let i = openIdx; i < code.length; i++) {
        if (code[i] === open) depth++
        else if (code[i] === close) {
            depth--
            if (depth === 0) return i
        }
    }
    return -1
}

/** From the `:` of a return-type annotation to the `{` that opens the body. */
function bodyOpenAfterAnnotation(code: string, colon: number): number | null {
    let depth = 0
    let seen = ''
    for (let i = colon + 1; i < code.length; i++) {
        const c = code[i]
        if (c === '=' && code[i + 1] === '>') { seen += '=>'; i++; continue }
        if (c === '<' || c === '(' || c === '[') depth++
        else if (c === '>' || c === ')' || c === ']') depth--
        else if (c === '{') {
            if (depth === 0 && seen.length > 0 && !/[:|&,=(<[]$/.test(seen)) return i
            depth++
        } else if (c === '}') depth--
        // `;` / `=` end the declaration only at depth 0 — inside an object
        // type (`Promise<{ status: "ok"; reason?: string }>`) they are members.
        else if (depth === 0 && (c === ';' || c === '=')) return null
        if (!/\s/.test(c)) seen += c
    }
    return null
}

/**
 * Every NAMED function with a `{ … }` body — declarations, class and
 * object-literal methods, arrow consts — with the index range of its body.
 * Anonymous closures are not entries: a call inside one is attributed to the
 * named function that contains it, which is the function that owns the gate.
 */
export function namedFunctions(code: string): NamedFunction[] {
    const out: NamedFunction[] = []
    const seenOpens = new Set<number>()
    const add = (name: string, start: number, open: number) => {
        if (seenOpens.has(open)) return
        const close = matchingClose(code, open, '{', '}')
        if (close === -1) return
        seenOpens.add(open)
        out.push({ name, start, open, close, kind: 'function' })
    }

    const DECL = /(?:^|[\n;{}])[ \t]*(?:export\s+)?(?:default\s+)?(?:public\s+|private\s+|protected\s+)?(?:static\s+)?(?:async\s+)?(?:function\s*\*?\s*)?([A-Za-z_$][\w$]*)\s*(?:<[^()]*?>)?\s*\(/g
    for (const m of code.matchAll(DECL)) {
        const name = m[1]
        if (NOT_A_FUNCTION_NAME.has(name)) continue
        const paren = m.index! + m[0].length - 1
        const closeParen = matchingClose(code, paren, '(', ')')
        if (closeParen === -1) continue
        let k = closeParen + 1
        while (k < code.length && /\s/.test(code[k])) k++
        let open: number | null = null
        if (code[k] === '{') open = k
        else if (code[k] === ':') open = bodyOpenAfterAnnotation(code, k)
        if (open === null) continue
        add(name, m.index! + m[0].indexOf(name), open)
    }

    const ARROW = /(?:^|[\n;{}])[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]*?)?=\s*(?:async\s*)?\(/g
    for (const m of code.matchAll(ARROW)) {
        const name = m[1]
        const paren = m.index! + m[0].length - 1
        const closeParen = matchingClose(code, paren, '(', ')')
        if (closeParen === -1) continue
        let k = closeParen + 1
        while (k < code.length && /\s/.test(code[k])) k++
        if (code[k] === ':') {
            // `(): T => {` — walk the annotation up to the arrow.
            let depth = 0
            let j = k + 1
            for (; j < code.length; j++) {
                const c = code[j]
                if (c === '=' && code[j + 1] === '>' && depth === 0) break
                if (c === '<' || c === '(' || c === '[' || c === '{') depth++
                else if (c === '>' || c === ')' || c === ']' || c === '}') depth--
            }
            k = j
        }
        if (code[k] !== '=' || code[k + 1] !== '>') continue
        k += 2
        while (k < code.length && /\s/.test(code[k])) k++
        if (code[k] !== '{') continue
        add(name, m.index! + m[0].indexOf(name), k)
    }

    // A named binding whose initializer is an expression — `export const POST
    // = withApiGuard({…}, async ({ req }) => {…})`, `export const aiGateway =
    // {…}`. The handler is an anonymous closure, so the binding's whole
    // statement is its scope: a call anywhere inside it belongs to `POST`
    // unless a smaller named function contains it.
    const STATEMENT = /(?:^|[\n;{}])[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]*?)?=(?!=|>)\s*/g
    for (const m of code.matchAll(STATEMENT)) {
        const name = m[1]
        const eq = m.index! + m[0].lastIndexOf('=')
        let depth = 0
        let i = eq + 1
        for (; i < code.length; i++) {
            const c = code[i]
            if (c === '(' || c === '{' || c === '[') depth++
            else if (c === ')' || c === '}' || c === ']') depth--
            else if (depth === 0 && (c === ';' || c === '\n')) break
        }
        // Only an initializer that DEFINES a function is a scope — a plain
        // `const result = await ai.extractPolicyData({…})` is not.
        if (!/=>|\bfunction\b|\basync\b/.test(code.slice(eq, i))) continue
        out.push({ name, start: m.index! + m[0].indexOf(name), open: eq, close: i, kind: 'statement' })
    }

    return out.sort((a, b) => a.open - b.open)
}

/**
 * The scope a call site belongs to: the innermost NAMED FUNCTION containing
 * it; only when no named function does (a handler closure handed to
 * `withApiGuard`) the innermost binding statement.
 */
export function enclosingScope(fns: NamedFunction[], at: number): NamedFunction | undefined {
    const containing = fns
        .filter((f) => f.open < at && at < f.close)
        .sort((a, b) => (a.close - a.open) - (b.close - b.open))
    return containing.find((f) => f.kind === 'function') ?? containing[0]
}
