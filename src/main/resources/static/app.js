const $ = id => document.getElementById(id);
const ZONE = 'Europe/Zurich';
const labels = {YES: 'Yes', NO: 'No', MAYBE: 'Maybe'};
let slots = [], selectedDays = [], poll, revision = 0, answers = [], submitting = false, drag = null;
const today = new Intl.DateTimeFormat('en-CA', {timeZone: ZONE, year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
let month = new Date(today + 'T12:00:00Z'); month.setUTCDate(1);
const key = name => name.trim().replace(/\s+/gu, ' ').normalize('NFKC').toLowerCase();
const iso = date => date.toISOString().slice(0, 10);
const parse = date => new Date(date + 'T12:00:00Z');
const dateLabel = date => new Intl.DateTimeFormat('en-GB', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'}).format(parse(date));
const time = index => `${String(Math.floor(index / 2)).padStart(2,'0')}:${index % 2 ? '30' : '00'}`;
function endpoint(day, index) {
  if (index === 48) { const d = parse(day); d.setUTCDate(d.getUTCDate()+1); return iso(d)+'T00:00'; }
  return day+'T'+time(index);
}
function element(tag, text='', className='') { const e=document.createElement(tag); e.textContent=text; e.className=className; return e; }
function message(text, error=false) { $('message').hidden=false; $('message').textContent=text; $('message').className=error?'error':''; }
async function api(url, options={}) {
  const response=await fetch(url, {...options, headers:{'Content-Type':'application/json'}});
  const data=await response.json().catch(()=>({message:'Could not read the server response.'}));
  if (!response.ok) throw Object.assign(new Error(data.message||'Request failed.'), {status:response.status});
  return data;
}
function slotText(slot) {
  return `${dateLabel(slot.start.slice(0,10))}, ${slot.start.slice(11,16)}–${slot.end.slice(0,10) === slot.start.slice(0,10) ? slot.end.slice(11,16) : '24:00'}`;
}
function drawMonths() {
  $('months').replaceChildren();
  for (let offset=0; offset<2; offset++) {
    const first=new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth()+offset, 1, 12));
    const panel=element('div','','month');
    panel.append(element('h3', new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(first)));
    const grid=element('div','','month-grid');
    ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].forEach(day=>grid.append(element('span',day,'weekday')));
    const blanks=(first.getUTCDay()+6)%7;
    for(let i=0;i<blanks;i++)grid.append(element('span'));
    const end=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    for(let d=1;d<=end;d++) {
      const day=iso(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),d,12)));
      const button=element('button',String(d),'date-button');button.type='button';
      button.setAttribute('aria-label', dateLabel(day)+' '+first.getUTCFullYear());
      button.setAttribute('aria-pressed',String(selectedDays.includes(day)));
      if(day===today)button.classList.add('today');
      button.onclick=()=>{
        cancelDrag();
        if(selectedDays.includes(day)) {selectedDays=selectedDays.filter(v=>v!==day); slots=slots.filter(s=>!s.start.startsWith(day));}
        else { if(selectedDays.length>=31)return message('Choose up to 31 days at a time.',true); selectedDays.push(day);selectedDays.sort(); }
        drawMonths();drawCalendar();drawSlots();
      };
      grid.append(button);
    }
    panel.append(grid);$('months').append(panel);
  }
}
function drawCalendar() {
  const calendar=$('calendar');calendar.replaceChildren();
  $('time-panel').hidden=!selectedDays.length;
  $('calendar-scroll').hidden=!selectedDays.length;$('empty-days').hidden=!!selectedDays.length;
  if(!selectedDays.length)return;
  calendar.style.gridTemplateColumns=`64px repeat(${selectedDays.length}, minmax(130px, 1fr))`;
  calendar.append(element('div','Zurich','time-heading'));
  selectedDays.forEach(day=>calendar.append(element('div',dateLabel(day),'day-heading')));
  for(let index=16;index<40;index++) {
    calendar.append(element('div',time(index),'time-label'));
    selectedDays.forEach(day=>{
      const cell=element('button','','time-cell');cell.type='button';cell.dataset.day=day;cell.dataset.index=index;
      cell.setAttribute('aria-label',`${dateLabel(day)} ${time(index)} to ${index===47?'24:00':time(index+1)}`);
      cell.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectInterval(day,index,index);}};
      calendar.append(cell);
    });
  }
  paintCalendar();

}
function occupied(day,index) { const start=endpoint(day,index);return slots.find(s=>start>=s.start && start<s.end); }
function paintCalendar() {
  document.querySelectorAll('.time-cell').forEach(cell=>{
    const day=cell.dataset.day,index=Number(cell.dataset.index),slot=occupied(day,index);
    cell.classList.toggle('selected',!!slot);
    cell.classList.toggle('preview',!!drag && day===drag.day && index>=Math.min(drag.start,drag.end) && index<=Math.max(drag.start,drag.end));
    cell.setAttribute('aria-pressed',String(!!slot));
    cell.textContent=slot && slot.start===endpoint(day,index)?`${slot.start.slice(11,16)}–${slot.end.startsWith(day)?slot.end.slice(11,16):'24:00'}`:'';
  });
}
function selectInterval(day,first,last) {
  const start=endpoint(day,Math.min(first,last)),end=endpoint(day,Math.max(first,last)+1);
  const existing=occupied(day,first);
  if(first===last && existing)slots=slots.filter(s=>s!==existing);
  else {
    if(slots.some(s=>start<s.end && end>s.start))return message('This interval overlaps a selected option. Click the existing option to remove it first.',true);
    if(slots.length>=100)return message('You can add up to 100 time options.',true);
    slots.push({start,end});slots.sort((a,b)=>a.start.localeCompare(b.start));
  }
  drawSlots();paintCalendar();
}
function cancelDrag() {
  if(drag && $('calendar').hasPointerCapture(drag.pointerId))$('calendar').releasePointerCapture(drag.pointerId);
  drag=null;paintCalendar();
}
$('calendar').addEventListener('pointerdown',event=>{
  const cell=event.target.closest('.time-cell');if(!cell || event.button!==0)return;
  event.preventDefault();drag={day:cell.dataset.day,start:Number(cell.dataset.index),end:Number(cell.dataset.index),pointerId:event.pointerId};
  $('calendar').setPointerCapture(event.pointerId);paintCalendar();
});
$('calendar').addEventListener('pointermove',event=>{
  if(!drag)return;
  const box=$('calendar-scroll').getBoundingClientRect();
  if(event.clientY>box.bottom-35)$('calendar-scroll').scrollTop+=14;
  else if(event.clientY<box.top+65)$('calendar-scroll').scrollTop-=14;
  const cell=document.elementFromPoint(event.clientX,event.clientY)?.closest('.time-cell');
  if(cell && cell.dataset.day===drag.day) {drag.end=Number(cell.dataset.index);paintCalendar();}
});
$('calendar').addEventListener('pointerup',()=>{if(!drag)return;const selection=drag;cancelDrag();selectInterval(selection.day,selection.start,selection.end);});
$('calendar').addEventListener('pointercancel',cancelDrag);
$('calendar').addEventListener('lostpointercapture',()=>{if(drag){drag=null;paintCalendar();}});
function drawSlots() {
  $('count').textContent=`${slots.length} / 100 options`;
  $('selection-summary').textContent=slots.length?`${slots.length} time option${slots.length===1?'':'s'} selected across ${new Set(slots.map(s=>s.start.slice(0,10))).size} day(s).`:'No times selected yet.';

}
$('previous').onclick=()=>{month.setUTCMonth(month.getUTCMonth()-1);drawMonths();};
$('next').onclick=()=>{month.setUTCMonth(month.getUTCMonth()+1);drawMonths();};
$('today').onclick=()=>{month=parse(today);month.setUTCDate(1);drawMonths();};
$('clear').onclick=()=>{cancelDrag();slots=[];drawSlots();paintCalendar();};
$('create-form').onsubmit=async event=>{
  event.preventDefault();if(!slots.length)return message('Select at least one time option in the calendar.',true);
  const button=event.submitter;button.disabled=true;
  try {const p=await api('/api/polls',{method:'POST',body:JSON.stringify({title:$('title').value,slots})});location.hash=p.id;}
  catch(e){message(e.message,true);}finally{button.disabled=false;}
};
function choicesFor(index, vote, editable) {
  const choices=element('div','','choices');
  choices.setAttribute('role','group');choices.setAttribute('aria-label',slotText(poll.slots[index]));
  Object.entries(labels).forEach(([value,text])=>{
    const button=element('button',text,'choice '+value);button.type='button';
    button.setAttribute('aria-pressed',String(vote===value));button.disabled=!editable;
    if(editable)button.onclick=()=>{answers[index]=value;choices.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));};
    choices.append(button);
  });
  return choices;
}
function drawTable() {
  const table=$('results');table.replaceChildren();
  const head=document.createElement('thead'),days=element('tr'),times=element('tr');
  const participant=element('th','Participant');participant.rowSpan=2;participant.scope='col';days.append(participant);
  let lastDay,dayHeader;
  poll.slots.forEach(slot=>{
    const day=slot.start.slice(0,10);
    if(day!==lastDay){dayHeader=element('th',dateLabel(day),'date-group');dayHeader.colSpan=1;dayHeader.scope='colgroup';days.append(dayHeader);lastDay=day;}
    else dayHeader.colSpan++;
    const th=element('th',slot.start.slice(11,16)+'–'+slot.end.slice(11,16));th.scope='col';times.append(th);
  });
  head.append(days,times);table.append(head);
  const body=document.createElement('tbody');
  Object.values(poll.votes).forEach(v=>{
    const row=element('tr'),name=element('th');name.scope='row';
    const edit=element('button',v.name,'participant-button');edit.type='button';edit.title='Edit response for '+v.name;
    edit.onclick=()=>{$('name').value=v.name;loadName();$('name').focus();};name.append(edit);row.append(name);
    v.answers.forEach((answer,i)=>{const cell=element('td');cell.append(choicesFor(i,answer,false));row.append(cell);});body.append(row);
  });
  const row=element('tr','','editor-row'),nameCell=element('td'),input=document.createElement('input');
  input.id='name';input.maxLength=80;input.required=true;input.autocomplete='name';input.placeholder='Your name';input.setAttribute('aria-label','Your name');
  input.value=windowName;input.oninput=()=>{windowName=input.value;loadName();};nameCell.append(input);row.append(nameCell);
  poll.slots.forEach((_,i)=>{const cell=element('td');cell.dataset.answer=String(i);row.append(cell);});body.append(row);table.append(body);
  const foot=document.createElement('tfoot'),summary=element('tr');summary.append(element('th','Votes per option'));
  poll.slots.forEach((_,i)=>{
    const cell=element('td'),counts={YES:0,MAYBE:0,NO:0};Object.values(poll.votes).forEach(v=>counts[v.answers[i]]++);
    const total=Object.values(poll.votes).length,wrap=element('div','','summary'),glass=element('div','','glass');
    glass.setAttribute('role','img');glass.setAttribute('aria-label',Object.entries(counts).map(([value,n])=>labels[value]+': '+n).join(', '));
    if(!total)glass.append(element('span','0','empty-glass'));
    for(const value of ['YES','MAYBE','NO'])if(counts[value]){const segment=element('div',String(counts[value]),'segment '+value);segment.style.flex=String(counts[value]);glass.append(segment);}
    const legend=element('div','','legend');for(const value of ['YES','MAYBE','NO'])legend.append(element('div',labels[value]+': '+counts[value],value));
    wrap.append(glass,legend);cell.append(wrap);summary.append(cell);
  });foot.append(summary);table.append(foot);
  if (!$('ranking').hidden) drawRanking();
}
let windowName='';
function loadName() {
  const vote=Object.hasOwn(poll.votes,key($('name').value))?poll.votes[key($('name').value)]:undefined;
  revision=vote?.revision||0;answers=poll.slots.map((_,i)=>vote?.answers[i]||'');
  $('existing').textContent=vote? vote.name+' has already responded. You are editing their saved response.':'';
  $('existing').hidden=!vote;
  document.querySelectorAll('[data-answer]').forEach(cell=>{const i=Number(cell.dataset.answer);cell.replaceChildren(choicesFor(i,answers[i],true));});
}
async function refresh() {windowName=$('name').value;poll=await api('/api/polls/'+encodeURIComponent(poll.id));drawTable();loadName();}
$('refresh').onclick=async()=>{try{await refresh();message('Responses refreshed.');}catch(e){message(e.message,true);}};
function drawRanking() {
  const target=$('ranked-results');target.replaceChildren();
  const votes=Object.values(poll.votes),total=votes.length;
  if(!total){target.append(element('p','No responses yet. Add a response to rank the time options.','hint'));return;}
  const ranked=poll.slots.map((slot,index)=>{
    const counts={YES:0,MAYBE:0,NO:0};votes.forEach(v=>counts[v.answers[index]]++);return {slot,counts};
  }).sort((a,b)=>b.counts.YES-a.counts.YES || b.counts.MAYBE-a.counts.MAYBE || a.slot.start.localeCompare(b.slot.start) || a.slot.end.localeCompare(b.slot.end));
  let position=0,previous;
  ranked.forEach((item,index)=>{
    const {slot,counts}=item;
    if(!previous || counts.YES!==previous.YES || counts.MAYBE!==previous.MAYBE)position=index+1;
    previous=counts;
    const row=element('div','','ranked-option');
    if(position===1)row.classList.add('winner');
    row.append(element('span','#'+position,'rank-number'),element('strong',slotText(slot)));
    const details=element('div','','rank-details');
    for(const value of ['YES','MAYBE','NO'])details.append(element('span',labels[value]+': '+counts[value], 'rank-count '+value));
    details.append(element('span',counts.YES>total/2?'Majority · '+Math.round(counts.YES/total*100)+'% Yes':'No majority · '+Math.round(counts.YES/total*100)+'% Yes','majority'));
    row.append(details);target.append(row);
  });
}
$('rank').onclick=async()=>{
  const button=$('rank');button.disabled=true;
  try {const latest=await api('/api/polls/'+encodeURIComponent(poll.id));poll=latest;$('ranking').hidden=false;drawRanking();}
  catch(e){message(e.message,true);}finally{button.disabled=false;}
};
$('vote-form').onsubmit=async event=>{
  event.preventDefault();if(submitting)return;if(answers.some(a=>!a))return message('Choose Yes, No or Maybe for every time option.',true);
  submitting=true;$('save-vote').disabled=true;
  windowName=$('name').value;const body={name:windowName,answers:[...answers],expectedRevision:revision};
  try {poll=await api('/api/polls/'+encodeURIComponent(poll.id)+'/votes',{method:'PUT',body:JSON.stringify(body)});windowName='';drawTable();loadName();message('Your response has been saved.');}
  catch(e){if(e.status===409){try{await refresh();}catch(refreshError){message(e.message+' Could not refresh responses: '+refreshError.message,true);return;}}message(e.message,true);}
  finally{submitting=false;$('save-vote').disabled=false;}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('share').value);message('Link copied.');}catch{$('share').select();message('Press Ctrl+C to copy the selected link.');}};
async function route() {
  const id=location.hash.slice(1);$('message').hidden=true;$('ranking').hidden=true;windowName='';$('create').hidden=!!id;$('poll').hidden=true;
  if(!id)return;
  try {poll=await api('/api/polls/'+encodeURIComponent(id));$('poll-title').textContent=poll.title;$('share').value=location.href;$('poll').hidden=false;drawTable();loadName();}
  catch(e){message(e.message,true);}
}
window.addEventListener('hashchange',route);drawMonths();drawCalendar();drawSlots();route();
