import { useEffect, useRef } from 'react'
import WebViewer, {
  type Core,
  type WebViewerInstance,
} from '@pdftron/webviewer'
import debounce from 'lodash/debounce'
import getMeta from '@/utils/meta'
import { debugConsole } from '@/utils/debugging'
import { useDetachCompileContext as useCompileContext } from '@/shared/context/detach-compile-context'
import type { PdfScrollPosition } from '@/shared/hooks/use-pdf-scroll-position'
import type { HighlightData } from '../util/types'

type PreviewState = {
  position: PdfScrollPosition
  pendingHighlight?: HighlightData
  viewer?: Core.DocumentViewer
}

function scrollToPoint(
  viewer: Core.DocumentViewer,
  page: number,
  point: Core.DisplayMode.Point,
  center = false
) {
  viewer.setCurrentPage(page, false)
  const display = viewer.getDisplayModeManager().getDisplayMode()
  const { x, y } = display.pageToWindow(point, page)
  const scroll = viewer.getScrollViewElement()
  scroll.scrollTo({
    left: x - (center ? scroll.clientWidth / 2 : 0),
    top: y - (center ? scroll.clientHeight / 2 : 0),
  })
}

function applyPendingHighlight(preview: PreviewState) {
  const { viewer, pendingHighlight } = preview
  if (!viewer || !pendingHighlight) return

  const { page, h, v } = pendingHighlight
  if (page < 1 || page > viewer.getPageCount()) return

  scrollToPoint(viewer, page, { x: h, y: v }, true)
  preview.pendingHighlight = undefined
}

export default function PdfApryseViewer({
  url,
  build,
}: {
  url: string
  build?: string
}) {
  const { position, setPosition, highlights, setError } = useCompileContext()
  const container = useRef<HTMLDivElement>(null)
  const previewRef = useRef<PreviewState>({ position })
  const highlight = highlights?.[0]

  useEffect(() => {
    previewRef.current.position = position
  }, [position])

  useEffect(() => {
    const preview = previewRef.current
    preview.pendingHighlight = highlight
    applyPendingHighlight(preview)
  }, [highlight])

  useEffect(() => {
    setError(undefined)

    const host = document.createElement('div')
    host.className = 'h-100 w-100'
    container.current?.replaceChildren(host)
    const preview = previewRef.current
    let active = true
    let instance: WebViewerInstance | undefined
    let removeListeners: (() => void) | undefined

    const dispose = (sdk: WebViewerInstance) => {
      void sdk.UI.dispose({ shouldClearConsole: false })
        .catch((error) => debugConsole.error(error))
        .finally(() => host.remove())
    }

    const cleanup = () => {
      if (!active) return
      active = false
      preview.viewer = undefined
      removeListeners?.()
      if (instance) {
        dispose(instance)
      } else {
        host.remove()
      }
    }

    async function load() {
      const siteUrl = getMeta('ol-ExposedSettings')?.siteUrl
      const basePath = siteUrl
        ? new URL(siteUrl).pathname.replace(/\/+$/, '')
        : ''
      const sdk = await WebViewer.Iframe(
        {
          path: `${basePath}/js/libs/apryse`,
          isReadOnly: true,
          enableFilePicker: false,
        },
        host
      )
      if (!active) {
        dispose(sdk)
        return
      }
      instance = sdk
      sdk.Core.disableEmbeddedJavaScript()
      await sdk.UI.loadDocument(new URL(url, window.location.href).href, {
        extension: 'pdf',
        filename: 'output.pdf',
      })
      if (!active) return

      const viewer = sdk.Core.documentViewer
      const savedPosition = preview.position
      const pageCount = viewer.getPageCount()
      if (savedPosition && pageCount) {
        const page = Math.max(1, Math.min(savedPosition.page + 1, pageCount))
        const { offset, pageSize } = savedPosition
        scrollToPoint(viewer, page, {
          x: offset.left,
          y: pageSize ? pageSize.height - offset.top : offset.top,
        })
      }
      preview.viewer = viewer
      applyPendingHighlight(preview)

      const scroll = viewer.getScrollViewElement()
      const savePosition = debounce(() => {
        const page = viewer.getCurrentPage()
        const pdf = viewer.getDocument()
        if (!pdf || !page) return
        const { width, height } = pdf.getPageInfo(page)
        const display = viewer.getDisplayModeManager().getDisplayMode()
        const { x, y } = display.windowToPage(
          { x: scroll.scrollLeft, y: scroll.scrollTop },
          page
        )
        setPosition({
          page: page - 1,
          pageSize: { width, height },
          offset: { left: x, top: height - y },
        })
      }, 500)

      const syncToSource = (event: MouseEvent) => {
        const display = viewer.getDisplayModeManager().getDisplayMode()
        const { left, top } = scroll.getBoundingClientRect()
        const point = {
          x: event.clientX + scroll.scrollLeft - left,
          y: event.clientY + scroll.scrollTop - top,
        }
        const { first: page } = display.getSelectedPages(point, point)
        if (!page) return
        const { x, y } = display.windowToPage(point, page)
        window.dispatchEvent(
          new CustomEvent('synctex:sync-to-position', {
            detail: {
              position: { page: page - 1, offset: { left: x, top: y } },
              selectText: viewer.getSelectedText(page) || undefined,
            },
          })
        )
      }

      removeListeners = () => {
        savePosition.cancel()
        scroll.removeEventListener('scroll', savePosition)
        viewer.removeEventListener('dblClick', syncToSource)
      }
      scroll.addEventListener('scroll', savePosition)
      viewer.addEventListener('dblClick', syncToSource)
      savePosition()
    }

    void load().catch((error) => {
      if (!active) return
      debugConsole.error(error)
      setError('rendering-error')
      cleanup()
    })

    return cleanup
  }, [url, build, setError, setPosition])

  return <div ref={container} className="h-100 w-100" />
}
