// ══════════════════════════════════════════
// 문제 세트 — 문제집에서 골라 묶은 꾸러미
// ══════════════════════════════════════════
// 일차·장과 무관하게 내가 고른 문제만 모아 둔다.
//   예) '워밍업' = 각 장 1번 문제 모음,  '계산 약한 곳' = 오답 모음
//  SETS: [{ sid, name, pids:[pid], created }]
//   - 문제는 pid로 잡는다. 일차를 밀거나 당겨도, 장 이름이 바뀌어도 따라간다.
//   - 완료 표시는 원래 문제(S)와 같은 것을 쓴다. 세트에서 체크하면 일차별에서도 체크된다.
let SETS=[];
let _setPickSid=null;     // 고르는 중인 세트
let _setPickSel=null;     // 고르는 중의 임시 선택(Set)
let _setPickCol='all';    // 고르기 화면의 유형 거르개

async function saveSets(){
  try{ await idbSet('sets',SETS); }
  catch(_){ try{ localStorage.setItem('sets',JSON.stringify(SETS)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadSets(){
  try{ const v=await idbGet('sets'); if(Array.isArray(v))SETS=v; }
  catch(_){ try{ const s=localStorage.getItem('sets'); if(s)SETS=JSON.parse(s); }catch(__){} }
}
let _sidSeq=0;
function newSid(){ _sidSeq=(_sidSeq+1)&0xffff; return 's'+Date.now().toString(36)+_sidSeq.toString(36); }

// ── pid로 문제 찾기 ──────────────────────
// DATA를 훑어 만든 색인. 문제를 고치거나 일차를 옮기면 buildMaps()가 다시 불리니 거기서 비운다.
let _pidIdx=null;
function invalidatePidIndex(){ _pidIdx=null; }
function pidIndex(){
  if(_pidIdx)return _pidIdx;
  const idx={};
  SUBJECTS.forEach(s=>{
    const data=DATA[s.id]||[];
    data.forEach((ch,ci)=>{
      (s.cols||[]).forEach(col=>{
        const tp=colKeyToType(s.id,col.key);
        (ch[col.key]||[]).forEach(p=>{
          if(Array.isArray(p)&&p[2])idx[p[2]]={subj:s.id,ci,type:tp,num:p[0],day:p[1],
                                               ch:ch.ch||'',cls:col.cls,colLabel:col.label||col.key};
        });
      });
    });
  });
  _pidIdx=idx;
  return idx;
}
function locOfPid(pid){ return pidIndex()[pid]||null; }

// ── 세트 다루기 ──────────────────────────
function getSet(sid){ return SETS.find(x=>x.sid===sid)||null; }
/** 지금 화면(과목 선택)에 보여 줄 세트 — 멤버가 하나라도 그 과목이면 보인다 */
function setsForView(){
  if(curSubj==='all')return SETS;
  return SETS.filter(st=>setSubjs(st).includes(curSubj));
}
function setSubjs(st){
  const out=[];
  (st.pids||[]).forEach(pid=>{ const l=locOfPid(pid); if(l&&!out.includes(l.subj))out.push(l.subj); });
  return out;
}
/** 없어진 문제(문제집에서 지운 것)는 빼고 센다.
 *  과목 탭이 한 과목이면 그 과목 것만 — 다른 과목 문제까지 섞여 보이면 헷갈린다. */
function setMembers(st,all){
  let ms=(st.pids||[]).map(pid=>({pid,loc:locOfPid(pid)})).filter(x=>x.loc);
  if(!all&&curSubj!=='all')ms=ms.filter(m=>m.loc.subj===curSubj);
  return ms;
}
function setProgress(st){
  const ms=setMembers(st);
  const whole=setMembers(st,true);
  const done=ms.filter(m=>dn(m.loc.subj,m.loc.ci,m.loc.type,m.loc.num)).length;
  return {done,total:ms.length,whole:whole.length,missing:(st.pids||[]).length-whole.length};
}
async function createSet(name){
  const nm=(name||'').trim().slice(0,30); if(!nm)return null;
  const st={sid:newSid(),name:nm,pids:[],created:todayStr()};
  SETS.push(st); await saveSets();
  return st;
}
async function renameSet(sid,name){
  const st=getSet(sid); const nm=(name||'').trim().slice(0,30);
  if(!st||!nm)return false;
  st.name=nm; await saveSets(); return true;
}
async function removeSet(sid){
  const i=SETS.findIndex(x=>x.sid===sid); if(i<0)return false;
  SETS.splice(i,1); await saveSets(); return true;
}
/** 세트에서 문제 하나 빼기 */
async function removeFromSet(sid,pid){
  const st=getSet(sid); if(!st)return false;
  const i=(st.pids||[]).indexOf(pid); if(i<0)return false;
  st.pids.splice(i,1); await saveSets(); return true;
}

// ══════════════════════════════════════════
// 세트 목록 화면
// ══════════════════════════════════════════
function renderSets(){
  const con=document.getElementById('set-con'); if(!con)return;
  con.innerHTML='';
  if(_setPickSid){ renderSetPicker(con); return; }

  const list=setsForView();
  const head=document.createElement('div');head.className='set-head';
  const nb=document.createElement('button');nb.type='button';nb.className='rbtn';
  nb.textContent='＋ 새 세트';nb.onclick=askNewSet;
  head.appendChild(nb);
  const hint=document.createElement('span');hint.className='set-hint';
  hint.textContent=list.length?'문제를 골라 묶어 두는 곳이에요':'';
  head.appendChild(hint);
  con.appendChild(head);

  if(!list.length){
    const e=document.createElement('div');e.className='set-empty';
    e.innerHTML='<div class="se-t">아직 세트가 없어요</div>'+
      '<div class="se-d">일차·장과 상관없이 내가 고른 문제만 모아 두는 꾸러미예요.<br>'+
      '예) <b>워밍업</b> — 각 장 1번 문제 모음 · <b>계산 약한 곳</b> — 오답 모음</div>';
    con.appendChild(e);
    return;
  }
  list.forEach(st=>con.appendChild(makeSetCard(st)));
}
function makeSetCard(st){
  const card=document.createElement('div');card.className='set-card';
  const pr=setProgress(st);
  const pct=pr.total?Math.round(pr.done/pr.total*100):0;

  const hdr=document.createElement('div');hdr.className='set-hdr';
  const nm=document.createElement('div');nm.className='set-nm';nm.textContent=st.name;
  const cnt=document.createElement('div');cnt.className='set-cnt';
  cnt.textContent=pr.total?pr.done+' / '+pr.total:(pr.whole?'이 과목 문제 없음':'빈 세트');
  if(pr.whole>pr.total){   // 다른 과목 문제도 든 세트 — 지금은 이 과목 것만 보인다
    const more=document.createElement('span');more.className='set-more-n';
    more.textContent='전체 '+pr.whole;
    more.title='다른 과목 문제까지 하면 '+pr.whole+'개예요. 과목 탭을 전체로 두면 다 보여요';
    cnt.appendChild(document.createTextNode(' '));cnt.appendChild(more);
  }
  const mb=document.createElement('button');mb.type='button';mb.className='pu-more set-more';
  mb.textContent='⋯';mb.title='세트 메뉴';
  mb.onclick=e=>{ e.stopPropagation(); openSetMenu(mb,st.sid); };
  hdr.appendChild(nm);hdr.appendChild(cnt);hdr.appendChild(mb);
  card.appendChild(hdr);

  const bar=document.createElement('div');bar.className='set-bar';
  const fill=document.createElement('div');fill.className='set-bar-f';
  fill.style.width=pct+'%';
  bar.appendChild(fill);card.appendChild(bar);

  const body=document.createElement('div');body.className='set-body';
  const ms=setMembers(st);
  if(!ms.length){
    const e=document.createElement('div');e.className='set-none';
    e.textContent=pr.whole?'이 과목 문제는 없어요 — 과목 탭을 전체로 두면 보여요'
                 :(pr.missing?'고른 문제가 문제집에서 사라졌어요':'아직 고른 문제가 없어요 — ⋯에서 문제 고르기');
    body.appendChild(e);
  }else{
    // 장별로 묶어 보여준다 — 어느 장에서 온 문제인지 알아야 하니까
    const groups=[],byKey={};
    ms.forEach(m=>{
      const key=m.loc.subj+'|'+m.loc.ci;
      if(!byKey[key]){ byKey[key]={subj:m.loc.subj,ch:m.loc.ch,items:[]}; groups.push(byKey[key]); }
      byKey[key].items.push(m);
    });
    groups.forEach(g=>{
      const row=document.createElement('div');row.className='set-grp';
      const lb=document.createElement('div');lb.className='set-grp-l';
      if(curSubj==='all'){
        const dot=document.createElement('span');dot.className='set-dot';
        dot.style.background=subjColorVar(g.subj);lb.appendChild(dot);
      }
      const t=document.createElement('span');
      t.textContent=(g.subj==='tax'?taxDisplayName(g.ch):g.ch)||'(장 이름 없음)';
      lb.appendChild(t);
      row.appendChild(lb);
      const chips=document.createElement('div');chips.className='pchips';
      g.items.forEach(m=>{
        const u=makeProbUnit(m.loc.subj,m.loc.ci,m.loc.type,m.loc.num,m.loc.cls);
        const chip=u.querySelector('.chip');
        if(chip)chip.addEventListener('click',()=>setTimeout(()=>{ updateProgress(); renderSets(); },0));
        chips.appendChild(u);
      });
      row.appendChild(chips);
      body.appendChild(row);
    });
  }
  card.appendChild(body);
  if(pr.missing){
    const w=document.createElement('div');w.className='set-warn';
    w.textContent='⚠ 문제집에서 사라진 문제 '+pr.missing+'개는 빼고 셌어요';
    card.appendChild(w);
  }
  return card;
}
function askNewSet(){
  const nm=(prompt('세트 이름을 지어 주세요\n예) 워밍업  ·  계산 약한 곳  ·  시험 전날')||'').trim();
  if(!nm)return;
  createSet(nm).then(st=>{ if(st)openSetPicker(st.sid); });
}
function openSetMenu(anchorEl,sid){
  const st=getSet(sid); if(!st)return;
  const items=[];
  items.push({head:st.name});
  items.push({icon:'✓',label:'문제 고르기',onClick:()=>openSetPicker(sid)});
  items.push({icon:'✏️',label:'이름 바꾸기',onClick:()=>{
    const nm=(prompt('세트 이름',st.name)||'').trim();
    if(nm)renameSet(sid,nm).then(()=>renderSets());
  }});
  const ms=setMembers(st);
  if(ms.length){
    const allDone=ms.every(m=>dn(m.loc.subj,m.loc.ci,m.loc.type,m.loc.num));
    items.push({icon:allDone?'↩️':'✓',label:allDone?'전부 완료 해제':'전부 완료로 표시',onClick:async()=>{
      ms.forEach(m=>{
        S[gk(m.loc.subj,m.loc.ci,m.loc.type,m.loc.num)]=!allDone;
        recordSolve(m.loc.subj,m.loc.ci,m.loc.type,m.loc.num,!allDone);
      });
      await saveState();await saveLog();
      buildMaps();buildDG();updateProgress();renderSets();
    }});
  }
  items.push({sep:true});
  items.push({icon:'🗑',label:'세트 지우기',cls:'danger',onClick:()=>{
    if(!confirm('"'+st.name+'" 세트를 지울까요?\n(문제 자체나 완료 기록은 그대로예요)'))return;
    removeSet(sid).then(()=>renderSets());
  }});
  openPopMenu(anchorEl,items);
}

// ══════════════════════════════════════════
// 문제 고르기
// ══════════════════════════════════════════
function openSetPicker(sid){
  const st=getSet(sid); if(!st)return;
  _setPickSid=sid;
  _setPickSel=new Set(st.pids||[]);
  _setPickCol='all';
  renderSets();
  const con=document.getElementById('set-con');
  if(con)con.scrollIntoView({block:'start',behavior:'smooth'});
}
function closeSetPicker(save){
  if(save&&_setPickSid){
    const st=getSet(_setPickSid);
    if(st){
      // 고른 순서가 아니라 문제집 차례대로 담는다 — 세트를 열었을 때 장 순서로 보이게
      const order=[];
      SUBJECTS.forEach(s=>{
        (DATA[s.id]||[]).forEach(ch=>{
          (s.cols||[]).forEach(col=>{
            (ch[col.key]||[]).forEach(p=>{ if(p[2]&&_setPickSel.has(p[2]))order.push(p[2]); });
          });
        });
      });
      st.pids=order;
      saveSets();
    }
  }
  _setPickSid=null;_setPickSel=null;
  renderSets();
}
/** 지금 고르기 화면이 다루는 과목 — '전체'면 모든 과목 */
function pickSubjs(){ return curSubj==='all'?SUBJECTS:SUBJECTS.filter(s=>s.id===curSubj); }
function pickCols(s){
  const cols=s.cols||[];
  return _setPickCol==='all'?cols:cols.filter(c=>(c.label||c.key)===_setPickCol);
}
function renderSetPicker(con){
  const st=getSet(_setPickSid);
  if(!st){ _setPickSid=null; renderSets(); return; }

  const bar=document.createElement('div');bar.className='pick-bar';
  const t=document.createElement('div');t.className='pick-t';
  t.innerHTML='<b>'+escapeHtml(st.name)+'</b> 에 담을 문제 고르기';
  const n=document.createElement('div');n.className='pick-n';
  n.id='pick-n';n.textContent=_setPickSel.size+'개 선택';
  const ok=document.createElement('button');ok.type='button';ok.className='rbtn';
  ok.textContent='담기';ok.onclick=()=>closeSetPicker(true);
  const no=document.createElement('button');no.type='button';no.className='rbtn sec';
  no.textContent='취소';no.onclick=()=>closeSetPicker(false);
  bar.appendChild(t);bar.appendChild(n);bar.appendChild(no);bar.appendChild(ok);
  con.appendChild(bar);

  // 유형 거르개 — 이론만, 기본만처럼 좁혀 놓고 고르면 훨씬 빠르다
  const labels=[];
  pickSubjs().forEach(s=>(s.cols||[]).forEach(c=>{ const l=c.label||c.key; if(!labels.includes(l))labels.push(l); }));
  if(labels.length>1){
    const fl=document.createElement('div');fl.className='pick-filter';
    const mk=(label,val)=>{
      const b=document.createElement('button');b.type='button';
      b.className='pick-f'+(_setPickCol===val?' on':'');b.textContent=label;
      b.onclick=()=>{ _setPickCol=val; renderSets(); };
      fl.appendChild(b);
    };
    mk('전체','all'); labels.forEach(l=>mk(l,l));
    con.appendChild(fl);
  }

  // 빠른 고르기 — '각 장 1번 문제' 같은 건 손으로 찍으면 한참 걸린다
  const qa=document.createElement('div');qa.className='pick-quick';
  const q=(label,title,fn)=>{
    const b=document.createElement('button');b.type='button';b.className='pick-q';
    b.textContent=label;b.title=title;b.onclick=fn;qa.appendChild(b);
  };
  q('각 장 처음 N개','장마다 앞에서부터 N개씩 담기',()=>{
    const v=parseInt(prompt('각 장에서 앞에서부터 몇 개씩 담을까요?','1')||'',10);
    if(!(v>=1))return;
    eachPickChapter((probs)=>{ probs.slice(0,v).forEach(p=>_setPickSel.add(p[2])); });
    renderSets();
  });
  q('오답 전부','오답으로 표시해 둔 문제 담기',()=>{
    eachPickChapter((probs)=>{ probs.forEach(p=>{ if(p[2]&&WRONG[p[2]])_setPickSel.add(p[2]); }); });
    renderSets();
  });
  q('아직 안 푼 것','완료하지 않은 문제 담기',()=>{
    eachPickChapter((probs,ctx)=>{ probs.forEach(p=>{ if(p[2]&&!dn(ctx.subj,ctx.ci,ctx.type,p[0]))_setPickSel.add(p[2]); }); });
    renderSets();
  });
  q('보이는 것 모두 해제','지금 화면의 선택을 전부 풀기',()=>{
    eachPickChapter((probs)=>{ probs.forEach(p=>{ if(p[2])_setPickSel.delete(p[2]); }); });
    renderSets();
  });
  con.appendChild(qa);

  // 장별 목록
  pickSubjs().forEach(s=>{
    const cols=pickCols(s);
    if(!cols.length)return;
    if(curSubj==='all'){
      const h=document.createElement('div');h.className='subj-hdr';
      const dot=document.createElement('div');dot.className='subj-dot';dot.style.background=subjColorVar(s.id);
      const nm=document.createElement('span');nm.textContent=s.name;
      h.appendChild(dot);h.appendChild(nm);con.appendChild(h);
    }
    (DATA[s.id]||[]).forEach((ch,ci)=>{
      const rows=[];
      cols.forEach(col=>{
        const probs=(ch[col.key]||[]).filter(p=>Array.isArray(p)&&p[2]);
        if(probs.length)rows.push({col,probs});
      });
      if(!rows.length)return;
      const box=document.createElement('div');box.className='pick-ch';
      const hd=document.createElement('div');hd.className='pick-ch-h';
      const nm=document.createElement('span');nm.textContent=(s.id==='tax'?taxDisplayName(ch.ch):ch.ch)||'(장 이름 없음)';
      hd.appendChild(nm);
      const all=document.createElement('button');all.type='button';all.className='pick-all';
      const pidsHere=[].concat(...rows.map(r=>r.probs.map(p=>p[2])));
      const everyOn=pidsHere.every(pid=>_setPickSel.has(pid));
      all.textContent=everyOn?'이 장 해제':'이 장 전부';
      all.onclick=()=>{
        pidsHere.forEach(pid=>{ if(everyOn)_setPickSel.delete(pid); else _setPickSel.add(pid); });
        renderSets();
      };
      hd.appendChild(all);
      box.appendChild(hd);
      rows.forEach(({col,probs})=>{
        const tl=document.createElement('div');tl.className='ps-t';tl.textContent=col.label||col.key;
        box.appendChild(tl);
        const wrap=document.createElement('div');wrap.className='pchips';
        probs.forEach(p=>{
          const b=document.createElement('button');b.type='button';
          const on=_setPickSel.has(p[2]);
          b.className='chip pick-chip '+(col.cls||'si')+(on?' picked':'');
          b.innerHTML=p[0]+'번'+(on?'<span class="pick-tick">✓</span>':'');
          b.onclick=()=>{
            if(_setPickSel.has(p[2]))_setPickSel.delete(p[2]); else _setPickSel.add(p[2]);
            b.classList.toggle('picked',_setPickSel.has(p[2]));
            b.innerHTML=p[0]+'번'+(_setPickSel.has(p[2])?'<span class="pick-tick">✓</span>':'');
            const nEl=document.getElementById('pick-n');
            if(nEl)nEl.textContent=_setPickSel.size+'개 선택';
          };
          wrap.appendChild(b);
        });
        box.appendChild(wrap);
      });
      con.appendChild(box);
    });
  });
}
/** 고르기 화면에 보이는 (과목·장·유형) 묶음마다 콜백 */
function eachPickChapter(fn){
  pickSubjs().forEach(s=>{
    pickCols(s).forEach(col=>{
      const tp=colKeyToType(s.id,col.key);
      (DATA[s.id]||[]).forEach((ch,ci)=>{
        const probs=(ch[col.key]||[]).filter(p=>Array.isArray(p)&&p[2]);
        if(probs.length)fn(probs,{subj:s.id,ci,type:tp});
      });
    });
  });
}
