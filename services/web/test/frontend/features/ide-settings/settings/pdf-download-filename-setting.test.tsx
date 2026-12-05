import { screen, within, render, waitFor } from '@testing-library/react'
import { expect } from 'chai'
import fetchMock from 'fetch-mock'
import { SettingsModalProvider } from '@/features/ide-settings/context/settings-modal-context'
import {
  EditorProviders,
  projectDefaults,
} from '../../../helpers/editor-providers'
import PdfDownloadFilenameSetting from '@/features/ide-settings/components/compiler-settings/pdf-download-filename-setting'
import userEvent from '@testing-library/user-event'
import { SocketIOMock } from '@/ide/connection/SocketIoShim'
import type { Socket } from '@/features/ide-react/connection/types/socket'
import type { PermissionsLevel } from '@/features/ide-react/types/permissions'
import type { PdfDownloadFilename } from '@/features/ide-settings/utils/api'

describe('<PdfDownloadFilenameSetting />', function () {
  afterEach(function () {
    fetchMock.removeRoutes().clearHistory()
  })

  function renderSetting({
    pdfDownloadFilename,
    permissionsLevel = 'owner',
    socket,
  }: {
    pdfDownloadFilename?: PdfDownloadFilename
    permissionsLevel?: PermissionsLevel
    socket?: Socket
  } = {}) {
    render(
      <EditorProviders
        pdfDownloadFilename={pdfDownloadFilename}
        permissionsLevel={permissionsLevel}
        socket={socket}
      >
        <SettingsModalProvider>
          <PdfDownloadFilenameSetting />
        </SettingsModalProvider>
      </EditorProviders>
    )
    return screen.getByLabelText('PDF download filename') as HTMLSelectElement
  }

  it('uses the project name when the project has no stored preference', function () {
    const select = renderSetting()
    expect(select.value).to.equal('projectName')
  })

  it('reflects the stored project preference', function () {
    const select = renderSetting({ pdfDownloadFilename: 'rootDocName' })
    expect(select.value).to.equal('rootDocName')
  })

  it('is disabled for a collaborator without write access', function () {
    const select = renderSetting({ permissionsLevel: 'readOnly' })
    expect(select.disabled).to.be.true
  })

  it('persists each option to the project', async function () {
    const select = renderSetting()

    const saveSettingsMock = fetchMock.post(
      `express:/project/:projectId/settings`,
      { status: 204 },
      { delay: 0 }
    )

    for (const [label, value] of [
      ['Main document name', 'rootDocName'],
      ['Project name', 'projectName'],
    ]) {
      const optionElement = within(select).getByText(label)
      expect(optionElement.getAttribute('value')).to.equal(value)
      await userEvent.selectOptions(select, [optionElement])

      expect(
        saveSettingsMock.callHistory.called(
          `/project/${projectDefaults._id}/settings`,
          { body: { pdfDownloadFilename: value } }
        )
      ).to.be.true
    }
  })

  it('updates when a collaborator changes the setting', async function () {
    const socket = new SocketIOMock()
    const select = renderSetting({ socket: socket as any as Socket })
    expect(select.value).to.equal('projectName')

    socket.emitToClient('pdfDownloadFilenameUpdated', 'rootDocName')

    await waitFor(() => expect(select.value).to.equal('rootDocName'))
  })
})
