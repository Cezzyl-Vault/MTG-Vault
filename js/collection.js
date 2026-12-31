// ══════════════════════════════════════════════════════════
//  COLLECTION  ·  Sammlung-Anzeige (Filter, Grid, Liste, Karten-Modal)
// ══════════════════════════════════════════════════════════
//
//  Karten werden nach Namen gruppiert dargestellt:
//  - Eine "Group" = alle Varianten einer Karte (z.B. 5× Lightning Bolt
//    aus verschiedenen Sets/Zuständen/Sprachen).
//  - In der Übersicht zeigen wir pro Group EINE Kachel/Zeile.
//  - Beim Klick öffnet das Modal die Liste aller Varianten dieser Karte.
//  - "Anzahl" in der Übersicht = Summe der quantity über alle Varianten.

function populateSets(){
  const sel=document.getElementById('filterSet');const cur=sel.value;
  const sets=[...new Map(allCards.map(c=>[c.set_code,c.set_name||c.set_code])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  sel.innerHTML='<option value="">Alle Sets</option>'+sets.map(([code,name])=>`<option value="${code}">${name} (${code})</option>`).join('');
  sel.value=cur;
}

// Aktuell gefilterte Groups (jede Group hat: name, cards[], representative, totalQty, totalValue)
let filteredGroups = [];

// Einzelpreis einer Variante: aktueller Marktpreis (Scryfall), sonst Kaufpreis
function variantPrice(v){
  const now=typeof livePriceOf==='function'?livePriceOf(v):null;
  return now!=null?now:parsePrice(v.purchase_price);
}

// ── Welche Variante erscheint als Bild? ──
//   1. Set-Filter aktiv: nur Varianten aus diesem Set kommen in Frage
//   2. vom Nutzer gewählt („Als Bild zeigen" → cards.is_cover, supabase/card_cover.sql)
//   3. sonst die wertvollste Variante (Einzelpreis), bei Gleichstand die älteste Edition
function pickCover(variants,activeSetFilter){
  const inSet=activeSetFilter?variants.filter(v=>v.set_code===activeSetFilter):[];
  const list=inSet.length?inSet:variants;
  const chosen=list.find(v=>v.is_cover);
  if(chosen||list.length===1)return chosen||list[0];
  return[...list].sort((a,b)=>
    (variantPrice(b)-variantPrice(a))
    ||(setReleasedAt(a.set_code)||'9999').localeCompare(setReleasedAt(b.set_code)||'9999')   // unbekanntes Datum ans Ende
    ||(a.set_code||'').localeCompare(b.set_code||'')
    ||(a.collector_number||'').localeCompare(b.collector_number||'','de',{numeric:true})
  )[0];
}

// „Als Bild zeigen" im Karten-Fenster. Nochmal auf die gewählte Variante
// getippt → Wahl aufheben, dann entscheidet wieder der Wert.
async function toggleCover(cardId,btn){
  const card=allCards.find(c=>c.id===cardId);
  if(!card)return;
  const key=(card.name||'').toLowerCase();
  const on=!card.is_cover;
  const old=allCards.filter(c=>(c.name||'').toLowerCase()===key&&c.is_cover);
  setBusy(btn,true,'…');
  setSyncing('syncing');
  // Erst die alte Wahl aufheben, dann die neue setzen — bricht es dazwischen
  // ab, gilt einfach wieder die Automatik
  let error=null;
  if(old.length){
    ({error}=await _sb.from('cards').update({is_cover:null}).in('id',old.map(c=>c.id)));
    if(!error)old.forEach(c=>{c.is_cover=null;});
  }
  if(!error&&on){
    ({error}=await _sb.from('cards').update({is_cover:true}).eq('id',cardId));
    if(!error)card.is_cover=true;
  }
  setBusy(btn,false);
  if(error){setSyncing('error');toastError('Bildauswahl nicht gespeichert: '+error.message);}
  else{setSyncing('ok');toastSuccess(on?'Diese Variante wird jetzt als Bild gezeigt':'Bild wird wieder automatisch gewählt (wertvollste Variante)');}
  applyFilters();
  if(document.getElementById('cardModal').classList.contains('open'))openCardModal(card.name);
}

// Hilfsfunktion: Gruppiert eine Liste von Karten nach Namen.
// Rückgabe: Array von { name, cards, representative, totalQty, totalValue }
//   - representative: die Variante, deren Bild/Daten in der Übersicht gezeigt wird
//     (Auswahl siehe pickCover)
function buildGroups(cards, activeSetFilter){
  const byName={};
  for(const c of cards){
    const key=(c.name||'').toLowerCase();
    if(!byName[key])byName[key]=[];
    byName[key].push(c);
  }

  const groups=[];
  for(const key in byName){
    const variants=byName[key];

    // Repräsentative Variante wählen
    const representative=pickCover(variants,activeSetFilter);

    const totalQty=variants.reduce((s,v)=>s+(v.quantity||1),0);
    const totalValue=variants.reduce((s,v)=>s+(parsePrice(v.purchase_price)*(v.quantity||1)),0);

    groups.push({
      name:representative.name,
      cards:variants,
      representative,
      totalQty,
      totalValue,
      colorCat:colorCategory(representative)
    });
  }
  // Nach Farb-Kategorie (Reihenfolge wie COLOR_CATS), darin alphabetisch
  return groups.sort((a,b)=>(COLOR_CAT_INDEX[a.colorCat]-COLOR_CAT_INDEX[b.colorCat])||(a.name||'').localeCompare(b.name||'','de'));
}

// ── Farb-Kategorien der Sammlung ──
// Reihenfolge der Abschnitte: die fünf Farben (WUBRG), Mehrfarbig,
// Farblos & Artefakte, Länder. „Ohne Kartendaten" = nicht angereichert
// (kein type_line) — lässt sich über den Banner von Scryfall nachladen.
const COLOR_CATS=[
  {key:'W',label:'Weiß',dot:'mana-w'},
  {key:'U',label:'Blau',dot:'mana-u'},
  {key:'B',label:'Schwarz',dot:'mana-b'},
  {key:'R',label:'Rot',dot:'mana-r'},
  {key:'G',label:'Grün',dot:'mana-g'},
  {key:'M',label:'Mehrfarbig',dot:'color-dot-multi'},
  {key:'C',label:'Farblos & Artefakte',dot:'mana-c'},
  {key:'L',label:'Länder',dot:'color-dot-land'},
  {key:'?',label:'Ohne Kartendaten',dot:'color-dot-unknown'}
];
const COLOR_CAT_INDEX=Object.fromEntries(COLOR_CATS.map((c,i)=>[c.key,i]));

// Kategorie einer Karte:
//  - Land, wenn die (Vorder-)Seite ein Land ist — auch Artefakt-Länder.
//    Modale Doppelkarten mit Land nur auf der Rückseite zählen nach Farbe.
//  - Doppelseitige Karten haben bei Scryfall kein colors-Feld auf oberster
//    Ebene (gespeichert wird dann []); dort ersatzweise color_identity.
//  - 0 Farben → Farblos & Artefakte, 1 → diese Farbe, mehrere → Mehrfarbig.
function colorCategory(c){
  const tl=c.type_line||'';
  if(!tl)return'?';
  if(/\bLand\b/.test(tl.split(' // ')[0]))return'L';
  let cols=Array.isArray(c.colors)?c.colors:[];
  if(!cols.length&&tl.includes(' // ')&&Array.isArray(c.color_identity))cols=c.color_identity;
  if(!cols.length)return'C';
  if(cols.length>1)return'M';
  return COLOR_CAT_INDEX[cols[0]]!=null?cols[0]:'C';
}

// Gruppen → Abschnitte [{cat, groups}] in Kategorie-Reihenfolge (leere fallen weg)
function colorSections(groups){
  const by={};
  for(const g of groups)(by[g.colorCat]=by[g.colorCat]||[]).push(g);
  return COLOR_CATS.filter(c=>by[c.key]).map(cat=>({cat,groups:by[cat.key]}));
}
function colorSectionHead(sec,tag){
  const qty=sec.groups.reduce((s,g)=>s+g.totalQty,0);
  const n=sec.groups.length;
  return`<${tag} class="color-section-head"><span class="color-dot ${sec.cat.dot}"></span>${sec.cat.label}<span class="color-section-count">${n} ${n===1?'Eintrag':'Einträge'} · ${qty} ${qty===1?'Karte':'Karten'}</span></${tag}>`;
}

// ── Sortierung der Sammlung ──
// 'color' (Standard): Abschnitte nach Farbe, darin alphabetisch.
// Alle anderen Modi: eine durchgehende Liste ohne Farb-Überschriften.
// Die Wahl wird pro Gerät im LocalStorage gemerkt.
const COLL_SORT_KEY='mtgvault_coll_sort';
const COLL_SORTS=['color','value','name','newest'];
let collSort='color';
try{const s=localStorage.getItem(COLL_SORT_KEY);if(COLL_SORTS.includes(s))collSort=s;}catch(_){}
{const sel=document.getElementById('collSort');if(sel)sel.value=collSort;}

function setCollSort(mode){
  collSort=COLL_SORTS.includes(mode)?mode:'color';
  try{localStorage.setItem(COLL_SORT_KEY,collSort);}catch(_){}
  applyFilters();
}

// Wert einer Gruppe für die Sortierung: Preis EINER Karte, und zwar der
// wertvollsten Variante. Die Anzahl zählt bewusst nicht mit, sonst stünden
// z.B. 96 Mountains vor einer einzelnen teuren Karte.
// market=true, wenn der Preis ein Marktpreis ist (sonst Kaufpreis).
function groupSortValue(g){
  const best=g.cards.reduce((a,b)=>variantPrice(b)>variantPrice(a)?b:a);
  return{price:variantPrice(best),market:livePriceOf(best)!=null};
}

function sortGroups(groups){
  const byName=(a,b)=>(a.name||'').localeCompare(b.name||'','de');
  if(collSort==='value'){
    for(const g of groups)g.sortValue=groupSortValue(g);
    return groups.sort((a,b)=>(b.sortValue.price-a.sortValue.price)||byName(a,b));
  }
  if(collSort==='name')return groups.sort(byName);
  if(collSort==='newest'){
    const newest=g=>g.cards.reduce((m,v)=>(v.created_at||'')>m?(v.created_at||''):m,'');
    for(const g of groups)g.newestAt=newest(g);
    return groups.sort((a,b)=>b.newestAt.localeCompare(a.newestAt)||byName(a,b));
  }
  return groups;   // 'color': buildGroups hat schon nach Farbe + Name sortiert
}

// ── Volltextsuche ──
// Jedes Wort der Suche muss irgendwo vorkommen: im Namen, Set, Kartentyp
// oder Kartentext. „draw creature" findet also Kreaturen, die Karten ziehen.
function cardSearchHaystack(c){
  return((c.name||'')+'\n'+(c.set_name||'')+'\n'+(c.set_code||'')+'\n'+(c.type_line||'')+'\n'+(c.oracle_text||'')).toLowerCase();
}
function cardMatchesText(c,query){
  const words=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);
  if(!words.length)return true;
  const hay=cardSearchHaystack(c);
  return words.every(w=>hay.includes(w));
}

function applyFilters(){
  const q=document.getElementById('searchInput').value.toLowerCase();
  const rar=document.getElementById('filterRarity').value;
  const foil=document.getElementById('filterFoil').value;
  const set=document.getElementById('filterSet').value;
  const cond=document.getElementById('filterCondition').value;
  const type=document.getElementById('filterType').value;

  // Manawert-Filter: Set aus aktiven Pills (Strings: '0','1','2','3','4','5+')
  const manaActive=new Set();
  document.querySelectorAll('.filter-pill[data-mv].active').forEach(b=>manaActive.add(b.dataset.mv));

  // Farb-Filter: Set aus aktiven Mana-Pills (W,U,B,R,G,C)
  const colorActive=new Set();
  document.querySelectorAll('.mana-pill.active').forEach(b=>colorActive.add(b.dataset.color));

  // Filter werden auf VARIANTEN angewendet:
  // Eine Group bleibt sichtbar, wenn MINDESTENS EINE ihrer Varianten den Filter erfüllt.
  // Erst die Karten filtern, dann gruppieren.
  const matchingCards=allCards.filter(c=>{
    if(q&&!cardMatchesText(c,q))return false;
    if(rar&&c.rarity!==rar)return false;
    if(foil==='foil'&&c.foil!=='foil')return false;
    if(foil==='normal'&&c.foil==='foil')return false;
    if(set&&c.set_code!==set)return false;
    if(cond&&!(c.condition||'').includes(cond.split('_')[0]))return false;

    // Typ-Filter (z.B. "creature" matched type_line = "Creature — Human Wizard")
    if(type){
      const tl=(c.type_line||'').toLowerCase();
      if(!tl.includes(type))return false;
    }

    // Manawert-Filter
    if(manaActive.size){
      if(c.mana_value==null)return false;
      const mv=c.mana_value;
      let hit=false;
      for(const v of manaActive){
        if(v==='5+'){if(mv>=5){hit=true;break;}}
        else if(mv===parseInt(v,10)){hit=true;break;}
      }
      if(!hit)return false;
    }

    // Farb-Filter (Logik: "enthält mindestens diese Farben")
    // Sonderfall Farblos (C): nur erfüllt, wenn die Karte tatsächlich keine Farbe hat
    if(colorActive.size){
      const cardColors=Array.isArray(c.colors)?c.colors:[];
      if(colorActive.has('C')){
        // Farblos-Filter: nur Karten mit colors=[] zählen.
        // (Farblos und andere Farben gleichzeitig sind in der UI gegenseitig ausgeschlossen,
        //  daher reicht hier die simple Prüfung.)
        if(cardColors.length>0)return false;
      }else{
        // Reguläre Farben: alle ausgewählten müssen in der Karte enthalten sein
        for(const col of colorActive){
          if(!cardColors.includes(col))return false;
        }
      }
    }

    return true;
  });

  filteredGroups=sortGroups(buildGroups(matchingCards,set));

  // Stats-Bar: Einträge (= unique Namen), Karten (= Summe), Gesamtwert (in €)
  const totalEntries=filteredGroups.length;
  const totalCards=filteredGroups.reduce((s,g)=>s+g.totalQty,0);
  const totalValue=filteredGroups.reduce((s,g)=>s+g.totalValue,0);

  // Vergleich zur Gesamt-Sammlung (nur anzeigen wenn gefiltert)
  const allGroups=buildGroups(allCards);
  const isFiltered=totalEntries!==allGroups.length||totalCards!==allCards.reduce((s,c)=>s+(c.quantity||1),0);

  document.getElementById('statsBar').innerHTML=
    `<span>${totalEntries} <strong>Einträge</strong></span>`+
    `<span>${totalCards} <strong>Karten</strong></span>`+
    `<span>${totalValue.toFixed(2)} € <strong>Gesamtwert</strong></span>`+
    (isFiltered?`<span style="color:var(--purple)">(von ${allGroups.length} Einträgen)</span>`:'');

  // Indikator am Filter-Toggle: Anzahl aktiver Filter
  updateFilterToggleBadge();

  renderCards();
}

// ── Filter-UI Helpers (aufrufbar aus dem HTML) ──

function toggleManaPill(btn){btn.classList.toggle('active');applyFilters();}
function clearManaPills(){
  document.querySelectorAll('.filter-pill[data-mv].active').forEach(b=>b.classList.remove('active'));
  applyFilters();
}

// Toggle Farb-Pill mit Sonderlogik:
// "Farblos" (C) und reguläre Farben sind gegenseitig ausgeschlossen,
// damit die Filter-Semantik klar bleibt (nicht "weiße Karten ODER farblose").
function toggleColorPill(btn){
  const isColorless=btn.dataset.color==='C';
  btn.classList.toggle('active');
  if(btn.classList.contains('active')){
    document.querySelectorAll('.mana-pill').forEach(o=>{
      if(o===btn)return;
      const otherIsColorless=o.dataset.color==='C';
      if(isColorless!==otherIsColorless)o.classList.remove('active');
    });
  }
  // Hinweis-Text dynamisch: "ist farblos" wenn ◇ aktiv, sonst "enthält mindestens"
  const hint=document.getElementById('colorFilterHint');
  if(hint){
    const colorlessActive=document.querySelector('.mana-pill[data-color="C"]')?.classList.contains('active');
    hint.textContent=colorlessActive?'ist farblos':'enthält mindestens';
  }
  applyFilters();
}
function clearColorPills(){
  document.querySelectorAll('.mana-pill.active').forEach(b=>b.classList.remove('active'));
  const hint=document.getElementById('colorFilterHint');
  if(hint)hint.textContent='enthält mindestens';
  applyFilters();
}

// Mobile: Filter-Bereich ein-/ausklappen
function toggleAdvancedFilters(){
  const adv=document.getElementById('filterAdvanced');
  const btn=document.getElementById('filterToggleBtn');
  adv.classList.toggle('open');
  btn.classList.toggle('open');
}

// Badge am Filter-Button: Anzahl aktiver Filter (für mobile sichtbar)
function updateFilterToggleBadge(){
  let count=0;
  if(document.getElementById('filterRarity').value)count++;
  if(document.getElementById('filterFoil').value)count++;
  if(document.getElementById('filterSet').value)count++;
  if(document.getElementById('filterCondition').value)count++;
  if(document.getElementById('filterType').value)count++;
  count+=document.querySelectorAll('.filter-pill[data-mv].active').length>0?1:0;
  count+=document.querySelectorAll('.mana-pill.active').length>0?1:0;
  const btn=document.getElementById('filterToggleBtn');
  if(!btn)return;
  btn.classList.toggle('has-active',count>0);
  btn.dataset.count=count||'';
}

function renderCards(){
  const container=document.getElementById('cardContainer');
  if(!filteredGroups.length){container.innerHTML='<div style="text-align:center;padding:4rem;color:var(--text2)">Keine Karten gefunden.</div>';return;}
  // Sortierung „Farbe": Abschnitte nach Farbe (siehe colorCategory), darin alphabetisch.
  // Andere Sortierungen: ein einziger Abschnitt ohne Überschrift, damit die
  // Reihenfolge (z.B. teuerste zuerst) über alle Farben hinweg gilt.
  const sections=collSort==='color'?colorSections(filteredGroups):[{cat:null,groups:filteredGroups}];
  const head=(sec,tag)=>sec.cat?colorSectionHead(sec,tag):'';
  if(viewMode==='grid'){
    container.innerHTML=sections.map(sec=>`<section class="color-section">${head(sec,'h3')}<div class="card-grid">${sec.groups.map(g=>gridHTML(g)).join('')}</div></section>`).join('');
    container.querySelectorAll('[data-src]').forEach(el=>{
      const img=new Image();
      img.onload=()=>{el.src=el.dataset.src;el.removeAttribute('data-src');};
      img.src=el.dataset.src;
    });
  }else{
    container.innerHTML='<div class="card-list"><div class="list-header"><span>NAME</span><span>SET</span><span>SELTENHEIT</span><span>VARIANTEN</span><span>FOIL</span><span>QTY</span><span>'+(collSort==='value'?'WERT/STK.':'WERT')+'</span><span>SPRACHE</span><span></span></div>'+sections.map(sec=>head(sec,'div')+sec.groups.map(g=>listHTML(g)).join('')).join('')+'</div>';
  }
}


// ── HTML-Templates: jetzt für eine GROUP statt für eine einzelne Karte ──
function gridHTML(g){
  const c=g.representative;
  const img=iUrl(c);const r=rc(c.rarity);
  // Badges: zeigen zusammengefasste Eigenschaften der Group
  const hasFoil=g.cards.some(v=>v.foil==='foil');
  const hasMisprint=g.cards.some(v=>v.misprint);
  const hasAltered=g.cards.some(v=>v.altered);
  const badges=[
    hasFoil?'<span class="badge badge-foil">✦ FOIL</span>':'',
    hasMisprint?'<span class="badge badge-misprint">⚠ MISPRINT</span>':'',
    hasAltered?'<span class="badge badge-altered">✎ ALTERED</span>':''
  ].filter(Boolean).join('');
  return`<div class="card-item" onclick="openCardModal('${escJs(g.name)}')">
    <div class="img-wrap">
      ${img?`<img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" data-src="${img}" alt="${esc(c.name)}">`:`<div class="img-placeholder">🃏<span>${esc(c.name)}</span></div>`}
      ${g.totalQty>1?`<span class="qty-badge">×${g.totalQty}</span>`:''}
    </div>
    <div class="rarity-bar ${r}"></div>
    <div class="card-meta">
      <div class="card-name" title="${esc(c.name)}">${esc(c.name)}</div>
      <div class="card-sub"><span>${esc(c.set_code)}${g.cards.length>1?` <em style="color:var(--text3);font-style:normal">+${g.cards.length-1}</em>`:''}</span><div style="display:flex;gap:3px;flex-wrap:wrap">${badges}</div></div>
      ${sortValueHTML(g)}
    </div>
  </div>`;
}

// Wert-Hinweis für die Sortierung „Wert": Preis pro Karte, Marktpreis in Gold,
// sonst Kaufpreis in Grau mit Hinweis im Tooltip. Leer bei anderen Sortierungen.
function sortValueHTML(g){
  if(collSort!=='value'||!g.sortValue||!(g.sortValue.price>0))return'';
  const v=g.sortValue;
  const tip=(v.market?'Aktueller Marktpreis (Scryfall) pro Karte':'Kaufpreis pro Karte – kein Marktpreis von Scryfall')
    +(g.cards.length>1?', wertvollste Variante':'');
  return`<span class="card-value${v.market?'':' paid'}" title="${tip}">${v.price.toFixed(2)} €</span>`;
}

function listHTML(g){
  const c=g.representative;
  const r=rc(c.rarity);
  // Bei Sortierung „Wert" zeigt die Spalte den Wert, nach dem sortiert wird
  const price=g.sortValue&&collSort==='value'?sortValueHTML(g)||'–':g.totalValue>0?`${g.totalValue.toFixed(2)} ${c.currency||'€'}`:'–';
  // Bei Liste: Varianten-Spalte zeigt die Anzahl unterschiedlicher Versionen
  const variantsLabel=g.cards.length>1?`<strong>${g.cards.length}</strong> Varianten`:'1 Variante';
  const hasFoil=g.cards.some(v=>v.foil==='foil');
  // Sprachen kompakt zusammenfassen
  const languages=[...new Set(g.cards.map(v=>v.language).filter(Boolean))];
  const langLabel=languages.length===0?'–':languages.length===1?languages[0]:languages.length+' Sprachen';
  return`<div class="list-row" onclick="openCardModal('${escJs(g.name)}')">
    <span class="name-col"><span class="rarity-dot ${r}" style="margin-right:5px"></span>${esc(c.name)}</span>
    <span class="col">${esc(c.set_name||c.set_code)}${g.cards.length>1?' …':''}</span>
    <span class="col" style="text-transform:capitalize">${esc(c.rarity)}</span>
    <span class="col">${variantsLabel}</span>
    <span class="col">${hasFoil?'✦':'–'}</span>
    <span class="col">×${g.totalQty}</span>
    <span class="col">${price}</span>
    <span class="col">${esc(langLabel)}</span>
    <div class="list-actions" onclick="event.stopPropagation()">
      <button class="icon-btn" onclick="openCardModal('${escJs(g.name)}')">👁</button>
    </div>
  </div>`;
}

// ══════════════════════════════════════════════════════════
//  CARD MODAL  ·  Zeigt jetzt ALLE Varianten einer Karte
// ══════════════════════════════════════════════════════════
//
//  Das Modal nimmt jetzt einen NAMEN entgegen (nicht mehr eine ID).
//  Es zeigt links die repräsentative Karte (siehe pickCover)
//  und rechts eine Liste aller Varianten mit
//  ihren individuellen Eigenschaften (Set, Zustand, Foil, Sprache, Preis).
//  Bearbeiten und Löschen geht jetzt PRO Variante.
function openCardModal(name){
  const variants=allCards.filter(c=>(c.name||'').toLowerCase()===(name||'').toLowerCase());
  if(!variants.length)return;

  // Repräsentative Variante: berücksichtigt aktuell aktiven Set-Filter
  const activeSet=document.getElementById('filterSet').value;
  const representative=pickCover(variants,activeSet);

  editingCardId=representative.id;
  const c=representative;
  const img=iUrl(c);
  const totalQty=variants.reduce((s,v)=>s+(v.quantity||1),0);
  const totalValue=variants.reduce((s,v)=>s+(parsePrice(v.purchase_price)*(v.quantity||1)),0);

  // Tabelle aller Varianten — auch bei nur 1 Variante zeigen wir die Tabelle,
  // damit Bearbeiten und Löschen direkt zugänglich sind ohne Umweg über das
  // Detail-Grid. Aktionen pro Zeile: [+ Deck] (falls Decks da) [✎] [🗑]
  // Aktueller Marktwert (Scryfall, price-tracking.js) — nur Varianten mit bekanntem Preis
  const hasLive=typeof livePriceOf==='function';
  const priced=hasLive?variants.filter(v=>livePriceOf(v)!=null):[];
  const totalNow=priced.reduce((s,v)=>s+livePriceOf(v)*(v.quantity||1),0);
  const paidOfPriced=priced.reduce((s,v)=>s+parsePrice(v.purchase_price)*(v.quantity||1),0);
  const totalDelta=priced.length&&priced.every(v=>parsePrice(v.purchase_price)>0)?priceDelta(totalNow,paidOfPriced):null;

  const rows=variants.map(v=>{
    const vPrice=v.purchase_price?`${parsePrice(v.purchase_price).toFixed(2)} ${v.currency||'€'}`:'–';
    const now=hasLive?livePriceOf(v):null;
    const delta=now!=null?priceDelta(now,parsePrice(v.purchase_price)):null;
    const nowHtml=now!=null
      ?`<span class="variant-now" title="Aktueller Marktpreis (Scryfall)">jetzt ${now.toFixed(2)} €${delta?` <span class="price-delta ${delta.cls}">${delta.text}</span>`:''}</span>`
      :'';
    let actionButtons='';
    // Bildauswahl nur bei mehreren Varianten; offline ist die Sammlung nur lesbar
    if(variants.length>1&&!(typeof offlineMode!=='undefined'&&offlineMode)){
      actionButtons+=`<button class="icon-btn cover-btn${v.is_cover?' active':''}" onclick="event.stopPropagation();toggleCover('${v.id}',this)" title="${v.is_cover?'Auswahl aufheben – dann erscheint wieder die wertvollste Variante':'Diese Variante in der Sammlung als Bild zeigen'}">${v.is_cover?'✓ Bild gewählt':'🖼 Als Bild'}</button>`;
    }
    if(allDecks.length>0){
      actionButtons+=`<button class="icon-btn deck-add-btn" onclick="event.stopPropagation();openAddVariantToDeckModal('${v.id}')" title="Diese Variante zu einem Deck hinzufügen">+ Deck</button>`;
    }
    actionButtons+=`
      <button class="icon-btn" onclick="event.stopPropagation();openVariantEdit('${v.id}')" title="Variante in Sammlung bearbeiten">✎</button>
      <button class="icon-btn danger" onclick="event.stopPropagation();deleteCard('${v.id}')" title="Variante aus Sammlung löschen">🗑</button>
    `;

    return`<div class="variant-row${variants.length>1&&v.id===c.id?' is-shown':''}">
      <div class="variant-info">
        <div class="variant-set">
          <strong>${esc(v.set_name||v.set_code)}</strong>
          <span class="variant-meta">${esc(v.set_code)}${v.collector_number?' #'+esc(v.collector_number):''}${v.foil==='foil'?' · ✦ Foil':''}${v.language?' · '+esc(v.language):''}</span>
        </div>
        <div class="variant-stats">
          <span class="condition-badge ${cc(v.condition)}">${cl(v.condition)}</span>
          <span class="variant-qty">×${v.quantity}</span>
          <span class="variant-price" title="Kaufpreis">${vPrice}</span>
          ${nowHtml}
        </div>
      </div>
      <div class="variant-actions">${actionButtons}</div>
    </div>`;
  }).join('');

  const summaryHTML=`<div class="variants-summary">
      <span><strong>${variants.length}</strong> ${variants.length===1?'Variante':'Varianten'}</span>
      <span><strong>${totalQty}</strong> Karten gesamt</span>
      ${totalValue>0?`<span><strong>${totalValue.toFixed(2)} €</strong> Kaufwert</span>`:''}
      ${priced.length?`<span><strong>${totalNow.toFixed(2)} €</strong> Marktwert${totalDelta?` <span class="price-delta ${totalDelta.cls}">${totalDelta.text}</span>`:''}</span>`:''}
    </div>`;

  const variantsBlock=`
    ${summaryHTML}
    <div class="variants-list">${rows}</div>`;

  document.getElementById('modalInner').innerHTML=`
    <div class="modal-img-side">
      ${img?`<img src="${img}" alt="${esc(c.name)}">`:`<div class="modal-img-placeholder">🃏</div>`}
      ${c.scryfall_id?`<a href="https://scryfall.com/card/${(c.set_code||'').toLowerCase()}/${c.collector_number}" target="_blank" style="font-size:0.72rem;color:var(--teal);text-decoration:none;margin-top:0.5rem">🔗 Scryfall</a>`:''}
    </div>
    <div class="modal-detail">
      <div class="modal-title">${esc(c.name)}</div>
      <div class="modal-set">${esc(c.set_name||c.set_code)}${c.collector_number?' #'+esc(c.collector_number):''}${variants.length>1?(c.is_cover?' (von dir gewählt)':' (wertvollste Variante)'):''}</div>
      ${variantsBlock}

      ${allDecks.length>0?`<div class="deck-usage" id="cardDeckUsage" data-name="${esc(c.name)}">
        <div class="deck-usage-title">IN DECKS</div>
        <div class="deck-usage-empty">Wird geladen…</div>
      </div>`:''}

      ${allDecks.length>0?`
      <div class="add-to-deck-hint">
        <span style="font-size:0.78rem;color:var(--text3);font-style:italic">Klicke <strong>+ Deck</strong> in der Variantentabelle, um eine Variante zu einem Deck hinzuzufügen.</span>
      </div>`:'<div style="font-size:0.85rem;color:var(--text3);font-style:italic;margin-bottom:0.75rem">Erstelle zuerst ein Deck im Decks-Reiter.</div>'}

      ${variants.length===1?`
      <details style="margin-top:0.75rem">
        <summary style="font-family:'Cinzel',serif;font-size:0.68rem;letter-spacing:0.1em;color:var(--text3);cursor:pointer;margin-bottom:0.75rem;outline:none">✎ BEARBEITEN</summary>
        <div class="edit-form">
          <div><label>NAME</label><input id="e_name" value="${esc(c.name)}"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem">
            <div><label>ANZAHL</label><input id="e_qty" type="number" min="1" value="${c.quantity}"></div>
            <div><label>KAUFPREIS</label><input id="e_price" value="${esc(c.purchase_price||'')}"></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem">
            <div><label>ZUSTAND</label><select id="e_cond">${['near_mint','lightly_played','moderately_played','heavily_played','damaged'].map(v=>`<option value="${v}"${c.condition===v?' selected':''}>${v.replace(/_/g,' ')}</option>`).join('')}</select></div>
            <div><label>FOIL</label><select id="e_foil"><option value="normal"${c.foil!=='foil'?' selected':''}>Normal</option><option value="foil"${c.foil==='foil'?' selected':''}>Foil</option></select></div>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" onclick="saveCardEdit()">Speichern</button>
            <button class="btn btn-danger" onclick="deleteCard('${c.id}')">Löschen</button>
          </div>
        </div>
      </details>`:''}
    </div>`;
  document.getElementById('cardModal').classList.add('open');
  if(allDecks.length>0)renderCardDeckUsage(c.name,totalQty,c.type_line);
}

// ── In welchen Decks steckt die Karte? ──
// Zählt alle Deck-Einträge mit gleichem Namen (doppelseitige Karten auch nur
// über die Vorderseite) und warnt, wenn die Decks zusammen mehr Exemplare
// brauchen, als du besitzt — dann kannst du sie nicht gleichzeitig spielen.
// Basic Lands sind davon ausgenommen. Sideboard zählt mit, das Maybeboard
// wird nur als Hinweis gezeigt (gehört nicht zum Deck).
async function renderCardDeckUsage(name,ownedQty,typeLine){
  const box=document.getElementById('cardDeckUsage');
  if(!box)return;
  const{data:rows,error}=await fetchAllRows('deck_cards');
  // Fenster inzwischen geschlossen oder andere Karte geöffnet?
  const cur=document.getElementById('cardDeckUsage');
  if(!cur||cur.dataset.name!==name)return;
  const body=cur.querySelector('.deck-usage-empty');
  if(error){body.textContent='Decks konnten nicht geladen werden.';return;}
  allDeckRows=rows||[];
  const claims=buildDeckClaims();   // welches Deck bekommt wie viele Exemplare?

  const front=s=>(s||'').toLowerCase().trim().split(' // ')[0];
  const key=front(name);
  const perDeck=new Map();   // deck_id → {qty, maybeQty, cats:Set}
  for(const dc of rows||[]){
    if(front(dc.card_name)!==key)continue;
    if(!perDeck.has(dc.deck_id))perDeck.set(dc.deck_id,{qty:0,maybeQty:0,cats:new Set()});
    const u=perDeck.get(dc.deck_id);
    // Maybeboard zählt nicht zum Bedarf, wird aber angezeigt
    if(isMaybeCat(dc.category)){u.maybeQty+=dc.quantity||1;continue;}
    u.qty+=dc.quantity||1;
    if(dc.category)u.cats.add(dc.category);
  }
  if(!perDeck.size){body.textContent='In keinem Deck.';return;}

  const used=[...perDeck.entries()]
    .map(([id,u])=>({deck:allDecks.find(d=>d.id===id),...u}))
    .filter(u=>u.deck)
    .sort((a,b)=>a.deck.name.localeCompare(b.deck.name));
  const totalUsed=used.reduce((s,u)=>s+u.qty,0);
  const isBasic=d2cIsBasicLand(name,typeLine);
  // Hinweis pro Deck: steckt die Karte dort wirklich drin?
  const claimTag=u=>{
    if(isBasic||!u.qty)return'';
    const st=deckClaimStatus(claims,u.deck.id,name);
    if(!st.need)return'';
    return st.got>=st.need?'<span class="deck-usage-claim ok">✓ steckt hier</span>'
      :`<span class="deck-usage-claim">${st.got?`${st.got} von ${st.need}`:'fehlt hier'}</span>`;
  };
  const rowsHtml=used.map(u=>`<div class="deck-usage-row" onclick="openDeckFromCardModal('${u.deck.id}')" title="Deck öffnen">
      <span><span class="deck-usage-name">${esc(u.deck.name)}</span>${u.cats.size?`<span class="deck-usage-cat">${esc([...u.cats].join(', '))}</span>`:''}${u.maybeQty?`<span class="deck-usage-cat">(Maybeboard${u.maybeQty>1?' ×'+u.maybeQty:''})</span>`:''}</span>
      <span class="deck-usage-qty">${claimTag(u)}${u.qty?'×'+u.qty:'–'}</span>
    </div>`).join('');
  const warn=(!isBasic&&totalUsed>ownedQty)
    ?`<div class="deck-usage-warn">⚠ Du besitzt ${ownedQty}×, die Decks brauchen zusammen ${totalUsed}×. Um alle gleichzeitig zu spielen, fehlen dir ${totalUsed-ownedQty}.</div>`
    :'';
  cur.innerHTML=`<div class="deck-usage-title">IN ${used.length} DECK${used.length===1?'':'S'}</div>${rowsHtml}${warn}`;
}

function openDeckFromCardModal(deckId){
  closeModal('cardModal');
  switchView('decks');
  openDeckDetail(deckId);
}

// Bearbeiten einer einzelnen Variante (über Bleistift-Symbol in Variantentabelle).
// Schließt das aktuelle Modal und öffnet ein dediziertes Bearbeiten-Modal für diese Variante.
function openVariantEdit(cardId){
  const v=allCards.find(c=>c.id===cardId);
  if(!v)return;
  editingCardId=cardId;
  const img=iUrl(v);
  document.getElementById('modalInner').innerHTML=`
    <div class="modal-img-side">
      ${img?`<img src="${img}" alt="${esc(v.name)}">`:`<div class="modal-img-placeholder">🃏</div>`}
    </div>
    <div class="modal-detail">
      <div class="modal-title">${esc(v.name)} <span style="font-size:0.7rem;color:var(--text3);font-weight:400">(Variante bearbeiten)</span></div>
      <div class="modal-set">${esc(v.set_name||v.set_code)} · ${esc(v.set_code)}${v.collector_number?' #'+esc(v.collector_number):''}</div>
      <div class="edit-form">
        <div><label>NAME</label><input id="e_name" value="${esc(v.name)}"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem">
          <div><label>ANZAHL</label><input id="e_qty" type="number" min="1" value="${v.quantity}"></div>
          <div><label>KAUFPREIS</label><input id="e_price" value="${esc(v.purchase_price||'')}"></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem">
          <div><label>ZUSTAND</label><select id="e_cond">${['near_mint','lightly_played','moderately_played','heavily_played','damaged'].map(x=>`<option value="${x}"${v.condition===x?' selected':''}>${x.replace(/_/g,' ')}</option>`).join('')}</select></div>
          <div><label>FOIL</label><select id="e_foil"><option value="normal"${v.foil!=='foil'?' selected':''}>Normal</option><option value="foil"${v.foil==='foil'?' selected':''}>Foil</option></select></div>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" onclick="saveCardEdit()">Speichern</button>
          <button class="btn" onclick="openCardModal('${escJs(v.name)}')">Zurück</button>
          <button class="btn btn-danger" onclick="deleteCard('${v.id}')">Löschen</button>
        </div>
      </div>
    </div>`;
}

// ── VARIANTE ZU DECK HINZUFÜGEN ──
//
// Wird vom "+ Deck"-Button in der Variantentabelle aufgerufen. Speichert die
// gewünschte Variant-ID, befüllt das Modal mit Defaults und öffnet's.
let pendingAddVariantId = null;

function openAddVariantToDeckModal(variantId){
  if(!allDecks.length){toastError('Erstelle zuerst ein Deck im Decks-Reiter.');return;}
  const v=allCards.find(c=>c.id===variantId);
  if(!v){toastError('Variante nicht gefunden.');return;}
  pendingAddVariantId=variantId;

  // Subject: zeigt eindeutig welche Variante hinzugefügt wird
  document.getElementById('addVariantSubject').innerHTML=
    `<strong>${esc(v.name||'Karte')}</strong><br>
     <span style="color:var(--text2);font-size:0.85rem">${esc(v.set_name||v.set_code)}${v.collector_number?' #'+esc(v.collector_number):''}${v.foil==='foil'?' · ✦ Foil':''}${v.language?' · '+esc(v.language):''}</span>`;

  // Deck-Dropdown füllen — wenn ein aktives Deck offen ist, das vorauswählen
  const decksHtml=allDecks.map(d=>
    `<option value="${d.id}"${d.id===activeDeckId?' selected':''}>${esc(d.name)}</option>`
  ).join('');
  document.getElementById('addVariantDeckSelect').innerHTML=decksHtml;

  // Kategorie und Anzahl resetten
  document.getElementById('addVariantCategory').value='';
  document.getElementById('addVariantQty').value=1;

  document.getElementById('addVariantToDeckModal').classList.add('open');
  setTimeout(()=>document.getElementById('addVariantQty').focus(),50);
}

async function confirmAddVariantToDeck(){
  if(!pendingAddVariantId){closeModal('addVariantToDeckModal');return;}
  const deckId=document.getElementById('addVariantDeckSelect').value;
  const category=(document.getElementById('addVariantCategory').value||'').trim()||null;
  const qty=parseInt(document.getElementById('addVariantQty').value,10)||1;
  if(!deckId){toastError('Kein Deck ausgewählt.');return;}
  if(qty<1||qty>99){toastError('Anzahl muss zwischen 1 und 99 liegen.');return;}

  const v=allCards.find(c=>c.id===pendingAddVariantId);
  if(!v){toastError('Variante nicht gefunden.');return;}
  // Deck-Zeile bekommt die Kartendaten selbst (kein card_id-Verweis) —
  // so bleibt sie im Deck, auch wenn die Variante später aus der Sammlung fliegt
  const result=await addToDeckDenorm(deckId,deckCardFieldsFromCard(v),category,qty);
  if(!result){toastError('Hinzufügen fehlgeschlagen.');return;}

  const deck=allDecks.find(d=>d.id===deckId);
  closeModal('addVariantToDeckModal');
  toastSuccess(`${qty}× "${v?.name||'Karte'}" zu "${deck?.name||'Deck'}" hinzugefügt`);

  // Wenn das Deck, zu dem hinzugefügt wurde, gerade offen ist, neu laden
  // damit die Anzahl-Pille und Validierung sich aktualisieren
  if(activeDeckId===deckId&&typeof loadDeckCards==='function'){
    currentDeckCards=await loadDeckCards(activeDeckId);
    if(typeof renderDeckDetail==='function'&&deck)renderDeckDetail(deck);
  }
  pendingAddVariantId=null;

  // Wenn das Karten-Modal noch offen ist, neu rendern
  if(document.getElementById('cardModal').classList.contains('open')&&v){
    openCardModal(v.name);
  }
}

async function saveCardEdit(){
  if(!editingCardId)return;
  const idx=allCards.findIndex(c=>c.id===editingCardId);if(idx===-1)return;
  const updated={...allCards[idx],name:document.getElementById('e_name').value.trim(),quantity:parseInt(document.getElementById('e_qty').value)||1,purchase_price:normalizePrice(document.getElementById('e_price').value),condition:document.getElementById('e_cond').value,foil:document.getElementById('e_foil').value};
  // Speichern-Button im Modal in Lade-Zustand versetzen
  const btn=document.querySelector('#cardModal .btn-primary');
  setBusy(btn,true,'Speichert…');
  const ok=await updateCard(updated);
  setBusy(btn,false);
  if(ok){allCards[idx]=updated;closeModal('cardModal');renderAll();toastSuccess('Karte gespeichert');}
}

async function deleteCard(id){
  const card=allCards.find(c=>c.id===id);
  const name=card?.name||'diese Karte';
  if(!await confirmAction(`Diese Variante von "${name}" wirklich aus deiner Sammlung löschen?`,{
    title:'VARIANTE LÖSCHEN',
    confirmLabel:'Löschen',
    danger:true
  }))return;
  if(await deleteCardDB(id)){allCards=allCards.filter(c=>c.id!==id);closeModal('cardModal');renderAll();toastSuccess('Variante gelöscht');}
}
