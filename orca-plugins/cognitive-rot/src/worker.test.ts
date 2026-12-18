import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as workerMod from './worker'

test('answers rot.get and updates statusBar', async () => {
  const host = mockHost({
    results: {
      'statusBar.update': { ok: true },
    },
  })
  const w = await mountWorker(workerMod, { host })
  const res = await w.request('rot.get')
  assert.ok(Array.isArray(res.sessions))
  assert.ok(host.callsOf('statusBar.update').length >= 1)
  await w.deactivate()
})
