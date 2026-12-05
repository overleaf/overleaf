import { useProjectSettingsContext } from '@/features/ide-settings/context/project-settings-context'
import DropdownSetting from '../dropdown-setting'
import type { Option } from '../dropdown-setting'
import { useTranslation } from 'react-i18next'
import { usePermissionsContext } from '@/features/ide-react/context/permissions-context'
import type { PdfDownloadFilename } from '@/features/ide-settings/utils/api'
import { useMemo } from 'react'

export default function PdfDownloadFilenameSetting() {
  const { pdfDownloadFilename, setPdfDownloadFilename } =
    useProjectSettingsContext()
  const { t } = useTranslation()
  const { write } = usePermissionsContext()

  const options: Option<PdfDownloadFilename>[] = useMemo(
    () => [
      { value: 'projectName', label: t('project_name') },
      { value: 'rootDocName', label: t('main_document_name') },
    ],
    [t]
  )

  return (
    <DropdownSetting
      id="pdfDownloadFilename"
      label={t('pdf_download_filename')}
      description={t('pdf_download_filename_description')}
      disabled={!write}
      options={options}
      onChange={setPdfDownloadFilename}
      value={pdfDownloadFilename ?? 'projectName'}
      translateOptions="no"
    />
  )
}
