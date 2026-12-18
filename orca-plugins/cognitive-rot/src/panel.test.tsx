import { assert, mockHost, mount, test } from 'orca/testing'
import * as panelMod from './panel'
import type { RotSnapshot } from './protocol'

test('renders Claude and Gemini session cards', async () => {
  const snap: RotSnapshot = {
    focusedWorkspace: 'dotfiles',
    scannedAt: Date.now(),
    activeSession: null,
    sessions: [
      {
        id: 'claude:1',
        sessionId: '1',
        workspacePath: '/Users/gohan/dotfiles',
        agent: 'claude',
        label: 'gohan/dotfiles',
        score: 52,
        level: 'early',
        contextTokens: 320_000,
        contextLimit: 400_000,
        contextPct: 80,
        ctxScore: 26.7,
        compactScore: 0,
        compactions: 0,
        errScore: 25,
        effScore: 0,
        rereadScore: 0,
        maxRereads: 1,
        mostRereadFile: '',
        consecutiveErrors: 0,
        updatedAt: Date.now(),
      },
    ],
  }

  const host = mockHost({
    requests: { 'rot.get': snap },
  })
  const p = await mount(panelMod, { host })
  await p.settled()
  assert.ok(p.find({ text: /52 · 초기/ }))
  assert.ok(p.find({ text: /Claude/ }))
  await p.unmount()
})
