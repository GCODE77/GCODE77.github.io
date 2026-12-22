/* 녹음 스크립트 v1.1.0 — 폴더 일괄 자동 추출 (PC Electron + 웹 공통)
   폴더 지정 → 오디오 탐색 → Whisper 변환 → TXT·SRT 자동 저장 */
'use strict';
const APP_VERSION = '1.1.0';
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm|wma|amr|mp4|mov|mkv|avi)$/i;
let asrPipeline = null, batchRunning = false, batchCancel = false, currentFile = null;

if ($('appVer')) $('appVer').textContent = 'v' + APP_VERSION;

/* ---------- 업데이트 알림 ---------- */
(async () => {
  try {
    const r = await fetch('https://gcode77.github.io/maljari/web/version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const remote = (await r.json()).version;
    const newer = remote && remote.split('.').map(Number).join('.') !== APP_VERSION &&
      remote.split('.').map(Number).reduce((a, n, i) => a || (n - (APP_VERSION.split('.')[i] || 0)), 0) > 0;
    if (newer) {
      const b = $('updateBanner');
      b.innerHTML = '🔔 새 버전 v' + remote + '이 나왔습니다. <a href="https://gcode77.github.io/maljari/web/" target="_blank" rel="noopener">웹 버전 열기</a> · PC 앱은 최신 파일을 다시 받아 설치해 주세요.';
      b.hidden = false;
    }
  } catch (e) { /* 오프라인이면 조용히 넘어감 */ }
})();

/* ---------- Whisper 공통 ---------- */
async function getASR() {
  if (asrPipeline) return asrPipeline;
  status('Whisper 모델 준비 중… 처음 한 번은 다운로드로 오래 걸릴 수 있습니다.');
  $('prog').hidden = false;
  const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2');
  env.allowLocalModels = false;
  asrPipeline = await pipeline('automatic-speech-recognition', 'Xenova/whisper-small', {
    progress_callback: p => { if (p.progress) $('prog').value = p.progress; }
  });
  $('prog').hidden = true;
  return asrPipeline;
}

async function decodeTo16k(file) {
  const ab = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let buf;
  try { buf = await ctx.decodeAudioData(ab.slice(0)); } finally { ctx.close(); }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  const rendered = await off.startRendering();
  return { audio: rendered.getChannelData(0), duration: buf.duration };
}

/* 긴 파일은 15분씩 나눠 변환(메모리 보호 + 중지 가능) */
async function transcribeFile(file, onSlice) {
  const asr = await getASR();
  const { audio, duration } = await decodeTo16k(file);
  const SLICE = 15 * 60 * 16000, segs = [];
  const total = Math.max(1, Math.ceil(audio.length / SLICE));
  for (let i = 0; i < total; i++) {
    if (batchCancel) throw new Error('__cancelled__');
    if (onSlice) onSlice(i + 1, total);
    const part = audio.subarray(i * SLICE, Math.min(audio.length, (i + 1) * SLICE));
    const out = await asr(part, { language: 'korean', task: 'transcribe', return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
    const offset = i * 15 * 60;
    const chunks = (out.chunks && out.chunks.length)
      ? out.chunks
      : [{ timestamp: [0, Math.min(900, duration - offset)], text: out.text || '' }];
    for (const c of chunks) {
      const text = (c.text || '').trim();
      if (!text) continue;
      segs.push({
        start: offset + (c.timestamp[0] || 0),
        end: offset + (c.timestamp[1] != null ? c.timestamp[1] : Math.min(900, duration - offset)),
        speaker: '', text
      });
    }
  }
  return segs;
}

function makeTxt(segs) {
  return segs.length
    ? segs.map(s => `[${fmt(s.start)}] ${s.speaker ? s.speaker + ': ' : ''}${s.text}`).join('\n') + '\n'
    : '(인식된 음성이 없습니다)\n';
}
function makeSrt(segs) {
  return segs.map((s, i) => `${i + 1}\n${stamp(s.start)},000 --> ${stamp(s.end)},000\n${s.speaker ? s.speaker + ': ' : ''}${s.text}\n`).join('\n');
}
const baseName = name => name.replace(/\.[^.]+$/, '');

/* ---------- 단일 파일 변환도 같은 엔진 사용 ---------- */
$('mediaFile').addEventListener('change', e => { if (e.target.files[0]) currentFile = e.target.files[0]; });
$('transcribe').onclick = async () => {
  let file = currentFile;
  if (!file && media.src) {
    try { file = new File([await (await fetch(media.src)).blob()], '녹음.webm'); } catch (e) { /* 아래에서 안내 */ }
  }
  if (!file) return alert('먼저 파일을 여세요');
  batchCancel = false;
  try {
    segments = await transcribeFile(file, (i, t) => status(`변환 중… ${i}/${t} 구간`));
    render();
    status('변환 완료. 화자 배지를 눌러 이름을 지정하세요.');
  } catch (e) { status('변환 실패: ' + e.message); }
};

/* ---------- 폴더 일괄 추출 ---------- */
function batchRow(item) {
  const li = document.createElement('li');
  li.innerHTML = '<span class="nm"></span><span class="st">대기</span>';
  li.querySelector('.nm').textContent = item.rel || item.name;
  $('batchList').append(li);
  item.li = li; item.st = li.querySelector('.st');
}
function setRow(item, cls, text) {
  item.li.className = cls; item.st.textContent = text;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function runBatch(items, mode) {
  if (batchRunning) return alert('이미 일괄 추출이 진행 중입니다.');
  if (!items.length) return alert('폴더 안에서 오디오·영상 파일을 찾지 못했습니다.\n지원: mp3 wav m4a aac ogg opus flac webm wma amr mp4 mov mkv avi');
  batchRunning = true; batchCancel = false;
  $('pickFolder').disabled = true; $('stopBatch').disabled = false;
  $('batchList').innerHTML = ''; items.forEach(batchRow);
  $('batchProg').hidden = false; $('batchProg').value = 0;
  const skip = $('batchSkip').checked, saveMode = $('batchSaveMode').value;
  const t0 = Date.now();
  let done = 0, skipped = 0, failed = 0;
  const summary = () => {
    $('batchSummary').textContent =
      `전체 ${items.length}개 · 완료 ${done} · 건너뜀 ${skipped} · 실패 ${failed}` +
      (batchRunning ? ' · 진행 중…' : ` · ${(Math.round((Date.now() - t0) / 1000))}초 걸림`);
  };
  summary();
  try {
    await getASR(); // 모델 먼저 준비(첫 파일에서 오래 멈춘 것처럼 보이지 않게)
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      $('batchProg').value = Math.round(idx / items.length * 100);
      if (batchCancel) { setRow(item, '', '중지됨'); continue; }
      if (skip && item.hasScript) { skipped++; setRow(item, 'done', '건너뜀(이미 있음)'); summary(); continue; }
      setRow(item, 'run', '변환 중…'); summary();
      try {
        const file = item.file || new File(
          [await window.nogeumPC.readFile(item.path)], item.name);
        const segs = await transcribeFile(file, (i, t) => {
          if (t > 1) setRow(item, 'run', `변환 중… ${i}/${t} 구간`);
        });
        const txt = makeTxt(segs), srt = makeSrt(segs);
        if (mode === 'pc') {
          const saved = await window.nogeumPC.writeScripts({
            audioPath: item.path, rel: item.rel, saveMode, txt, srt
          });
          setRow(item, 'done', `완료 · ${segs.length}문장 저장`);
          item.li.title = saved.join('\n');
        } else {
          // 웹: 자동 다운로드 + 행에 다시 받기 버튼
          for (const [ext, body] of [['txt', txt], ['srt', srt]]) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
            a.download = baseName(item.name) + '.' + ext;
            a.textContent = ext.toUpperCase();
            a.style.marginLeft = '6px';
            item.li.append(a);
            a.click();
            await sleep(350); // 연속 다운로드 차단 완화
          }
          setRow(item, 'done', `완료 · ${segs.length}문장`);
        }
        done++;
        // 마지막 변환 결과를 화면 스크립트에도 표시
        segments = segs; currentFile = file; render();
      } catch (e) {
        if (e.message === '__cancelled__') { setRow(item, '', '중지됨'); }
        else { failed++; setRow(item, 'fail', '실패: ' + e.message); }
      }
      summary();
    }
  } catch (e) {
    $('batchSummary').textContent = '모델 준비 실패: ' + e.message + ' (인터넷 연결을 확인해 주세요)';
  } finally {
    $('batchProg').value = 100;
    batchRunning = false;
    $('pickFolder').disabled = false; $('stopBatch').disabled = true;
    summary();
    if (done) status(`폴더 일괄 추출 완료: ${done}개 저장` + (failed ? `, ${failed}개 실패` : ''));
  }
}

$('stopBatch').onclick = () => {
  batchCancel = true;
  $('batchSummary').textContent = '중지 요청됨 — 지금 변환 중인 구간이 끝나면 멈춥니다.';
};
window.addEventListener('beforeunload', e => { if (batchRunning) e.preventDefault(); });

/* 폴더 선택: PC 앱이면 네이티브 폴더 창 + 원본 폴더에 직접 저장, 웹이면 폴더 업로드 */
$('pickFolder').onclick = async () => {
  if (window.nogeumPC && window.nogeumPC.isElectron) {
    const picked = await window.nogeumPC.pickFolder({ recursive: $('batchRecursive').checked });
    if (!picked) return; // 취소
    $('batchHint').textContent = '폴더: ' + picked.folder + ' · 오디오 ' + picked.files.length + '개 발견 — 자동 추출을 시작합니다.';
    runBatch(picked.files, 'pc');
  } else {
    $('folderFile').click();
  }
};
$('folderFile').onchange = e => {
  const all = [...e.target.files];
  const paths = new Set(all.map(f => (f.webkitRelativePath || f.name).toLowerCase()));
  const items = all
    .filter(f => AUDIO_EXT.test(f.name))
    .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'ko'))
    .map(f => {
      const rel = f.webkitRelativePath || f.name;
      const sibling = rel.replace(/\.[^.]+$/, '.txt').toLowerCase();
      return { name: f.name, rel, size: f.size, file: f, hasScript: paths.has(sibling) };
    });
  e.target.value = '';
  runBatch(items, 'web');
};

/* 폴더를 창에 끌어다 놓기 */
async function collectEntry(entry, prefix, out) {
  if (entry.isFile) {
    const f = await new Promise((res, rej) => entry.file(res, rej));
    out.push({ name: f.name, rel: prefix + f.name, size: f.size, file: f, hasScript: false });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    let batch;
    do {
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const child of batch) await collectEntry(child, prefix + entry.name + '/', out);
    } while (batch.length);
  }
}
document.addEventListener('drop', async e => {
  const entries = [...(e.dataTransfer ? e.dataTransfer.items : [])]
    .map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.some(en => en.isDirectory)) return; // 파일 드롭은 기존 동작 유지
  e.preventDefault();
  // PC 앱: 드롭한 폴더의 실제 경로를 알면 원본 폴더에 바로 저장
  if (window.nogeumPC && window.nogeumPC.isElectron && e.dataTransfer.files.length && e.dataTransfer.files[0].path) {
    try {
      const picked = await window.nogeumPC.scanFolder({
        folder: e.dataTransfer.files[0].path, recursive: $('batchRecursive').checked
      });
      $('batchHint').textContent = '폴더: ' + picked.folder + ' · 오디오 ' + picked.files.length + '개 발견 — 자동 추출을 시작합니다.';
      runBatch(picked.files, 'pc');
      return;
    } catch (err) { /* 아래 웹 방식으로 계속 */ }
  }
  const out = [];
  for (const en of entries) await collectEntry(en, '', out);
  const txts = new Set(out.filter(o => /\.txt$/i.test(o.name)).map(o => o.rel.replace(/\.txt$/i, '').toLowerCase()));
  const items = out.filter(o => AUDIO_EXT.test(o.name))
    .sort((a, b) => a.rel.localeCompare(b.rel, 'ko'));
  items.forEach(o => { o.hasScript = txts.has(o.rel.replace(/\.[^.]+$/, '').toLowerCase()); });
  runBatch(items, window.nogeumPC && window.nogeumPC.isElectron ? 'web' : 'web');
});

/* PC 앱: 파일 연결(우클릭 → 연결 프로그램)로 열린 파일 받기 */
if (window.nogeumPC && window.nogeumPC.onOpenFile) {
  window.nogeumPC.onOpenFile(async ({ path, name }) => {
    try {
      const data = await window.nogeumPC.readFile(path);
      currentFile = new File([data], name);
      loadMedia(currentFile);
      status('파일을 열었습니다. "텍스트로 변환"을 누르거나 폴더 일괄 추출을 사용하세요.');
    } catch (e) { status('파일 열기 실패: ' + e.message); }
  });
}
