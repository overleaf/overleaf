import { expect } from 'chai'
import { shouldCompileOnRootDocSwitch } from '@/features/pdf-preview/util/root-doc-switch'

const base = {
  nextRootDocId: 'heft3',
  lastCompileRootDocId: 'heft1',
  openDocId: 'heft3',
  projectRootDocChanged: false,
  lastSwitchCompileRootDocId: null,
}

describe('shouldCompileOnRootDocSwitch', function () {
  it('compiles when another main document is opened', function () {
    expect(shouldCompileOnRootDocSwitch(base)).to.be.true
  })

  it('does not compile when the PDF is already of this main document', function () {
    expect(
      shouldCompileOnRootDocSwitch({ ...base, lastCompileRootDocId: 'heft3' })
    ).to.be.false
  })

  it('does not compile when a file that is not a main document is opened', function () {
    // e.g. the shared preamble: the next compile would use the project's
    // main document, but the PDF of the current one stays visible
    expect(
      shouldCompileOnRootDocSwitch({
        ...base,
        nextRootDocId: 'heft1-project-main',
        openDocId: 'setup',
      })
    ).to.be.false
  })

  it("compiles when the project's main document was changed", function () {
    expect(
      shouldCompileOnRootDocSwitch({
        ...base,
        nextRootDocId: 'heft2',
        openDocId: 'setup',
        projectRootDocChanged: true,
      })
    ).to.be.true
  })

  it('does not repeat a compile for the same main document', function () {
    expect(
      shouldCompileOnRootDocSwitch({
        ...base,
        lastSwitchCompileRootDocId: 'heft3',
      })
    ).to.be.false
  })

  it('does not compile without a main document', function () {
    expect(shouldCompileOnRootDocSwitch({ ...base, nextRootDocId: null })).to.be
      .false
  })
})
