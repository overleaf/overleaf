import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BinaryFile } from '@/features/file-view/types/binary-file'
import FileViewHeader from '@/features/file-view/components/file-view-header'
import { findInTree } from '@/features/file-tree/util/find-in-tree'
import { fileReplacements } from '@/features/file-tree/util/file-replacement'
import { usePermissionsContext } from '@/features/ide-react/context/permissions-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectContext } from '@/shared/context/project-context'
import { useActiveOverallTheme } from '@/shared/hooks/use-active-overall-theme'
import useEventListener from '@/shared/hooks/use-event-listener'
import { FullSizeLoadingSpinner } from '@/shared/components/loading-spinner'
import MaterialIcon from '@/shared/components/material-icon'
import Notification from '@/shared/components/notification'
import OLButton from '@/shared/components/ol/ol-button'
import getMeta from '@/utils/meta'
import { debugConsole } from '@/utils/debugging'
import {
  convertToPdf,
  fetchDiagram,
  uploadDiagram,
  uploadFile,
} from '../util/api'
import {
  conflictedCopyName,
  editorUrl,
  isDrawioEnabled,
  isDrawioFile,
  pdfName,
} from '../util/drawio'
import { SaveQueue, SaveStatus } from '../util/save-queue'

export const canOpenFile = (file: BinaryFile) =>
  isDrawioEnabled() && isDrawioFile(file.name)

type ExportState =
  | { status: 'idle' | 'exporting' | 'error' }
  | { status: 'done'; name: string }

/**
 * Edits a diagram in an embedded draw.io, which runs on another origin and only
 * exchanges messages with this component.
 *
 * Each save replaces the file, so `file` changes while this stays mounted.
 */
export default function DrawioFileView({ file }: { file: BinaryFile }) {
  const { t, i18n } = useTranslation()
  const { projectId } = useProjectContext()
  const { fileTreeData, fileTreeReadOnly } = useFileTreeData()
  const { write } = usePermissionsContext()
  const theme = useActiveOverallTheme()
  const { drawioUrl, drawioPdfExportEnabled } = getMeta('ol-ExposedSettings')

  // A linked file is refreshed from its source, which would undo any edits
  const isLinkedFile = Boolean(file.linkedFileData)
  const canEdit = write && !fileTreeReadOnly && !isLinkedFile

  // The theme is only read when the editor starts, as changing the address
  // would reload it
  const [url] = useState(() =>
    editorUrl(drawioUrl!, { dark: theme === 'dark', language: i18n.language })
  )

  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [editorReady, setEditorReady] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [exportState, setExportState] = useState<ExportState>({
    status: 'idle',
  })

  const fileRef = useRef(file)
  fileRef.current = file
  const fileTreeRef = useRef(fileTreeData)
  fileTreeRef.current = fileTreeData
  const canEditRef = useRef(canEdit)
  canEditRef.current = canEdit
  const conflictRef = useRef(conflict)
  conflictRef.current = conflict
  // what the editor currently shows
  const contentRef = useRef<string | null>(null)
  // versions of the file that this editor has loaded or written
  const knownIdsRef = useRef(new Set([file.id]))

  const post = useCallback(
    (message: Record<string, unknown>) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify(message),
        url.origin
      )
    },
    [url]
  )

  // The file may have been renamed, moved, replaced or deleted since it was
  // opened, so look up its place in the tree each time.
  const locate = useCallback(() => {
    const id = fileReplacements.currentId(fileRef.current.id)
    const found = findInTree(fileTreeRef.current, id)
    return found && { folderId: found.parentFolderId, name: found.entity.name }
  }, [])

  // where to save after the view was closed
  const finalTargetRef = useRef<ReturnType<typeof locate>>(null)

  const saveQueue = useMemo(
    () =>
      new SaveQueue({
        onStatusChange: setSaveStatus,
        async save(xml) {
          const target = finalTargetRef.current ?? locate()
          if (!target) {
            return // deleted, so there is nothing to save to
          }
          // A save that is retried after the view was closed must not overwrite
          // a version that was written in the meantime
          const isOutdated =
            finalTargetRef.current &&
            !knownIdsRef.current.has(
              fileReplacements.currentId(fileRef.current.id)
            )
          const id = await uploadDiagram(
            projectId,
            target.folderId,
            isOutdated ? conflictedCopyName(target.name) : target.name,
            xml
          )
          knownIdsRef.current.add(id)
        },
      }),
    [locate, projectId]
  )

  // tell the editor that it can be closed
  useEffect(() => {
    if (saveStatus === 'saved' && loaded) {
      post({ action: 'status', message: '', modified: false })
    }
  }, [saveStatus, loaded, post])

  const load = useCallback(
    async (hash: string, signal: AbortSignal) => {
      try {
        const xml = await fetchDiagram(projectId, hash, signal)
        if (signal.aborted) return
        contentRef.current = xml
        post({
          action: 'load',
          xml,
          autosave: 1,
          readOnly: !canEditRef.current,
        })
      } catch (err) {
        if (signal.aborted) return
        debugConsole.error('Failed to load diagram', err)
        setLoadFailed(true)
      }
    },
    [post, projectId]
  )

  const loadLatest = useCallback(
    (signal: AbortSignal) => {
      knownIdsRef.current.add(fileRef.current.id)
      return load(fileRef.current.hash, signal)
    },
    [load]
  )

  // Load the diagram once the editor has started, and again if the user gains
  // or loses the right to edit
  useEffect(() => {
    if (!editorReady || saveQueue.hasUnsavedChanges) return
    const controller = new AbortController()
    loadLatest(controller.signal)
    return () => controller.abort()
  }, [editorReady, canEdit, loadLatest, saveQueue])

  // Keep the view open when the file is replaced, by this editor or by others
  useEffect(() => fileReplacements.retain(fileRef.current.id), [])

  // Handle a version of the file that was written by somebody else
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    const handleReplacement = async () => {
      // the socket can be faster than the response to our own upload
      await saveQueue.settled()
      if (signal.aborted || knownIdsRef.current.has(file.id)) return

      if (saveQueue.hasUnsavedChanges) {
        saveQueue.pause()
        setConflict(true)
      } else if (editorReady) {
        await loadLatest(signal)
      }
    }
    handleReplacement()

    return () => controller.abort()
  }, [file.id, editorReady, loadLatest, saveQueue])

  const keepMine = useCallback(() => {
    knownIdsRef.current.add(fileRef.current.id)
    setConflict(false)
    saveQueue.resume()
  }, [saveQueue])

  const loadTheirs = useCallback(() => {
    saveQueue.discard()
    saveQueue.resume()
    setConflict(false)
    loadLatest(new AbortController().signal)
  }, [loadLatest, saveQueue])

  useEventListener(
    'message',
    useCallback(
      (event: MessageEvent) => {
        if (
          event.source !== iframeRef.current?.contentWindow ||
          event.origin !== url.origin ||
          typeof event.data !== 'string'
        ) {
          return
        }

        let message: { event?: string; xml?: string; error?: unknown }
        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }

        switch (message.event) {
          case 'init':
            setEditorReady(true)
            break
          case 'load':
            setLoaded(true)
            break
          case 'autosave':
          case 'save':
            if (
              canEditRef.current &&
              message.xml &&
              message.xml !== contentRef.current
            ) {
              contentRef.current = message.xml
              // the exported file is out of date now
              setExportState(state =>
                state.status === 'done' ? { status: 'idle' } : state
              )
              saveQueue.push(message.xml)
            }
            if (message.event === 'save') {
              saveQueue.flush().catch(() => {})
            }
            break
        }
      },
      [saveQueue, url]
    )
  )

  useEventListener(
    'beforeunload',
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (saveQueue.hasUnsavedChanges) {
          event.preventDefault()
        }
      },
      [saveQueue]
    )
  )

  // Save what is left when another file is opened
  useEffect(
    () => () => {
      const xml = saveQueue.pendingContent
      const target = locate()
      if (!target) {
        saveQueue.discard()
        return
      }
      finalTargetRef.current = target
      if (xml === null) return

      if (conflictRef.current) {
        // keep both versions, as the user has not chosen one
        saveQueue.discard()
        uploadDiagram(
          projectId,
          target.folderId,
          conflictedCopyName(target.name),
          xml
        ).catch(err => debugConsole.error('Failed to save diagram', err))
      } else {
        saveQueue
          .flush()
          .catch(err => debugConsole.error('Failed to save diagram', err))
      }
    },
    [locate, projectId, saveQueue]
  )

  const exportPdf = useCallback(async () => {
    const target = locate()
    if (!target || !contentRef.current) return

    setExportState({ status: 'exporting' })
    saveQueue.flush().catch(() => {})
    try {
      const pdf = await convertToPdf(projectId, contentRef.current)
      const name = pdfName(target.name)
      await uploadFile(projectId, target.folderId, name, pdf)
      setExportState({ status: 'done', name })
    } catch (err) {
      debugConsole.error('Failed to export diagram', err)
      setExportState({ status: 'error' })
    }
  }, [locate, projectId, saveQueue])

  const saveMessages: Record<SaveStatus, string> = {
    saved: t('saved'),
    saving: t('saving'),
    unsaved: t('drawio_unsaved_changes'),
    error: t('drawio_save_failed'),
  }

  if (loadFailed) {
    return (
      <div className="file-view">
        <FileViewHeader file={file} />
        <p className="no-preview">{t('no_preview_available')}</p>
      </div>
    )
  }

  return (
    <div className="drawio-file-view">
      <div className="drawio-toolbar">
        {canEdit ? (
          <span
            role="status"
            className={saveStatus === 'error' ? 'drawio-error' : undefined}
          >
            {saveMessages[saveStatus]}
          </span>
        ) : (
          <span>
            {isLinkedFile
              ? t('drawio_linked_file_read_only')
              : t('drawio_read_only')}
          </span>
        )}
        <div className="drawio-toolbar-end">
          <span role="status">
            {exportState.status === 'done' &&
              t('drawio_exported_to', { name: exportState.name })}
            {exportState.status === 'error' && (
              <span className="drawio-error">{t('drawio_export_failed')}</span>
            )}
          </span>
          {canEdit && drawioPdfExportEnabled && (
            <OLButton
              variant="secondary"
              size="sm"
              onClick={exportPdf}
              disabled={!loaded || exportState.status === 'exporting'}
              isLoading={exportState.status === 'exporting'}
              loadingLabel={t('drawio_exporting')}
              leadingIcon={<MaterialIcon type="picture_as_pdf" />}
            >
              {t('drawio_export_pdf')}
            </OLButton>
          )}
          <OLButton
            variant="secondary"
            size="sm"
            download={file.name}
            href={`/project/${projectId}/blob/${file.hash}`}
            leadingIcon={<MaterialIcon type="download" />}
          >
            {t('download')}
          </OLButton>
        </div>
      </div>

      {conflict && (
        <Notification
          type="warning"
          content={t('drawio_conflict')}
          isActionBelowContent
          action={
            <div className="drawio-conflict-actions">
              <OLButton variant="secondary" size="sm" onClick={loadTheirs}>
                {t('drawio_load_their_version')}
              </OLButton>
              <OLButton variant="secondary" size="sm" onClick={keepMine}>
                {t('drawio_keep_my_version')}
              </OLButton>
            </div>
          }
        />
      )}

      <div className="drawio-editor">
        {!loaded && <FullSizeLoadingSpinner delay={500} />}
        <iframe
          ref={iframeRef}
          src={url.href}
          title={t('drawio_editor_for', { name: file.name })}
          // without top-level navigation, so it can't replace the project page
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads"
          allow="clipboard-read; clipboard-write"
          referrerPolicy="origin"
        />
      </div>
    </div>
  )
}
