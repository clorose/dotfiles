import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AgentKind, RotLevel, SessionRot } from './protocol'

const CLAUDE_CONTEXT_LIMIT = 400_000
const GEMINI_CONTEXT_LIMIT = 1_000_000
const WINDOW_SIZE = 10
const MAX_AGE_MS = 24 * 60 * 60 * 1000
const MAX_SESSIONS_PER_AGENT = 10

const CLAUDE_READ = new Set(['read'])
const CLAUDE_EDIT = new Set(['write', 'edit', 'multiedit', 'notebookedit'])
const GEMINI_READ = new Set(['read_file', 'view_file'])
const GEMINI_EDIT = new Set([
  'write_file',
  'edit_file',
  'write_to_file',
  'replace_file_content',
  'multi_replace_file_content',
])

const cache = new Map<string, { sig: string; rot: SessionRot | null }>()

export function levelFor(score: number): RotLevel {
  if (score >= 80) return 'critical'
  if (score >= 60) return 'warn'
  if (score >= 30) return 'early'
  return 'ok'
}

export function formatK(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`
  return `${Math.round(tokens / 1000)}K`
}

function finalizeScores(input: {
  id: string
  sessionId: string
  workspacePath: string | null
  agent: AgentKind
  label: string
  contextTokens: number
  contextLimit: number
  compactions: number
  toolOutcomes: boolean[]
  consecutiveErrors: number
  baselineTpe: number | null
  editCount: number
  tokensAtLastEdit: number
  maxRereads: number
  mostRereadFile: string
  updatedAt: number
}): SessionRot {
  const ctxPct = input.contextLimit > 0 ? (input.contextTokens / input.contextLimit) * 100 : 0
  const ctxScore = ctxPct > 40 ? Math.min((ctxPct - 40) / 60, 1) * 40 : 0
  const compactScore = Math.min(input.compactions * 7, 35)
  const combinedCtx = Math.min(ctxScore + compactScore, 55)

  let errScore = 0
  if (input.toolOutcomes.length >= WINDOW_SIZE) {
    const windows: number[] = []
    for (let i = 0; i < input.toolOutcomes.length; i += WINDOW_SIZE) {
      let errs = 0
      for (let j = i; j < Math.min(i + WINDOW_SIZE, input.toolOutcomes.length); j++) {
        if (input.toolOutcomes[j]) errs++
      }
      windows.push(errs)
    }
    if (windows.length >= 2) {
      const bCount = Math.min(2, windows.length - 1)
      const bErr = windows.slice(0, bCount).reduce((a, b) => a + b, 0) / bCount
      const rSlice = windows.slice(-Math.min(3, windows.length))
      const rSum = rSlice.reduce((a, b) => a + b, 0)
      const rErr = rSum / rSlice.length
      if (bErr > 0) {
        errScore = Math.max(0, Math.min(rErr / bErr - 1, 1)) * 25
      } else if (rSum >= 3) {
        errScore = Math.min(rSum / 6, 1) * 25
      }
    }
  }
  const recentOutcomes = input.toolOutcomes.slice(-30)
  if (recentOutcomes.length >= 5) {
    const recentErrs = recentOutcomes.filter(Boolean).length
    const rate = recentErrs / recentOutcomes.length
    if (rate > 0.15) {
      errScore = Math.max(errScore, Math.min((rate - 0.15) / 0.25, 1) * 25)
    }
  }
  if (input.consecutiveErrors >= 3) {
    errScore = Math.max(errScore, Math.min(input.consecutiveErrors / 5, 1) * 25)
  }

  let effScore = 0
  if (input.baselineTpe && input.baselineTpe > 0 && input.editCount > 5) {
    const currentTpe = input.tokensAtLastEdit / input.editCount
    effScore = Math.max(0, Math.min(currentTpe / input.baselineTpe - 1, 1)) * 20
  }

  const rereadScore =
    input.maxRereads >= 2 ? Math.min((input.maxRereads - 1) / 4, 1) * 15 : 0

  const score = Math.min(100, Math.round(combinedCtx + errScore + effScore + rereadScore))

  return {
    id: input.id,
    sessionId: input.sessionId,
    workspacePath: input.workspacePath,
    agent: input.agent,
    label: input.label,
    score,
    level: levelFor(score),
    contextTokens: input.contextTokens,
    contextLimit: input.contextLimit,
    contextPct: Math.round(ctxPct * 10) / 10,
    ctxScore: Math.round(ctxScore * 10) / 10,
    compactScore: Math.round(compactScore * 10) / 10,
    compactions: input.compactions,
    errScore: Math.round(errScore * 10) / 10,
    effScore: Math.round(effScore * 10) / 10,
    rereadScore: Math.round(rereadScore * 10) / 10,
    maxRereads: input.maxRereads,
    mostRereadFile: input.mostRereadFile,
    consecutiveErrors: input.consecutiveErrors,
    updatedAt: input.updatedAt,
  }
}

export function parseClaudeTranscript(
  filePath: string,
  label: string,
  mtimeMs: number,
): SessionRot | null {
  const raw = fs.readFileSync(filePath, 'utf8')
  let lastCtx = 0
  let cumulativeTokens = 0
  let compactions = 0
  let editCount = 0
  let baselineTpe: number | null = null
  let tokensAtLastEdit = 0
  const readsSinceEdit = new Map<string, number>()
  let maxRereads = 0
  let mostRereadFile = ''
  const toolOutcomes: boolean[] = []
  let consecutiveErrors = 0
  let sessionCwd = ''

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let obj: any
    try {
      obj = JSON.parse(line)
    } catch {
      continue
    }
    if (typeof obj.cwd === 'string' && obj.cwd) sessionCwd = obj.cwd
    if (obj.subtype === 'compact_boundary') compactions++

    const msg = obj?.message
    if (!msg || typeof msg !== 'object') continue

    const u = msg.usage
    if (u && typeof u === 'object') {
      const inp = Number(u.input_tokens || 0)
      const cacheCreate = Number(u.cache_creation_input_tokens || 0)
      const cacheRead = Number(u.cache_read_input_tokens || 0)
      const out = Number(u.output_tokens || 0)
      const ctx = inp + cacheCreate + cacheRead + out
      if (ctx > 0) lastCtx = ctx
      cumulativeTokens += inp + out
    }

    const content = msg.content
    if (!Array.isArray(content)) continue
    for (const b of content) {
      if (!b || typeof b !== 'object') continue
      if (b.type === 'tool_use') {
        const name = String(b.name || '').toLowerCase()
        const p = String(b.input?.file_path || b.input?.path || '')
        if (CLAUDE_READ.has(name) && p) {
          const next = (readsSinceEdit.get(p) || 0) + 1
          readsSinceEdit.set(p, next)
          if (next > maxRereads) {
            maxRereads = next
            mostRereadFile = path.basename(p)
          }
        } else if (CLAUDE_EDIT.has(name)) {
          editCount++
          tokensAtLastEdit = cumulativeTokens
          if (editCount === 3 && cumulativeTokens > 0) baselineTpe = cumulativeTokens / 3
          if (p) readsSinceEdit.set(p, 0)
        }
      } else if (b.type === 'tool_result') {
        const isErr = Boolean(b.is_error)
        toolOutcomes.push(isErr)
        consecutiveErrors = isErr ? consecutiveErrors + 1 : 0
      }
    }
  }

  if (sessionCwd && !fs.existsSync(sessionCwd)) {
    return null
  }

  const sessionId = path.basename(filePath, '.jsonl')
  return finalizeScores({
    id: `claude:${sessionId.slice(0, 8)}`,
    sessionId,
    workspacePath: sessionCwd || null,
    agent: 'claude',
    label,
    contextTokens: lastCtx,
    contextLimit: CLAUDE_CONTEXT_LIMIT,
    compactions,
    toolOutcomes,
    consecutiveErrors,
    baselineTpe,
    editCount,
    tokensAtLastEdit,
    maxRereads,
    mostRereadFile,
    updatedAt: mtimeMs,
  })
}

export function parseGeminiTranscript(
  filePath: string,
  convId: string,
  mtimeMs: number,
): SessionRot | null {
  const raw = fs.readFileSync(filePath, 'utf8')
  let lastCtx = 0
  let prevCtx = 0
  let compactions = 0
  let cumulativeTokens = 0
  let editCount = 0
  let baselineTpe: number | null = null
  let tokensAtLastEdit = 0
  const readsSinceEdit = new Map<string, number>()
  let maxRereads = 0
  let mostRereadFile = ''
  const toolOutcomes: boolean[] = []
  let consecutiveErrors = 0
  let label = `gemini-${convId.slice(0, 8)}`
  let worktreeRoot = ''

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let step: any
    try {
      step = JSON.parse(line)
    } catch {
      continue
    }

    if (step.type === 'PLANNER_RESPONSE') {
      const inp = Number(step.input_tokens || 0)
      const cache = Number(step.cache_read_tokens || 0)
      const out = Number(step.output_tokens || 0)
      const ctx = inp + cache
      if (ctx > 0) {
        if (prevCtx > 80_000 && ctx < prevCtx * 0.6) compactions++
        prevCtx = ctx
        lastCtx = ctx
      }
      cumulativeTokens += inp + out

      for (const tc of step.tool_calls || []) {
        if (!tc || typeof tc !== 'object') continue
        const name = String(tc.name || '').toLowerCase()
        const args = tc.args || {}
        const rawPath = args.Path || args.TargetFile || args.AbsolutePath || args.path || ''
        const p = typeof rawPath === 'string' ? rawPath.trim().replace(/^"|"$/g, '') : ''

        if (p && !worktreeRoot && p.includes('/workspaces/')) {
          const [prefix, rest] = p.split('/workspaces/')
          const parts = rest?.split('/')
          if (parts && parts.length >= 2) {
            label = `${parts[0]}/${parts[1]}`
            worktreeRoot = `${prefix}/workspaces/${parts[0]}/${parts[1]}`
          }
        }

        if (GEMINI_READ.has(name) && p) {
          const next = (readsSinceEdit.get(p) || 0) + 1
          readsSinceEdit.set(p, next)
          if (next > maxRereads) {
            maxRereads = next
            mostRereadFile = path.basename(p)
          }
        } else if (GEMINI_EDIT.has(name)) {
          editCount++
          tokensAtLastEdit = cumulativeTokens
          if (editCount === 3 && cumulativeTokens > 0) baselineTpe = cumulativeTokens / 3
          if (p) readsSinceEdit.set(p, 0)
        }
      }
    } else if (step.type === 'GENERIC') {
      const exitCode = step.exit_code
      const status = String(step.status || '').toUpperCase()
      const isErr =
        (exitCode !== undefined && exitCode !== null && exitCode !== 0) ||
        status === 'ERROR' ||
        status === 'FAILED'
      toolOutcomes.push(isErr)
      consecutiveErrors = isErr ? consecutiveErrors + 1 : 0
    }
  }

  if (worktreeRoot && !fs.existsSync(worktreeRoot)) {
    return null
  }

  return finalizeScores({
    id: `gemini:${convId.slice(0, 8)}`,
    sessionId: convId,
    workspacePath: worktreeRoot || null,
    agent: 'gemini',
    label,
    contextTokens: lastCtx,
    contextLimit: GEMINI_CONTEXT_LIMIT,
    compactions,
    toolOutcomes,
    consecutiveErrors,
    baselineTpe,
    editCount,
    tokensAtLastEdit,
    maxRereads,
    mostRereadFile,
    updatedAt: mtimeMs,
  })
}

function collectClaudeFiles(
  now: number,
): { filePath: string; label: string; mtimeMs: number; size: number }[] {
  const root = path.join(os.homedir(), '.claude', 'projects')
  const found: { filePath: string; label: string; mtimeMs: number; size: number }[] = []
  let dirs: fs.Dirent[]
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return found
  }
  for (const d of dirs) {
    if (!d.isDirectory()) continue
    const dirPath = path.join(root, d.name)
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true })
    } catch {
      continue
    }
    const label = d.name.split('-').filter(Boolean).slice(-2).join('/') || d.name
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue
      const fp = path.join(dirPath, e.name)
      try {
        const st = fs.statSync(fp)
        if (now - st.mtimeMs <= MAX_AGE_MS && st.size > 0) {
          found.push({ filePath: fp, label, mtimeMs: st.mtimeMs, size: st.size })
        }
      } catch {
        continue
      }
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return found.slice(0, MAX_SESSIONS_PER_AGENT * 2)
}

function collectGeminiFiles(
  now: number,
): { filePath: string; convId: string; mtimeMs: number; size: number }[] {
  const root = path.join(os.homedir(), 'Library', 'Application Support', 'orca', 'agy-sessions')
  const found: { filePath: string; convId: string; mtimeMs: number; size: number }[] = []
  let sessions: fs.Dirent[]
  try {
    sessions = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return found
  }
  for (const s of sessions) {
    if (!s.isDirectory()) continue
    const brainDir = path.join(root, s.name, 'brain')
    let convs: fs.Dirent[]
    try {
      convs = fs.readdirSync(brainDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const c of convs) {
      if (!c.isDirectory()) continue
      const tp = path.join(brainDir, c.name, '.system_generated', 'logs', 'transcript.jsonl')
      try {
        const st = fs.statSync(tp)
        if (now - st.mtimeMs <= MAX_AGE_MS && st.size > 0) {
          found.push({ filePath: tp, convId: c.name, mtimeMs: st.mtimeMs, size: st.size })
        }
      } catch {
        continue
      }
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return found.slice(0, MAX_SESSIONS_PER_AGENT * 2)
}

export function scanAllSessions(): SessionRot[] {
  const now = Date.now()
  const claudeResults: SessionRot[] = []
  const geminiResults: SessionRot[] = []

  for (const item of collectClaudeFiles(now)) {
    if (claudeResults.length >= MAX_SESSIONS_PER_AGENT) break
    const sig = `${item.size}:${item.mtimeMs}`
    const hit = cache.get(item.filePath)
    if (hit && hit.sig === sig) {
      if (hit.rot) claudeResults.push(hit.rot)
      continue
    }
    try {
      const rot = parseClaudeTranscript(item.filePath, item.label, item.mtimeMs)
      cache.set(item.filePath, { sig, rot })
      if (rot) claudeResults.push(rot)
    } catch {
      continue
    }
  }

  for (const item of collectGeminiFiles(now)) {
    if (geminiResults.length >= MAX_SESSIONS_PER_AGENT) break
    const sig = `${item.size}:${item.mtimeMs}`
    const hit = cache.get(item.filePath)
    if (hit && hit.sig === sig) {
      if (hit.rot) geminiResults.push(hit.rot)
      continue
    }
    try {
      const rot = parseGeminiTranscript(item.filePath, item.convId, item.mtimeMs)
      cache.set(item.filePath, { sig, rot })
      if (rot) geminiResults.push(rot)
    } catch {
      continue
    }
  }

  const results = [...claudeResults, ...geminiResults]
  results.sort((a, b) => b.updatedAt - a.updatedAt)
  return results
}
