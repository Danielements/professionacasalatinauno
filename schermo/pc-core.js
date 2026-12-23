/*!
 * ProfessioneCasa - nucleo condiviso (browser + Node)
 * - interpreta la struttura cartelle del NAS (SCHERMO/CONTRATTO/STATO/IMMOBILE/...)
 * - estrae i dati dell'annuncio dal testo (tag [CHIAVE,valore] + riconoscimento automatico)
 * - calcola la griglia adattiva (1..8 annunci)
 * - icone e formattazione
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PCCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ================================================================ *
   *  STRUTTURA CARTELLE
   * ================================================================ */
  // Riconoscimento tollerante (nomi normalizzati: maiuscolo, senza accenti, spazi singoli)
  function contrattoDa(nome) {
    var n = norm(nome);
    if (/^(AFFITT|LOCAZ|LOCAT|IN AFFITTO)/.test(n)) return "AFFITTO";
    if (/^(VENDIT|VENDITE|IN VENDITA)/.test(n)) return "VENDITA";
    return "";
  }
  function statoDa(nome) {
    var n = norm(nome);
    if (/TRATTATIV|PROPOST|OPZIONAT|RISERVAT/.test(n)) return "IN TRATTATIVA";
    if (/^VENDUT/.test(n)) return "VENDUTO";
    if (/^(AFFITTAT|LOCAT|NOLEGGIAT)/.test(n)) return "AFFITTATO";
    if (/DISPONIBIL|^DA (AFFITTARE|VENDERE|LOCARE)|^IN (VENDITA|AFFITTO)|^ATTIV|^LIBER/.test(n)) return "DISPONIBILE";
    return "";
  }
  // Cartelle di sistema da ignorare ovunque (Synology, Windows, macOS)
  var RE_SISTEMA = /^(@eadir|@tmp|@recycle|#recycle|#snapshot|\.|~\$|thumbs\.db$|desktop\.ini$|\$recycle\.bin$|system volume information$)/i;
  function eDiSistema(parti) { for (var i = 0; i < parti.length; i++) if (RE_SISTEMA.test(parti[i])) return true; return false; }
  var RE_IMG = /\.(jpe?g|png|webp)$/i;
  var RE_SENZA_LOGO = /senza[\s_-]*logo/i;
  var RE_CON_LOGO = /con[\s_-]*logo/i;
  var PRIORITA_TESTO = { txt: 1, docx: 2, rtf: 3, pdf: 4 };

  function norm(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[_\s]+/g, " ").trim().toUpperCase();
  }

  /** "FOTO VIA APPIA 12" -> "Via Appia 12" */
  function indirizzoDaCartella(nome) {
    // via i caratteri "privati" U+F000-U+F0FF (spazi/punti finali convertiti da SMB/Mac) e gli spazi in fondo
    var s = String(nome).replace(/[\uF000-\uF0FF]/g, " ").replace(/^\s*foto\s*[-_:]*\s*/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    return s.toLowerCase().replace(/(^|[\s'’(\/-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(Di|De|Del|Della|Dei|Degli|Delle|Da|Dal|E|In|A)\b(?!\s*\d)/g, function (w) { return w.toLowerCase(); })
      .replace(/^(\p{L})/u, function (c) { return c.toUpperCase(); });
  }

  function slug(s) {
    return norm(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  }

  /**
   * Raggruppa un elenco di file (percorsi relativi alla cartella SCHERMO, separati da "/") in immobili.
   * Ogni file: { path: "VENDITA/DA VENDERE/FOTO VIA ROMA 1/senza logo/1.jpg", size, ref }
   * ref = qualunque cosa serva al chiamante per leggere il file (File del browser, percorso Node...).
   *
   * Regole:
   *  - livello 1: AFFITTO / VENDITA (nomi tolleranti)
   *  - livello 2 (facoltativo): stato (DISPONIBILE, DA VENDERE, DA AFFITTARE, IN TRATTATIVA, VENDUTO...)
   *  - l'immobile è la cartella che contiene "senza logo", risalendo finché la cartella superiore
   *    non contiene altri immobili (così regge livelli in più, es. IMMOBILE/FOTO VIA.../senza logo)
   *  - senza nessuna cartella "senza logo": immobile = prima cartella sotto lo stato
   */
  function raggruppaImmobili(files) {
    var avvisi = [], voci = [], statiSconosciuti = {};
    files.forEach(function (f) {
      var parti = f.path.split("/").filter(Boolean);
      var iS = parti.map(norm).lastIndexOf("SCHERMO");
      if (iS >= 0) parti = parti.slice(iS + 1);
      if (eDiSistema(parti) || parti.length < 3) return;
      var contratto = contrattoDa(parti[0]);
      if (!contratto) return;
      var stato = statoDa(parti[1]), base = 1, statoCartella = "";
      if (stato) { statoCartella = parti[1]; base = 2; }
      else { stato = "DISPONIBILE"; statiSconosciuti[parti[0] + "/" + parti[1]] = 1; }
      if (parti.length < base + 2) return; // serve almeno IMMOBILE/file
      voci.push({ f: f, parti: parti, contratto: contratto, stato: stato, statoCartella: statoCartella, base: base });
    });

    // 1) ancore: cartelle che contengono "senza logo" (percorso completo come chiave)
    var ancore = {};
    voci.forEach(function (v) {
      for (var k = v.base; k < v.parti.length - 1; k++) {
        if (RE_SENZA_LOGO.test(v.parti[k]) && k > v.base) { ancore[v.parti.slice(0, k).join("/")] = v; break; }
      }
    });
    // 2) radice di ogni ancora: si risale finché il genitore contiene una sola ancora e resta sotto lo stato
    var listaAncore = Object.keys(ancore);
    function quanteSotto(pref) { var n = 0; listaAncore.forEach(function (a) { if (a === pref || a.indexOf(pref + "/") === 0) n++; }); return n; }
    var radici = {};
    listaAncore.forEach(function (a) {
      var v = ancore[a], seg = a.split("/"), r = seg.length;
      while (r - 1 > v.base && quanteSotto(seg.slice(0, r - 1).join("/")) === 1) r--;
      radici[seg.slice(0, r).join("/")] = { v: v, ancora: seg[seg.length - 1] };
    });
    var chiaviRadici = Object.keys(radici).sort(function (x, y) { return y.length - x.length; });

    var mappa = {}, ordine = [];
    voci.forEach(function (v) {
      var p = v.parti.join("/"), radice = null;
      for (var i = 0; i < chiaviRadici.length; i++) if (p.indexOf(chiaviRadici[i] + "/") === 0) { radice = chiaviRadici[i]; break; }
      if (!radice) radice = v.parti.slice(0, v.base + 1).join("/"); // nessun "senza logo": prima cartella sotto lo stato
      var imm = mappa[radice];
      if (!imm) {
        var seg = radice.split("/"), cartella = seg[seg.length - 1];
        var ancora = radici[radice] ? radici[radice].ancora : "";
        // l'indirizzo è nella cartella "FOTO …" oppure nel nome con un numero civico
        var nomeIndirizzo = /^foto\b/i.test(ancora) || (!/\d/.test(cartella) && /\d/.test(ancora)) ? ancora : cartella;
        imm = mappa[radice] = {
          id: slug(seg.join(" ")),
          contratto: v.contratto, stato: v.stato, cartellaStato: v.statoCartella,
          cartella: seg.slice(v.base).join("/"), indirizzo: indirizzoDaCartella(nomeIndirizzo),
          fotoSenzaLogo: [], fotoAltre: [], testi: []
        };
        ordine.push(radice);
      }
      var interno = p.slice(radice.length + 1).split("/"), nome = interno[interno.length - 1];
      var sottocartelle = interno.slice(0, -1).join("/");
      if (RE_IMG.test(nome)) {
        if (RE_SENZA_LOGO.test(sottocartelle)) imm.fotoSenzaLogo.push(v.f);
        else if (!RE_CON_LOGO.test(sottocartelle)) imm.fotoAltre.push(v.f);
      } else {
        var est = (nome.split(".").pop() || "").toLowerCase();
        if (PRIORITA_TESTO[est]) imm.testi.push({ file: v.f, est: est, profondita: interno.length });
        else if (est === "doc") avvisi.push("Formato .doc non leggibile, salvarlo come .docx: " + v.f.path);
      }
    });
    Object.keys(statiSconosciuti).forEach(function (s) { avvisi.push("Cartella non riconosciuta come stato, trattata come immobile disponibile: " + s); });

    var lista = ordine.map(function (k) {
      var imm = mappa[k];
      var perNome = function (a, b) { return a.path.localeCompare(b.path, "it", { numeric: true }); };
      imm.foto = (imm.fotoSenzaLogo.length ? imm.fotoSenzaLogo : imm.fotoAltre).sort(perNome);
      if (!imm.fotoSenzaLogo.length) avvisi.push("Nessuna cartella 'senza logo' per " + imm.cartella + (imm.foto.length ? ": uso le altre foto" : ": nessuna foto"));
      imm.testi.sort(function (a, b) { return (a.profondita - b.profondita) || (PRIORITA_TESTO[a.est] - PRIORITA_TESTO[b.est]); });
      imm.testo = imm.testi[0] || null;
      if (!imm.testo) avvisi.push("Nessun testo (txt/docx/pdf) per " + imm.cartella);
      delete imm.fotoSenzaLogo; delete imm.fotoAltre;
      return imm;
    }).filter(function (imm) {
      if (!imm.foto.length && !imm.testo) { avvisi.push("Ignorata (né foto né testo): " + imm.cartella); return false; }
      return true;
    });
    return { immobili: lista, avvisi: avvisi };
  }

  /* ================================================================ *
   *  ESTRAZIONE TESTO DA FORMATI
   * ================================================================ */
  // Mac Roman (file .txt salvati da vecchie app Mac / TextEdit "Occidentale (Mac)")
  var MAC_ROMAN = "ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»…\u00A0ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uF8FFÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ";
  function decodificaMacRoman(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += bytes[i] < 128 ? String.fromCharCode(bytes[i]) : MAC_ROMAN.charAt(bytes[i] - 128);
    return out;
  }
  function decodificaWin1252(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder("windows-1252").decode(bytes);
    return Buffer.from(bytes).toString("latin1");
  }
  function sembraMacRoman(bytes) {
    // lettere accentate italiane, € e trattini: posizioni diverse nelle due codifiche
    var mac = { 0x88: 1, 0x8E: 1, 0x8F: 1, 0x90: 1, 0x98: 1, 0x9D: 1, 0xCB: 1, 0xD0: 1, 0xD1: 1, 0xD2: 1, 0xD4: 1, 0xD5: 1, 0xDB: 1 };
    var win = { 0xE0: 1, 0xE8: 1, 0xE9: 1, 0xEC: 1, 0xF2: 1, 0xF9: 1, 0xC0: 1, 0xC8: 1, 0x80: 1, 0x92: 1, 0x96: 1, 0x97: 1 };
    var pm = 0, pw = 0, cr = 0, lf = 0;
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      if (mac[b]) pm++; if (win[b]) pw++;
      if (b === 13) cr++; else if (b === 10) lf++;
    }
    if (cr && !lf) pm += 3; // a capo solo con CR: tipico dei file Mac
    return pm > pw;
  }
  function decodificaTesto(bytes) {
    if (typeof TextDecoder !== "undefined") {
      try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { /* non UTF-8 */ }
    } else {
      var u = Buffer.from(bytes).toString("utf8");
      if (u.indexOf("\uFFFD") < 0) return u;
    }
    return sembraMacRoman(bytes) ? decodificaMacRoman(bytes) : decodificaWin1252(bytes);
  }

  /** word/document.xml -> testo semplice (paragrafi su righe separate) */
  function docxXmlInTesto(xml) {
    return xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
      .replace(/\n{3,}/g, "\n\n").trim();
  }

  function rtfInTesto(rtf) {
    return rtf.replace(/\\par[d]?/g, "\n").replace(/\\'([0-9a-f]{2})/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/\\[a-z]+-?\d* ?/gi, "").replace(/[{}]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  }

  /** Lettore ZIP minimo (per .docx): restituisce i byte decompressi di un file interno */
  function zipEstrai(bytes, nomeCercato, inflateRaw) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("zip non valido");
    var n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    for (var k = 0; k < n; k++) {
      var metodo = dv.getUint16(off + 10, true), compSize = dv.getUint32(off + 20, true);
      var lNome = dv.getUint16(off + 28, true), lExtra = dv.getUint16(off + 30, true), lComm = dv.getUint16(off + 32, true);
      var locale = dv.getUint32(off + 42, true);
      var nome = decodificaTesto(bytes.subarray(off + 46, off + 46 + lNome));
      if (nome === nomeCercato) {
        var lnl = dv.getUint16(locale + 26, true), lel = dv.getUint16(locale + 28, true);
        var dati = bytes.subarray(locale + 30 + lnl + lel, locale + 30 + lnl + lel + compSize);
        return metodo === 0 ? Promise.resolve(dati) : Promise.resolve(inflateRaw(dati));
      }
      off += 46 + lNome + lExtra + lComm;
    }
    return Promise.reject(new Error(nomeCercato + " non trovato"));
  }

  /* ================================================================ *
   *  ESTRAZIONE CAMPI DAL TESTO
   *  1) tag espliciti [CHIAVE,valore]  (hanno sempre la precedenza)
   *  2) riconoscimento automatico da testo libero (regole, niente AI)
   * ================================================================ */
  var RE_TAG = /\[\s*([A-Za-zÀ-ÿ0-9_ ]+?)\s*[,:]\s*([^\]]*?)\s*\]/g;
  var ALIAS = {
    METRI_QUADRI: "MQ", SUPERFICIE: "MQ", M2: "MQ", LOCALI: "STANZE", VANI: "STANZE",
    BAGNO: "BAGNI", CAMERA: "CAMERE", CAMERE_DA_LETTO: "CAMERE",
    POSTO_AUTO: "POSTI_AUTO", POSTI_MACCHINA: "POSTI_AUTO", POSTO_MACCHINA: "POSTI_AUTO", PARCHEGGIO: "POSTI_AUTO",
    GARAGE: "BOX", BOX_AUTO: "BOX", BALCONI: "BALCONE", TERRAZZI: "TERRAZZO", CANTINE: "CANTINA", TIPO: "TIPOLOGIA", CLASSE: "CLASSE_ENERGETICA", APE: "CLASSE_ENERGETICA",
    VISUALIZZAZIONE: "LAYOUT", MODALITA: "LAYOUT", FOTO: "LAYOUT", CITTA: "COMUNE", QUARTIERE: "ZONA", RIFERIMENTO: "RIF", INDIRIZZO: "INDIRIZZO"
  };
  var NUMERI = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, doppio: 2, doppi: 2, tripli: 3 };
  var TIPI = [
    [/\bporzione\s+di\s+(?:villa|bifamiliare)/, "Porzione di villa"], [/\bvilla\s+a\s+schiera|\bvillett[ae]\s+a\s+schiera/, "Villa a schiera"],
    [/\bvillin[oi]\b/, "Villino"], [/\bvilla\b|\bville\b/, "Villa"], [/\battico\b/, "Attico"], [/\bmansarda\b/, "Mansarda"],
    [/\bloft\b/, "Loft"], [/\bcasale\b/, "Casale"], [/\brustico\b/, "Rustico"], [/\bcasa\s+semi\s*indipendente/, "Casa semindipendente"],
    [/\bcasa\s+indipendente/, "Casa indipendente"], [/\bappartament[oi]\b/, "Appartamento"], [/\bufficio\b/, "Ufficio"],
    [/\bnegozio\b/, "Negozio"], [/\blocale\s+commerciale/, "Locale commerciale"], [/\bcapannone\b/, "Capannone"],
    [/\blaboratorio\b/, "Laboratorio"], [/\bmagazzino\b/, "Magazzino"], [/\bterreno\b/, "Terreno"]
  ];
  var TIPOLOGIE = { monolocale: 1, bilocale: 2, trilocale: 3, quadrilocale: 4, pentalocale: 5, plurilocale: 6 };
  var NUM = "(\\d+|un|uno|una|due|tre|quattro|cinque|sei|sette|otto)";
  function num(s) { s = String(s).toLowerCase(); return NUMERI[s] || parseInt(s, 10) || 0; }

  function chiaveTag(k) {
    k = norm(k).replace(/ /g, "_");
    return ALIAS[k] || k;
  }

  var RE_INDIRIZZO = /^(via|viale|v\.le|piazza|p\.zza|piazzale|corso|c\.so|largo|vicolo|strada|str\.|località|loc\.|contrada|borgo|lungomare)\b/i;
  var RE_ETICHETTA = /^(prezzo|bagn[io]|locali|vani|camere|balconi|mq|superficie|piano|classe|rif)\b[^.]{0,30}\d/i;

  /* Estratto breve della descrizione per lo schermo: salta i titoletti in maiuscolo
     ("CARATTERISTICHE") e le righe tipo "Bagni 1", prende le prime frasi. */
  function estratto(descr, maxCar) {
    maxCar = maxCar || 260;
    var righe = String(descr || "").split(/\n+/).map(function (r) { return r.trim(); }).filter(function (r) {
      if (!r) return false;
      if (r.length <= 40 && r === r.toUpperCase() && /[A-ZÀ-Ý]{3}/.test(r)) return false;
      if (RE_ETICHETTA.test(r) && r.length <= 40) return false;
      return true;
    });
    var t = "";
    for (var i = 0; i < righe.length && t.length < maxCar; i++) t += (t ? " " : "") + righe[i];
    if (t.length > maxCar) t = t.slice(0, maxCar).replace(/[\s,;:.\-–]+\S*$/, "").replace(/[\s,;:\-–]+$/, "") + "…"; // taglio netto a maxCar caratteri
    return t;
  }

  /* Limiti di lunghezza scritti a parole nelle regole del titolare: "massimo 150 caratteri", "titolo: non oltre 40 battute".
     Senza altre indicazioni il limite riguarda la descrizione. 0 = nessun limite. */
  function limitiRegole(testo) {
    var out = { titolo: 0, descrizione: 0 }, NUM = "(\\d{1,2}[.\\s]\\d{3}|\\d{2,5})", UNITA = "(?:caratteri|carattere|battute|car\\.)";
    String(testo || "").toLowerCase().split(/[\n;,]|[.!?](?=\s|$)/).forEach(function (f) {
      var re = new RegExp(NUM + "\\s*" + UNITA + "|" + UNITA + "[^\\d]{0,25}" + NUM, "g"), m;
      while ((m = re.exec(f))) {
        var prima = f.slice(0, m.index), dopo = f.slice(re.lastIndex), n = parseInt((m[1] || m[2]).replace(/\D/g, ""), 10);
        if (/(almeno|minimo|più di|oltre|prim[ie])\s*(i\s*)?$/.test(prima) && !/non\s+(più di|oltre)\s*(i\s*)?$/.test(prima)) continue;
        if (/^\s*(per|a|in)\s+(ogni\s+)?(paragraf|fras|rig)/.test(dopo)) continue;
        var chi = prima.match(/titol|descrizion|test[oi]|annunc/g), q = chi ? chi[chi.length - 1] : (dopo.match(/titol|descrizion|test[oi]|annunc/) || [""])[0], k = q === "titol" ? "titolo" : "descrizione";
        if (n < (k === "titolo" ? 15 : 40)) continue;
        out[k] = out[k] ? Math.min(out[k], n) : n;
      }
    });
    return out;
  }
  /** testo entro "max" caratteri tenendo solo frasi intere; se nemmeno la prima ci sta, si ferma a una virgola o a una parola */
  function entroLimite(testo, max) {
    var t = String(testo || "").trim(), re = /[.!?…]+["»”)]*(?=\s+["«“(]?[A-ZÀ-Ý0-9]|\s*$)/g, m, fine = 0;
    if (!max || t.length <= max) return t;
    while ((m = re.exec(t)) && re.lastIndex <= max) {
      if (/(^|[\s(])(\S{1,2}|dott|geom|arch|ing|avv|sig|prof|loc|zona)$/i.test(t.slice(0, m.index)) && !/\d$/.test(t.slice(0, m.index))) continue; // "S. Marco", "dott. Rossi"
      fine = re.lastIndex;
    }
    if (fine) return t.slice(0, fine).trim();
    t = t.slice(0, max); // tolta l'ultima parola: può essere a metà
    var v = t.search(/[,;:–][^,;:–]*$/), p = v > max * 0.5 ? v : t.slice(0, max - 1).search(/\s\S*$/);
    return (p > 0 ? t.slice(0, p) : t.slice(0, max - 1)).replace(/(\s+(e|ed|o|di|a|da|in|con|su|per|tra|fra|il|lo|la|i|gli|le|un|una|uno|del|della|dei|al|alla|nel|nella))+$/i, "").replace(/[\s,;:–-]+$/, "") + ".";
  }

  function estraiCampi(testo) {
    var t = String(testo || "").replace(/\r\n?/g, "\n").replace(/\u2028|\u2029/g, "\n");
    var tag = {}, m;
    RE_TAG.lastIndex = 0;
    while ((m = RE_TAG.exec(t))) tag[chiaveTag(m[1])] = m[2].trim();
    // etichetta senza valore [STATICO] / [DINAMICO]: layout della scheda sullo schermo
    var RE_LAYOUT = /\[\s*(statico|dinamico)\s*\]/i;
    m = t.match(RE_LAYOUT); if (m && !tag.LAYOUT) tag.LAYOUT = m[1].toUpperCase();
    var libero = t.replace(RE_TAG, " ").replace(new RegExp(RE_LAYOUT.source, "gi"), " ").replace(/[ \t]+/g, " ");
    var l = libero.toLowerCase();
    var auto = {};
    function set(k, v) { if (v !== undefined && v !== null && v !== "" && !(k in auto)) auto[k] = String(v); }

    // prezzo
    m = libero.match(/(?:€|euro|eur\.?)\s*(\d[\d.]*)(?:,\d+)?/i) || libero.match(/(\d{1,3}(?:\.\d{3})+|\d{3,})(?:,\d+)?\s*(?:€|euro)/i);
    if (m) set("PREZZO", m[1].replace(/\./g, "").replace(/,\d+$/, ""));
    else if (/trattativa\s+riservata/i.test(libero)) set("PREZZO", "Trattativa riservata");
    // superficie
    m = l.match(/(\d{2,4}(?:[.,]\d+)?)\s*(?:mq|m2|m²|metri\s*quadr)/) || l.match(/(?:mq|superficie|metratura)\s*[:.]?\s*(?:di\s*)?(\d{2,4})/);
    if (m) set("MQ", Math.round(parseFloat(m[1].replace(",", "."))));
    // forma "Etichetta N" (es. "Bagni 1", "Locali 3", "Camere: 2") ha la precedenza
    var ETI = { STANZE: "locali|vani", CAMERE: "camere(?:\\s+da\\s+letto)?", BAGNI: "bagni|servizi\\s+igienici", POSTI_AUTO: "posti\\s+auto", BOX: "box|garage", BALCONI: "balconi" };
    for (var ek in ETI) { m = l.match(new RegExp("(?:^|\\n)\\s*(?:n\\.?\\s*)?(?:" + ETI[ek] + ")\\s*[:.=]?\\s*(\\d{1,2})\\s*(?:\\n|$)")); if (m) { if (ek === "BALCONI") { if (+m[1] > 0) set("BALCONE", +m[1] > 1 ? String(+m[1]) : "SI"); } else set(ek, +m[1]); } }
    // tipologia generica (la prima della lista che compare nel testo)
    for (var g = 0; g < TIPI.length; g++) if (TIPI[g][0].test(l)) { set("TIPOLOGIA", TIPI[g][1]); break; }
    // locali
    for (var tip in TIPOLOGIE) if (new RegExp("\\b" + tip + "\\b").test(l)) { set("STANZE", TIPOLOGIE[tip]); set("TIPOLOGIA", tip.charAt(0).toUpperCase() + tip.slice(1)); break; }
    m = l.match(new RegExp(NUM + "\\s*(?:locali|vani)\\b")); if (m) set("STANZE", num(m[1]));
    // camere
    m = l.match(new RegExp(NUM + "\\s*camer[ae]")); if (m) set("CAMERE", num(m[1]));
    else if (/\bcamera\s+(?:da\s+letto|matrimoniale|singola)/.test(l)) set("CAMERE", 1);
    // bagni
    m = l.match(new RegExp(NUM + "\\s*bagn[io]")); if (m) set("BAGNI", num(m[1]));
    else if (/doppi\s+servizi/.test(l)) set("BAGNI", 2);
    else if (/\bbagno\b/.test(l)) set("BAGNI", 1);
    // posti auto
    m = l.match(new RegExp(NUM + "\\s*post[oi]\\s*(?:auto|macchina)")); if (m) set("POSTI_AUTO", num(m[1]));
    else if (/posto\s*(?:auto|macchina)/.test(l)) set("POSTI_AUTO", 1);
    // box
    m = l.match(new RegExp(NUM + "\\s*(?:box|garage)\\b")); if (m) set("BOX", num(m[1]));
    else if (/\b(box|garage|autorimessa)\b/.test(l)) set("BOX", 1);
    // piano
    m = l.match(/piano\s+(terra|rialzato|primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|nono|decimo|attico|\d+)\b/) ||
        l.match(/\b(primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|nono|decimo|\d+\s*[°º])\s*(?:ed\s+ultimo\s+)?piano/);
    if (m) m[1] = m[1].replace(/\s*[°º]$/, "");
    if (!m && /\b(?:al|piano)\s+rialzato\b|\brialzato\b/.test(l)) m = [0, "rialzato"];
    if (!m && /\bal\s+piano\s+terra|\bpiano\s+terra\b/.test(l)) m = [0, "terra"];
    if (m) {
      var ORD = { terra: "T", rialzato: "R", primo: 1, secondo: 2, terzo: 3, quarto: 4, quinto: 5, sesto: 6, settimo: 7, ottavo: 8, nono: 9, decimo: 10, attico: "Attico" };
      set("PIANO", ORD[m[1]] !== undefined ? ORD[m[1]] : m[1]);
    }
    function si(re, neg) { return re.test(l) && !(neg && neg.test(l)); }
    var NO_ASC = /(senza|priv[oa]\s+d[i']|\bno|\bnon(?:\s+\S+){0,3})\s+(?:dell'|di\s+)?ascensore/;
    if (NO_ASC.test(l)) set("ASCENSORE", "NO"); else if (/ascensore/.test(l)) set("ASCENSORE", "SI");
    if (si(/\bcantin[ae]\b/, /(senza|non\s+\S+)\s+cantina/)) set("CANTINA", "SI");
    // terrazzi e balconi: col numero se scritto ("due balconi"), altrimenti 1
    m = l.match(new RegExp(NUM + "\\s*terrazz[oi]")); if (m && num(m[1]) > 0) set("TERRAZZO", String(num(m[1]))); else if (si(/terrazz/)) set("TERRAZZO", "SI");
    m = l.match(new RegExp(NUM + "\\s*balcon[ei]")); if (m && num(m[1]) > 0) set("BALCONE", String(num(m[1]))); else if (si(/balcon/)) set("BALCONE", "SI");
    if (si(/giardin/)) set("GIARDINO", "SI");
    if (si(/piscina/)) set("PISCINA", "SI");
    if (si(/\barredat/, /(non|senza)\s+arredat/)) set("ARREDATO", "SI");
    m = libero.match(/classe\s*(?:energetica)?\s*[:.]?\s*\b([A-G][1-4]?)\b/i); if (m) set("CLASSE_ENERGETICA", m[1].toUpperCase());
    m = libero.match(/\brif(?:erimento)?\.?\s*[:.]?\s*([A-Z0-9][A-Z0-9\/-]{1,15})/i); if (m && /\d/.test(m[1])) set("RIF", m[1]);

    // righe di testo libero
    var righe = libero.split("\n").map(function (r) { return r.trim(); }).filter(Boolean);
    // prima riga con l'indirizzo (es. "Via Roma, 10 - Latina, LT"): non è un titolo, l'indirizzo è già mostrato
    if (righe.length > 1 && righe[0].split(/\s+-\s+/).some(function (p) { return RE_INDIRIZZO.test(p); }) && righe[0].length <= 90 && !/[.;]$/.test(righe[0])) righe.shift();
    var titolo = tag.TITOLO || "";
    if (!titolo && righe.length > 1 && righe[0].length <= 70 && !/[.;:]$/.test(righe[0]) && !RE_ETICHETTA.test(righe[0])) titolo = righe[0];
    var descr = tag.DESCRIZIONE || righe.filter(function (r) { return r !== titolo; }).join("\n");
    if (titolo && titolo === titolo.toUpperCase() && /[A-Z]{3}/.test(titolo)) titolo = titolo.charAt(0) + titolo.slice(1).toLowerCase();

    var campi = Object.assign({}, auto, tag);
    delete campi.TITOLO; delete campi.DESCRIZIONE;
    return { campi: campi, titolo: titolo, descrizione: descr.trim(), automatici: Object.keys(auto).filter(function (k) { return !(k in tag); }) };
  }

  /* ================================================================ *
   *  CARATTERISTICHE E ICONE
   * ================================================================ */
  var S = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICONE = {
    MQ: S + '<path d="M3 3h18v18H3z"/><path d="M3 9h4M3 15h4M9 21v-4M15 21v-4"/><path d="M11 7l6 6M17 7v6h-6"/></svg>',
    STANZE: S + '<path d="M3 3h18v18H3z"/><path d="M3 12h7v9M10 3v5M14 12h7M14 12v4M10 15v1"/></svg>',
    CAMERE: S + '<path d="M2 18V7M22 18v-5a3 3 0 0 0-3-3H10v8"/><path d="M2 14h20"/><circle cx="6" cy="10.5" r="2"/></svg>',
    BAGNI: S + '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-2z"/><path d="M6 12V5a2 2 0 0 1 4 0"/><path d="M7 19l-1 2M17 19l1 2"/></svg>',
    POSTI_AUTO: S + '<rect x="3" y="3" width="18" height="18" rx="3.5"/><path d="M9.5 17V7h3.5a3 3 0 0 1 0 6H9.5"/></svg>', // cartello P
    BOX: S + '<path d="M5 17H3v-5l2.2-5h13.6L21 12v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/></svg>', // garage: auto
    PIANO: S + '<path d="M3 21h5v-5h5v-5h5V6h3"/></svg>',
    ASCENSORE: S + '<rect x="5" y="2" width="14" height="20" rx="1.5"/><path d="M9 9l3-3 3 3M9 15l3 3 3-3"/></svg>',
    TERRAZZO: S + '<path d="M3 11h18M5 11v8M9 11v8M15 11v8M19 11v8M3 19h18"/><path d="M8 7a4 4 0 0 1 8 0"/></svg>',
    BALCONE: S + '<path d="M6 3h12v8H6z"/><path d="M3 13h18M5 13v7M9.5 13v7M14.5 13v7M19 13v7M3 20h18"/></svg>',
    GIARDINO: S + '<path d="M12 22v-7"/><path d="M12 15a5 5 0 0 1-5-5 5 5 0 0 1 5-7 5 5 0 0 1 5 7 5 5 0 0 1-5 5z"/><path d="M5 22h14"/></svg>',
    PISCINA: S + '<path d="M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/><path d="M8 15V5a2 2 0 0 1 4 0M16 15V5a2 2 0 0 0-4 0M8 9h8"/></svg>',
    ARREDATO: S + '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z"/><path d="M5 18v2M19 18v2"/></svg>',
    CANTINA: S + '<path d="M7 3h10c1.8 3 1.8 15 0 18H7C5.2 18 5.2 6 7 3z"/><path d="M5.8 8h12.4M5.8 16h12.4M12 3v18"/></svg>', // botte
    PIN: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>'
  };
  var plur = function (s, p) { return function (v) { return v + " " + (+v === 1 ? s : p); }; };
  var CARATTERISTICHE = {
    MQ: { tipo: "num", testo: function (v) { return v + " m²"; } },
    STANZE: { tipo: "num", testo: plur("locale", "locali") },
    CAMERE: { tipo: "num", testo: plur("camera", "camere") },
    BAGNI: { tipo: "num", testo: plur("bagno", "bagni") },
    POSTI_AUTO: { tipo: "siN", testo: function (v) { var n = parseInt(v, 10) || 1; return n === 1 ? "Posto auto" : n + " posti auto"; } },
    BOX: { tipo: "siN", testo: function (v) { var n = parseInt(v, 10) || 1; return n === 1 ? "Garage" : n + " garage"; } },
    PIANO: { tipo: "txt", testo: function (v) { return /^(T|PT|0|terra)$/i.test(v) ? "Piano terra" : /^R$/i.test(v) ? "Piano rialzato" : /attico/i.test(v) ? "Attico" : "Piano " + v; } },
    ASCENSORE: { tipo: "sino", testo: function (v) { return valoreSi(v) ? "Ascensore" : "No ascensore"; } },
    TERRAZZO: { tipo: "siN", testo: function (v) { var n = parseInt(v, 10) || 1; return n + (n === 1 ? " terrazzo" : " terrazzi"); } }, // sempre col numero (SI = 1)
    BALCONE: { tipo: "siN", testo: function (v) { var n = parseInt(v, 10) || 1; return n + (n === 1 ? " balcone" : " balconi"); } },
    CANTINA: { tipo: "si", testo: function () { return "Cantina"; } },
    GIARDINO: { tipo: "si", testo: function () { return "Giardino"; } },
    PISCINA: { tipo: "si", testo: function () { return "Piscina"; } },
    ARREDATO: { tipo: "si", testo: function () { return "Arredato"; } }
  };
  // Le voci con "/" sono raggruppate in un'unica icona (es. "Terrazzo e balcone", "Cantina · Box")
  // Ordine richiesto 22/12: Locali, Superficie, Bagni, Piano, Balcone/Terrazzo, poi Cantina, Posto auto, Garage, Ascensore
  var ORDINE_PREDEFINITO = "STANZE,MQ,BAGNI,PIANO,BALCONE/TERRAZZO,CANTINA,POSTI_AUTO,BOX,ASCENSORE";
  function valoreSi(v) { return /^(SI|SÌ|S|1|TRUE|X|YES)$/i.test(String(v).trim()); }
  function voce(campi, k) {
    var d = CARATTERISTICHE[k], v = campi && campi[k];
    if (!d || v == null || String(v).trim() === "") return null;
    v = String(v).trim();
    if (d.tipo === "num" && !(parseFloat(v) > 0)) return null;
    if (d.tipo === "si" && !valoreSi(v)) return null;
    if (d.tipo === "siN" && !valoreSi(v) && !(parseFloat(v) > 0)) return null;
    if (d.tipo === "sino" && !valoreSi(v)) return null; // NO = niente icona (richiesta 22/12)
    return { chiave: k, testo: d.testo(v), icona: ICONE[k], no: d.tipo === "sino" && !valoreSi(v) };
  }
  /** Solo le caratteristiche presenti e significative */
  function caratteristiche(campi, ordine, max) {
    var out = [];
    String(ordine || ORDINE_PREDEFINITO).split(",").forEach(function (gruppo) {
      var parti = gruppo.split("/").map(function (k) { return voce(campi, k.trim().toUpperCase()); }).filter(Boolean);
      if (!parti.length) return;
      if (parti.length === 1) { out.push(parti[0]); return; }
      var testi = parti.map(function (p, i) { return i ? p.testo.charAt(0).toLowerCase() + p.testo.slice(1) : p.testo; });
      out.push({ chiave: parti.map(function (p) { return p.chiave; }).join("/"), icona: parti[0].icona,
        testo: testi.length === 2 ? testi.join(" e ") : testi.slice(0, -1).join(", ") + " e " + testi[testi.length - 1] });
    });
    return max ? out.slice(0, max) : out;
  }

  function formatPrezzo(a) {
    var p = String(a.campi && a.campi.PREZZO || "").trim();
    if (!p) return "";
    var n = parseFloat(p.replace(/[€\s.]/g, "").replace(",", "."));
    if (!/^[€\d\s.,]+$/.test(p) || !n) return p;
    var s = "€ " + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return a.contratto === "AFFITTO" ? s + "/mese" : s;
  }

  /* ================================================================ *
   *  GRIGLIA ADATTIVA
   *  n annunci in una pagina (max = righe*colonne massime).
   *  1-3: una colonna; 4-8: due colonne; se dispari l'ultima scheda
   *  occupa tutta la riga.
   * ================================================================ */
  function griglia(n, maxColonne) {
    maxColonne = maxColonne || 2;
    if (n <= 0) return { righe: 1, colonne: 1, ultimaLarga: false };
    var colonne = n <= 3 ? 1 : Math.min(maxColonne, 2);
    if (maxColonne === 1) colonne = 1;
    var righe = Math.ceil(n / colonne);
    return { righe: righe, colonne: colonne, ultimaLarga: colonne > 1 && n % colonne !== 0 };
  }

  /** suddivide gli annunci in pagine da max "perPagina", bilanciando (es. 10 -> 5+5 e non 8+2) */
  function pagine(lista, perPagina, bilancia) {
    var n = lista.length, out = [];
    if (!n) return out;
    var np = Math.ceil(n / perPagina);
    var dim = bilancia ? Math.ceil(n / np) : perPagina;
    for (var i = 0; i < n; i += dim) out.push(lista.slice(i, i + dim));
    return out;
  }

  /* ================================================================ *
   *  SCADENZA E PAGINE DELLO SCHERMO
   * ================================================================ */
  /** "31/01/2027" oppure "2027-01-31" -> "2027-01-31"; "" se non è una data valida */
  function dataScadenza(v) {
    var s = String(v == null ? "" : v).trim(), g, m, a, r = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (r) { g = +r[1]; m = +r[2]; a = +r[3]; }
    else { r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (!r) return ""; a = +r[1]; m = +r[2]; g = +r[3]; }
    var d = new Date(a, m - 1, g);
    if (d.getFullYear() !== a || d.getMonth() !== m - 1 || d.getDate() !== g) return "";
    return a + "-" + (m < 10 ? "0" : "") + m + "-" + (g < 10 ? "0" : "") + g;
  }
  /** l'annuncio resta visibile per tutto il giorno indicato e sparisce dal giorno dopo */
  function scaduto(v, adesso) {
    var s = dataScadenza(v); if (!s) return false;
    var o = adesso || new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; };
    return s < o.getFullYear() + "-" + z(o.getMonth() + 1) + "-" + z(o.getDate());
  }
  /** data di inizio nel futuro: l'annuncio non è ancora online */
  function programmato(v, adesso) {
    var s = dataScadenza(v), o = adesso || new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; };
    return !!s && s > o.getFullYear() + "-" + z(o.getMonth() + 1) + "-" + z(o.getDate());
  }
  /**
   * Pagine personalizzate -> [{secondi, annunci: [id...], scelti: n}]
   * conf: {attive, pagine: [{secondi, posti, riempi, annunci: [origine...]}]}; annunci: [{id, origine}] già senza gli scaduti.
   * L'annuncio si riconosce dal percorso della cartella; se è stata spostata (es. in VENDUTO) dal nome della cartella.
   * "riempi" completa i posti liberi con gli annunci non assegnati a nessuna pagina, senza ripeterli.
   */
  function componiPagine(conf, annunci) {
    if (!conf || !conf.attive || !Array.isArray(conf.pagine)) return [];
    var chiave = function (o) { return String(o).split("/").pop().normalize("NFC").toLowerCase().trim(); };
    function trova(o) {
      var x = annunci.filter(function (a) { return a.origine === o; })[0]; if (x) return x;
      var n = annunci.filter(function (a) { return chiave(a.origine) === chiave(o); });
      return n.length === 1 ? n[0] : null;
    }
    var usati = {}, pagine = conf.pagine.map(function (p) {
      var posti = Math.max(1, Math.min(8, parseInt(p.posti, 10) || 8)), ids = [];
      (p.annunci || []).forEach(function (o) { var a = trova(o); if (a && ids.length < posti && ids.indexOf(a.id) < 0) { ids.push(a.id); usati[a.id] = 1; } });
      return { secondi: Math.max(5, Math.min(600, parseInt(p.secondi, 10) || 15)), posti: posti, riempi: !!p.riempi, annunci: ids, scelti: ids.length, titolo: String(p.titolo || "").replace(/\s+/g, " ").trim().slice(0, 60), layout: String(p.layout || "") };
    });
    var liberi = annunci.filter(function (a) { return !usati[a.id]; });
    pagine.forEach(function (p) { while (p.riempi && p.annunci.length < p.posti && liberi.length) p.annunci.push(liberi.shift().id); });
    return pagine.map(function (p) { return { secondi: p.secondi, annunci: p.annunci, scelti: p.scelti, titolo: p.titolo, layout: p.layout }; });
  }

  /* ================================================================ *
   *  LAYOUT DELLO SCHERMO (scelto nel gestionale, viaggia dentro i dati)
   *  "colore", [min, max] oppure elenco dei valori ammessi
   * ================================================================ */
  var CAMPI_LAYOUT = {
    coloreSfondo: "colore", coloreHeader: "colore", coloreFooter: "colore", coloreSkyline: "colore",
    coloreTitolo: "colore", coloreScheda: "colore", coloreTesto: "colore", colorePrimario: "colore", coloreSecondario: "colore",
    opacitaSkyline: [0, 1], larghezzaSkyline: [30, 100], grandezzaTitolo: [24, 90], altezzaHeader: [0, 200], altezzaFooter: [180, 420], margine: [0, 60], spaziatura: [6, 50], raggio: [0, 40],
    posizioneFascia: ["basso", "alto"], postoSkyline: ["dietro", "sotto"], posizioneSkyline: ["sinistra", "centro", "destra"], latoPrezzo: ["sinistra", "destra"], posizioneTitolo: ["sinistra", "centro", "destra"],
    ordineFascia: ["logo,testo,qr", "logo,qr,testo", "testo,logo,qr", "testo,qr,logo", "qr,logo,testo", "qr,testo,logo"],
    stileLogo: ["originale", "bianco", "riquadro"], testoFooter: "testo"
  };
  var LAYOUT_CLASSICO = {
    coloreSfondo: "#f3efe8", coloreHeader: "#e21e1c", coloreFooter: "#fffcf7", coloreSkyline: "#e21e1c",
    coloreTitolo: "#ffffff", grandezzaTitolo: 44, posizioneTitolo: "centro", larghezzaSkyline: 100,
    coloreScheda: "#fffcf7", coloreTesto: "#2b2b2d", colorePrimario: "#e21e1c", coloreSecondario: "#6f7073",
    opacitaSkyline: 0.14, altezzaHeader: 85, altezzaFooter: 280, margine: 30, spaziatura: 22, raggio: 16,
    posizioneFascia: "basso", postoSkyline: "dietro", posizioneSkyline: "sinistra", latoPrezzo: "sinistra", ordineFascia: "logo,testo,qr",
    stileLogo: "originale", testoFooter: "Inquadra il QR code e scopri tutti gli annunci"
  };
  var TEMI = [
    { id: "classico", nome: "Classico", valori: {} },
    { id: "fascia-rossa", nome: "Fascia rossa", valori: { coloreFooter: "#e21e1c", coloreSkyline: "#ffffff", opacitaSkyline: 1, postoSkyline: "sotto", stileLogo: "bianco" } },
    { id: "tutto-rosso", nome: "Tutto rosso", valori: { coloreSfondo: "#e21e1c", coloreFooter: "#e21e1c", coloreSkyline: "#ffffff", opacitaSkyline: 1, postoSkyline: "sotto", stileLogo: "bianco" } }
  ];
  // sagoma della skyline: altezza (in % del disegno) in 60 strisce da sinistra a destra. Se cambia skyline.svg va rifatta
  var PROFILO_SKYLINE = [42,43,45,46,49,49,49,49,49,49,49,46,45,44,43,44,59,62,65,71,64,61,58,71,77,71,43,48,49,44,42,47,49,45,89,89,99,99,62,74,62,35,35,50,50,48,43,46,49,50,48,47,46,46,45,41,27,24,23,20];
  var RAPPORTO_SKYLINE = 1200 / 3710;

  /* ================================================================ *
   *  ELEMENTI A POSIZIONE LIBERA (layout.widget)
   *  [{id, tipo, x, y, w, h, nascosto, ...proprietà}] in pixel dello schermo 1080x1920.
   *  L'ordine è quello di sovrapposizione: l'ultimo sta davanti. Senza "widget" vale la disposizione dei temi pronti.
   *  Proprietà: [regola, valore di partenza]
   * ================================================================ */
  var ALLINEA = ["left", "center", "right"];
  var WIDGET = {
    annunci: { nome: "Annunci", unico: true, minW: 420, minH: 420, prop: {} },
    titolo: { nome: "Titolo della pagina", unico: true, prop: { colore: ["colore", "#ffffff"], grandezza: [[12, 200], 44], allinea: [ALLINEA, "center"] } },
    testo: { nome: "Testo", prop: { testo: ["testo", "Testo"], colore: ["colore", "#2b2b2d"], grandezza: [[12, 200], 40], allinea: [ALLINEA, "center"], grassetto: ["si", true], freccia: ["si", false], coloreFreccia: ["colore", "#e21e1c"] } },
    logo: { nome: "Logo", prop: { stile: [["originale", "bianco", "riquadro"], "originale"], src: ["file", ""] } },
    qr: { nome: "QR code", unico: true, minW: 120, minH: 120, prop: { colore: ["colore", "#e21e1c"], src: ["file", ""] } },
    immagine: { nome: "Immagine", prop: { src: ["file", ""], adatta: [["intera", "riempi"], "intera"], raggio: [[0, 300], 0] } },
    skyline: { nome: "Skyline", prop: { colore: ["colore", "#e21e1c"], opacita: [[0, 1], 1] } },
    timer: { nome: "Conto alla rovescia", unico: true, prop: { colore: ["colore", "#6f7073"], coloreSegno: ["colore", "#e21e1c"], stile: [["completo", "numero", "barra"], "completo"] } },
    riquadro: { nome: "Riquadro colorato", prop: { colore: ["colore", "#e21e1c"], opacita: [[0, 1], 1], raggio: [[0, 300], 0] } }
  };
  function widgetValidi(lista) {
    if (!Array.isArray(lista) || lista.length > 60) return null;
    var out = [], ids = {}, unici = {};
    lista.forEach(function (w) {
      var t = w && WIDGET.hasOwnProperty(w.tipo) ? WIDGET[w.tipo] : null;
      if (!t || !/^[a-z0-9-]{1,24}$/.test(w.id) || ids[w.id] || (t.unico && unici[w.tipo])) return;
      if (![w.x, w.y, w.w, w.h].every(function (n) { return typeof n === "number" && isFinite(n); })) return;
      var lim = function (n, a, b) { return Math.round(Math.max(a, Math.min(b, n))); };
      var o = { id: w.id, tipo: w.tipo, x: lim(w.x, -2160, 1080), y: lim(w.y, -1920, 1920), w: lim(w.w, t.minW || 8, 3240), h: lim(w.h, t.minH || 4, 3840) };
      if (w.tipo === "qr") o.w = o.h = Math.min(o.w, o.h);
      if (w.nascosto === true && w.tipo !== "annunci") o.nascosto = true;
      Object.keys(t.prop).forEach(function (k) {
        var r = t.prop[k][0], v = w[k], ok = r === "colore" ? /^#[0-9a-f]{6}$/i.test(v) : r === "testo" ? typeof v === "string" : r === "si" ? typeof v === "boolean" :
          r === "file" ? /^[0-9a-f]{16}\.(png|jpg|webp)$/.test(v) : typeof r[0] === "number" ? typeof v === "number" && v >= r[0] && v <= r[1] : r.indexOf(v) >= 0;
        o[k] = !ok ? t.prop[k][1] : r === "testo" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").slice(0, 300) : r === "colore" ? v.toLowerCase() : v;
      });
      ids[o.id] = unici[o.tipo] = 1; out.push(o);
    });
    return unici.annunci ? out : null; // senza la griglia degli annunci lo schermo non serve
  }
  /** file delle immagini caricate usate da un layout */
  function immaginiLayout(valori) { return ((valori && valori.widget) || []).map(function (w) { return w.src; }).filter(Boolean); }

  /** tiene solo le impostazioni conosciute e con un valore ammesso */
  function layoutValido(v) {
    var out = {};
    Object.keys(CAMPI_LAYOUT).forEach(function (k) {
      var r = CAMPI_LAYOUT[k], x = v && v[k];
      if (x == null || x === "") return;
      if (r === "colore") { if (/^#[0-9a-f]{6}$/i.test(x)) out[k] = String(x).toLowerCase(); }
      else if (r === "testo") out[k] = String(x).replace(/\s+/g, " ").trim().slice(0, 90);
      else if (typeof r[0] === "number") { if (typeof x === "number" && x >= r[0] && x <= r[1]) out[k] = x; }
      else if (r.indexOf(x) >= 0) out[k] = x;
    });
    var w = v && widgetValidi(v.widget);
    if (w) out.widget = w;
    return out;
  }
  /* sync/layout.json: {attivo: id, layout: [{id, nome, valori}]}. "attivo" vale per tutto lo schermo; ogni pagina può averne un altro */
  function confLayout(j) {
    var conf = { attivo: "classico", layout: [] }, visti = {};
    TEMI.forEach(function (t) { visti[t.id] = 1; });
    if (j && Array.isArray(j.layout)) {
      j.layout.forEach(function (l) {
        if (!l || !/^[a-z0-9-]{1,40}$/.test(l.id) || visti[l.id]) return;
        var valori = layoutValido(l.valori);
        if (!valori.widget && valori.posizioneTitolo === "sinistra") valori.posizioneTitolo = "centro"; // v9: era il valore di partenza, ora i titoli sono centrati
        visti[l.id] = 1; conf.layout.push({ id: l.id, nome: String(l.nome || "Layout").replace(/\s+/g, " ").trim().slice(0, 40), valori: valori });
      });
      if (visti[j.attivo] === 1) conf.attivo = j.attivo;
    } else if (j && j.valori) { // file scritto dalle versioni 4-8: un solo layout senza nome
      var v = layoutValido(j.valori);
      var t = TEMI.filter(function (x) { return Object.keys(v).every(function (k) { return v[k] === (k in x.valori ? x.valori[k] : LAYOUT_CLASSICO[k]); }); })[0];
      if (t) conf.attivo = t.id;
      else { conf.layout.push({ id: "mio", nome: "Il mio layout", valori: v }); conf.attivo = "mio"; }
    }
    return conf;
  }
  /** valori di un layout (solo le differenze dal classico); null se non esiste */
  function valoriLayout(conf, id) {
    var l = TEMI.concat(conf.layout).filter(function (x) { return x.id === id; })[0];
    return l ? l.valori : null;
  }
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function luminanza(h) { var c = rgb(h).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  /** contrasto WCAG fra due colori #rrggbb (1..21) */
  function contrasto(a, b) { var x = luminanza(a), y = luminanza(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  /** colore "sopra" steso con una certa opacità su "sotto" */
  function mescola(sopra, sotto, o) { var a = rgb(sopra), b = rgb(sotto); return "#" + a.map(function (x, i) { return ("0" + Math.round(x * o + b[i] * (1 - o)).toString(16)).slice(-2); }).join(""); }
  /** sfondo scuro o rosso -> scritte bianche */
  function vuoleBianco(sfondo) { return /^#[0-9a-f]{6}$/i.test(sfondo) && contrasto(sfondo, "#ffffff") >= 3; }

  var ETICHETTE_STATO = { "DISPONIBILE": "", "IN TRATTATIVA": "In trattativa", "VENDUTO": "Venduto", "AFFITTATO": "Affittato" };

  return {
    raggruppaImmobili: raggruppaImmobili,
    indirizzoDaCartella: indirizzoDaCartella,
    decodificaTesto: decodificaTesto,
    estratto: estratto, limitiRegole: limitiRegole, entroLimite: entroLimite,
    docxXmlInTesto: docxXmlInTesto,
    rtfInTesto: rtfInTesto,
    zipEstrai: zipEstrai,
    estraiCampi: estraiCampi,
    caratteristiche: caratteristiche,
    formatPrezzo: formatPrezzo,
    griglia: griglia,
    pagine: pagine,
    slug: slug,
    ICONE: ICONE,
    ORDINE_PREDEFINITO: ORDINE_PREDEFINITO,
    ETICHETTE_STATO: ETICHETTE_STATO, statoDa: statoDa,
    dataScadenza: dataScadenza, scaduto: scaduto, programmato: programmato,
    CAMPI_LAYOUT: CAMPI_LAYOUT, LAYOUT_CLASSICO: LAYOUT_CLASSICO, TEMI: TEMI, layoutValido: layoutValido, confLayout: confLayout, WIDGET: WIDGET, widgetValidi: widgetValidi, immaginiLayout: immaginiLayout, PROFILO_SKYLINE: PROFILO_SKYLINE, RAPPORTO_SKYLINE: RAPPORTO_SKYLINE, valoriLayout: valoriLayout, contrasto: contrasto, mescola: mescola, vuoleBianco: vuoleBianco, componiPagine: componiPagine
  };
});
