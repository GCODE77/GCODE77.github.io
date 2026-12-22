/* 녹음 스크립트 PC (Electron) v1.1.0
   - 폴더 지정 → 오디오 탐색 → 렌더러(Whisper) 변환 → 원본 폴더에 TXT·SRT 저장
   - 보안: 사용자가 고른 폴더 안의 파일만 읽고 쓴다 */
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac', '.webm', '.wma', '.amr', '.mp4', '.mov', '.mkv', '.avi']);
const allowedRoots = new Set();   // 사용자가 지정한 폴더
const allowedFiles = new Set();   // 파일 연결로 열린 파일
let win = null;

function isInside(p, root) {
  const rel = path.relative(root, p);
  return rel === '' || (!rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
function assertAllowed(p) {
  const abs = path.resolve(p);
  if (allowedFiles.has(abs)) return abs;
  for (const root of allowedRoots) if (isInside(abs, root)) return abs;
  throw new Error('지정한 폴더 밖의 파일은 열 수 없습니다.');
}

function scanFolder(root, recursive) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const en of entries) {
      if (en.name.startsWith('.') || en.name === 'node_modules') continue;
      const full = path.join(dir, en.name);
      if (en.isDirectory()) { if (recursive) walk(full); continue; }
      if (!en.isFile() || !AUDIO_EXT.has(path.extname(en.name).toLowerCase())) continue;
      const base = full.replace(/\.[^.]+$/, '');
      const rel = path.relative(root, full);
      const inScriptDir = path.join(root, '스크립트', path.dirname(rel), path.basename(base) + '.txt');
      let size = 0;
      try { size = fs.statSync(full).size; } catch { /* 무시 */ }
      out.push({
        path: full, rel, name: en.name, size,
        hasScript: fs.existsSync(base + '.txt') || fs.existsSync(inScriptDir)
      });
    }
  };
  walk(root);
  out.sort((a, b) => a.rel.localeCompare(b.rel, 'ko'));
  return out;
}

ipcMain.handle('pick-folder', async (_e, { recursive } = {}) => {
  const r = await dialog.showOpenDialog(win, {
    title: '녹음 파일이 있는 폴더를 선택하세요',
    properties: ['openDirectory']
  });
  if (r.canceled || !r.filePaths.length) return null;
  const folder = path.resolve(r.filePaths[0]);
  allowedRoots.add(folder);
  return { folder, files: scanFolder(folder, recursive !== false) };
});

ipcMain.handle('scan-folder', (_e, { folder, recursive } = {}) => {
  const abs = path.resolve(folder);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new Error('폴더를 찾을 수 없습니다.');
  allowedRoots.add(abs);
  return { folder: abs, files: scanFolder(abs, recursive !== false) };
});

ipcMain.handle('read-file', (_e, p) => fs.readFileSync(assertAllowed(p)));

ipcMain.handle('write-scripts', (_e, { audioPath, rel, saveMode, txt, srt }) => {
  const abs = assertAllowed(audioPath);
  let root = null;
  for (const r of allowedRoots) if (isInside(abs, r)) { root = r; break; }
  if (!root) throw new Error('지정한 폴더를 찾을 수 없습니다.');
  const base = path.basename(abs).replace(/\.[^.]+$/, '');
  const destDir = saveMode === 'subfolder'
    ? path.join(root, '스크립트', path.dirname(rel || path.basename(abs)))
    : path.dirname(abs);
  fs.mkdirSync(destDir, { recursive: true });
  const txtPath = path.join(destDir, base + '.txt');
  const srtPath = path.join(destDir, base + '.srt');
  fs.writeFileSync(txtPath, txt, 'utf8');
  fs.writeFileSync(srtPath, srt, 'utf8');
  return [txtPath, srtPath];
});

function filesFromArgv(argv) {
  return argv.filter(a => AUDIO_EXT.has(path.extname(a).toLowerCase()) && fs.existsSync(a))
    .map(a => path.resolve(a));
}
function sendOpenFiles(argv) {
  for (const f of filesFromArgv(argv)) {
    allowedFiles.add(f);
    if (win && !win.isDestroyed()) {
      win.webContents.send('open-file', { path: f, name: path.basename(f) });
    }
  }
}

function create() {
  win = new BrowserWindow({
    width: 1240, height: 900,
    title: '녹음 스크립트',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs')
    }
  });
  win.loadFile(path.join(__dirname, '../web/index.html'));
  win.webContents.once('did-finish-load', () => sendOpenFiles(process.argv));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    sendOpenFiles(argv);
  });
  app.whenReady().then(create);
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create(); });
}
