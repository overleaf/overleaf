import getMeta from '@/utils/meta'
import { uploadBatch } from '@/infrastructure/batch-file-uploader'
import { FetchError } from '@/infrastructure/fetch-json'

/** Creates the file, or replaces it if it exists. Returns the new file id. */
export async function uploadFile(
  projectId: string,
  folderId: string,
  name: string,
  content: Blob
): Promise<string> {
  const [result] = await uploadBatch([{ file: content, name }], {
    projectId,
    folderId,
  })
  if (result.status === 'error') {
    throw new Error(result.error)
  }
  return (result.data as { entity_id: string }).entity_id
}

export const uploadDiagram = (
  projectId: string,
  folderId: string,
  name: string,
  xml: string
) =>
  uploadFile(
    projectId,
    folderId,
    name,
    new Blob([xml], { type: 'application/xml' })
  )

export async function fetchDiagram(
  projectId: string,
  hash: string,
  signal?: AbortSignal
): Promise<string> {
  const url = `/project/${projectId}/blob/${hash}`
  const response = await fetch(url, { signal })
  if (!response.ok) {
    throw new FetchError(response.statusText, url, undefined, response)
  }
  return await response.text()
}

export async function convertToPdf(
  projectId: string,
  xml: string
): Promise<Blob> {
  const url = `/project/${projectId}/drawio/export`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': getMeta('ol-csrfToken'),
    },
    body: JSON.stringify({ xml }),
  })
  if (!response.ok) {
    throw new FetchError(response.statusText, url, undefined, response)
  }
  return await response.blob()
}
