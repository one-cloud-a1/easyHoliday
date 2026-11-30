/**
 * Baut aus den src-Dateien eine eigenständige Vorschau-HTML mit einem
 * In-Memory-Mock von google.script.run und Demodaten. Dient nur zum
 * lokalen Ansehen/Testen der Oberfläche – wird nicht zu Google geladen.
 *
 *   node scripts/build-preview.js   ->   preview.html
 */
'use strict';
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');

let index = read('index.html');
const styles = read('styles.html');
const javascript = read('javascript.html');

// include()-Platzhalter auflösen und <base target> entfernen (stört file://)
index = index
  .replace('<?!= include(\'styles\'); ?>', styles)
  .replace('<?!= include(\'javascript\'); ?>', MOCK() + '\n' + javascript)
  .replace('<base target="_top">', '');

fs.writeFileSync(path.join(__dirname, '..', 'preview.html'), index, 'utf8');
console.log('preview.html geschrieben.');

function MOCK() {
  return `<script>
  // --- Demo-Mock von google.script.run (nur für die lokale Vorschau) ---
  (function () {
    var users = {
      'anna@firma.de': { email: 'anna@firma.de', name: 'Anna Beispiel', standort: 'NRW', rolle: 'mitarbeiter', pw: 'start123', mustChange: true },
      'chef@firma.de': { email: 'chef@firma.de', name: 'Chris Chef', standort: 'RLP', rolle: 'admin', pw: 'chef1234', mustChange: false }
    };
    var tokens = {};
    var requests = [
      { id: 'r1', email: 'anna@firma.de', von: '2026-06-15', bis: '2026-06-19', halberStart: false, halberEnde: false, tage: 5, status: 'genehmigt', notiz: '' },
      { id: 'r2', email: 'anna@firma.de', von: '2026-07-20', bis: '2026-07-24', halberStart: false, halberEnde: false, tage: 5, status: 'offen', notiz: 'Sommer' }
    ];
    function userOf(t){ return users[tokens[t]]; }
    function balance(email){
      var gen = requests.filter(function(r){return r.email===email && r.status==='genehmigt';}).reduce(function(s,r){return s+r.tage;},0);
      var off = requests.filter(function(r){return r.email===email && r.status==='offen';}).reduce(function(s,r){return s+r.tage;},0);
      var anspruch = 30, uebertrag = 3;
      return { email: email, jahr: 2026, anspruch: anspruch, uebertrag: uebertrag, genehmigt: gen, offen: off, resturlaub: anspruch+uebertrag-gen, verfuegbar: anspruch+uebertrag-gen-off };
    }
    var api = {
      apiLogin: function(email, pw){ var u = users[String(email).toLowerCase()]; if(!u||u.pw!==pw) throw new Error('E-Mail oder Passwort ist falsch.'); var t='tok-'+Math.random(); tokens[t]=u.email; return {token:t, mustChange:u.mustChange, user:{email:u.email,name:u.name,standort:u.standort,rolle:u.rolle}}; },
      apiLogout: function(){ return {ok:true}; },
      apiSetPassword: function(t, oldp, newp){ var u=userOf(t); if(u.pw!==oldp) throw new Error('Das bisherige Passwort ist falsch.'); if(newp.length<8) throw new Error('Mindestens 8 Zeichen.'); u.pw=newp; u.mustChange=false; return {ok:true}; },
      apiGetDashboard: function(t){ var u=userOf(t); return {user:{email:u.email,name:u.name,standort:u.standort,rolle:u.rolle}, balance:balance(u.email), requests:requests.filter(function(r){return r.email===u.email;}), isAdmin:u.rolle==='admin'}; },
      apiSubmitRequest: function(t, von, bis, hs, he, notiz){ var u=userOf(t); var tage=3; requests.push({id:'r'+Date.now(), email:u.email, von:von, bis:bis, halberStart:!!hs, halberEnde:!!he, tage:tage, status:'offen', notiz:notiz||''}); return {ok:true, tage:tage}; },
      apiCancelRequest: function(t, id){ requests = requests.filter(function(r){return r.id!==id;}); return {ok:true}; },
      apiAdminOverview: function(t){ var pend = requests.filter(function(r){return r.status==='offen';}).map(function(r){ var u=users[r.email]; var p=Object.assign({},r); p.name=u?u.name:r.email; p.standort=u?u.standort:''; return p; }); var team=Object.keys(users).map(function(e){ var b=balance(e); b.name=users[e].name; b.standort=users[e].standort; return b; }); return {jahr:2026, pending:pend, team:team}; },
      apiDecideRequest: function(t, id, approve){ requests.forEach(function(r){ if(r.id===id) r.status = approve?'genehmigt':'abgelehnt'; }); return {ok:true}; }
    };
    function makeRunner(){
      var ctx = { ok: function(){}, fail: function(){} };
      var runner = {
        withSuccessHandler: function(fn){ ctx.ok = fn; return runner; },
        withFailureHandler: function(fn){ ctx.fail = fn; return runner; }
      };
      Object.keys(api).forEach(function(name){
        runner[name] = function(){
          var args = arguments;
          setTimeout(function(){
            try { ctx.ok(api[name].apply(null, args)); }
            catch (e) { ctx.fail(e); }
          }, 100);
        };
      });
      return runner;
    }
    window.google = { script: { run: {
      withSuccessHandler: function(fn){ return makeRunner().withSuccessHandler(fn); },
      withFailureHandler: function(fn){ return makeRunner().withFailureHandler(fn); }
    } } };
  })();
</script>`;
}
