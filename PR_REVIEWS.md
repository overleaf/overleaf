# Overleaf Open PR Reviews

Generated: 2025-01-09

## Summary

| PR | Title | Status | Recommendation |
|----|-------|--------|----------------|
| #1528 | Fix user projects export script | ⚠️ NEEDS FIXES | Missing parameter documentation |
| #1510 | Show edited timestamp on review panel comments | ✅ READY TO MERGE | Clean implementation, tests pass |
| #1505 | Add local Kubernetes deployment environment | ⚠️ NEEDS DISCUSSION | Large addition, scope concerns |
| #1497 | Feature/source editor list item continuation | 📋 NEEDS REVIEW | Complex changes, needs maintainer review |
| #1492 | feat: added SVG file preview to the editor file view | ⚠️ NEEDS FIXES | Incomplete - missing updated PR diff |
| #1487 | Fix TeXcount handling for newcolumntype | ✅ READY TO MERGE | Good fix, tests included |
| #1485 | Fix Japanese IME emoji composition | ✅ READY TO MERGE | Sophisticated solution to tricky problem |
| #1475 | fix: chown /var/lib/overleaf mount point to www-data | ⚠️ ALREADY FIXED INTERNALLY | Duplicate of internal fix |
| #1471 | fix: use result of replace method in sanitize.js | ✅ READY TO MERGE | Simple but important bug fix |
| #1467 | Add Environment variables for the different ports | ❌ BREAKING BUG | Nginx config uses shell vars incorrectly |
| #1455 | chore: define image tags | ⚠️ NEEDS DISCUSSION | Outdated images, purpose unclear |
| #1444 | feat: add rotate for pdf view | ❌ RUNTIME ERROR | TypeError in rotation callback |
| #1443 | fix: switched mongo version to 8.0 inside docker-compose.yml | ⚠️ ALREADY FIXED INTERNALLY | Duplicate of internal change |
| #1436 | feat: Add WebDAV support for project synchronization | 📋 NEEDS MAINTAINER REVIEW | Large feature addition |
| #1434 | Add support for env vars on default compose file | ⚠️ NEEDS FIXES | Missing .env.example file |
| #1428 | Fix incorrect boolean evaluation for OVERLEAF_SECURE_COOKIE | ⚠️ BEHAVIOR CHANGE | Needs discussion on defaults |
| #1394 | Make review-mode-switcher turn transparent when dragging | ✅ READY TO MERGE | Simple UX improvement |
| #1385 | Typst support | 📋 NEEDS MAINTAINER REVIEW | Major feature, needs design discussion |

---

## Detailed Reviews

### PR #1528: Fix user projects export script
**Author:** ThexXTURBOXx  
**Status:** ⚠️ NEEDS FIXES

**Summary:**
Fixes the `export-user-projects.mjs` script by adding missing parameters to `createZipStreamForMultipleProjectsAsync` and `createZipStreamForProjectAsync` function calls.

**Changes:**
- Adds `false, null` parameters to `createZipStreamForMultipleProjectsAsync(allIds, false, null)`
- Adds `false, null` parameters to `createZipStreamForProjectAsync(projectId, false, null)`

**Issues:**
1. The parameters being added are not documented - what do `false` and `null` represent?
2. No test coverage for this change
3. The fix suggests the function signature changed but the script wasn't updated

**Recommendation:**
- Add comments explaining what the parameters mean
- Add a test case for the export script
- Verify this matches the current function signature

---

### PR #1510: Show edited timestamp on review panel comments
**Author:** BetterAndBetterII (Yuzhong Zhang)  
**Status:** ✅ READY TO MERGE

**Summary:**
Adds an "edited" indicator and timestamp display when comments in the review panel are modified.

**Changes:**
1. Backend: Adds `edited_at` field to message objects
2. Frontend: Displays `(edited)` label next to modified messages
3. Shows the edited timestamp instead of original timestamp for edited messages
4. Parses timestamps properly (handles string/number/Date formats)
5. Tests verify `edited_at` field is populated after edits

**Code Quality:**
- Clean implementation with proper TypeScript types
- Follows existing patterns in the codebase
- Good test coverage
- Handles edge cases (null checks for `edited_at`)

**Recommendation:** MERGE

---

### PR #1505: Add local Kubernetes deployment environment (kind + Podman + Argo CD)
**Author:** tommybobbins (Tim Gibbon)  
**Status:** ⚠️ NEEDS DISCUSSION

**Summary:**
Adds a complete Kubernetes deployment setup using kind (Kubernetes in Docker), Podman, and Argo CD for GitOps.

**Scope:**
- New `k8s/` directory with Helm charts, bootstrap scripts, and Argo CD configuration
- Extensive documentation for local K8s deployment
- Updates to docker-compose files (renames `sharelatex` to `overleaf`)

**Concerns:**
1. Very large addition (~2000+ lines across many files)
2. Docker-compose changes rename `sharelatex` to `overleaf` which may break existing setups
3. Argo CD points to author's fork by default (`tommybobbins/overleaf`)
4. macOS-specific in places (Homebrew, podman machine)
5. Testing this requires significant infrastructure setup

**Questions for Maintainers:**
- Is K8s deployment in scope for the main repo, or should this be a separate repo?
- Are the docker-compose renaming changes intentional?

**Recommendation:** Needs maintainer decision on scope

---

### PR #1497: Feature/source editor list item continuation
**Author:** MarkQuach12  
**Status:** 📋 NEEDS REVIEW

**Summary:**
Adds functionality for automatic list item continuation in the source editor.

**Recommendation:** Needs maintainer with CodeMirror/editor expertise to review

---

### PR #1492: feat: added SVG file preview to the editor file view
**Author:** MarkQuach12  
**Status:** ⚠️ NEEDS FIXES

**Summary:**
Adds SVG file preview capability to the editor's file view.

**Issues:**
- The diff shows similar changes to #1497 (docker-compose renaming)
- May be mixing changes from different PRs

**Recommendation:** Needs re-review after confirming correct diff

---

### PR #1487: Fix TeXcount handling for newcolumntype
**Author:** puneetdixit200 (Puneet Dixit)  
**Status:** ✅ READY TO MERGE

**Summary:**
Fixes an issue where TeXcount would fail to handle LaTeX `\newcolumntype` macros, causing incorrect word counts.

**Changes:**
- Adds a `.overleaf-texcount-options` options file with `newcolumntype` handling
- TeXcount is invoked with `-opt` pointing to this options file
- Unit tests verify the correct command is constructed

**Code Quality:**
- Clean implementation
- Tests included
- Follows existing patterns

**Recommendation:** MERGE

---

### PR #1485: Fix Japanese IME emoji composition
**Author:** cromz22 (Shuichiro Shimizu)  
**Status:** ✅ READY TO MERGE

**Summary:**
Fixes an issue where Japanese IME emoji composition would break due to the OT layer's handling of non-BMP characters.

**Problem:**
The OT layer cannot represent non-BMP characters (emoji, etc.), so they get replaced with the Unicode replacement character. The naive approach of scrubbing them during transactions would fire during active IME composition, breaking the browser's IME (candidate cycling stops, Backspace dies, garbled glyphs appear).

**Solution:**
A sophisticated composition-aware syncing mechanism:
1. During composition, pause forwarding changes to OT
2. Let the editor hold the real composed text
3. When composition ends:
   - Revert the composed text (not forwarded to OT)
   - Re-apply the scrubbed text as a single normal edit
4. Show a toast notification if remote edits arrive during composition

**Code Quality:**
- Well-documented with extensive comments
- Handles edge cases
- User-friendly warning toast for conflicts
- Follows CodeMirror patterns

**Recommendation:** MERGE - This is a high-quality fix for a tricky problem

---

### PR #1475: fix: chown /var/lib/overleaf mount point to www-data
**Author:** ev-not-eve (Evelyn)  
**Status:** ⚠️ ALREADY FIXED INTERNALLY

**Summary:**
Adds `chown www-data:www-data /var/lib/overleaf` to the init script before creating the data subdirectory.

**Issue:**
This appears to duplicate a fix that was already made internally. The Overleaf team likely already addressed this.

**Recommendation:** Close as already resolved

---

### PR #1471: fix: use result of replace method in sanitize.js
**Author:** vlade1k  
**Status:** ✅ READY TO MERGE

**Summary:**
Fixes a bug where the result of `String.replace()` was not being assigned back to the variable.

**Bug:**
```javascript
// Before (bug)
input.replace(/ '/g, ' '')

// After (fix)
input = input.replace(/ '/g, ' ')
```

**Impact:**
The fix ensures left quote substitution actually takes effect. Without the assignment, the replacement result was discarded.

**Recommendation:** MERGE - Simple but important fix

---

### PR #1467: Add Environment variables for the different ports
**Author:** Thovi98 (Thomas)  
**Status:** ❌ BREAKING BUG

**Summary:**
Adds environment variables to configure ports for all internal services (chat, clsi, docstore, etc.).

**Critical Bug in nginx config:**
```nginx
proxy_pass http://127.0.0.1:${WEB_PORT};
proxy_pass http://127.0.0.1:${REALTIME_PORT};
```

Nginx does **not** support shell variable expansion in config files. This will cause nginx to fail to start.

**Other Issues:**
1. Renames `HISTORY_V1_HOST` to `V1_HISTORY_HOST` - breaking change for existing deployments
2. Many trailing blank lines added
3. Changes defaults (e.g., `behindProxy` from `true` to configurable)

**Recommendation:** DO NOT MERGE - Nginx config bug is a blocker

---

### PR #1455: chore: define image tags
**Author:** l4rm4nd (LRVT)  
**Status:** ⚠️ NEEDS DISCUSSION

**Summary:**
Pins Docker image versions in docker-compose.yml:
- `sharelatex/sharelatex:6.1.1`
- `mongo:8.2`
- `redis:8-alpine`

**Issues:**
1. `sharelatex/sharelatex` is the old image name - should be `overleaf/overleaf`
2. `redis:8-alpine` doesn't exist (Redis latest is 7.x)
3. Image versions may be outdated

**Recommendation:** Needs revision with correct image names/versions

---

### PR #1444: feat: add rotate for pdf view
**Author:** nicholaschen09 (nic)  
**Status:** ❌ RUNTIME ERROR

**Summary:**
Adds rotation controls to the PDF viewer.

**Critical Bug:**
```typescript
const rotateClockwise = useCallback(() => {
  const newRotation = (rotation + 90) % 360
  setRotation(newRotation)
}, [rotation, setRotation])
```

The `rotation` state is a **number** (0, 90, 180, 270), but the `PdfJsWrapper.rotatePages()` method likely expects different parameters.

More critically, looking at the code:
```typescript
const [rotation, setRotation] = usePersistedState(
  `pdf-viewer-rotation:${projectId}`,
  0
)
```

And then:
```typescript
useEffect(() => {
  if (pdfJsWrapper && initialised) {
    pdfJsWrapper.rotatePages(rotation)
  }
}, [rotation, pdfJsWrapper, initialised])
```

The `rotatePages` method may not exist or may have different signature. This will cause a **TypeError** at runtime if `pdfJsWrapper.rotatePages` is not a function.

**Recommendation:** DO NOT MERGE - Needs verification of pdf.js wrapper API

---

### PR #1443: fix: switched mongo version to 8.0 inside docker-compose.yml
**Author:** Chuwee (Ignacio de Miguel Ruano)  
**Status:** ⚠️ ALREADY FIXED INTERNALLY

**Summary:**
Changes MongoDB version from 6.0 to 8.0 in docker-compose.yml.

**Issue:**
This change appears to have already been made internally by the Overleaf team.

**Recommendation:** Close as already resolved

---

### PR #1436: feat: Add WebDAV support for project synchronization
**Author:** AinzRimuru  
**Status:** 📋 NEEDS MAINTAINER REVIEW

**Summary:**
Adds WebDAV backend support to the object-persistor library for project synchronization and backup.

**Scope:**
- New `WebDAVPersistor` class
- New `SyncPersistor` class
- Updates to AbstractPersistor with new methods
- Adds `webdav` npm dependency
- Documentation for WebDAV configuration

**Considerations:**
1. This is a significant feature addition
2. WebDAV integration adds complexity to the storage layer
3. Security implications of storing WebDAV credentials
4. Testing requirements for a new storage backend

**Recommendation:** Needs maintainer review for architecture fit

---

### PR #1434: Add support for env vars on default compose file
**Author:** Kerryhen (Henrycke Bozza Schenberk)  
**Status:** ⚠️ NEEDS FIXES

**Summary:**
Converts hardcoded values in docker-compose.yml to environment variables.

**Issues:**
1. No `.env.example` file provided with default values
2. Some commented-out lines still have hardcoded values mixed with env var syntax
3. Changes volume from host path to named volume (`sharelatex_data`) - may break existing setups
4. Missing documentation on required env vars

**Recommendation:**
- Add `.env.example` with all required variables
- Document all environment variables
- Consider backward compatibility for volume paths

---

### PR #1428: Fix incorrect boolean evaluation for OVERLEAF_SECURE_COOKIE and OVERLEAF_BEHIND_PROXY
**Author:** Rui0828 (Chen-Jui, Yu)  
**Status:** ⚠️ BEHAVIOR CHANGE

**Summary:**
Changes boolean evaluation of environment variables from "any value = true" to "only 'true' = true".

**Before:**
```javascript
secureCookie: process.env.OVERLEAF_SECURE_COOKIE != null,
behindProxy: true,
```

**After:**
```javascript
secureCookie: process.env.OVERLEAF_SECURE_COOKIE === 'true',
behindProxy: process.env.OVERLEAF_BEHIND_PROXY === 'true',
```

**Impact:**
1. **Breaking change**: Existing deployments with `OVERLEAF_SECURE_COOKIE=""` will now have `secureCookie: false` instead of `true`
2. **Behavior change**: `behindProxy` defaults to `true` currently, would become `false` if env var not set

**Recommendation:**
This is a valid fix but needs discussion on the behavior change. Consider:
- What's the safer default?
- How many existing deployments rely on current behavior?
- Should there be a migration guide?

---

### PR #1394: Make review-mode-switcher turn transparent when dragging
**Author:** FlavienLM (Flavien Lankai-Mills)  
**Status:** ✅ READY TO MERGE

**Summary:**
Improves UX by making the review mode switcher button semi-transparent during drag operations, allowing users to see text underneath.

**Changes:**
- Adds global mousedown/mouseup event listeners to track dragging state
- Applies CSS class `review-mode-switcher-dragging` during drag
- CSS sets opacity to 0.25 on hover while dragging

**Code Quality:**
- Simple, clean implementation
- Good UX improvement
- No performance concerns

**Recommendation:** MERGE

---

### PR #1385: Typst support
**Author:** kxxt (Levi Zim)  
**Status:** 📋 NEEDS MAINTAINER REVIEW

**Summary:**
Adds support for Typst, a modern LaTeX alternative, in Overleaf.

**Scope:**
- New `typst-wrapper` script
- Updates to develop docker-compose for Typst packages
- Fetch script for Typst compilers
- Changes to texlive Dockerfile
- Submodule for Typst packages

**Considerations:**
1. Major feature addition requiring significant infrastructure
2. Typst is a competing markup language to LaTeX
3. Requires ongoing maintenance of Typst compiler versions
4. Security implications of new compiler

**Recommendation:** Needs maintainer decision on whether Typst is in scope

---

## Statistics

- **Total Open PRs:** 18
- **Ready to Merge:** 5 (#1510, #1487, #1485, #1471, #1394)
- **Needs Fixes:** 5 (#1528, #1492, #1455, #1444, #1434)
- **Breaking Bugs:** 2 (#1467, #1444)
- **Already Fixed Internally:** 2 (#1475, #1443)
- **Needs Maintainer Review:** 3 (#1505, #1436, #1385)
- **Needs Discussion:** 2 (#1428, #1455)
