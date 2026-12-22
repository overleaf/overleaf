import { FormEventHandler, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import FileTreeModalCreateFileMode from '@/features/file-tree/components/file-tree-create/file-tree-modal-create-file-mode'
import FileTreeCreateNameInput from '@/features/file-tree/components/file-tree-create/file-tree-create-name-input'
import FileTreeCreateNameProvider, {
  useFileTreeCreateName,
} from '@/features/file-tree/contexts/file-tree-create-name'
import { useFileTreeActionable } from '@/features/file-tree/contexts/file-tree-actionable'
import { useFileTreeCreateForm } from '@/features/file-tree/contexts/file-tree-create-form'
import { useFileTreeSelectable } from '@/features/file-tree/contexts/file-tree-selectable'
import { findInTree } from '@/features/file-tree/util/find-in-tree'
import { DuplicateFilenameError } from '@/features/file-tree/errors'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useLayoutContext } from '@/shared/context/layout-context'
import { useProjectContext } from '@/shared/context/project-context'
import Notification from '@/shared/components/notification'
import { debugConsole } from '@/utils/debugging'
import { uploadDiagram } from '../util/api'
import {
  EMPTY_DIAGRAM,
  isDrawioEnabled,
  withDrawioExtension,
} from '../util/drawio'

const MODE = 'drawio'

export function CreateFileMode() {
  const { t } = useTranslation()

  if (!isDrawioEnabled()) {
    return null
  }

  return (
    <FileTreeModalCreateFileMode
      mode={MODE}
      icon="account_tree"
      label={t('drawio_diagram')}
    />
  )
}

export function CreateFilePane() {
  const { newFileCreateMode } = useFileTreeActionable()

  if (newFileCreateMode !== MODE || !isDrawioEnabled()) {
    return null
  }

  return (
    <FileTreeCreateNameProvider initialName="diagram.drawio">
      <CreateDrawioFile />
    </FileTreeCreateNameProvider>
  )
}

function CreateDrawioFile() {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const { fileTreeData } = useFileTreeData()
  const { name, validName } = useFileTreeCreateName()
  const { setValid } = useFileTreeCreateForm()
  const { cancel, isDuplicate, parentFolderId } = useFileTreeActionable()
  const { select } = useFileTreeSelectable()
  const { setView } = useLayoutContext()

  const [nameError, setNameError] = useState<Error>()
  const [uploadFailed, setUploadFailed] = useState(false)
  const [inFlight, setInFlight] = useState(false)
  const [createdFileId, setCreatedFileId] = useState<string>()

  useEffect(() => {
    setValid(validName && !inFlight)
  }, [setValid, validName, inFlight])

  // open the file as soon as it has arrived in the file tree
  useEffect(() => {
    if (createdFileId && findInTree(fileTreeData, createdFileId)) {
      select(createdFileId)
      setView('file')
      cancel()
    }
  }, [createdFileId, fileTreeData, select, setView, cancel])

  const handleSubmit: FormEventHandler = useCallback(
    async event => {
      event.preventDefault()
      const fileName = withDrawioExtension(name.trim())

      setUploadFailed(false)
      setNameError(undefined)
      if (isDuplicate(parentFolderId, fileName)) {
        setNameError(new DuplicateFilenameError())
        return
      }

      setInFlight(true)
      try {
        setCreatedFileId(
          await uploadDiagram(
            projectId,
            parentFolderId,
            fileName,
            EMPTY_DIAGRAM
          )
        )
      } catch (err) {
        debugConsole.error('Failed to create diagram', err)
        setUploadFailed(true)
        setInFlight(false)
      }
    },
    [isDuplicate, name, parentFolderId, projectId]
  )

  return (
    <form noValidate id="create-file" onSubmit={handleSubmit}>
      <FileTreeCreateNameInput
        focusName
        error={nameError}
        inFlight={inFlight}
      />
      {uploadFailed && (
        <Notification
          type="error"
          content={t('generic_something_went_wrong')}
        />
      )}
    </form>
  )
}
