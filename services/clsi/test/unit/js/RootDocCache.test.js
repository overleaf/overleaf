import { vi, expect, describe, beforeEach, afterEach, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import Path from 'node:path'
import sinon from 'sinon'

const MODULE_PATH = Path.join(
  import.meta.dirname,
  '../../../app/js/RootDocCache'
)

const COMPILE_NAME = 'project-id-123-user-id-456'

async function exists(path) {
  try {
    await fs.lstat(path)
    return true
  } catch {
    return false
  }
}

async function writeFiles(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    await fs.mkdir(Path.dirname(Path.join(dir, path)), { recursive: true })
    await fs.writeFile(Path.join(dir, path), content)
  }
}

describe('RootDocCache', () => {
  beforeEach(async ctx => {
    ctx.tmp = await fs.mkdtemp(Path.join(os.tmpdir(), 'root-doc-cache-'))
    ctx.compilesDir = Path.join(ctx.tmp, 'compiles')
    ctx.compileDir = Path.join(ctx.compilesDir, COMPILE_NAME)
    ctx.cacheBase = Path.join(ctx.compilesDir, '.root-doc-cache', COMPILE_NAME)
    await fs.mkdir(ctx.compilesDir, { recursive: true })
    ctx.texliveMarker = Path.join(ctx.tmp, 'texlive.tlpdb')
    await fs.writeFile(ctx.texliveMarker, 'v1')

    ctx.Settings = {
      path: { compilesDir: ctx.compilesDir },
      rootDocCache: {
        enabled: true,
        maxEntries: 20,
        maxBytes: 1024 * 1024 * 1024,
        texliveMarkerFile: ctx.texliveMarker,
      },
    }
    vi.doMock('@overleaf/settings', () => ({ default: ctx.Settings }))
    ctx.logger = {
      debug: sinon.stub(),
      info: sinon.stub(),
      warn: sinon.stub(),
      error: sinon.stub(),
    }
    vi.doMock('@overleaf/logger', () => ({ default: ctx.logger }))
    ctx.Metrics = { inc: sinon.stub() }
    vi.doMock('@overleaf/metrics', () => ({ default: ctx.Metrics }))

    ctx.RootDocCache = (await import(MODULE_PATH)).default

    ctx.request = (rootResourcePath, extra = {}) => ({
      rootResourcePath,
      compiler: 'pdflatex',
      imageName: 'texlive-full:2026.1',
      draft: false,
      stopOnFirstError: false,
      check: 'silent',
      ...extra,
    })

    // simulate the resource sync of the CLSI for the current compile dir
    ctx.sync = async files => {
      await fs.mkdir(ctx.compileDir, { recursive: true })
      await writeFiles(ctx.compileDir, files)
      return Object.keys(files).map(path => ({ path }))
    }

    // simulate a compile: run the cache steps like CompileManager.doCompile
    ctx.compile = async (rootResourcePath, files, extra = {}) => {
      const request = ctx.request(rootResourcePath, extra)
      const context = await ctx.RootDocCache.activate(
        COMPILE_NAME,
        ctx.compileDir,
        request
      )
      // the sync removes regenerated output files before each compile
      for (const name of ['output.pdf', 'output.log', 'output.synctex.gz']) {
        await fs.rm(Path.join(ctx.compileDir, name), { force: true })
      }
      const resourceList = await ctx.sync(files)
      const fingerprint = await ctx.RootDocCache.computeFingerprint(
        context,
        ctx.compileDir,
        resourceList,
        request
      )
      const hit = await ctx.RootDocCache.restoreOutputsIfUnchanged(
        context,
        ctx.compileDir,
        fingerprint,
        request
      )
      if (!hit) {
        await ctx.RootDocCache.invalidateOutputs(context)
        // "latexmk"
        await writeFiles(ctx.compileDir, {
          'output.pdf': `PDF of ${rootResourcePath}`,
          'output.log': `log of ${rootResourcePath}`,
          'output.aux': `aux of ${rootResourcePath}`,
        })
        await ctx.RootDocCache.saveOutputs(
          context,
          ctx.compileDir,
          [
            { path: 'output.pdf' },
            { path: 'output.log' },
            { path: 'output.aux' },
          ],
          fingerprint,
          path => path !== 'output.aux'
        )
      }
      await ctx.RootDocCache.enforceLimits(context, ctx.compileDir)
      return { context, hit }
    }

    ctx.files = {
      'setup.tex': '\\usepackage{joyride}',
      'joyride.sty': '% style',
      'heft1.tex': '\\input{setup} Heft 1',
      'heft2.tex': '\\input{setup} Heft 2',
    }
  })

  afterEach(async ctx => {
    await fs.rm(ctx.tmp, { recursive: true, force: true })
  })

  describe('when disabled', () => {
    it('does nothing', async ctx => {
      ctx.Settings.rootDocCache.enabled = false
      const context = await ctx.RootDocCache.activate(
        COMPILE_NAME,
        ctx.compileDir,
        ctx.request('heft1.tex')
      )
      expect(context).toBe(null)
      expect(await exists(ctx.cacheBase)).toBe(false)
    })
  })

  it('is not used for compiles from history', async ctx => {
    const context = await ctx.RootDocCache.activate(
      COMPILE_NAME,
      ctx.compileDir,
      ctx.request('heft1.tex', { isCompileFromHistory: true })
    )
    expect(context).toBe(null)
  })

  it('compiles the first time and answers an unchanged compile from the cache', async ctx => {
    const first = await ctx.compile('heft1.tex', ctx.files)
    expect(first.hit).toBe(false)

    const second = await ctx.compile('heft1.tex', ctx.files)
    expect(second.hit).toBe(true)
    expect(
      await fs.readFile(Path.join(ctx.compileDir, 'output.pdf'), 'utf8')
    ).toBe('PDF of heft1.tex')
  })

  it('keeps a separate compile dir per main document', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    await ctx.compile('heft2.tex', ctx.files)
    expect(
      await fs.readFile(Path.join(ctx.compileDir, 'output.aux'), 'utf8')
    ).toBe('aux of heft2.tex')

    // switching back restores the compile dir with the aux files of heft1
    const context = await ctx.RootDocCache.activate(
      COMPILE_NAME,
      ctx.compileDir,
      ctx.request('heft1.tex')
    )
    expect(context.switched).toBe(true)
    expect(
      await fs.readFile(Path.join(ctx.compileDir, 'output.aux'), 'utf8')
    ).toBe('aux of heft1.tex')
  })

  it('answers the switch back to an unchanged main document from the cache', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    await ctx.compile('heft2.tex', ctx.files)
    const back = await ctx.compile('heft1.tex', ctx.files)
    expect(back.hit).toBe(true)
    expect(
      await fs.readFile(Path.join(ctx.compileDir, 'output.pdf'), 'utf8')
    ).toBe('PDF of heft1.tex')
  })

  it('forces a full sync after restoring a compile dir', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    await fs.writeFile(Path.join(ctx.compileDir, '.project-sync-state'), 'x')
    await ctx.compile('heft2.tex', ctx.files)
    await fs.writeFile(Path.join(ctx.compileDir, '.project-sync-state'), 'y')
    await ctx.RootDocCache.activate(
      COMPILE_NAME,
      ctx.compileDir,
      ctx.request('heft1.tex')
    )
    expect(await exists(Path.join(ctx.compileDir, '.project-sync-state'))).toBe(
      false
    )
  })

  describe('recompiles when an input changed', () => {
    beforeEach(async ctx => {
      await ctx.compile('heft1.tex', ctx.files)
    })

    it('the main document', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', {
        ...ctx.files,
        'heft1.tex': '\\input{setup} Heft 1, revised',
      })
      expect(hit).toBe(false)
    })

    it('a shared file such as the style file', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', {
        ...ctx.files,
        'joyride.sty': '% style, revised',
      })
      expect(hit).toBe(false)
    })

    it('a new file', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', {
        ...ctx.files,
        'images/logo.png': 'png',
      })
      expect(hit).toBe(false)
    })

    it('the compiler', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', ctx.files, {
        compiler: 'xelatex',
      })
      expect(hit).toBe(false)
    })

    it('the TeX Live image', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', ctx.files, {
        imageName: 'texlive-full:2027.1',
      })
      expect(hit).toBe(false)
    })

    it('the TeX Live installation', async ctx => {
      await fs.writeFile(ctx.texliveMarker, 'v2, after tlmgr update')
      const { hit } = await ctx.compile('heft1.tex', ctx.files)
      expect(hit).toBe(false)
    })

    it('draft mode', async ctx => {
      const { hit } = await ctx.compile('heft1.tex', ctx.files, {
        draft: true,
      })
      expect(hit).toBe(false)
    })
  })

  it('does not use the cache for validation requests', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    const { hit } = await ctx.compile('heft1.tex', ctx.files, {
      check: 'validate',
    })
    expect(hit).toBe(false)
  })

  it('does not answer from the cache after a compile failed', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    const request = ctx.request('heft1.tex')
    const context = await ctx.RootDocCache.activate(
      COMPILE_NAME,
      ctx.compileDir,
      request
    )
    // a changed file starts a compile that fails without saving outputs
    const resourceList = await ctx.sync({ ...ctx.files, 'heft1.tex': 'oops' })
    await ctx.RootDocCache.computeFingerprint(
      context,
      ctx.compileDir,
      resourceList,
      request
    )
    await ctx.RootDocCache.invalidateOutputs(context)

    // reverting the change must compile again
    const { hit } = await ctx.compile('heft1.tex', ctx.files)
    expect(hit).toBe(false)
  })

  describe('limits', () => {
    it('keeps at most maxEntries main documents, removing the least recently used', async ctx => {
      ctx.Settings.rootDocCache.maxEntries = 2
      await ctx.compile('heft1.tex', ctx.files)
      await ctx.compile('heft2.tex', ctx.files)
      await ctx.compile('heft1.tex', ctx.files)
      await ctx.compile('heft3.tex', { ...ctx.files, 'heft3.tex': 'Heft 3' })

      const index = JSON.parse(
        await fs.readFile(Path.join(ctx.cacheBase, 'index.json'), 'utf8')
      )
      const roots = Object.values(index.entries).map(e => e.rootResourcePath)
      expect(roots.sort()).toEqual(['heft1.tex', 'heft3.tex'])
      const key2 = ctx.RootDocCache.getKey('heft2.tex')
      expect(await exists(Path.join(ctx.cacheBase, 'dirs', key2))).toBe(false)
      expect(await exists(Path.join(ctx.cacheBase, 'outputs', key2))).toBe(
        false
      )
    })

    it('removes other main documents above maxBytes but keeps the active one', async ctx => {
      ctx.Settings.rootDocCache.maxBytes = 1
      await ctx.compile('heft1.tex', ctx.files)
      await ctx.compile('heft2.tex', ctx.files)

      const index = JSON.parse(
        await fs.readFile(Path.join(ctx.cacheBase, 'index.json'), 'utf8')
      )
      expect(Object.keys(index.entries)).toEqual([
        ctx.RootDocCache.getKey('heft2.tex'),
      ])
      expect(await exists(ctx.compileDir)).toBe(true)
    })
  })

  describe('dropActive', () => {
    it('forgets the active main document', async ctx => {
      await ctx.compile('heft1.tex', ctx.files)
      await ctx.RootDocCache.dropActive(COMPILE_NAME)
      const index = JSON.parse(
        await fs.readFile(Path.join(ctx.cacheBase, 'index.json'), 'utf8')
      )
      expect(index.active).toBe(null)
      expect(index.entries).toEqual({})
    })
  })

  describe('clear', () => {
    it('removes the cache of a project/user', async ctx => {
      await ctx.compile('heft1.tex', ctx.files)
      await ctx.compile('heft2.tex', ctx.files)
      await ctx.RootDocCache.clear(COMPILE_NAME)
      expect(await exists(ctx.cacheBase)).toBe(false)
    })
  })

  describe('clearExpired', () => {
    beforeEach(async ctx => {
      await ctx.compile('heft1.tex', ctx.files)
      const old = new Date(Date.now() - 10 * 60 * 1000)
      await fs.utimes(Path.join(ctx.cacheBase, 'index.json'), old, old)
    })

    it('removes caches older than the maximum age', async ctx => {
      await ctx.RootDocCache.clearExpired(60 * 1000, () => false)
      expect(await exists(ctx.cacheBase)).toBe(false)
    })

    it('keeps recent caches', async ctx => {
      await ctx.RootDocCache.clearExpired(60 * 60 * 1000, () => false)
      expect(await exists(ctx.cacheBase)).toBe(true)
    })

    it('keeps caches of running compiles', async ctx => {
      await ctx.RootDocCache.clearExpired(60 * 1000, () => true)
      expect(await exists(ctx.cacheBase)).toBe(true)
    })
  })

  it('drops the cache instead of failing when the index is corrupt', async ctx => {
    await ctx.compile('heft1.tex', ctx.files)
    await fs.writeFile(Path.join(ctx.cacheBase, 'index.json'), '{not json')
    // the corrupt index is treated as empty: the existing compile dir is
    // adopted and the stored outputs of heft1 are still valid
    const { hit } = await ctx.compile('heft1.tex', ctx.files)
    expect(hit).toBe(true)
  })
})
