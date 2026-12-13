// ══════════════════════════════════════════
// 사용자 이름 (로그인 후 1회 수집 · 동기화됨)
// ══════════════════════════════════════════
let userName='';
async function loadUserName(){
  try{ const n=await idbGet('user_name'); if(typeof n==='string') userName=n; }catch(_){}
}
window.getUserName=()=>userName;

/** 로그인 직후 이름이 없으면 입력 모달을 띄운다(구글 표시이름을 기본값으로). */
function ensureUserName(googleName){
  if(userName&&userName.trim())return;
  const inp=document.getElementById('name-input');
  if(inp)inp.value=(googleName||'').trim();
  const m=document.getElementById('name-modal');
  if(m)m.style.display='flex';
  setTimeout(()=>{ if(inp)inp.focus(); },100);
}
window.ensureUserName=ensureUserName;

async function saveUserName(){
  const inp=document.getElementById('name-input');
  const v=(inp?inp.value:'').trim();
  if(!v){ closeNameModal(); return; }
  userName=v;
  try{ await idbSet('user_name', userName); }catch(_){}
  closeNameModal();
  if(typeof window.__refreshUserLabel==='function') window.__refreshUserLabel();
  if(window.CloudSync&&window.CloudSync.schedulePush) window.CloudSync.schedulePush();
  showToast('반가워요, '+v+'님!');
}
function skipUserName(){ closeNameModal(); }
function closeNameModal(){ const m=document.getElementById('name-modal'); if(m)m.style.display='none'; }
window.saveUserName=saveUserName;
window.skipUserName=skipUserName;

// ══════════════════════════════════════════
// 로그아웃 — 이 기기 데이터는 지우는 게 기본
// ══════════════════════════════════════════
// 로그아웃은 "이 기기에서 내 계정을 뗀다"는 뜻이라, 기기에 데이터를 남기지 않는 게 자연스럽다.
// 클라우드에는 그대로 있어서 다시 로그인하면 돌아온다.
// 다만 아직 서버에 못 올린 변경이 있으면 그건 진짜로 사라지므로, 그때만 한 번 더 확인한다.
function openLogoutModal(){ doLogout(); }   // 옛 호출 호환 — 선택 모달은 없앴다
function closeLogoutModal(){ const m=document.getElementById('logout-modal'); if(m)m.style.display='none'; }
window.openLogoutModal=openLogoutModal;
window.closeLogoutModal=closeLogoutModal;

async function doLogout(){
  if(!confirm('로그아웃할까요?\n이 기기에 저장된 데이터는 지워지고, 다시 로그인하면 클라우드에서 불러옵니다.'))return;
  // 1) 안 올라간 변경이 있으면 먼저 올린다
  showToast('동기화 확인 중…');
  try{ await window.CloudSync?.syncNow?.(); }catch(_){}
  let synced=true;
  try{ synced = await (window.CloudSync?.isSynced?.() ?? Promise.resolve(true)); }catch(_){ synced=false; }
  if(!synced){
    const go=confirm('⚠️ 아직 서버에 올리지 못한 변경이 있어요(오프라인이거나 동기화가 막힌 상태).\n\n' +
                     '지금 로그아웃하면 그 변경은 이 기기에서 사라집니다.\n' +
                     '[취소]를 누르고 백업 파일을 받아두는 걸 권합니다.\n\n그래도 로그아웃할까요?');
    if(!go)return;
  }
  // 2) 동기화 중단
  try{ await window.CloudSync?.signOut?.(); }catch(_){}
  // 3) 이 기기 데이터 삭제 후 깨끗한 상태로 새로고침
  try{ await idbClear(); }catch(_){}
  try{ localStorage.clear(); }catch(_){}
  try{ sessionStorage.clear(); }catch(_){}
  showToast('로그아웃했어요');
  setTimeout(()=>location.reload(), 400);
}
window.doLogout=doLogout;

function showToast(msg){const t=document.getElementById('toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2500);}


// ══════════════════════════════════════════
// 데이터 로드
// ══════════════════════════════════════════
// 공개 서비스에서는 예시 데이터를 주입하지 않는다.
// 사용자가 직접 등록한 과목·문제만 다루며, 저장된 값은 loadData()가 읽는다.
async function fetchData(){
  SUBJECTS.forEach(s=>{ if(!DEFAULTS[s.id]) DEFAULTS[s.id]=[]; });
  syncLegacy();
}
