export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'

type SaveQueueOptions = {
  save: (content: string) => Promise<void>
  onStatusChange?: (status: SaveStatus) => void
  /** save once there have been no changes for this long */
  idleMs?: number
  /** save at least this often while changes keep coming */
  maxWaitMs?: number
  /** wait this long after a failed save */
  retryMs?: number
}

/**
 * Saves the latest content, one request at a time. Every save uploads the whole
 * diagram and adds a version to the project history, so changes are grouped.
 */
export class SaveQueue {
  private pending: string | null = null
  private pendingSince = 0
  private inFlight: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private paused = false
  private failed = false
  private readonly options: Required<SaveQueueOptions>

  constructor(options: SaveQueueOptions) {
    this.options = {
      onStatusChange: () => {},
      idleMs: 2000,
      maxWaitMs: 15000,
      retryMs: 10000,
      ...options,
    }
  }

  get hasUnsavedChanges() {
    return this.pending !== null || this.inFlight !== null
  }

  /** Content that has not been handed to `save` yet */
  get pendingContent() {
    return this.pending
  }

  push(content: string) {
    if (this.pending === null) {
      this.pendingSince = Date.now()
    }
    this.pending = content
    this.notify()
    if (!this.failed) {
      const remaining = this.pendingSince + this.options.maxWaitMs - Date.now()
      this.schedule(Math.max(0, Math.min(this.options.idleMs, remaining)))
    }
  }

  /** Resolves once everything is saved. Rejects if a save fails. */
  async flush(): Promise<void> {
    while (this.inFlight || (this.pending !== null && !this.paused)) {
      await (this.inFlight ?? this.run())
    }
  }

  /** Resolves when no request is running, whatever its outcome */
  async settled(): Promise<void> {
    await this.inFlight?.catch(() => {})
  }

  /** Keep collecting changes, without saving them */
  pause() {
    this.paused = true
    this.clearTimer()
  }

  resume() {
    this.paused = false
    if (this.pending !== null) {
      this.schedule(0)
    }
  }

  /** Forget the changes that have not been saved */
  discard() {
    this.pending = null
    this.failed = false
    this.clearTimer()
    this.notify()
  }

  private run(): Promise<void> {
    const content = this.pending!
    this.clearTimer()
    this.pending = null
    this.inFlight = this.options
      .save(content)
      .then(
        () => {
          this.failed = false
        },
        err => {
          this.failed = true
          // newer content supersedes the content that failed to save
          this.pending ??= content
          throw err
        }
      )
      .finally(() => {
        this.inFlight = null
        this.notify()
        if (this.pending !== null) {
          this.schedule(
            this.failed ? this.options.retryMs : this.options.idleMs
          )
        }
      })
    this.notify()
    return this.inFlight
  }

  private schedule(delay: number) {
    this.clearTimer()
    if (this.paused) return
    this.timer = setTimeout(() => {
      this.timer = null
      // a running save schedules the next one when it ends
      if (!this.inFlight && this.pending !== null) {
        this.run().catch(() => {})
      }
    }, delay)
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private notify() {
    let status: SaveStatus = 'saved'
    if (this.inFlight) {
      status = 'saving'
    } else if (this.failed) {
      status = 'error'
    } else if (this.pending !== null) {
      status = 'unsaved'
    }
    this.options.onStatusChange(status)
  }
}
