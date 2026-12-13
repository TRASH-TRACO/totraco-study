import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
         getRedirectResult, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
         doc, getDoc, setDoc, onSnapshot, serverTimestamp, deleteField }
  from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyD7X0NgYVXAN6hGv9nIutpxFCQK_PrYiDA",
  authDomain: "study.totraco.com",
  projectId: "study-3f275",
  storageBucket: "study-3f275.firebasestorage.app",
  messagingSenderId: "365352183497",
  appId: "1:365352183497:web:3659e2fe9562dd5b79cf18"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
// 오프라인 지속성 — 끊겨도 쓰기가 쌓였다가 복구 시 전송됩니다.
// 시크릿 모드 등 IndexedDB를 못 쓰는 환경에서는 메모리 캐시로 물러납니다.
let db;
try{
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
}catch(e){
  console.warn('[sync] 오프라인 캐시 비활성:', e.message);
  db = initializeFirestore(app, {});
}

const PUSH_DEBOUNCE_MS = 2000;

let uid = null;          // 현재 로그인 사용자
let unsubDoc = null;     // onSnapshot 해제 함수
let pushTimer = null;
let suppress = 0;        // >0 이면 schedulePush 무시 (원격 적용 중)
let lastRev = null;      // 우리가 알고 있는 원격 문서의 rev
let reconciled = false;  // 최초 조정 완료 여부
let pendingConflict = null;
let blockEmptyPush = false;    // 빈 상태 업로드를 사용자가 막았으면 이 세션 내내 차단

// ── 유틸 ────────────────────────────────────
const ref = () => doc(db, 'users', uid);
const newRev = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
// buildBlob()의 date는 호출할 때마다 갱신되므로 해시에서 제외해야 합니다.
// (포함하면 "로컬이 바뀌었다" 판정이 항상 참이 되어 매번 충돌로 오인합니다)
const hashOf = blob => { const { date, ...rest } = blob; return simpleHash(JSON.stringify(rest)); };

function deviceLabel(){
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad'
           : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac'
           : /Windows/.test(ua) ? 'Windows' : '기기';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome'
           : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '';
  return (os + ' ' + br).trim();
}

function countChecked(blob){
  const p = blob.progress || {};
  return Object.keys(p).filter(k => p[k]).length;
}

// 덩어리가 '사실상 비어 있는지' — 문제도 진도도 할 일도 없는 상태.
// 기기 하나가 빈 채로 올라와 서버 백업을 지워버리는 사고를 막는 데 쓴다.
function blobStats(blob){
  let problems = 0;
  (blob.subjects || []).forEach(s => {
    const arr = blob[s.dataKey];
    if(!Array.isArray(arr)) return;
    arr.forEach(ch => (s.cols || []).forEach(c => {
      const list = ch[c.key];
      if(Array.isArray(list)) problems += list.length;
    }));
  });
  return {
    problems,
    checked: countChecked(blob),
    todos:   Array.isArray(blob.todos) ? blob.todos.length : 0,
    log:     Object.keys(blob.log || {}).length
  };
}
function isEmptyish(blob){
  const st = blobStats(blob);
  return st.problems === 0 && st.checked === 0 && st.todos === 0 && st.log === 0;
}

function fmtTime(ms){
  if(!ms) return '시각 모름';
  const d = new Date(ms), n = new Date();
  const sameDay = d.toDateString() === n.toDateString();
  const hm = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  return sameDay ? ('오늘 ' + hm) : ((d.getMonth()+1) + '/' + d.getDate() + ' ' + hm);
}

// 원격 문서 → 백업 덩어리 (payload는 JSON 문자열로 저장되어 있음)
// 형식이 깨졌으면 null을 돌려주고 동기화를 건너뜁니다 — 로컬 데이터를 망가뜨리지 않기 위해서입니다.
function unpack(snap){
  try{
    const d = snap.data();
    if(!d || !d.payload) return null;
    const blob = validateBlob(JSON.parse(d.payload));
    const ts = d.updatedAt && d.updatedAt.toMillis ? d.updatedAt.toMillis() : (d.updatedAtMs || 0);
    return { blob, rev: d.rev || null, device: d.device || '다른 기기', at: ts };
  }catch(e){
    console.warn('[sync] 원격 데이터 형식 오류:', e.message);
    return null;
  }
}

// ── 동기화 메타 (IndexedDB) ─────────────────
// { uid, syncedHash, syncedRev, localTouchedAt }
const getMeta = async () => (await idbGet('cloud_meta')) || null;
const setMeta = m => idbSet('cloud_meta', m);

// ── UI 상태 표시 ────────────────────────────
function setChip(text, cls){
  const el = document.getElementById('sync-chip');
  if(!el) return;
  el.textContent = text;
  el.className = 'hdr-btn' + (cls ? ' ' + cls : '');
}
let currentEmail = '';
function setUserLabel(t){
  const el = document.getElementById('sync-user');
  if(el) el.textContent = t || '';
}
// 이름이 있으면 이름을, 없으면 이메일을 헤더에 보여줍니다(이름은 로그인 후 수집·동기화됨).
function refreshUserLabel(){
  const name = (typeof window.getUserName === 'function') ? window.getUserName() : '';
  const el = document.getElementById('sync-user');
  if(el){
    el.textContent = name || currentEmail || '';
    el.title = currentEmail || '';
  }
}
window.__refreshUserLabel = refreshUserLabel;

// Firestore 설정 누락도 원인이 화면에 안 드러나므로 한 번만 안내합니다
let warnedSetup = false;
function warnFirestoreSetup(e){
  const guide = {
    'permission-denied':
      '서버가 접근을 거부했습니다 — 보안 규칙이 아직 게시되지 않은 것 같습니다.\n\n' +
      'Firebase 콘솔 → Firestore Database → 규칙 탭에\n' +
      '저장소의 firestore.rules 내용을 붙여넣고 "게시"를 눌러주세요.',
    'not-found':
      'Firestore 데이터베이스가 아직 만들어지지 않았습니다.\n\n' +
      'Firebase 콘솔 → Firestore Database → 데이터베이스 만들기\n' +
      '(프로덕션 모드, 리전 asia-northeast3)'
  }[e.code];
  if(guide && !warnedSetup){ warnedSetup = true; alert(guide); }
}

// ── 업로드 ──────────────────────────────────
async function push(){
  if(!uid || !reconciled) return;
  const blob = buildBlob();
  const hash = hashOf(blob);
  const meta = await getMeta();
  if(meta && meta.uid === uid && meta.syncedHash === hash){ // 바뀐 게 없음
    setChip('동기화됨', 'ok');
    return;
  }
  // ── 안전장치 1: 로컬이 불완전하게 뜬 상태면 절대 올리지 않는다 ──
  // (과목 설정만 못 읽어도 blob에서 문제 데이터가 통째로 빠진다 — 그게 올라가면 서버가 날아간다)
  if(window.__loadIncomplete){
    setChip('보호됨', 'err');
    return;
  }
  // ── 안전장치 2: 문제가 0개인 상태로 서버의 데이터를 덮어쓰지 않는다 ──
  // 브라우저가 사이트 데이터를 비웠거나, 과목 설정을 못 읽어 빈 상태로 떴거나,
  // 새 기기에서 빈 채로 열렸을 때 그게 올라가 서버를 지워버리는 사고를 막는다.
  if(blobStats(blob).problems === 0){
    if(blockEmptyPush){ setChip('보호됨', 'err'); return; }
    let snap = null;
    try{ snap = await getDoc(ref()); }catch(_){}
    const remote = snap && snap.exists() ? unpack(snap) : null;
    const rst = remote ? blobStats(remote.blob) : null;
    if(rst && rst.problems > 0){
      const ok = confirm(
        '⚠️ 이 기기에는 등록된 문제가 하나도 없습니다.\n' +
        '서버에는 문제 ' + rst.problems + '개 · 체크 ' + rst.checked + '개가 저장돼 있어요.\n\n' +
        '지금 올리면 서버 데이터가 이 빈 상태로 덮어써집니다.\n' +
        '[취소]를 누르면 덮어쓰지 않습니다. (새로고침하면 서버에서 불러옵니다)\n\n' +
        '정말 서버를 이 빈 상태로 덮어쓸까요?'
      );
      if(!ok){
        blockEmptyPush = true;           // 이 세션에서는 다시 묻지 않고 계속 막는다
        setChip('보호됨', 'err');
        return;
      }
    }
  }
  setChip('저장 중', 'busy');
  const rev = newRev();
  const payloadStr = JSON.stringify(blob);
  const myProblems = blobStats(blob).problems;
  const docData = {
    version:   4,
    rev,
    device:    deviceLabel(),
    updatedAt: serverTimestamp(),
    updatedAtMs: Date.now(),
    payload:   payloadStr
  };
  // ── 안전본(safePayload) ──────────────────
  // 문서는 덮어쓰기라 이력이 없다. 그래서 '지금까지 본 것 중 가장 완전한 스냅샷'을
  // 같은 문서에 한 벌 더 들고 다닌다. 잘못된 payload가 올라와도 이건 남는다.
  //  · 내 것이 서버 안전본보다 문제 수가 많거나 같을 때만 갱신 → 빈 상태가 안전본을 밀어내지 못한다
  //  · 확인에 실패하면(오프라인 등) 손대지 않는다 — merge 저장이라 기존 안전본이 그대로 남는다
  const SAFE_MAX = 450000;   // 문서 1MB 제한 안에서 최신본+안전본 두 벌이 들어가게
  if(payloadStr.length > SAFE_MAX){
    // 이 payload 하나만으로도 벅차다 → 안전본은 자리를 비워 쓰기 실패를 막는다
    docData.safePayload = deleteField();
    docData.safeAt = deleteField();
    docData.safeDevice = deleteField();
    docData.safeProblems = deleteField();
    console.warn('[sync] payload가 커서 서버 안전본을 보관하지 않습니다 — 백업 파일을 받아두세요');
  }else if(myProblems > 0){
    try{
      const cur = await getDoc(ref());
      const d = cur.exists() ? cur.data() : null;
      const curSafe = (d && d.safePayload) ? (d.safeProblems || 0) : -1;
      if(myProblems >= curSafe){
        docData.safePayload  = payloadStr;
        docData.safeAt       = Date.now();
        docData.safeDevice   = deviceLabel();
        docData.safeProblems = myProblems;
      }
    }catch(_){ /* 확인 실패 → 기존 안전본을 그대로 둔다 */ }
  }
  try{
    // merge: 이번에 쓰지 않는 필드(안전본 등)를 지우지 않는다 — setDoc 기본값은 문서 통째 교체다
    await setDoc(ref(), docData, { merge: true });
    lastRev = rev;
    await setMeta({ uid, syncedHash: hash, syncedRev: rev, localTouchedAt: Date.now() });
    setChip('동기화됨', 'ok');
  }catch(e){
    // 오프라인이면 Firestore가 큐에 쌓아두었다가 복구 시 보냅니다
    console.warn('[sync] 업로드 실패:', e.code || e.message);
    setChip('오프라인', 'err');
    warnFirestoreSetup(e);
  }
}

// ── 다운로드(원격 → 로컬) ───────────────────
async function pull(remote){
  // 받는 쪽이 줄어드는 변경이면, 적용 전에 이 기기 상태를 버전으로 남겨둔다.
  // (다른 기기가 잘못 올린 걸 받아도 이 기기에 되돌릴 지점이 남는다)
  try{
    const ls = blobStats(buildBlob()), rs = blobStats(remote.blob);
    if(ls.problems > rs.problems || ls.checked > rs.checked)
      await createVersion('서버 변경 적용 전 자동 저장');
  }catch(_){}
  suppress++;
  try{
    await applyBlob(remote.blob);
    lastRev = remote.rev;
    await setMeta({ uid, syncedHash: hashOf(buildBlob()), syncedRev: remote.rev, localTouchedAt: Date.now() });
  } finally { suppress--; }
  setChip('동기화됨', 'ok');
}

// ── 진도 합집합 병합 ────────────────────────
// 체크된 진도는 양쪽 다 살리고, 과목 설정·문제 데이터는 더 최근 쪽을 씁니다.
function mergeBlobs(local, remote, remoteIsNewer){
  const base = JSON.parse(JSON.stringify(remoteIsNewer ? remote : local));
  const prog = {};
  for(const k in (local.progress  || {})) if(local.progress[k])  prog[k] = true;
  for(const k in (remote.progress || {})) if(remote.progress[k]) prog[k] = true;
  base.progress = prog;
  // 풀이 날짜 기록도 합집합: 같은 문제(pid)면 양쪽 날짜를 모두 살린다.
  base.log = mergeLog(local.log || {}, remote.log || {});
  // 하루 한 줄 기록: 빈 값이 덮지 못하게 병합, 둘 다 있으면 더 최근(remote) 우선
  base.dayNotes = mergeNotes(local.dayNotes || {}, remote.dayNotes || {}, remoteIsNewer);
  return base;
}
// 하루 기록 병합 — 날짜별 단일 문자열. 빈 값은 상대의 기록을 지우지 않는다.
function mergeNotes(a, b, remoteIsNewer){
  const out = { ...a };
  for(const ds in b){ if((b[ds] || '').trim()) out[ds] = b[ds]; }
  // 양쪽 다 값이 있고 다르면, 더 최근 쪽을 우선
  for(const ds in a){
    const va = (a[ds] || '').trim(), vb = (b[ds] || '').trim();
    if(va && vb && va !== vb) out[ds] = remoteIsNewer ? b[ds] : a[ds];
  }
  return out;
}
// LOG 병합 — pid별로 날짜 배열을 합집합. 메타(subj/ci/type/num/ch)는 더 최근 것 우선.
function mergeLog(a, b){
  const out = {};
  const pids = new Set([...Object.keys(a), ...Object.keys(b)]);
  for(const pid of pids){
    const ea = a[pid], eb = b[pid];
    if(ea && eb){
      const dates = Array.from(new Set([...(ea.dates||[]), ...(eb.dates||[])])).sort();
      out[pid] = { ...ea, ...eb, dates };
    }else{
      out[pid] = ea || eb;
    }
  }
  return out;
}

// ── 충돌 모달 ───────────────────────────────
// ── 자동 합치기 ─────────────────────────────
// 대부분의 '서버와 다름'은 사람이 고를 필요가 없다. 진도·기록은 합집합으로 합쳐지고
// 과목·문제 데이터는 더 최근 쪽을 쓰면 되기 때문이다. 그래서 손실이 없는 경우엔
// 묻지 않고 바로 합친다. 묻는 건 정말 잃을 게 있는 경우만:
//   · 한쪽이 비어 있음 (지워버릴 위험)
//   · 더 최근 쪽이 문제를 더 적게 갖고 있음 (덮어쓰면 문제가 사라짐)
function canAutoMerge(local, remote, localTouchedAt){
  const ls = blobStats(local), rs = blobStats(remote.blob);
  if(ls.problems === 0 || rs.problems === 0) return false;
  const remoteNewer = remote.at > (localTouchedAt || 0);
  const winner = remoteNewer ? rs : ls, loser = remoteNewer ? ls : rs;
  return winner.problems >= loser.problems;
}
async function autoMerge(local, remote, localTouchedAt){
  const remoteNewer = remote.at > (localTouchedAt || 0);
  const merged = mergeBlobs(local, remote.blob, remoteNewer);
  try{ await createVersion('자동 합치기 전 저장'); }catch(_){}   // 되돌릴 지점은 남긴다
  reconciled = true;
  suppress++;
  try{ await applyBlob(merged); } finally { suppress--; }
  await push();
  subscribe();
  showToast('🤝 다른 기기 변경을 합쳤어요 — 체크 ' + countChecked(merged) + '개');
}
/** 합칠 수 있으면 합치고, 아니면 사용자에게 묻는다 */
async function mergeOrAsk(local, remote, localTouchedAt){
  if(canAutoMerge(local, remote, localTouchedAt)){ await autoMerge(local, remote, localTouchedAt); return; }
  showConflict(local, remote, localTouchedAt);
}

function showConflict(local, remote, localTouchedAt){
  // buildBlob()은 S·SUBJECTS·DATA를 참조로 담으므로, 모달이 떠 있는 동안
  // 로컬 상태가 바뀌어도 흔들리지 않도록 스냅샷을 떠 둡니다.
  pendingConflict = { local: JSON.parse(JSON.stringify(local)), remote, localTouchedAt };
  document.getElementById('cf-local').innerHTML =
    '<b>📱 이 기기</b> (' + escapeHtml(deviceLabel()) + ')<br>' +
    '체크 ' + countChecked(local) + '개<br>' +
    '<span style="color:var(--text3);">' + fmtTime(localTouchedAt) + '</span>';
  document.getElementById('cf-remote').innerHTML =
    '<b>☁️ 서버</b> (' + escapeHtml(remote.device) + ')<br>' +
    '체크 ' + countChecked(remote.blob) + '개<br>' +
    '<span style="color:var(--text3);">' + fmtTime(remote.at) + '</span>';
  // 충돌 해결은 사용자 입력이 필요하므로 로그인 진행 오버레이는 걷어 모달이 보이게 한다.
  document.documentElement.classList.remove('logging-in');
  document.getElementById('conflict-modal').style.display = 'flex';
  setChip('확인 필요', 'busy');
}

window.resolveConflict = async function(choice){
  const c = pendingConflict;
  if(!c) return;
  document.getElementById('conflict-modal').style.display = 'none';
  pendingConflict = null;
  reconciled = true;

  if(choice === 'remote'){
    await pull(c.remote);
    showToast('☁️ 서버 데이터로 맞췄어요');
  }else if(choice === 'local'){
    lastRev = null;
    await push();
    showToast('📱 이 기기 데이터로 맞췄어요');
  }else{ // merge
    const remoteNewer = c.remote.at > (c.localTouchedAt || 0);
    const merged = mergeBlobs(c.local, c.remote.blob, remoteNewer);
    suppress++;
    try{ await applyBlob(merged); } finally { suppress--; }
    await push();
    showToast('🤝 합쳤어요 — 체크 ' + countChecked(merged) + '개');
  }
  subscribe();
  // 로그인 중 충돌을 해결한 경우, 이제 화면을 새로고침한다.
  if(finishLoginReload()) return;
};

// ── 최초 조정 ───────────────────────────────
async function reconcile(){
  setChip('동기화 중', 'busy');
  const local = buildBlob();
  const localHash = hashOf(local);
  const meta = await getMeta();
  const sameAccount = meta && meta.uid === uid;

  let snap;
  try{ snap = await getDoc(ref()); }
  catch(e){
    console.warn('[sync] 원격 조회 실패:', e.code || e.message);
    setChip('오프라인', 'err');
    warnFirestoreSetup(e);
    reconciled = true; subscribe(); return;
  }

  const remote = snap.exists() ? unpack(snap) : null;

  // 원격에 아무것도 없음 → 이 기기 상태를 올림
  if(!remote){
    reconciled = true;
    lastRev = null;
    await push();
    subscribe();
    return;
  }

  // 이 기기에서 이 계정으로 처음 동기화 — 공통 조상이 없음
  if(!sameAccount){
    if(isEmptyish(local)){
      // 로컬이 사실상 비어 있으면(문제·진도·기록 전부 없음) 그냥 서버 것을 받으면 됩니다.
      // 체크만 0인 경우는 등록해 둔 문제가 날아갈 수 있으니 물어본다.
      reconciled = true;
      await pull(remote);
      subscribe();
      showToast('☁️ 서버에서 불러왔어요');
    }else{
      await mergeOrAsk(local, remote, null);
    }
    return;
  }

  const localChanged  = localHash !== meta.syncedHash;
  const remoteChanged = remote.rev !== meta.syncedRev;

  if(localChanged && remoteChanged){
    await mergeOrAsk(local, remote, meta.localTouchedAt);
    return;
  }

  if(remoteChanged && isEmptyish(remote.blob) && !isEmptyish(local)){
    showConflict(local, remote, meta.localTouchedAt);   // 빈 서버가 내 데이터를 지우지 않게
    return;
  }
  reconciled = true;
  if(remoteChanged){
    await pull(remote);
    showToast('☁️ 다른 기기의 변경을 받았어요');
  }else if(localChanged){
    await push();
  }else{
    lastRev = remote.rev;
    setChip('동기화됨', 'ok');
  }
  subscribe();
}

// ── 실시간 구독 ─────────────────────────────
function subscribe(){
  if(unsubDoc) unsubDoc();
  unsubDoc = onSnapshot(ref(), snap => {
    if(!snap.exists()) return;
    if(snap.metadata.hasPendingWrites) return;   // 우리가 방금 쓴 것
    const remote = unpack(snap);
    if(!remote || remote.rev === lastRev) return; // 이미 반영됨
    // 안전장치: 서버가 빈 상태로 바뀌었는데 이 기기엔 데이터가 있으면 바로 지우지 않고 물어본다
    const localNow = buildBlob();
    if(isEmptyish(remote.blob) && !isEmptyish(localNow)){
      getMeta().then(m => showConflict(localNow, remote, m && m.localTouchedAt));
      return;
    }
    pull(remote)
      .then(() => showToast('☁️ 다른 기기의 변경을 받았어요'))
      .catch(e => { console.warn('[sync] 적용 실패:', e.message); setChip('동기화 오류', 'err'); });
  }, err => {
    console.warn('[sync] 구독 오류:', err.code || err.message);
    setChip('오프라인', 'err');
    warnFirestoreSetup(err);
  });
}

// ── 로그인 / 로그아웃 ───────────────────────
// 로그인 진행 중 화면 표시/해제. 로그인하는 동안 실제 앱 대신 "로그인 중" 오버레이를 덮는다.
let popupWatchdog = null;
function beginLoginProgress(mode){
  try{
    sessionStorage.setItem('pendingLogin', String(Date.now()));
    sessionStorage.setItem('pendingLoginMode', mode || 'popup');
  }catch(_){}
  document.documentElement.classList.add('logging-in');
}
function cancelLoginProgress(){
  clearTimeout(popupWatchdog); popupWatchdog = null;
  try{ sessionStorage.removeItem('pendingLogin'); sessionStorage.removeItem('pendingLoginMode'); }catch(_){}
  document.documentElement.classList.remove('logging-in');
}
// 사용자가 "로그인 중" 화면에서 직접 빠져나올 수 있는 탈출구.
// 팝업이 결과를 못 돌려주고 닫히면 이 화면에 영영 갇히기 때문에 반드시 필요하다.
window.cancelLogin = function(){
  cancelLoginProgress();
  setChip('로그인', '');
  window.showEntryGate?.();      // 아직 진입 방식을 못 고른 상태면 선택 화면으로 되돌린다
  showToast('로그인을 취소했어요');
};

// 리디렉션(signInWithRedirect)은 저장소를 분리하는 브라우저(iOS 사파리 등)에서
// 'auth/missing-initial-state'로 죽는다 — 구글 로그인 뒤 돌아오면 흰 화면에
// "Unable to process request due to missing initial state" 만 남고 앱으로 못 돌아온다.
// 그래서 기본은 팝업이고, 팝업 자체가 불가능한 환경(인앱 브라우저·임베드)에서만 리디렉션을 쓴다.
function inAppBrowser(){
  const ua = navigator.userAgent || '';
  return /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER|DaumApps|everytimeApp|; wv\)/i.test(ua);
}
function preferRedirect(){
  if(redirectBroken()) return false;        // 이 브라우저에서 리디렉션이 깨진 걸 이미 봤다
  if(inAppBrowser()) return true;           // 인앱 브라우저는 팝업이 막히는 경우가 많다
  try{ if(window.top !== window.self) return true; }catch(_){ return true; }
  return false;
}
// 리디렉션이 실패한 브라우저는 기억해 두고 다시는 그 길로 보내지 않는다.
const REDIRECT_BROKEN_KEY = 'authRedirectBroken';
const REDIRECT_TRY_KEY = 'authRedirectTry';
function redirectBroken(){
  try{ return localStorage.getItem(REDIRECT_BROKEN_KEY) === '1'; }catch(_){ return false; }
}
function markRedirectBroken(){
  try{ localStorage.setItem(REDIRECT_BROKEN_KEY, '1'); }catch(_){}
}
async function loginByRedirect(provider){
  try{
    beginLoginProgress('redirect');
    // 리디렉션은 실패해도 우리 앱으로 안 돌아올 수 있다(구글 핸들러 페이지에 흰 화면으로 멈춤).
    // 그래서 '떠났다'는 표시를 미리 남겨 두고, 다음에 앱이 열릴 때 성패를 판정한다.
    try{ localStorage.setItem(REDIRECT_TRY_KEY, String(Date.now())); }catch(_){}
    await signInWithRedirect(auth, provider);
  }catch(e){
    cancelLoginProgress();
    setChip('로그인', '');
    window.showEntryGate?.();
    console.warn('[sync] 리디렉션 로그인 실패:', e.code || e.message);
    alert('로그인 창으로 이동하지 못했습니다.\n\n' + (e.code || e.message || '') +
          '\n잠시 뒤 다시 시도해 주세요.');
  }
}
// 새 로그인이 끝났을 때의 마무리.
// 팝업으로 로그인했으면 페이지가 그대로라 한 번 새로고침해 깨끗한 상태로 보여준다.
// 리디렉션이었다면 방금 페이지가 새로 뜬 참이고 동기화 적용이 UI를 다시 그렸으므로,
// 또 새로고침하면 로딩만 한 번 더 보일 뿐이다 — 오버레이만 걷는다.
function finishLoginReload(){
  let pending=null, mode='popup';
  try{
    pending = sessionStorage.getItem('pendingLogin');
    mode = sessionStorage.getItem('pendingLoginMode') || 'popup';
  }catch(_){}
  if(!pending) return false;
  if(mode === 'redirect'){ cancelLoginProgress(); return false; }
  try{ sessionStorage.removeItem('pendingLogin'); sessionStorage.removeItem('pendingLoginMode'); }catch(_){}
  location.reload();
  return true;
}

async function login(){
  setChip('로그인 중', 'busy');
  beginLoginProgress();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  // 모바일·인앱 브라우저는 팝업이 결과를 못 돌려주는 일이 잦아 처음부터 페이지 이동 방식으로
  if(preferRedirect()){ await loginByRedirect(provider); return; }

  // 팝업 감시 — 팝업이 조용히 닫혀 promise가 영영 안 끝나는 경우가 있다.
  // 그때 "로그인 중" 화면에 갇히지 않게, 일정 시간 뒤 사용자에게 길을 터준다.
  clearTimeout(popupWatchdog);
  popupWatchdog = setTimeout(() => {
    if(uid) return;                       // 이미 로그인됐으면 할 일 없음
    cancelLoginProgress();
    setChip('로그인', '');
    window.showEntryGate?.();
    if(redirectBroken()){
      showToast('로그인이 완료되지 않았어요 — 다시 시도해 주세요');
      return;
    }
    if(confirm('로그인이 완료되지 않았어요.\n(구글 창이 그냥 닫혔을 수 있어요)\n\n' +
               '이 페이지에서 바로 이동하는 방식으로 다시 시도할까요?')){
      loginByRedirect(new GoogleAuthProvider());
    }
  }, 60000);

  try{
    await signInWithPopup(auth, provider);
    clearTimeout(popupWatchdog); popupWatchdog = null;
  }catch(e){
    clearTimeout(popupWatchdog); popupWatchdog = null;
    // 모바일에서 팝업이 막히는 경우가 많아 리디렉션으로 대체 (진행 화면 유지)
    if(['auth/popup-blocked','auth/cancelled-popup-request',
        'auth/operation-not-supported-in-this-environment','auth/internal-error'].includes(e.code)){
      if(!redirectBroken()){ await loginByRedirect(provider); return; }
      cancelLoginProgress();
      setChip('로그인', '');
      window.showEntryGate?.();
      alert('로그인 팝업이 열리지 않았어요.\n\n브라우저의 팝업 차단을 해제하거나,\n' +
            '사파리 설정 → 팝업 차단을 끄고 다시 시도해 주세요.');
      return;
    }
    // 사용자가 직접 창을 닫은 경우엔 조용히 앱으로 돌아간다(리디렉션으로 끌고 가지 않는다)
    if(e.code === 'auth/popup-closed-by-user'){
      cancelLoginProgress();
      setChip('로그인', '');
      window.showEntryGate?.();
      showToast('로그인 창이 닫혔어요 — 다시 시도해 주세요');
      return;
    }
    // 실패/취소 → 진행 화면 해제하고 앱으로 복귀
    cancelLoginProgress();
    window.showEntryGate?.();
    console.warn('[sync] 로그인 실패:', e.code || e.message);
    setChip('로그인', '');
    // 콘솔 설정 누락은 원인이 화면에 안 드러나면 찾기 어려우므로 해결 방법까지 안내합니다
    const guide = {
      'auth/operation-not-allowed':
        'Google 로그인이 아직 켜져 있지 않습니다.\n\n' +
        'Firebase 콘솔 → Authentication → Sign-in method →\n' +
        'Google → 사용 설정 → 지원 이메일 선택 → 저장',
      'auth/unauthorized-domain':
        '이 도메인(' + location.hostname + ')이 Firebase에 등록되어 있지 않습니다.\n\n' +
        'Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에\n' +
        location.hostname + ' 을 추가해주세요.',
      'auth/configuration-not-found':
        'Authentication이 아직 시작되지 않았습니다.\n\n' +
        'Firebase 콘솔 → Authentication → 시작하기 를 먼저 눌러주세요.'
    }[e.code];
    if(guide) alert(guide);
    else if(e.code) showToast('로그인 실패 — ' + e.code);
  }
}

// 동기화 칩은 이제 상태 표시 + "지금 동기화"만 담당합니다(로그아웃은 별도 버튼).
window.onSyncChipClick = function(){
  if(!uid){ login(); return; }
  push().then(() => showToast('☁️ 최신 상태로 맞췄어요')).catch(() => {});
};

// 로그인 상태에서만 로그아웃 버튼을 보입니다.
function setLogoutBtn(show){
  const b = document.getElementById('sync-logout');
  if(b) b.style.display = show ? '' : 'none';
}

// ── 진입점 ──────────────────────────────────
window.CloudSync = {
  schedulePush(){
    if(!uid || suppress > 0 || !reconciled) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, PUSH_DEBOUNCE_MS);
  },
  // 로그아웃(동기화 중단). 로컬 데이터 삭제 여부는 호출 측(doLogout)이 결정합니다.
  signOut(){ return signOut(auth); },
  // 지금 즉시 업로드
  syncNow(){ return uid ? push() : Promise.resolve(); },
  // 서버에 저장된 덩어리를 그대로 읽어온다 (백업 파일로 내보내기용)
  async fetchRemote(){
    if(!uid) return null;
    const snap = await getDoc(ref());
    if(!snap.exists()) return null;
    return unpack(snap);
  },
  // 서버가 따로 들고 있는 '안전본' — 최신본이 망가져도 이건 남아 있다
  async fetchSafe(){
    if(!uid) return null;
    const snap = await getDoc(ref());
    if(!snap.exists()) return null;
    const d = snap.data();
    if(!d || !d.safePayload) return null;
    try{
      return { blob: validateBlob(JSON.parse(d.safePayload)),
               at: d.safeAt || 0, device: d.safeDevice || '', problems: d.safeProblems || 0 };
    }catch(e){ return null; }
  },
  isLoggedIn(){ return !!uid; },
  // 지금 상태가 서버에 올라가 있는가 (로그아웃 전에 확인)
  async isSynced(){
    if(!uid) return false;
    try{
      const meta = await getMeta();
      return !!(meta && meta.uid === uid && meta.syncedHash === hashOf(buildBlob()));
    }catch(_){ return false; }
  }
};

// 리디렉션으로 돌아온 경우의 결과 처리 — 실패하면 '로그인 중' 화면을 걷고 알려준다.
getRedirectResult(auth).catch(e => {
  const code = e.code || '';
  console.warn('[sync] 리디렉션 결과 실패:', code || e.message);
  cancelLoginProgress();
  setChip('로그인', '');
  window.showEntryGate?.();
  if(code === 'auth/missing-initial-state' || /missing initial state/i.test(e.message || '')){
    // 이 브라우저는 리디렉션 방식이 통하지 않는다 → 다음부터는 팝업으로만 간다
    markRedirectBroken();
    alert('이 브라우저에서는 페이지 이동 방식 로그인이 막혀 있어요.\n' +
          '(사파리 등 저장소를 분리하는 브라우저에서 생기는 문제입니다)\n\n' +
          '다음부터는 팝업 창 방식으로 로그인합니다. 다시 한 번 눌러 주세요.');
    return;
  }
  showToast('로그인이 완료되지 않았어요 — 다시 시도해 주세요');
});

onAuthStateChanged(auth, async user => {
  // 앱의 최초 로드(init)가 끝난 뒤에 조정해야 buildBlob()이 올바른 상태를 봅니다
  await window.__appReady.catch(() => {});

  if(unsubDoc){ unsubDoc(); unsubDoc = null; }
  clearTimeout(pushTimer);
  reconciled = false;
  lastRev = null;

  if(!user){
    uid = null;
    currentEmail = '';
    setChip('로그인', '');
    setUserLabel('');
    setLogoutBtn(false);
    cancelLoginProgress();
    // 리디렉션으로 떠났는데 로그인 안 된 채 돌아왔다 = 그 경로가 이 브라우저에서 깨졌다.
    // (사파리 등에서 'missing initial state' 흰 화면을 보고 수동으로 돌아온 경우 포함)
    let tried = null;
    try{ tried = localStorage.getItem(REDIRECT_TRY_KEY); }catch(_){}
    if(tried){
      try{ localStorage.removeItem(REDIRECT_TRY_KEY); }catch(_){}
      if(Date.now() - Number(tried) < 30*60*1000){
        markRedirectBroken();
        setTimeout(()=>alert('로그인이 완료되지 않았어요.\n\n' +
          '이 브라우저에서는 페이지 이동 방식이 막혀 있어서(사파리 등),\n' +
          '다음부터는 팝업 창 방식으로 로그인합니다.\n다시 한 번 로그인을 눌러 주세요.'), 400);
      }
    }
    return;
  }
  uid = user.uid;
  currentEmail = user.email || '';
  try{ localStorage.removeItem(REDIRECT_TRY_KEY); }catch(_){}   // 리디렉션이 제대로 돌아왔다
  window.markEntryCloud?.();     // 로그인 성공 = 진입 방식 선택 완료
  refreshUserLabel();
  setLogoutBtn(true);
  try{
    await reconcile();
  }catch(e){
    console.warn('[sync] 조정 실패:', e.message);
    setChip('동기화 오류', 'err');
  }
  refreshUserLabel();
  // 충돌 모달이 떠 있으면 사용자가 해결한 뒤(resolveConflict)에 처리한다.
  if(pendingConflict) return;
  // 새 로그인이면 여기서 화면을 새로고침한다. (새로고침 후 페이지에서 이름 입력을 받음)
  if(finishLoginReload()) return;
  // 조정으로 원격 이름을 받았을 수 있으니 라벨을 한 번 더 맞추고,
  // 그래도 이름이 없으면 구글 표시이름을 기본값으로 입력을 받습니다.
  if(typeof window.ensureUserName === 'function') window.ensureUserName(user.displayName || '');
});
