import { expect } from 'chai'
import { handleOutputFiles } from '@/features/pdf-preview/util/output-files'
import { addRootResourcePathToPdfDownloadUrl } from '@/features/pdf-preview/util/pdf-download-url'
import type { CompileResponseData, PDFFile } from '@ol-types/compile'

const projectId = 'project123'

function buildOutputFiles() {
  return new Map<string, PDFFile>([
    [
      'output.pdf',
      {
        path: 'output.pdf',
        build: '18fbe9e7564-30dcb2f71250c690',
        url: '/project/project123/build/18fbe9e7564-30dcb2f71250c690/output/output.pdf',
        downloadURL:
          '/download/project/project123/build/editor-18fbe9e7564-30dcb2f71250c690/output/cached/output.pdf',
        type: 'pdf',
      } as PDFFile,
    ],
  ])
}

function buildData(
  overrides: Partial<CompileResponseData> = {}
): CompileResponseData {
  return {
    status: 'success',
    outputFiles: [],
    compileGroup: 'standard',
    clsiServerId: 'clsi-1',
    options: { rootResourcePath: 'hefte/JoyrideOst_Heft1.tex' },
    ...overrides,
  } as CompileResponseData
}

function getQuery(url: string | undefined) {
  return new URL(url!, 'https://example.com').searchParams
}

describe('PDF download URL', function () {
  describe('addRootResourcePathToPdfDownloadUrl', function () {
    it('appends the path as the first query parameter', function () {
      expect(
        addRootResourcePathToPdfDownloadUrl(
          '/download/output.pdf',
          'hefte/Heft 1.tex'
        )
      ).to.equal('/download/output.pdf?rootResourcePath=hefte%2FHeft+1.tex')
    })

    it('appends the path to existing query parameters', function () {
      expect(
        addRootResourcePathToPdfDownloadUrl('/download/output.pdf?a=1', 'x.tex')
      ).to.equal('/download/output.pdf?a=1&rootResourcePath=x.tex')
    })

    it('leaves the URL unchanged without a path', function () {
      expect(
        addRootResourcePathToPdfDownloadUrl('/download/output.pdf', undefined)
      ).to.equal('/download/output.pdf')
      expect(
        addRootResourcePathToPdfDownloadUrl('/download/output.pdf', '')
      ).to.equal('/download/output.pdf')
    })
  })

  describe('handleOutputFiles', function () {
    it('passes the compiled main document to the PDF download', function () {
      const pdfFile = handleOutputFiles(
        buildOutputFiles(),
        projectId,
        buildData()
      )
      const query = getQuery(pdfFile?.pdfDownloadUrl)
      expect(query.get('rootResourcePath')).to.equal(
        'hefte/JoyrideOst_Heft1.tex'
      )
      expect(query.get('popupDownload')).to.equal('true')
    })

    it('does not add the main document to the preview URL', function () {
      const pdfFile = handleOutputFiles(
        buildOutputFiles(),
        projectId,
        buildData()
      )
      expect(getQuery(pdfFile?.pdfUrl).has('rootResourcePath')).to.be.false
    })

    it('omits the parameter when the main document is unknown', function () {
      const pdfFile = handleOutputFiles(
        buildOutputFiles(),
        projectId,
        buildData({ options: {} } as Partial<CompileResponseData>)
      )
      expect(getQuery(pdfFile?.pdfDownloadUrl).has('rootResourcePath')).to.be
        .false
    })

    it('passes the main document to the download of a cached PDF', function () {
      const pdfFile = handleOutputFiles(
        buildOutputFiles(),
        projectId,
        buildData({ fromCache: true } as Partial<CompileResponseData>)
      )
      expect(pdfFile?.pdfDownloadUrl).to.equal(
        '/download/project/project123/build/editor-18fbe9e7564-30dcb2f71250c690/output/cached/output.pdf?rootResourcePath=hefte%2FJoyrideOst_Heft1.tex'
      )
    })
  })
})
