export type AgentKind = 'claude' | 'gemini'
export type RotLevel = 'ok' | 'early' | 'warn' | 'critical'

export interface SessionRot {
  id: string
  sessionId: string
  workspacePath: string | null
  agent: AgentKind
  label: string
  score: number
  level: RotLevel
  contextTokens: number
  contextLimit: number
  contextPct: number
  ctxScore: number
  compactScore: number
  compactions: number
  errScore: number
  effScore: number
  rereadScore: number
  maxRereads: number
  mostRereadFile: string
  consecutiveErrors: number
  updatedAt: number
}

export interface RotSnapshot {
  sessions: SessionRot[]
  activeSession: SessionRot | null
  focusedWorkspace: string | null
  scannedAt: number
}

declare module 'orca/services' {
  interface PluginRequests {
    'rot.get': { output: RotSnapshot }
    'rot.refresh': { output: RotSnapshot }
    'rot.open': {
      input: { workspacePath: string | null; sessionId: string; agent: AgentKind }
      output: { ok: boolean; reason?: string }
    }
  }
  interface PluginEvents {
    'rot.updated': RotSnapshot
  }
}
