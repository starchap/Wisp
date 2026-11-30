const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const { spawn, spawnSync } = require('child_process');

let mainWindow = null;
let pythonProcess = null;

const GITHUB_RELEASE_API = 'https://api.github.com/repos/starchap/Wisp/releases/latest';
const GITHUB_RELEASES_PAGE = 'https://github.com/starchap/Wisp/releases';

function _getUpdaterStatePath() {
  return path.join(app.getPath('userData'), 'updater-state.json');
}

function _readUpdaterState() {
  try {
    const p = _getUpdaterStatePath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch (_) {}
  return {};
}

function _writeUpdaterState(patch) {
  try {
    const cur = _readUpdaterState();
    fs.writeFileSync(
      _getUpdaterStatePath(),
      JSON.stringify({ ...cur, ...patch }, null, 2),
      'utf8'
    );
  } catch (_) {}
}

function _httpsGet(url, headers = {}, redirectsLeft = 6) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'WispAI-Updater', ...headers } },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          resolve(_httpsGet(res.headers.location, headers, redirectsLeft - 1));
          return;
        }
        resolve(res);
      }
    );
    req.on('error', reject);
    req.setTimeout(30000, () => {
      req.destroy(new Error('Request timed out'));
    });
  });
}

async function _fetchLatestRelease() {
  const res = await _httpsGet(GITHUB_RELEASE_API, {
    Accept: 'application/vnd.github+json',
  });
  if (res.statusCode !== 200) {
    res.resume();
    throw new Error(`GitHub API returned HTTP ${res.statusCode}`);
  }
  const chunks = [];
  for await (const ch of res) chunks.push(ch);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function _downloadFileWithProgress(url, destPath, onProgress) {
  const res = await _httpsGet(url);
  if (res.statusCode !== 200) {
    res.resume();
    throw new Error(`Download failed with HTTP ${res.statusCode}`);
  }
  const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
  let downloaded = 0;
  let lastEmit = 0;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    res.on('data', (chunk) => {
      downloaded += chunk.length;
      const now = Date.now();
      if (now - lastEmit > 200 || (totalBytes > 0 && downloaded >= totalBytes)) {
        lastEmit = now;
        const pct =
          totalBytes > 0
            ? Math.min(99, Math.round((downloaded / totalBytes) * 100))
            : 0;
        onProgress({
          stage: 'downloading',
          percent: pct,
          message:
            totalBytes > 0
              ? `Downloading update... ${(downloaded / 1048576).toFixed(1)} / ${(totalBytes / 1048576).toFixed(1)} MB (${pct}%)`
              : `Downloading update... ${(downloaded / 1048576).toFixed(1)} MB`,
        });
      }
    });
    res.pipe(out);
    out.on('finish', () => out.close(resolve));
    out.on('error', reject);
    res.on('error', reject);
  });
}

function _findExtractedAppRoot(extractDir) {
  const directExe = path.join(extractDir, 'WispAI.exe');
  if (fs.existsSync(directExe)) return extractDir;
  const entries = fs.readdirSync(extractDir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.isDirectory()) {
      const subExe = path.join(extractDir, ent.name, 'WispAI.exe');
      if (fs.existsSync(subExe)) return path.join(extractDir, ent.name);
    }
  }
  return null;
}

ipcMain.handle('wisp:openExternal', async (_event, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('wisp:checkUpdate', async () => {
  const release = await _fetchLatestRelease();
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const winZip =
    assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('-win.zip')
    ) ||
    assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().includes('win') &&
        a.name.toLowerCase().endsWith('.zip')
    );

  const remoteTsStr =
    (winZip && winZip.updated_at) ||
    release.published_at ||
    release.created_at ||
    '';
  const remoteMs = remoteTsStr ? Date.parse(remoteTsStr) : 0;

  const state = _readUpdaterState();
  let localMs = 0;
  if (state.installedUpdatedAt) {
    localMs = Date.parse(state.installedUpdatedAt) || 0;
  } else {
    try {
      localMs = fs.statSync(process.execPath).mtimeMs || 0;
    } catch (_) {}
  }

  // Consider newer if remote build timestamp is at least 2 minutes newer than local binary/install
  const hasUpdate = Boolean(remoteMs && (!localMs || remoteMs > localMs + 120000));
  const canAutoInstall = Boolean(
    process.platform === 'win32' &&
      app.isPackaged &&
      winZip &&
      winZip.browser_download_url
  );

  return {
    hasUpdate,
    currentVersion: app.getVersion(),
    latestTag: release.tag_name || 'v1.0.0',
    latestName: release.name || release.tag_name || 'Latest Release',
    publishedAt: remoteTsStr,
    assetName: winZip ? winZip.name : '',
    assetUrl: winZip ? winZip.browser_download_url : '',
    assetSizeMb: winZip ? Math.round((winZip.size || 0) / 1048576) : 0,
    releaseUrl: release.html_url || GITHUB_RELEASES_PAGE,
    canAutoInstall,
    isPackaged: app.isPackaged,
    platform: process.platform,
  };
});

ipcMain.handle('wisp:installUpdate', async (_event, payload) => {
  const assetUrl = (payload && payload.assetUrl) || '';
  const updatedAt = (payload && payload.updatedAt) || '';

  if (process.platform !== 'win32' || !app.isPackaged) {
    throw new Error(
      'Automatic in-place ZIP update is only available on the packaged Windows build.'
    );
  }
  if (
    !assetUrl.startsWith('https://github.com/') &&
    !assetUrl.startsWith('https://objects.githubusercontent.com/')
  ) {
    throw new Error('Blocked untrusted update download URL.');
  }

  const sendProgress = (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('wisp:updateProgress', data);
    }
  };

  const workDir = path.join(os.tmpdir(), 'wispai-update');
  const zipPath = path.join(workDir, 'update.zip');
  const extractDir = path.join(workDir, 'extracted');
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });

  sendProgress({
    stage: 'downloading',
    percent: 1,
    message: 'Starting download from GitHub Releases...',
  });
  await _downloadFileWithProgress(assetUrl, zipPath, sendProgress);

  sendProgress({
    stage: 'extracting',
    percent: 100,
    message: 'Extracting update archive...',
  });

  const expandRes = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
    ],
    { windowsHide: true, encoding: 'utf8' }
  );
  if (expandRes.status !== 0) {
    throw new Error(
      `Failed to extract update ZIP: ${expandRes.stderr || expandRes.stdout || 'Unknown error'}`
    );
  }

  const extractedRoot = _findExtractedAppRoot(extractDir);
  if (!extractedRoot) {
    throw new Error('Downloaded archive did not contain WispAI.exe — update aborted safely.');
  }

  const installDir = path.dirname(process.execPath);
  const exePath = path.join(installDir, 'WispAI.exe');
  const pyPid = pythonProcess && pythonProcess.pid ? pythonProcess.pid : 0;

  if (updatedAt) {
    _writeUpdaterState({ installedUpdatedAt: updatedAt });
  }

  const psScriptPath = path.join(workDir, 'apply-update.ps1');
  const esc = (s) => s.replace(/'/g, "''");
  const psScript = [
    `$ErrorActionPreference = 'SilentlyContinue'`,
    `$appPid = ${process.pid}`,
    `$pyPid = ${pyPid}`,
    `for ($i = 0; $i -lt 40; $i++) {`,
    `  $p1 = Get-Process -Id $appPid -ErrorAction SilentlyContinue`,
    `  $p2 = if ($pyPid -gt 0) { Get-Process -Id $pyPid -ErrorAction SilentlyContinue } else { $null }`,
    `  if (-not $p1 -and -not $p2) { break }`,
    `  Start-Sleep -Milliseconds 300`,
    `}`,
    `Start-Sleep -Milliseconds 500`,
    `& robocopy '${esc(extractedRoot)}' '${esc(installDir)}' /E /R:6 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null`,
    `Start-Process -FilePath '${esc(exePath)}' -WorkingDirectory '${esc(installDir)}'`,
    `Start-Sleep -Seconds 2`,
    `Remove-Item -LiteralPath '${esc(workDir)}' -Recurse -Force`,
  ].join('\r\n');

  fs.writeFileSync(psScriptPath, psScript, 'utf8');

  sendProgress({
    stage: 'restarting',
    percent: 100,
    message: 'Applying update and restarting WispAI...',
  });

  const updaterProc = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      psScriptPath,
    ],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }
  );
  updaterProc.unref();

  stopPythonBackend();
  setTimeout(() => {
    app.quit();
  }, 400);

  return { ok: true };
});

ipcMain.handle('wisp:selectDirectory', async (_event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select WispAI Storage Folder (Models & Recordings)',
    defaultPath: defaultPath || undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

function stopPythonBackend() {
  if (!pythonProcess) return;
  const proc = pythonProcess;
  pythonProcess = null;
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch (_) {}
}

function startScriptFallback(envVars) {
  const isWin = process.platform === 'win32';
  const backendDir = app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.resolve(__dirname, '..', '..', 'backend');
  const mainScript = path.join(backendDir, 'main.py');

  // Check if a signed embedded python.exe is bundled in backend-dist/python
  if (app.isPackaged && isWin) {
    const signedBundledPy = path.join(
      process.resourcesPath,
      'backend-dist',
      'python',
      'python.exe'
    );
    if (fs.existsSync(signedBundledPy)) {
      try {
        const proc = spawn(signedBundledPy, [mainScript], {
          cwd: backendDir,
          env: envVars,
          stdio: 'ignore',
          windowsHide: true,
        });
        pythonProcess = proc;
        proc.on('error', () => {
          spawnSystemPython(backendDir, mainScript, envVars);
        });
        return;
      } catch (_) {}
    }
  }

  spawnSystemPython(backendDir, mainScript, envVars);
}

function spawnSystemPython(backendDir, mainScript, envVars) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'py' : 'python3';
  const args = isWin ? ['-3.10', mainScript] : [mainScript];

  try {
    const proc = spawn(cmd, args, {
      cwd: backendDir,
      env: envVars,
      stdio: 'ignore',
      windowsHide: true,
    });
    pythonProcess = proc;
    proc.on('error', (err) => {
      console.log('[Electron] Fallback to python executable:', err.message);
      try {
        const fallbackProc = spawn('python', [mainScript], {
          cwd: backendDir,
          env: envVars,
          stdio: 'ignore',
          windowsHide: true,
        });
        pythonProcess = fallbackProc;
        fallbackProc.on('error', () => {});
      } catch (_) {}
    });
  } catch (e) {
    console.error('[Electron] Could not spawn Python backend:', e);
  }
}

function unblockBundledBinaries(rootDir) {
  const marker = path.join(rootDir, '.unblocked-v2');
  if (fs.existsSync(marker)) return;

  function walkAndRewrite(dir) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkAndRewrite(fullPath);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (
          lower.endsWith('.pyd') ||
          lower.endsWith('.dll') ||
          lower.endsWith('.exe')
        ) {
          try {
            const data = fs.readFileSync(fullPath);
            const tmpPath = `${fullPath}.local`;
            fs.writeFileSync(tmpPath, data);
            fs.unlinkSync(fullPath);
            fs.renameSync(tmpPath, fullPath);
          } catch (_) {}
        }
      }
    }
  }

  try {
    walkAndRewrite(rootDir);
    fs.writeFileSync(marker, 'ok', 'utf8');
  } catch (_) {}
}

function startPythonBackend() {
  const isWin = process.platform === 'win32';
  const backendDir = app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.resolve(__dirname, '..', '..', 'backend');
  const mainScript = path.join(backendDir, 'main.py');

  const envVars = {
    ...process.env,
    WISP_PACKAGED: app.isPackaged ? '1' : '0',
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  };

  // 1. On Windows packaged builds, prefer the DigiCert-signed embedded Python runtime
  // (signed by Python Software Foundation so Windows Smart App Control never blocks it).
  if (app.isPackaged && isWin) {
    const signedPyDir = path.join(process.resourcesPath, 'backend-dist', 'python');
    const signedPyExe = path.join(signedPyDir, 'python.exe');
    if (fs.existsSync(signedPyExe)) {
      try {
        unblockBundledBinaries(signedPyDir);
        const proc = spawn(signedPyExe, ['-s', '-B', mainScript], {
          cwd: backendDir,
          env: {
            ...envVars,
            PYTHONHOME: signedPyDir,
            PYTHONPATH: [
              backendDir,
              path.join(signedPyDir, 'Lib'),
              path.join(signedPyDir, 'Lib', 'site-packages'),
              path.join(signedPyDir, 'DLLs'),
            ].join(path.delimiter),
          },
          stdio: ['ignore', 'ignore', 'ignore'],
          windowsHide: true,
        });
        pythonProcess = proc;
        proc.on('error', (err) => {
          console.warn('[Electron] Signed embedded Python error, falling back:', err.message);
          spawnSystemPython(backendDir, mainScript, envVars);
        });
        return;
      } catch (e) {
        console.error('[Electron] Failed to launch signed embedded Python:', e);
      }
    }
  }

  // 2. In packaged builds (macOS / Linux / fallback), use the bundled PyInstaller executable
  if (app.isPackaged) {
    const exeName = isWin ? 'wisp-backend.exe' : 'wisp-backend';
    const bundledExe = path.join(
      process.resourcesPath,
      'backend-dist',
      'wisp-backend',
      exeName
    );
    if (fs.existsSync(bundledExe)) {
      try {
        const proc = spawn(bundledExe, [], {
          cwd: path.dirname(bundledExe),
          env: envVars,
          stdio: ['ignore', 'ignore', 'ignore'],
          windowsHide: true,
        });
        pythonProcess = proc;
        let fellBack = false;
        const triggerFallback = () => {
          if (fellBack) return;
          fellBack = true;
          startScriptFallback(envVars);
        };
        proc.on('error', (err) => {
          console.warn('[Electron] Bundled backend binary blocked or failed, falling back:', err.message);
          triggerFallback();
        });
        proc.on('exit', (code) => {
          if (code !== null && code !== 0) {
            console.warn('[Electron] Bundled backend exited early with code', code, '- falling back');
            triggerFallback();
          }
        });
        return;
      } catch (e) {
        console.error('[Electron] Failed to launch bundled backend binary:', e);
      }
    }
  }

  // 3. Development / Script fallback
  startScriptFallback(envVars);
}

function createWindow() {
  const iconFile =
    process.platform === 'win32'
      ? path.join(__dirname, '..', 'public', 'wisp-icon.ico')
      : path.join(__dirname, '..', 'public', 'wisp-icon.png');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    title: 'WispAI',
    icon: iconFile,
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  if (fs.existsSync(distIndex) && !process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL(devUrl).catch(() => {
      if (fs.existsSync(distIndex)) {
        mainWindow.loadFile(distIndex);
      }
    });
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    mainWindow.setAlwaysOnTop(true);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(false);
      }
    }, 1200);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    // Technical Privacy Guarantee: Block any outbound network requests from the UI renderer
    // except local loopback (127.0.0.1 / localhost) and local file/blob/data protocols.
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      const url = details.url || '';
      const isAllowedLocal =
        url.startsWith('file://') ||
        url.startsWith('data:') ||
        url.startsWith('blob:') ||
        url.startsWith('devtools://') ||
        url.startsWith('chrome-extension://') ||
        url.startsWith('http://127.0.0.1:') ||
        url.startsWith('ws://127.0.0.1:') ||
        url.startsWith('http://localhost:') ||
        url.startsWith('ws://localhost:');
      callback({ cancel: !isAllowedLocal });
    });

    if (process.env.SKIP_BACKEND_SPAWN !== '1') {
      startPythonBackend();
    }
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  stopPythonBackend();
});

app.on('window-all-closed', () => {
  stopPythonBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
