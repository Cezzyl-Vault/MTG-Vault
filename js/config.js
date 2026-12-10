// ══════════════════════════════════════════════════════════
//  CONFIG  ·  Supabase-Verbindung + Wechsel zwischen Bildschirmen
// ══════════════════════════════════════════════════════════
//
//  Die Verbindungsdaten kommen ausschließlich aus js/defaults.js.
//  Projekt wechseln = dort neue URL + Anon-Key eintragen.
function loadCfg(){
  // Früher konnte ein Setup-Bildschirm eine Config im LocalStorage ablegen,
  // die defaults.js überdeckt hat — Altlast einmalig wegräumen.
  try{localStorage.removeItem(CFG_KEY);}catch(e){/* ignorieren */}
  if(typeof DEFAULT_SUPABASE_URL!=='undefined'&&DEFAULT_SUPABASE_URL&&DEFAULT_SUPABASE_KEY
     &&typeof DEFAULT_USER_ID!=='undefined'&&DEFAULT_USER_ID){
    return{url:DEFAULT_SUPABASE_URL,key:DEFAULT_SUPABASE_KEY};
  }
  return null;
}

// Fehlt die Konfiguration komplett (defaults.js leer/kaputt), gibt es nichts
// zu prüfen — Hinweis auf dem Status-Bildschirm statt leerer Seite.
function showConfigMissing(){
  stopDbRetry();
  s('dbStatusScreen','flex');s('appScreen','none');
  document.getElementById('dbStatusEmblem').textContent='⚙️';
  document.getElementById('dbStatusTitle').textContent='Keine Datenbank konfiguriert';
  document.getElementById('dbStatusText').textContent='In js/defaults.js fehlen Adresse, Schlüssel oder Nutzer-ID der Datenbank.';
  document.getElementById('dbRetryBtn').style.display='none';
  document.getElementById('dbStatusHint').textContent='';
  document.getElementById('dbStatusDetails').classList.add('visible');
}

// Ohne Login: es gibt genau einen Nutzer mit fester ID (js/defaults.js)
function localUser(){return{id:DEFAULT_USER_ID,email:''};}

function showApp(user){
  currentUser=user;
  s('dbStatusScreen','none');s('appScreen','block');
  // Start-Reiter aus den Nutzer-Einstellungen anwenden (default: Sammlung)
  if(typeof loadSettings==='function'){
    const settings=loadSettings();
    if(settings.startTab&&settings.startTab!=='collection')switchView(settings.startTab);
  }
  loadAll();
}
function s(id,disp){document.getElementById(id).style.display=disp;}

// ══════════════════════════════════════════════════════════
//  DB-STATUS  ·  Verbindung prüfen, Hinweis wenn der PC nicht erreichbar ist
// ══════════════════════════════════════════════════════════
//  Die Datenbank läuft auf dem eigenen PC und ist nur über Tailscale
//  erreichbar. Ist der PC aus oder Tailscale am Gerät nicht aktiv, startet die
//  App aus dem gespeicherten Stand (offline-cache.js); gibt es keinen, zeigt
//  sie einen eigenen Bildschirm. Sie prüft alle 15 Sekunden selbst erneut.
const DB_RETRY_MS=15000;
let dbRetryTimer=null,dbRetryCfg=null;

// Prüft die Verbindung und startet dann die App
let connectRunning=false;
async function connectAndStart(cfg){
  if(connectRunning)return;   // z.B. Timer und Rückkehr in die App gleichzeitig
  connectRunning=true;
  try{
    if(!await checkDbReachable(cfg)){await handleDbUnreachable(cfg);return;}
    stopDbRetry();
    if(typeof exitOfflineMode==='function')exitOfflineMode();
    // Offline gemachte Deck-Änderungen zuerst übertragen, dann frisch laden
    if(typeof syncOutboxWithFeedback==='function')await syncOutboxWithFeedback();
    // Läuft die App schon (Rückkehr aus dem Offline-Modus), nur neu laden
    if(currentUser&&document.getElementById('appScreen').style.display==='block'){loadAll();return;}
    showApp(localUser());
  }finally{
    connectRunning=false;
  }
}

// Datenbank nicht erreichbar: mit gespeichertem Stand direkt in den
// Offline-Modus (Decks bleiben bearbeitbar), sonst Status-Bildschirm.
// In beiden Fällen alle 15 Sekunden still weiter prüfen.
async function handleDbUnreachable(cfg){
  if(typeof offlineMode!=='undefined'&&offlineMode){scheduleSilentRetry(cfg);return;}
  if(typeof startOfflineMode==='function'&&await startOfflineMode()){scheduleSilentRetry(cfg);return;}
  showDbPaused(cfg);
}

function showDbPaused(cfg){
  s('dbStatusScreen','flex');s('appScreen','none');
  const offline=navigator.onLine===false;
  document.getElementById('dbStatusEmblem').textContent=offline?'📡':'🖥️';
  document.getElementById('dbStatusTitle').textContent=offline?'Keine Internetverbindung':'PC nicht erreichbar';
  document.getElementById('dbStatusText').textContent=offline
    ?'Dein Gerät ist offline. Sobald du wieder online bist, verbindet sich die App automatisch.'
    :'Die Datenbank auf deinem PC antwortet nicht. Ist der PC eingeschaltet und Tailscale auf diesem Gerät aktiv?';
  document.getElementById('dbStatusDetails').classList.add('visible');
  const retryBtn=document.getElementById('dbRetryBtn');
  retryBtn.disabled=false;retryBtn.textContent='Jetzt erneut prüfen';
  document.getElementById('dbStatusHint').textContent=
    'Automatische Prüfung alle 15 Sekunden · zuletzt '+new Date().toLocaleTimeString('de-DE');
  // Nächste Prüfung planen (setTimeout statt setInterval → keine überlappenden Prüfungen)
  scheduleSilentRetry(cfg);
  // Gibt es einen gespeicherten Stand? → Knopf zum Ansehen (nur lesen)
  const offBtn=document.getElementById('dbOfflineBtn');
  if(offBtn&&typeof hasOfflineSnapshot==='function'){
    offBtn.style.display='none';
    hasOfflineSnapshot().then(has=>{offBtn.style.display=has?'':'none';});
  }
}

// Nächste Prüfung planen (setTimeout statt setInterval → keine überlappenden Prüfungen)
function scheduleSilentRetry(cfg){
  dbRetryCfg=cfg;
  clearTimeout(dbRetryTimer);
  dbRetryTimer=setTimeout(()=>connectAndStart(cfg),DB_RETRY_MS);
}

// Knopf auf dem Status-Bildschirm: letzten Stand ohne Datenbank ansehen
async function openOfflineFromStatus(){
  if(!await startOfflineMode())toastError('Kein gespeicherter Stand auf diesem Gerät.');
}

async function retryDbCheck(){
  if(!dbRetryCfg)return;
  clearTimeout(dbRetryTimer);
  const retryBtn=document.getElementById('dbRetryBtn');
  retryBtn.disabled=true;retryBtn.textContent='Prüfe…';
  await connectAndStart(dbRetryCfg);
}

function stopDbRetry(){clearTimeout(dbRetryTimer);dbRetryTimer=null;}

