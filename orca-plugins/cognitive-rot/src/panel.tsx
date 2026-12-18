import {
  atom,
  Badge,
  Button,
  Card,
  EmptyState,
  Heading,
  plugin,
  Progress,
  read,
  RelativeTime,
  Row,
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

function levelText(level: RotLevel): string {
  if (level === 'critical') return '심각 · 새 세션 권장'
  if (level === 'warn') return '주의 · /compact 권장'
  if (level === 'early') return '초기'
  return '정상'
}

function formatK(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`
  return `${Math.round(tokens / 1000)}K`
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

function SessionCard({ s }: { s: SessionRot }) {
  const details: string[] = [
    `컨텍스트 ${formatK(s.contextTokens)}/${formatK(s.contextLimit)} (${s.contextPct}%)`,
  ]
  if (s.compactions > 0) details.push(`압축 ${s.compactions}회`)
  if (s.maxRereads >= 2) details.push(`반복 읽기 ${s.maxRereads}회(${s.mostRereadFile})`)
  if (s.consecutiveErrors >= 3) details.push(`연속 에러 ${s.consecutiveErrors}회`)
  else if (s.errScore > 0) details.push(`에러 +${s.errScore}`)
  if (s.effScore > 0) details.push(`효율 저하 +${s.effScore}`)

  return (
    <Card>
      <Stack gap="xs">
        <Row justify="between">
          <Row gap="xs">
            <Badge tone={s.agent === 'claude' ? 'accent' : 'neutral'}>
              {s.agent === 'claude' ? 'Claude' : 'Gemini'}
            </Badge>
            <Text>{s.label}</Text>
          </Row>
          <Badge tone={badgeTone(s.level)}>rot {s.score}</Badge>
        </Row>
        <Progress label={`rot ${s.score}`} value={s.score} />
        <Text muted size="xs">
          {details.join(' · ')}
        </Text>
        <Row justify="between">
          <Text muted size="xs">
            {levelText(s.level)}
          </Text>
          <Text muted size="xs">
            <RelativeTime at={s.updatedAt} />
          </Text>
        </Row>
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
      <Row justify="between">
        <Row gap="xs">
          <Heading>Cognitive Rot</Heading>
          {snap && <Badge tone={badgeTone(maxLevel)}>max {maxScore}</Badge>}
        </Row>
        <Button variant="ghost" onPress={doRefresh} disabled={isRefreshing}>
          {isRefreshing ? '...' : 'Refresh'}
        </Button>
      </Row>

      <Row gap="xs">
        <Button
          variant={currentFilter === 'all' ? undefined : 'ghost'}
          onPress={() => set(filter, 'all')}
        >
          All ({allSessions.length})
        </Button>
        <Button
          variant={currentFilter === 'claude' ? undefined : 'ghost'}
          onPress={() => set(filter, 'claude')}
        >
          Claude ({allSessions.filter((s) => s.agent === 'claude').length})
        </Button>
        <Button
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
