/**
 * Whether to compile because another main document became active, with the
 * compile cache per main document enabled on the CLSI.
 *
 * Compiles when the open file is a main document itself, or when the
 * project's main document was changed, and the last compile was for another
 * main document. A compile is not repeated for the same main document, so
 * that a failing compile does not loop.
 */
export function shouldCompileOnRootDocSwitch({
  nextRootDocId,
  lastCompileRootDocId,
  openDocId,
  projectRootDocChanged,
  lastSwitchCompileRootDocId,
}: {
  nextRootDocId: string | null
  lastCompileRootDocId: string | null | undefined
  openDocId: string | null | undefined
  projectRootDocChanged: boolean
  lastSwitchCompileRootDocId: string | null
}): boolean {
  if (!nextRootDocId || nextRootDocId === lastCompileRootDocId) return false
  const openDocIsMainDocument = openDocId === nextRootDocId
  if (!openDocIsMainDocument && !projectRootDocChanged) return false
  return lastSwitchCompileRootDocId !== nextRootDocId
}
