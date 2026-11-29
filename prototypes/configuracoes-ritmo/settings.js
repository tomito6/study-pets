import { defaultDraft, normalizeConfig, nextWindowAfter, windowMinutes, formatCompact, fitStudySuggestions } from '../../src/domain/settings.ts';
import { generateBlocks, blockagesOnly } from '../../src/domain/planner.ts';
import { dk, blockMins, mondayOf } from '../../src/domain/time.ts';
import { parseSites } from '../../src/domain/siteBlock.ts';
import { readIcs } from '../../src/domain/ics.ts';
import { DEFAULT_AVATAR, normalizeAvatar, SKINS, HAIRS, HAIR_STYLES, BODIES } from '../../src/domain/avatar.ts';
import { avatarSprites } from '../../src/infrastructure/avatar/sprite.ts';
const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==null&&text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const byId=id=>document.getElementById(id);
const fields=[['pomo','Foco',10,90,5,'focus'],['shortBreak','Pausa curta',1,30,1,'short'],['longBreak','Pausa longa',5,60,5,'long']];
const nav=[['rotina','Rotina','calendar'],['foco','Foco','shield'],['ambiente','Ambiente','sun'],['dados','Conta e dados','box']];
const icons={timer:'<circle cx="12" cy="14" r="7"/><path d="M12 10v4l2 1M9 3h6m-3 0v4m5 1 2-2"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h3m3 0h3"/>',shield:'<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="m9 12 2 2 4-5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',box:'<rect x="3" y="5" width="18" height="4" rx="1"/><path d="M5 9v10h14V9m-10 3h6"/>',adjust:'<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',layers:'<path d="m12 3 9 5-9 5-9-5zM4 12l8 5 8-5M4 16l8 5 8-5"/>',check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',sound:'<path d="m4 9 4 0 5-4v14l-5-4H4zM16 9c2 2 2 4 0 6m3-9c4 4 4 8 0 12"/>',book:'<path d="M12 6C8 4 5 4 3 5v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v13"/>'};
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';
const buttons=(name,fn,cls)=>{const e=make('button',name,cls);e.type='button';e.onclick=fn;return e;};
const key='study-pets-settings-layout-1';
const prefsDefault={mode:'rotina',theme:'cafe',volume:70,sound:true,clock:false,avatar:DEFAULT_AVATAR};
const days=Array.from({length:7},(_,i)=>{const d=mondayOf(new Date());d.setDate(d.getDate()+i);return d;});
const emptyCalendar=()=>days.map(()=>[]);
function parseDraft(v){
  if(!v||typeof v!=='object')throw Error();
  const clean=defaultDraft();
  for(const k of Object.keys(clean))if(k!=='studyWindows'){
    if(typeof v[k]!==typeof clean[k])throw Error();
    clean[k]=v[k];
  }
  if(!Array.isArray(v.studyWindows)||!v.studyWindows.length||v.studyWindows.length>50)throw Error();
  clean.studyWindows=v.studyWindows.map(w=>({start:w.start,end:w.end}));
  if(problem(clean))throw Error();return clean;
}
function problem(v){
  for(const [id,title,min,max] of [...fields,['dailyStudyMin','Meta diária',15,240]]){const n=Number(v[id]);if(!Number.isInteger(n)||n<min||n>max)return title+' deve ficar entre '+min+' e '+max+' min.';}
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if(v.studyWindows.some(w=>!clock.test(w.start)||!clock.test(w.end)||w.start>=w.end))return 'Confira o início e o fim das janelas.';
  const ordered=[...v.studyWindows].sort((a,b)=>a.start.localeCompare(b.start));
  if(ordered.some((w,i)=>i>0&&ordered[i-1].end>w.start))return 'As janelas de estudo se sobrepõem.';
  if(v.siteBlock&&parseSites(v.siteBlockSites).invalid.length)return 'Confira os domínios na seção Foco.';
  return '';
}
function parsePrefs(p={}){return {theme:p.theme==='loft'?'loft':'cafe',mode:p.mode==='live'?'live':'rotina',volume:Number.isFinite(p.volume)?Math.max(0,Math.min(100,p.volume)):70,sound:p.sound!==false,clock:p.clock===true,avatar:normalizeAvatar(p.avatar)};}
function parseCalendar(data){
  if(!data||data.week!==dk(days[0])||!Array.isArray(data.events)||data.events.length!==7)return emptyCalendar();
  return data.events.map(list=>Array.isArray(list)?list.filter(e=>e&&['name','uid','start','end'].every(k=>typeof e[k]==='string')&&/^\d\d:\d\d$/.test(e.start)&&/^\d\d:\d\d$/.test(e.end)&&e.start<e.end):[]);
}
let saved=defaultDraft(),prefs=structuredClone(prefsDefault),events=emptyCalendar(),status='',sessionOnly=false;
try{const record=JSON.parse(localStorage.getItem(key));if(record){saved=parseDraft(record.draft);prefs=parsePrefs(record.prefs);events=parseCalendar(record.calendar);}}catch{}
let draft=structuredClone(saved);
function record(){return {version:1,draft:saved,prefs,calendar:{week:dk(days[0]),events}};}
function persist(){try{localStorage.setItem(key,JSON.stringify(record()));sessionOnly=false;}catch{sessionOnly=true;}}
function selectPage(id){if(!nav.some(n=>n[0]===id))id='rotina';for(const [k] of nav){byId(k).hidden=k!==id;const b=byId('nav-'+k);if(k===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}}
for(const [id,label,icon] of nav){const b=buttons(label,()=>{if(location.hash!=='#'+id)history.pushState(null,'','#'+id);selectPage(id);});b.id='nav-'+id;b.insertAdjacentHTML('afterbegin',svg(icon));$('#nav').append(b);}
addEventListener('hashchange',()=>selectPage(location.hash.slice(1)));selectPage(location.hash.slice(1));
all('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon));
for(const [id,label,min,max,step,cls] of fields){
  const box=make('div',null,'duration '+cls);
  box.innerHTML='<label for="'+id+'"><i></i>'+label+'</label><div class="val"><input type="number" id="'+id+'" data-draft="'+id+'" min="'+min+'" max="'+max+'" step="1"><span>min</span></div>';
  const ctr=make('div',null,'steps');
  for(const n of [-1,1]){const btn=buttons(n<0?'−':'+',()=>{draft[id]=String(Math.max(min,Math.min(max,Number(draft[id]||min)+n*step)));status='';sync();});btn.setAttribute('aria-label',(n<0?'Diminuir ':'Aumentar ')+label.toLowerCase());btn.dataset.stepKey=id;btn.dataset.dir=n;ctr.append(btn);}
  box.append(ctr);$('#durations').append(box);
}
function renderWindows(){
  const container=$('#windows');container.replaceChildren();
  draft.studyWindows.forEach((w,i)=>{const row=make('div',null,'window');
    for(const [k,label] of [['start','Início'],['end','Fim']]){if(k==='end')row.append(make('span','até'));const t=make('input');t.type='time';t.value=w[k];t.setAttribute('aria-label',label+' da janela '+(i+1));t.oninput=()=>{w[k]=t.value;status='';refresh();};row.append(t);}
    const small=make('small');small.dataset.windowDuration=i;row.append(small);
    const del=buttons('×',()=>{draft.studyWindows.splice(i,1);status='';sync();});del.disabled=draft.studyWindows.length===1;del.setAttribute('aria-label','Remover janela '+(i+1));row.append(del);container.append(row);
  });
}
$('#add-window').onclick=()=>{draft.studyWindows.push(nextWindowAfter(draft.studyWindows));status='';sync();};
const week=make('details');week.innerHTML='<summary>Prévia da semana</summary><div id="week-body"></div>';$('#rotina .stack:first-child article:nth-child(2)').append(week);
function renderWeek(){
  if(!week.open)return;
  const area=$('#week-body');area.replaceChildren();
  if(problem(draft)){area.textContent='Confira os ajustes para visualizar a semana.';return;}
  const cfg=normalizeConfig(draft,null);
  for(const [i,d] of days.entries()){
    const onlyEvents=prefs.mode==='live'||(i>4&&draft.skipWeekends)||(draft.periodEnd&&dk(d)>draft.periodEnd);
    const blocks=onlyEvents?blockagesOnly(events[i]):generateBlocks(cfg,events[i]);
    const total=blocks.filter(b=>b.type==='estudo').reduce((a,b)=>a+blockMins(b),0);
    const row=make('div',null,'row');row.append(make('b',d.toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'})),make('small',formatCompact(total)+' de foco · '+events[i].length+' compromisso(s)'));area.append(row);
  }
}
week.ontoggle=renderWeek;
function updatePrefs(values,rerender=true){Object.assign(prefs,values);persist();status='Preferência aplicada na hora.';if(rerender)sync();else refresh();}
function renderAccessories(){
  document.documentElement.dataset.theme=prefs.theme;
  const portrait=avatarSprites(prefs.avatar)[0];$('#portrait').src=portrait;$('#user-avatar').src=portrait;
  all('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===prefs.theme)));
  all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===prefs.mode)));
  all('[data-avatar]').forEach(e=>e.value=prefs.avatar[e.dataset.avatar]);
}
for(const [k,label,list] of [['skin','Pele',SKINS],['hair','Cabelo',HAIRS],['style','Penteado',HAIR_STYLES],['body','Silhueta',BODIES]]){
  const row=make('label',null,'row'),sel=make('select');sel.dataset.avatar=k;
  for(const v of list)sel.add(new Option(v.name,v.id));sel.onchange=()=>updatePrefs({avatar:{...prefs.avatar,[k]:sel.value}});
  row.append(make('b',label),sel);$('#avatar-fields').append(row);
}
function sync(){for(const el of all('[data-draft],[data-pref]')){const value=el.dataset.draft?draft[el.dataset.draft]:prefs[el.dataset.pref];if(el.type==='checkbox')el.checked=value;else el.value=value;}
  renderWindows();renderAccessories();refresh();}
function refresh(){
  const dirty=JSON.stringify(draft)!==JSON.stringify(saved),error=problem(draft);
  $('#discard').hidden=!dirty;$('#save').disabled=!dirty||!!error;$('#fit').disabled=!!error;$('#sites-fields').hidden=!draft.siteBlock;
  $('#listen').disabled=!prefs.sound||prefs.volume===0;$('#volume').disabled=!prefs.sound;$('#volume-label').textContent=prefs.volume+'%';
  $('#status').textContent=error||(dirty?'Alterações por salvar':sessionOnly?'Preferências nesta sessão':status||'Tudo salvo nesta prévia');$('.savestate').classList.toggle('error',!!error);
  all('[data-window-duration]').forEach(e=>{const n=windowMinutes(draft.studyWindows[Number(e.dataset.windowDuration)]);e.textContent=n>0?formatCompact(n):'—';});
  all('[data-step-key]').forEach(b=>{const def=fields.find(f=>f[0]===b.dataset.stepKey);const v=Number(draft[def[0]]);b.disabled=Number(b.dataset.dir)<0?v<=def[2]:v>=def[3];});
  const valid=fields.every(([k,,min,max])=>Number.isInteger(+draft[k])&&+draft[k]>=min&&+draft[k]<=max);
  const bars=$('#bars');bars.replaceChildren();$('#totaltime').textContent=valid?formatCompact(4*Number(draft.pomo)+3*Number(draft.shortBreak)+Number(draft.longBreak)):'—';
  if(valid)for(let i=0;i<4;i++){for(const [kind,n] of [['focus',draft.pomo],i===3?['long',draft.longBreak]:['short',draft.shortBreak]]){const mark=make('i',null,kind);mark.style.flexGrow=n;bars.append(mark);}}
  $('#calendar-count').textContent=events.flat().length?events.flat().length+' compromisso(s) na prévia desta semana.':'';
  renderWeek();
}
for(const e of all('[data-draft]'))e.oninput=()=>{draft[e.dataset.draft]=e.type==='checkbox'?e.checked:e.value;status='';refresh();};
for(const e of all('[data-pref]'))e.oninput=()=>updatePrefs({[e.dataset.pref]:e.type==='checkbox'?e.checked:Number(e.value)},false);
for(const b of all('[data-mode]'))b.onclick=()=>updatePrefs({mode:b.dataset.mode});
for(const b of all('[data-theme-choice]'))b.onclick=()=>updatePrefs({theme:b.dataset.themeChoice});
$('#discard').onclick=()=>{draft=structuredClone(saved);status='Alterações descartadas.';sync();};
$('#save').onclick=()=>{if(problem(draft))return;saved=structuredClone(draft);persist();status='Alterações salvas nesta prévia.';sync();};
const dialog=$('#dialog'),body=$('#dialog-body');
function modal(title,description){body.replaceChildren(make('h2',title));if(description)body.append(make('p',description));if(!dialog.open)dialog.showModal();return body;}
$('#help').onclick=()=>modal('Configurações','Em Rotina, ajuste o foco, as pausas, a meta e os horários. Em Foco, escolha as proteções. Tema, som e personagem ficam em Ambiente e mudam na hora. Use Salvar alterações para confirmar os ajustes da rotina e das proteções.');
$('#fit').onclick=()=>{const cfg=normalizeConfig(draft,null),root=modal('Encaixar estudo','Ritmos para suas janelas de estudo em um dia sem compromissos. Escolha uma opção para experimentar.');const list=make('div',null,'modal-stack');for(const s of fitStudySuggestions(cfg,[],{pomo:cfg.pomo,short:cfg.shortBreak,long:cfg.longBreak,flex:5})){const b=buttons('',()=>{Object.assign(draft,{pomo:String(s.pomo),shortBreak:String(s.short),longBreak:String(s.long)});status='';dialog.close();sync();},'choice');b.append(make('b',s.pomo+' min de foco · '+s.short+' e '+s.long+' min de pausa'),make('small',s.studyCount+' blocos · '+formatCompact(s.studyTotal)+' de foco'));list.append(b);}root.append(list);};
$('#listen').onclick=async()=>{try{const ctx=new AudioContext();await ctx.resume();const tone=ctx.createOscillator(),gain=ctx.createGain();tone.frequency.value=660;gain.gain.setValueAtTime(.12*prefs.volume/100,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.45);tone.connect(gain);gain.connect(ctx.destination);tone.onended=()=>ctx.close();tone.start();tone.stop(ctx.currentTime+.48);}catch{modal('Som indisponível','Este navegador não conseguiu reproduzir a amostra.');}};
$('#export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(record(),null,2)],{type:'application/json'}));const a=make('a');a.href=url;a.download='study-pets-preferencias-previa.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#import-backup').onclick=()=>$('#backup-file').click();
$('#backup-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>2000000)throw Error();const data=JSON.parse(await f.text());if(data.version!==1)throw Error();const plan=parseDraft(data.draft),p=parsePrefs(data.prefs),cal=parseCalendar(data.calendar);
modal('Restaurar esta cópia?','As preferências e o rascunho desta prévia serão substituídos.').append(buttons('Restaurar preferências',()=>{saved=plan;draft=structuredClone(plan);prefs=p;events=cal;persist();status='Cópia restaurada.';dialog.close();sync();},'primary'));}catch{modal('Cópia inválida','Escolha um arquivo JSON exportado por esta prévia.');}};
$('#import-calendar').onclick=()=>$('#cal-file').click();
$('#cal-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>2000000)throw Error();const data=await f.text(),items=[];
for(const [i,d] of days.entries()){for(const x of readIcs(data,{from:dk(d),to:dk(d)}).items)items.push({i,name:x.name,uid:x.uid,start:x.start,end:x.end});}
const root=modal('Revisar calendário',items.length?'Marque os compromissos para a prévia desta semana.':'Nenhum compromisso com horário nesta semana.');if(!items.length)return;
const choices=[];for(const x of items){const label=make('label',null,'row'),input=make('input');input.type='checkbox';input.checked=true;label.append(make('span',days[x.i].toLocaleDateString('pt-BR',{weekday:'short'})+' · '+x.start+'–'+x.end+' · '+x.name),input);root.append(label);choices.push(input);}
root.append(buttons('Aplicar à prévia',()=>{items.forEach((x,k)=>{if(choices[k].checked){events[x.i]=events[x.i].filter(v=>v.uid!==x.uid);events[x.i].push({name:x.name,uid:x.uid,start:x.start,end:x.end,countsAsStudy:false});}});persist();status='Calendário atualizado.';dialog.close();refresh();},'primary'));
}catch{modal('Calendário indisponível','Escolha um arquivo .ics de até 2 MB.');}};
sync();
