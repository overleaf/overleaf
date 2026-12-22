import { expect } from 'chai'
import sinon, { SinonFakeTimers, SinonStub } from 'sinon'
import { SaveQueue, SaveStatus } from '../../frontend/js/util/save-queue'

describe('drawio SaveQueue', function () {
  let clock: SinonFakeTimers
  let save: SinonStub
  let statuses: SaveStatus[]
  let queue: SaveQueue

  // advance the clock, then let promise callbacks run
  const tick = async (ms: number) => {
    clock.tick(ms)
    for (let i = 0; i < 20; i++) {
      await Promise.resolve()
    }
  }

  beforeEach(function () {
    clock = sinon.useFakeTimers()
    save = sinon.stub().resolves()
    statuses = []
    queue = new SaveQueue({
      save,
      onStatusChange: status => statuses.push(status),
      idleMs: 100,
      maxWaitMs: 250,
      retryMs: 1000,
    })
  })

  afterEach(function () {
    clock.restore()
  })

  it('saves only the latest content once changes stop', async function () {
    queue.push('a')
    await tick(50)
    queue.push('b')
    await tick(99)
    expect(save).not.to.have.been.called
    await tick(1)
    expect(save).to.have.been.calledOnceWithExactly('b')
    expect(statuses.at(-1)).to.equal('saved')
    expect(queue.hasUnsavedChanges).to.equal(false)
  })

  it('saves during continuous changes', async function () {
    for (let i = 0; i < 6; i++) {
      queue.push(`v${i}`)
      await tick(50)
    }
    expect(save).to.have.been.calledOnce
  })

  it('never runs two saves at once', async function () {
    let finish = () => {}
    save.onFirstCall().returns(new Promise<void>(resolve => (finish = resolve)))
    queue.push('a')
    await tick(100)
    queue.push('b')
    await tick(500)
    expect(save).to.have.been.calledOnce
    finish()
    await tick(0)
    await tick(100)
    expect(save).to.have.been.calledTwice
    expect(save.secondCall).to.have.been.calledWith('b')
  })

  it('keeps the content of a failed save and retries', async function () {
    save.onFirstCall().rejects(new Error('offline'))
    queue.push('a')
    await tick(100)
    expect(statuses.at(-1)).to.equal('error')
    expect(queue.pendingContent).to.equal('a')
    await tick(1000)
    expect(save).to.have.been.calledTwice
    expect(save.secondCall).to.have.been.calledWith('a')
    expect(statuses.at(-1)).to.equal('saved')
  })

  it('collects changes without saving while paused', async function () {
    queue.push('a')
    queue.pause()
    queue.push('b')
    await tick(5000)
    await queue.flush()
    expect(save).not.to.have.been.called
    queue.resume()
    await tick(0)
    expect(save).to.have.been.calledOnceWithExactly('b')
  })

  it('flush() saves at once and reports failure', async function () {
    queue.push('a')
    await queue.flush()
    expect(save).to.have.been.calledOnceWithExactly('a')

    save.onSecondCall().rejects(new Error('offline'))
    queue.push('b')
    await expect(queue.flush()).to.be.rejectedWith('offline')
  })

  it('discard() drops pending changes', async function () {
    queue.push('a')
    queue.discard()
    await tick(5000)
    expect(save).not.to.have.been.called
    expect(statuses.at(-1)).to.equal('saved')
  })
})
