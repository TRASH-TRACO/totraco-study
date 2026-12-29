// ══════════════════════════════════════════
// 칩
// ══════════════════════════════════════════
function makeChip(subj,ci,type,num,day,cls){
  const el=document.createElement('div');
  el.className='chip '+(cls||CC[type]||'si');
  if(dn(subj,ci,type,num))el.classList.add('done');
  else if(isDoing(subj,ci,type,num))el.classList.add('doing');
  el.dataset.subj=subj;el.dataset.ci=ci;el.dataset.type=type;el.dataset.num=num;
  const w=weightOf(subj,ci,type,num);
  const dnote=!dn(subj,ci,type,num)?doingNote(subj,ci,type,num):'';
  el.innerHTML=num+'번'+(w>1?'<sup class="chip-w" title="물음이 많아 분량 '+w+'문제로 칩니다">×'+w+'</sup>':'')
    +(day?'<sup class="chip-day">'+day+'일</sup>':'')
    +(dnote?'<span class="chip-doing">'+escapeHtml(dnote)+'</span>':'');
  setChipTitle(el,subj,ci,type,num);
  if(el.classList.contains('doing')){
    const t=el.getAttribute('title');
    el.setAttribute('title','진행중'+(dnote?' — '+dnote:'')+(t?'\n'+t:''));
  }
  const cst=document.createElement('div');cst.className='cst';
  cst.textContent='✓';
  el.appendChild(cst);

  el.addEventListener('click',async()=>{
    const done=S[gk(subj,ci,type,num)]=!S[gk(subj,ci,type,num)];
    recordSolve(subj,ci,type,num,done);
    const reflow=!done && clearRetryAndWrong(subj,ci,type,num);   // 완료 해제 시 오답·다시풀기도 해제
    saveState();saveLog();
    if(reflow){ await saveRetries();await saveAllSubjData();buildMaps();buildDG();refreshStudyView();updateProgress(); }
    else { refreshChip(el,subj,ci,type,num);refreshDPMeta(curDay);updateProgress();updateDBtns(); }
  });
  return el;
}
/** 칩 툴팁 — 마지막으로 푼 날짜(⋯ 메뉴 머리에도 같이 나온다) */
function setChipTitle(el,subj,ci,type,num){
  const label=lastSolvedLabel(subj,ci,type,num);
  if(label) el.title='최근 푼 날짜: '+label;
  else el.removeAttribute('title');
}
function refreshChip(el,subj,ci,type,num){
  const done=dn(subj,ci,type,num);
  el.classList.toggle('done',done);
  el.classList.toggle('doing',!done&&isDoing(subj,ci,type,num));
  const cst=el.querySelector('.cst');
  if(cst){cst.style.display=dn(subj,ci,type,num)?'flex':'none';}
  setChipTitle(el,subj,ci,type,num);
}
// 일차 패널·장별 뷰 공용 — 칩 + ⋯(팝오버 메뉴).
/** 문제를 건드린 뒤 지금 보고 있는 화면(일차별/장별)을 다시 그린다 */
function refreshStudyView(){
  if(curView==='chap')renderChaps();
  else if(curView==='set')renderSets();
  else renderDP(curDay);
}
function makeProbUnit(subj,ci,type,num,cls){
  // 일차 패널에서는 열어 둔 일차가, 장별 뷰에서는 그 문제 자신의 일차가 기준이 된다.
  const _p=findProb(subj,ci,type,num);
  const probDay=(_p&&Array.isArray(_p))?_p[1]:0;
  const ctxDay=(curDay!=null)?curDay:probDay;
  const unit=document.createElement('div');unit.className='prob-unit';
  if(isWrong(subj,ci,type,num))unit.classList.add('wrong');
  unit.appendChild(makeChip(subj,ci,type,num,null,cls));
  // 문제에 할 수 있는 일은 ⋯ 하나에 모은다 — 칩 옆에 버튼을 늘어놓으면 줄이 금방 넘친다.
  const mb=document.createElement('button');mb.type='button';mb.className='pu-more';
  mb.textContent='⋯';mb.title='이 문제로 할 일';
  mb.setAttribute('aria-haspopup','menu');
  mb.onclick=e=>{ e.stopPropagation(); openProbMenu(mb,subj,ci,type,num,ctxDay,probDay); };
  unit.appendChild(mb);
  // 칩을 길게 누르거나 오른쪽 클릭해도 같은 메뉴가 열린다
  const chip=unit.querySelector('.chip');
  if(chip){
    chip.oncontextmenu=e=>{ e.preventDefault(); openProbMenu(mb,subj,ci,type,num,ctxDay,probDay); };
    let lp=null;
    chip.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='touch')return;
      lp=setTimeout(()=>{ lp=null; openProbMenu(mb,subj,ci,type,num,ctxDay,probDay); },550);
    });
    ['pointerup','pointercancel','pointerleave','pointermove'].forEach(ev=>
      chip.addEventListener(ev,()=>{ if(lp){clearTimeout(lp);lp=null;} }));
  }
  return unit;
}
/** 문제 하나로 할 수 있는 일 — 오답·다시풀기·물음＋·날짜·미루기 */
function openProbMenu(anchorEl,subj,ci,type,num,ctxDay,probDay){
  const done=dn(subj,ci,type,num);
  const wrong=isWrong(subj,ci,type,num);
  const booked=isRetryScheduled(subj,ci,type,num);
  const last=lastSolvedLabel(subj,ci,type,num);
  const refresh=async()=>{ await saveRetries();await saveAllSubjData();buildMaps();buildDG();refreshStudyView();updateProgress(); };
  const items=[];
  items.push({head:num+'번'+(last?' · 최근 '+last:'')});
  items.push({icon:done?'↩️':'✓',label:done?'완료 해제':'완료로 표시',onClick:()=>{
    S[gk(subj,ci,type,num)]=!done;
    recordSolve(subj,ci,type,num,!done);
    const reflow=done&&clearRetryAndWrong(subj,ci,type,num);   // 완료 해제 시 오답·다시풀기도 해제
    saveState();saveLog();
    if(reflow){ refresh(); }
    else { buildMaps();buildDG();refreshStudyView();updateProgress(); }
  }});
  if(!done){
    // 물음이 여러 개라 한 번에 못 끝낸 문제 — 어디까지 했는지 남겨 둔다
    const doing=isDoing(subj,ci,type,num), note=doingNote(subj,ci,type,num);
    items.push({icon:'⏳',label:doing?'진행중 해제':'진행중으로 표시',onClick:()=>{
      setDoing(subj,ci,type,num,doing?null:true); refreshStudyView();
    }});
    items.push({icon:'✏️',label:note?'메모 고치기 — '+note:'어디까지 했는지 적기',onClick:()=>{
      const v=(prompt('어디까지 풀었나요?\n예) (2)까지  ·  (1)(3) 남음',note)||'').trim();
      if(v===''&&note===''){ return; }
      setDoing(subj,ci,type,num,v||(doing?true:null));
      refreshStudyView();
    }});
  }
  if(done){
    items.push({icon:wrong?'⬜':'🔴',label:wrong?'오답 해제':'오답으로 표시',onClick:()=>{
      toggleWrong(subj,ci,type,num);refreshStudyView();
    }});
    items.push({icon:'🔁',label:booked?'다시풀기 예약 취소':'다시풀기 예약',onClick:async()=>{
      if(booked)unscheduleRetry(subj,ci,type,num); else scheduleRetry(subj,ci,type,num,ctxDay);
      await refresh();
    }});
    items.push({icon:'🔂',label:'물음만 다시풀기',onClick:async()=>{
      const parts=(prompt('어느 물음만 다시 풀까요?\n예) (2)  또는  (2), (4)')||'').trim();
      if(!parts)return;
      if(isRetryScheduled(subj,ci,type,num,parts)){ showToast('이미 예약된 물음이에요'); return; }
      scheduleRetry(subj,ci,type,num,ctxDay,parts);
      await refresh();
      showToast('🔁 '+num+'번 '+parts+' 다시풀기 예약');
    }});
    items.push({icon:'📅',label:'푼 날짜 고치기',onClick:()=>{
      openSolveDateFor(anchorEl,subj,ci,type,num,()=>{ refreshStudyView();updateProgress(); });
    }});
  }
  if(probDay===POSTPONE_DAY){
    items.push({sep:true});
    items.push({icon:'↩',label:'미뤄둔 문제에서 되돌리기',onClick:()=>unpostponeProblem(subj,ci,type,num)});
  }else if(ctxDay>=1&&!done){
    items.push({sep:true});
    items.push({icon:'⏸',label:'미뤄두기',onClick:()=>postponeProblem(subj,ci,type,num)});
  }
  openPopMenu(anchorEl,items);
}
// 미루기 — 문제를 '미뤄둔 문제' 버킷(맨 뒤)으로. 원래 일차는 p[3]에 보관(되돌리기용).
async function postponeProblem(subj,ci,type,num){
  const p=findProb(subj,ci,type,num); if(!p||!Array.isArray(p)||p[1]===POSTPONE_DAY)return;
  p[3]=p[1]; p[1]=POSTPONE_DAY;
  await saveAllSubjData();
  buildMaps();buildDG();refreshStudyView();updateProgress();
  showToast('⏸ 미뤄둔 문제로 보냈어요');
}
// 되돌리기 — 미뤄둔 문제를 원래 일차로 복귀.
async function unpostponeProblem(subj,ci,type,num){
  const p=findProb(subj,ci,type,num); if(!p||!Array.isArray(p)||p[1]!==POSTPONE_DAY)return;
  p[1]=(p.length>3&&p[3]>=1)?p[3]:Math.max(1,(MAXS[subj]||0)); if(p.length>3)p.length=3;
  await saveAllSubjData();
  buildMaps();buildDG();
  if(!(getDM()[POSTPONE_DAY]||[]).length && curDay===POSTPONE_DAY){
    curDay=null; const dp=document.getElementById('dpanel');dp.classList.remove('on');dp.innerHTML='';
  } else refreshStudyView();
  updateProgress();
  showToast('↩ 되돌렸어요');
}

// ══════════════════════════════════════════
// 네비
// ══════════════════════════════════════════
function goNav(n){
  if(n==='setup'){ openSetup(); return; }   // 과목 설정은 이제 모달 (옛 호출 호환용 가드)
  curNav=n;
  ['study','cal','wrong','todo'].forEach(id=>{
    const nav=document.getElementById('nav-'+id); if(nav)nav.style.display=id===n?'block':'none';
    const nt=document.getElementById('nt-'+id); if(nt)nt.classList.toggle('on',id===n);
  });
  if(n==='cal') renderCalendar();
  if(n==='wrong') renderWrongNote();
  if(n==='todo') renderTodos();
  updateEmptyStates();
  saveView();
}
// 과목 설정 모달 — 헤더 ⚙ 버튼으로 열고, 내용을 채운 뒤 표시한다. 밑의 탭(학습 등)은 유지.
function openSetup(){
  ensureCurSubjects();
  renderSubjGrid(true);   // 과목 목록
  renderEd();             // 선택 과목의 문제 등록
  renderAssignInfo();     // 회독 배정
  applyEdSection();
  refreshOnboarding();
  updateEmptyStates();
  const m=document.getElementById('nav-setup'); if(m)m.style.display='flex';
  const hs=document.getElementById('hdr-setup'); if(hs)hs.classList.add('on');
}
function closeSetup(){
  const m=document.getElementById('nav-setup'); if(m)m.style.display='none';
  const hs=document.getElementById('hdr-setup'); if(hs)hs.classList.remove('on');
}
function goSubj(s){
  curSubj=s;
  // 모든 탭 초기화
  [...SUBJECTS.map(sub=>sub.id),'all'].forEach(id=>{
    const el=document.getElementById('st-'+id);
    if(!el)return;
    el.className='st';
    el.style.color='';el.style.background='';el.style.borderColor='';
    if(id===s){
      if(id==='all'){el.classList.add('aa');}
      else{
        // 동적 색상 적용
        el.style.color=subjVar(id);
        el.style.background=subjVar(id,'bg');
        el.style.borderColor=subjVar(id,'border');
      }
    }
  });
  curDay=null;const dp=document.getElementById('dpanel');dp.classList.remove('on');dp.innerHTML='';
  renderProgressCards();updateProgress();
  buildDG();if(curView==='chap')renderChaps(); else if(curView==='set')renderSets();
  saveView();
}
function goView(v){
  curView=v;
  ['day','chap','set'].forEach(k=>{
    const pane=document.getElementById('view-'+k); if(pane)pane.style.display=(v===k)?'block':'none';
    const tab=document.getElementById('btn-'+k); if(tab)tab.classList.toggle('on',v===k);
  });
  if(v==='chap')renderChaps();
  else if(v==='set')renderSets();
  saveView();
}

// ══════════════════════════════════════════
// 일차 그리드
// ══════════════════════════════════════════
function getDM(){return curSubj==='all'?adm:(MAPS[curSubj]||{});}
function getMax(){const reg=curSubj==='all'?Math.max(0,...Object.values(MAXS)):(MAXS[curSubj]||0);return Math.max(reg,maxRetryDay());}

function buildDG(){
  const g=document.getElementById('dg');g.innerHTML='';
  const max=getMax(),isTax=curSubj==='tax',dm=getDM();
  // 완료된 문제 버킷(일차 0) — 남은 문제 조정으로 완료 문제를 몰아둔 경우 맨 앞에 표시
  const bucket=dm[0]||[];
  if(bucket.length||retriesForDay(0).length){
    // 일차 0은 '완료된 문제' 묶음이지만, 아직 일차를 못 받은 새 문제도 여기로 온다.
    // 미완료가 섞여 있으면 완료라고 부르지 않는다 — 등록만 하고 회독 배정을 안 한 상태다.
    const undone=bucket.filter(p=>!dn(p.subj,p.ci,p.type,p.num)).length;
    const b=document.createElement('button');b.className='db done-bucket'+(undone?' unassigned':'');b.id='db0';
    b.innerHTML=undone?`<span>⌛ 배정 전 ${undone}</span>`:`<span>✓ 완료된 문제</span>`;
    if(undone)b.title='아직 일차를 받지 못한 문제예요 — 과목 설정의 「회독 배정」을 돌리면 일차별로 나뉩니다';
    b.onclick=()=>selDay(0);g.appendChild(b);
  }
  for(let d=1;d<=max;d++){
    const b=document.createElement('button');b.className='db';b.id='db'+d;
    if(isTax){
      b.classList.add('tax-mode');
      const ps=dm[d]||[];
      b.innerHTML=`<span class="db-day">${d}일</span><span class="db-th">이론 ${ps.filter(p=>p.type==='theory').length}</span><span class="db-ca">계산 ${ps.filter(p=>p.type==='calc').length}</span><span class="dbadge">✓</span>`;
    } else {
      b.innerHTML=`<span>${d}일</span><span class="dbadge">✓</span>`;
    }
    b.onclick=()=>selDay(d);g.appendChild(b);
  }
  // 미뤄둔 문제 버킷 — 맨 뒤에 표시 (완료 버킷의 정반대)
  const post=dm[POSTPONE_DAY]||[];
  if(post.length){
    const b=document.createElement('button');b.className='db postpone-bucket';b.id='dbP';
    b.innerHTML=`<span><i class="db-pause"></i> 미뤄둔 문제</span>`;
    b.onclick=()=>selDay(POSTPONE_DAY);g.appendChild(b);
  }
  updateDBtns();
}
function updateDBtns(){
  const dm=getDM(),max=getMax();
  // 완료된 문제 버킷 타일
  const b0=document.getElementById('db0');
  if(b0){
    const ps=dm[0]||[];const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length;
    b0.className='db done-bucket';
    if(curDay===0)b0.classList.add('sel');
    if(ps.length>0&&dk===ps.length)b0.classList.add('full');
    else if(dk>0)b0.classList.add('part');
  }
  for(let d=1;d<=max;d++){
    const b=document.getElementById('db'+d);if(!b)continue;
    const ps=dm[d]||[];const rs=retriesForDay(d);
    const total=ps.length+rs.length;
    const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length + rs.filter(r=>r.done).length;
    b.className='db'+(curSubj==='tax'?' tax-mode':'');
    if(rs.length)b.classList.add('has-retry');
    if(d===curDay)b.classList.add('sel');
    if(total>0&&dk===total)b.classList.add('full');
    else if(dk>0)b.classList.add('part');
  }
  // 미뤄둔 문제 버킷 타일
  const bP=document.getElementById('dbP');
  if(bP){
    const ps=dm[POSTPONE_DAY]||[];const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length;
    bP.className='db postpone-bucket';
    if(curDay===POSTPONE_DAY)bP.classList.add('sel');
    if(ps.length>0&&dk===ps.length)bP.classList.add('full');
    else if(dk>0)bP.classList.add('part');
  }
}
function selDay(day){curDay=day;updateDBtns();const dp=document.getElementById('dpanel');dp.classList.add('on');renderDP(day);saveView();}

// ── 당기기 ────────────────────────────────
// 원칙은 앞 일차부터 차례로 푸는 것이지만, 뒤쪽 일차를 먼저 풀고 싶을 때가 있다.
// 그 일차를 '지금 풀 일차'(첫 미완료 일차)로 당기고, 그 사이 일차들은 하루씩 뒤로 민다.
//   예) 1~3일차 완료 · 9일차 당기기 → 9일차가 4일차로, 기존 4~8일차는 5~9일차로
/** 지금 보고 있는 과목 기준 '지금 풀 일차' — 미완료가 처음 나오는 일차 */
function frontDayView(){
  const dm=getDM(),max=getMax();
  for(let d=1;d<=max;d++){
    if((dm[d]||[]).some(p=>!dn(p.subj,p.ci,p.type,p.num)))return d;
    if(retriesForDay(d).some(r=>!r.done))return d;
  }
  return Math.max(1,max);
}
/** 이 일차를 당길 수 있나 — 정규 일차이고 앞 일차보다 뒤일 때만 */
function canPullDay(day){
  if(!(day>=1)||day===POSTPONE_DAY)return false;
  return day>frontDayView();
}
async function pullDay(target){
  const front=frontDayView();
  if(!canPullDay(target)){showToast('이미 가장 앞 일차예요');return;}
  const subjs=curSubj==='all'?SUBJECTS.map(s=>s.id):[curSubj];
  if(!confirm(`${target}일차를 ${front}일차로 당길까요?\n지금 ${front}${target-1>front?'~'+(target-1):''}일차는 하루씩 뒤로 밀립니다.\n(완료 체크는 그대로 유지돼요)`))return;
  // 일차 번호를 돌린다: target → front, [front, target-1] → +1. 나머지는 그대로.
  const shift=d=>(d===target?front:(d>=front&&d<target?d+1:d));
  subjs.forEach(sid=>{
    const sdef=SUBJECTS.find(s=>s.id===sid); if(!sdef)return;
    (DATA[sid]||[]).forEach(ch=>sdef.cols.forEach(c=>{
      (ch[c.key]||[]).forEach(p=>{ if(Array.isArray(p)&&p[1]>=1&&p[1]!==POSTPONE_DAY)p[1]=shift(p[1]); });
    }));
  });
  RETRIES.forEach(r=>{ if(subjs.includes(r.subj)&&r.day>=1&&r.day!==POSTPONE_DAY)r.day=shift(r.day); });
  // 화면 배치를 직접 돌렸으니 '재수강 삽입 전' 스냅샷도 지금 배치로 다시 잡는다.
  // (안 그러면 다음에 다시풀기를 걸거나 풀 때 base로 되돌아가며 당긴 게 풀린다)
  subjs.forEach(sid=>{ if(RETRY_BASE[sid]){ rebuildRetryBase(sid); applyRetrySchedule(sid); } });
  syncLegacy();
  await saveAllSubjData();await saveRetries();
  buildMaps();buildDG();updateProgress();
  selDay(front);
  showToast('⤒ '+target+'일차를 '+front+'일차로 당겼어요');
}

function renderDP(day){
  const dp=document.getElementById('dpanel');dp.innerHTML='';
  const dm=getDM();const ps=dm[day]||[];
  const rs=retriesForDay(day);
  if(!ps.length&&!rs.length){dp.innerHTML='<div class="noprob">이 일차에 배정된 문제가 없어요</div>';return;}
  const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length + rs.filter(r=>r.done).length;
  const totalN=ps.length+rs.length;
  const allD=totalN>0&&dk===totalN;
  // 헤더
  const hdr=document.createElement('div');hdr.className='dpanel-hdr';
  const titleEl=document.createElement('div');titleEl.className='dpanel-title';
  const bucketUndone=day===0&&ps.some(p=>!dn(p.subj,p.ci,p.type,p.num));
  titleEl.textContent=day===0?(bucketUndone?'아직 배정 안 된 문제':'완료된 문제'):day===POSTPONE_DAY?'미뤄둔 문제':day+'일차';
  const metaEl=document.createElement('div');metaEl.style.display='flex';metaEl.style.alignItems='center';metaEl.style.gap='10px';
  const subEl=document.createElement('div');subEl.className='dpanel-meta';subEl.id='dp-sub';subEl.textContent=dpMetaText(day);
  const abtn=document.createElement('button');abtn.className='toggle-all-btn '+(allD?'ad':'nd');abtn.textContent=allD?'전체 해제':'전체 완료';abtn.id='all-btn';abtn.onclick=()=>toggleAll(day);
  metaEl.appendChild(subEl);
  // 당기기 — 뒤쪽 일차를 먼저 풀고 싶을 때 지금 풀 일차로 끌어온다
  if(canPullDay(day)){
    const front=frontDayView();
    const pb=document.createElement('button');pb.className='pull-btn';
    pb.textContent='⤒ '+front+'일차로 당기기';
    pb.title=day+'일차를 '+front+'일차로 당기고, '+front+'~'+(day-1)+'일차는 하루씩 뒤로 밉니다';
    pb.onclick=()=>pullDay(day);
    metaEl.appendChild(pb);
  }
  metaEl.appendChild(abtn);hdr.appendChild(titleEl);hdr.appendChild(metaEl);dp.appendChild(hdr);
  const tip=document.createElement('div');tip.className='dpanel-tip';
  tip.textContent=bucketUndone?'아직 일차를 받지 못한 문제예요 · 과목 설정의 「회독 배정」을 돌리면 일차별로 나뉩니다':'클릭: 완료 토글';
  dp.appendChild(tip);
  // 내용
  const body=document.createElement('div');body.style.padding='12px 16px';
  const subjs=curSubj==='all'?SUBJECTS.map(s=>s.id):[curSubj];
  subjs.forEach(subj=>{
    const sp=ps.filter(p=>p.subj===subj);if(!sp.length)return;
    if(curSubj==='all'){
      const sd=document.createElement('div');sd.className='subj-divider';
      const dot=document.createElement('div');dot.className='subj-dot';dot.style.background=subjColorVar(subj);
      const nm=document.createElement('span');nm.style.cssText='font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text3)';nm.textContent=subjDispName(subj);
      sd.appendChild(dot);sd.appendChild(nm);body.appendChild(sd);
    }
    // 세법: 부가가치세·법인세·소득세 섹션 구분
    if(subj==='tax'){
      const taxGroupDefs=[{prefix:'부-',label:'부가가치세'},{prefix:'법-',label:'법인세'},{prefix:'소-',label:'소득세'}];
      taxGroupDefs.forEach(({prefix,label})=>{
        const gsp=sp.filter(p=>{const ch=TAXD[p.ci]?.ch||'';return ch.startsWith(prefix);});
        if(!gsp.length)return;
        const gh=document.createElement('div');
        gh.style.cssText='display:flex;align-items:center;gap:6px;padding:10px 0 6px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--tax);';
        const dot=document.createElement('div');dot.style.cssText='width:5px;height:5px;border-radius:50%;background:var(--tax);opacity:.6;';
        const nm2=document.createElement('span');nm2.textContent=label;
        const line=document.createElement('div');line.style.cssText='flex:1;height:1px;background:var(--tax-border);';
        gh.appendChild(dot);gh.appendChild(nm2);gh.appendChild(line);body.appendChild(gh);
        renderDPChunks(body,gsp,subj);
      });
      return;
    }
    renderDPChunks(body,sp,subj);
  });
  if(body.childNodes.length)dp.appendChild(body);   // 재수강만 있는 일차는 빈 본문 생략
  renderRetrySection(dp,day);
}
// 일차 패널의 '다시 풀기' 섹션 — 정규 문제와 같은 배치(장 → 유형 → 번호)로 그린다.
// 예전엔 '장이름 1번' 한 줄짜리 칩이라 유형(기본/응용…)이 안 보였다. 구분은 위쪽 '다시 풀기'
// 구분선이 맡고, 칩 모양·완료 토글 동작은 정규 문제와 동일하다(완료 상태는 별개로 관리).
function renderRetrySection(dp,day){
  const rs=retriesForDay(day);
  if(!rs.length)return;
  const sec=document.createElement('div');sec.className='retry-sec';
  const hd=document.createElement('div');hd.className='retry-sec-hdr';
  hd.innerHTML='<span class="retry-sec-lbl">🔁 다시 풀기</span>'
    +'<span class="retry-sec-cnt" id="retry-cnt">'+rs.filter(r=>r.done).length+' / '+rs.length+'</span>'
    +'<span class="retry-sec-line"></span>';
  sec.appendChild(hd);
  const body=document.createElement('div');body.className='retry-body';
  const subjs=curSubj==='all'?SUBJECTS.map(s=>s.id):[curSubj];
  subjs.forEach(subj=>{
    const sr=rs.filter(r=>r.subj===subj);if(!sr.length)return;
    if(curSubj==='all'){
      const sd=document.createElement('div');sd.className='subj-divider';
      const dot=document.createElement('div');dot.className='subj-dot';dot.style.background=subjColorVar(subj);
      const nm=document.createElement('span');nm.style.cssText='font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text3)';nm.textContent=subjDispName(subj);
      sd.appendChild(dot);sd.appendChild(nm);body.appendChild(sd);
    }
    // 세법: 부가가치세·법인세·소득세 섹션 구분 (정규 문제와 같은 방식)
    if(subj==='tax'){
      const taxGroupDefs=[{prefix:'부-',label:'부가가치세'},{prefix:'법-',label:'법인세'},{prefix:'소-',label:'소득세'}];
      taxGroupDefs.forEach(({prefix,label})=>{
        const gsr=sr.filter(r=>{const ch=TAXD[r.ci]?.ch||'';return ch.startsWith(prefix);});
        if(!gsr.length)return;
        const gh=document.createElement('div');
        gh.style.cssText='display:flex;align-items:center;gap:6px;padding:10px 0 6px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--tax);';
        const dot=document.createElement('div');dot.style.cssText='width:5px;height:5px;border-radius:50%;background:var(--tax);opacity:.6;';
        const nm2=document.createElement('span');nm2.textContent=label;
        const line=document.createElement('div');line.style.cssText='flex:1;height:1px;background:var(--tax-border);';
        gh.appendChild(dot);gh.appendChild(nm2);gh.appendChild(line);body.appendChild(gh);
        renderRetryChunks(body,gsr,subj,day);
      });
      const rest=sr.filter(r=>!/^(부|법|소)-/.test(TAXD[r.ci]?.ch||''));
      if(rest.length)renderRetryChunks(body,rest,subj,day);
      return;
    }
    renderRetryChunks(body,sr,subj,day);
  });
  sec.appendChild(body);dp.appendChild(sec);
}
// 다시 풀기 칩 묶음 — renderDPChunks와 같은 장/유형 구조. 한 문제에 물음별 예약이 여럿일 수 있어
// 번호가 아니라 예약(rid) 단위로 칩을 만든다.
function renderRetryChunks(body,sr,subj,day){
  const byCI={},order=[];
  sr.forEach(r=>{
    if(!byCI[r.ci]){byCI[r.ci]={ci:r.ci,ch:(DATA[subj]&&DATA[subj][r.ci]&&DATA[subj][r.ci].ch)||'',g:{}};order.push(r.ci);}
    const g=byCI[r.ci].g;if(!g[r.type])g[r.type]=[];g[r.type].push(r);
  });
  const subjDef=SUBJECTS.find(x=>x.id===subj);
  const typeDefs=subjDef?subjDef.cols.map(c=>({type:colKeyToType(subj,c.key),label:c.label||c.key,cls:c.cls})):[{type:'theory',label:'이론',cls:'th'}];
  [...new Set(order)].sort((a,b)=>a-b).forEach(ci=>{
    const info=byCI[ci];
    const dispCh=subj==='tax'?taxDisplayName(info.ch):info.ch;
    const block=document.createElement('div');block.className='ch-block';
    const inner=document.createElement('div');inner.className='ch-block-inner';
    const nm=document.createElement('div');nm.className='ch-name';
    const nmT=document.createElement('span');nmT.className='ch-name-text';nmT.textContent=dispCh;nm.appendChild(nmT);inner.appendChild(nm);
    const groups=document.createElement('div');groups.className='ch-groups';
    // 과목 정의가 바뀐 뒤 남은 예약(정의에 없는 유형)도 빠뜨리지 않고 뒤에 붙인다
    const known=typeDefs.map(t=>t.type);
    const defs=typeDefs.concat(Object.keys(info.g).filter(t=>known.indexOf(t)<0).map(t=>({type:t,label:t,cls:CC[t]})));
    defs.forEach(({type:tp,label:lblText,cls})=>{
      const items=info.g[tp];if(!items||!items.length)return;
      const grp=document.createElement('div');grp.className='ch-group';
      if(tp!=='single'){const lbl=document.createElement('div');lbl.className='type-label '+(cls||CC[tp]||'');lbl.textContent=lblText;grp.appendChild(lbl);}
      const row=document.createElement('div');row.className='chip-row';
      items.slice().sort((a,b)=>a.num-b.num||normParts(a.parts).localeCompare(normParts(b.parts)))
        .forEach(r=>row.appendChild(makeRetryUnit(r,day,cls)));
      grp.appendChild(row);groups.appendChild(grp);
    });
    inner.appendChild(groups);block.appendChild(inner);body.appendChild(block);
  });
}
// 다시 풀기 칩 하나 — 정규 칩과 같은 모양(번호 + 물음)에 같은 버튼 묶음.
// 예약분을 풀고 또 틀렸으면 [다시풀기]로 한 번 더 예약한다(이 칩은 그 일차의 기록으로 남는다).
// ×는 이 예약 항목만 지운다.
function makeRetryUnit(r,day,cls){
  const unit=document.createElement('div');unit.className='prob-unit retry-unit';
  if(isWrong(r.subj,r.ci,r.type,r.num))unit.classList.add('wrong');
  const chip=document.createElement('div');
  chip.className='chip retry-chip '+(cls||CC[r.type]||'si')+(r.done?' done':(isDoingRid(r.rid)?' doing':''));
  chip.dataset.subj=r.subj;chip.dataset.ci=r.ci;chip.dataset.type=r.type;chip.dataset.num=r.num;
  setChipTitle(chip,r.subj,r.ci,r.type,r.num);
  const parts=normParts(r.parts);
  // 물음만 예약한 건 — 번호 옆에 꽉 찬 배지로 크게 붙인다(작은 첨자는 눈에 안 띈다)
  const rnote=!r.done?doingNoteRid(r.rid):'';
  chip.innerHTML=r.num+'번'+(parts?'<span class="chip-parts">'+escapeHtml(parts)+'</span>':'')
    +(rnote?'<span class="chip-doing">'+escapeHtml(rnote)+'</span>':'');
  if(parts){
    chip.classList.add('has-parts');
    const t=chip.getAttribute('title');
    chip.setAttribute('title','물음 '+parts+'만 다시 풀기'+(t?'\n'+t:''));
  }
  const cst=document.createElement('div');cst.className='cst';cst.textContent='✓';chip.appendChild(cst);
  chip.addEventListener('click',()=>{
    toggleRetryDone(r.rid);
    chip.classList.toggle('done',r.done);
    chip.classList.toggle('doing',!r.done&&isDoingRid(r.rid));   // 해제는 toggleRetryDone이 한다
    const cntEl=document.getElementById('retry-cnt');const cur=retriesForDay(day);
    if(cntEl)cntEl.textContent=cur.filter(x=>x.done).length+' / '+cur.length;
    refreshDPMeta(day);updateDBtns();
  });
  unit.appendChild(chip);
  // 이 예약으로 할 수 있는 일도 ⋯ 하나에 모은다
  const mb=document.createElement('button');mb.type='button';mb.className='pu-more';
  mb.textContent='⋯';mb.title='이 예약으로 할 일';
  mb.setAttribute('aria-haspopup','menu');
  mb.onclick=e=>{ e.stopPropagation(); openRetryMenu(mb,r,day,parts); };
  unit.appendChild(mb);
  chip.oncontextmenu=e=>{ e.preventDefault(); openRetryMenu(mb,r,day,parts); };
  let lp=null;
  chip.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch')return;
    lp=setTimeout(()=>{ lp=null; openRetryMenu(mb,r,day,parts); },550);
  });
  ['pointerup','pointercancel','pointerleave','pointermove'].forEach(ev=>
    chip.addEventListener(ev,()=>{ if(lp){clearTimeout(lp);lp=null;} }));
  return unit;
}
/** 다시풀기 예약 하나로 할 수 있는 일 */
function openRetryMenu(anchorEl,r,day,parts){
  const wrong=isWrong(r.subj,r.ci,r.type,r.num);
  // 이 항목 자신은 빼고 본다 — 자기 예약 때문에 늘 '예약됨'이면 다시 예약할 수가 없다
  const pending=RETRIES.some(x=>x.rid!==r.rid&&!x.done&&x.subj===r.subj&&x.ci===r.ci&&x.type===r.type&&x.num===r.num&&normParts(x.parts)===parts);
  const refresh=async()=>{ await saveRetries();await saveAllSubjData();buildMaps();buildDG();refreshStudyView();updateProgress(); };
  const items=[];
  items.push({head:'다시풀기 · '+retryLabel(r)});
  items.push({icon:r.done?'↩️':'✓',label:r.done?'완료 해제':'완료로 표시',onClick:()=>{
    toggleRetryDone(r.rid); refreshStudyView(); updateDBtns();
  }});
  if(!r.done){
    const doing=isDoingRid(r.rid), note=doingNoteRid(r.rid);
    items.push({icon:'⏳',label:doing?'진행중 해제':'진행중으로 표시',onClick:()=>{
      setDoingRid(r.rid,doing?null:true); refreshStudyView();
    }});
    items.push({icon:'✏️',label:note?'메모 고치기 — '+note:'어디까지 했는지 적기',onClick:()=>{
      const v=(prompt('어디까지 풀었나요?\n예) (2)까지  ·  (1)(3) 남음',note)||'').trim();
      if(v===''&&note==='')return;
      setDoingRid(r.rid,v||(doing?true:null)); refreshStudyView();
    }});
  }
  items.push({icon:wrong?'⬜':'🔴',label:wrong?'오답 해제':'오답으로 표시',onClick:()=>{
    toggleWrong(r.subj,r.ci,r.type,r.num); refreshStudyView();
  }});
  // 또 한 번 예약 — 풀어 본 뒤에야 뜻이 있다(아직 안 푼 예약을 또 잡으면 중복이다)
  if(pending){
    items.push({icon:'🔁',label:'다음 예약 취소',onClick:async()=>{
      unscheduleRetry(r.subj,r.ci,r.type,r.num,parts); await refresh();
    }});
  }else if(r.done){
    items.push({icon:'🔁',label:'또 틀렸으면 '+RETRY_OFFSET+'일 뒤 한 번 더',onClick:async()=>{
      scheduleRetry(r.subj,r.ci,r.type,r.num,day,parts);
      await refresh();
      showToast('🔁 '+(day+RETRY_OFFSET)+'일차에 다시 예약');
    }});
  }
  items.push({icon:'🔂',label:'물음만 다시풀기',onClick:async()=>{
    const v=(prompt('어느 물음만 다시 풀까요?\n예) (2)  또는  (2), (4)',parts)||'').trim();
    if(!v)return;
    if(isRetryScheduled(r.subj,r.ci,r.type,r.num,v)){ showToast('이미 예약된 물음이에요'); return; }
    scheduleRetry(r.subj,r.ci,r.type,r.num,day,v);
    await refresh();
    showToast('🔁 '+r.num+'번 '+v+' 다시풀기 예약');
  }});
  items.push({sep:true});
  items.push({icon:'🗑',label:'이 예약 지우기',cls:'danger',onClick:async()=>{
    setDoingRid(r.rid,null);
    unscheduleRetryByRid(r.rid); await refresh();
  }});
  openPopMenu(anchorEl,items);
}
function renderDPChunks(body,sp,subj){
    const byCI={},order=[];
    sp.forEach(p=>{if(!byCI[p.ci]){byCI[p.ci]={ch:p.ch,ci:p.ci,g:{}};order.push(p.ci);}if(!byCI[p.ci].g[p.type])byCI[p.ci].g[p.type]=[];byCI[p.ci].g[p.type].push(p.num);});
    [...new Set(order)].sort((a,b)=>a-b).forEach(ci=>{
      const info=byCI[ci];
      const dispCh=subj==='tax'?taxDisplayName(info.ch):info.ch;
      const block=document.createElement('div');block.className='ch-block';
      const inner=document.createElement('div');inner.className='ch-block-inner';
      const nm=document.createElement('div');nm.className='ch-name';
      const nmT=document.createElement('span');nmT.className='ch-name-text';nmT.textContent=dispCh;nm.appendChild(nmT);inner.appendChild(nm);
      const groups=document.createElement('div');groups.className='ch-groups';
      // 동적: 해당 과목의 col 정의에서 type+label 페어 추출
      const subjDef=SUBJECTS.find(x=>x.id===subj);
      const typeDefs=subjDef?subjDef.cols.map(c=>({type:colKeyToType(subj,c.key),label:c.label||c.key,cls:c.cls})):[{type:'theory',label:'이론',cls:'th'}];
      typeDefs.forEach(({type:tp,label:lblText,cls})=>{
        const nums=info.g[tp];if(!nums||!nums.length)return;
        const grp=document.createElement('div');grp.className='ch-group';
        if(tp!=='single'){const lbl=document.createElement('div');lbl.className='type-label '+(cls||CC[tp]||'');lbl.textContent=lblText;grp.appendChild(lbl);}
        const row=document.createElement('div');row.className='chip-row';
        nums.forEach(num=>row.appendChild(makeProbUnit(subj,ci,tp,num,cls)));
        grp.appendChild(row);groups.appendChild(grp);
      });
      inner.appendChild(groups);block.appendChild(inner);body.appendChild(block);
    });
}

/** 일차 패널 요약 — 문제 수 · 완료 수 (물음 가중치가 있으면 분량도) */
function dpMetaText(day){
  const ps=(getDM()[day])||[];const rs=retriesForDay(day);
  const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length + rs.filter(r=>r.done).length;
  const totalN=ps.length+rs.length;
  const load=ps.reduce((a,p)=>a+weightOf(p.subj,p.ci,p.type,p.num),0)
            +rs.reduce((a,r)=>a+weightOf(r.subj,r.ci,r.type,r.num),0);
  const doingN=ps.filter(p=>!dn(p.subj,p.ci,p.type,p.num)&&isDoing(p.subj,p.ci,p.type,p.num)).length
              +rs.filter(r=>!r.done&&isDoingRid(r.rid)).length;
  return totalN+'문제 · '+dk+'개 완료'+(doingN?' · '+doingN+'개 진행중':'')+(load>totalN?' · 분량 '+load:'');
}
function refreshDPMeta(day){
  if(day==null)return;
  const ps=(getDM()[day])||[];const rs=retriesForDay(day);
  const dk=ps.filter(p=>dn(p.subj,p.ci,p.type,p.num)).length + rs.filter(r=>r.done).length;
  const totalN=ps.length+rs.length;
  const allD=totalN>0&&dk===totalN;
  const sub=document.getElementById('dp-sub');if(sub)sub.textContent=dpMetaText(day);
  const btn=document.getElementById('all-btn');if(btn){btn.className='toggle-all-btn '+(allD?'ad':'nd');btn.textContent=allD?'전체 해제':'전체 완료';}
}
function toggleAll(day){
  const ps=(getDM()[day])||[];const rs=retriesForDay(day);
  const allD=(ps.length+rs.length)>0 && ps.every(p=>dn(p.subj,p.ci,p.type,p.num)) && rs.every(r=>r.done);
  const nv=!allD;
  ps.forEach(p=>{S[gk(p.subj,p.ci,p.type,p.num)]=nv;recordSolve(p.subj,p.ci,p.type,p.num,nv);});
  rs.forEach(r=>{r.done=nv;recordSolve(r.subj,r.ci,r.type,r.num,nv);const pid=r.pid||pidOf(r.subj,r.ci,r.type,r.num);if(pid){const k=pid+'|'+todayStr();if(nv)RETRY_DONE[k]=true;else delete RETRY_DONE[k];}});
  let reflow=false;
  if(!nv)ps.forEach(p=>{ if(clearRetryAndWrong(p.subj,p.ci,p.type,p.num))reflow=true; });   // 전체 해제 시 오답·다시풀기도 해제
  saveState();saveLog();saveRetries();saveRetryDone();
  if(reflow){buildMaps();buildDG();saveAllSubjData();}
  renderDP(day);refreshDPMeta(day);updateProgress();updateDBtns();
}

// ══════════════════════════════════════════
// 장별 뷰
// ══════════════════════════════════════════
function renderChaps(){
  const con=document.getElementById('chap-con');con.innerHTML='';
  const targetSubjs=curSubj==='all'?SUBJECTS:SUBJECTS.filter(s=>s.id===curSubj);
  targetSubjs.forEach(s=>{
    const data=DATA[s.id]||[];
    if(curSubj==='all'){
      const h=document.createElement('div');h.className='subj-hdr';
      const dot=document.createElement('div');dot.className='subj-dot';dot.style.background=subjColorVar(s.id);
      const nm=document.createElement('span');nm.textContent=s.name;
      h.appendChild(dot);h.appendChild(nm);con.appendChild(h);
    }
    // 세법 특화: 부-/법-/소- 그룹 렌더링
    if(s.id==='tax'){
      const taxGroups=[{prefix:'부-',label:'부가가치세'},{prefix:'법-',label:'법인세'},{prefix:'소-',label:'소득세'}];
      let hasGroup=false;
      taxGroups.forEach(({prefix,label})=>{
        const indices=[];
        data.forEach((ch,ci)=>{if((ch.ch||'').startsWith(prefix))indices.push(ci);});
        if(!indices.length)return;
        hasGroup=true;
        const gh=document.createElement('div');
        gh.style.cssText='display:flex;align-items:center;gap:6px;padding:10px 0 6px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--tax);';
        const dot=document.createElement('div');dot.style.cssText='width:5px;height:5px;border-radius:50%;background:var(--tax);opacity:.6;';
        const nm=document.createElement('span');nm.textContent=label;
        const line=document.createElement('div');line.style.cssText='flex:1;height:1px;background:var(--tax-border);';
        gh.appendChild(dot);gh.appendChild(nm);gh.appendChild(line);con.appendChild(gh);
        indices.forEach(ci=>addChapRow(con,data[ci],ci,s.id));
      });
      if(!hasGroup)data.forEach((ch,ci)=>addChapRow(con,ch,ci,s.id));
    }else{
      data.forEach((ch,ci)=>addChapRow(con,ch,ci,s.id));
    }
  });
}
function taxDisplayName(ch){return ch.replace(/^(부|법|소)-/,'');}
function addChapRow(con,ch,ci,subj){
  const subjDef=SUBJECTS.find(x=>x.id===subj);
  if(!subjDef)return;
  const isTax=subj==='tax';
  // 동적: 모든 col을 순회하며 dk/tot 계산
  let dk=0,tot=0;
  subjDef.cols.forEach(col=>{
    const tp=colKeyToType(subj,col.key);
    (ch[col.key]||[]).forEach(p=>{
      tot++;
      if(dn(subj,ci,tp,p[0]))dk++;
    });
  });
  const pct=tot>0?Math.round(dk/tot*100):0;
  const barColor=subjColorVar(subj);
  const row=document.createElement('div');row.className='cr exp';
  const dispName=isTax?taxDisplayName(ch.ch):ch.ch;
  row.innerHTML=`<div class="ch-hdr"><div class="ch-nm">${escapeHtml(dispName)}</div><div class="ch-bw"><div class="ch-bl"><span>${dk}/${tot}</span><span>${pct}%</span></div><div class="ch-bt"><div class="ch-bf" id="fcb${subj}${ci}" style="width:${pct}%;background:${barColor}"></div></div></div><div class="ch-tog">▾</div></div>`;
  row.addEventListener('click',()=>row.classList.toggle('exp'));
  const pp=document.createElement('div');pp.className='pp';
  // 동적 typeDefs
  subjDef.cols.forEach(col=>{
    const probs=ch[col.key]||[];
    if(!probs.length)return;
    const tp=colKeyToType(subj,col.key);
    const tl=document.createElement('div');tl.className='ps-t';tl.textContent=col.label||col.key;pp.appendChild(tl);
    const pc=document.createElement('div');pc.className='pchips';
    // 일차별 뷰와 똑같이 오답·다시풀기·물음＋·날짜·미루기를 쓸 수 있게 같은 묶음을 쓴다
    probs.forEach(p=>{
      const u=makeProbUnit(subj,ci,tp,p[0],col.cls);
      const chip=u.querySelector('.chip');
      if(chip){
        // 장별 뷰에서는 칩에 일차를 같이 보여준다(어느 일차 문제인지 알아야 하니까)
        if(p[1]>=1&&p[1]!==POSTPONE_DAY&&!chip.querySelector('.chip-day')){
          const sup=document.createElement('sup');sup.className='chip-day';sup.textContent=p[1]+'일';
          chip.insertBefore(sup,chip.querySelector('.chip-doing')||chip.querySelector('.cst'));
        }
        chip.addEventListener('click',()=>setTimeout(()=>updateProgress(),0));
      }
      pc.appendChild(u);
    });
    pp.appendChild(pc);
  });
  con.appendChild(row);con.appendChild(pp);
}

// ══════════════════════════════════════════
// 진도
// ══════════════════════════════════════════
function cntSubj(data,subj,keyMap){
  let d=0,t=0;
  if(subj==='tax'){data.forEach((ch,ci)=>{[['th','theory'],['ca','calc']].forEach(([k,tp])=>{(ch[k]||[]).forEach(p=>{t++;if(dn(subj,ci,tp,p[0]))d++;});});});}
  else if(keyMap){data.forEach((ch,ci)=>{keyMap.forEach(([k,tp])=>{ch[k].forEach(p=>{t++;if(dn(subj,ci,tp,p[0]))d++;});});});}
  else{data.forEach((ch,ci)=>{ch.p.forEach(p=>{t++;if(dn(subj,ci,'single',p[0]))d++;});});}
  return[d,t];
}
function updateProgress(){
  // 동적 과목별 진도 계산
  let totalD=0, totalT=0;
  const results={};
  SUBJECTS.forEach(s=>{
    const data=DATA[s.id]||[];
    let d=0, t=0;
    data.forEach((ch,ci)=>{
      s.cols.forEach(col=>{
        (ch[col.key]||[]).forEach(p=>{
          t++;
          // type 매핑: 첫번째 col이 'theory'/'single'/'basic'/'adv'/'calc' 중 어느 것에 해당하는지는 cls로 추정
          // 단순화: 진도 키는 cls 기반
          const typeName = colKeyToType(s.id, col.key);
          if(dn(s.id,ci,typeName,p[0]))d++;
        });
      });
    });
    results[s.id]={d,t};
    totalD+=d;totalT+=t;
  });

  const pct=(a,b)=>b>0?Math.round(a/b*100):0;
  SUBJECTS.forEach(s=>{
    const r=results[s.id];
    const b=document.getElementById('bar-'+s.id);
    const l=document.getElementById('lbl-'+s.id);
    const bb=document.getElementById('b-'+s.id);
    if(b)b.style.width=pct(r.d,r.t)+'%';
    if(l)l.textContent=pct(r.d,r.t)+'%';
    if(bb)bb.textContent=pct(r.d,r.t)+'%';
  });
  const barTotal=document.getElementById('bar-total');
  if(barTotal)barTotal.style.width=pct(totalD,totalT)+'%';
  const pctTotal=document.getElementById('pct-total');
  if(pctTotal)pctTotal.textContent=pct(totalD,totalT)+'%';
  const footCount=document.getElementById('foot-count');
  if(footCount)footCount.textContent=`${totalD} / ${totalT} 문제`;
  const bAll=document.getElementById('b-all');
  if(bAll)bAll.textContent=pct(totalD,totalT)+'%';
}

// 컬럼 key → 진도 type 매핑 (기존 진도 데이터와 호환)
function colKeyToType(subjId, colKey){
  // 기본 매핑 (재무회계: t→theory, b→basic, a→adv 등)
  const map={t:'theory',b:'basic',a:'adv',th:'theory',ca:'calc',p:'single'};
  return map[colKey]||colKey;
}

