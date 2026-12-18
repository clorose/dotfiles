import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  EmptyState,
  Heading,
  IconButton,
  plugin,
  read,
  RelativeTime,
  Row,
  Separator,
  set,
  Stack,
  Text,
  type PanelContext,
} from 'orca'
import type { AgentKind, RotLevel, RotSnapshot, SessionRot } from './protocol'

const snapshot = atom<RotSnapshot | null>(null)
const filter = atom<'all' | AgentKind>('filter', 'all', { persist: 'plugin' })
const refreshing = atom(false)

function badgeTone(level: RotLevel): 'neutral' | 'warning' | 'danger' | 'success' {
  if (level === 'critical') return 'danger'
  if (level === 'warn' || level === 'early') return 'warning'
  return 'success'
}

function statusLabel(level: RotLevel): string {
  if (level === 'critical') return '심각'
  if (level === 'warn') return '주의'
  if (level === 'early') return '초기'
  return '정상'
}

function actionHint(level: RotLevel): string | null {
  if (level === 'critical') return '작업 상태를 요약한 뒤 새 세션으로 전환하세요'
  if (level === 'warn') return '/compact 실행 또는 새 세션 전환을 권장합니다'
  if (level === 'early') return '작업이 길어지면 /compact를 고려하세요'
  return null
}

function formatK(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`
  return `${Math.round(tokens / 1000)}K`
}

function splitLabel(label: string): { primary: string; secondary: string | null } {
  const idx = label.indexOf('/')
  if (idx > 0 && idx < label.length - 1) {
    return { primary: label.slice(0, idx), secondary: label.slice(idx + 1) }
  }
  return { primary: label, secondary: null }
}

async function doRefresh(): Promise<void> {
  set(refreshing, true)
  try {
    const next = await plugin.request('rot.refresh')
    set(snapshot, next)
  } finally {
    set(refreshing, false)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('rot.updated', (next) => set(snapshot, next)))
  void plugin.request('rot.get').then((next) => set(snapshot, next))
}

function contextTone(pct: number): 'success' | 'warning' | 'danger' {
  if (pct >= 90) return 'danger'
  if (pct >= 60) return 'warning'
  return 'success'
}

function ContextBar({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  const tone = contextTone(pct)
  return (
    <Box width="100%" height={8} radius="full" background="muted" direction="row">
      {clamped > 0 && (
        <Box
          width={`${clamped}%`}
          height="100%"
          radius="full"
          background={tone}
        />
      )}
    </Box>
  )
}

async function openSession(s: SessionRot): Promise<void> {
  await plugin.request('rot.open', {
    workspacePath: s.workspacePath,
    sessionId: s.sessionId,
    agent: s.agent,
  })
}

function SessionCard({ s }: { s: SessionRot }) {
  const { primary, secondary } = splitLabel(s.label)
  const agentName = s.agent === 'claude' ? 'Claude' : 'Gemini'
  const hint = actionHint(s.level)

  const factors: { label: string; value: string; tone?: 'warning' | 'danger' }[] = []
  if (s.compactions > 0) {
    factors.push({
      label: '압축',
      value: `${s.compactions}회`,
      tone: s.compactions >= 4 ? 'warning' : undefined,
    })
  }
  if (s.maxRereads >= 2) {
    const file = s.mostRereadFile ? ` (${s.mostRereadFile})` : ''
    factors.push({
      label: '반복 읽기',
      value: `${s.maxRereads}회${file}`,
      tone: s.maxRereads >= 4 ? 'warning' : undefined,
    })
  }
  if (s.consecutiveErrors >= 3) {
    factors.push({ label: '연속 에러', value: `${s.consecutiveErrors}회`, tone: 'danger' })
  } else if (s.errScore > 0) {
    factors.push({ label: '에러 가중', value: `+${s.errScore}`, tone: 'warning' })
  }
  if (s.effScore > 0) {
    factors.push({ label: '효율 저하', value: `+${s.effScore}`, tone: 'warning' })
  }

  return (
    <Card>
      <Stack gap="sm">
        {/* 1단: 세션 식별 + 유일한 강조 배지(점수·등급) */}
        <Row justify="between" align="start" gap="sm">
          <Stack gap="xs">
            <Text weight="semibold" truncate>
              {primary}
            </Text>
            <Text muted size="xs" truncate>
              {secondary ? `${secondary} · ` : ''}
              {agentName} · <RelativeTime at={s.updatedAt} />
            </Text>
          </Stack>
          <Row gap="xs" align="center">
            <Badge tone={badgeTone(s.level)}>
              {s.score} · {statusLabel(s.level)}
            </Badge>
            <IconButton
              icon="open-external"
              label={`${s.label} 채팅으로 이동`}
              variant="ghost"
              size="sm"
              onPress={() => void openSession(s)}
            />
          </Row>
        </Row>

        {/* 2단: 컨텍스트 컬러 게이지 + 핵심 수치 */}
        <Stack gap="xs">
          <ContextBar pct={s.contextPct} />
          <Row justify="between" align="center">
            <Text size="xs" weight="medium" tone={s.contextPct >= 60 ? contextTone(s.contextPct) : undefined}>
              컨텍스트 {Math.round(s.contextPct)}%
            </Text>
            <Text muted size="xs">
              {formatK(s.contextTokens)} / {formatK(s.contextLimit)}
            </Text>
          </Row>
        </Stack>

        {/* 원인 항목 (문제가 있는 항목만 표시) */}
        {factors.length > 0 && (
          <>
            <Separator />
            <Stack gap="xs">
              {factors.map((f) => (
                <Row key={f.label} justify="between" align="center" gap="sm">
                  <Text muted size="xs">
                    {f.label}
                  </Text>
                  <Text size="xs" weight="medium" tone={f.tone} truncate>
                    {f.value}
                  </Text>
                </Row>
              ))}
            </Stack>
          </>
        )}

        {/* 3단: 행동 지침 (주의/심각일 때 강조) */}
        {hint && s.level !== 'early' && (
          <Callout tone={s.level === 'critical' ? 'danger' : 'warning'} icon="warning">
            <Text size="xs" weight="medium">
              {hint}
            </Text>
          </Callout>
        )}
        {hint && s.level === 'early' && (
          <Text size="xs" tone="warning">
            {hint}
          </Text>
        )}
      </Stack>
    </Card>
  )
}

export default function Panel() {
  const snap = read(snapshot)
  const currentFilter = read(filter)
  const isRefreshing = read(refreshing)

  const allSessions = snap?.sessions ?? []
  const visible =
    currentFilter === 'all'
      ? allSessions
      : allSessions.filter((s) => s.agent === currentFilter)

  const maxScore = allSessions.reduce((m, s) => Math.max(m, s.score), 0)
  const maxLevel: RotLevel =
    maxScore >= 80 ? 'critical' : maxScore >= 60 ? 'warn' : maxScore >= 30 ? 'early' : 'ok'

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Row gap="xs" align="center">
          <Heading level={2}>Cognitive Rot</Heading>
          {snap && <Badge tone={badgeTone(maxLevel)}>max {maxScore}</Badge>}
        </Row>
        <Button size="sm" variant="ghost" onPress={doRefresh} disabled={isRefreshing}>
          {isRefreshing ? '...' : 'Refresh'}
        </Button>
      </Row>

      <Row gap="xs" wrap>
        <Button
          size="sm"
          variant={currentFilter === 'all' ? undefined : 'ghost'}
          onPress={() => set(filter, 'all')}
        >
          All ({allSessions.length})
        </Button>
        <Button
          size="sm"
          variant={currentFilter === 'claude' ? undefined : 'ghost'}
          onPress={() => set(filter, 'claude')}
        >
          Claude ({allSessions.filter((s) => s.agent === 'claude').length})
        </Button>
        <Button
          size="sm"
          variant={currentFilter === 'gemini' ? undefined : 'ghost'}
          onPress={() => set(filter, 'gemini')}
        >
          Gemini ({allSessions.filter((s) => s.agent === 'gemini').length})
        </Button>
      </Row>

      {visible.length === 0 ? (
        <EmptyState
          title="활성 세션 없음"
          description="최근 24시간 내에 기록된 Claude 또는 Gemini 세션이 없습니다."
        />
      ) : (
        <Stack gap="sm">
          {visible.map((s) => (
            <SessionCard key={s.id} s={s} />
          ))}
        </Stack>
      )}
    </Stack>
  )
}
