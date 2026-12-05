// Compile cache per main document ("root doc").
//
// Projects with several main documents (e.g. one per booklet) share a single
// compile directory per project/user. Switching the main document overwrites
// the aux files (output.aux, output.toc, output.fdb_latexmk, ...) and the
// next compile starts from scratch.
//
// When enabled (COMPILE_CACHE_PER_ROOT_DOC=true), the compile directory of the
// previous main document is moved aside on a switch and the directory of the
// new main document is moved back in place. Moving is a rename on the same
// file system, so the rest of the CLSI (resource sync, latexmk, synctex, word
// count, clean-up) keeps using the usual compile directory.
//
// In addition, the output files of the last compile of each main document are
// kept together with a fingerprint of all its inputs (project files, compile
// options, TeX Live version). When the fingerprint is unchanged, the stored
// output files are served without running latexmk.
//
// Layout, below Settings.path.compilesDir:
//
//   <compileName>/                             active compile directory
//   .root-doc-cache/<compileName>/index.json   active key and LRU data
//   .root-doc-cache/<compileName>/dirs/<key>/  compile dirs of other docs
//   .root-doc-cache/<compileName>/outputs/<key>/  output files of last compile
//   .root-doc-cache/<compileName>/meta/<key>.json fingerprint and file hashes
//
// All functions that change a cache are called while holding the compile lock
// of the project/user. Errors never fail a compile: the cache of the
// project/user is dropped and the compile continues as usual.

import crypto from 'node:crypto'
import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import Path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'
import Metrics from '@overleaf/metrics'

// Bump to invalidate all stored fingerprints after a change of the logic.
const FINGERPRINT_VERSION = 1
export const CACHE_DIR_NAME = '.root-doc-cache'
const INDEX_FILE = 'index.json'

function getSettings() {
  return Settings.rootDocCache || {}
}

export function isEnabled() {
  return getSettings().enabled === true
}

function getCacheRoot() {
  return Path.join(Settings.path.compilesDir, CACHE_DIR_NAME)
}

function getCacheBase(compileName) {
  return Path.join(getCacheRoot(), compileName)
}

export function getKey(rootResourcePath) {
  return crypto
    .createHash('sha256')
    .update(rootResourcePath || '', 'utf8')
    .digest('hex')
    .slice(0, 32)
}

function _paths(compileName, key) {
  const base = getCacheBase(compileName)
  return {
    base,
    index: Path.join(base, INDEX_FILE),
    dir: Path.join(base, 'dirs', key),
    outputs: Path.join(base, 'outputs', key),
    meta: Path.join(base, 'meta', `${key}.json`),
  }
}

async function _exists(path) {
  try {
    await fsPromises.lstat(path)
    return true
  } catch (err) {
    if (err.code === 'ENOENT') return false
    throw err
  }
}

async function _readJson(path, fallback) {
  try {
    return JSON.parse(await fsPromises.readFile(path, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return fallback
    throw err
  }
}

async function _writeJson(path, data) {
  await fsPromises.mkdir(Path.dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`
  await fsPromises.writeFile(tmp, JSON.stringify(data))
  await fsPromises.rename(tmp, path)
}

async function _loadIndex(compileName) {
  const index = await _readJson(_paths(compileName, '').index, null)
  if (!index || typeof index !== 'object' || !index.entries) {
    return { active: null, entries: {} }
  }
  return index
}

async function _saveIndex(compileName, index) {
  await _writeJson(_paths(compileName, '').index, index)
}

async function _removeEntry(compileName, key) {
  const paths = _paths(compileName, key)
  await Promise.all([
    fsPromises.rm(paths.dir, { recursive: true, force: true }),
    fsPromises.rm(paths.outputs, { recursive: true, force: true }),
    fsPromises.rm(paths.meta, { force: true }),
  ])
}

/**
 * Drop the whole cache of a project/user, e.g. after an unexpected error.
 */
export async function clear(compileName) {
  await fsPromises.rm(getCacheBase(compileName), {
    recursive: true,
    force: true,
  })
}

async function _dropAfterError(err, compileName, context) {
  logger.warn(
    { err, compileName },
    `root doc cache: ${context}, dropping cache`
  )
  Metrics.inc('root-doc-cache-error', 1, { status: context })
  try {
    await clear(compileName)
  } catch (err) {
    logger.warn({ err, compileName }, 'root doc cache: failed to drop cache')
  }
}

/**
 * Make the compile directory belong to the main document of the request.
 *
 * Must be called while holding the compile lock.
 *
 * @param {string} compileName
 * @param {string} compileDir
 * @param {object} request parsed compile request
 * @return {Promise<{compileName: string, key: string, rootResourcePath: string, switched: boolean} | null>}
 *   context for the other functions, or null when the cache is not used
 */
export async function activate(compileName, compileDir, request) {
  if (!isEnabled() || request.isCompileFromHistory) {
    return null
  }
  const rootResourcePath = request.rootResourcePath
  const key = getKey(rootResourcePath)
  try {
    const index = await _loadIndex(compileName)
    let switched = false
    if (index.active !== key) {
      const paths = _paths(compileName, key)
      const compileDirExists = await _exists(compileDir)
      const hasStoredDir = await _exists(paths.dir)
      if (compileDirExists) {
        if (index.active) {
          // keep the compile dir of the previous main document
          const previous = _paths(compileName, index.active)
          await fsPromises.rm(previous.dir, { recursive: true, force: true })
          await fsPromises.mkdir(Path.dirname(previous.dir), {
            recursive: true,
          })
          await fsPromises.rename(compileDir, previous.dir)
        } else if (hasStoredDir) {
          // unknown content, e.g. from before the cache was enabled
          await fsPromises.rm(compileDir, { recursive: true, force: true })
        }
        // else: adopt the existing compile dir, as without this cache
      }
      if (hasStoredDir) {
        await fsPromises.rename(paths.dir, compileDir)
        // Force a full sync: the stored directory may be older than the
        // state the web service assumes for an incremental sync.
        await fsPromises.rm(Path.join(compileDir, '.project-sync-state'), {
          force: true,
        })
        Metrics.inc('root-doc-cache-switch', 1, { status: 'restored' })
      } else {
        Metrics.inc('root-doc-cache-switch', 1, { status: 'new' })
      }
      index.active = key
      switched = true
    }
    index.entries[key] = {
      ...index.entries[key],
      rootResourcePath,
      lastUsed: Date.now(),
    }
    await _saveIndex(compileName, index)
    return { compileName, key, rootResourcePath, switched }
  } catch (err) {
    await _dropAfterError(err, compileName, 'activate failed')
    return null
  }
}

async function _hashFile(path) {
  const hash = crypto.createHash('sha256')
  await pipeline(fs.createReadStream(path), hash)
  return hash.digest('hex')
}

async function _getTexLiveMarker() {
  const markerFile = getSettings().texliveMarkerFile
  if (!markerFile) return null
  try {
    const stats = await fsPromises.stat(markerFile)
    return `${markerFile}:${stats.size}:${stats.mtimeMs}`
  } catch (err) {
    return `${markerFile}:missing`
  }
}

/**
 * Fingerprint of all inputs of a compile: the content of all project files
 * in the compile directory, the compile options and the TeX Live version.
 *
 * File hashes are cached by path, size and mtime.
 *
 * @param {object} context from activate()
 * @param {string} compileDir
 * @param {Array<{path: string}>} resourceList project files after the sync
 * @param {object} request parsed compile request
 * @return {Promise<string | null>}
 */
export async function computeFingerprint(
  context,
  compileDir,
  resourceList,
  request
) {
  if (!context) return null
  try {
    const paths = _paths(context.compileName, context.key)
    const meta = await _readJson(paths.meta, {})
    const previousHashes = meta.fileHashes || {}
    const fileHashes = {}
    const resourcePaths = Array.from(
      new Set((resourceList || []).map(resource => resource.path))
    ).sort()
    const hash = crypto.createHash('sha256')
    hash.update(`version:${FINGERPRINT_VERSION}\n`)
    for (const path of resourcePaths) {
      const fullPath = Path.join(compileDir, path)
      let stats
      try {
        stats = await fsPromises.stat(fullPath)
      } catch (err) {
        if (err.code !== 'ENOENT') throw err
        hash.update(`file:${path}:missing\n`)
        continue
      }
      if (!stats.isFile()) {
        hash.update(`file:${path}:not-a-file\n`)
        continue
      }
      const previous = previousHashes[path]
      let fileHash
      if (
        previous &&
        previous.size === stats.size &&
        previous.mtimeMs === stats.mtimeMs
      ) {
        fileHash = previous.hash
      } else {
        fileHash = await _hashFile(fullPath)
      }
      fileHashes[path] = {
        size: stats.size,
        mtimeMs: stats.mtimeMs,
        hash: fileHash,
      }
      hash.update(`file:${path}:${fileHash}\n`)
    }
    const options = {
      rootResourcePath: request.rootResourcePath,
      compiler: request.compiler,
      imageName: request.imageName,
      draft: Boolean(request.draft),
      stopOnFirstError: Boolean(request.stopOnFirstError),
      flags: request.flags || [],
      png2pdf: Boolean(request.png2pdf),
      compileGroup: request.compileGroup,
      texlive: await _getTexLiveMarker(),
    }
    hash.update(`options:${JSON.stringify(options)}\n`)
    context.fileHashes = fileHashes
    return hash.digest('hex')
  } catch (err) {
    logger.warn(
      { err, compileName: context.compileName },
      'root doc cache: failed to compute fingerprint'
    )
    return null
  }
}

async function _linkOrCopy(src, dst) {
  await fsPromises.mkdir(Path.dirname(dst), { recursive: true })
  await fsPromises.rm(dst, { force: true })
  try {
    await fsPromises.link(src, dst)
  } catch (err) {
    await fsPromises.copyFile(src, dst)
  }
}

/**
 * Put the stored output files back into the compile directory when the
 * fingerprint of the last compile of this main document is unchanged.
 *
 * @return {Promise<boolean>} true when latexmk can be skipped
 */
export async function restoreOutputsIfUnchanged(
  context,
  compileDir,
  fingerprint,
  request
) {
  if (!context || !fingerprint) return false
  if (request.check != null && request.check !== 'silent') return false
  try {
    const paths = _paths(context.compileName, context.key)
    const meta = await _readJson(paths.meta, {})
    if (meta.fingerprint !== fingerprint || !Array.isArray(meta.outputs)) {
      return false
    }
    if (!meta.outputs.includes('output.pdf')) return false
    for (const path of meta.outputs) {
      await _linkOrCopy(
        Path.join(paths.outputs, path),
        Path.join(compileDir, path)
      )
    }
    Metrics.inc('root-doc-cache-compile', 1, { status: 'hit' })
    return true
  } catch (err) {
    logger.warn(
      { err, compileName: context.compileName },
      'root doc cache: failed to restore outputs, compiling instead'
    )
    return false
  }
}

/**
 * Forget the stored output files before running latexmk, so that a failed
 * compile can never be answered from the cache.
 */
export async function invalidateOutputs(context) {
  if (!context) return
  try {
    const paths = _paths(context.compileName, context.key)
    await fsPromises.rm(paths.meta, { force: true })
    await fsPromises.rm(paths.outputs, { recursive: true, force: true })
    Metrics.inc('root-doc-cache-compile', 1, { status: 'miss' })
  } catch (err) {
    await _dropAfterError(err, context.compileName, 'invalidate failed')
  }
}

/**
 * Keep the output files of a completed compile for a later unchanged compile.
 *
 * @param {object} context from activate()
 * @param {string} compileDir
 * @param {Array<{path: string}>} outputFiles files the compile generated
 * @param {string | null} fingerprint from computeFingerprint()
 * @param {(path: string) => boolean} isRegenerated true for files that are
 *   removed before the next compile (and thus need restoring)
 */
export async function saveOutputs(
  context,
  compileDir,
  outputFiles,
  fingerprint,
  isRegenerated
) {
  if (!context || !fingerprint) return
  try {
    const paths = _paths(context.compileName, context.key)
    await fsPromises.rm(paths.outputs, { recursive: true, force: true })
    const outputs = []
    for (const { path } of outputFiles || []) {
      if (!isRegenerated(path)) continue
      await _linkOrCopy(
        Path.join(compileDir, path),
        Path.join(paths.outputs, path)
      )
      outputs.push(path)
    }
    await _writeJson(paths.meta, {
      rootResourcePath: context.rootResourcePath,
      fingerprint,
      outputs,
      fileHashes: context.fileHashes || {},
    })
  } catch (err) {
    await _dropAfterError(err, context.compileName, 'save outputs failed')
  }
}

async function _dirSize(path) {
  let total = 0
  let entries
  try {
    entries = await fsPromises.readdir(path, { withFileTypes: true })
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 0
    throw err
  }
  for (const entry of entries) {
    const entryPath = Path.join(path, entry.name)
    if (entry.isDirectory()) {
      total += await _dirSize(entryPath)
    } else {
      try {
        total += (await fsPromises.lstat(entryPath)).size
      } catch (err) {
        if (err.code !== 'ENOENT') throw err
      }
    }
  }
  return total
}

/**
 * Update the size of the active entry and remove the least recently used
 * other entries above the configured limits (number of main documents and
 * total size per project/user). The active entry is never removed.
 */
export async function enforceLimits(context, compileDir) {
  if (!context) return
  const { maxEntries = 20, maxBytes = 1024 * 1024 * 1024 } = getSettings()
  try {
    const index = await _loadIndex(context.compileName)
    const paths = _paths(context.compileName, context.key)
    index.entries[context.key] = {
      ...index.entries[context.key],
      size: (await _dirSize(compileDir)) + (await _dirSize(paths.outputs)),
      lastUsed: Date.now(),
    }
    for (const [key, entry] of Object.entries(index.entries)) {
      if (key !== index.active && entry.size == null) {
        const other = _paths(context.compileName, key)
        entry.size =
          (await _dirSize(other.dir)) + (await _dirSize(other.outputs))
      }
    }
    const totalSize = () =>
      Object.values(index.entries).reduce((sum, e) => sum + (e.size || 0), 0)
    const candidates = Object.entries(index.entries)
      .filter(([key]) => key !== index.active)
      .sort(([, a], [, b]) => (a.lastUsed || 0) - (b.lastUsed || 0))
    for (const [key] of candidates) {
      if (
        Object.keys(index.entries).length <= maxEntries &&
        totalSize() <= maxBytes
      ) {
        break
      }
      await _removeEntry(context.compileName, key)
      delete index.entries[key]
      Metrics.inc('root-doc-cache-evict')
    }
    await _saveIndex(context.compileName, index)
  } catch (err) {
    await _dropAfterError(err, context.compileName, 'enforce limits failed')
  }
}

/**
 * Forget the active entry, e.g. after a compile was terminated and the
 * compile directory was removed.
 */
export async function dropActive(compileName) {
  if (!isEnabled()) return
  try {
    const index = await _loadIndex(compileName)
    if (!index.active) return
    await _removeEntry(compileName, index.active)
    delete index.entries[index.active]
    index.active = null
    await _saveIndex(compileName, index)
  } catch (err) {
    await _dropAfterError(err, compileName, 'drop active failed')
  }
}

/**
 * Remove the caches of projects/users that have not been used for longer
 * than maxCacheAgeMs, unless a compile is running for them.
 *
 * @param {number} maxCacheAgeMs
 * @param {(compileName: string) => boolean} isLocked
 */
export async function clearExpired(maxCacheAgeMs, isLocked) {
  try {
    await _clearExpired(maxCacheAgeMs, isLocked)
  } catch (err) {
    logger.warn({ err }, 'root doc cache: failed to clear expired caches')
  }
}

async function _clearExpired(maxCacheAgeMs, isLocked) {
  let names
  try {
    names = await fsPromises.readdir(getCacheRoot())
  } catch (err) {
    if (err.code === 'ENOENT') return
    throw err
  }
  const now = Date.now()
  for (const name of names) {
    if (isLocked(name)) continue
    let stats
    try {
      stats = await fsPromises.stat(Path.join(getCacheBase(name), INDEX_FILE))
    } catch (err) {
      try {
        stats = await fsPromises.stat(getCacheBase(name))
      } catch (err) {
        continue
      }
    }
    if (now - stats.mtimeMs > maxCacheAgeMs) {
      await clear(name)
    }
  }
}

export default {
  CACHE_DIR_NAME,
  isEnabled,
  getKey,
  activate,
  computeFingerprint,
  restoreOutputsIfUnchanged,
  invalidateOutputs,
  saveOutputs,
  enforceLimits,
  dropActive,
  clear,
  clearExpired,
}
