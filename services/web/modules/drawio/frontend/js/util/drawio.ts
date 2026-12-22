import getMeta from '@/utils/meta'

const DRAWIO_EXTENSION = /\.(drawio|dio)$/i

export const isDrawioFile = (name: string) => DRAWIO_EXTENSION.test(name)

export const isDrawioEnabled = () =>
  Boolean(getMeta('ol-ExposedSettings').drawioUrl)

export const withDrawioExtension = (name: string) =>
  isDrawioFile(name) ? name : `${name}.drawio`

export const pdfName = (name: string) =>
  name.replace(DRAWIO_EXTENSION, '') + '.pdf'

/** The name for edits that would otherwise overwrite those of someone else */
export const conflictedCopyName = (name: string) =>
  name.replace(DRAWIO_EXTENSION, ' (conflicted copy)$&')

/**
 * The address of the editor, in its embed mode with the JSON protocol.
 * See https://www.drawio.com/doc/faq/embed-mode
 */
export function editorUrl(
  baseUrl: string,
  { dark, language }: { dark: boolean; language?: string }
): URL {
  const url = new URL(baseUrl, window.location.href)
  const params: Record<string, string> = {
    embed: '1',
    proto: 'json',
    spin: '1',
    libraries: '1',
    // Overleaf saves automatically, and the file tree is the way out
    noSaveBtn: '1',
    saveAndExit: '0',
    noExitBtn: '1',
    dark: dark ? '1' : '0',
  }
  if (language) {
    params.lang = language.toLowerCase().replace(/-cn$/, '')
  }
  for (const [key, value] of Object.entries(params)) {
    // parameters in the configured URL take precedence
    if (!url.searchParams.has(key)) {
      url.searchParams.set(key, value)
    }
  }
  return url
}

export const EMPTY_DIAGRAM = `<mxfile>
  <diagram id="page-1" name="Page-1">
    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`
