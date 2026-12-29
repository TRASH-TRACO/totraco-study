// ══════════════════════════════════════════
// 마지막으로 보던 화면 기억 (이 기기 로컬 · 동기화 대상 아님)
// ══════════════════════════════════════════
const VIEW_KEY='ui_view';
let _pendingDay=null;   // 복원용: 렌더 중 goSubj가 curDay를 지우므로 따로 들고 있는다
function saveView(){
  try{
    localStorage.setItem(VIEW_KEY, JSON.stringify({
      nav:curNav, subj:curSubj, view:curView, day:curDay,
      calY:calYear, calM:calMonth, calSel:calSelDate
    }));
  }catch(_){}
}
/** 저장된 화면 상태를 전역에 복원(검증 포함). init에서 렌더 전에 호출. */
function loadSavedView(){
  let v=null;
  try{ const s=localStorage.getItem(VIEW_KEY); if(s)v=JSON.parse(s); }catch(_){}
  if(!v||typeof v!=='object')return;
  const ids=SUBJECTS.map(s=>s.id);
  if(v.nav==='study'||v.nav==='cal'||v.nav==='wrong'||v.nav==='todo') curNav=v.nav;   // setup은 모달이라 탭 복원 대상 아님
  if(v.subj==='all'||ids.includes(v.subj)) curSubj=v.subj;
  if(v.view==='day'||v.view==='chap'||v.view==='set') curView=v.view;
  _pendingDay=(typeof v.day==='number')?v.day:null;   // 실제 적용·검증은 restoreView에서
  if(typeof v.calY==='number') calYear=v.calY;
  if(typeof v.calM==='number'&&v.calM>=0&&v.calM<=11) calMonth=v.calM;
  if(typeof v.calSel==='string') calSelDate=v.calSel;
}
/** 렌더가 끝난 뒤 DOM에 화면 상태 반영(뷰 토글·선택 일자·활성 탭). */
function restoreView(){
  goView(curView);   // 일차별/장별 토글 반영
  // 선택했던 일자 패널 복원 — 그 일자에 배정된 문제가 아직 있을 때만
  if(_pendingDay!=null){
    const dm=getDM();
    if(dm && dm[_pendingDay] && dm[_pendingDay].length) selDay(_pendingDay);
  }
  goNav(curNav);     // 활성 탭 반영 (cal이면 renderCalendar가 저장된 월·선택날짜 사용)
}

async function init(){
  applyThemeIcon();
  try{ const t=await idbGet('app_title'); if(typeof t==='string'&&t.trim()) appTitle=t.trim(); }catch(_){}
  await loadUserName();
  try{ const ps=await idbGet('plan_snapshot'); if(ps&&typeof ps==='object') PLAN_SNAPSHOT=ps; }catch(_){}
  renderAppTitle();
  await loadSubjectsConfig();
  await fetchData();
  await loadData();
  await loadState();
  await loadLog();
  await loadDayNotes();
  await loadRetries();
  await loadRetryDone();
  await loadDoing();
  await loadSets();
  await loadWeights();
  await loadTodos();
  // ── 불완전 로드 감지 ──────────────────────
  // 과목 설정(subjects_config)만 못 읽어도 SUBJECTS가 빈 배열이 되고, 그러면 문제 데이터가
  // 통째로 안 실린 상태가 된다. 그게 클라우드로 올라가면 서버 데이터까지 날아간다.
  // 진도·기록은 남아 있는데 과목만 0이면 '정상적인 빈 상태'가 아니므로 업로드를 막는다.
  if(!SUBJECTS.length && (Object.keys(S).length || Object.keys(LOG).length)){
    window.__loadIncomplete = true;
    console.warn('[boot] 과목 설정을 읽지 못했습니다 — 동기화 업로드를 중단합니다');
    setTimeout(()=>{
      alert('⚠️ 저장된 과목 설정을 읽지 못했습니다.\n\n' +
            '진도 기록은 남아 있는데 과목 목록이 비어 있어요. 이 상태가 서버로 올라가면\n' +
            '클라우드 데이터까지 지워지기 때문에 자동 업로드를 멈춰 두었습니다.\n\n' +
            '새로고침하거나, 로그인 후 「버전 관리 → ☁️ 서버 것 내보내기」로 서버 백업을 먼저 받아두세요.');
    },600);
  }
  if(ensurePids()) await saveAllSubjData();  // 기존 문제에 고유 ID 채우기(최초 1회 마이그레이션)
  // 재수강이 사라졌는데 그게 밀어놓은 일차만 남은 잔재를 정리한다
  if(healRetryDays()){ await saveAllSubjData(); await saveRetries(); }
  // 옛 삽입 방식으로 꼬리에 1문제짜리 일차가 줄줄이 남은 계획을 현재 규칙으로 다시 묶는다
  if(repackRetryDays()) await saveAllSubjData();
  buildMaps();
  loadSavedView();   // 마지막으로 보던 화면을 렌더 전에 전역으로 복원
  const now=new Date();document.getElementById('today-date').textContent=`${now.getFullYear()}. ${now.getMonth()+1}. ${now.getDate()}`;
  buildDG();updateProgress();
  renderStudyTabs();renderProgressCards();renderFooterBtns();updateProgress();
  document.getElementById('hdr-sub-names').textContent=SUBJECTS.map(s=>s.name).join(' · ');
  applyEntryGate();
  refreshOnboarding();
  restoreView();         // 뷰 토글·선택 일자·활성 탭을 DOM에 반영
  autoVersionDaily();    // 되돌릴 지점이 하나도 없는 상태를 막는다 (하루 1회 자동 버전)
  remindBackup();        // 파일 백업을 너무 오래 안 받았으면 한 번 알려준다
  updateEmptyStates();   // 문제가 없으면 학습 탭에 안내(+과목 설정 버튼)를 띄운다
  // 모든 렌더가 끝났으니 앱을 드러낸다 (깜빡임 방지용 booting 해제)
  document.documentElement.classList.remove('booting');
  // 과목 설정 모달은 첫 진입에 자동으로 띄우지 않는다.
  //  - 진입 게이트(.gate, z-index 200)보다 모달(z-index 1000)이 위라 로그인 선택 화면을 통째로 가렸다.
  //  - 로그인 사용자는 부팅 시점에 아직 클라우드 데이터를 못 받아 hasAnyProblems()가 false라,
  //    데이터가 있는데도 모달이 먼저 떴다.
  // 문제가 없을 땐 학습 탭의 빈 화면 안내('과목 설정으로 가기')가 같은 역할을 한다.
}
// 클라우드 동기화 모듈이 최초 로드 완료를 기다릴 수 있도록 promise를 노출
// init이 실패로 끝나더라도 앱이 계속 숨겨지지 않도록 booting은 반드시 해제한다.
window.__appReady = init().finally(()=>{document.documentElement.classList.remove('booting');});
