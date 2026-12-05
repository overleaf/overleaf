import { createContext, FC, useContext, useMemo } from 'react'
import useProjectWideSettings from '../hooks/use-project-wide-settings'
import useUserWideSettings from '../hooks/use-user-wide-settings'
import useProjectWideSettingsSocketListener from '../hooks/use-project-wide-settings-socket-listener'
import type { ProjectSettings } from '../utils/api'
import { UserSettings } from '../../../../../types/user-settings'

type ProjectSettingsSetterContextValue = {
  setCompiler: (compiler: ProjectSettings['compiler']) => Promise<void>
  setImageName: (imageName: ProjectSettings['imageName']) => Promise<void>
  setPng2pdf: (png2pdf: ProjectSettings['png2pdf']) => Promise<void>
  setPdfDownloadFilename: (
    pdfDownloadFilename: ProjectSettings['pdfDownloadFilename']
  ) => Promise<void>
  setRootDocId: (rootDocId: ProjectSettings['rootDocId']) => void
  setSpellCheckLanguage: (
    spellCheckLanguage: ProjectSettings['spellCheckLanguage']
  ) => void
  setReferenceFormat: (
    referenceFormat: ProjectSettings['referenceFormat']
  ) => Promise<void>
  setAutoComplete: (autoComplete: UserSettings['autoComplete']) => void
  setAutoPairDelimiters: (
    autoPairDelimiters: UserSettings['autoPairDelimiters']
  ) => void
  setSyntaxValidation: (
    syntaxValidation: UserSettings['syntaxValidation']
  ) => void
  setPreviewTabs: (previewTabs: UserSettings['previewTabs']) => void
  setMode: (mode: UserSettings['mode']) => void
  setEditorTheme: (editorTheme: UserSettings['editorTheme']) => void
  setEditorLightTheme: (
    editorLightTheme: UserSettings['editorLightTheme']
  ) => void
  setEditorDarkTheme: (editorDarkTheme: UserSettings['editorDarkTheme']) => void
  setOverallTheme: (overallTheme: UserSettings['overallTheme']) => void
  setFontSize: (fontSize: UserSettings['fontSize']) => void
  setFontFamily: (fontFamily: UserSettings['fontFamily']) => void
  setLineHeight: (lineHeight: UserSettings['lineHeight']) => void
  setPdfViewer: (pdfViewer: UserSettings['pdfViewer']) => void
  setMathPreview: (mathPreview: UserSettings['mathPreview']) => void
  setBreadcrumbs: (breadcrumbs: UserSettings['breadcrumbs']) => void
  setEditorTabs: (editorTabs: UserSettings['editorTabs']) => void
  setNonBlinkingCursor: (
    nonBlinkingCursor: UserSettings['nonBlinkingCursor']
  ) => void
  setDarkModePdf: (darkModePdf: UserSettings['darkModePdf']) => void
  setFloatingMenu: (floatingMenu: UserSettings['floatingMenu']) => void
  setZotero: (zotero: UserSettings['zotero']) => void
  setMendeley: (mendeley: UserSettings['mendeley']) => void
  setPapers: (papers: UserSettings['papers']) => void
}

type ProjectSettingsContextValue = Partial<ProjectSettings> &
  Partial<UserSettings> &
  ProjectSettingsSetterContextValue

export const ProjectSettingsContext = createContext<
  ProjectSettingsContextValue | undefined
>(undefined)

export const ProjectSettingsProvider: FC<React.PropsWithChildren> = ({
  children,
}) => {
  const {
    compiler,
    setCompiler,
    imageName,
    setImageName,
    png2pdf,
    setPng2pdf,
    pdfDownloadFilename,
    setPdfDownloadFilename,
    rootDocId,
    setRootDocId,
    spellCheckLanguage,
    setSpellCheckLanguage,
    referenceFormat,
    setReferenceFormat,
  } = useProjectWideSettings()

  const {
    autoComplete,
    setAutoComplete,
    autoPairDelimiters,
    setAutoPairDelimiters,
    syntaxValidation,
    setSyntaxValidation,
    previewTabs,
    setPreviewTabs,
    editorTheme,
    setEditorTheme,
    editorLightTheme,
    setEditorLightTheme,
    editorDarkTheme,
    setEditorDarkTheme,
    overallTheme,
    setOverallTheme,
    mode,
    setMode,
    fontSize,
    setFontSize,
    fontFamily,
    setFontFamily,
    lineHeight,
    setLineHeight,
    pdfViewer,
    setPdfViewer,
    mathPreview,
    setMathPreview,
    breadcrumbs,
    setBreadcrumbs,
    editorTabs,
    setEditorTabs,
    nonBlinkingCursor,
    setNonBlinkingCursor,
    darkModePdf,
    setDarkModePdf,
    floatingMenu,
    setFloatingMenu,
    zotero,
    setZotero,
    mendeley,
    setMendeley,
    papers,
    setPapers,
  } = useUserWideSettings()

  useProjectWideSettingsSocketListener()

  const value: ProjectSettingsContextValue = useMemo(
    () => ({
      compiler,
      setCompiler,
      imageName,
      setImageName,
      png2pdf,
      setPng2pdf,
      pdfDownloadFilename,
      setPdfDownloadFilename,
      rootDocId,
      setRootDocId,
      spellCheckLanguage,
      setSpellCheckLanguage,
      autoComplete,
      setAutoComplete,
      autoPairDelimiters,
      setAutoPairDelimiters,
      syntaxValidation,
      setSyntaxValidation,
      previewTabs,
      setPreviewTabs,
      editorTheme,
      setEditorTheme,
      editorLightTheme,
      setEditorLightTheme,
      editorDarkTheme,
      setEditorDarkTheme,
      overallTheme,
      setOverallTheme,
      mode,
      setMode,
      fontSize,
      setFontSize,
      fontFamily,
      setFontFamily,
      lineHeight,
      setLineHeight,
      pdfViewer,
      setPdfViewer,
      mathPreview,
      setMathPreview,
      breadcrumbs,
      setBreadcrumbs,
      editorTabs,
      setEditorTabs,
      nonBlinkingCursor,
      setNonBlinkingCursor,
      darkModePdf,
      setDarkModePdf,
      floatingMenu,
      setFloatingMenu,
      zotero,
      setZotero,
      mendeley,
      setMendeley,
      papers,
      setPapers,
      referenceFormat,
      setReferenceFormat,
    }),
    [
      compiler,
      setCompiler,
      imageName,
      setImageName,
      png2pdf,
      setPng2pdf,
      pdfDownloadFilename,
      setPdfDownloadFilename,
      rootDocId,
      setRootDocId,
      spellCheckLanguage,
      setSpellCheckLanguage,
      autoComplete,
      setAutoComplete,
      autoPairDelimiters,
      setAutoPairDelimiters,
      syntaxValidation,
      setSyntaxValidation,
      previewTabs,
      setPreviewTabs,
      editorTheme,
      setEditorTheme,
      editorLightTheme,
      setEditorLightTheme,
      editorDarkTheme,
      setEditorDarkTheme,
      overallTheme,
      setOverallTheme,
      mode,
      setMode,
      fontSize,
      setFontSize,
      fontFamily,
      setFontFamily,
      lineHeight,
      setLineHeight,
      pdfViewer,
      setPdfViewer,
      mathPreview,
      setMathPreview,
      breadcrumbs,
      setBreadcrumbs,
      editorTabs,
      setEditorTabs,
      nonBlinkingCursor,
      setNonBlinkingCursor,
      darkModePdf,
      setDarkModePdf,
      floatingMenu,
      setFloatingMenu,
      zotero,
      setZotero,
      mendeley,
      setMendeley,
      papers,
      setPapers,
      referenceFormat,
      setReferenceFormat,
    ]
  )

  return (
    <ProjectSettingsContext.Provider value={value}>
      {children}
    </ProjectSettingsContext.Provider>
  )
}

export function useProjectSettingsContext() {
  const context = useContext(ProjectSettingsContext)

  if (!context) {
    throw new Error(
      'useProjectSettingsContext is only available inside ProjectSettingsProvider'
    )
  }

  return context
}
