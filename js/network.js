(() => {
'use strict';
const C=window.CRM,U=window.CRMUtils,UI=window.CRMUI,E=U.esc,N=U.norm,S=()=>C.store;
const A=window.CRMAreas,scope=()=>C.viewState.scope,inScope=(k,x)=>S().inArea(k,x,scope().area,scope().line);
const contacts=()=>S().all('contacts'), deals=()=>S().all('projects').filter(p=>p.stage&&inScope('projects',p));
const money=n=>Number(n||0).toLocaleString('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:0,useGrouping:'always'});
const stages=['Da contattare','Primo incontro','Proposta','Negoziazione','Incarico','Persa'];
const sectors={'Legale':/avvocat|legal|lawyer|counsel|law firm|lexia|studio legale/,'Compliance':/compliance|antiriciclaggio|\baml\b|privacy|\b231\b/,'Finanza':/banc[ao]|bank|finanz|financ|invest|venture capital|fintech|commercialista/,'Tecnologia':/software|technology|tecnolog|cyber|digital|\bai\b|developer|\bict\b/,'Istituzioni':/ministero|comune di|ambasciata|embassy|pubblica amministrazione|presidenza del consiglio/,'Terzo settore':/fondazione|associazione|\bets\b|onlus|\baps\b/,'Università':/universit|professor|ricercat|politecnico/,'Energia':/energy|energia|rinnovabil/,'Marketing':/marketing|comunicazione|communication/,'Risorse umane':/recruit|talent acquisition|human resources|\bhr\b/,'Sanità':/ospedale|pharma|medico|healthcare/};
const levels={'Founder':/founder|fondator|cofondatrice/,'Partner':/\bpartner\b(?!ship)/,'Direzione':/\bc(e|t|o|f|i|l|m)o\b|director|direttor|president|amministratore|head of/,'Manager':/manager|responsabile/,'Senior':/senior|\bsr\b/,'Junior':/junior|intern\b|trainee|praticante|stagista/};
const detected=(obj,s)=>Object.keys(obj).filter(k=>obj[k].test(s));
let cache=new WeakMap(),dups,hooked=false;
function watch(){if(!hooked){hooked=true;S().subscribe(()=>{cache=new WeakMap();dups=null})}}
function profile(c){
 if(cache.has(c))return cache.get(c);
 const role=N(c.role), sector=c.sector?[c.sector]:detected(sectors,N([role,c.company,...c.tags].join(' ')));
 const level=c.level?[c.level]:detected(levels,role);
 const network=U.parseTags([c.network,...c.tags.filter(t=>/^(linkedin|skill donor|luiss|rotaract|whatsapp|biglietto da visita)$/i.test(t)),c.linkedin?'LinkedIn':''].filter(Boolean));
 const hay=N([S().contactName(c),c.company,c.role,c.email,c.phone,c.city,c.linkedin,...c.tags,c.notes,...sector,...level,...network].join(' '));
 const p={sector,level,network,hay};cache.set(c,p);return p;
}
const options=(a,title)=>[['',title],...a.map(k=>[k,k])];
const fields=()=>[{name:'sector',label:'Settore',type:'select',options:options(Object.keys(sectors),'Automatico')},{name:'level',label:'Seniority',type:'select',options:options(Object.keys(levels),'Automatica')},{name:'network',label:'Network di provenienza'}];
function filters(st,sel){
 watch();
 const nets=[...new Set(contacts().flatMap(c=>profile(c).network))].sort();
 return [['sector',options(Object.keys(sectors),'Tutti i settori')],['level',options(Object.keys(levels),'Seniority')],['network',options(nets,'Tutti i network')],['quality',[['','Completezza'],['review','Identità da verificare'],['missing','Senza ruolo o azienda'],['email','Con email'],['phone','Con telefono'],['silent','Da risentire · 90 giorni']]]].map(([k,opts])=>sel('contacts.'+k,st[k],opts,opts[0][1])).join('');
}
function match(c,st){
 const p=profile(c);
 if(['sector','level','network'].some(k=>st[k]&&!p[k].includes(st[k])))return false;
 if(st.quality==='review'&&!c.tags.includes('Identità da verificare')||st.quality==='missing'&&c.role&&c.company||st.quality==='email'&&!c.email||st.quality==='phone'&&!c.phone)return false;
 if(st.quality==='silent'){const date=S().lastInteractionDate(c.id);if(!date||date>U.addDays(U.today(),-90))return false}
 return !st.q||N(st.q).split(/\s+/).every(t=>p.hay.includes(t));
}
function pager(page,total,size){
 const n=Math.ceil(total/size);
 return `<div class="nrbar"><span>${page*size+1}–${Math.min(total,(page+1)*size)} di ${total} · Settore e seniority suggeriti se assenti</span>${n>1?`<div><button class="btn small" data-action="page-contacts" data-page="${page-1}" ${!page?'disabled':''}>Indietro</button> ${page+1} / ${n} <button class="btn small" data-action="page-contacts" data-page="${page+1}" ${page+1>=n?'disabled':''}>Avanti</button></div>`:''}</div>`;
}
const orgkey=s=>N(s).replace(/\s+/g,' ');
function orgs(){
 const map=new Map();
 for(const c of contacts()){if(scope().area&&!S().inArea('contacts',c,scope().area))continue;const k=orgkey(c.company);if(!k)continue;if(!map.has(k))map.set(k,{name:c.company,people:[]});map.get(k).people.push(c)}
 return [...map.values()].sort((a,b)=>b.people.length-a.people.length||a.name.localeCompare(b.name,'it'));
}
const stageOf=p=>p.stage==='Contatto'?'Da contattare':p.stage;
const openDeals=(area)=>S().all('projects').filter(p=>A.isDeal(p)&&p.stage!=='Persa'&&!['archived','done'].includes(p.status)&&(area?S().inArea('projects',p,area):inScope('projects',p)));
const total=(list,weighted=false)=>list.reduce((v,p)=>v+Number(p.amount||0)*(weighted?Number(p.probability||0)/100:1),0);
const dealSummary=area=>{const op=openDeals(area);return {n:op.length,value:money(total(op))}};
const link=c=>`<a class="nrperson" href="#/contatti/${E(c.id)}" data-preview="${E(c.id)}"><b>${E(S().contactName(c))}</b><small>${E(c.role||c.company)}</small></a>`;
const orgUrl=c=>'#/aziende/'+encodeURIComponent(c.id);
let orgQ='',orgPage=0;
function orgList(){
 const list=orgs().filter(o=>U.matches(orgQ,o.name,...o.people.map(c=>S().contactName(c))));
 orgPage=Math.min(orgPage,Math.max(0,Math.ceil(list.length/40)-1));
 return `<div class="nrbar">${list.length} organizzazioni <div><button class="btn small" data-orgpage="-1" ${!orgPage?'disabled':''}>Indietro</button> ${orgPage+1} / ${Math.max(1,Math.ceil(list.length/40))} <button class="btn small" data-orgpage="1" ${(orgPage+1)*40>=list.length?'disabled':''}>Avanti</button></div></div><div class="nrgrid">${list.slice(orgPage*40,orgPage*40+40).map(o=>`<a class="card nrorg" href="${orgUrl(o.people[0])}"><strong>${E(o.name)}</strong><small>${o.people.length} ${o.people.length===1?'contatto':'contatti'}</small><span>${E(o.people.slice(0,2).map(S().contactName).join(' · '))}</span></a>`).join('')}</div>`;
}
function companies(id){
 const c=id&&S().get('contacts',id);
 if(!c?.company)return `<div class="page-head"><h1>Contatti</h1></div>${C.views.contactTabs('companies')}<input id="orgsearch" type="search" aria-label="Cerca azienda o persona" placeholder="Cerca azienda o persona" value="${E(orgQ)}"><div id="orglist">${orgList()}</div>`;
 const people=contacts().filter(x=>orgkey(x.company)===orgkey(c.company)),ids=new Set(people.map(x=>x.id)),projects=S().all('projects').filter(p=>p.contactIds.some(x=>ids.has(x)));
 const history=S().interactionsFor().filter(i=>ids.has(i.contactId)||projects.some(p=>p.id===i.projectId));
 return `<a href="#/aziende">← Aziende ed enti</a><div class="page-head"><h1>${E(c.company)}</h1></div><section class="card"><h2>Persone · ${people.length}</h2><div class="nrgrid">${people.map(link).join('')}</div></section><section class="card"><h2>Progetti e opportunità</h2>${projectLinks(projects)}<h2>Ultime interazioni</h2>${history.slice(0,15).map(i=>`<p>${E(i.date)} · ${E(i.summary||i.type)}</p>`).join('')||'Nessuna interazione'}</section>`;
}
function projectLinks(ps){return ps.map(p=>`<p><a href="#/progetti/${E(p.id)}">${E(p.name)}</a> · ${E(A.isDeal(p)?'Opportunità, '+stageOf(p):S().LABELS.projectStatus[p.status])}</p>`).join('')||'<p class="muted">Nessun progetto collegato</p>'}
const stageLabel=k=>({Incarico:'Vinta: passa ai progetti',Persa:'Persa'})[k]||k;
/** Lo stato di un'opportunità è la sua fase: quello interno ne segue l'esito. */
const stagePatch=stage=>stage==='Incarico'?{stage,status:'active',probability:100}:stage==='Persa'?{stage,status:'archived',probability:0}:{stage,status:'active'};
function dealFields(){return [
 {name:'stage',type:'select',label:'Fase',options:stages.map(k=>[k,stageLabel(k)])},
 {name:'amount',label:'Valore (€)',type:'money',placeholder:'Da stimare',hint:'Nelle gare in raggruppamento, solo la tua quota.'},
 {name:'probability',label:'Probabilità (%)',type:'number',min:0},{name:'service',label:'Servizio'},
 {name:'nextAction',label:'Prossima azione',full:true},{name:'referrer',label:'Segnalatore'}]}
/** Fase, valore e probabilità, modificabili sul posto. */
function dealControls(p){
 const id=E(p.id),inp=(field,label,value,ph)=>`<label>${label}<input type="text" inputmode="decimal" autocomplete="off" data-deal="${field}" data-id="${id}" value="${E(value)}" placeholder="${ph}"></label>`;
 return `<div class="deal-set">${inp('amount','Valore (€)',U.fmtAmount(p.amount),'Da stimare')}${inp('probability','Probabilità (%)',p.probability??'','–')}
 <label class="full">Fase<select data-change="deal-stage" data-id="${id}">${stages.map(k=>`<option value="${k}" ${stageOf(p)===k?'selected':''}>${stageLabel(k)}</option>`).join('')}</select></label></div>`;
}
const laneTotal=stage=>{const v=total(openDeals().filter(p=>stageOf(p)===stage));return v?money(v):''};
/** Scheda compatta: si trascina da una fase all'altra, valore e probabilità si scrivono sul posto. */
function dealCard(p){
 const id=E(p.id),people=p.contactIds.map(x=>S().get('contacts',x)).filter(Boolean),pulse=S().projectPulse(p);
 const inp=(field,label,value,ph)=>`<input type="text" inputmode="decimal" autocomplete="off" data-deal="${field}" data-id="${id}" value="${E(value)}" placeholder="${ph}" aria-label="${label}, ${E(p.name)}">`;
 return `<article class="deal area-${A.placeOf(p).area}" draggable="true" data-drag-deal="${id}"><a class="deal-name" href="#/progetti/${id}">${E(p.name)}</a>
 ${p.nextAction?`<p class="deal-next">${E(p.nextAction)}</p>`:'<p class="deal-next is-none">Nessuna prossima azione</p>'}
 <div class="deal-nums"><label class="deal-amount">${inp('amount','Valore in euro',U.fmtAmount(p.amount),'Da stimare')}<span>€</span></label><label class="deal-prob">${inp('probability','Probabilità',p.probability??'','% ?')}<span>%</span></label></div>
 <div class="deal-foot">${people[0]?`<a href="#/contatti/${E(people[0].id)}" data-preview="${E(people[0].id)}">${E(S().contactName(people[0]))}${people.length>1?` +${people.length-1}`:''}</a>`:'<span></span>'}${pulse.still>=14?`<span class="since is-long">ferma da ${pulse.still} g</span>`:''}
 <select data-change="deal-stage" data-id="${id}" aria-label="Fase di ${E(p.name)}" title="Cambia fase">${stages.map(k=>`<option value="${k}" ${stageOf(p)===k?'selected':''}>${stageLabel(k)}</option>`).join('')}</select></div></article>`;
}
function dealTotals(){
 const op=openDeals(),empty=op.filter(p=>!Number(p.amount)).length;
 return `${op.length} apert${op.length===1?'a':'e'} per ${money(total(op))}, ${money(total(op,true))} pesati sulla probabilità${empty?`. ${empty} ancora da stimare`:''}`;
}
function pipeline(){
 const ar=A.CLUSTERS[scope().area];
 if(ar&&!ar.deals)return `<div class="page-head"><h1>Opportunità</h1></div><div class="empty"><h3>Qui non ci sono trattative</h3><p>Le trattative stanno in SIAVS e Studio. Qui si parte direttamente da un progetto.</p><div class="empty-actions"><a class="btn primary" href="#/progetti">Vai ai progetti</a></div></div>`;
 const op=openDeals(),by=(a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999');
 const closed=stage=>deals().filter(p=>p.stage===stage).sort(by);
 const done=['Incarico','Persa'].map(stage=>[stage,closed(stage)]).filter(x=>x[1].length);
 return `<div class="page-head"><div><h1>Opportunità</h1><p class="muted" data-deal-totals title="Lavori ancora da vincere. Quando ne vinci uno, passa ai progetti.">${dealTotals()}</p></div><button class="btn primary" data-action="new-deal">${UI.icon('plus')} Nuova opportunità</button></div>
 <div class="lanes">${stages.slice(0,-2).map(stage=>{const ps=op.filter(p=>stageOf(p)===stage).sort(by);
 return `<section class="lane" data-drop-stage="${stage}"><header><h2>${stage}</h2><span class="n">${ps.length}</span><span class="lane-total" data-lane-total="${stage}">${laneTotal(stage)}</span></header>${ps.map(dealCard).join('')||'<p class="empty-line">Trascina qui un\'opportunità</p>'}</section>`}).join('')}
 <div class="lane-exits"><div data-drop-stage="Incarico">Vinta</div><div data-drop-stage="Persa">Persa</div></div></div>
 ${done.map(([stage,ps])=>`<details class="card done-group"><summary>${stage==='Incarico'?'Vinte, ora tra i progetti':'Perse'} (${ps.length})</summary>${projectLinks(ps)}</details>`).join('')}`;
}
function preview(c){
 const p=profile(c),id=E(c.id),name=S().contactName(c),email=encodeURIComponent(c.email||''),phone=(c.phone||'').replace(/\D/g,'');
 const ext=(url,title)=>`<a class="btn small" target="_blank" rel="noopener noreferrer" href="${E(url)}">${title}</a>`;
 const ps=S().all('projects').filter(x=>x.contactIds.includes(c.id)),history=S().interactionsFor({contactId:c.id});
 const related=contacts().filter(x=>x.id!==c.id&&((c.company&&orgkey(x.company)===orgkey(c.company))||ps.some(y=>y.contactIds.includes(x.id)))).slice(0,8);
 const m=UI.openModal({title:name,body:`<p>${E(c.role)}</p><div class="meta">${C.views.contactPills(c)}</div>${c.company?`<a href="${orgUrl(c)}">${E(c.company)} ↗</a>`:''}<p>${E(c.city)}</p>
 <div class="nrbuttons">${c.email?ext('mailto:'+c.email,'Email')+ext('https://mail.google.com/mail/?view=cm&to='+email,'Gmail'):''}
 ${phone?ext('tel:'+c.phone,'Chiama')+ext('https://wa.me/'+phone,'WhatsApp'):''}
 ${/^https?:\/\//i.test(U.safeUrl(c.linkedin))?ext(U.safeUrl(c.linkedin),'LinkedIn'):''}
 ${ext('https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent('Incontro con '+name)+(email?'&add='+email:''),'Calendar')}</div>
 <p>${E([c.email,c.phone].filter(Boolean).join(' · '))}</p><p>${E([...p.sector,...p.level,...p.network].join(' · '))}</p><small>Settore e seniority suggeriti dove non compilati.</small>
 <h3>Relazioni per azienda o progetto</h3>${related.map(link).join('')||'Nessun collegamento registrato'}
 <h3>Progetti e opportunità</h3>${projectLinks(ps)}
 <h3>Ultimi scambi</h3>${history.slice(0,4).map(i=>`<p>${E(i.date)} · ${E(i.summary)}</p>`).join('')||'Nessuno scambio registrato'}
 <p class="nrnotes">${E(c.notes)}</p>`,footer:`<a class="btn small" href="#/contatti/${id}">Scheda completa</a><button class="btn small" data-action="log-interaction" data-contact="${id}">Registra</button><button class="btn small" data-action="new-deal" data-contact="${id}">Opportunità</button><button class="btn primary" data-action="edit-contact" data-id="${id}">Modifica</button>`});
 m.el.classList.add('nrdrawer');
 m.el.addEventListener('click',e=>{if(e.target.closest('[data-action],[data-preview]'))m.close()});
}
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-preview],[data-quality],[data-orgpage]');if(!a||e.ctrlKey||e.metaKey||e.shiftKey)return;
 if(a.dataset.preview){const c=S().get('contacts',a.dataset.preview);if(c){e.preventDefault();preview(c)}}
 if(a.dataset.quality)Object.assign(C.viewState.contacts,{q:'',category:'',tag:'',network:'',sector:'',level:'',page:0,quality:a.dataset.quality});
 if(a.dataset.orgpage){orgPage+=Number(a.dataset.orgpage);document.querySelector('#orglist').innerHTML=orgList();window.scrollTo(0,0)}
});
document.addEventListener('input',e=>{if(e.target.id==='orgsearch'){orgQ=e.target.value;orgPage=0;document.querySelector('#orglist').innerHTML=orgList()}});
async function connectionsZip(file){
 const tail=new DataView(await file.slice(-65557).arrayBuffer());
 const u=(v,i)=>v.getUint32(i,true),h=(v,i)=>v.getUint16(i,true);
 let i=tail.byteLength-22;while(i>=0&&u(tail,i)!==0x06054b50)i--;
 if(i<0||u(tail,i+12)>16000000)throw Error();
 const start=u(tail,i+16),dir=new DataView(await file.slice(start,start+u(tail,i+12)).arrayBuffer());
 for(let j=0;j<dir.byteLength;){
  if(u(dir,j)!==0x02014b50)throw Error();
  const len=h(dir,j+28),path=new TextDecoder().decode(new Uint8Array(dir.buffer,j+46,len));
  if(/(^|\/)Connections\.csv$/i.test(path)){
   const size=u(dir,j+20),pos=u(dir,j+42),method=h(dir,j+10);
   if(u(dir,j+24)>16000000||size>16000000||![0,8].includes(method))throw Error();
   const local=new DataView(await file.slice(pos,pos+30).arrayBuffer()),off=pos+30+h(local,26)+h(local,28);
   let stream=file.slice(off,off+size).stream();
   if(method)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
   const reader=stream.getReader(),chunks=[];let n=0;
   while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>16000000){await reader.cancel();throw Error()}chunks.push(value)}
   if(n!==u(dir,j+24))throw Error();
   return new Blob(chunks).text();
  }
  j+=46+len+h(dir,j+30)+h(dir,j+32);
 }
 throw Error();
}
async function importLinkedIn(file){
 const zip=/\.zip$/i.test(file.name);
 let raw=file.text;
 if(zip){try{raw=await connectionsZip(file.blob)}catch{UI.toast('Archivio non leggibile. Importa Connections.csv estratto dallo ZIP.','warn');return true}}
 const i=raw.search(/^"?First Name"?,"?Last Name"?,"?URL"?,"?Email Address"?,"?Company"?,"?Position"?,"?Connected On"?/im);
 if(i<0){if(zip)UI.toast('Intestazione LinkedIn non riconosciuta','warn');return zip}
 const key=url=>{try{return decodeURIComponent(N(url).split('/in/')[1].split(/[?#/]/)[0]).toLowerCase()}catch{return ''}};
 const urls=new Set(contacts().map(c=>key(c.linkedin))),emails=new Set(contacts().map(c=>N(c.email))),names=new Set(contacts().map(c=>N(c.firstName+' '+c.lastName)));
 let skipped=0,amb=0;const items=[];
 for(const row of U.parseCSV(raw.slice(i)).slice(1)){
  const [firstName,lastName,linkedin,email,company,role,date]=row.map(v=>v.trim());
  const k=key(linkedin);
  if(!k||!/^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\//i.test(linkedin)||(!firstName&&!lastName)||urls.has(k)||email&&emails.has(N(email))){skipped++;continue}
  const name=N(firstName+' '+lastName);
  if(names.has(name)){amb++;continue}
  items.push({firstName,lastName,linkedin,email,company,role,tags:['LinkedIn'],notes:'Collegamento LinkedIn del '+date});urls.add(k);names.add(name);if(email)emails.add(N(email));
 }
 const msg=`${items.length} nuovi contatti · ${skipped} già presenti o incompleti · ${amb} nomi coincidenti esclusi. Le schede esistenti restano invariate.`;
 if(!items.length){UI.toast(msg);return true}
 if(await UI.confirm(msg,{title:'Importazione LinkedIn',okLabel:'Importa'})){const r=S().importContacts(items);UI.toast(`${r.added} importati · ${r.skipped} ulteriori duplicati`);location.hash='#/contatti'}
 return true;
}
C.network={dealSummary,filters,fields,match,pager,companies,pipeline,dealFields,dealControls,dealTotals,laneTotal,stagePatch,importLinkedIn,duplicates(){watch();return dups??=S().findDuplicates()},invalidate(){dups=null;cache=new WeakMap()}};
})();
