import { vi, expect, describe, beforeEach, afterEach, it } from 'vitest'
import { EventEmitter } from 'node:events'
import path from 'node:path'

const MODULE_PATH = path.join(
  import.meta.dirname,
  '../../../app/js/LocalCommandRunner'
)

const PID = 4242

function fakeProcess(pid) {
  const proc = new EventEmitter()
  proc.pid = pid
  proc.exitCode = null
  proc.signalCode = null
  proc.stdout = new EventEmitter()
  proc.stdout.setEncoding = () => proc.stdout
  return proc
}

describe('LocalCommandRunner', () => {
  beforeEach(async ctx => {
    vi.useFakeTimers()
    ctx.proc = fakeProcess(PID)
    ctx.spawn = vi.fn(() => ctx.proc)
    ctx.logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      err: vi.fn(),
    }
    // process.kill(-pid) fails with ESRCH once nothing is left in the group
    ctx.groupAlive = true
    ctx.kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      if (!ctx.groupAlive) {
        throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
      }
      return true
    })

    vi.doMock('node:child_process', () => ({ spawn: ctx.spawn }))
    vi.doMock('@overleaf/logger', () => ({ default: ctx.logger }))

    ctx.CommandRunner = (await import(MODULE_PATH)).default
    ctx.callback = vi.fn()
    ctx.run = timeout =>
      ctx.CommandRunner.run(
        'project-id',
        ['latexmk', '-pdf', '$COMPILE_DIR/main.tex'],
        '/compile/dir',
        'image',
        timeout,
        {},
        'standard',
        null,
        ctx.callback
      )
    ctx.exit = (code, signal) => {
      ctx.groupAlive = false
      ctx.proc.emit('close', code, signal)
    }
    ctx.signalsSent = () =>
      ctx.kill.mock.calls.filter(([pid]) => pid === -PID).map(([, sig]) => sig)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the output when the command finishes in time', ctx => {
    ctx.run(10000)
    ctx.proc.stdout.emit('data', 'some output')
    ctx.exit(0, null)

    expect(ctx.callback).toHaveBeenCalledWith(null, {
      stdout: 'some output',
      exitCode: 0,
    })
    vi.advanceTimersByTime(60000)
    expect(ctx.kill).not.toHaveBeenCalled()
  })

  it('still reports exit code 1 as exited', ctx => {
    ctx.run(10000)
    ctx.exit(1, null)

    const [err] = ctx.callback.mock.calls[0]
    expect(err.message).toBe('exited')
    expect(err.code).toBe(1)
  })

  describe('when the command runs past its timeout', () => {
    it('terminates the process group and returns a timedout error', ctx => {
      ctx.run(10000)
      vi.advanceTimersByTime(9999)
      expect(ctx.kill).not.toHaveBeenCalled()

      vi.advanceTimersByTime(1)
      expect(ctx.signalsSent()).toEqual(['SIGTERM'])
      expect(ctx.callback).not.toHaveBeenCalled()

      ctx.exit(null, 'SIGTERM')
      expect(ctx.callback).toHaveBeenCalledTimes(1)
      const [err] = ctx.callback.mock.calls[0]
      expect(err.message).toBe('command timed out')
      expect(err.timedout).toBe(true)
      expect(err.terminated).toBeUndefined()
    })

    it('does not send SIGKILL after the group has exited', ctx => {
      ctx.run(10000)
      vi.advanceTimersByTime(10000)
      ctx.exit(null, 'SIGTERM')
      vi.advanceTimersByTime(60000)

      // only the attempt to clean up the group on exit, which finds nothing
      expect(ctx.signalsSent()).toEqual(['SIGTERM', 'SIGKILL'])
      expect(ctx.logger.warn).not.toHaveBeenCalledWith(
        expect.anything(),
        'process group still running after SIGTERM, sent SIGKILL'
      )
    })

    it('sends SIGKILL when the group survives SIGTERM', ctx => {
      ctx.run(10000)
      vi.advanceTimersByTime(10000)
      vi.advanceTimersByTime(4999)
      expect(ctx.signalsSent()).toEqual(['SIGTERM'])

      vi.advanceTimersByTime(1)
      expect(ctx.signalsSent()).toEqual(['SIGTERM', 'SIGKILL'])
      expect(ctx.logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ pid: PID }),
        'process group still running after SIGTERM, sent SIGKILL'
      )

      ctx.exit(null, 'SIGKILL')
      const [err] = ctx.callback.mock.calls[0]
      expect(err.timedout).toBe(true)
    })

    it('does not report a timeout when the command had already exited', ctx => {
      // the command exited, but a leftover child still holds stdout open
      ctx.run(10000)
      ctx.proc.exitCode = 0
      vi.advanceTimersByTime(10000)
      expect(ctx.signalsSent()).toEqual(['SIGTERM'])

      ctx.exit(0, null)
      expect(ctx.callback).toHaveBeenCalledWith(null, {
        stdout: '',
        exitCode: 0,
      })
    })
  })

  describe('when the compile is stopped', () => {
    it('returns terminated and does not fire the timeout later', ctx => {
      ctx.run(10000)
      ctx.CommandRunner.kill(PID, () => {})
      ctx.exit(null, 'SIGTERM')

      const [err] = ctx.callback.mock.calls[0]
      expect(err.terminated).toBe(true)
      expect(err.timedout).toBeUndefined()
      vi.advanceTimersByTime(60000)
      expect(ctx.kill).toHaveBeenCalledTimes(1)
    })

    it('returns terminated even if the timeout fired before exit', ctx => {
      ctx.run(10000)
      ctx.CommandRunner.kill(PID, () => {})
      vi.advanceTimersByTime(10000)
      ctx.exit(null, 'SIGKILL')

      const [err] = ctx.callback.mock.calls[0]
      expect(err.terminated).toBe(true)
      expect(err.timedout).toBeUndefined()
    })
  })

  describe('without a usable timeout', () => {
    it.for([undefined, null, 0, -1, NaN, Infinity])(
      'uses the default of 600 s for %s',
      (timeout, ctx) => {
        ctx.run(timeout)
        vi.advanceTimersByTime(599999)
        expect(ctx.kill).not.toHaveBeenCalled()
        vi.advanceTimersByTime(1)
        expect(ctx.signalsSent()).toEqual(['SIGTERM'])
      }
    )
  })

  it('clears the timeout when the command fails to start', ctx => {
    ctx.run(10000)
    ctx.proc.emit('error', new Error('spawn latexmk ENOENT'))

    expect(ctx.callback).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60000)
    expect(ctx.kill).not.toHaveBeenCalled()
  })
})
