import { expect } from 'chai'
import { FileReplacementTracker } from '@/features/file-tree/util/file-replacement'

describe('FileReplacementTracker', function () {
  let tracker: FileReplacementTracker

  beforeEach(function () {
    tracker = new FileReplacementTracker()
  })

  it('returns the id itself for files that were not replaced', function () {
    expect(tracker.stableId('a')).to.equal('a')
    expect(tracker.currentId('a')).to.equal('a')
    expect(tracker.isRetained('a')).to.equal(false)
  })

  it('follows a chain of replacements in both directions', function () {
    tracker.recordReplacement('a', 'b')
    tracker.recordReplacement('b', 'c')
    expect(tracker.currentId('a')).to.equal('c')
    expect(tracker.currentId('b')).to.equal('c')
    expect(tracker.stableId('c')).to.equal('a')
  })

  it('keeps a file retained across replacements, until released', function () {
    const release = tracker.retain('a')
    tracker.recordReplacement('a', 'b')
    expect(tracker.isRetained('b')).to.equal(true)
    release()
    release()
    expect(tracker.isRetained('b')).to.equal(false)
  })

  it('counts retains', function () {
    const first = tracker.retain('a')
    const second = tracker.retain('a')
    first()
    expect(tracker.isRetained('a')).to.equal(true)
    second()
    expect(tracker.isRetained('a')).to.equal(false)
  })
})
