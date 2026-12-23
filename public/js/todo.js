// ══════════════════════════════════════════
// 할 일 (Todo)
// ══════════════════════════════════════════
// 공부와 직접 묶이지 않는 잡다한 할 일을 적어두는 탭.
// TODOS: [{ id, text, done, created, doneAt, pri, due }]
//   pri — 우선순위 2:높음 1:보통(기본) 0:낮음. 미완료는 높은 것부터 위로 온다.
//   due — 'YYYY-MM-DD' 예정일(선택). 넣으면 학습 캘린더에도 뜬다.
// 완료한 건 아래로 내린다.
let TODOS=[];
let _todoEditId=null;            // 수정 중인 항목
const TODO_MAX=200;              // 한 줄 길이 제한
const TODO_PRI={2:{label:'높음',mark:'!',cls:'hi'},1:{label:'보통',mark:'',cls:'mid'},0:{label:'낮음',mark:'↓',cls:'lo'}};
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
}

// ── 조작 ──────────────────────────────────
function addTodo(text){
  const t=(text||'').trim().slice(0,TODO_MAX);
  if(!t)return false;
  TODOS.push({id:newTodoId(),text:t,done:false,created:todayStr()});
  saveTodos();
  return true;
}
/** 우선순위 돌려가며 바꾸기 — 보통 → 높음 → 낮음 → 보통 */
function cycleTodoPri(id){
  const it=TODOS.find(x=>x.id===id); if(!it)return;
  const next={1:2,2:0,0:1}[todoPri(it)];
  if(next===1)delete it.pri; else it.pri=next;
  saveTodos();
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
  if(!t){ return removeTodo(id); }   // 비우면 삭제와 같다
  if(it.text===t)return false;
  it.text=t;saveTodos();return true;
}
function toggleTodo(id){
  const it=TODOS.find(x=>x.id===id); if(!it)return;
  it.done=!it.done;
  if(it.done)it.doneAt=todayStr(); else delete it.doneAt;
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
/** 미완료 먼저 — 그 안에서는 우선순위 높은 것 → 예정일 빠른 것 → 추가한 순서 */
function todoOrder(){
  const idx=new Map(TODOS.map((t,i)=>[t.id,i]));
  const cmp=(a,b)=>{
    const pa=todoPri(a),pb=todoPri(b);
    if(pa!==pb)return pb-pa;                                   // 높은 우선순위 먼저
    const da=a.due||'',db=b.due||'';
    if(da!==db)return (da?da:'9999').localeCompare(db?db:'9999');   // 예정일 빠른 것 먼저, 없으면 뒤로
    return idx.get(a.id)-idx.get(b.id);                        // 그다음은 추가 순서
  };
  const undone=TODOS.filter(t=>!t.done).sort(cmp);
  const done=TODOS.filter(t=>t.done).sort((a,b)=>(b.doneAt||'').localeCompare(a.doneAt||''));
  return undone.concat(done);
}
/** 그 날짜의 할 일 — 예정일이 그날이거나, 그날 완료한 것 (캘린더용) */
function todosForDate(ds){
  return TODOS.filter(t=>t.due===ds||(t.done&&t.doneAt===ds));
}
/** 날짜별 할 일 개수 인덱스 — 캘린더 달력 칸 표시용 */
function todoDateIndex(){
  const by={};
  TODOS.forEach(t=>{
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
function startEditTodo(id){ _todoEditId=id; renderTodos(); }
function cancelEditTodo(){ _todoEditId=null; renderTodos(); }
function commitEditTodo(id){
  const inp=document.getElementById('todo-edit-input');
  if(inp)updateTodo(id,inp.value);
  _todoEditId=null;renderTodos();
}

function renderTodos(){
  const body=document.getElementById('todo-body');
  if(!body)return;
  const empty=document.getElementById('todo-empty');
  const list=todoOrder();
  const doneN=TODOS.filter(t=>t.done).length;
  if(empty)empty.style.display=TODOS.length?'none':'block';

  // 요약 + 완료 지우기
  const meta=document.getElementById('todo-meta');
  if(meta){
    meta.innerHTML='';
    if(TODOS.length){
      const sum=document.createElement('span');sum.className='todo-sum';
      sum.textContent=TODOS.length+'개 · '+doneN+'개 완료';
      meta.appendChild(sum);
      if(doneN){
        const cb=document.createElement('button');cb.type='button';cb.className='pu-btn';
        cb.textContent='완료 지우기';cb.onclick=clearDoneTodos;
        meta.appendChild(cb);
      }
    }
  }

  body.innerHTML='';
  list.forEach(t=>{
    const row=document.createElement('div');
    row.className='todo-item'+(t.done?' done':'')+(!t.done&&todoPri(t)===2?' pri-hi':'');

    // 완료 체크
    const box=document.createElement('button');box.type='button';box.className='todo-check';
    box.title=t.done?'완료 해제':'완료';
    box.textContent=t.done?'✓':'';
    box.onclick=()=>{ toggleTodo(t.id); renderTodos(); if(curNav==='cal')renderCalendar(); };
    row.appendChild(box);

    // 우선순위 — 눌러서 보통 → 높음 → 낮음 순으로 바꾼다
    const pri=todoPri(t), pd=TODO_PRI[pri];
    const pb=document.createElement('button');pb.type='button';pb.className='todo-pri '+pd.cls;
    pb.textContent=pd.mark||'·';
    pb.title='우선순위: '+pd.label+' (눌러서 바꾸기)';
    pb.onclick=()=>{ cycleTodoPri(t.id); renderTodos(); };
    row.appendChild(pb);

    if(_todoEditId===t.id){
      // 수정 모드 — 인풋 + 저장/취소
      const inp=document.createElement('input');inp.className='todo-edit';inp.id='todo-edit-input';
      inp.value=t.text;inp.maxLength=TODO_MAX;
      inp.onkeydown=e=>{
        if(e.key==='Enter'){ e.preventDefault(); commitEditTodo(t.id); }
        else if(e.key==='Escape'){ e.preventDefault(); cancelEditTodo(); }
      };
      row.appendChild(inp);
      const ok=document.createElement('button');ok.type='button';ok.className='pu-btn todo-act';
      ok.textContent='저장';ok.onclick=()=>commitEditTodo(t.id);
      const no=document.createElement('button');no.type='button';no.className='pu-btn todo-act';
      no.textContent='취소';no.onclick=cancelEditTodo;
      row.appendChild(ok);row.appendChild(no);
      setTimeout(()=>{ const el=document.getElementById('todo-edit-input'); if(el){el.focus();el.select();} },0);
    } else {
      const txt=document.createElement('div');txt.className='todo-text';txt.textContent=t.text;
      txt.title='눌러서 수정';
      txt.onclick=()=>startEditTodo(t.id);
      row.appendChild(txt);
      // 예정일 — 넣으면 학습 캘린더에도 뜬다
      const due=document.createElement('button');due.type='button';
      due.className='todo-due'+(t.due?' on':'')+(t.due&&!t.done&&t.due<todayStr()?' over':'');
      due.textContent=t.due?todoDueLabel(t.due):'📅';
      due.title=t.due?'예정일 '+t.due+' — 눌러서 바꾸기 (길게 눌러 지우기)':'예정일 정하기';
      const dateInp=document.createElement('input');dateInp.type='date';dateInp.className='todo-date-input';
      if(t.due)dateInp.value=t.due;
      dateInp.onchange=()=>{ setTodoDue(t.id,dateInp.value); renderTodos(); if(curNav==='cal')renderCalendar(); };
      due.onclick=()=>{ try{ dateInp.showPicker(); }catch(_){ dateInp.focus(); dateInp.click(); } };
      due.oncontextmenu=e=>{ e.preventDefault(); if(t.due){ setTodoDue(t.id,''); renderTodos(); if(curNav==='cal')renderCalendar(); } };
      row.appendChild(due);row.appendChild(dateInp);
      if(t.done&&t.doneAt){
        const d=document.createElement('span');d.className='todo-date';d.textContent=fmtSolvedDate(t.doneAt);
        row.appendChild(d);
      }
      const eb=document.createElement('button');eb.type='button';eb.className='pu-btn todo-act';
      eb.textContent='수정';eb.onclick=()=>startEditTodo(t.id);
      row.appendChild(eb);
      const xb=document.createElement('button');xb.type='button';xb.className='todo-del';
      xb.textContent='✕';xb.title='삭제';
      xb.onclick=()=>{ if(removeTodo(t.id))renderTodos(); };
      row.appendChild(xb);
    }
    body.appendChild(row);
  });
}
