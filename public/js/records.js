// ══════════════════════════════════════════
// 문제 고유 ID(pid) + 풀이 날짜 기록(LOG)
// ══════════════════════════════════════════
// 문제 튜플은 [번호, 일차, pid] 형태. pid는 문제를 추가·수정·재배정해도 바뀌지 않는
// 고유값이라, "언제 이 문제를 풀었는지" 기록을 문제 편집과 무관하게 유지할 수 있다.
// LOG[pid] = { subj, ci, type, num, ch, dates:['YYYY-MM-DD', ...] }
//   dates: 완료 체크한 날짜들(회독을 거치며 여러 날이 쌓일 수 있다). 캘린더는 이걸 날짜별로 뒤집어 보여준다.
let LOG={};
// 하루 한 줄 기록 — DAYNOTES['YYYY-MM-DD'] = '메모(20자 이내)'
const DAYNOTE_MAX=20;
let DAYNOTES={};
let _pidSeq=0;
function newPid(){
  _pidSeq=(_pidSeq+1)&0xffff;
  return 'p'+Date.now().toString(36)+_pidSeq.toString(36)+Math.random().toString(36).slice(2,5);
}
// 로컬 날짜 기준 YYYY-MM-DD (UTC로 밀리면 사용자 달력과 하루 어긋날 수 있어 로컬로 계산)
function todayStr(d){
  const t=d||new Date();
  const y=t.getFullYear(),m=String(t.getMonth()+1).padStart(2,'0'),day=String(t.getDate()).padStart(2,'0');
  return y+'-'+m+'-'+day;
}
/** 모든 문제 튜플에 pid가 있도록 채운다. 하나라도 새로 채웠으면 true. */
function ensurePids(){
  let changed=false;
  SUBJECTS.forEach(s=>{
    const data=DATA[s.id]||[];
    data.forEach(ch=>{
      s.cols.forEach(col=>{
        const arr=ch[col.key];
        if(!Array.isArray(arr))return;
        arr.forEach(p=>{
          if(Array.isArray(p)&&(p.length<3||!p[2])){p[2]=newPid();changed=true;}
        });
      });
    });
  });
  return changed;
}
/** subj·ci·type·num 으로 살아있는 문제 튜플을 찾는다. 없으면 null. */
function findProb(subj,ci,type,num){
  const data=DATA[subj];if(!data)return null;
  const ch=data[ci];if(!ch)return null;
  const s=SUBJECTS.find(x=>x.id===subj);if(!s)return null;
  const col=s.cols.find(c=>colKeyToType(subj,c.key)===type);if(!col)return null;
  const arr=ch[col.key]||[];
  return arr.find(p=>(Array.isArray(p)?p[0]:p)===num)||null;
}
function pidOf(subj,ci,type,num){const p=findProb(subj,ci,type,num);return p&&Array.isArray(p)?p[2]:null;}

/** 이 문제를 마지막으로 푼 날짜(YYYY-MM-DD). 기록이 없으면 null.
 *  LOG[pid].dates는 push 순서라 정렬을 보장하지 않으니(동기화 병합도 있음) 최대값을 고른다. */
function lastSolvedDate(pid){
  const e = pid && LOG[pid];
  if(!e || !Array.isArray(e.dates) || !e.dates.length) return null;
  return e.dates.reduce((a,b)=> (a && a > b) ? a : b);
}
/** '2026-08-28' → '2026. 08. 28' */
function fmtSolvedDate(ds){
  if(!ds) return '';
  const [y,m,d] = ds.split('-');
  return `${y}. ${m}. ${d}`;
}
/** 문제 위치로 바로 구하는 편의 함수 — 없으면 빈 문자열 */
function lastSolvedLabel(subj,ci,type,num){
  const ds = lastSolvedDate(pidOf(subj,ci,type,num));
  return ds ? fmtSolvedDate(ds) : '';
}

/** 완료 토글 시 풀이 날짜를 기록/해제한다. done=true면 오늘 날짜 추가, false면 오늘 기록 제거. */
function recordSolve(subj,ci,type,num,done){
  const p=findProb(subj,ci,type,num);
  if(!p||!Array.isArray(p))return;
  let pid=p[2];
  if(!pid){pid=p[2]=newPid();}
  const today=todayStr();
  if(done){
    let e=LOG[pid];
    if(!e){e={subj,ci,type,num,ch:'',dates:[]};LOG[pid]=e;}
    // 메타는 최신 위치·이름으로 갱신(장 이름이 바뀌었을 수 있다)
    e.subj=subj;e.ci=ci;e.type=type;e.num=num;
    e.ch=(DATA[subj]&&DATA[subj][ci]&&DATA[subj][ci].ch)||e.ch||'';
    if(!e.dates.includes(today))e.dates.push(today);
    if(clearDoingKey(pid))saveDoing();   // 다 풀었으면 '진행중'은 저절로 풀린다
  }else{
    const e=LOG[pid];
    if(e){
      e.dates=e.dates.filter(d=>d!==today);
      if(!e.dates.length)delete LOG[pid];
    }
  }
}
// ── 풀이 날짜 고치기 ─────────────────────
// 체크를 하루 늦게 누르면(저장 실패·깜빡) 그날 날짜로 기록돼 캘린더가 어긋난다.
// 기록 자체를 옮기거나 지울 수 있게 해 둔다. 다시풀기 표식(RETRY_DONE)도 같이 따라간다.
function addSolveDate(pid,date,meta){
  if(!pid||!date)return false;
  let e=LOG[pid];
  if(!e){
    if(!meta)return false;
    e=LOG[pid]={subj:meta.subj,ci:meta.ci,type:meta.type,num:meta.num,ch:meta.ch||'',dates:[]};
  }
  if(e.dates.includes(date))return false;
  e.dates.push(date);e.dates.sort();
  saveLog();return true;
}
function moveSolveDate(pid,from,to){
  const e=LOG[pid];
  if(!e||!from||!to||from===to)return false;
  const i=e.dates.indexOf(from);
  if(i<0)return false;
  e.dates.splice(i,1);
  if(!e.dates.includes(to))e.dates.push(to);
  e.dates.sort();
  const fk=pid+'|'+from,tk=pid+'|'+to;
  if(RETRY_DONE[fk]){delete RETRY_DONE[fk];RETRY_DONE[tk]=true;}
  saveLog();saveRetryDone();return true;
}
function removeSolveDate(pid,date){
  const e=LOG[pid];
  if(!e)return false;
  const i=e.dates.indexOf(date);
  if(i<0)return false;
  e.dates.splice(i,1);
  delete RETRY_DONE[pid+'|'+date];
  if(!e.dates.length)delete LOG[pid];
  saveLog();saveRetryDone();return true;
}
/** 'YYYY-MM-DD'에 n일 더한 날짜 */
function shiftDate(ds,n){
  const d=new Date(ds+'T00:00:00');
  d.setDate(d.getDate()+n);
  return todayStr(d);
}

async function saveLog(){
  try{ await idbSet('study_log',LOG); }
  catch(_){ try{ localStorage.setItem('study_log',JSON.stringify(LOG)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadLog(){
  try{ const v=await idbGet('study_log'); if(v&&typeof v==='object')LOG=v; }
  catch(_){ try{ const s=localStorage.getItem('study_log'); if(s)LOG=JSON.parse(s); }catch(__){} }
}
// ── 물음 가중치 ──────────────────────────
// 물음이 많아 한 문제가 사실상 2~3문제인 경우가 있다. 시트에 "3*3"처럼 적으면
// 그 문제는 분량 3으로 친다. 체크는 지금처럼 문제 하나 단위이고, 가중치는
// 회독 배정·남은 문제 조정의 '하루에 풀 분량' 계산에만 쓰인다.
// { pid: 2 이상의 정수 } — 1이면 아예 넣지 않는다.
let WEIGHTS={};
async function saveWeights(){
  try{ await idbSet('weights',WEIGHTS); }
  catch(_){ try{ localStorage.setItem('weights',JSON.stringify(WEIGHTS)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadWeights(){
  try{ const v=await idbGet('weights'); if(v&&typeof v==='object')WEIGHTS=v; }
  catch(_){ try{ const s=localStorage.getItem('weights'); if(s)WEIGHTS=JSON.parse(s); }catch(__){} }
}
/** pid의 분량(기본 1) */
function weightOfPid(pid){ const w=pid&&WEIGHTS[pid]; return (w&&w>1)?w:1; }
/** 문제 위치로 구하는 분량 */
function weightOf(subj,ci,type,num){ return weightOfPid(pidOf(subj,ci,type,num)); }
/** 문제 튜플([num,day,pid])의 분량 */
function weightOfProb(p){ return weightOfPid(Array.isArray(p)?p[2]:null); }
/** 사라진 문제(pid)의 분량 기록을 정리한다 — 저장 때 한 번씩 훑는다. */
function pruneWeights(){
  const keys=Object.keys(WEIGHTS);
  if(!keys.length)return false;
  const alive=new Set();
  SUBJECTS.forEach(s=>(DATA[s.id]||[]).forEach(ch=>s.cols.forEach(c=>{
    (ch[c.key]||[]).forEach(p=>{ if(Array.isArray(p)&&p[2])alive.add(p[2]); });
  })));
  let changed=false;
  keys.forEach(pid=>{ if(!alive.has(pid)){delete WEIGHTS[pid];changed=true;} });
  return changed;
}
/** 항목 목록의 분량 합 — {subj,ci,type,num} 또는 pid를 가진 것들 */
function sumWeight(list,get){
  return (list||[]).reduce((a,x)=>a+(get?get(x):weightOf(x.subj,x.ci,x.type,x.num)),0);
}

async function saveDayNotes(){
  try{ await idbSet('day_notes',DAYNOTES); }
  catch(_){ try{ localStorage.setItem('day_notes',JSON.stringify(DAYNOTES)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadDayNotes(){
  try{ const v=await idbGet('day_notes'); if(v&&typeof v==='object')DAYNOTES=v; }
  catch(_){ try{ const s=localStorage.getItem('day_notes'); if(s)DAYNOTES=JSON.parse(s); }catch(__){} }
}
// 하루 기록 병합 — 날짜별 단일 문자열이라 합집합이 아니라 "빈 값이 덮어쓰지 못하게" 한다.
// 양쪽 다 값이 있으면 들어온(원격) 쪽을 우선. 빈 incoming은 로컬 기록을 지우지 않는다.
function mergeNotesInto(localNotes, incoming){
  const out={...(localNotes||{})};
  const inc=incoming||{};
  Object.keys(inc).forEach(ds=>{ const v=(inc[ds]||'').trim(); if(v)out[ds]=inc[ds]; });
  return out;
}

// ══════════════════════════════════════════
// 틀린 문제 다시 풀기 (재수강)
// ══════════════════════════════════════════
// 원본(DATA/S)과 분리해 관리한다 — 같은 문제가 두 일차에 들어가도 완료 표시가 안 엉키게.
//  RETRIES: [{ rid, subj, ci, type, num, pid, day, done }]  각자 고유 rid + 독립 완료(done)
//  WRONG:   { pid: true }  이번 회차 '오답' 표시(빨강)
//  RETRY_BASE: { subj: { pid: 원래일차 } }  재수강 삽입으로 밀리기 전 정규 일차 스냅샷(복원용)
const RETRY_OFFSET=7;   // 며칠 뒤에 다시 풀지
let RETRIES=[], WRONG={}, RETRY_BASE={};
let _ridSeq=0;
function newRid(){ _ridSeq=(_ridSeq+1)&0xffff; return 'r'+Date.now().toString(36)+_ridSeq.toString(36)+Math.random().toString(36).slice(2,4); }

async function saveRetries(){
  try{ await idbSet('retries',RETRIES); await idbSet('wrong',WRONG); await idbSet('retry_base',RETRY_BASE); }
  catch(_){ try{ localStorage.setItem('retries',JSON.stringify(RETRIES)); localStorage.setItem('wrong',JSON.stringify(WRONG)); localStorage.setItem('retry_base',JSON.stringify(RETRY_BASE)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadRetries(){
  try{
    const r=await idbGet('retries'); if(Array.isArray(r))RETRIES=r;
    const w=await idbGet('wrong'); if(w&&typeof w==='object')WRONG=w;
    const b=await idbGet('retry_base'); if(b&&typeof b==='object')RETRY_BASE=b;
  }catch(_){
    try{
      const r=localStorage.getItem('retries'); if(r)RETRIES=JSON.parse(r);
      const w=localStorage.getItem('wrong'); if(w)WRONG=JSON.parse(w);
      const b=localStorage.getItem('retry_base'); if(b)RETRY_BASE=JSON.parse(b);
    }catch(__){}
  }
}
// 재수강으로 완료한 날짜 표식 — 캘린더에서 '다시 풀기'로 구분해 보여주기 위한 이력.
// { "pid|YYYY-MM-DD": true } · 이력이라 다음 회차에도 유지(clearAllRetries가 건드리지 않음).
let RETRY_DONE={};
async function saveRetryDone(){
  try{ await idbSet('retry_done',RETRY_DONE); }
  catch(_){ try{ localStorage.setItem('retry_done',JSON.stringify(RETRY_DONE)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadRetryDone(){
  try{ const v=await idbGet('retry_done'); if(v&&typeof v==='object')RETRY_DONE=v; }
  catch(_){ try{ const s=localStorage.getItem('retry_done'); if(s)RETRY_DONE=JSON.parse(s); }catch(__){} }
}

// ══════════════════════════════════════════
// 진행중 — 물음이 여러 개라 한 번에 못 끝낸 문제
// ══════════════════════════════════════════
// 완료(S)와 따로 둔다. '아직 안 푼 것'이지만 손은 댄 상태라서,
// 다음에 열었을 때 어디까지 했는지 알아보려고 쓴다.
//  DOING: { pid: true | '(1),(2)' }   값이 글이면 '어디까지 했는지' 메모
//         다시풀기 예약은 'r:'+rid 를 열쇠로 쓴다(같은 문제라도 예약은 따로 센다)
let DOING={};
async function saveDoing(){
  try{ await idbSet('doing',DOING); }
  catch(_){ try{ localStorage.setItem('doing',JSON.stringify(DOING)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadDoing(){
  try{ const v=await idbGet('doing'); if(v&&typeof v==='object')DOING=v; }
  catch(_){ try{ const s=localStorage.getItem('doing'); if(s)DOING=JSON.parse(s); }catch(__){} }
}
function doingKey(subj,ci,type,num){ return pidOf(subj,ci,type,num); }
function isDoing(subj,ci,type,num){ const k=doingKey(subj,ci,type,num); return !!(k&&DOING[k]); }
/** 메모가 있으면 그 글, 없으면 '' */
function doingNote(subj,ci,type,num){
  const k=doingKey(subj,ci,type,num); if(!k)return '';
  const v=DOING[k];
  return (typeof v==='string')?v:'';
}
/** note를 주면 메모까지, 안 주면 표시만. ''·null이면 해제 */
function setDoing(subj,ci,type,num,note){
  const k=doingKey(subj,ci,type,num); if(!k)return;
  if(note===null||note===false){ delete DOING[k]; }
  else DOING[k]=(typeof note==='string'&&note.trim())?note.trim().slice(0,40):true;
  saveDoing();
}
function clearDoingKey(k){ if(k&&DOING[k]){ delete DOING[k]; return true; } return false; }
// 예약(다시풀기)용 — 같은 문제라도 예약 건은 따로 센다
function isDoingRid(rid){ return !!DOING['r:'+rid]; }
function doingNoteRid(rid){ const v=DOING['r:'+rid]; return (typeof v==='string')?v:''; }
function setDoingRid(rid,note){
  if(!rid)return;
  if(note===null||note===false)delete DOING['r:'+rid];
  else DOING['r:'+rid]=(typeof note==='string'&&note.trim())?note.trim().slice(0,40):true;
  saveDoing();
}

// 오답 표시
function isWrong(subj,ci,type,num){ const pid=pidOf(subj,ci,type,num); return !!(pid&&WRONG[pid]); }
function toggleWrong(subj,ci,type,num){
  const pid=pidOf(subj,ci,type,num); if(!pid)return;
  if(WRONG[pid])delete WRONG[pid]; else WRONG[pid]=true;
  saveRetries();
}

// ── 물음(부분) 단위 재수강 ────────────────────
// 한 문제에서 특정 물음만 다시 풀고 싶을 때가 있다. RETRIES는 DATA와 분리된 별도 저장소이고
// 항목마다 고유 rid를 가지므로, 물음 정보(parts)를 여기에만 얹으면 문제 데이터·진도 키·
// 회독 배정은 손대지 않아도 된다. parts가 비면 지금까지처럼 '문제 전체' 예약이다.
function normParts(parts){ return (parts||'').trim(); }
/** 재수강 표시 라벨 — '3번' 또는 '3번 (2)' */
function retryLabel(r){ return r.num+'번'+(normParts(r.parts)?' '+normParts(r.parts):''); }

// 재수강 예약 여부 — parts를 주면 그 물음만, 안 주면 '문제 전체' 예약만 본다.
// 이미 푼(done) 예약은 '지난 기록'이라 치지 않는다 → 예약분을 풀고 또 틀리면 다시 예약할 수 있다.
function isRetryScheduled(subj,ci,type,num,parts){
  const pt=normParts(parts);
  return RETRIES.some(r=>!r.done&&r.subj===subj&&r.ci===ci&&r.type===type&&r.num===num&&normParts(r.parts)===pt);
}
/** 이 문제에 걸린 재수강이 하나라도 있는가 (물음 예약 포함) */
function hasAnyRetry(subj,ci,type,num){
  return RETRIES.some(r=>r.subj===subj&&r.ci===ci&&r.type===type&&r.num===num);
}
/** 이 문제에 걸린 재수강들 (물음 예약 포함) */
function retriesForProblem(subj,ci,type,num){
  return RETRIES.filter(r=>r.subj===subj&&r.ci===ci&&r.type===type&&r.num===num);
}
// 과목의 정규 일차 스냅샷(재수강 삽입 전) — 최초 1회만
function snapshotRetryBase(subj){
  if(RETRY_BASE[subj])return;
  const sdef=SUBJECTS.find(s=>s.id===subj); if(!sdef)return;
  const base={};
  (DATA[subj]||[]).forEach(ch=>sdef.cols.forEach(col=>{
    (ch[col.key]||[]).forEach(p=>{ if(Array.isArray(p)&&p[2])base[p[2]]=p[1]; });
  }));
  RETRY_BASE[subj]=base;
}
// base에서 정규 일차를 되돌린 뒤, 예약된 재수강을 끼워 넣고 정규 문제를 다시 흘려 담는다.
// 각 일차의 정원(=base의 그 일차 문항 수)은 그대로 두고, 재수강이 차지한 자리만큼
// 정규 문제가 뒤로 밀려 다음 일차의 빈자리를 채운다. 계획 끝을 넘어간 문제는
// '보통 정원'(base에서 가장 흔한 문항 수)만큼 묶어서 꼬리 일차에 담는다.
//  (예전엔 재수강 하나마다 '마지막 문제를 다음 일차로' 한 칸씩 연쇄 이동시켰다. 그러면
//   밀려난 문제가 매번 자기만의 새 일차에 혼자 안착해서, 재수강 N개면 1문제짜리 일차가
//   N개 생겼다 — 하루 2문제로 조정해도 꼬리에 1문제씩 들어가는 일차가 줄줄이 남았다.)
// ctx를 주면 그 사본(data/base/retries)에 대고 계산한다 — '남은 문제 조정' 미리보기가
// 실제 적용과 똑같은 결과를 미리 보여주기 위해 쓴다. 안 주면 실제 데이터에 적용한다.
function applyRetrySchedule(subj,ctx){
  const base=(ctx&&ctx.base)||RETRY_BASE[subj];
  const data=(ctx&&ctx.data)||DATA[subj];
  const allRetries=(ctx&&ctx.retries)||RETRIES;
  const sdef=SUBJECTS.find(s=>s.id===subj);
  if(!base||!data||!sdef)return;
  // 1) 정규 일차를 base로 복원 — 미뤄둔 문제(POSTPONE_DAY)는 계획 밖이라 건드리지 않는다.
  //    재배치 대상은 일차 1 이상인 정규 문제뿐(완료 묶음=0은 그대로 둔다).
  const regs=[];
  data.forEach((ch,ci)=>sdef.cols.forEach(col=>{
    (ch[col.key]||[]).forEach(p=>{
      if(!Array.isArray(p)||p[1]===POSTPONE_DAY)return;
      const bd=base[p[2]];
      if(bd!==undefined&&bd!==POSTPONE_DAY)p[1]=bd;
      if(p[1]>=1&&p[1]!==POSTPONE_DAY)regs.push({p,ci,num:p[0]});
    });
  }));
  if(!regs.length)return;
  // 2) 일차별 정원 = 되돌린 상태(=base)의 그 일차 문항 수
  const cap={};
  regs.forEach(r=>{ cap[r.p[1]]=(cap[r.p[1]]||0)+1; });
  const lastDay=Math.max(...Object.keys(cap).map(Number));
  // 계획을 넘어가는 꼬리 일차의 정원 — 가장 흔한 정원(같은 빈도면 큰 쪽)
  const tailCap=(()=>{
    const freq={};
    Object.values(cap).forEach(n=>{ freq[n]=(freq[n]||0)+1; });
    let best=1,bestF=0;
    Object.keys(freq).forEach(k=>{ const n=+k,f=freq[k]; if(f>bestF||(f===bestF&&n>best)){best=n;bestF=f;} });
    return Math.max(1,best);
  })();
  // 3) 재수강이 먼저 자리를 차지하고, 정규 문제는 원래 순서대로 남은 자리에 차례로 담는다.
  const retryAt={};
  allRetries.forEach(r=>{ if(r.subj===subj)retryAt[r.day]=(retryAt[r.day]||0)+1; });
  regs.sort((a,b)=>a.p[1]-b.p[1]||a.ci-b.ci||a.num-b.num);
  let i=0;
  for(let d=1;i<regs.length;d++){
    // base에 없던 빈 일차(정원 0)는 그대로 비워 둔다 — 원래 계획의 빈 칸을 지킨다.
    let slots=(d<=lastDay?(cap[d]||0):tailCap)-(retryAt[d]||0);
    while(slots>0&&i<regs.length){ regs[i++].p[1]=d; slots--; }
  }
}
/**
 * 지금 화면의 일차 배치를 '재수강 삽입 전' 스냅샷으로 다시 잡는다.
 *
 * applyRetrySchedule은 base로 되돌린 뒤 재수강에 자리를 내주며 다시 담는다. 그래서 화면 배치를
 * 직접 손댄 뒤(당기기 등)에는 base도 같이 고쳐야 다음 재배치 때 손댄 게 풀리지 않는다.
 * 각 일차의 base 정원 = (지금 그 일차에 보이는 문제 수) + (그 일차의 재수강 수) 로 잡으면,
 * 다시 돌렸을 때 지금 배치가 그대로 재현된다.
 */
function rebuildRetryBase(subj){
  const sdef=SUBJECTS.find(s=>s.id===subj), data=DATA[subj];
  if(!sdef||!data)return;
  const regs=[];
  data.forEach((ch,ci)=>sdef.cols.forEach(col=>{
    (ch[col.key]||[]).forEach(p=>{ if(Array.isArray(p)&&p[2]&&p[1]>=1&&p[1]!==POSTPONE_DAY)regs.push({p,ci,num:p[0]}); });
  }));
  if(!regs.length){ delete RETRY_BASE[subj]; return; }
  const viewCnt={},retryAt={};
  regs.forEach(r=>{ viewCnt[r.p[1]]=(viewCnt[r.p[1]]||0)+1; });
  RETRIES.forEach(r=>{ if(r.subj===subj&&r.day>=1&&r.day!==POSTPONE_DAY)retryAt[r.day]=(retryAt[r.day]||0)+1; });
  regs.sort((a,b)=>a.p[1]-b.p[1]||a.ci-b.ci||a.num-b.num);
  const maxD=Math.max(...Object.keys(viewCnt).map(Number),...Object.keys(retryAt).map(Number),1);
  const base={};
  let i=0;
  for(let d=1;d<=maxD&&i<regs.length;d++){
    let cap=(viewCnt[d]||0)+(retryAt[d]||0);
    while(cap-->0&&i<regs.length){ base[regs[i].p[2]]=d; i++; }
  }
  while(i<regs.length){ base[regs[i].p[2]]=maxD; i++; }   // 안전망
  RETRY_BASE[subj]=base;
}
// 완료 버킷 등 실제 일차가 없는 경우, "현재 진행 위치"(첫 미완료 일차)를 기준일차로 삼는다.
function frontDayOf(subj){
  const dm=MAPS[subj]||{}; const max=MAXS[subj]||0;
  for(let d=1;d<=max;d++){
    const ps=dm[d]||[];
    if(ps.some(p=>!dn(p.subj,p.ci,p.type,p.num)))return d;
    if(RETRIES.some(r=>r.subj===subj&&r.day===d&&!r.done))return d;
  }
  return Math.max(1,max);
}
// 예약분을 풀고 또 틀렸을 때 한 번 더 예약할 수 있다. 이미 푼 예약은 그 일차에 기록으로 남고,
// 새 예약이 별도 항목(rid)으로 하나 더 생긴다. 아직 안 푼 같은 예약이 있으면 중복으로 안 만든다.
function scheduleRetry(subj,ci,type,num,fromDay,parts){
  const pt=normParts(parts);
  if(isRetryScheduled(subj,ci,type,num,pt))return;   // 아직 안 푼 같은 예약이 있으면 중복 예약 안 함
  if(!(fromDay>=1))fromDay=frontDayOf(subj);   // 완료 버킷(일차 0)이면 현재 진행 위치 기준으로
  snapshotRetryBase(subj);
  const r={rid:newRid(),subj,ci,type,num,pid:pidOf(subj,ci,type,num),day:fromDay+RETRY_OFFSET,done:false};
  if(pt)r.parts=pt;
  RETRIES.push(r);
  applyRetrySchedule(subj);
}
/** parts를 주면 그 물음 예약만, 안 주면 '문제 전체' 예약만 해제한다.
 *  이미 푼 예약(지난 기록)은 남긴다 — 지우려면 '다시 풀기' 목록의 ×를 쓴다. */
function unscheduleRetry(subj,ci,type,num,parts){
  const pt=normParts(parts);
  removeRetries(subj, r=>!r.done&&r.subj===subj&&r.ci===ci&&r.type===type&&r.num===num&&normParts(r.parts)===pt);
}
/** 이 문제에 걸린 재수강을 물음 예약까지 전부 해제 (완료 해제 시 사용) */
function unscheduleAllRetries(subj,ci,type,num){
  removeRetries(subj, r=>r.subj===subj&&r.ci===ci&&r.type===type&&r.num===num);
}
/**
 * 재수강 잔재 치유 — 재수강이 하나도 없는데 RETRY_BASE만 남은 과목의 일차를 되돌린다.
 *
 * applyRetrySchedule은 재수강을 끼워넣으며 DATA의 일차 번호를 실제로 밀어버리고,
 * 되돌리는 유일한 수단이 RETRY_BASE(끼워넣기 전 스냅샷)다. 정상 경로로 해제하면 복원되지만,
 * 재수강만 사라지고 복원이 일어나지 않으면(동기화로 빈 retries를 받거나 옛 백업을 복원하는 등)
 * 밀린 일차가 영구히 남는다 — 재수강은 없는데 중간 일차가 비고 꼬리에 1문제짜리 일차가 생긴다.
 * 부팅과 blob 적용 직후에 한 번씩 훑어 그 잔재를 정리한다.
 * (재수강이 남아 있으면 밀린 상태가 정상이므로 건드리지 않는다.)
 */
function healRetryDays(){
  let changed=false;
  Object.keys(RETRY_BASE).forEach(subj=>{
    if(RETRIES.some(r=>r.subj===subj))return;          // 아직 재수강이 있으면 지금 배치가 정상
    const base=RETRY_BASE[subj], sdef=SUBJECTS.find(s=>s.id===subj), data=DATA[subj];
    if(base&&sdef&&data){
      data.forEach(ch=>sdef.cols.forEach(col=>{
        (ch[col.key]||[]).forEach(p=>{
          if(Array.isArray(p)&&p[2]&&base[p[2]]!==undefined&&p[1]!==base[p[2]]){ p[1]=base[p[2]]; changed=true; }
        });
      }));
    }
    delete RETRY_BASE[subj];
  });
  return changed;
}

/**
 * 옛 방식으로 벌어진 배치 바로잡기 — 재수강마다 '마지막 문제 한 칸씩 밀기'로 저장된 계획은
 * 재수강 N개면 1문제짜리 꼬리 일차가 N개 남아 있다. applyRetrySchedule은 base에서 매번
 * 새로 쌓으므로, 한 번 더 돌리면 지금 규칙(정원만큼 묶어 담기)으로 수렴한다.
 * 이미 지금 규칙으로 짜인 계획이면 결과가 같아서 아무것도 바뀌지 않는다(멱등).
 */
function repackRetryDays(){
  let changed=false;
  Object.keys(RETRY_BASE).forEach(subj=>{
    if(!RETRIES.some(r=>r.subj===subj))return;      // 재수강이 없는 과목은 healRetryDays가 처리
    const before=JSON.stringify(DATA[subj]||null);
    applyRetrySchedule(subj);
    if(JSON.stringify(DATA[subj]||null)!==before)changed=true;
  });
  return changed;
}

/** 재수강 항목 하나만 rid로 해제 — '다시 풀기' 목록에서 개별 취소용 */
function unscheduleRetryByRid(rid){
  const r=RETRIES.find(x=>x.rid===rid); if(!r)return;
  removeRetries(r.subj, x=>x.rid===rid);
}
function removeRetries(subj,pred){
  const before=RETRIES.length;
  RETRIES=RETRIES.filter(r=>!pred(r));
  if(RETRIES.length===before)return;
  applyRetrySchedule(subj);
  if(!RETRIES.some(r=>r.subj===subj))delete RETRY_BASE[subj];   // 다 지웠으면 스냅샷 정리(이미 base로 복원됨)
}
function toggleRetryDone(rid){
  const r=RETRIES.find(x=>x.rid===rid); if(!r)return;
  r.done=!r.done;
  recordSolve(r.subj,r.ci,r.type,r.num,r.done);   // 재수강 완료도 그날 풀이로 캘린더에 기록
  // 그날 그 문제 완료가 '다시 풀기'였음을 표식 → 캘린더에서 구분 표시
  const pid=r.pid||pidOf(r.subj,r.ci,r.type,r.num);
  if(pid){ const key=pid+'|'+todayStr(); if(r.done)RETRY_DONE[key]=true; else delete RETRY_DONE[key]; }
  if(r.done&&clearDoingKey('r:'+rid))saveDoing();   // 다 풀었으면 '진행중'은 저절로 풀린다
  saveRetries();saveLog();saveRetryDone();
}
// 특정 일차/과목의 재수강들
function retriesForDay(day){ return RETRIES.filter(r=>r.day===day&&(curSubj==='all'||r.subj===curSubj)); }
function maxRetryDay(){ let m=0; RETRIES.forEach(r=>{ if((curSubj==='all'||r.subj===curSubj)&&r.day>m)m=r.day; }); return m; }
// 재수강 정리 — base로 정규 일차 복원 후 제거
function clearRetriesForSubj(subj){
  const base=RETRY_BASE[subj], sdef=SUBJECTS.find(s=>s.id===subj), data=DATA[subj];
  if(base&&sdef&&data){
    data.forEach(ch=>sdef.cols.forEach(col=>{
      (ch[col.key]||[]).forEach(p=>{ if(Array.isArray(p)&&base[p[2]]!==undefined)p[1]=base[p[2]]; });
    }));
  }
  RETRIES=RETRIES.filter(r=>r.subj!==subj);
  Object.keys(WRONG).forEach(pid=>{ /* pid는 과목 정보가 없어 그대로 둔다 — clearAllRetries에서 일괄 정리 */ });
  delete RETRY_BASE[subj];
}
async function clearAllRetries(){
  SUBJECTS.forEach(s=>{ if(RETRY_BASE[s.id])clearRetriesForSubj(s.id); });
  RETRIES=[]; WRONG={}; RETRY_BASE={};
  DOING={};   // 다음 회차에선 '어디까지 풀었는지'도 뜻을 잃는다
  await saveRetries(); await saveDoing(); await saveAllSubjData();
}
// 원본 문제의 완료를 해제하면 그 문제의 오답·다시풀기 예약도 함께 해제한다.
// 바뀐 게 있으면 true(호출 측이 저장·재렌더).
function clearRetryAndWrong(subj,ci,type,num){
  let changed=false;
  const pid=pidOf(subj,ci,type,num);
  if(pid&&WRONG[pid]){ delete WRONG[pid]; changed=true; }
  if(hasAnyRetry(subj,ci,type,num)){ unscheduleAllRetries(subj,ci,type,num); changed=true; }
  return changed;
}
/** LOG를 날짜별로 뒤집어 { 'YYYY-MM-DD': [ {pid,subj,ci,type,num,ch} ] } 로 만든다. */
function buildDateIndex(){
  const byDate={};
  Object.keys(LOG).forEach(pid=>{
    const e=LOG[pid];if(!e||!Array.isArray(e.dates))return;
    e.dates.forEach(d=>{
      if(!byDate[d])byDate[d]=[];
      byDate[d].push({pid,subj:e.subj,ci:e.ci,type:e.type,num:e.num,ch:e.ch,retry:!!RETRY_DONE[pid+'|'+d]});
    });
  });
  return byDate;
}
// 풀이 이력은 누적(append-only)이라 어느 방향으로도 줄어들면 안 된다.
// 로컬과 들어온 기록을 pid별 날짜 "합집합"으로 병합한다 — 빈 기록이 내려와도 기존 이력이 살아남는다.
function mergeLogInto(localLog, incoming){
  const out={};
  const pids=new Set([...Object.keys(localLog||{}),...Object.keys(incoming||{})]);
  pids.forEach(pid=>{
    const a=(localLog||{})[pid], b=(incoming||{})[pid];
    if(a&&b){
      const dates=Array.from(new Set([...(a.dates||[]),...(b.dates||[])])).sort();
      out[pid]={...a,...b,dates};   // 메타는 들어온 쪽 우선, 날짜는 합집합
    }else{
      out[pid]=a||b;
    }
  });
  return out;
}

// XSS 방지 헬퍼
function escapeHtml(str){
  const d=document.createElement('div');d.textContent=str;return d.innerHTML;
}

const CC={theory:'th',basic:'ba',adv:'av',single:'si',calc:'ca'};
const TL={theory:'이론',basic:'기본',adv:'심화',calc:'계산'};
const SUBJ_NAME={fin:'재무회계',cost:'원가회계',tax:'세법',gib:'국기법',jing:'국징법',beol:'조처법',all:'전체'};
const SUBJ_COLOR={fin:'var(--fin)',cost:'var(--cost)',tax:'var(--tax)',gib:'var(--gib)',jing:'var(--jing)',beol:'var(--beol)'};

