/* ProfessioneCasa - Smart object vetrina annunci (1080x1920, griglia adattiva 1..8) */
(function () {
  "use strict";
  var C = window.PCCore;

  var DEFAULTS = {
    dati: "dati/annunci.js",      // file dati generato dal builder o dallo script automatico
    baseFoto: "",                 // prefisso per i percorsi foto (es. "../annunci/" se i dati stanno altrove)
    larghezza: 1080, altezza: 1920,
    maxPerPagina: 8, maxColonne: 2, bilanciaPagine: true,
    margine: 30, spaziatura: 22,
    altezzaHeader: 85, altezzaTimer: 64, altezzaFooter: 280,
    proporzioneFoto: 0.45,  // altezza minima della foto; il resto lo decide il testo più lungo della pagina, uguale per tutte le schede
    altezzaTesto: 0,        // altezza fissa della parte scritta (la usa l'anteprima del gestionale); 0 = automatica
    font: "'Montserrat', 'Segoe UI', Roboto, Arial, sans-serif",
    coloreSfondo: "#f3efe8", colorePrimario: "#e21e1c", coloreSecondario: "#6f7073",
    coloreScheda: "#fffcf7", coloreTesto: "#2b2b2d", coloreHeaderTesto: "#ffffff",
    coloreHeader: "#e21e1c", coloreFooter: "#fffcf7", coloreTitolo: "#ffffff", grandezzaTitolo: 44, posizioneTitolo: "centro",
    posizioneFascia: "basso", ordineFascia: "logo,testo,qr", stileLogo: "originale", latoPrezzo: "sinistra",
    raggio: 16,
    titolo: "I nostri immobili", sottotitolo: "ProfessioneCasa Latina",
    testoFooter: "Inquadra il QR code e scopri tutti gli annunci",
    qrUrl: "https://www.professionecasa.it/agenzia/latina-1?contratto=vendita&uso=abitativo&tipologia=casa&pagina=2#page", qrImmagine: "",
    logo: "logo.png", logoBianco: "logo-bianco.png",
    skyline: "skyline.svg", opacitaSkyline: 0.14, coloreSkyline: "#e21e1c", posizioneSkyline: "sinistra", postoSkyline: "dietro", larghezzaSkyline: 100, // sagoma di Latina in trasparenza nella fascia bianca in basso
    caratteristiche: C.ORDINE_PREDEFINITO, maxIcone: 9, maxDescrizione: 250,
    mostraPrezzo: true, mostraStato: true,
    mostraDescrizione: true, righeDescrizione: 0, // 0 = automatico in base allo spazio della scheda
    contrattiVisibili: "VENDITA,AFFITTO",
    statiVisibili: "DISPONIBILE,IN TRATTATIVA,VENDUTO,AFFITTATO",
    secondiPagina: 15, mostraTimer: true,
    layout: "dinamico", fotoMosaico: 7, miniatureADestraFinoA: 3, // statico: foto 1 in 16:9 + miniature (a destra se poche, sotto se tante)
    // predefinito; per singolo immobile [STATICO] o [DINAMICO] nel testo
    secondiFoto: 5, fotoPerScheda: 5, fotoCasuali: true, panFoto: true, sfasamentoFoto: 0.35, // slider foto nelle schede
    aggiornaMinuti: 10, paginaIniziale: 0,
    baseImmagini: "", editor: false // editor: anteprima ferma dentro il gestionale
  };

  var base, qs; // impostazioni di partenza e parametri dell'indirizzo (vincono sul layout)
  var stage = document.getElementById("stage");
  var cfg, tutti = [], listaPagine = [], durate = [] /* secondi di ogni pagina */, infoPagine = [] /* titolo e layout propri di ogni pagina */, layoutGenerale = null, pagina = 0, tPagina = null, tTimer = null, inizioPagina = 0;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function bool(v) { return v === true || /^(SI|SÌ|1|TRUE|ON|YES)$/i.test(String(v)); }

  function applica(obj) {
    if (!obj) return;
    Object.keys(obj).forEach(function (k) {
      if (!(k in DEFAULTS) || obj[k] == null || obj[k] === "") return;
      var d = DEFAULTS[k], v = obj[k];
      cfg[k] = typeof d === "number" ? (isNaN(parseFloat(v)) ? d : parseFloat(v)) : typeof d === "boolean" ? bool(v) : String(v);
    });
  }

  /* Campi personalizzati Fluidnext: DA CONFERMARE con Tecnovision come arrivano.
     Gestiti: parametri URL, oggetto globale, postMessage {pcConfig}. */
  function leggiConfig() {
    cfg = Object.assign({}, DEFAULTS);
    applica(window.PC_CONFIG);
    applica(window.FLUID_CUSTOM_FIELDS || window.customFields);
    base = Object.assign({}, cfg);
    qs = {}; new URLSearchParams(location.search).forEach(function (v, k) { qs[k] = v; });
    applica(qs);
  }

  /* layout scelto nel gestionale: arriva con i dati, quindi si applica anche a schermo acceso */
  var firmaLayout = "", altFascia = 0, altTestata = 0, widget = null; // altezze vere: crescono se il contenuto lo richiede
  function applicaLayout(l) {
    var f = JSON.stringify(l || null); if (f === firmaLayout) return;
    firmaLayout = f;
    cfg = Object.assign({}, base); applica(C.layoutValido(l)); applica(qs);
    widget = C.layoutValido(l).widget || null;
    stile();
    if (!widget) { togliLibero(); cornice(); }
  }

  /* ---------------- layout ---------------- */
  function stile() {
    var p = function (k, v) { stage.style.setProperty(k, v); };
    p("--W", cfg.larghezza); p("--H", cfg.altezza); p("--m", cfg.margine); p("--gap", cfg.spaziatura);
    p("--fh", altFascia = cfg.altezzaFooter); p("--th", cfg.altezzaTimer);
    p("--pf", cfg.proporzioneFoto); p("--r", cfg.raggio); p("--font", cfg.font);
    p("--sfondo", cfg.coloreSfondo); p("--primario", cfg.colorePrimario); p("--secondario", cfg.coloreSecondario);
    p("--header", cfg.coloreHeader); p("--footer", cfg.coloreFooter);
    // scritte sulla fascia e sul timer: bianche se lo sfondo è scuro o rosso
    var fb = C.vuoleBianco(cfg.coloreFooter), sb = C.vuoleBianco(cfg.coloreSfondo);
    p("--footer-testo", fb ? "#ffffff" : cfg.coloreTesto); p("--footer-segno", fb ? "#ffffff" : cfg.colorePrimario);
    p("--timer-testo", sb ? "#ffffff" : cfg.coloreSecondario); p("--timer-segno", sb ? "#ffffff" : cfg.colorePrimario);
    p("--timer-numero", sb ? cfg.coloreSfondo : "#ffffff"); p("--timer-fondo", sb ? "rgba(255,255,255,.35)" : "#dcdcde");
    stage.className = (cfg.posizioneFascia === "alto" ? "fascia-alto " : "") + (cfg.latoPrezzo === "destra" ? "prezzo-destra" : "") + (widget ? " libero" : "");
    p("--scheda", cfg.coloreScheda); p("--testo", cfg.coloreTesto); p("--header-testo", cfg.coloreTitolo); p("--gt", cfg.grandezzaTitolo); p("--at", { sinistra: "left", centro: "center", destra: "right" }[cfg.posizioneTitolo]);
    adatta();
  }
  function adatta() {
    var s = Math.min(innerWidth / cfg.larghezza, innerHeight / cfg.altezza);
    stage.style.transform = "translate(" + (innerWidth - cfg.larghezza * s) / 2 + "px," + (innerHeight - cfg.altezza * s) / 2 + "px) scale(" + s + ")";
  }
  function areaGriglia() {
    if (widget) { var g = widget.filter(function (w) { return w.tipo === "annunci"; })[0]; return { w: g.w, h: g.h, timer: 0 }; }
    var timer = cfg.mostraTimer && (listaPagine.length > 1 || cfg.editor) ? cfg.altezzaTimer : 0;
    return {
      w: cfg.larghezza - 2 * cfg.margine,
      h: cfg.altezza - altTestata - altFascia - timer - 2 * cfg.margine,
      timer: timer
    };
  }

  /* ---------------- elementi a posizione libera ---------------- */
  function urlImmagine(n) { return cfg.baseImmagini ? cfg.baseImmagini + n : urlFoto("dati/immagini/" + n); }
  function elementoDi(w) {
    if (w.tipo === "annunci") return document.getElementById("griglia");
    if (w.tipo === "timer") return document.getElementById("timer");
    var el = stage.querySelector('.w[data-w="' + w.id + '"]');
    if (!el) { el = document.createElement("div"); el.className = "w"; el.dataset.w = w.id; stage.appendChild(el); }
    return el;
  }
  function libero(titolo) {
    var vivi = {};
    widget.forEach(function (w, i) {
      if (w.nascosto) return;
      vivi[w.id] = 1;
      var el = elementoDi(w), st = el.style;
      st.left = w.x + "px"; st.top = w.y + "px"; st.width = w.w + "px"; st.height = w.h + "px"; st.right = st.bottom = "auto"; st.zIndex = i + 1;
      if (w.tipo === "annunci") return;
      var firma = JSON.stringify([w, titolo]).replace(/"[xy]":-?\d+,/g, "");
      if (el._firma === firma) return; // spostato soltanto
      el._firma = firma;
      if (w.tipo === "timer") {
        el.className = "t-" + w.stile; st.setProperty("--ht", w.h);
        st.setProperty("--timer-testo", w.colore); st.setProperty("--timer-segno", w.coloreSegno);
        st.setProperty("--timer-numero", C.vuoleBianco(w.coloreSegno) ? "#ffffff" : "#2b2b2d");
        st.setProperty("--timer-fondo", "rgba(" + [1, 3, 5].map(function (k) { return parseInt(w.colore.slice(k, k + 2), 16); }).join(",") + ",.25)");
        return;
      }
      el.className = "w w-" + w.tipo;
      st.background = st.opacity = st.borderRadius = "";
      if (w.tipo === "riquadro") { st.background = w.colore; st.opacity = w.opacita; st.borderRadius = w.raggio + "px"; }
      else if (w.tipo === "skyline") el.innerHTML = cfg.skyline ? sagoma(w.colore, "", "width:100%;height:100%;opacity:" + w.opacita) : "";
      else if (w.tipo === "logo") {
        el.innerHTML = '<img src="' + esc(w.src ? urlImmagine(w.src) : w.stile === "bianco" ? cfg.logoBianco : cfg.logo) + '" alt="ProfessioneCasa">';
        if (w.stile === "riquadro") el.className += " w-riquadrato";
      } else if (w.tipo === "qr") { el.innerHTML = w.src ? '<img src="' + esc(urlImmagine(w.src)) + '" alt="QR">' : codiceQr(); st.setProperty("--bordo", w.colore); st.setProperty("--lato", w.w); }
      else if (w.tipo === "immagine") { el.innerHTML = w.src ? '<img src="' + esc(urlImmagine(w.src)) + '" alt="" style="object-fit:' + (w.adatta === "riempi" ? "cover" : "contain") + '">' : ""; st.borderRadius = w.raggio + "px"; }
      else { // testo e titolo: se non ci stanno si rimpiccioliscono
        el.innerHTML = "<span>" + esc(w.tipo === "titolo" ? titolo : w.testo) + (w.freccia ? FRECCIA.replace(">", ' style="color:' + w.coloreFreccia + '">') : "") + "</span>";
        st.color = w.colore; st.textAlign = w.allinea; st.fontWeight = w.tipo === "titolo" ? 800 : w.grassetto ? 700 : 400;
        var t = el.firstChild, px = w.grandezza; st.fontSize = px + "px";
        if (el.clientHeight) while (px > 10 && (t.offsetHeight > w.h + 1 || t.scrollWidth > w.w + 1 || t.offsetWidth > w.w + 1)) st.fontSize = (px -= 1) + "px";
      }
    });
    [].forEach.call(stage.querySelectorAll(".w"), function (el) { if (!vivi[el.dataset.w]) el.remove(); });
  }
  function togliLibero() {
    [].forEach.call(stage.querySelectorAll(".w"), function (el) { el.remove(); });
    ["griglia", "timer"].forEach(function (id) {
      var el = document.getElementById(id);
      ["left", "top", "width", "height", "right", "bottom", "z-index", "--ht", "--timer-testo", "--timer-segno", "--timer-numero", "--timer-fondo"].forEach(function (k) { el.style.removeProperty(k); });
      el._firma = ""; if (id === "timer") el.className = "";
    });
  }
  /** la disposizione dei temi pronti tradotta in elementi liberi: posizioni misurate sullo schermo disegnato, quindi identiche */
  function misuraWidget() {
    var S = stage.getBoundingClientRect(), z = S.width / cfg.larghezza, out = [];
    function box(el) { var r = typeof el === "string" ? stage.querySelector(el) : el; if (!r) return null; r = r.getBoundingClientRect(); return r.width && r.height ? { x: (r.left - S.left) / z, y: (r.top - S.top) / z, w: r.width / z, h: r.height / z } : null; }
    function metti(id, tipo, b, prop) { if (b) out.push(Object.assign({ id: id, tipo: tipo }, b, prop)); }
    var scura = C.vuoleBianco(cfg.coloreFooter), chiaroTimer = C.vuoleBianco(cfg.coloreSfondo), f = box("#footer"), alto = cfg.posizioneFascia === "alto";
    var g = document.getElementById("griglia"), cta = stage.querySelector("#footer .cta"), segno = scura ? "#ffffff" : cfg.colorePrimario;
    // gli annunci stanno dietro a tutto: quello che ci si trascina sopra resta visibile
    metti("annunci", "annunci", { x: g.offsetLeft, y: g.offsetTop, w: g.offsetWidth, h: g.offsetHeight });
    metti("striscia", "riquadro", altTestata > 0 && { x: 0, y: 0, w: cfg.larghezza, h: altTestata }, { colore: cfg.coloreHeader });
    metti("titolo", "titolo", { x: cfg.margine + 10, y: 0, w: cfg.larghezza - 2 * cfg.margine - 20, h: Math.max(altTestata, Math.round(cfg.grandezzaTitolo * 1.7)) }, { colore: cfg.coloreTitolo, grandezza: cfg.grandezzaTitolo, allinea: { sinistra: "left", centro: "center", destra: "right" }[cfg.posizioneTitolo] });
    metti("fascia", "riquadro", f, { colore: cfg.coloreFooter });
    if (f && cfg.colorePrimario !== cfg.coloreFooter) metti("bordo", "riquadro", { x: 0, y: alto ? f.y + f.h - 8 : f.y, w: f.w, h: 8 }, { colore: cfg.colorePrimario });
    metti("skyline", "skyline", box("#footer .skyline"), { colore: cfg.coloreSkyline, opacita: cfg.opacitaSkyline });
    metti("logo", "logo", box("#footer .logo"), { stile: cfg.stileLogo });
    var t = cta && box(cta); if (t) t.w += 2;
    metti("testo", "testo", t, { testo: cfg.testoFooter, colore: scura ? "#ffffff" : cfg.coloreTesto, grandezza: cta ? Math.round(parseFloat(getComputedStyle(cta).fontSize)) : 26, allinea: "left", grassetto: true, freccia: true, coloreFreccia: segno });
    metti("qr", "qr", box("#footer .qr"), { colore: segno });
    var tm = document.getElementById("timer");
    metti("timer", "timer", tm.offsetHeight ? { x: tm.offsetLeft, y: tm.offsetTop, w: tm.offsetWidth, h: tm.offsetHeight } : { x: cfg.margine, y: g.offsetTop + g.offsetHeight - 64, w: g.offsetWidth, h: 64, nascosto: true }, { colore: chiaroTimer ? "#ffffff" : cfg.coloreSecondario, coloreSegno: cfg.colorePrimario });
    return C.widgetValidi(out);
  }
  var FRECCIA = '<span class="freccia"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>';
  function codiceQr() {
    if (cfg.qrImmagine) return '<img src="' + esc(cfg.qrImmagine) + '" alt="QR">';
    if (!cfg.qrUrl || !window.qrcode) return "";
    var q = qrcode(0, "M"); q.addData(cfg.qrUrl); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  /* striscia in alto: vuota, oppure con il titolo della pagina */
  function testata(titolo) {
    var h = document.getElementById("header");
    altTestata = titolo ? Math.max(cfg.altezzaHeader, Math.round(cfg.grandezzaTitolo * 1.7)) : cfg.altezzaHeader;
    stage.style.setProperty("--hh", altTestata);
    h.style.display = altTestata > 0 ? "" : "none";
    h.innerHTML = '<div class="h-conta" id="conta"></div>' + (titolo ? '<div class="titolo-pagina">' + esc(titolo) + "</div>" : "");
    var t = h.querySelector(".titolo-pagina"), px = cfg.grandezzaTitolo;
    if (t) while (px > 18 && t.scrollWidth > t.clientWidth) t.style.fontSize = (px -= 1) + "px"; // titolo lungo: si rimpicciolisce
  }

  function cornice() {
    var f = document.getElementById("footer");
    f.style.display = cfg.altezzaFooter > 0 ? "" : "none";
    var qr = codiceQr(), pezzi = {};
    pezzi.logo = cfg.logo ? '<span class="logo ' + esc(cfg.stileLogo) + '"><img src="' + esc(cfg.stileLogo === "bianco" ? cfg.logoBianco : cfg.logo) + '" alt="ProfessioneCasa"></span>' : "";
    var sotto = cfg.postoSkyline === "sotto"; // skyline in uno spazio suo, sotto logo, testo e QR
    pezzi.testo = '<div class="cta">' + esc(cfg.testoFooter) + FRECCIA + "</div>";
    pezzi.qr = qr ? '<div class="qr">' + qr + "</div>" : "";
    var ordine = String(cfg.ordineFascia).split(",").map(function (k) { return pezzi[k] || ""; });
    if (sotto && ordine[1] !== pezzi.qr) { // logo e testo vicini: uno sopra l'altro
      if (ordine[0] === pezzi.qr) ordine = [ordine[0], '<span class="col">' + ordine[1] + ordine[2] + "</span>"];
      else ordine = ['<span class="col">' + ordine[0] + ordine[1] + "</span>", ordine[2]];
    }
    f.innerHTML = skyline() + ordine.join("");
    f.className = sotto ? "libera" : "";
    f.style.setProperty("--k", Math.max(0.65, Math.min(1.5, cfg.altezzaFooter / 280)));
    if (sotto) { fasciaSuMisura(f); return; }
    // testo lungo: si rimpicciolisce finché sta nella fascia
    var t = f.querySelector(".cta"), px = parseFloat(getComputedStyle(t).fontSize);
    while (px > 14 && (t.offsetHeight > f.clientHeight - 24 || t.scrollWidth > t.clientWidth)) t.style.fontSize = (px -= 1) + "px";
  }
  /* fascia alta quanto basta perché logo, testo e QR non tocchino mai la sagoma della skyline (C.PROFILO_SKYLINE) */
  var PROFILO = C.PROFILO_SKYLINE, RAPPORTO_SKYLINE = C.RAPPORTO_SKYLINE;
  function fasciaSuMisura(f) {
    var ARIA = 20, k = parseFloat(f.style.getPropertyValue("--k")), cta = f.querySelector(".cta"), larg = cfg.larghezza * cfg.larghezzaSkyline / 100, alt = larg * RAPPORTO_SKYLINE;
    var x0 = cfg.posizioneSkyline === "destra" ? cfg.larghezza - larg : cfg.posizioneSkyline === "centro" ? (cfg.larghezza - larg) / 2 : 0;
    var visibile = !!f.querySelector(".skyline"), bordoSotto = cfg.posizioneFascia === "alto" ? 8 : 0;
    function minima() {
      var s = f.getBoundingClientRect(), z = s.width / cfg.larghezza || 1, h = 0;
      [].forEach.call(f.querySelectorAll(".logo, .cta, .qr"), function (e) {
        var r = e.getBoundingClientRect(), a = (r.left - s.left) / z - 12, b = (r.right - s.left) / z + 12, sotto = (r.bottom - s.top) / z, cima = 0;
        if (visibile) PROFILO.forEach(function (p, i) { if (x0 + larg * (i + 1) / 60 > a && x0 + larg * i / 60 < b) cima = Math.max(cima, p); });
        h = Math.max(h, sotto + ARIA + cima / 100 * alt);
      });
      return Math.ceil(h) + bordoSotto;
    }
    // il testo può andare a capo in più modi: si tiene quello che lascia la fascia più bassa
    var meglio = null;
    [800, 600, 520, 440, 360, 280].forEach(function (w) {
      cta.style.maxWidth = Math.round(w * k) + "px";
      var h = minima(); if (!meglio || h < meglio.h - 4) meglio = { h: h, w: cta.style.maxWidth };
    });
    cta.style.maxWidth = meglio.w;
    stage.style.setProperty("--fh", altFascia = meglio.h);
  }
  /* il file skyline.svg è rosso: per gli altri colori si usa come maschera (il bianco con un filtro, che funziona anche da file://) */
  function skyline() {
    if (!cfg.skyline || !(cfg.opacitaSkyline > 0)) return "";
    var st = "opacity:" + cfg.opacitaSkyline;
    var alt = cfg.larghezza * cfg.larghezzaSkyline / 100 * RAPPORTO_SKYLINE;
    st += (cfg.larghezzaSkyline === 100 ? ";left:-4px;right:auto;transform:none;width:calc(100% + 8px)" : ";width:" + cfg.larghezzaSkyline + "%") + // a tutta larghezza esce di un filo: il disegno ha un margine vuoto ai lati
      (cfg.postoSkyline === "dietro" && alt > cfg.altezzaFooter - 8 ? ";bottom:" + Math.round(cfg.altezzaFooter - 8 - alt) + "px" : ""); // più alta della fascia: si vedono i tetti, non la base
    return sagoma(cfg.coloreSkyline, esc(cfg.posizioneSkyline), st);
  }
  function sagoma(colore, classe, st) {
    var c = String(colore).toLowerCase(), cl = "skyline " + classe;
    if (c !== "#e21e1c" && c !== "#ffffff") {
      var u = "url('" + encodeURI(cfg.skyline) + "')";
      return '<span class="' + cl + ' maschera" style="' + st + ";background:" + esc(c) + ";-webkit-mask-image:" + u + ";mask-image:" + u + '"></span>';
    }
    return '<img class="' + cl + '" src="' + esc(cfg.skyline) + '" alt="" style="' + st + (c === "#ffffff" ? ";filter:brightness(0) invert(1)" : "") + '">';
  }

  /* layout scheda: statico = prima foto grande e ferma; dinamico = slider con movimento */
  function statico(a) { return /^STAT/i.test(String((a.campi && a.campi.LAYOUT) || cfg.layout)); }

  function urlFoto(u) { return /^(https?:|data:|blob:|\/)/.test(u) ? u : cfg.baseFoto + u; }

  /* ---------------- schede ---------------- */
  /** hFoto: altezza della foto decisa per tutta la pagina; senza, la scheda serve solo a misurare quanto testo c'è */
  function scheda(a, i, w, h, larga, hFoto) {
    var orizz = w / h > 1.9;
    var u = orizz ? Math.min(h / 250, (w * 0.48) / 300) : Math.min(h / 300, w / 480);
    u = Math.max(0.75, Math.min(u, 2.2));
    var car = C.caratteristiche(a.campi, cfg.caratteristiche, cfg.maxIcone);
    var prezzo = cfg.mostraPrezzo ? C.formatPrezzo(a) : "";
    var stato = cfg.mostraStato ? C.ETICHETTE_STATO[a.stato] || "" : "";
    var foto = (a._foto || a.foto || []).map(urlFoto);
    var slides = foto.map(function (u, k) { return '<i class="slide' + (k === 0 ? " on" : "") + (foto.length === 1 ? " sola" : "") + '" style="background-image:url(\'' + encodeURI(u) + '\')"></i>'; }).join("");
    // titolo in grassetto: zona e via
    var zona = a.campi.ZONA && (a.indirizzo || "").toLowerCase().indexOf(String(a.campi.ZONA).toLowerCase()) < 0 ? a.campi.ZONA : "";
    // ordine: Comune - Zona - Via (es. "Latina - Centro - Via Gelasio Caetani, 10")
    var base = a.indirizzo || a.campi.COMUNE || "", pz = base.split(" - ");
    var luogo = (zona ? (pz.length > 1 ? [pz[0], zona].concat(pz.slice(1)) : [a.campi.COMUNE && base.indexOf(a.campi.COMUNE) < 0 ? a.campi.COMUNE : "", zona, base]) : [base]).filter(Boolean).join(" - ") || a.titolo || "Immobile";
    var tipologia = a.campi.TIPOLOGIA || "Immobile";
    var compatta = h < 520;
    // descrizione: taglio netto a cfg.maxDescrizione caratteri
    var fermo = hFoto > 0 && statico(a) && !orizz && foto.length > 0;
    var descr = cfg.mostraDescrizione && a.descrizione && (orizz || h >= 440) ? C.estratto(a.descrizione, cfg.maxDescrizione) : "";
    // dimensiona il testo (u) perché indirizzo, tipologia, descrizione e icone stiano tutti nella scheda
    function serve(u, conDescr) {
      var largo = (orizz ? w * 0.48 : w) - 36 * u;
      var rTitolo = Math.min(2, Math.ceil(luogo.length * 22 * u * 0.56 / largo));
      var rDescr = conDescr ? Math.ceil(descr.length * 15 * u * 0.5 / largo) : 0;
      var icone = car.length ? righeIcone(u, largo) * 26 * u + 6 * u : 0;
      var voci = 2 + (rDescr ? 1 : 0) + (icone ? 1 : 0);
      return 34 * u + (voci - 1) * 8 * u + rTitolo * 22 * u * 1.2 + 26 * u + rDescr * 15 * u * 1.45 + icone + (prezzo && orizz ? 40 * u : 0);
    }
    function righeIcone(u, largo) { // larghezza stimata delle icone (al 80%) -> quante righe servono
      var tot = car.reduce(function (t, x) { return t + (40 + x.testo.length * 6.6) * u * 0.85; }, 0);
      return Math.max(1, Math.ceil(tot / largo));
    }
    var spazio = orizz ? h : h * (1 - cfg.proporzioneFoto);
    var mos = fermo ? mosaico(foto, w, hFoto, u) : null;
    if (mos) spazio = h - hFoto;
    // il testo non scende sotto 0.95: se manca spazio si accorcia la descrizione (righe), non le scritte
    while (u > 0.95 && serve(u, !!descr) > spazio) u -= 0.05;
    var largoD = (orizz ? w * 0.48 : w) - 36 * u;
    var righeD = cfg.righeDescrizione > 0 ? cfg.righeDescrizione : Math.ceil(descr.length * 15 * u * 0.5 / largoD) + 1;
    if (descr && serve(u, true) > spazio) {
      var libere = Math.floor((spazio - serve(u, false) - 8 * u) / (15 * u * 1.45));
      if (libere >= 2) righeD = Math.min(righeD, libere); else descr = ""; // proprio non entra: meglio le icone della descrizione
    }
    return '<article class="scheda' + (orizz ? " orizz" : "") + (stato ? " stato-" + C.slug(a.stato) : "") + '" style="--u:' + u.toFixed(3) + ";animation-delay:" + i * 120 + "ms" + (larga ? ";grid-column:1/-1" : "") + '">' +
      (mos ? mos.apri : '<div class="foto' + (cfg.panFoto ? " pan" : "") + '">' + slides) +
        '<span class="badge ' + (a.contratto === "AFFITTO" ? "affitto" : "vendita") + '">' + (a.contratto === "AFFITTO" ? "Affitto" : "Vendita") + "</span>" +
        (stato ? '<span class="nastro">' + esc(stato) + "</span>" : "") +
        (a.campi.CLASSE_ENERGETICA ? '<span class="classe"><span class="ce-et">Classe<br>energetica</span><b>' + esc(a.campi.CLASSE_ENERGETICA) + "</b></span>" : "") +
        (prezzo && !orizz ? '<div class="prezzo">' + esc(prezzo) + "</div>" : "") +
      "</div>" + (mos ? mos.chiudi : "") +
      '<div class="corpo">' +
        (prezzo && orizz ? '<div class="prezzo-o">' + esc(prezzo) + "</div>" : "") +
        '<div class="indirizzo">' + esc(luogo) + "</div>" +
        '<div class="tipo"><span class="tipologia">' + esc(tipologia) + "</span>" + "</div>" +
        (descr ? '<div class="descr" style="-webkit-line-clamp:' + righeD + '">' + esc(descr) + "</div>" : "") +
        (car.length ? '<div class="icone' + (compatta ? " compatta" : "") + '">' + car.map(function (x) { return '<span class="icona' + (x.no ? " no" : "") + '"><i>' + x.icona + "</i><span>" + esc(x.testo) + "</span></span>"; }).join("") + "</div>" : "") +
      "</div></article>";
  }

  /* STATICO: foto 1 in 16:9 + miniature a mosaico.
     Sotto quando c'è altezza (le miniature riempiono lo spazio libero), altrimenti a destra. */
  function mcd(a, b) { return b ? mcd(b, a % b) : a; }
  function mosaico(foto, w, maxH, u) {
    var g = Math.round(6 * u), mini = foto.slice(1), n = mini.length;
    var bg = function (x) { return "background-image:url('" + encodeURI(x) + "')"; };
    var mh = Math.round(w * 9 / 16), L;
    // quante righe di miniature: quelle che le rendono più vicine al 4:3 riempiendo lo spazio libero
    var righe = 1, k = n, th = 0, meglio = 1e9;
    for (var r = 1; r <= Math.min(n, 3); r++) {
      var kk = Math.ceil(n / r), tw = (w - (kk - 1) * g) / kk, t = Math.min(Math.floor((maxH - mh - g * r) / r), Math.round(tw));
      var sc = t > 0 ? Math.abs(Math.log((tw / t) / (4 / 3))) : 1e9;
      if (sc < meglio) { meglio = sc; righe = r; k = kk; th = t; }
    }
    if (!n) L = { tipo: "sola", h: Math.min(mh, Math.max(120, Math.round(maxH))) };
    else if (th >= 70 * u) {
      // righe bilanciate (es. 5 = 3 + 2): ogni riga riempie tutta la larghezza
      var conti = [], resti = n;
      for (var rr = righe; rr > 0; rr--) { var c = Math.ceil(resti / rr); conti.push(c); resti -= c; }
      var colonne = conti.reduce(function (m, c) { return m % c ? m * c / mcd(m, c) : m; }, 1), span = [];
      conti.forEach(function (c) { for (var q = 0; q < c; q++) span.push(colonne / c); });
      L = { tipo: "sotto", span: span, h: mh + righe * (th + g), stile: "grid-template-columns:repeat(" + colonne + ",1fr);grid-template-rows:minmax(0,1fr) repeat(" + righe + "," + th + "px)" };
    }
    else { // a destra: foto 1 a sinistra in 16:9, miniature in colonna (2 colonne se sono tante)
      var col = n > 4 || (maxH - g * (n - 1)) / n < 50 ? 2 : 1, q = col === 2 ? 0.66 : 0.75, mw;
      do { mw = Math.round((w - g) * q); q -= 0.03; } while (mw * 9 / 16 > maxH && q > 0.55);
      L = { tipo: "dx", span: mini.map(function (_, j) { return col === 2 && n % 2 && j === n - 1 ? 2 : 1; }), h: Math.round(mw * 9 / 16), stile: "grid-template-columns:" + mw + "px" + (col === 2 ? " 1fr" : "") + " 1fr;grid-template-rows:repeat(" + Math.ceil(n / col) + ",1fr)" };
    }
    if (L.tipo === "sola") L.stile = "grid-template-columns:1fr;grid-template-rows:1fr";
    L.h = maxH; // il mosaico occupa lo stesso spazio della foto nelle altre schede: quello che avanza va alla foto grande
    return {
      h: L.h,
      apri: '<div class="mosaico ' + L.tipo + '" style="height:' + L.h + "px;gap:" + g + "px;" + L.stile + '"><div class="foto principale" style="' + bg(foto[0]) + '">',
      chiudi: mini.map(function (x, j) { var sp = L.span && L.span[j] > 1 ? ";grid-column:span " + L.span[j] : ""; return '<i style="' + bg(x) + sp + '"></i>'; }).join("") + "</div>"
    };
  }

  // tutto ciò che cambia l'aspetto delle schede: spostando un altro elemento non serve ridisegnarle
  var firmaGriglia = "";
  function firmaDi(p) { var v = Object.assign({}, layoutDi(p)), a = areaGriglia(); delete v.widget; return JSON.stringify([p, a.w, a.h, v]); }
  function layoutDi(p) { return (infoPagine[p] && infoPagine[p].layout) || layoutGenerale; }
  function mostraPagina(p) {
    var g = document.getElementById("griglia");
    applicaLayout(layoutDi(p)); // ogni pagina può avere il suo
    stage.classList.remove("cambio");
    var titolo = (infoPagine[p] && infoPagine[p].titolo) || "";
    if (widget) libero(titolo); else testata(titolo);
    var items = listaPagine[p] || [];
    var area = areaGriglia();
    firmaGriglia = firmaDi(p);
    stage.style.setProperty("--tm", area.timer);
    if (!items.length) { g.innerHTML = '<div class="msg">Nessun annuncio disponibile</div>'; aggiornaConta(); return; }
    var gr = C.griglia(items.length, widget && area.w < 620 ? 1 : cfg.maxColonne);
    g.style.gridTemplateColumns = "repeat(" + gr.colonne + ",1fr)";
    g.style.gridTemplateRows = "repeat(" + gr.righe + ",1fr)";
    var cw = (area.w - (gr.colonne - 1) * cfg.spaziatura) / gr.colonne;
    var ch = (area.h - (gr.righe - 1) * cfg.spaziatura) / gr.righe;
    var disegna = function (a, i, hFoto) { var larga = gr.ultimaLarga && i === items.length - 1; return scheda(a, i, larga ? area.w : cw, ch, larga, hFoto); };
    g.innerHTML = items.map(function (a, i) { return disegna(a, i, 0); }).join("");
    stringiIcone(g);
    pareggiaFoto(g, items, ch, disegna);
    aggiornaConta();
    avviaTimer();
    avviaSlider();
  }

  /** la parte scritta prende in tutte le schede l'altezza di quella più lunga, così le foto occupano tutte lo stesso spazio.
      Se una sola scheda è molto più lunga delle altre si riducono un po' le sue scritte, non le foto di tutta la pagina */
  function pareggiaFoto(g, items, ch, disegna) {
    var s = g.querySelectorAll(".scheda"), alto = 0, ridotto = 0, alte = [], k;
    var leggiU = function (x) { return parseFloat(x.style.getPropertyValue("--u")); };
    var scrivi = function (x, u) { // cambia la grandezza delle scritte e ricalcola le righe delle icone
      x.style.setProperty("--u", u.toFixed(3));
      Array.prototype.forEach.call(x.querySelectorAll(".icone"), function (r) { r.style.removeProperty("--ki"); });
      stringiIcone(x);
    };
    var adatta = function (x, c, u, troppo) { // prima scritte un po' più piccole, poi meno righe di descrizione: mai una riga a metà
      var d = c.querySelector(".descr"), min = d ? Math.max(0.72, u * 0.88) : 0.72;
      while (u > min && troppo()) scrivi(x, u -= 0.03);
      var righe = d ? parseInt(d.style.webkitLineClamp, 10) : 0;
      while (righe > 1 && troppo()) d.style.webkitLineClamp = --righe;
    };
    for (k = 0; k < s.length; k++) if (!s[k].classList.contains("orizz")) {
      var u0 = leggiU(s[k]);
      alte.push(s[k].querySelector(".corpo").offsetHeight);
      scrivi(s[k], u0 * 0.88); ridotto = Math.max(ridotto, s[k].querySelector(".corpo").offsetHeight); scrivi(s[k], u0);
    }
    alte.sort(function (a, b) { return a - b; });
    alto = alte.length ? Math.max(alte[Math.floor(alte.length / 2)], ridotto) : 0;
    // schede in orizzontale: la foto è già sempre il 52% della larghezza, qui si sistemano solo i testi
    alto = cfg.altezzaTesto || Math.min(Math.ceil(alto), Math.floor(ch * (1 - cfg.proporzioneFoto)));
    for (k = 0; k < s.length; k++) {
      if (s[k].classList.contains("orizz")) {
        var co = s[k].querySelector(".corpo"), de = co.querySelector(".descr");
        co.style.justifyContent = "flex-start"; if (de) de.style.flex = "none";
        adatta(s[k], co, leggiU(s[k]), function () { return co.scrollHeight > co.clientHeight; });
        co.style.justifyContent = ""; if (de) de.style.flex = "";
        continue;
      }
      if (statico(items[k]) && s[k].querySelector(".slide")) { // mosaico: ridisegnato nello spazio deciso
        var t = document.createElement("div"); t.innerHTML = disegna(items[k], k, ch - alto);
        g.replaceChild(t.firstChild, s[k]); stringiIcone(g.children[k]);
      }
      var c = g.children[k].querySelector(".corpo"), u = leggiU(g.children[k]);
      // indirizzo lungo, descrizione o tante icone: si riducono le scritte, non la foto
      c.style.flex = "none"; // altezza naturale
      adatta(g.children[k], c, u, function () { return c.offsetHeight > alto; });
      c.style.flex = "0 0 " + alto + "px";
    }
  }

  /* icone su una sola riga: se non ci stanno, rimpicciolisce testo e icone finché entrano */
  function stringiIcone(g) {
    Array.prototype.forEach.call(g.querySelectorAll(".icone"), function (r) {
      var k = 1;
      var su = function () { return r.lastElementChild.offsetTop > r.firstElementChild.offsetTop + 2; }; // va a capo?
      while (su() && k > 0.86) { k -= 0.04; r.style.setProperty("--ki", k.toFixed(2)); }
      if (su()) r.style.setProperty("--ki", "1"); // non entra comunque in una riga: due righe a grandezza piena
    });
  }

  function aggiornaConta() {
    var n = listaPagine.length, el = document.getElementById("conta");
    if (el) el.innerHTML = n > 1 ? "<b>" + (pagina + 1) + "</b>/" + n : "";
    var t = document.getElementById("timer");
    var tolto = widget && !widget.some(function (w) { return w.tipo === "timer" && !w.nascosto; });
    t.style.display = (widget || cfg.mostraTimer) && !tolto && (n > 1 || cfg.editor) ? "" : "none";
    if (n > 1) t.querySelector(".pallini").innerHTML = listaPagine.map(function (_, k) { return "<i" + (k === pagina ? ' class="on"' : "") + "></i>"; }).join("");
  }

  function secondi() { return durate[pagina] > 0 ? durate[pagina] : cfg.secondiPagina; }
  /* timer visibile: barra che si riempie + secondi mancanti */
  function avviaTimer() {
    clearInterval(tTimer);
    if (cfg.editor) { document.querySelector("#timer .sec").textContent = secondi(); document.querySelector("#timer .barra i").style.width = "40%"; return; }
    if (listaPagine.length < 2) return;
    inizioPagina = Date.now();
    var t = document.getElementById("timer"), barra = t.querySelector(".barra i"), sec = t.querySelector(".sec");
    barra.style.transition = "none"; barra.style.width = "0%";
    void barra.offsetWidth;
    barra.style.transition = "width " + secondi() + "s linear"; barra.style.width = "100%";
    var tick = function () {
      var r = Math.max(0, Math.ceil(secondi() - (Date.now() - inizioPagina) / 1000));
      sec.textContent = r;
    };
    tick(); tTimer = setInterval(tick, 250);
  }

  /* slider foto: ogni scheda mostra le sue foto una dopo l'altra (pan orizzontale + dissolvenza) */
  var tSlider = [];
  function avviaSlider() {
    tSlider.forEach(function (t) { clearTimeout(t); clearInterval(t); });
    tSlider = [];
    // durate già calcolate (niente calc() sui tempi: alcuni browser dei player non lo supportano)
    stage.style.setProperty("--sfd", (cfg.secondiFoto + 1.6) + "s");
    stage.style.setProperty("--sfs", (cfg.secondiFoto * 2.5) + "s");
    Array.prototype.forEach.call(document.querySelectorAll("#griglia .foto"), function (box, i) {
      var sl = box.querySelectorAll(".slide");
      if (sl.length < 2) return;
      var k = 0;
      tSlider.push(setTimeout(function () {
        tSlider.push(setInterval(function () {
          var prima = sl[k];
          k = (k + 1) % sl.length;
          Array.prototype.forEach.call(sl, function (x) { x.classList.remove("out"); });
          prima.classList.remove("on"); prima.classList.add("out");
          sl[k].classList.remove("on"); void sl[k].offsetWidth; sl[k].classList.add("on");
        }, cfg.secondiFoto * 1000));
      }, i * cfg.sfasamentoFoto * 1000));
    });
  }

  function avviaRotazione() {
    clearTimeout(tPagina);
    var g = document.getElementById("griglia"); g.classList.remove("uscita");
    if (listaPagine.length < 2 || cfg.editor) return;
    tPagina = setTimeout(function () {
      g.classList.add("uscita");
      if (JSON.stringify(layoutDi((pagina + 1) % listaPagine.length) || null) !== firmaLayout) stage.classList.add("cambio"); // cambia anche la cornice: sfuma con le schede
      tPagina = setTimeout(function () { pagina = (pagina + 1) % listaPagine.length; mostraPagina(pagina); avviaRotazione(); }, 1000);
    }, secondi() * 1000);
  }

  /* ---------------- dati ---------------- */
  function filtra(lista) {
    var cv = cfg.contrattiVisibili.toUpperCase().split(","), sv = cfg.statiVisibili.toUpperCase().split(",").map(function (s) { return s.trim(); });
    return lista.filter(function (a) { return a.attivo !== false && a.schermo !== false && cv.indexOf(a.contratto) >= 0 && sv.indexOf(a.stato) >= 0; });
  }
  function usaDati(d) {
    layoutGenerale = (d && d.layout) || null; infoPagine = [];
    applicaLayout(layoutGenerale);
    tutti = filtra((d && d.annunci) || []);
    listaPagine = []; durate = [];
    // pagine decise dal gestionale: {secondi, annunci: [id]}; se non ce ne sono, rotazione automatica
    ((d && d.pagine) || []).forEach(function (p) {
      var l = p.annunci.map(function (id) { return tutti.filter(function (a) { return a.id === id; })[0]; }).filter(Boolean);
      if (l.length) { listaPagine.push(l); durate.push(p.secondi); infoPagine.push({ titolo: p.titolo, layout: p.layout }); }
    });
    if (!listaPagine.length) listaPagine = C.pagine(tutti, Math.max(1, cfg.maxPerPagina), cfg.bilanciaPagine);
    // foto: la prima (di solito il palazzo) sempre per prima, le altre pescate a caso
    tutti.forEach(function (a) {
      var f = (a.foto || []).slice(), resto = f.slice(1);
      for (var j = resto.length - 1; j > 0; j--) { var r = Math.floor(Math.random() * (j + 1)), t = resto[j]; resto[j] = resto[r]; resto[r] = t; }
      a._foto = f.slice(0, 1).concat(cfg.fotoCasuali ? resto : f.slice(1)).slice(0, Math.max(1, cfg.fotoPerScheda));
      if (statico(a)) a._foto = f.slice(0, Math.max(1, cfg.fotoMosaico)); // statico: ordine originale, 1 per prima
      a._foto.forEach(function (u) { (new Image()).src = urlFoto(u); });
    });
    if (pagina >= listaPagine.length) pagina = 0;
    mostraPagina(pagina);
    avviaRotazione();
  }
  // Caricamento con <script>: funziona anche da file:// e da un altro server (nessun CORS richiesto)
  var ultimaFirma = "", programmi = "";
  function caricaDati() {
    var s = document.createElement("script");
    s.src = cfg.dati + (cfg.dati.indexOf("?") < 0 ? "?" : "&") + "t=" + Date.now();
    s.onload = function () {
      s.remove();
      // programmi aggiornati sul server: ricarica la pagina (solo sullo schermo, mai nelle anteprime)
      var v = window.PC_DATI && window.PC_DATI.programmi;
      if (v && programmi && v !== programmi) { location.reload(); return; }
      programmi = v || programmi;
      var firma = JSON.stringify(window.PC_DATI); // dati identici: la pagina in corso continua senza ripartire
      if (firma !== ultimaFirma) { ultimaFirma = firma; usaDati(window.PC_DATI); }
    };
    s.onerror = function () { s.remove(); if (!tutti.length) document.getElementById("griglia").innerHTML = '<div class="msg">Dati annunci non raggiungibili<br><small>' + esc(cfg.dati) + "</small></div>"; };
    document.head.appendChild(s);
  }

  leggiConfig();
  pagina = cfg.paginaIniziale | 0;
  stile(); cornice(); testata("");
  addEventListener("resize", adatta);
  if (window.PC_DATI) usaDati(window.PC_DATI); else caricaDati();
  if (cfg.aggiornaMinuti > 0) setInterval(caricaDati, cfg.aggiornaMinuti * 60000);

  // Anteprima dal builder: postMessage({pcConfig, pcDati})
  /** quanto si legge davvero della descrizione di un annuncio, in ogni pagina in cui compare (lo chiede il gestionale) */
  function misuraTesto(id) {
    var out = [];
    listaPagine.forEach(function (l, p) {
      var i = l.map(function (a) { return a.id; }).indexOf(id); if (i < 0) return;
      mostraPagina(p);
      var s = document.querySelectorAll("#griglia .scheda")[i], d = s.querySelector(".descr"), r = { annunci: l.length, letti: 0, tutto: false, w: s.offsetWidth, h: s.offsetHeight, testo: s.classList.contains("orizz") ? 0 : s.querySelector(".corpo").offsetHeight };
      if (d) {
        var t = d.firstChild, n = t.length, fondo = d.getBoundingClientRect().bottom + 2, g = document.createRange(), a = 0, b = n;
        while (a < b) { var m = Math.ceil((a + b) / 2); g.setStart(t, m - 1); g.setEnd(t, m); if (g.getBoundingClientRect().bottom <= fondo) a = m; else b = m - 1; }
        var tagliato = t.data.charAt(n - 1) === "…" && l[i].descrizione.trim().slice(-1) !== "…";
        r.letti = Math.min(a, tagliato ? n - 1 : n); r.tutto = a >= n && !tagliato;
      }
      out.push(r);
    });
    return out;
  }

  addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window.parent || !d || (!d.pcConfig && !d.pcDati && !d.pcLayout)) return; // solo dalla pagina che incorpora lo smart object
    if (d.pcLayout) { // solo colori e posizioni: resta sulla stessa pagina
      layoutGenerale = d.pcLayout;
      if (d.pcPagina != null) pagina = Math.max(0, Math.min(listaPagine.length - 1, d.pcPagina | 0));
      applicaLayout(layoutDi(pagina));
      if (widget && firmaGriglia === firmaDi(pagina)) { libero((infoPagine[pagina] && infoPagine[pagina].titolo) || ""); aggiornaConta(); }
      else mostraPagina(pagina);
      stage.classList.add("ferma");
      if (d.pcMisura) ev.source.postMessage({ pcMisura: d.pcMisura, widget: widget || misuraWidget() }, ev.origin);
      return;
    }
    if (d.pcConfig) { cfg = base; applica(d.pcConfig); firmaLayout = ""; }
    if (d.pcDati) window.PC_DATI = d.pcDati;
    pagina = 0;
    usaDati(window.PC_DATI);
    if (d.pcTesto) (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
      ev.source.postMessage({ pcTesto: d.pcTesto, giro: d.giro, pagine: misuraTesto(d.pcTesto) }, ev.origin);
      clearInterval(tTimer); clearTimeout(tPagina); clearInterval(tPagina); // qui serve solo la misura
    });
  });
})();
