import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: ['./tests/setup.ts'],
        // `.claude/**`: Claude Code puts git worktrees under .claude/worktrees/.
        // Each is a full copy of the repo, so without this a run from the main
        // checkout also ran every worktree's tests — and `-u` rewrote their
        // snapshot fixtures from the MAIN checkout's files (2026-11-25).
        exclude: ['tests/e2e/**', 'node_modules/**', '.claude/**'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json', 'html'],
            exclude: [
                'node_modules/',
                'tests/',
                '**/*.config.ts',
                '**/*.d.ts',
                '**/types.ts',
            ],
        },
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './'),
        },
    },
})
