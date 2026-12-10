// ══════════════════════════════════════════════════════════
//  OFFLINE  ·  Letzten Stand speichern, Decks offline bearbeiten, abgleichen
// ══════════════════════════════════════════════════════════
//
//  Nach jedem erfolgreichen Laden (loadAll) legt die App einen Schnappschuss
//  aller Tabellen in IndexedDB ab (gedrosselt, im Hintergrund).
//
//  Ist die Datenbank nicht erreichbar (PC aus, Tailscale aus, kein Netz),
//  startet die App aus diesem Schnappschuss im Offline-Modus:
//    - _sb wird durch einen Offline-Client ersetzt, der Abfragen
//      (select/eq/in/not/order/range/limit/single) aus dem Schnappschuss
//      beantwortet. So funktionieren alle Lese-Stellen der App unverändert.
//    - Decks bleiben bearbeitbar: Schreibzugriffe auf „decks" und
//      „deck_cards" (insert/upsert/update/delete) wirken sofort auf den
//      Schnappschuss und landen zusätzlich in einer Warteliste (IndexedDB,
//      Store „outbox"). Neue Zeilen bekommen schon hier id + created_at.
//    - Alles andere (Sammlung, Wunschliste, …) bleibt nur lesbar: der
//      Schreibversuch liefert den Fehler OFFLINE_MSG.
//    - body.offline blendet Knöpfe für die Sammlung aus, ein Banner zeigt
//      den Stand und die Zahl wartender Änderungen.
//  Ist die Datenbank wieder erreichbar, spielt syncOutbox() die Warteliste
//  der Reihe nach ein (connectAndStart in config.js), danach lädt die App neu.

const OFFLINE_DB='mtgvault-offline';
const OFFLINE_STORE='snapshot';
const OUTBOX_STORE='outbox';
const OFFLINE_TABLES=['cards','decks','deck_cards','wishlist','price_snapshots'];
// Tabellen, die offline bearbeitet werden dürfen
const OFFLINE_WRITABLE=new Set(['decks','deck_cards']);
// Standardwerte wie in der Datenbank, damit neue Zeilen offline gleich aussehen
const OFFLINE_DEFAULTS={deck_cards:{category:'Sonstige',quantity:1,card_id:null}};
const OFFLINE_MSG='Offline – nur Decks können bearbeitet werden';
const OFFLINE_MIN_INTERVAL_MS=60*1000;

let offlineMode=false;
let offlineSnapshot=null;
let _sbOnline=null;
let offlineSaveTimer=null,offlineLastSave=0;
let outboxPending=0;
let outboxSyncing=false;

// ── IndexedDB ──
// Version 2: zusätzlicher Store „outbox" (Warteliste, fortlaufende Schlüssel)
function offlineDb(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB'in window))return reject(new Error('kein IndexedDB'));
    const req=indexedDB.open(OFFLINE_DB,2);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(OFFLINE_STORE))db.createObjectStore(OFFLINE_STORE);
      if(!db.objectStoreNames.contains(OUTBOX_STORE))db.createObjectStore(OUTBOX_STORE,{autoIncrement:true});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function idbRequest(store,mode,fn){
  return offlineDb().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode);
    const r=fn(tx.objectStore(store));
    let result;
    if(r)r.onsuccess=()=>{result=r.result;};
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
  }));
}
async function offlineGet(){
  try{return(await idbRequest(OFFLINE_STORE,'readonly',s=>s.get('main')))||null;}
  catch(e){return null;}
}
function offlinePut(snap){return idbRequest(OFFLINE_STORE,'readwrite',s=>s.put(snap,'main'));}

// ── Warteliste ──
function outboxAdd(op){return idbRequest(OUTBOX_STORE,'readwrite',s=>s.add({...op,at:Date.now()}));}
function outboxDelete(key){return idbRequest(OUTBOX_STORE,'readwrite',s=>s.delete(key));}
async function outboxAll(){
  const out=[];
  await offlineDb().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(OUTBOX_STORE,'readonly');
    const cur=tx.objectStore(OUTBOX_STORE).openCursor();
    cur.onsuccess=()=>{const c=cur.result;if(c){out.push({key:c.key,op:c.value});c.continue();}};
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  }));
  return out;
}
async function outboxCount(){
  try{outboxPending=(await idbRequest(OUTBOX_STORE,'readonly',s=>s.count()))||0;}
  catch(e){outboxPending=0;}
  return outboxPending;
}

// ── Schnappschuss speichern (nach loadAll) ──
// Gedrosselt: höchstens einmal pro Minute, die letzte Änderung kommt aber
// immer noch an (Timer läuft bis zum Ende des Intervalls).
function scheduleOfflineSnapshot(){
  if(offlineMode||!currentUser)return;
  clearTimeout(offlineSaveTimer);
  const wait=Math.max(3000,OFFLINE_MIN_INTERVAL_MS-(Date.now()-offlineLastSave));
  offlineSaveTimer=setTimeout(saveOfflineSnapshot,wait);
}
async function saveOfflineSnapshot(){
  if(offlineMode||!currentUser)return;
  // Warten noch Änderungen auf den Abgleich, würde ein frischer Stand von
  // der Datenbank sie im Schnappschuss überschreiben → erst nach dem Abgleich
  if(await outboxCount())return;
  offlineLastSave=Date.now();
  try{
    const snap={userId:currentUser.id,email:currentUser.email||'',at:Date.now(),tables:{cards:allCards,decks:allDecks}};
    for(const t of OFFLINE_TABLES){
      if(snap.tables[t])continue;
      const{data,error}=await fetchAllRows(t);
      snap.tables[t]=error?[]:(data||[]);   // z.B. Wunschliste nicht angelegt → leer
    }
    await offlinePut(snap);
  }catch(e){console.warn('Offline-Stand nicht gespeichert:',e);}
}

// ── Filter: als Beschreibung speichern (für den späteren Abgleich) ──
function offlineFilterFn(f){
  switch(f.t){
    case 'eq':return r=>r[f.c]===f.v;
    case 'neq':return r=>r[f.c]!==f.v;
    case 'in':{const s=new Set(f.v||[]);return r=>s.has(r[f.c]);}
    case 'is':return r=>f.v===null?r[f.c]==null:r[f.c]===f.v;
    case 'not':return f.op==='is'&&f.v===null?(r=>r[f.c]!=null):(r=>r[f.c]!==f.v);
    default:return()=>true;
  }
}
function applyFiltersOnline(q,filters){
  for(const f of filters){
    if(f.t==='not')q=q.not(f.c,f.op,f.v);
    else q=q[f.t](f.c,f.v);
  }
  return q;
}

// ── Offline-Client: liest aus dem Schnappschuss, schreibt Decks in die Warteliste ──
function offlineQuery(table){
  const st={op:null,payload:null,opts:null,filters:[],selected:false,from:null,to:null,limit:null,single:false};
  const add=f=>{st.filters.push(f);return q;};
  const q={
    select(){if(st.op)st.selected=true;return q;},
    insert(rows,opts){st.op='insert';st.payload=rows;st.opts=opts||null;return q;},
    upsert(rows,opts){st.op='upsert';st.payload=rows;st.opts=opts||null;return q;},
    update(patch){st.op='update';st.payload=patch;return q;},
    delete(){st.op='delete';return q;},
    eq(c,v){return add({t:'eq',c,v});},
    neq(c,v){return add({t:'neq',c,v});},
    in(c,v){return add({t:'in',c,v:[...(v||[])]});},
    is(c,v){return add({t:'is',c,v});},
    not(c,op,v){return add({t:'not',c,op,v});},
    match(obj){Object.entries(obj||{}).forEach(([c,v])=>add({t:'eq',c,v}));return q;},
    order(){return q;},
    range(from,to){st.from=from;st.to=to;return q;},
    limit(n){st.limit=n;return q;},
    single(){st.single=true;return q;},
    maybeSingle(){st.single=true;return q;},
    then(resolve,reject){
      return Promise.resolve().then(()=>{
        if(st.op)return offlineWrite(table,st);
        const fns=st.filters.map(offlineFilterFn);
        // Kopien liefern, damit Aufrufer den Schnappschuss nicht nebenbei verändern
        let rows=((offlineSnapshot&&offlineSnapshot.tables[table])||[]).filter(r=>fns.every(f=>f(r))).map(r=>({...r}));
        if(st.from!=null)rows=rows.slice(st.from,st.to+1);
        if(st.limit!=null)rows=rows.slice(0,st.limit);
        return st.single?{data:rows[0]||null,error:rows.length?null:{message:'Nicht gefunden'}}:{data:rows,error:null};
      }).then(resolve,reject);
    }
  };
  return q;
}

// Schreibzugriff im Offline-Modus: Schnappschuss ändern + in die Warteliste
async function offlineWrite(table,st){
  if(!OFFLINE_WRITABLE.has(table)||!offlineSnapshot)return{data:null,error:{message:OFFLINE_MSG}};
  const rows=offlineSnapshot.tables[table]||(offlineSnapshot.tables[table]=[]);
  const now=new Date().toISOString();
  let affected=[],op;
  if(st.op==='insert'||st.op==='upsert'){
    const list=(Array.isArray(st.payload)?st.payload:[st.payload]).map(r=>{
      const o={...(OFFLINE_DEFAULTS[table]||{}),...r};
      if(!o.id)o.id=crypto.randomUUID();
      if(!o.created_at)o.created_at=now;
      if(!o.user_id&&currentUser)o.user_id=currentUser.id;
      return o;
    });
    for(const o of list){
      const i=st.op==='upsert'?rows.findIndex(r=>r.id===o.id):-1;
      if(i>=0)rows[i]={...rows[i],...o};else rows.unshift(o);
    }
    affected=list;
    op={table,op:st.op,rows:list,opts:st.opts};
  }else{
    // Ohne Filter würde der Abgleich die ganze Tabelle treffen → nicht erlauben
    if(!st.filters.length)return{data:null,error:{message:'Offline: Änderung ohne Filter nicht möglich'}};
    const fns=st.filters.map(offlineFilterFn);
    const hit=r=>fns.every(f=>f(r));
    affected=rows.filter(hit);
    if(st.op==='update'){
      affected.forEach(r=>Object.assign(r,st.payload));
      op={table,op:'update',patch:st.payload,filters:st.filters};
    }else{
      offlineSnapshot.tables[table]=rows.filter(r=>!hit(r));
      // Wie „on delete cascade" in der Datenbank: Karten gelöschter Decks mit weg
      if(table==='decks'&&offlineSnapshot.tables.deck_cards){
        const gone=new Set(affected.map(r=>r.id));
        offlineSnapshot.tables.deck_cards=offlineSnapshot.tables.deck_cards.filter(r=>!gone.has(r.deck_id));
      }
      op={table,op:'delete',filters:st.filters};
    }
  }
  try{
    await outboxAdd(op);
    await offlinePut(offlineSnapshot);
  }catch(e){
    return{data:null,error:{message:'Offline-Speicher nicht verfügbar: '+(e&&e.message||e)}};
  }
  outboxPending++;
  showOfflineBanner();
  const copies=affected.map(r=>({...r}));
  if(st.single)return{data:copies[0]||null,error:copies.length?null:{message:'Nicht gefunden'}};
  return{data:st.selected?copies:null,error:null};
}

function makeOfflineClient(online){
  return{
    from:offlineQuery,
    rpc:async()=>({data:null,error:{message:OFFLINE_MSG}}),
    auth:online?online.auth:{getSession:async()=>({data:{session:null}}),signOut:async()=>({})}
  };
}

// ── Abgleich: Warteliste der Reihe nach in die Datenbank übertragen ──
// Bereits übertragene Zeilen (gleiche id) werden übersprungen (ignoreDuplicates),
// eine Karte für ein inzwischen gelöschtes Deck (Fremdschlüssel 23503) ebenso.
// Jeder andere Fehler stoppt den Abgleich; der Rest bleibt in der Warteliste.
async function syncOutbox(client){
  const items=await outboxAll();
  let done=0,skipped=0;
  for(const{key,op}of items){
    let q=client.from(op.table),res;
    if(op.op==='insert')res=await q.upsert(op.rows,{onConflict:'id',ignoreDuplicates:true});
    else if(op.op==='upsert')res=await q.upsert(op.rows,op.opts||{onConflict:'id'});
    else if(op.op==='update')res=await applyFiltersOnline(q.update(op.patch),op.filters);
    else if(op.op==='delete')res=await applyFiltersOnline(q.delete(),op.filters);
    else res={error:null};
    const err=res&&res.error;
    if(err&&err.code!=='23503')return{done,skipped,left:items.length-done-skipped,error:err.message||String(err)};
    if(err)skipped++;else done++;
    await outboxDelete(key);
  }
  return{done,skipped,left:0,error:null};
}

// Abgleich mit Rückmeldung (vor dem Laden, wenn die Datenbank erreichbar ist)
async function syncOutboxWithFeedback(){
  if(outboxSyncing||offlineMode)return;
  if(!await outboxCount()){showOfflineBanner();return;}
  outboxSyncing=true;
  setSyncing('syncing');
  try{
    const r=await syncOutbox(_sb);
    await outboxCount();
    if(r.left){
      toastError(`Abgleich gestoppt: ${r.left} Änderung${r.left===1?'':'en'} warten noch (${r.error})`);
    }else{
      const n=r.done+r.skipped;
      toastSuccess(`${n} Offline-Änderung${n===1?'':'en'} übertragen`+(r.skipped?` (${r.skipped} übersprungen, Deck gibt es nicht mehr)`:''));
    }
  }catch(e){
    toastError('Abgleich fehlgeschlagen: '+(e&&e.message||e));
  }finally{
    outboxSyncing=false;
    showOfflineBanner();
  }
}

// ── Modus wechseln ──
async function hasOfflineSnapshot(){
  const snap=await offlineGet();
  return !!(snap&&snap.userId);
}

// Startet die App aus dem gespeicherten Stand. false = kein Stand vorhanden.
async function startOfflineMode(){
  const snap=await offlineGet();
  if(!snap||!snap.userId)return false;
  offlineSnapshot=snap;
  if(!offlineMode){_sbOnline=_sb;_sb=makeOfflineClient(_sbOnline);}
  offlineMode=true;
  document.body.classList.add('offline');
  await outboxCount();
  showOfflineBanner();
  // App läuft schon (PC während der Nutzung weg) → nur neu laden, Reiter bleibt
  const appShown=currentUser&&document.getElementById('appScreen').style.display==='block';
  if(appShown)loadAll();else showApp({id:snap.userId,email:snap.email});
  return true;
}

function exitOfflineMode(){
  if(!offlineMode)return;
  offlineMode=false;
  if(_sbOnline)_sb=_sbOnline;
  offlineSnapshot=null;
  document.body.classList.remove('offline');
  showOfflineBanner();
}

// Banner: im Offline-Modus Stand + wartende Änderungen; online nur, solange
// nach einem gestoppten Abgleich noch Änderungen warten
function showOfflineBanner(){
  let b=document.getElementById('offlineBanner');
  if(!offlineMode&&!outboxPending){if(b)b.remove();return;}
  if(!b){
    b=document.createElement('div');
    b.id='offlineBanner';b.className='offline-banner';
    document.body.appendChild(b);
  }
  const wait=outboxPending?`<span class="ob-pending">${outboxPending} Änderung${outboxPending===1?'':'en'} warten</span>`:'';
  if(offlineMode){
    const at=offlineSnapshot?new Date(offlineSnapshot.at):null;
    const when=at?at.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})+' '+at.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'?';
    b.title='Offline: Anzeige aus dem zuletzt gespeicherten Stand. Decks lassen sich bearbeiten, die Änderungen werden übertragen, sobald der PC wieder erreichbar ist.';
    b.innerHTML=`📡 Offline · Stand ${when}${wait?' · '+wait:''} <button onclick="retryOnline()" title="Verbindung zur Datenbank erneut prüfen">↻ ${outboxPending?'Abgleichen':'Verbinden'}</button>`;
  }else{
    b.title='Diese Änderungen aus dem Offline-Modus sind noch nicht in der Datenbank';
    b.innerHTML=`⚠ ${wait} <button onclick="retrySync()" title="Abgleich erneut versuchen">↻ Abgleichen</button>`;
  }
}

// Knopf im Banner bzw. „online"/Rückkehr in die App: Verbindung prüfen,
// connectAndStart beendet den Offline-Modus, gleicht ab und lädt neu
async function retryOnline(silent){
  const cfg=loadCfg();
  if(!cfg)return;
  if(await checkDbReachable(cfg,5000)){
    if(!silent)toastSuccess('Wieder verbunden');
    await connectAndStart(cfg);
  }else if(!silent){
    toastInfo('PC noch nicht erreichbar.');
  }
}
async function retrySync(){
  await syncOutboxWithFeedback();
  if(!outboxPending)loadAll();
}
window.addEventListener('online',()=>{if(offlineMode)setTimeout(()=>retryOnline(true),1500);});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&offlineMode)retryOnline(true);
});
