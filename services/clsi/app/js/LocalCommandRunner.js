/* eslint-disable
    no-return-assign,
    no-unused-vars,
*/
// TODO: This file was created by bulk-decaffeinate.
// Fix any style issues and re-enable lint.
/*
 * decaffeinate suggestions:
 * DS101: Remove unnecessary use of Array.from
 * DS102: Remove unnecessary code created because of implicit returns
 * DS207: Consider shorter variations of null checks
 * Full docs: https://github.com/decaffeinate/decaffeinate/blob/master/docs/suggestions.md
 */
import { spawn } from 'node:child_process'
import { promisify } from 'node:util'
import Path from 'node:path'
import _ from 'lodash'
import logger from '@overleaf/logger'
let CommandRunner

logger.debug('using standard command runner')

// Track PIDs that have been intentionally killed so that the close handler
// can detect termination even when the child exits with a numeric code instead
// of being reported as killed by a signal (e.g. exit code 4 from latexmk).
const killedPids = new Set()

// When a command runs past its timeout, its process group gets SIGTERM, then
// SIGKILL if anything in it is still alive after KILL_GRACE_MS.
const KILL_GRACE_MS = 5000
// Used when the caller passes no usable timeout, so that no command can run
// unbounded. Same value as RequestParser.MAX_TIMEOUT.
const DEFAULT_TIMEOUT_MS = 600 * 1000

function signalProcessGroup(pid, signal) {
  try {
    process.kill(-pid, signal)
    return true
  } catch (err) {
    if (err.code !== 'ESRCH') {
      logger.warn({ err, pid, signal }, 'failed to signal process group')
    }
    return false
  }
}

export default CommandRunner = {
  run(
    projectId,
    command,
    directory,
    image,
    timeout,
    environment,
    compileGroup,
    cwd,
    callback
  ) {
    let key, value
    callback = _.once(callback)
    const spawnCwd = cwd ? Path.join(directory, cwd) : directory
    command = Array.from(command).map(arg =>
      arg.toString().replace('$COMPILE_DIR', directory)
    )
    logger.debug(
      { projectId, command, directory, cwd: spawnCwd },
      'running command'
    )
    logger.warn('sandboxing is not enabled with CommandRunner')

    let timeoutMs = timeout
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      logger.warn(
        { projectId, timeout },
        'invalid command timeout, using default'
      )
      timeoutMs = DEFAULT_TIMEOUT_MS
    }

    // merge environment settings
    const env = {}
    for (key in process.env) {
      value = process.env[key]
      env[key] = value
    }
    for (key in environment) {
      value = environment[key]
      env[key] = value
    }

    // run command as detached process so it has its own process group (which can be killed if needed)
    const proc = spawn(command[0], command.slice(1), {
      cwd: spawnCwd,
      env,
      stdio: ['pipe', 'pipe', 'ignore'],
      detached: true,
    })

    let timedOut = false
    let timeoutTimer = null
    let killTimer = null
    const clearTimers = function () {
      clearTimeout(timeoutTimer)
      clearTimeout(killTimer)
      timeoutTimer = killTimer = null
    }
    if (proc.pid != null) {
      timeoutTimer = setTimeout(function () {
        timeoutTimer = null
        // The command itself may have exited just now with 'close' still
        // pending, e.g. because a leftover child keeps stdout open. That is
        // not a timeout, but the leftovers are still terminated.
        const commandExited = proc.exitCode !== null || proc.signalCode !== null
        timedOut = !commandExited
        logger.warn(
          { projectId, timeout: timeoutMs, pid: proc.pid, commandExited },
          'command timed out, terminating process group'
        )
        signalProcessGroup(proc.pid, 'SIGTERM')
        killTimer = setTimeout(function () {
          killTimer = null
          if (signalProcessGroup(proc.pid, 'SIGKILL')) {
            logger.warn(
              { projectId, pid: proc.pid },
              'process group still running after SIGTERM, sent SIGKILL'
            )
          }
        }, KILL_GRACE_MS)
      }, timeoutMs)
    }

    let stdout = ''
    proc.stdout.setEncoding('utf8').on('data', data => (stdout += data))

    proc.on('error', function (err) {
      clearTimers()
      killedPids.delete(proc.pid)
      logger.err(
        { err, projectId, command, directory },
        'error running command'
      )
      return callback(err)
    })

    proc.on('close', function (code, signal) {
      let err
      logger.debug({ code, signal, projectId }, 'command exited')
      clearTimers()
      const wasKilled = killedPids.delete(proc.pid)
      if (timedOut) {
        // the command has exited, make sure nothing is left in its group
        signalProcessGroup(proc.pid, 'SIGKILL')
      }
      if (timedOut && !wasKilled) {
        err = new Error('command timed out')
        err.timedout = true
        return callback(err)
      } else if (signal === 'SIGTERM' || wasKilled) {
        err = new Error('terminated')
        err.terminated = true
        return callback(err)
      } else if (code === 1) {
        // exit status from chktex
        err = new Error('exited')
        err.code = code
        return callback(err)
      } else {
        return callback(null, { stdout, exitCode: code })
      }
    })

    return proc.pid
  }, // return process id to allow job to be killed if necessary

  kill(pid, callback) {
    if (callback == null) {
      callback = function () {}
    }
    try {
      killedPids.add(pid)
      process.kill(-pid) // kill all processes in group
    } catch (err) {
      killedPids.delete(pid)
      return callback(err)
    }
    return callback()
  },

  canRunSyncTeXInOutputDir() {
    return true
  },
}

CommandRunner.promises = {
  run: promisify(CommandRunner.run),
  kill: promisify(CommandRunner.kill),
}
