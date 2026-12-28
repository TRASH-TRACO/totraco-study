// ══════════════════════════════════════════
// 할 일 (Todo)
// ══════════════════════════════════════════
// 공부와 직접 묶이지 않는 잡다한 할 일을 적어두는 탭.
// TODOS: [{ id, text, done, created, doneAt, ord, due, pri }]
//   ord — 우선순위 = 목록에서의 순서. 손잡이(⠿)를 끌어 바꾼다. 작을수록 위.
//   due — 'YYYY-MM-DD' 예정일(선택). 넣으면 학습 캘린더에도 뜬다.
//   pri — 예전 우선순위(높음/보통/낮음). 지금은 정렬에 쓰지 않고, 처음 한 번
//         그때 보이던 순서를 ord로 옮기는 데만 쓴다(기존 사용자 순서 보존).
// 완료한 건 아래로 내린다.
let TODOS=[];
let _todoEditId=null;            // 수정 중인 항목
let _todoEditEsc=false;          // 취소로 빠져나가는 중이면 blur 저장을 건너뛴다
// 완료 묶음 접기 — 쌓이면 목록이 길어져 기본은 접어 둔다. 상태는 이 기기에만 남긴다.
const TODO_DONE_KEY='todoDoneOpen';
function todoDoneOpen(){ try{ return localStorage.getItem(TODO_DONE_KEY)==='1'; }catch(_){ return false; } }
function toggleTodoDone(){
  try{ localStorage.setItem(TODO_DONE_KEY, todoDoneOpen()?'0':'1'); }catch(_){}
  renderTodos();
}
const TODO_MAX=200;              // 한 줄 길이 제한
/** 예전 우선순위 값(2:높음 1:보통 0:낮음) — 순서(ord)로 옮기는 마이그레이션에만 쓴다 */
function todoPri(t){ const n=Number(t&&t.pri); return (n===0||n===2)?n:1; }

/** 예정일 라벨 — 올해면 '12/25', 다른 해면 '26/12/25' */
function todoDueLabel(ds){
  if(!ds)return '';
  const [y,m,d]=ds.split('-');
  return (String(new Date().getFullYear())===y?'':y.slice(2)+'/')+Number(m)+'/'+Number(d);
}
function newTodoId(){ return 't'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }

async function saveTodos(){
  try{ await idbSet('todos',TODOS); }
  catch(_){ try{ localStorage.setItem('todos',JSON.stringify(TODOS)); }catch(__){} }
  window.CloudSync?.schedulePush();
}
async function loadTodos(){
  try{ const v=await idbGet('todos'); if(Array.isArray(v))TODOS=v; }
  catch(_){ try{ const s=localStorage.getItem('todos'); if(s)TODOS=JSON.parse(s); }catch(__){} }
  if(!Array.isArray(TODOS))TODOS=[];
  ensureTodoOrd();
}
/** 순서 번호가 없는 항목에 번호를 매긴다 — 예전 우선순위·예정일 순서를 그대로 옮긴다. */
function ensureTodoOrd(){
  if(!TODOS.length||TODOS.every(t=>typeof t.ord==='number'))return;
  const idx=new Map(TODOS.map((t,i)=>[t.id,i]));
  const legacy=[...TODOS].sort((a,b)=>{
    const pa=todoPri(a),pb=todoPri(b);
    if(pa!==pb)return pb-pa;
    const da=a.due||'9999',db=b.due||'9999';
    if(da!==db)return da.localeCompare(db);
    return idx.get(a.id)-idx.get(b.id);
  });
  legacy.forEach((t,i)=>{ t.ord=i; });
  saveTodos();
}
function nextTodoOrd(){
  return TODOS.reduce((m,t)=>Math.max(m,typeof t.ord==='number'?t.ord:0),0)+1;
}

// ── 조작 ──────────────────────────────────
/** 구분선인가 — 목록을 눈으로 나누기만 하는 줄. 체크·예정일·완료 개념이 없다. */
function isSep(t){ return !!(t&&t.sep); }
/** '---' 처럼 줄표만 적으면 구분선으로 본다 */
function looksLikeSep(text){ return /^[-–—\s_=·]{3,}$/.test((text||'').trim()); }
function addTodo(text){
  const raw=(text||'').trim();
  if(!raw)return false;
  if(looksLikeSep(raw))return addTodoSep();
  TODOS.push({id:newTodoId(),text:raw.slice(0,TODO_MAX),done:false,created:todayStr(),ord:nextTodoOrd()});
  saveTodos();
  return true;
}
/** 구분선 추가 — 이름을 달면 그 자리에 가운데 글씨로 보인다 */
function addTodoSep(label){
  TODOS.push({id:newTodoId(),sep:true,text:(label||'').trim().slice(0,40),done:false,
              created:todayStr(),ord:nextTodoOrd()});
  saveTodos();
  return true;
}
function addSepFromButton(){
  addTodoSep();
  renderTodos();
  const inp=document.getElementById('todo-input'); if(inp)inp.focus();
}
/** 예정일 지정/해제 — 넣으면 학습 캘린더에도 표시된다 */
function setTodoDue(id,date){
  const it=TODOS.find(x=>x.id===id); if(!it)return;
  if(date)it.due=date; else delete it.due;
  saveTodos();
}
function updateTodo(id,text){
  const it=TODOS.find(x=>x.id===id); if(!it)return false;
  const t=(text||'').trim().slice(0,TODO_MAX);
  if(isSep(it)){ it.text=t.slice(0,40); saveTodos(); return true; }   // 구분선은 비워도 선으로 남는다
  if(!t){ return removeTodo(id); }   // 비우면 삭제와 같다
  if(it.text===t)return false;
  it.text=t;saveTodos();return true;
}
/** 반복(루틴) 켜고 끄기 — 완료해도 같은 할 일이 그 자리에 다시 생긴다 */
function toggleTodoRepeat(id){
  const it=TODOS.find(x=>x.id===id); if(!it||isSep(it))return;
  if(it.rep)delete it.rep; else it.rep=true;
  saveTodos();
}
function toggleTodo(id){
  const it=TODOS.find(x=>x.id===id); if(!it)return;
  it.done=!it.done;
  if(it.done){
    it.doneAt=todayStr();
    if(it.rep){
      // 반복이면 완료한 건 '한 기록'으로 남기고, 같은 할 일을 같은 자리에 새로 만든다.
      // 기록에서는 반복 표시를 떼어 둔다 — 그 줄을 다시 체크해도 또 생기지 않게.
      delete it.rep;
      TODOS.push({id:newTodoId(),text:it.text,done:false,created:todayStr(),
                  ord:(typeof it.ord==='number'?it.ord:nextTodoOrd()),rep:true});
    }
  }else{ delete it.doneAt; it.ord=nextTodoOrd(); }   // 다시 할 일로 올라오면 맨 아래에
  saveTodos();
}
function removeTodo(id){
  const i=TODOS.findIndex(x=>x.id===id); if(i<0)return false;
  TODOS.splice(i,1);saveTodos();return true;
}
function clearDoneTodos(){
  const n=TODOS.filter(t=>t.done).length;
  if(!n){showToast('완료한 할 일이 없어요');return;}
  if(!confirm('완료한 '+n+'개를 지울까요?'))return;
  TODOS=TODOS.filter(t=>!t.done);saveTodos();renderTodos();
  showToast('🗑 완료한 '+n+'개를 지웠어요');
}
/** 미완료 먼저 — 그 안에서는 손으로 정한 순서(ord)대로. 완료한 건 최근 완료순으로 아래에. */
function todoOrder(){
  const idx=new Map(TODOS.map((t,i)=>[t.id,i]));
  const ord=t=>(typeof t.ord==='number'?t.ord:idx.get(t.id));
  const undone=TODOS.filter(t=>!t.done).sort((a,b)=>ord(a)-ord(b)||idx.get(a.id)-idx.get(b.id));
  const done=TODOS.filter(t=>t.done).sort((a,b)=>(b.doneAt||'').localeCompare(a.doneAt||''));
  return undone.concat(done);
}
/** 화면에 보이는 순서를 그대로 저장한다 (드래그로 옮긴 뒤 호출) */
function commitTodoOrder(ids){
  ids.forEach((id,i)=>{ const t=TODOS.find(x=>x.id===id); if(t)t.ord=i; });
  // 완료 항목은 뒤쪽 번호로 밀어 둔다(다시 미완료가 되면 맨 아래로 가게)
  let n=ids.length;
  TODOS.filter(t=>t.done).forEach(t=>{ if(typeof t.ord!=='number'||t.ord<n)t.ord=n++; });
  saveTodos();
}
/** 그 날짜의 할 일 — 예정일이 그날이거나, 그날 완료한 것 (캘린더용) */
function todosForDate(ds){
  return TODOS.filter(t=>!isSep(t)&&(t.due===ds||(t.done&&t.doneAt===ds)));
}
/** 날짜별 할 일 개수 인덱스 — 캘린더 달력 칸 표시용 */
function todoDateIndex(){
  const by={};
  TODOS.forEach(t=>{
    if(isSep(t))return;
    const add=(ds,done)=>{ if(!ds)return; (by[ds]=by[ds]||{total:0,done:0}); by[ds].total++; if(done)by[ds].done++; };
    if(t.due)add(t.due,t.done);
    if(t.done&&t.doneAt&&t.doneAt!==t.due)add(t.doneAt,true);
  });
  return by;
}

// ── 화면 ──────────────────────────────────
function todoAddFromInput(){
  const inp=document.getElementById('todo-input');
  if(!inp)return;
  if(!addTodo(inp.value)){ inp.focus(); return; }
  inp.value='';
  renderTodos();
  const again=document.getElementById('todo-input');
  if(again)again.focus();   // 연달아 적기 좋게 포커스를 유지한다
}
function todoInputKey(e){
  if(e.key==='Enter'){ e.preventDefault(); todoAddFromInput(); }
}
function startEditTodo(id){ _todoEditId=id; _todoEditEsc=false; renderTodos(); }
function cancelEditTodo(){ _todoEditId=null; renderTodos(); setTimeout(()=>{_todoEditEsc=false;},0); }
function commitEditTodo(id){
  const inp=document.getElementById('todo-edit-input');
  if(inp)updateTodo(id,inp.value);
  _todoEditId=null;renderTodos();
  if(curNav==='cal')renderCalendar();
}

// ── 드래그로 순서(우선순위) 바꾸기 ──────────
// HTML5 drag-and-drop은 터치에서 동작하지 않아 포인터 이벤트로 직접 처리한다.
// 끌고 있는 행을 포인터 아래 행과 바로 바꿔치기해서(placeholder 없이) 움직임이 그대로 보인다.
let _todoDrag=null;
function startTodoDrag(e,row){
  if(e.button!==undefined&&e.button!==0)return;    // 왼쪽 버튼/터치만
  e.preventDefault();
  const body=document.getElementById('todo-body');
  if(!body)return;
  _todoDrag={row,body,moved:false,pid:e.pointerId};
  row.classList.add('dragging');
  // 끄는 동안 글자가 드래그 선택되지 않게 막는다(마우스로 끌면 행 글씨가 잡혀 거슬린다).
  // 끝나면 바로 풀어 평소처럼 글자를 고를 수 있게 둔다.
  document.body.classList.add('todo-dragging');
  try{ const sel=window.getSelection(); if(sel)sel.removeAllRanges(); }catch(_){}
  document.addEventListener('selectstart',blockSelect);
  // 끌고 있는 행을 DOM에서 옮기면 그 행(과 손잡이)에 걸어둔 포인터 캡처가 풀려
  // 이동·놓기 이벤트를 놓친다. 그래서 document에 걸어 끝까지 받는다.
  document.addEventListener('pointermove',onTodoDragMove);
  document.addEventListener('pointerup',endTodoDrag);
  document.addEventListener('pointercancel',endTodoDrag);
}
function blockSelect(e){ e.preventDefault(); }
function onTodoDragMove(e){
  const d=_todoDrag; if(!d)return;
  e.preventDefault();
  // 포인터 Y와 다른 행들의 중간선을 비교해 들어갈 자리를 정한다.
  // (elementFromPoint는 포인터 캡처와 얽혀 이동이 끊기는 일이 있어 좌표로 직접 계산한다)
  const others=[...d.body.children].filter(el=>el!==d.row&&el.classList&&
                 el.classList.contains('todo-item')&&!el.classList.contains('done'));
  let ref=null;                                   // 이 행 '앞'에 넣는다. null이면 맨 끝.
  for(const el of others){
    const r=el.getBoundingClientRect();
    if(e.clientY < r.top+r.height/2){ ref=el; break; }
  }
  if(ref===null){
    // 미완료의 끝 = 완료 묶음 머리글 바로 위. (완료 항목은 아코디언 안에 있어 body의 자식이 아니다)
    ref=d.body.querySelector('.todo-done-hdr')||null;
  }
  if(ref&&ref.parentNode!==d.body)ref=null;        // 엉뚱한 부모에 끼워 넣지 않는다
  if(ref!==d.row&&ref!==d.row.nextSibling){
    d.body.insertBefore(d.row,ref);
    d.moved=true;
  }
}
function endTodoDrag(e){
  const d=_todoDrag; if(!d)return;
  _todoDrag=null;
  document.removeEventListener('pointermove',onTodoDragMove);
  document.removeEventListener('pointerup',endTodoDrag);
  document.removeEventListener('pointercancel',endTodoDrag);
  document.removeEventListener('selectstart',blockSelect);
  document.body.classList.remove('todo-dragging');
  try{ const sel=window.getSelection(); if(sel)sel.removeAllRanges(); }catch(_){}
  d.row.classList.remove('dragging');
  if(!d.moved)return;
  const ids=[...d.body.children].filter(el=>el.classList&&el.classList.contains('todo-item')&&!el.classList.contains('done'))
                                .map(el=>el.dataset.id).filter(Boolean);
  commitTodoOrder(ids);
  renderTodos();
  showToast('순서를 바꿨어요');
}

// ── 더보기 메뉴 (⋯) ────────────────────────
// 줄마다 버튼을 늘어놓으면 좁은 화면에서 글자 자리를 다 먹는다.
// 수정·예정일·반복·삭제를 ⋯ 하나에 모아 두고 눌렀을 때만 띄운다.
let _todoMenuEl=null;
function closeTodoMenu(){
  if(_todoMenuEl){ _todoMenuEl.remove(); _todoMenuEl=null; }
  document.removeEventListener('pointerdown',_todoMenuOutside,true);
  document.removeEventListener('keydown',_todoMenuEsc,true);
  window.removeEventListener('scroll',closeTodoMenu,true);
  window.removeEventListener('resize',closeTodoMenu);
}
function _todoMenuOutside(e){ if(_todoMenuEl&&!_todoMenuEl.contains(e.target))closeTodoMenu(); }
function _todoMenuEsc(e){ if(e.key==='Escape')closeTodoMenu(); }
function openTodoMenu(anchorEl,id){
  closeTodoMenu();
  const t=TODOS.find(x=>x.id===id); if(!t)return;
  const sep=isSep(t);
  const menu=document.createElement('div');menu.className='todo-menu';menu.setAttribute('role','menu');
  const add=(label,fn,cls)=>{
    const b=document.createElement('button');b.type='button';b.className='tm-item'+(cls?' '+cls:'');
    b.innerHTML=label;
    b.onclick=()=>{ closeTodoMenu(); fn(); };
    menu.appendChild(b);
    return b;
  };
  const after=()=>{ renderTodos(); if(curNav==='cal')renderCalendar(); };

  add(sep?'<span class="tm-ic">✏️</span>이름 바꾸기':'<span class="tm-ic">✏️</span>수정',()=>startEditTodo(id));
  if(!sep){
    if(!t.done){
      add(t.due?'<span class="tm-ic">📅</span>예정일 바꾸기':'<span class="tm-ic">📅</span>예정일 정하기',()=>pickTodoDue(id));
      if(t.due)add('<span class="tm-ic">🚫</span>예정일 지우기',()=>{ setTodoDue(id,''); after(); });
      add(t.rep?'<span class="tm-ic">🔁</span>반복 끄기':'<span class="tm-ic">🔁</span>반복으로 바꾸기',
          ()=>{ toggleTodoRepeat(id); after(); });
    }
    add(t.done?'<span class="tm-ic">↩️</span>완료 해제':'<span class="tm-ic">✓</span>완료로 표시',
        ()=>{ toggleTodo(id); after(); });
  }
  const sepLine=document.createElement('div');sepLine.className='tm-sep';menu.appendChild(sepLine);
  add('<span class="tm-ic">🗑</span>삭제',()=>{ if(removeTodo(id))after(); },'danger');

  document.body.appendChild(menu);
  const r=anchorEl.getBoundingClientRect();
  const w=menu.offsetWidth||180, h=menu.offsetHeight||100;
  let left=Math.min(Math.max(8,r.right-w), window.innerWidth-w-8);
  let top=r.bottom+6;
  if(top+h>window.innerHeight-8)top=Math.max(8,r.top-h-6);
  menu.style.left=left+'px';menu.style.top=top+'px';
  _todoMenuEl=menu;
  setTimeout(()=>{
    document.addEventListener('pointerdown',_todoMenuOutside,true);
    document.addEventListener('keydown',_todoMenuEsc,true);
    window.addEventListener('scroll',closeTodoMenu,true);
    window.addEventListener('resize',closeTodoMenu);
  },0);
}
/** 예정일 고르기 — 숨은 날짜 입력을 띄운다 */
function pickTodoDue(id){
  const t=TODOS.find(x=>x.id===id); if(!t)return;
  const inp=document.createElement('input');inp.type='date';inp.className='todo-date-input';
  inp.value=t.due||todayStr();
  document.body.appendChild(inp);
  inp.onchange=()=>{ setTodoDue(id,inp.value); inp.remove(); renderTodos(); if(curNav==='cal')renderCalendar(); };
  inp.onblur=()=>setTimeout(()=>{ if(inp.isConnected)inp.remove(); },400);
  setTimeout(()=>{ try{ inp.showPicker(); }catch(_){ inp.style.cssText='position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:600;opacity:1;pointer-events:auto;width:auto;height:auto;'; inp.focus(); inp.click(); } },0);
}

/** 구분선 한 줄 — 끌어서 옮기고, 눌러서 이름을 달고, ✕로 지운다 */
function makeSepRow(t){
  const row=document.createElement('div');
  row.className='todo-item todo-sep';row.dataset.id=t.id;
  const grip=document.createElement('div');
  grip.className='todo-grip';grip.textContent='⠿';grip.title='끌어서 옮기기';
  grip.addEventListener('pointerdown',e=>startTodoDrag(e,row));
  row.appendChild(grip);

  if(_todoEditId===t.id){
    const inp=document.createElement('input');inp.className='todo-edit';inp.id='todo-edit-input';
    inp.value=t.text||'';inp.maxLength=40;inp.placeholder='구분선 이름 (비워도 됩니다)';
    inp.onkeydown=e=>{
      if(e.key==='Enter'){ e.preventDefault(); commitEditTodo(t.id); }
      else if(e.key==='Escape'){ e.preventDefault(); cancelEditTodo(); }
    };
    row.appendChild(inp);
    const ok=document.createElement('button');ok.type='button';ok.className='pu-btn todo-act';
    ok.textContent='저장';ok.onclick=()=>commitEditTodo(t.id);
    row.appendChild(ok);
    setTimeout(()=>{ const el=document.getElementById('todo-edit-input'); if(el){el.focus();el.select();} },0);
  }else{
    const line=document.createElement('div');line.className='sep-line';
    line.title='눌러서 이름 달기';
    if(t.text)line.innerHTML='<span class="sep-label"></span>',line.firstChild.textContent=t.text;
    line.onclick=()=>startEditTodo(t.id);
    row.appendChild(line);
  }
  const mb=document.createElement('button');mb.type='button';mb.className='todo-more';
  mb.textContent='⋯';mb.title='더보기';
  mb.onclick=e=>{ e.stopPropagation(); openTodoMenu(mb,t.id); };
  row.appendChild(mb);
  return row;
}

function renderTodos(){
  const body=document.getElementById('todo-body');
  if(!body)return;
  const empty=document.getElementById('todo-empty');
  const list=todoOrder();
  const real=TODOS.filter(t=>!isSep(t));            // 구분선은 개수에 안 센다
  const doneN=real.filter(t=>t.done).length;
  if(empty)empty.style.display=real.length?'none':'block';

  // 요약 + 완료 지우기
  const meta=document.getElementById('todo-meta');
  if(meta){
    meta.innerHTML='';
    if(real.length){
      const sum=document.createElement('span');sum.className='todo-sum';
      const left=real.length-doneN;
      sum.textContent=left?('남은 일 '+left+'개'):'다 끝냈어요 🎉';
      meta.appendChild(sum);
      if(doneN){
        const cb=document.createElement('button');cb.type='button';cb.className='pu-btn';
        cb.textContent='완료 지우기';cb.onclick=clearDoneTodos;
        meta.appendChild(cb);
      }
    }
  }

  body.innerHTML='';
  // 완료한 건 접었다 펼 수 있게 따로 담는다
  const doneOpen=todoDoneOpen();
  let doneBox=null;
  if(doneN){
    const hd=document.createElement('button');hd.type='button';
    hd.className='todo-done-hdr'+(doneOpen?' open':'');
    hd.innerHTML='<span class="tdh-chev"></span><span class="tdh-t">완료한 일</span>'+
                 '<span class="tdh-n">'+doneN+'</span>';
    hd.title=doneOpen?'접기':'펼치기';
    hd.onclick=toggleTodoDone;
    doneBox=document.createElement('div');doneBox.className='todo-done-box';
    if(!doneOpen)doneBox.style.display='none';
    // 머리글·묶음은 미완료 목록을 다 그린 뒤 붙인다(아래에서 appendChild)
    body._doneHdr=hd;body._doneBox=doneBox;
  }
  list.forEach(t=>{
    if(isSep(t)){ body.appendChild(makeSepRow(t)); return; }
    const row=document.createElement('div');
    row.className='todo-item'+(t.done?' done':'')+(t.rep&&!t.done?' rep':'');
    row.dataset.id=t.id;

    // 완료 체크
    const box=document.createElement('button');box.type='button';box.className='todo-check';
    box.title=t.done?'완료 해제':'완료';
    box.textContent=t.done?'✓':'';
    box.onclick=()=>{ toggleTodo(t.id); renderTodos(); if(curNav==='cal')renderCalendar(); };
    row.appendChild(box);

    // 우선순위 = 순서. 손잡이를 끌어 올리고 내린다(완료한 건 자리 고정).
    const grip=document.createElement('div');
    grip.className='todo-grip'+(t.done?' off':'');
    grip.textContent='⠿';
    if(!t.done){
      grip.title='끌어서 순서(우선순위) 바꾸기';
      grip.addEventListener('pointerdown',e=>startTodoDrag(e,row));
    }
    row.appendChild(grip);

    if(_todoEditId===t.id){
      // 수정 모드 — 인풋 + 저장/취소
      const inp=document.createElement('input');inp.className='todo-edit';inp.id='todo-edit-input';
      inp.value=t.text;inp.maxLength=TODO_MAX;
      inp.onkeydown=e=>{
        if(e.key==='Enter'){ e.preventDefault(); commitEditTodo(t.id); }
        else if(e.key==='Escape'){ e.preventDefault(); _todoEditEsc=true; cancelEditTodo(); }
      };
      // 다른 곳을 누르면 저장으로 친다(취소는 Esc). 저장/취소 단추를 누르는 중엔 건너뛴다.
      inp.onblur=()=>setTimeout(()=>{ if(_todoEditId===t.id&&!_todoEditEsc)commitEditTodo(t.id); },120);
      row.appendChild(inp);
      const ok=document.createElement('button');ok.type='button';ok.className='pu-btn todo-act';
      ok.textContent='저장';ok.onmousedown=e=>e.preventDefault();ok.onclick=()=>commitEditTodo(t.id);
      const no=document.createElement('button');no.type='button';no.className='pu-btn todo-act';
      no.textContent='취소';no.onmousedown=e=>e.preventDefault();
      no.onclick=()=>{ _todoEditEsc=true; cancelEditTodo(); };
      row.appendChild(ok);row.appendChild(no);
      setTimeout(()=>{ const el=document.getElementById('todo-edit-input'); if(el){el.focus();el.select();} },0);
    } else {
      const txt=document.createElement('div');txt.className='todo-text';txt.textContent=t.text;
      txt.title='눌러서 수정';
      txt.onclick=()=>startEditTodo(t.id);
      row.appendChild(txt);
      // 예정일은 '보여주기'만 — 정하고 지우는 건 ⋯ 메뉴에서 한다
      if(t.due){
        const due=document.createElement('span');
        due.className='todo-due on'+(!t.done&&t.due<todayStr()?' over':'');
        due.textContent=todoDueLabel(t.due);
        due.title='예정일 '+t.due;
        row.appendChild(due);
      }
      if(t.done&&t.doneAt){
        const d=document.createElement('span');d.className='todo-date';d.textContent=fmtSolvedDate(t.doneAt);
        row.appendChild(d);
      }
      // 더보기 — 수정·예정일·반복·삭제를 한 곳에 모은다
      const mb=document.createElement('button');mb.type='button';mb.className='todo-more';
      mb.textContent='⋯';mb.title='더보기';
      mb.setAttribute('aria-haspopup','menu');
      mb.onclick=e=>{ e.stopPropagation(); openTodoMenu(mb,t.id); };
      row.appendChild(mb);
    }
    (t.done&&doneBox?doneBox:body).appendChild(row);
  });
  if(doneBox){ body.appendChild(body._doneHdr); body.appendChild(doneBox); }
}
