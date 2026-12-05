/**
 * Add the path of the main document that produced a PDF to its download URL.
 *
 * The server uses it for the filename of the download when the project
 * setting "PDF download filename" is set to the main document name. The
 * main document can differ from the project's main document, e.g. when
 * the currently open file is compiled instead.
 */
export function addRootResourcePathToPdfDownloadUrl(
  url: string,
  rootResourcePath?: string | null
): string {
  if (!rootResourcePath) {
    return url
  }
  const params = new URLSearchParams({ rootResourcePath })
  return `${url}${url.includes('?') ? '&' : '?'}${params}`
}
