'use strict';
{
// ===== Verbindung (öffentlicher Schlüssel, nur für die PIN-Funktionen freigegeben) =====
const SUPA_URL = 'https://lnllrqodvjbbrvczhlra.supabase.co';
const SUPA_KEY = 'sb_publishable_yHZ6K9yz_FqkXv7yppRrdA_Zge7X1rK';
const TZ = 'Europe/Berlin';
const SPERRE_MIN = 3; // automatische Bildschirmsperre bei Untätigkeit

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const zeit = d => new Date(d).toLocaleTimeString('de-DE', {timeZone:TZ, hour:'2-digit', minute:'2-digit'});
const tag = d => new Date(d).toLocaleDateString('de-DE', {timeZone:TZ, weekday:'short', day:'2-digit', month:'2-digit'});
const euro = v => (Number(v) || 0).toLocaleString('de-DE', {style:'currency', currency:'EUR'});
const hm = min => { if (min == null) return '–'; const h = Math.floor(min/60), m = Math.round(min%60); return h + ':' + String(m).padStart(2,'0') + ' h'; };
const hmv = min => (min > 0 ? '+' : min < 0 ? '−' : '') + hm(Math.abs(min));
const FEHLER = {LOHN_FRUEH:'Festschreiben geht erst ab dem 16. des Monats.', LOHN_FEST:'Dieser oder ein späterer Monat ist schon festgeschrieben.', LOHN_GEHEN:'Bei einer Schicht fehlt „Gehen“. Bitte zuerst oben korrigieren.', LOHN_LEER:'Für diesen Monat gibt es nichts abzurechnen.', PIN_FALSCH:'PIN falsch – bitte nochmal.', GESPERRT:'Zu viele Fehlversuche. Bitte 15 Minuten warten.', KEINE_SCHICHT:'Keine offene Schicht gefunden.', NOTIZ_FEHLT:'Bitte eine Begründung eingeben.', ZEIT_UNGUELTIG:'Gehen muss nach Kommen liegen.', PIN_FORMAT:'Die PIN muss genau 6 Ziffern haben.', PIN_EINFACH:'Diese PIN ist zu leicht zu erraten. Bitte eine andere nehmen.', PIN_UNGLEICH:'Die beiden PINs sind nicht gleich.', GERAET:'Dieses Gerät ist nicht mehr freigeschaltet.', GERAET_NAME:'Bitte einen Namen für das Gerät eingeben.', EIGENES_GERAET:'Das Gerät, das du gerade benutzt, kannst du nicht sperren.', EINGABE_TAG:'Bitte Tag und Stunden prüfen.', VOR_EINTRITT:'Der Tag liegt vor dem Arbeitsbeginn laut Vertrag.', ZUSATZ_TEXT:'Bitte kurz beschreiben, was du gereinigt hast.', ZUSATZ_VOLL:'Mehr als 30 Einträge je Schicht gehen nicht.', TAG_BELEGT:'Für diesen Tag ist schon etwas eingetragen.', PIN_VERGEBEN:'Diese PIN ist schon vergeben.', PIN_FEHLT:'Für eine neue Kraft bitte eine PIN eingeben.', EINGABE:'Bitte einen Namen eingeben.', MONAT_LAEUFT:'Der Monat läuft noch – abschließen geht erst ab dem 1. des Folgemonats.', SCHON_ZU:'Der Monat ist schon abgeschlossen.', GEHEN_FEHLT:'Bei mindestens einer Schicht fehlt „Gehen“. Bitte erst korrigieren.', NICHT_ZU:'Der Monat ist nicht abgeschlossen.', MONAT_ZU:'Der Monat ist abgeschlossen. Zum Korrigieren erst den Abschluss aufheben.'};

const SPEICHER = 'reinigung_geraet';
let geraet = ''; try { geraet = localStorage.getItem(SPEICHER) || ''; } catch {}
const TAGNAME = {Mi:'Mittwoch', Sa:'Samstag'}, ARTNAME = {krank:'Krank', urlaub:'Urlaub', feiertag:'Feiertag'};
const datumDe = (iso, opt) => new Date(iso + 'T12:00:00').toLocaleDateString('de-DE', opt || {weekday:'short', day:'2-digit', month:'2-digit', year:'numeric'});
let pin = '', eingabe = '', daten = null, problemId = null, problemGrund = '', adminDaten = null, korrId = null, uhrStart = null;

async function rpc(fn, args) {
  try {
    args = {p_geraet: geraet, ...args};
    if (fn === 'reinigung_geraet_freischalten') delete args.p_geraet;
    const h = {'Content-Type':'application/json', apikey: SUPA_KEY};
    if (SUPA_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SUPA_KEY;
    const r = await fetch(SUPA_URL + '/rest/v1/rpc/' + fn, {method:'POST', headers:h, body:JSON.stringify(args)});
    $('offline').style.display = 'none';
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.fehler === 'GERAET') { geraet = ''; try { localStorage.removeItem(SPEICHER); } catch {} }
    return j;
  } catch (e) {
    $('offline').style.display = 'block';
    throw e;
  }
}

function zeige(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  document.querySelectorAll('.dlg').forEach(d => d.classList.remove('on'));
  window.scrollTo(0, 0);
}

// ===== Uhr =====
function tick() {
  const n = new Date();
  $('uhr').textContent = zeit(n);
  $('datum').textContent = n.toLocaleDateString('de-DE', {timeZone:TZ, weekday:'long', day:'numeric', month:'long', year:'numeric'});
  if (uhrStart) $('listeZeit').textContent = 'seit ' + zeit(uhrStart) + ' Uhr · ' + hm((n - new Date(uhrStart)) / 60000);
}
setInterval(tick, 1000); tick();

// ===== PIN-Feld =====
const maxLen = () => 6;
function punkte() {
  const n = Math.max(4, eingabe.length);
  $('punkte').innerHTML = Array.from({length:n}, (_, i) => '<i class="' + (i < eingabe.length ? 'voll' : '') + '"></i>').join('');
}
$('tasten').innerHTML = ['1','2','3','4','5','6','7','8','9','⌫','0','OK']
  .map(t => '<button data-taste="' + t + '"' + (t==='OK' ? ' class="ok"' : '') + ' aria-label="' + (t==='⌫' ? 'Löschen' : t) + '">' + t + '</button>').join('');
$('tasten').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const t = b.dataset.taste; $('pinMeldung').textContent = '';
  if (t === '⌫') eingabe = eingabe.slice(0, -1);
  else if (t === 'OK') return anmelden();
  else if (eingabe.length < maxLen()) eingabe += t;
  punkte();
});
document.addEventListener('keydown', e => {
  if (!$('pin').classList.contains('on')) return;
  if (/^[0-9]$/.test(e.key) && eingabe.length < maxLen()) eingabe += e.key;
  else if (e.key === 'Backspace') eingabe = eingabe.slice(0, -1);
  else if (e.key === 'Enter') return anmelden();
  punkte();
});

async function anmelden() {
  if (eingabe.length < 4) { $('pinMeldung').textContent = 'Bitte die PIN eingeben.'; return; }
  const p = eingabe; eingabe = ''; punkte();
  let r; try { r = await rpc('reinigung_anmelden', {p_pin: p}); } catch { $('pinMeldung').textContent = 'Keine Verbindung.'; return; }
  if (r.fehler) { if (r.fehler === 'GERAET') return start(); $('pinMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
  pin = p; daten = r;
  if (r.rolle === 'admin' || r.rolle === 'buchhaltung') { $('monat').value = '0'; return adminLaden(); }
  if (!r.schicht) {
    $('kommenHallo').textContent = 'Hallo ' + r.name + '!';
    $('kommenText').textContent = 'Welche Schicht machst du heute? Die Uhrzeit wird automatisch gespeichert.';
    $('vergessen').textContent = r.gehen_vergessen ? 'Bei deiner Schicht am ' + tag(r.gehen_vergessen) + ' fehlt „Gehen“. Bitte sag Oli, wann du fertig warst.' : '';
    const andere = r.tag === 'Mi' ? 'Sa' : 'Mi', heute = new Date().toLocaleDateString('de-DE', {timeZone:TZ, weekday:'long'});
    const vertretung = heute === TAGNAME[andere]; // Tag der Kollegin: Vertretung steht vorn
    const k1 = '<button class="knopf gross' + (vertretung ? ' hell' : '') + '" data-akt="kommen" data-art="' + r.tag + '">Kommen<small>Meine Schicht (' + TAGNAME[r.tag] + ')</small></button>';
    const k2 = '<button class="knopf gross' + (vertretung ? '' : ' hell') + '" data-akt="kommen" data-art="' + andere + '">Kommen<small>Vertretung (' + TAGNAME[andere] + 's-Schicht)</small></button>';
    $('wahl').innerHTML = vertretung ? k2 + k1 : k1 + k2;
    zeige('kommen');
  } else liste();
}

function sperren() { $('zusatzText').value = ''; $('zusatzMeldung').textContent = ''; $('arbListe').innerHTML = ''; pin = ''; daten = null; adminDaten = null; uhrStart = null; eingabe = ''; punkte(); zeige('pin'); }

// ===== Checkliste =====
function liste() {
  uhrStart = daten.schicht.kommen;
  $('listeName').textContent = daten.name + ' · ' + TAGNAME[daten.schicht.art] + (daten.schicht.art !== daten.tag ? ' (Vertretung)' : '');
  tick(); zeichneListe(); zeichneZusatz(); zeige('liste');
}
function zeichneListe() {
  const a = daten.aufgaben || [];
  const fertig = a.filter(x => x.status).length;
  $('fortZahl').textContent = fertig + ' von ' + a.length + ' abgehakt';
  $('fortBalken').style.width = (a.length ? fertig / a.length * 100 : 0) + '%';
  const gruppen = [];
  a.forEach(x => { let g = gruppen.find(g => g.n === x.bereich); if (!g) gruppen.push(g = {n:x.bereich, l:[]}); g.l.push(x); });
  $('bereiche').innerHTML = gruppen.map(g => {
    const f = g.l.filter(x => x.status).length;
    return '<div class="bereich"><h3>' + esc(g.n) + '<span>' + f + ' / ' + g.l.length + '</span></h3>' +
      g.l.map(x => {
        const kl = x.status === 'erledigt' ? 'erledigt' : x.status === 'nicht_erledigt' ? 'nicht' : '';
        const zeichen = x.status === 'erledigt' ? '✓' : x.status === 'nicht_erledigt' ? '!' : '';
        const extra = x.rhythmus === 'vier_wochen' ? '<span class="badge">alle 4 Wochen</span>' : x.rhythmus === 'woche' ? '<span class="badge">wöchentlich</span>' : '';
        const unter = x.status === 'nicht_erledigt' ? '<small>Nicht erledigt' + (x.grund ? ': ' + esc(x.grund) : '') + '</small>' : '';
        return '<div class="zeile ' + kl + '"><button class="haken" data-haken="' + x.id + '"><span class="box">' + zeichen + '</span><span class="txt">' + esc(x.aufgabe) + extra + unter + '</span></button>' +
               '<button class="prob" data-prob="' + x.id + '">Problem</button></div>';
      }).join('') + '</div>';
  }).join('');
}
function zeichneZusatz() {
  const z = daten.zusatz || [], alt = $('zusatzBereich').value;
  $('zusatzZahl').textContent = z.length || '';
  $('zusatzBereich').innerHTML = [...new Set((daten.aufgaben || []).map(x => x.bereich)), 'Sonstiges'].map(b => '<option>' + esc(b) + '</option>').join('');
  if (alt) $('zusatzBereich').value = alt;
  $('zusatzListe').innerHTML = z.map(x => '<div class="zeile"><div class="eintrag">' + esc(x.arbeit) + '<div class="klein">' + esc(x.bereich) + '</div></div><button class="prob" data-zloesch="' + esc(x.id) + '">Löschen</button></div>').join('');
}
$('zusatzForm').addEventListener('submit', async e => {
  e.preventDefault(); $('zusatzMeldung').textContent = '';
  let r; try { r = await rpc('reinigung_zusatz', {p_pin: pin, p_bereich: $('zusatzBereich').value, p_arbeit: $('zusatzText').value}); } catch { return; }
  if (r.fehler) { if (istZugang(r.fehler) || r.fehler === 'KEINE_SCHICHT') return alarm(r.fehler); $('zusatzMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
  $('zusatzText').value = ''; daten.zusatz = r.zusatz; zeichneZusatz();
});
$('zusatzListe').addEventListener('click', async e => {
  const b = e.target.closest('[data-zloesch]'); if (!b) return;
  let r; try { r = await rpc('reinigung_zusatz_loeschen', {p_pin: pin, p_id: b.dataset.zloesch}); } catch { return; }
  if (r.fehler) return alarm(r.fehler);
  daten.zusatz = r.zusatz; zeichneZusatz();
});
async function setzen(id, status, grund) {
  let r; try { r = await rpc('reinigung_abhaken', {p_pin: pin, p_aufgabe: id, p_status: status, p_grund: grund || null}); } catch { return; }
  if (r.fehler) { alarm(r.fehler); return; }
  daten.aufgaben = r.aufgaben; zeichneListe();
}
$('bereiche').addEventListener('click', e => {
  const h = e.target.closest('[data-haken]'), p = e.target.closest('[data-prob]');
  if (h) {
    const x = daten.aufgaben.find(a => a.id == h.dataset.haken);
    setzen(x.id, x.status === 'erledigt' ? null : 'erledigt');
  } else if (p) {
    const x = daten.aufgaben.find(a => a.id == p.dataset.prob);
    problemId = x.id; problemGrund = x.status === 'nicht_erledigt' ? (x.grund || '').split(' – ')[0] : '';
    $('probTitel').textContent = x.bereich + ': ' + x.aufgabe;
    $('probText').value = x.status === 'nicht_erledigt' && x.grund && x.grund.includes(' – ') ? x.grund.split(' – ').slice(1).join(' – ') : '';
    $('probLoeschen').style.display = x.status ? '' : 'none';
    zeichneGruende(); $('dlgProblem').classList.add('on');
  }
});
const GRUENDE = ['Material leer', 'Raum belegt', 'Etwas defekt', 'Keine Zeit mehr', 'Kein Zugang', 'Sonstiges'];
function zeichneGruende() {
  $('gruende').innerHTML = GRUENDE.map(g => '<button data-grund="' + g + '" class="' + (g === problemGrund ? 'an' : '') + '">' + g + '</button>').join('');
}
$('gruende').addEventListener('click', e => { const b = e.target.closest('[data-grund]'); if (b) { problemGrund = b.dataset.grund; zeichneGruende(); } });

const istZugang = f => f === 'PIN_FALSCH' || f === 'GESPERRT' || f === 'GERAET';
function alarm(code) {
  sperren(); if (code === 'GERAET') return start();
  $('pinMeldung').textContent = FEHLER[code] || 'Fehler: ' + code;
}

// ===== Admin =====
const monate = (() => { const l = [], n = new Date(); for (let i = 0; i < 25; i++) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1); l.push(d); } return l; })();
$('monat').innerHTML = monate.map((d, i) => '<option value="' + i + '">' + d.toLocaleDateString('de-DE', {month:'long', year:'numeric'}) + '</option>').join('');
$('monat').addEventListener('change', adminLaden);
const isoTag = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-01';

function meldeGut(id, t) { const m = $(id); if (m) { m.style.color = 'var(--gruen)'; m.textContent = t; setTimeout(() => { m.style.color = ''; m.textContent = ''; }, 6000); } }
async function adminLaden(bleiben) {
  const d = monate[+$('monat').value || 0];
  let r; try { r = await rpc('reinigung_admin_monat', {p_pin: pin, p_monat: isoTag(d)}); } catch { return; }
  if (r.fehler) return alarm(r.fehler);
  adminDaten = r; const y = window.scrollY; zeichneAdmin(); zeige('admin'); if (bleiben === true) window.scrollTo(0, y);
}
function zeichneLohn() {
  const l = adminDaten.lohn || {kraefte: []}, k = l.kraefte, txt = new Date(adminDaten.monat + 'T12:00:00').toLocaleDateString('de-DE', {month:'long', year:'numeric'});
  $('lohnTitel').textContent = 'Lohnabrechnung ' + txt;
  $('lohnStand').innerHTML = (l.fest ? '<span class="status zu">✓ Festgeschrieben am ' + new Date(l.fest).toLocaleDateString('de-DE', {timeZone:TZ}) + '</span>'
      : '<span class="status offen">' + (!k.length ? 'Nichts abzurechnen' : l.gehen_fehlt ? l.gehen_fehlt + '× „Gehen“ fehlt, bitte zuerst korrigieren' : l.bereit ? 'Bereit zum Festschreiben' : 'Vorschau, endgültig ab ' + datumDe(l.ab)) + '</span>')
    + (k.length ? '<button class="knopf hell" data-akt="lohnDrucken">Abrechnungsblatt drucken / PDF</button>' : '') + (k.length && l.bereit && !l.fest && !l.gehen_fehlt ? '<button class="knopf" data-akt="lohnFragen">Festschreiben</button>' : '');
  $('lohn').innerHTML = k.length ? k.map(x => '<tr><td>' + esc(x.name) + '</td><td>' + hm(x.ist_min) + '</td><td>' + hm(x.frei_min) + '</td><td>' + hm(x.plan_min) + '</td><td>' + hmv(x.korrektur_min) + '</td><td><b>' + hmv(x.gesamt_min).replace('+', '') + '</b></td><td><b>' + euro(x.brutto) + '</b>' + (adminDaten.grenze && x.brutto > adminDaten.grenze ? '<br><span class="warn">über Minijob-Grenze</span>' : '') + '</td></tr>').join('') : '<tr><td colspan="7">Keine Einsätze in diesem Monat.</td></tr>';
}
function lohnDrucken() {
  const l = adminDaten.lohn, txt = new Date(adminDaten.monat + 'T12:00:00').toLocaleDateString('de-DE', {month:'long', year:'numeric'}), r = ' style="text-align:right"';
  $('druck').innerHTML = l.kraefte.map(x => {
    const z = [...x.ist_tage.map(t => [t.datum, 'gestempelt', t.minuten]), ...x.frei_tage.map(t => [t.datum, ARTNAME[t.art] + ' (bezahlt)', t.minuten]), ...x.plantage.map(t => [t, 'geplant', 180])].sort((a, b) => a[0] < b[0] ? -1 : 1);
    return '<div class="blatt"><div class="kopfzeile"><div><h1>Lohnabrechnung ' + esc(txt) + '</h1>Autohaus Stieber GmbH · Emerholzweg 5 · 70439 Stuttgart</div><div' + r + '><b>' + esc(x.name) + '</b><br>Reinigung<br>' + (l.fest ? 'Festgeschrieben am ' + new Date(l.fest).toLocaleDateString('de-DE', {timeZone:TZ}) : 'VORSCHAU – noch nicht festgeschrieben') + '</div></div>' +
      '<table><thead><tr><th>Tag</th><th>Grundlage</th><th' + r + '>Dauer</th></tr></thead><tbody>' + z.map(t => '<tr><td>' + datumDe(t[0]) + '</td><td>' + t[1] + '</td><td' + r + '>' + hm(t[2]) + '</td></tr>').join('') +
      '<tr><td colspan="2">Verrechnung aus Vormonaten</td><td' + r + '>' + hmv(x.korrektur_min) + '</td></tr></tbody><tbody class="summe-tab"><tr><td colspan="2">Stunden gesamt</td><td' + r + '>' + hmv(x.gesamt_min).replace('+', '') + '</td></tr><tr><td colspan="2">Brutto (' + euro(x.stundenlohn) + ' je Std.)</td><td' + r + '>' + euro(x.brutto) + '</td></tr></tbody></table>' +
      '<div class="hinweis-druck">Bis zum 15. zählt die Stempelzeit, ab dem 16. der Plan. Abweichungen werden in der nächsten Abrechnung verrechnet.</div></div>';
  }).join('');
  window.print();
}
function zeichneAdmin() {
  zeichneLohn();
  const buch = daten.rolle === 'buchhaltung';
  $('admin').classList.toggle('buchhaltung', buch); $('adminTitel').textContent = buch ? 'Reinigung · Buchhaltung' : 'Reinigung · Übersicht';
  const s = adminDaten.schichten || [], m = adminDaten.mitarbeiter || [], abw = adminDaten.abwesenheiten || [];
  const proName = {};
  s.forEach(x => { const k = proName[x.name] ||= {min:0, n:0, offen:0, v:0, frei:0}; k.n++; if (x.vertretung) k.v++; if (x.minuten != null) k.min += x.minuten; else k.offen++; });
  abw.forEach(x => { const k = proName[x.name] ||= {min:0, n:0, offen:0, v:0, frei:0}; k.min += x.minuten; k.frei++; });
  [...s, ...abw].forEach(x => proName[x.name].lohn = x.stundenlohn);
  const namen = Object.keys(proName);
  const grenze = adminDaten.grenze;
  $('summen').innerHTML = namen.length ? namen.map(n => {
    const k = proName[n], brutto = k.min / 60 * (k.lohn || 0);
    const warn = grenze && brutto > grenze ? ' · <span class="warn">über Minijob-Grenze ' + euro(grenze) + '</span>' : grenze && brutto > grenze * 0.9 ? ' · <span class="warn">knapp an der Minijob-Grenze</span>' : '';
    return '<div class="summe"><div class="l">' + esc(n) + '</div><div class="n">' + hm(k.min) + '</div><div class="klein">' + k.n + ' Schicht(en)' + (k.v ? ', davon ' + k.v + '× Vertretung' : '') + (k.frei ? ' + ' + k.frei + ' bezahlte(r) Ausfalltag(e)' : '') + ' · ' + euro(brutto) + ' nach erfasster Zeit (' + euro(k.lohn) + '/Std.)' + warn + (k.offen ? ' · <span class="warn">' + k.offen + '× „Gehen“ fehlt</span>' : '') + '</div></div>';
  }).join('') : '<div class="summe"><div class="l">In diesem Monat noch keine Schichten erfasst.</div></div>';
  const ung = adminDaten.ungelesen || [];
  $('nachrichten').innerHTML = ung.length ? '<div class="post"><h3>' + ung.length + ' neue Nachricht' + (ung.length > 1 ? 'en' : '') + '</h3>' +
    ung.map(u => '<div class="msg"><div><b>' + esc(u.name) + '</b> · ' + tag(u.kommen) + '<br>' + esc(u.nachricht) + '</div><button data-gelesen="' + esc(u.id) + '">Gelesen</button></div>').join('') + '</div>' : '';
  const zu = adminDaten.abgeschlossen, verlauf = adminDaten.verlauf || [];
  const letzte = verlauf[verlauf.length - 1];
  $('abschluss').innerHTML = (zu
      ? '<span class="status zu">✓ Monat abgeschlossen am ' + new Date(letzte.zeit).toLocaleDateString('de-DE', {timeZone:TZ}) + '</span><button class="knopf" data-akt="drucken">Abschlussblatt drucken / PDF</button>' + '<button class="knopf hell" data-akt="aufhebenFragen">Abschluss aufheben</button>'
      : '<span class="status offen">' + (adminDaten.laufend ? 'Monat läuft noch' : 'Monat noch nicht abgeschlossen') + '</span><button class="knopf hell" data-akt="drucken">Vorschau Abschlussblatt</button>' + (adminDaten.laufend ? '' : '<button class="knopf" data-akt="abschliessen">Monat abschließen</button>'))
    + (verlauf.length ? '<div class="klein" style="flex-basis:100%">' + verlauf.map(v => (v.aktion === 'abgeschlossen' ? 'Abgeschlossen ' : 'Aufgehoben ') + new Date(v.zeit).toLocaleString('de-DE', {timeZone:TZ, dateStyle:'short', timeStyle:'short'}) + (v.grund ? ' – ' + esc(v.grund) : '')).join(' · ') + '</div>' : '')
    + '<div class="meldung" id="abschlussMeldung" style="flex-basis:100%;text-align:left;min-height:0;margin-top:0"></div>';
  $('schichten').innerHTML = s.map(x => {
    const ne = (x.nicht_erledigt || []).map(n => esc(n.bereich + ': ' + n.aufgabe + (n.grund ? ' (' + n.grund + ')' : ''))).join('<br>');
    const korr = x.korrigiert ? '<div class="klein">korrigiert: ' + esc(x.notiz) + '<br>ursprünglich ' + (x.kommen_original ? zeit(x.kommen_original) : '–') + '–' + (x.gehen_original ? zeit(x.gehen_original) : 'offen') + '</div>' : '';
    return '<tr><td>' + tag(x.kommen) + '</td><td>' + esc(x.name) + (x.vertretung ? '<br><span class="vertr">Vertretung ' + TAGNAME[x.tag] + '</span>' : '') + (x.geraet_kommen ? '<div class="klein">' + esc(x.geraet_kommen) + (x.geraet_gehen && x.geraet_gehen !== x.geraet_kommen ? ' / Gehen: ' + esc(x.geraet_gehen) : '') + '</div>' : '') + '</td><td class="z">' + zeit(x.kommen) + '</td><td class="z">' + (x.gehen ? zeit(x.gehen) : '<span class="warn">fehlt</span>') + '</td><td class="z">' + hm(x.minuten) + korr + '</td>' +
      '<td class="z">' + x.erledigt + ' erledigt' + (x.offen ? '<br><span class="warn">' + x.offen + ' offen</span>' : '') + (x.zusatz && x.zusatz.length ? '<br>+ ' + x.zusatz.length + ' zusätzlich' : '') + '</td><td>' + (ne || (x.nachricht ? '' : '–')) + (x.nachricht ? '<span class="nachricht">✉ ' + esc(x.nachricht) + '</span>' : '') + '</td>' +
      '<td><button data-arb="' + esc(x.id) + '">Arbeiten ansehen</button>' + (zu ? '' : '<button data-korr="' + esc(x.id) + '">Korrigieren</button>') + '</td></tr>';
  }).join('') || '<tr><td colspan="8" class="klein">Keine Einträge.</td></tr>';
  $('zusatzMonat').innerHTML = s.flatMap(x => (x.zusatz || []).map(z => '<tr><td>' + tag(x.kommen) + '</td><td>' + esc(x.name) + '</td><td>' + esc(z.bereich) + '</td><td>' + esc(z.arbeit) + '</td></tr>')).join('') || '<tr><td colspan="4" class="klein">In diesem Monat nichts eingetragen.</td></tr>';
  const karte = (k, i) => '<div class="summe"><h3 style="font-size:20px;margin-bottom:12px">' + (k.id ? TAGNAME[k.tag] : 'Weitere Kraft anlegen') + '</h3>' +
      '<label for="kn' + i + '">Name</label><input class="feld" id="kn' + i + '" value="' + esc(k.name) + '" placeholder="Vorname Nachname">' +
      (k.id ? '' : '<label for="kt' + i + '">Tag</label><select class="feld" id="kt' + i + '"><option value="Mi">Mittwoch</option><option value="Sa">Samstag</option></select><label for="ke' + i + '">Arbeitsbeginn laut Vertrag</label><input class="feld" type="date" id="ke' + i + '">') +
      '<label for="kp' + i + '">' + (k.id ? 'Neue PIN (6 Ziffern, leer lassen = unverändert)' : 'PIN (6 Ziffern)') + '</label><input class="feld" id="kp' + i + '" inputmode="numeric" maxlength="6" autocomplete="off">' +
      (k.id ? '<p class="klein">' + (k.eintritt ? 'Arbeitsbeginn ' + datumDe(k.eintritt) + ' · ' : '') + 'Urlaub ' + adminDaten.monat.slice(0, 4) + ': ' + k.urlaub_genommen + ' von ' + k.urlaubstage + ' Tagen</p><label><input type="checkbox" id="ka' + i + '" checked> aktiv</label>' : '') +
      '<div class="meldung" id="km' + i + '" role="status"></div><div class="knoepfe"><button class="knopf" data-kraft="' + i + '">Speichern</button></div></div>';
  $('kraefte').innerHTML = [...m, {id:null, name:''}].map(karte).join('');
  $('abwKraft').innerHTML = m.map(k => '<option value="' + esc(k.id) + '">' + esc(k.name) + '</option>').join('');
  $('abwesend').innerHTML = abw.map(x => '<tr><td>' + datumDe(x.datum) + '</td><td>' + esc(x.name) + '</td><td>' + ARTNAME[x.art] + '</td><td>' + hm(x.minuten) + '</td><td>' + (zu ? '' : '<button data-storno="' + esc(x.id) + '">Zurücknehmen</button>') + '</td></tr>').join('') || '<tr><td colspan="5" class="klein">In diesem Monat nichts eingetragen.</td></tr>';
  $('geraete').innerHTML = (adminDaten.geraete || []).map(g => '<tr><td>' + esc(g.name) + '</td><td>' + (g.zuletzt ? new Date(g.zuletzt).toLocaleString('de-DE', {timeZone:TZ, dateStyle:'short', timeStyle:'short'}) : '–') + '</td><td>' + (g.dieses ? 'dieses Gerät' : g.gesperrt ? '<span class="warn">gesperrt</span>' : 'freigeschaltet') + '</td><td>' + (g.dieses ? '' : '<button data-geraet="' + esc(g.id) + '" data-sperre="' + (g.gesperrt ? '' : '1') + '">' + (g.gesperrt ? 'Wieder freigeben' : 'Sperren') + '</button>') + '</td></tr>').join('');
  zeichnePlan(m);
}
function zeigeArbeiten(x) {
  const gruppen = {}; (x.arbeiten || []).forEach(a => (gruppen[a.bereich] ||= []).push(a));
  $('arbTitel').textContent = x.name + ' · ' + tag(x.kommen);
  $('arbZeit').textContent = zeit(x.kommen) + ' bis ' + (x.gehen ? zeit(x.gehen) + ' Uhr (' + hm(x.minuten) + ')' : 'offen') + ' · ' + x.erledigt + ' erledigt' + (x.offen ? ', ' + x.offen + ' nicht abgehakt' : '') + (x.vertretung ? ' · Vertretung ' + TAGNAME[x.tag] : '');
  const li = (ok, t, z) => '<li><span class="' + (ok ? 'ja' : 'nein') + '">' + (ok ? '✓' : '!') + '</span><span>' + t + '</span><span class="klein">' + zeit(z) + '</span></li>';
  $('arbListe').innerHTML = Object.entries(gruppen).map(([b, l]) => '<h3>' + esc(b) + '</h3><ul class="arb">' + l.map(a => li(a.status === 'erledigt', esc(a.aufgabe) + (a.status === 'erledigt' ? '' : ' – nicht erledigt' + (a.grund ? ': ' + esc(a.grund) : '')), a.zeit)).join('') + '</ul>').join('') +
    ((x.offene_arbeiten || []).length ? '<h3>Nicht abgehakt</h3><ul class="arb">' + x.offene_arbeiten.map(o => '<li><span class="nein">○</span><span>' + esc(o.aufgabe) + ' <span class="klein">(' + esc(o.bereich) + ')</span></span></li>').join('') + '</ul>' : '') +
    ((x.zusatz || []).length ? '<h3>Zusätzlich gereinigt</h3><ul class="arb">' + x.zusatz.map(z => li(true, esc(z.arbeit) + ' <span class="klein">(' + esc(z.bereich) + ')</span>', z.zeit)).join('') + '</ul>' : '') || '<p>Nichts abgehakt.</p>';
  $('dlgArbeiten').classList.add('on');
}
// Gleiche Regel wie reinigung.faellige in der Datenbank: Runde = 4 Wochen, in jeder zweiten Runde tauschen Mi und Sa
function zeichnePlan(m) {
  const a = adminDaten.aufgaben || [], TAG = 86400000, start = Date.parse(adminDaten.runde_start + 'T00:00:00Z');
  const heute = Date.parse(new Date().toLocaleDateString('sv-SE', {timeZone:TZ}) + 'T00:00:00Z');
  const montag = heute - ((new Date(heute).getUTCDay() + 6) % 7) * TAG;
  const wer = t => { const k = m.filter(x => x.tag === t).map(x => x.name).join(', '); return TAGNAME[t] + (k ? ' – ' + k : ''); };
  $('planMi').textContent = wer('Mi'); $('planSa').textContent = wer('Sa');
  const jede = a.filter(x => x.rhythmus !== 'vier_wochen' && x.zustaendig === 'beide').length;
  const kurz = x => esc(x.aufgabe) + ' <span class="klein">(' + esc(x.bereich) + ')</span>';
  $('planText').textContent = 'Dazu kommen in jeder Schicht ' + jede + ' gleiche Grundaufgaben für beide. Die 4-Wochen-Aufgaben tauschen nach jeder Runde zwischen Mittwoch und Samstag. Bleibt etwas liegen, steht es in derselben Runde in der nächsten Schicht wieder da.';
  let z = '';
  for (let i = 0; i < 9; i++) {
    const mo = montag + i * 7 * TAG, tage = Math.round((mo - start) / TAG), runde = Math.floor(tage / 28), wo = tage >= 0 ? (tage % 28) / 7 + 1 : 0;
    const zelle = t => '<b>jede Woche:</b> ' + a.filter(x => x.rhythmus === 'woche' && x.zustaendig === t).map(kurz).join(', ') +
      (wo ? '<br><b>4-Wochen:</b> ' + a.filter(x => x.rhythmus === 'vier_wochen' && x.woche === wo && (x.zustaendig === t) === (runde % 2 === 0)).map(kurz).join(', ') : '');
    z += '<tr' + (i === 0 ? ' class="jetzt"' : '') + '><td>' + new Date(mo).toLocaleDateString('de-DE', {timeZone:'UTC', day:'2-digit', month:'2-digit', year:'numeric'}) + (wo ? '<div class="klein">Runde ' + (runde + 1) + ', Woche ' + wo + '</div>' : '') + '</td><td>' + zelle('Mi') + '</td><td>' + zelle('Sa') + '</td></tr>';
  }
  $('plan').innerHTML = z;
  // Alle Aufgaben ausgeschrieben: was Mittwoch und Samstag machen sollen, bei 4-Wochen-Arbeiten der nächste Termin
  const naechster = (x, t) => {
    for (let i = 0; i < 12; i++) {
      const mo = montag + i * 7 * TAG, tage = Math.round((mo - start) / TAG), d = mo + (t === 'Mi' ? 2 : 5) * TAG;
      if (tage < 0 || d < heute || x.woche !== (tage % 28) / 7 + 1 || ((x.zustaendig === t) !== (Math.floor(tage / 28) % 2 === 0))) continue;
      return 'nächstes Mal ' + new Date(d).toLocaleDateString('de-DE', {timeZone:'UTC', day:'2-digit', month:'2-digit'});
    }
    return '–';
  };
  const RHY = {schicht:'jede Schicht', woche:'jede Woche', vier_wochen:'alle 4 Wochen'};
  const soll = (x, t) => x.rhythmus === 'vier_wochen' ? naechster(x, t) : x.zustaendig === 'beide' || x.zustaendig === t ? '<span class="ja">✓</span>' : '–';
  let bereich = '';
  $('soll').innerHTML = a.map(x => {
    const kopf = x.bereich !== bereich ? '<tr class="gruppe"><td colspan="4">' + esc(bereich = x.bereich) + '</td></tr>' : '';
    return kopf + '<tr><td>' + esc(x.aufgabe) + '</td><td>' + RHY[x.rhythmus] + '</td><td>' + soll(x, 'Mi') + '</td><td>' + soll(x, 'Sa') + '</td></tr>';
  }).join('');
  $('sollMi').textContent = wer('Mi'); $('sollSa').textContent = wer('Sa'); $('sollZahl').textContent = a.length;
}
$('admin').addEventListener('click', async e => {
  const k = e.target.closest('[data-kraft]'), kr = e.target.closest('[data-korr]'), gl = e.target.closest('[data-gelesen]');
  if (gl) {
    let r; try { r = await rpc('reinigung_admin_gelesen', {p_pin: pin, p_schicht: gl.dataset.gelesen}); } catch { return; }
    if (r.fehler) return alarm(r.fehler);
    adminLaden();
  }
  if (k) {
    const i = +k.dataset.kraft, alt = (adminDaten.mitarbeiter || [])[i], np = $('kp' + i).value.trim();
    let r; try { r = await rpc('reinigung_admin_kraft', {p_pin: pin, p_id: alt ? alt.id : null, p_tag: alt ? alt.tag : $('kt' + i).value, p_name: $('kn' + i).value, p_neue_pin: np || null, p_aktiv: alt ? $('ka' + i).checked : true, p_eintritt: alt ? null : $('ke' + i).value || null}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); $('km' + i).textContent = FEHLER[r.fehler] || r.fehler; return; }
    await adminLaden(true); meldeGut('km' + i, np ? 'Gespeichert, die neue PIN gilt ab sofort.' : 'Gespeichert.');
  }
  const st = e.target.closest('[data-storno]'), ge = e.target.closest('[data-geraet]');
  if (st || ge) {
    let r; try { r = st ? await rpc('reinigung_admin_abwesenheit_storno', {p_pin: pin, p_id: st.dataset.storno}) : await rpc('reinigung_admin_geraet', {p_pin: pin, p_id: ge.dataset.geraet, p_gesperrt: !!ge.dataset.sperre}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); if (st) $('abwMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
    adminLaden(true);
  }
  const ar = e.target.closest('[data-arb]');
  if (ar) zeigeArbeiten(adminDaten.schichten.find(s => s.id === ar.dataset.arb));
  if (kr) {
    const x = adminDaten.schichten.find(s => s.id === kr.dataset.korr); korrId = x.id;
    const lok = d => { if (!d) return ''; const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 16); };
    $('korrName').textContent = x.name + ' · ' + tag(x.kommen);
    $('korrKommen').value = lok(x.kommen); $('korrGehen').value = lok(x.gehen); $('korrNotiz').value = ''; $('korrMeldung').textContent = '';
    $('dlgKorrektur').classList.add('on');
  }
});
function exportCsv() {
  const s = adminDaten.schichten || [];
  const z = [['Datum','Name','Schicht','Vertretung','Kommen','Gehen','Dauer (Std.)','Dauer (Min.)','Stundenlohn','Brutto','Erledigt','Offen','Nicht erledigt','Zusätzlich gereinigt','Nachricht','Korrigiert','Begruendung']];
  const k2 = v => (Number(v) || 0).toFixed(2).replace('.', ',');
  s.forEach(x => z.push([new Date(x.kommen).toLocaleDateString('de-DE',{timeZone:TZ}), x.name, TAGNAME[x.tag], x.vertretung ? 'ja' : 'nein', zeit(x.kommen), x.gehen ? zeit(x.gehen) : '', x.minuten != null ? k2(x.minuten/60) : '', x.minuten ?? '', k2(x.stundenlohn), x.minuten != null ? k2(x.minuten/60*x.stundenlohn) : '', x.erledigt, x.offen,
    (x.nicht_erledigt || []).map(n => n.bereich + ': ' + n.aufgabe + (n.grund ? ' (' + n.grund + ')' : '')).join(' | '), (x.zusatz || []).map(a => a.bereich + ': ' + a.arbeit).join(' | '), x.nachricht || '', x.korrigiert ? 'ja' : 'nein', x.notiz || '']));
  (adminDaten.abwesenheiten || []).forEach(x => z.push([new Date(x.datum + 'T12:00:00').toLocaleDateString('de-DE'), x.name, ARTNAME[x.art], '', '', '', k2(x.minuten/60), x.minuten, k2(x.stundenlohn), k2(x.minuten/60*x.stundenlohn), '', '', '', '', '', '', '']));
  const csv = '﻿' + z.map(r => r.map(c => '"' + String(c).replace(/^(?=[=+@-])/, "'").replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  a.download = 'Reinigung_Arbeitszeiten_' + $('monat').selectedOptions[0].textContent.replace(' ', '_') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}

// ===== Abschlussblatt (je Kraft eine A4-Seite) =====
function drucken() {
  const d = adminDaten, s = d.schichten || [];
  const monatTxt = new Date(d.monat + 'T12:00:00').toLocaleDateString('de-DE', {month:'long', year:'numeric'});
  const verlauf = d.verlauf || [], letzte = verlauf[verlauf.length - 1];
  const status = d.abgeschlossen ? 'Abgeschlossen am ' + new Date(letzte.zeit).toLocaleString('de-DE', {timeZone:TZ, dateStyle:'medium', timeStyle:'short'}) : 'ENTWURF – Monat noch nicht abgeschlossen';
  const ab = d.abwesenheiten || [], namen = [...new Set([...s, ...ab].map(x => x.name))];
  if (!namen.length) { $('abschlussMeldung').textContent = 'In diesem Monat gibt es keine Schichten.'; return; }
  $('druck').innerHTML = namen.map(n => {
    const l = s.filter(x => x.name === n), f = ab.filter(x => x.name === n), min = [...l, ...f].reduce((a, x) => a + (x.minuten || 0), 0), lohn = (l[0] || f[0]).stundenlohn, brutto = min / 60 * lohn;
    const grenzeTxt = d.grenze ? (brutto > d.grenze ? 'Achtung: über der Minijob-Grenze von ' + euro(d.grenze) + ' im Monat.' : 'Unter der Minijob-Grenze von ' + euro(d.grenze) + ' im Monat.') : '';
    return '<div class="blatt"><div class="kopfzeile"><div><h1>Arbeitszeitnachweis ' + esc(monatTxt) + '</h1>Autohaus Stieber GmbH · Emerholzweg 5 · 70439 Stuttgart</div><div style="text-align:right"><b>' + esc(n) + '</b><br>Reinigung<br>' + esc(status) + '</div></div>' +
      '<table><thead><tr><th>Datum</th><th>Beginn</th><th>Ende</th><th style="text-align:right">Dauer</th><th>Bemerkung</th></tr></thead><tbody>' +
      l.map(x => '<tr><td>' + new Date(x.kommen).toLocaleDateString('de-DE', {timeZone:TZ, weekday:'short', day:'2-digit', month:'2-digit', year:'numeric'}) + '</td><td>' + zeit(x.kommen) + '</td><td>' + (x.gehen ? zeit(x.gehen) : 'fehlt') + '</td><td style="text-align:right">' + hm(x.minuten) + '</td><td>' + (x.vertretung ? 'Vertretung ' + TAGNAME[x.tag] + (x.korrigiert ? ', ' : '') : '') + (x.korrigiert ? 'korrigiert: ' + esc(x.notiz) : '') + '</td></tr>').join('') +
      f.map(x => '<tr><td>' + datumDe(x.datum) + '</td><td>–</td><td>–</td><td style="text-align:right">' + hm(x.minuten) + '</td><td>' + ARTNAME[x.art] + ' (bezahlt)</td></tr>').join('') +
      '</tbody><tbody class="summe-tab"><tr><td colspan="3">Summe ' + l.length + ' Einsätze' + (f.length ? ' + ' + f.length + ' Ausfalltage' : '') + '</td><td style="text-align:right">' + hm(min) + '</td><td>' + (min / 60).toFixed(2).replace('.', ',') + ' Std.</td></tr>' +
      '<tr><td colspan="3">Lohn für die erfasste Zeit (' + euro(lohn) + ' je Std.)</td><td style="text-align:right">' + euro(brutto) + '</td><td></td></tr></tbody></table>' +
      '<div class="hinweis-druck">' + grenzeTxt + ' Zeiten elektronisch erfasst (Kommen/Gehen in der App); Korrekturen nur mit Begründung, Originalzeiten gespeichert. Aufbewahrung 2 Jahre (§ 17 MiLoG).</div>' +
      '<div class="unterschrift"><div>Datum, Unterschrift Mitarbeiterin/Mitarbeiter</div><div>Datum, Unterschrift Arbeitgeber</div></div></div>';
  }).join('');
  try { window.print(); } catch { $('abschlussMeldung').textContent = 'Drucken wird in dieser Ansicht nicht unterstützt.'; }
}

// ===== Knöpfe =====
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-akt]'); if (!b) return;
  const akt = b.dataset.akt;
  if (akt === 'sperren') sperren();
  if (akt === 'kommen') {
    let r; try { r = await rpc('reinigung_kommen', {p_pin: pin, p_art: b.dataset.art}); } catch { return; }
    if (r.fehler) return alarm(r.fehler);
    daten = r; liste();
  }
  if (akt === 'gehenFragen') {
    const offen = (daten.aufgaben || []).filter(x => !x.status).length;
    $('gehenText').textContent = offen ? 'Es sind noch ' + offen + ' Aufgaben nicht abgehakt. Trotzdem die Arbeit beenden? Die Uhrzeit wird jetzt gespeichert.' : 'Alle Aufgaben sind abgehakt. Die Uhrzeit wird jetzt gespeichert.';
    if ($('zusatzText').value.trim()) { $('zusatzMeldung').textContent = 'Bitte erst „Hinzufügen“ tippen oder das Feld leeren.'; $('zusatzText').focus(); return; }
    $('dlgGehen').classList.add('on');
  }
  if (akt === 'gehenZu') $('dlgGehen').classList.remove('on');
  if (akt === 'gehen') {
    let r; try { r = await rpc('reinigung_gehen', {p_pin: pin, p_nachricht: $('gehenNachricht').value.trim() || null}); } catch { return; }
    $('gehenNachricht').value = '';
    if (r.fehler) return alarm(r.fehler);
    $('fertigText').textContent = 'Arbeitszeit heute: ' + zeit(r.kommen) + ' bis ' + zeit(r.gehen) + ' Uhr (' + hm(r.minuten) + ').';
    pin = ''; daten = null; uhrStart = null; zeige('fertig');
    setTimeout(() => { if ($('fertig').classList.contains('on')) sperren(); }, 15000);
  }
  if (akt === 'probZu') $('dlgProblem').classList.remove('on');
  if (akt === 'probLoeschen') { $('dlgProblem').classList.remove('on'); setzen(problemId, null); }
  if (akt === 'probSpeichern') {
    if (!problemGrund) { problemGrund = 'Sonstiges'; }
    const t = $('probText').value.trim();
    $('dlgProblem').classList.remove('on');
    setzen(problemId, 'nicht_erledigt', problemGrund + (t ? ' – ' + t : ''));
  }
  if (akt === 'abwSpeichern') {
    const std = parseFloat($('abwStd').value.replace(',', '.'));
    let r; try { r = await rpc('reinigung_admin_abwesenheit', {p_pin: pin, p_kraft: $('abwKraft').value || null, p_datum: $('abwDatum').value || null, p_art: $('abwArt').value, p_minuten: std > 0 ? Math.round(std * 60) : null}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); $('abwMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
    const d = $('abwDatum').value; await adminLaden(true); meldeGut('abwMeldung', 'Eingetragen: ' + datumDe(d) + '.');
  }
  if (akt === 'arbZu') $('dlgArbeiten').classList.remove('on');
  if (akt === 'buchPin') {
    const n = $('buchPin').value, m = $('buchPinMeldung');
    if (n !== $('buchPin2').value) { m.textContent = FEHLER.PIN_UNGLEICH; return; }
    let r; try { r = await rpc('reinigung_admin_buchhaltung', {p_pin: pin, p_neue_pin: n}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); m.textContent = FEHLER[r.fehler] || r.fehler; return; }
    $('buchPin').value = $('buchPin2').value = ''; meldeGut('buchPinMeldung', 'Gespeichert, die PIN der Buchhaltung gilt ab sofort.');
  }
  if (akt === 'eigenePin') {
    const n = $('eigenePin').value, m = $('eigenePinMeldung');
    if (n !== $('eigenePin2').value) { m.textContent = FEHLER.PIN_UNGLEICH; return; }
    let r; try { r = await rpc('reinigung_admin_pin', {p_pin: pin, p_neue_pin: n}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); m.textContent = FEHLER[r.fehler] || r.fehler; return; }
    pin = n; $('eigenePin').value = $('eigenePin2').value = ''; meldeGut('eigenePinMeldung', 'Deine neue PIN gilt ab sofort.');
  }
  if (akt === 'export') exportCsv();
  if (akt === 'drucken') drucken();
  if (akt === 'lohnDrucken') lohnDrucken();
  if (akt === 'lohnFragen') { $('lohnMeldung').textContent = ''; $('dlgLohn').classList.add('on'); }
  if (akt === 'lohnZu') $('dlgLohn').classList.remove('on');
  if (akt === 'lohnFest') {
    let r; try { r = await rpc('reinigung_admin_lohn_fest', {p_pin: pin, p_monat: adminDaten.monat}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); $('lohnMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
    adminLaden(true);
  }
  if (akt === 'abschliessen' || akt === 'aufheben') {
    const aktion = akt === 'abschliessen' ? 'abgeschlossen' : 'aufgehoben';
    let r; try { r = await rpc('reinigung_admin_abschluss', {p_pin: pin, p_monat: adminDaten.monat, p_aktion: aktion, p_grund: aktion === 'aufgehoben' ? $('aufhebenGrund').value : null}); } catch { return; }
    if (r.fehler) {
      if (istZugang(r.fehler)) return alarm(r.fehler);
      $(aktion === 'aufgehoben' ? 'aufhebenMeldung' : 'abschlussMeldung').textContent = FEHLER[r.fehler] || r.fehler; return;
    }
    adminLaden();
  }
  if (akt === 'aufhebenFragen') { $('aufhebenGrund').value = ''; $('aufhebenMeldung').textContent = ''; $('dlgAufheben').classList.add('on'); }
  if (akt === 'aufhebenZu') $('dlgAufheben').classList.remove('on');
  if (akt === 'korrZu') $('dlgKorrektur').classList.remove('on');
  if (akt === 'korrSpeichern') {
    const k = $('korrKommen').value, g = $('korrGehen').value;
    let r; try { r = await rpc('reinigung_admin_korrektur', {p_pin: pin, p_schicht: korrId, p_kommen: k ? new Date(k).toISOString() : null, p_gehen: g ? new Date(g).toISOString() : null, p_notiz: $('korrNotiz').value}); } catch { return; }
    if (r.fehler) { if (istZugang(r.fehler)) return alarm(r.fehler); $('korrMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
    adminLaden();
  }
});

// ===== Automatische Sperre bei Untätigkeit =====
let zuletzt = Date.now();
['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => zuletzt = Date.now(), {passive:true}));
setInterval(() => { if (!$('pin').classList.contains('on') && !$('freischalten').classList.contains('on') && Date.now() - zuletzt > SPERRE_MIN * 60000) sperren(); }, 10000);

// ===== Start und Geräte-Freischaltung =====
function start() { punkte(); zeige(geraet ? 'pin' : 'freischalten'); }
$('freiForm').addEventListener('submit', async e => {
  e.preventDefault();
  const p = $('freiPin').value; $('freiPin').value = ''; $('freiMeldung').textContent = '';
  let r; try { r = await rpc('reinigung_geraet_freischalten', {p_pin: p, p_name: $('freiName').value}); } catch { $('freiMeldung').textContent = 'Keine Verbindung.'; return; }
  if (r.fehler) { $('freiMeldung').textContent = FEHLER[r.fehler] || r.fehler; return; }
  geraet = r.geraet;
  try { localStorage.setItem(SPEICHER, geraet); } catch { $('freiMeldung').textContent = 'Der Browser speichert die Freigabe nicht. Bitte nicht im privaten Modus öffnen.'; return; }
  start();
});
start();
if (geraet) rpc('reinigung_geraet_ok', {}).then(r => { if (!r.ok) { geraet = ''; start(); } }).catch(() => {});
}
