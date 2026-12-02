import {createHash, randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, open, rename, unlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {APP_VERSION, PUBLIC_RELEASE_VERSION} from './app-version.mjs';
import {isIsolatedTestProcess} from './test-storage-scope.mjs';

export const DEFAULT_OTA_REPO = 'maxedouttech/toughship';
const MAX_INSTALLER_BYTES = 512 * 1024 * 1024;
const MAX_SIDECAR_BYTES = 64 * 1024;
const MAX_REDIRECTS = 5;
const TRUSTED_DOWNLOAD_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

export class OtaError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.name = 'OtaError';
    this.code = code;
    this.status = status;
  }
}

export function normalizeRepo(repo = DEFAULT_OTA_REPO) {
  const clean = String(repo || DEFAULT_OTA_REPO).trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new OtaError('OTA_REPO_INVALID', 'Configured GitHub repository is invalid.', 400);
  }
  return clean;
}

export function parseSemver(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(trimmed);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) return null;
  const prerelease = match[4] ? match[4].split('.') : [];
  return {
    major,
    minor,
    patch,
    prerelease,
    raw: trimmed,
    normalized: `${major}.${minor}.${patch}${prerelease.length ? '-' + prerelease.join('.') : ''}`,
  };
}

export function compareSemver(a, b) {
  const pa = typeof a === 'string' ? parseSemver(a) : a;
  const pb = typeof b === 'string' ? parseSemver(b) : b;
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else if (ai !== bi) {
      return ai > bi ? 1 : -1;
    }
  }
  return 0;
}

export function isNewerPublicRelease(candidateTag, currentPublicVersion = PUBLIC_RELEASE_VERSION) {
  const candidate = parseSemver(candidateTag);
  const current = parseSemver(currentPublicVersion);
  if (!candidate || !current) return false;
  return compareSemver(candidate, current) > 0;
}

export function isTrustedGitHubUrl(rawUrl, repo = DEFAULT_OTA_REPO) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  const cleanRepo = normalizeRepo(repo).toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  if (host === 'api.github.com') {
    return pathname.startsWith(`/repos/${cleanRepo}/`);
  }
  if (host === 'github.com') {
    return pathname.startsWith(`/${cleanRepo}/`);
  }
  return TRUSTED_DOWNLOAD_HOSTS.has(host);
}

export function parseSha256Sidecar(text, expectedFilename = '') {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return null;
  const lines = clean.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const expectedBase = expectedFilename ? path.basename(expectedFilename).toLowerCase() : '';
  for (const line of lines) {
    const match = /^([a-f0-9]{64})(?:\s+\*?(.+))?$/i.exec(line);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const listedName = match[2] ? path.basename(match[2].trim()).toLowerCase() : '';
    if (!expectedBase || !listedName || listedName === expectedBase) {
      return hash;
    }
  }
  return null;
}

function parseGitHubDigest(digest) {
  if (typeof digest !== 'string') return null;
  const match = /^sha256:([a-f0-9]{64})$/i.exec(digest.trim());
  return match ? match[1].toLowerCase() : null;
}

function safeAssetName(name) {
  const base = path.basename(String(name || '').trim());
  if (!base || !/^[A-Za-z0-9._-]+$/.test(base) || base.startsWith('.')) return null;
  return base;
}

export function selectReleaseAssets(releaseJson, repo = DEFAULT_OTA_REPO) {
  const assets = Array.isArray(releaseJson?.assets) ? releaseJson.assets : [];
  const normalized = [];
  for (const asset of assets) {
    const name = safeAssetName(asset?.name);
    const url = typeof asset?.browser_download_url === 'string' ? asset.browser_download_url : '';
    const size = Number(asset?.size || 0);
    if (!name || !isTrustedGitHubUrl(url, repo)) continue;
    normalized.push({
      name,
      url,
      size: Number.isFinite(size) && size >= 0 ? size : 0,
      digestSha256: parseGitHubDigest(asset?.digest),
    });
  }

  const pickByExt = (ext, preferredPrefix) => {
    const matches = normalized.filter(item => item.name.toLowerCase().endsWith(ext));
    return matches.find(item => item.name.toLowerCase().startsWith(preferredPrefix)) || matches[0] || null;
  };

  const installer = pickByExt('.exe', 'toughship-setup-');
  const installerSha256 = installer
    ? normalized.find(item => item.name.toLowerCase() === `${installer.name.toLowerCase()}.sha256`) || null
    : null;
  const portable = pickByExt('.zip', 'toughship-windows-');
  const portableSha256 = portable
    ? normalized.find(item => item.name.toLowerCase() === `${portable.name.toLowerCase()}.sha256`) || null
    : null;

  return {installer, installerSha256, portable, portableSha256};
}

export function detectInstallMode(appRoot) {
  if (!appRoot) return 'portable';
  try {
    return existsSync(path.join(appRoot, 'unins000.exe')) ? 'installed' : 'portable';
  } catch {
    return 'portable';
  }
}

async function fetchTrusted(url, fetchImpl, {repo, headers = {}, timeoutMs = 20000} = {}) {
  let currentUrl = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isTrustedGitHubUrl(currentUrl, repo)) {
      throw new OtaError('OTA_UNTRUSTED_URL', 'Blocked an untrusted download host during update check.', 502);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    let response;
    try {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new OtaError('OTA_TIMEOUT', 'GitHub did not respond in time. Check your internet connection and try again.', 504);
      }
      throw new OtaError('OTA_NETWORK_ERROR', 'Could not reach GitHub Releases. Check your internet connection and try again.', 503);
    } finally {
      clearTimeout(timer);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers?.get?.('location');
      if (!location) {
        throw new OtaError('OTA_BAD_REDIRECT', 'GitHub returned an incomplete download redirect.', 502);
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return response;
  }
  throw new OtaError('OTA_TOO_MANY_REDIRECTS', 'Too many redirects while downloading update.', 502);
}

function summarizeReleaseNotes(body) {
  if (typeof body !== 'string') return '';
  return body.replace(/\r\n/g, '\n').trim().slice(0, 4000);
}

function defaultInstallLauncher(installerPath) {
  if (process.platform !== 'win32') {
    throw new OtaError('OTA_WINDOWS_ONLY', 'One-click installer updates are available on Windows.', 400);
  }
  const child = spawn(installerPath, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/LAUNCHAFTER'], {
    detached: true,
    windowsHide: false,
    stdio: 'ignore',
  });
  child.unref();
  return {pid: child.pid || null};
}

export function createGitHubOtaUpdater({
  repo = process.env.SHIPSIMPLE_OTA_REPO || DEFAULT_OTA_REPO,
  publicVersion = PUBLIC_RELEASE_VERSION,
  appVersion = APP_VERSION,
  appRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url))),
  downloadDir = path.join(os.tmpdir(), 'ToughShip-Updates'),
  fetchImpl = globalThis.fetch,
  enabled = !isIsolatedTestProcess(),
  cacheTtlMs = 30 * 60 * 1000,
  installLauncher = defaultInstallLauncher,
  onBeforeInstall = null,
  now = Date.now,
} = {}) {
  const cleanRepo = normalizeRepo(repo);
  const releasesPageUrl = `https://github.com/${cleanRepo}/releases`;
  const latestApiUrl = `https://api.github.com/repos/${cleanRepo}/releases/latest`;
  const userAgent = `ToughShip/${publicVersion}`;

  let state = 'idle';
  let latest = null;
  let lastCheckedAt = null;
  let lastError = null;
  let progress = {downloadedBytes: 0, totalBytes: 0, percent: 0};
  let checkPromise = null;
  let installPromise = null;
  let downloadedFilePath = null;

  function installMode() {
    return detectInstallMode(appRoot);
  }

  function isBusy() {
    return state === 'downloading' || state === 'verifying' || state === 'installing';
  }

  function status() {
    const mode = installMode();
    const hasVerifiedInstaller = Boolean(
      latest?.installer?.url && (latest?.installerSha256?.url || latest?.installer?.digestSha256)
    );
    return {
      enabled: Boolean(enabled),
      repo: cleanRepo,
      releasesUrl: releasesPageUrl,
      currentVersion: publicVersion,
      currentTag: `v${publicVersion}`,
      appBuildVersion: appVersion,
      installMode: mode,
      state,
      busy: isBusy(),
      updateAvailable: Boolean(latest?.isNewer),
      canOneClickInstall: Boolean(enabled && latest?.isNewer && hasVerifiedInstaller && process.platform === 'win32'),
      lastCheckedAt,
      error: lastError,
      progress: {...progress},
      latest: latest ? {
        tag: latest.tag,
        version: latest.version,
        name: latest.name,
        publishedAt: latest.publishedAt,
        htmlUrl: latest.htmlUrl,
        notes: latest.notes,
        installerName: latest.installer?.name || null,
        installerSize: latest.installer?.size || 0,
        checksumAvailable: Boolean(latest.installerSha256?.url || latest.installer?.digestSha256),
        portableName: latest.portable?.name || null,
        portableSize: latest.portable?.size || 0,
      } : null,
      downloadedFilename: downloadedFilePath ? path.basename(downloadedFilePath) : null,
    };
  }

  async function check({force = false} = {}) {
    if (!enabled) {
      return status();
    }
    if (isBusy()) {
      return status();
    }
    if (!force && lastCheckedAt !== null && (now() - lastCheckedAt) < cacheTtlMs && latest) {
      return status();
    }
    if (checkPromise) {
      return checkPromise;
    }

    state = 'checking';
    lastError = null;
    checkPromise = (async () => {
      try {
        const res = await fetchTrusted(latestApiUrl, fetchImpl, {
          repo: cleanRepo,
          headers: {
            'Accept': 'application/vnd.github+json',
            'User-Agent': userAgent,
            'X-GitHub-Api-Version': '2022-11-28',
          },
          timeoutMs: 12000,
        });

        if (res.status === 404) {
          lastCheckedAt = now();
          latest = null;
          state = 'up-to-date';
          return status();
        }
        if (res.status === 403 || res.status === 429) {
          throw new OtaError('OTA_RATE_LIMITED', 'GitHub update check rate limit reached. Wait a few minutes or open the GitHub Releases page.', 429);
        }
        if (!res.ok) {
          throw new OtaError('OTA_GITHUB_ERROR', `GitHub Releases returned HTTP ${res.status}. Try again shortly.`, 502);
        }

        const payload = await res.json();
        const tag = typeof payload?.tag_name === 'string' ? payload.tag_name.trim() : '';
        const parsed = parseSemver(tag);
        if (!parsed) {
          throw new OtaError('OTA_TAG_INVALID', 'The latest GitHub release tag is not a valid version number.', 502);
        }

        const assets = selectReleaseAssets(payload, cleanRepo);
        const htmlUrl = isTrustedGitHubUrl(payload?.html_url, cleanRepo) ? payload.html_url : releasesPageUrl;
        const newer = isNewerPublicRelease(tag, publicVersion);

        latest = {
          tag,
          version: parsed.normalized,
          name: typeof payload?.name === 'string' && payload.name.trim() ? payload.name.trim() : `ToughShip ${tag}`,
          publishedAt: typeof payload?.published_at === 'string' ? payload.published_at : null,
          htmlUrl,
          notes: summarizeReleaseNotes(payload?.body),
          isNewer: newer,
          installer: assets.installer,
          installerSha256: assets.installerSha256,
          portable: assets.portable,
          portableSha256: assets.portableSha256,
        };
        lastCheckedAt = now();
        state = newer ? 'available' : 'up-to-date';
        return status();
      } catch (error) {
        lastError = error instanceof OtaError ? error.message : 'Could not check GitHub Releases for updates.';
        state = 'error';
        throw error instanceof OtaError ? error : new OtaError('OTA_CHECK_FAILED', lastError, 503);
      } finally {
        checkPromise = null;
      }
    })();

    return checkPromise;
  }

  function checkBackground() {
    if (!enabled || state !== 'idle' || checkPromise || isBusy()) return;
    if (lastCheckedAt !== null && (now() - lastCheckedAt) < cacheTtlMs) return;
    check({force: false}).catch(() => {});
  }

  async function resolveExpectedSha256(release) {
    let sidecarHash = null;
    if (release.installerSha256?.url) {
      const shaRes = await fetchTrusted(release.installerSha256.url, fetchImpl, {
        repo: cleanRepo,
        headers: {'User-Agent': userAgent},
        timeoutMs: 15000,
      });
      if (!shaRes.ok) {
        throw new OtaError('OTA_CHECKSUM_DOWNLOAD_FAILED', 'Could not download the release SHA-256 verification file from GitHub.', 502);
      }
      const text = await shaRes.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_SIDECAR_BYTES) {
        throw new OtaError('OTA_CHECKSUM_INVALID', 'The release SHA-256 verification file is invalid.', 502);
      }
      sidecarHash = parseSha256Sidecar(text, release.installer.name);
      if (!sidecarHash) {
        throw new OtaError('OTA_CHECKSUM_INVALID', 'The release SHA-256 verification file could not be verified.', 502);
      }
    }

    const digestHash = release.installer.digestSha256 || null;
    if (sidecarHash && digestHash && sidecarHash !== digestHash) {
      throw new OtaError('OTA_CHECKSUM_MISMATCH', 'The release checksum sidecar did not match GitHub’s file digest. Update cancelled for safety.', 502);
    }

    const expected = sidecarHash || digestHash;
    if (!expected) {
      throw new OtaError('OTA_CHECKSUM_MISSING', 'This release does not include a SHA-256 checksum file. Download it manually from GitHub Releases.', 409);
    }
    return expected;
  }

  async function downloadVerifiedInstaller(release) {
    if (!release?.installer?.url) {
      throw new OtaError('OTA_INSTALLER_MISSING', 'This GitHub release does not include a Windows installer (.exe).', 404);
    }
    if (release.installer.size > MAX_INSTALLER_BYTES) {
      throw new OtaError('OTA_INSTALLER_TOO_LARGE', 'The Windows installer exceeds the maximum supported download size.', 413);
    }

    const expectedSha = await resolveExpectedSha256(release);
    await mkdir(downloadDir, {recursive: true});

    const targetPath = path.join(downloadDir, release.installer.name);
    const partPath = path.join(downloadDir, `${release.installer.name}.${randomUUID()}.part`);

    state = 'downloading';
    progress = {downloadedBytes: 0, totalBytes: release.installer.size || 0, percent: 0};

    const res = await fetchTrusted(release.installer.url, fetchImpl, {
      repo: cleanRepo,
      headers: {'User-Agent': userAgent},
      timeoutMs: 120000,
    });
    if (!res.ok) {
      throw new OtaError('OTA_DOWNLOAD_FAILED', `Could not download ${release.installer.name} (HTTP ${res.status}).`, 502);
    }

    const headerLength = Number(res.headers?.get?.('content-length') || 0);
    const totalBytes = Number.isFinite(headerLength) && headerLength > 0 ? headerLength : (release.installer.size || 0);
    if (totalBytes > MAX_INSTALLER_BYTES) {
      throw new OtaError('OTA_INSTALLER_TOO_LARGE', 'The downloaded installer exceeds the maximum supported size.', 413);
    }
    progress = {downloadedBytes: 0, totalBytes, percent: 0};

    const hasher = createHash('sha256');
    let fileHandle = null;
    let downloadedBytes = 0;

    try {
      fileHandle = await open(partPath, 'wx', 0o600);
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          downloadedBytes += chunk.length;
          if (downloadedBytes > MAX_INSTALLER_BYTES) {
            throw new OtaError('OTA_INSTALLER_TOO_LARGE', 'The installer download exceeded the maximum allowed size.', 413);
          }
          hasher.update(chunk);
          await fileHandle.write(chunk);
          progress = {
            downloadedBytes,
            totalBytes: totalBytes || downloadedBytes,
            percent: totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0,
          };
        }
      } else {
        const chunk = Buffer.from(await res.arrayBuffer());
        downloadedBytes = chunk.length;
        if (downloadedBytes > MAX_INSTALLER_BYTES) {
          throw new OtaError('OTA_INSTALLER_TOO_LARGE', 'The installer download exceeded the maximum allowed size.', 413);
        }
        hasher.update(chunk);
        await fileHandle.write(chunk);
        progress = {downloadedBytes, totalBytes: totalBytes || downloadedBytes, percent: 99};
      }
      await fileHandle.sync();
      await fileHandle.close();
      fileHandle = null;

      state = 'verifying';
      const actualSha = hasher.digest('hex');
      if (actualSha !== expectedSha) {
        await unlink(partPath).catch(() => {});
        throw new OtaError('OTA_CHECKSUM_MISMATCH', 'Downloaded installer failed SHA-256 verification and was deleted. Try again or download directly from GitHub.', 502);
      }

      await unlink(targetPath).catch(() => {});
      await rename(partPath, targetPath);
      downloadedFilePath = targetPath;
      progress = {downloadedBytes, totalBytes: downloadedBytes, percent: 100};
      return {installerPath: targetPath, sha256: actualSha, bytes: downloadedBytes};
    } catch (error) {
      if (fileHandle) await fileHandle.close().catch(() => {});
      await unlink(partPath).catch(() => {});
      throw error;
    }
  }

  async function startInstall({autoLaunch = true} = {}) {
    if (!enabled) {
      throw new OtaError('OTA_DISABLED', 'Software updates are disabled in this isolated environment.', 409);
    }
    if (installPromise) {
      return installPromise;
    }

    installPromise = (async () => {
      try {
        lastError = null;
        if (!latest || !latest.isNewer) {
          await check({force: true});
        }
        if (!latest?.isNewer) {
          return status();
        }
        const verified = await downloadVerifiedInstaller(latest);
        if (!autoLaunch) {
          state = 'ready-to-install';
          return status();
        }

        state = 'installing';
        await Promise.resolve(installLauncher(verified.installerPath, {
          tag: latest.tag,
          sha256: verified.sha256,
          installMode: installMode(),
        }));

        if (typeof onBeforeInstall === 'function') {
          const shutdownTimer = setTimeout(() => {
            Promise.resolve(onBeforeInstall()).catch(() => {});
          }, 1200);
          shutdownTimer.unref?.();
        }
        return status();
      } catch (error) {
        lastError = error instanceof OtaError ? error.message : 'Update installation could not complete.';
        state = 'error';
        throw error instanceof OtaError ? error : new OtaError('OTA_INSTALL_FAILED', lastError, 500);
      } finally {
        installPromise = null;
      }
    })();

    return installPromise;
  }

  return {
    status,
    check,
    checkBackground,
    startInstall,
    isBusy,
    summary() {
      return {
        state,
        latestTag: latest?.isNewer ? latest.tag : '',
        busy: isBusy(),
      };
    },
  };
}
