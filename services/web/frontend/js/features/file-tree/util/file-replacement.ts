/**
 * Overwriting a file gives it a new id: clients receive `removeEntity` for the
 * old id, then `reciveNewFile` for the new one. By default that closes the file
 * view, which is not acceptable for an editor that saves through uploads.
 *
 * A view that can cope with its file being replaced calls `retain()` while it is
 * mounted. The file tree then treats the remove/create pair as an in-place
 * replacement, for the author of the change and for everybody else who has the
 * same file open.
 */
export class FileReplacementTracker {
  private successors = new Map<string, string>()
  private originals = new Map<string, string>()
  private retained = new Map<string, number>()

  /** An identifier that stays the same when the file is replaced */
  stableId(id: string): string {
    return this.originals.get(id) ?? id
  }

  /** The newest id of a file, given any of the ids it has had */
  currentId(id: string): string {
    let current = id
    let next = this.successors.get(current)
    while (next) {
      current = next
      next = this.successors.get(current)
    }
    return current
  }

  /** Returns a function that releases the file again */
  retain(id: string): () => void {
    const key = this.stableId(id)
    this.retained.set(key, (this.retained.get(key) ?? 0) + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      const count = (this.retained.get(key) ?? 0) - 1
      if (count > 0) {
        this.retained.set(key, count)
      } else {
        this.retained.delete(key)
      }
    }
  }

  isRetained(id: string): boolean {
    return this.retained.has(this.stableId(id))
  }

  recordReplacement(oldId: string, newId: string) {
    if (oldId === newId) return
    this.successors.set(oldId, newId)
    this.originals.set(newId, this.stableId(oldId))
  }
}

export const fileReplacements = new FileReplacementTracker()
