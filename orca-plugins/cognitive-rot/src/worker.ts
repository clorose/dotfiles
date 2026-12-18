import type { OrcaWorkerApi } from 'orca/worker'
import type { RotSnapshot, SessionRot } from './protocol'
import { formatK, scanAllSessions } from './rot'

const STATUS_BAR_ID = 'rot-meter'
const POLL_MS = 10_000

function pickActiveSession(
  sessions: SessionRot[],
  focusedWorkspace: string | null,
): SessionRot | null {
  if (sessions.length === 0) return null
  if (focusedWorkspace) {
    const needle = focusedWorkspace.toLowerCase()
    const matched = sessions.find((s) => s.label.toLowerCase().includes(needle))
    if (matched) return matched
  }
  return sessions[0]
}

function toneFor(score: number): 'neutral' | 'warning' | 'danger' {
  if (score >= 80) return 'danger'
  if (score >= 30) return 'warning'
  return 'neutral'
}

function buildTooltip(sessions: SessionRot[]): string {
  if (sessions.length === 0) return 'Cognitive Rot: 최근 24시간 활성 세션 없음'
  const lines = sessions.slice(0, 3).map((s) => {
    const tag = s.agent === 'claude' ? 'C' : 'G'
    return `${tag} ${s.label}: rot ${s.score} (${formatK(s.contextTokens)}/${formatK(s.contextLimit)})`
  })
  const text = `${lines.join(' | ')} — 클릭해 새로고침`
  return text.length > 240 ? `${text.slice(0, 237)}...` : text
}

let pollTimer: ReturnType<typeof setInterval> | null = null

export function deactivate(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  let focusedWorkspace: string | null = null
  let latest: RotSnapshot = {
    sessions: [],
    activeSession: null,
    focusedWorkspace: null,
    scannedAt: Date.now(),
  }

  async function refresh(): Promise<RotSnapshot> {
    const sessions = scanAllSessions()
    const activeSession = pickActiveSession(sessions, focusedWorkspace)
    latest = {
      sessions,
      activeSession,
      focusedWorkspace,
      scannedAt: Date.now(),
    }

    const worst = sessions.reduce<SessionRot | null>(
      (acc, s) => (!acc || s.score > acc.score ? s : acc),
      null,
    )
    const display = activeSession ?? worst

    try {
      if (display) {
        const prefix = display.agent === 'claude' ? 'C' : 'G'
        await orca.host.call('statusBar.update', {
          id: STATUS_BAR_ID,
          text: `${prefix} rot ${display.score} · ${formatK(display.contextTokens)}`,
          tone: toneFor(display.score),
          tooltip: buildTooltip(sessions),
          visible: true,
        })
      } else {
        await orca.host.call('statusBar.update', {
          id: STATUS_BAR_ID,
          text: 'rot --',
          tone: 'neutral',
          tooltip: 'Cognitive Rot: 최근 활성 세션 없음',
          visible: true,
        })
      }
    } catch {
      // statusBar.update는 데스크톱 앱 외 환경(테스트 등)에서 실패할 수 있음
    }

    orca.panels.post('rot.updated', latest)
    return latest
  }

  orca.panels.handle('rot.get', async () => {
    if (latest.sessions.length === 0) return refresh()
    return latest
  })

  orca.panels.handle('rot.refresh', async () => refresh())

  orca.panels.handle('rot.open', async ({ workspacePath, sessionId, agent }) => {
    try {
      const { workspaces } = await orca.host.call('workspace.list', { includeStatus: false })
      let matchedWs = null as (typeof workspaces)[number] | null

      if (workspacePath) {
        const norm = workspacePath.replace(/\/+$/, '')
        matchedWs =
          workspaces.find((w) => w.path.replace(/\/+$/, '') === norm) ??
          workspaces.find((w) => norm.startsWith(`${w.path.replace(/\/+$/, '')}/`)) ??
          null
      }

      if (!matchedWs) {
        // workspacePath로 못 찾은 경우 열린 에이전트 sessionId로 전체 워크스페이스 탐색
        for (const ws of workspaces) {
          try {
            const { agents } = await orca.host.call('agents.list', { workspaceId: ws.id })
            const hit = agents.find((a) => a.sessionId && a.sessionId === sessionId)
            if (hit) {
              matchedWs = ws
              if (hit.terminalId) {
                await orca.host.call('terminal.focus', { terminalId: hit.terminalId })
                return { ok: true }
              }
              break
            }
          } catch {
            continue
          }
        }
      }

      if (!matchedWs) {
        return { ok: false, reason: '열려 있는 워크스페이스를 찾지 못했습니다.' }
      }

      await orca.host.call('workspace.open', { workspaceId: matchedWs.id })

      try {
        const { agents } = await orca.host.call('agents.list', { workspaceId: matchedWs.id })
        const exact = agents.find((a) => a.sessionId && a.sessionId === sessionId && a.terminalId)
        const byKind = agents.find((a) => {
          if (!a.terminalId || !a.agent) return false
          const kind = a.agent.toLowerCase()
          return agent === 'claude'
            ? kind.includes('claude')
            : kind.includes('gemini') || kind.includes('antigravity')
        })
        const target = exact ?? byKind
        if (target?.terminalId) {
          await orca.host.call('terminal.focus', { terminalId: target.terminalId })
        }
      } catch {
        // 워크스페이스는 이미 열렸으므로 탭 포커스 실패는 무시
      }

      return { ok: true }
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : '이동 실패' }
    }
  })

  orca.commands.register('cognitive-rot.refresh', async () => {
    await refresh()
  })

  orca.events.on('workspace.changed', (ev) => {
    focusedWorkspace = ev.context?.displayName ?? null
    void refresh()
  })

  orca.events.on('agent.status.changed', () => {
    void refresh()
  })

  deactivate()
  pollTimer = setInterval(() => {
    void refresh()
  }, POLL_MS)

  void refresh()
}
