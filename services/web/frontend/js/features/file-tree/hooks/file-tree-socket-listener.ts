import { useCallback, useEffect, useRef } from 'react'

import { useUserContext } from '../../../shared/context/user-context'
import { useFileTreeData } from '../../../shared/context/file-tree-data-context'
import { useFileTreeSelectable } from '../contexts/file-tree-selectable'
import { findInTree, findInTreeOrThrow } from '../util/find-in-tree'
import { useIdeContext } from '@/shared/context/ide-context'
import { useSnapshotContext } from '@/features/ide-react/context/snapshot-context'
import { FileTreeFindResult } from '@/features/ide-react/types/file-tree'
import { fileReplacements } from '../util/file-replacement'

// How long to wait for the second half of a file replacement
const REPLACEMENT_TIMEOUT_MS = 5000

type RemovalOrigin = { kind: string } | string

export function useFileTreeSocketListener(
  onDelete: (entity: FileTreeFindResult, isFileRestore?: boolean) => void
) {
  const user = useUserContext()
  const {
    dispatchRename,
    dispatchDelete,
    dispatchMove,
    dispatchCreateFolder,
    dispatchCreateDoc,
    dispatchCreateFile,
    fileTreeData,
  } = useFileTreeData()
  const { selectedEntityIds, selectedEntityParentIds, select, unselect } =
    useFileTreeSelectable()
  const { socket } = useIdeContext()
  const { fileTreeFromHistory } = useSnapshotContext()

  const selectEntityIfCreatedByUser = useCallback(
    // hack to automatically re-open refreshed linked files
    (entityId: any, entityName: any, userId: string) => {
      // If the created entity's user exists and is the current user
      if (userId && user?.id === userId) {
        // And we're expecting a refreshed socket for this entity
        if (window.expectingLinkedFileRefreshedSocketFor === entityName) {
          // Then select it
          select(entityId)
          window.expectingLinkedFileRefreshedSocketFor = null
        }
      }
    },
    [user, select]
  )

  useEffect(() => {
    if (fileTreeFromHistory) return
    function handleDispatchRename(entityId: string, name: string) {
      dispatchRename(entityId, name)
    }
    if (socket) socket.on('reciveEntityRename', handleDispatchRename)
    return () => {
      if (socket)
        socket.removeListener('reciveEntityRename', handleDispatchRename)
    }
  }, [socket, dispatchRename, fileTreeFromHistory])

  // removals that are expected to be followed by the replacement file
  const heldRemovals = useRef(new Map<string, number>())
  const applyDeleteRef = useRef<
    (entityId: string, origin?: RemovalOrigin) => void
  >(() => {})

  useEffect(() => {
    const removals = heldRemovals.current
    return () => {
      removals.forEach(timer => window.clearTimeout(timer))
      removals.clear()
    }
  }, [])

  useEffect(() => {
    if (fileTreeFromHistory) return
    function applyDelete(entityId: string, origin?: RemovalOrigin) {
      const entity = findInTree(fileTreeData, entityId)
      unselect(entityId)
      if (selectedEntityParentIds.has(entityId)) {
        // we're deleting a folder with a selected children so we need to
        // unselect its selected children first
        for (const selectedEntityId of selectedEntityIds) {
          if (
            findInTreeOrThrow(fileTreeData, selectedEntityId).path.includes(
              entityId
            )
          ) {
            unselect(selectedEntityId)
          }
        }
      }
      dispatchDelete(entityId)
      if (onDelete && entity) {
        const isFileRestore =
          typeof origin === 'object' &&
          (origin.kind === 'file-restore' || origin.kind === 'project-restore')

        onDelete(entity, isFileRestore)
      }
    }
    applyDeleteRef.current = applyDelete

    function handleDispatchDelete(entityId: string, origin?: RemovalOrigin) {
      if (origin === 'upload' && fileReplacements.isRetained(entityId)) {
        heldRemovals.current.set(
          entityId,
          window.setTimeout(() => {
            heldRemovals.current.delete(entityId)
            applyDeleteRef.current(entityId, origin)
          }, REPLACEMENT_TIMEOUT_MS)
        )
        return
      }
      applyDelete(entityId, origin)
    }
    if (socket) socket.on('removeEntity', handleDispatchDelete)
    return () => {
      if (socket) socket.removeListener('removeEntity', handleDispatchDelete)
    }
  }, [
    socket,
    unselect,
    dispatchDelete,
    fileTreeData,
    selectedEntityIds,
    selectedEntityParentIds,
    onDelete,
    fileTreeFromHistory,
  ])

  useEffect(() => {
    if (fileTreeFromHistory) return
    function handleDispatchMove(entityId: string, toFolderId: string) {
      dispatchMove(entityId, toFolderId)
    }
    if (socket) socket.on('reciveEntityMove', handleDispatchMove)
    return () => {
      if (socket) socket.removeListener('reciveEntityMove', handleDispatchMove)
    }
  }, [socket, dispatchMove, fileTreeFromHistory])

  useEffect(() => {
    if (fileTreeFromHistory) return
    function handleDispatchCreateFolder(parentFolderId: string, folder: any) {
      dispatchCreateFolder(parentFolderId, folder)
    }
    if (socket) socket.on('reciveNewFolder', handleDispatchCreateFolder)
    return () => {
      if (socket)
        socket.removeListener('reciveNewFolder', handleDispatchCreateFolder)
    }
  }, [socket, dispatchCreateFolder, fileTreeFromHistory])

  useEffect(() => {
    if (fileTreeFromHistory) return
    function handleDispatchCreateDoc(
      parentFolderId: string,
      doc: any,
      _source: unknown
    ) {
      dispatchCreateDoc(parentFolderId, doc)
    }
    if (socket) socket.on('reciveNewDoc', handleDispatchCreateDoc)
    return () => {
      if (socket) socket.removeListener('reciveNewDoc', handleDispatchCreateDoc)
    }
  }, [socket, dispatchCreateDoc, fileTreeFromHistory])

  useEffect(() => {
    if (fileTreeFromHistory) return
    function handleDispatchCreateFile(
      parentFolderId: string,
      file: any,
      _source: unknown,
      linkedFileData: any,
      userId: string
    ) {
      for (const [oldId, timer] of heldRemovals.current) {
        const old = findInTree(fileTreeData, oldId)
        if (
          old?.parentFolderId === parentFolderId &&
          old.entity.name === file.name
        ) {
          window.clearTimeout(timer)
          heldRemovals.current.delete(oldId)
          fileReplacements.recordReplacement(oldId, file._id)
          dispatchDelete(oldId)
          dispatchCreateFile(parentFolderId, file)
          if (selectedEntityIds.has(oldId)) {
            if (selectedEntityIds.size === 1) {
              select(file._id)
            } else {
              unselect(oldId)
            }
          }
          return
        }
      }

      dispatchCreateFile(parentFolderId, file)
      if (linkedFileData) {
        selectEntityIfCreatedByUser(file._id, file.name, userId)
      }
    }
    if (socket) socket.on('reciveNewFile', handleDispatchCreateFile)
    return () => {
      if (socket)
        socket.removeListener('reciveNewFile', handleDispatchCreateFile)
    }
  }, [
    socket,
    dispatchCreateFile,
    dispatchDelete,
    fileTreeData,
    selectedEntityIds,
    select,
    unselect,
    selectEntityIfCreatedByUser,
    fileTreeFromHistory,
  ])
}
