import { NextResponse } from "next/server"
import { logger } from "@/lib/logger"

export type ApiResponse<T> = {
    data: T | null;
    meta: {
        request_id: string;
        language: string;
    };
    error: {
        code: string;
        message: string;
        details?: any;
        status: number;
    } | null;
}

export function createApiResponse<T>(
    data: T,
    language: string = "el"
): NextResponse {
    const body: ApiResponse<T> = {
        data,
        meta: {
            request_id: crypto.randomUUID(),
            language
        },
        error: null
    }
    return NextResponse.json(body)
}

export function createApiError(
    code: string,
    message: string,
    status: number = 400,
    details?: any,
    language: string = "el"
): NextResponse {
    // A server fault's cause belongs in the log, not with whoever triggered it:
    // a Prisma message names tables, columns and the values that clashed.
    if (status >= 500 && details != null) {
        logger("error", message, { code, details })
        details = undefined
    }
    const body: ApiResponse<null> = {
        data: null,
        meta: {
            request_id: crypto.randomUUID(),
            language
        },
        error: {
            code,
            message,
            details,
            status
        }
    }
    return NextResponse.json(body, { status })
}
