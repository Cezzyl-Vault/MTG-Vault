// ══════════════════════════════════════════════════════════
//  DECK-ZUORDNUNG  ·  Jedes Exemplar gehört zu höchstens einem Deck
// ══════════════════════════════════════════════════════════
//
//  Besitzt du eine Karte 1×, kann sie nur in einem Deck stecken; bei 2×
//  reicht es für zwei Decks usw. Die Zuordnung wird bei jedem Zeichnen aus
//  Sammlung + Deck-Zeilen berechnet und nicht extra gespeichert. Dadurch
//  stimmt sie auch nach Import, Löschen oder Offline-Abgleich.
//
//  Reihenfolge, in der die Decks ihre Exemplare bekommen:
//    1. Decks, in die du die Karte mit „Hierher holen" geholt hast
//       (deck_cards.claimed_at, das jüngste zuerst)
//    2. sonst das Deck, in dem die Karte zuerst eingetragen wurde
//       (ältestes created_at)
//
//  Ausnahmen: Standardländer werden nicht zugeordnet (besessen = überall da),
//  das Maybeboard belegt keine Karten. Das Sideboard zählt mit.
//
//  Spalte claimed_at: supabase/deck_claim.sql

// Deck-Zeilen ALLER Decks (aktualisiert von loadDeckCards, renderDecks, …)
let allDeckRows=[];

function claimKey(name){return String(name||'').toLowerCase().trim();}

// Berechnet die Zuordnung für alle Karten.
// Rückgabe: Map Kartenname → {owned, basic, decks: Map(deckId → {need, got})}
function buildDeckClaims(){
  // Offenes Deck: die Zeilen im Speicher sind aktueller als der Gesamtstand
  const rows=activeDeckId
    ?allDeckRows.filter(dc=>dc.deck_id!==activeDeckId).concat(currentDeckCards.filter(dc=>dc.deck_id===activeDeckId))
    :allDeckRows;
  const known=new Set(allDecks.map(d=>d.id));
  const owned=buildOwnedNameMap();
  const ownedIndex=buildOwnedIndex();
  const claims=new Map();
  for(const dc of rows){
    if(!known.has(dc.deck_id)||isMaybeCat(dc.category))continue;
    const card=resolveDeckCard(dc,ownedIndex);
    const key=claimKey(card.name);
    if(!claims.has(key))claims.set(key,{owned:owned.get(key)||0,basic:false,decks:new Map()});
    const c=claims.get(key);
    if(d2cIsBasicLand(card.name,dc.type_line||card.type_line))c.basic=true;
    if(!c.decks.has(dc.deck_id))c.decks.set(dc.deck_id,{need:0,got:0,claimed:0,created:Infinity});
    const d=c.decks.get(dc.deck_id);
    d.need+=parseInt(dc.quantity,10)||1;
    d.claimed=Math.max(d.claimed,Date.parse(dc.claimed_at||'')||0);
    d.created=Math.min(d.created,Date.parse(dc.created_at||'')||Infinity);
  }
  for(const c of claims.values()){
    if(c.basic){
      if(c.owned>0)for(const d of c.decks.values())d.got=d.need;
      continue;
    }
    let left=c.owned;
    const order=[...c.decks.entries()].sort(([idA,a],[idB,b])=>
      (b.claimed-a.claimed)
      ||(a.created===b.created?0:a.created<b.created?-1:1)
      ||(idA<idB?-1:1));
    for(const[,d]of order){d.got=Math.min(d.need,left);left-=d.got;}
  }
  return claims;
}

// Stand einer Karte in einem Deck:
//   state   'ok'        alle nötigen Exemplare stecken hier
//           'partial'   nur ein Teil (got von need)
//           'elsewhere' besessen, aber alle Exemplare stecken in anderen Decks
//           'missing'   gar nicht in der Sammlung
//   move    so viele fehlende Exemplare stecken in anderen Decks (umstecken)
//   buy     so viele fehlen wirklich
//   holders andere Decks mit dieser Karte: [{id, name, qty}]
// need=0 heißt: Die Karte steht nur im Maybeboard — dann zählt nur der Besitz.
function deckClaimStatus(claims,deckId,name){
  const c=claims.get(claimKey(name));
  const d=c&&c.decks.get(deckId);
  if(!d){
    const owned=c?c.owned:ownedQtyByName(name);
    return{state:owned>0?'ok':'missing',owned,need:0,got:0,move:0,buy:0,holders:[]};
  }
  const short=d.need-d.got;
  const holders=c.basic?[]:[...c.decks.entries()].filter(([id,x])=>id!==deckId&&x.got>0)
    .map(([id,x])=>({id,name:(allDecks.find(k=>k.id===id)||{}).name||'anderes Deck',qty:x.got}));
  const move=Math.min(short,holders.reduce((s,h)=>s+h.qty,0));
  const state=short<=0?'ok':c.owned<=0?'missing':d.got>0?'partial':'elsewhere';
  return{state,owned:c.owned,need:d.need,got:d.got,move,buy:short-move,holders};
}

// Kurzer Text für das Schild an der Karte ('' = alles da)
function claimBadgeText(st){
  if(st.state==='missing')return'fehlt';
  if(st.state==='partial')return`${st.got} von ${st.need}`;
  if(st.state==='elsewhere')return`in ${st.holders[0].name}${st.holders.length>1?' +'+(st.holders.length-1):''}`;
  return'';
}
// Abdunkeln, wenn kein einziges Exemplar in diesem Deck steckt
function claimRowClass(st){return st.state==='missing'||st.state==='elsewhere'?' dc-not-owned':'';}
function claimHoldersText(st){
  return st.holders.map(h=>`${h.name}${h.qty>1?' ×'+h.qty:''}`).join(', ');
}
// Ausführlicher Text (Tooltip, Kartenfenster)
function claimLongText(st){
  if(st.state==='missing')return'Nicht in deiner Sammlung';
  if(st.state==='ok')return'In deiner Sammlung';
  const parts=[];
  if(st.state==='partial')parts.push(`Nur ${st.got} von ${st.need} in diesem Deck`);
  if(st.move)parts.push(`steckt in: ${claimHoldersText(st)}`);
  if(st.buy)parts.push(`${st.buy}× ${st.buy===1?'fehlt':'fehlen'} in der Sammlung`);
  const t=parts.join(' · ');
  return t.charAt(0).toUpperCase()+t.slice(1);
}

// Wechselt eine Karte vom Maybeboard ins Deck, zählt sie als neu eingetragen.
// Sonst könnte ein alter Maybeboard-Eintrag einem anderen Deck das Exemplar nehmen.
function claimResetPatch(dc,newCategory){
  return dc&&isMaybeCat(dc.category)&&!isMaybeCat(newCategory)
    ?{created_at:new Date().toISOString(),claimed_at:null}
    :{};
}

// „Hierher holen": Karte dem offenen Deck zuordnen. Offline landet die
// Änderung wie jede Deck-Änderung in der Warteliste.
async function claimCardForDeck(name){
  const deckId=activeDeckId;
  if(!deckId)return false;
  const key=claimKey(name);
  const before=deckClaimStatus(buildDeckClaims(),deckId,name);
  const ids=currentDeckCards.filter(dc=>!isMaybeCat(dc.category)&&claimKey(resolveDeckCard(dc).name)===key).map(dc=>dc.id);
  if(!ids.length)return false;
  // Immer jünger als jeder bisherige Zeitpunkt, auch wenn die Uhr eines anderen Geräts vorgeht
  const latest=allDeckRows.reduce((m,dc)=>Math.max(m,Date.parse(dc.claimed_at||'')||0),0);
  const at=new Date(Math.max(Date.now(),latest+1)).toISOString();
  const{error}=await _sb.from('deck_cards').update({claimed_at:at}).in('id',ids);
  if(error){toastError('Zuordnung nicht gespeichert: '+error.message);return false;}
  currentDeckCards=await loadDeckCards(deckId);
  const deck=allDecks.find(d=>d.id===deckId);
  if(deck&&activeDeckId===deckId)renderDeckDetail(deck);
  toastSuccess(`${name} steckt jetzt in diesem Deck`+(before.holders.length?` (vorher: ${before.holders.map(h=>h.name).join(', ')})`:''));
  return true;
}
