import { defineCheck } from 'orca/testing'
import type { RotSnapshot } from './protocol'

const now = Date.now()

const sample: RotSnapshot = {
  focusedWorkspace: 'dotfiles',
  scannedAt: now,
  activeSession: null,
  sessions: [
    {
      id: 'claude:f79a6cd9',
      sessionId: 'f79a6cd9',
      workspacePath: '/Users/gohan/dotfiles',
      agent: 'claude',
      label: 'gohan/dotfiles',
      score: 64,
      level: 'warn',
      contextTokens: 320_000,
      contextLimit: 400_000,
      contextPct: 80.0,
      ctxScore: 26.7,
      compactScore: 14,
      compactions: 2,
      errScore: 25.0,
      effScore: 5.0,
      rereadScore: 7.5,
      maxRereads: 3,
      mostRereadFile: 'health.rs',
      consecutiveErrors: 0,
      updatedAt: now - 120_000,
    },
    {
      id: 'gemini:0df57e0b',
      sessionId: '0df57e0b',
      workspacePath: '/Users/gohan/orca/workspaces/dotfiles/langostino',
      agent: 'gemini',
      label: 'dotfiles/langostino',
      score: 12,
      level: 'ok',
      contextTokens: 500_000,
      contextLimit: 1_000_000,
      contextPct: 50.0,
      ctxScore: 6.7,
      compactScore: 0,
      compactions: 0,
      errScore: 0,
      effScore: 0,
      rereadScore: 5.0,
      maxRereads: 2,
      mostRereadFile: 'GEMINI.md',
      consecutiveErrors: 0,
      updatedAt: now - 10_000,
    },
  ],
}

export default defineCheck({
  'mixed-sessions': {
    requests: {
      'rot.get': sample,
      'rot.refresh': sample,
    },
  },
})
