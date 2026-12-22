import { expect } from 'chai'
import {
  conflictedCopyName,
  editorUrl,
  isDrawioFile,
  pdfName,
  withDrawioExtension,
} from '../../frontend/js/util/drawio'

describe('drawio utils', function () {
  it('recognises diagrams by extension', function () {
    expect(isDrawioFile('fig.drawio')).to.equal(true)
    expect(isDrawioFile('fig.DIO')).to.equal(true)
    expect(isDrawioFile('fig.drawio.pdf')).to.equal(false)
    expect(isDrawioFile('drawio')).to.equal(false)
  })

  it('derives file names', function () {
    expect(withDrawioExtension('fig')).to.equal('fig.drawio')
    expect(withDrawioExtension('fig.drawio')).to.equal('fig.drawio')
    expect(pdfName('fig.v2.drawio')).to.equal('fig.v2.pdf')
    expect(conflictedCopyName('fig.drawio')).to.equal(
      'fig (conflicted copy).drawio'
    )
  })

  it('builds the editor address, keeping configured parameters', function () {
    const url = editorUrl('https://drawio.example.com/app/?dark=0&ui=min', {
      dark: true,
      language: 'zh-CN',
    })
    expect(url.origin).to.equal('https://drawio.example.com')
    expect(url.pathname).to.equal('/app/')
    expect(url.searchParams.get('embed')).to.equal('1')
    expect(url.searchParams.get('proto')).to.equal('json')
    expect(url.searchParams.get('ui')).to.equal('min')
    expect(url.searchParams.get('dark')).to.equal('0')
    expect(url.searchParams.get('lang')).to.equal('zh')
  })
})
