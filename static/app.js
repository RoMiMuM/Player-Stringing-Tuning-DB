const SOCIAL_OPTIONS = [
  "WhatsApp", "Instagram", "Facebook", "Signal", "Telegram",
  "Threema", "TikTok", "X (Twitter)", "Snapchat", "YouTube", "E-Mail"
];

const PHASE_LABELS = {
  basis: "Basis",
  vor_tuning: "Vor Tuning",
  nach_tuning: "Nach Tuning"
};

const cache = { spieler: [], spielerDetail: null, racket: null };

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function fmt(value, unit = "") {
  if (value === null || value === undefined || value === "") return "—";
  return `${value}${unit}`;
}

function fmtDate(value) {
  if (!value) return "—";
  return String(value).replace("T", " ");
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function num(id) {
  const v = document.getElementById(id).value.trim();
  return v === "" ? null : parseFloat(v);
}

function str(id) {
  return document.getElementById(id).value.trim();
}

function alertError(err) {
  alert("Fehler: " + err.message);
}

async function loadStats() {
  try {
    const s = await api("GET", "/api/stats");
    document.getElementById("stats").textContent =
      `${s.spieler} Spieler · ${s.rackets} Rackets · ${s.besaitungen} Besaitungen · ${s.messungen} Messungen`;
  } catch (e) { /* ignorieren */ }
}

async function loadSpieler(q = "") {
  cache.spieler = await api("GET", "/api/spieler" + (q ? "?q=" + encodeURIComponent(q) : ""));
  renderSpielerList();
  loadStats();
}

function renderSpielerList() {
  const ul = document.getElementById("spieler-liste");
  if (!cache.spieler.length) {
    ul.innerHTML = '<li class="empty">Noch keine Spieler angelegt.</li>';
    return;
  }
  ul.innerHTML = cache.spieler.map(s => `
    <li class="${cache.spielerDetail && cache.spielerDetail.id === s.id ? "active" : ""}"
        onclick="openSpieler(${s.id})">
      <div class="name">${esc(s.vorname)} ${esc(s.name)}</div>
      <div class="sub">${esc(s.email || s.telefon || "")} · ${s.racket_anzahl} Racket(s)</div>
    </li>`).join("");
}

// ---------- Spieler ----------

function socialCheckboxes(selected = []) {
  return SOCIAL_OPTIONS.map(opt => `
    <label><input type="checkbox" name="social" value="${esc(opt)}"
      ${selected.includes(opt) ? "checked" : ""}> ${esc(opt)}</label>`).join("") + `
    <label>Andere: <input type="text" id="f-social-andere" placeholder="z. B. Discord"
      value="${esc((selected || []).filter(s => !SOCIAL_OPTIONS.includes(s)).join(", "))}"></label>`;
}

function showSpielerForm(spieler) {
  const isEdit = !!spieler;
  openModal(isEdit ? "Spieler bearbeiten" : "Neuer Spieler", `
    <div class="grid">
      <label>Nachname *<input id="f-name" value="${esc(spieler?.name || "")}"></label>
      <label>Vorname<input id="f-vorname" value="${esc(spieler?.vorname || "")}"></label>
      <label class="wide">Adresse<textarea id="f-adresse">${esc(spieler?.adresse || "")}</textarea></label>
      <label>Telefon<input id="f-telefon" value="${esc(spieler?.telefon || "")}"></label>
      <label>E-Mail<input id="f-email" type="email" value="${esc(spieler?.email || "")}"></label>
      <label class="wide">Social Media
        <div class="checks">${socialCheckboxes(spieler?.social_media || [])}</div>
      </label>
      <label class="wide">Bemerkungen<textarea id="f-bemerkungen">${esc(spieler?.bemerkungen || "")}</textarea></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveSpieler(${isEdit ? spieler.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveSpieler(id) {
  const social = [...document.querySelectorAll('input[name="social"]:checked')].map(c => c.value);
  const andere = str("f-social-andere");
  if (andere) social.push(...andere.split(",").map(s => s.trim()).filter(Boolean));
  const body = {
    name: str("f-name"), vorname: str("f-vorname"), adresse: str("f-adresse"),
    telefon: str("f-telefon"), email: str("f-email"), social_media: social,
    bemerkungen: str("f-bemerkungen")
  };
  if (!body.name) return alert("Bitte einen Nachnamen angeben.");
  try {
    if (id) await api("PUT", `/api/spieler/${id}`, body);
    else await api("POST", "/api/spieler", body);
    closeModal();
    await loadSpieler(document.getElementById("search").value);
    if (id) await openSpieler(id);
  } catch (e) { alertError(e); }
}

async function openSpieler(id) {
  try {
    cache.spielerDetail = await api("GET", `/api/spieler/${id}`);
    renderSpielerList();
    renderSpielerDetail();
  } catch (e) { alertError(e); }
}

function renderSpielerDetail() {
  const s = cache.spielerDetail;
  const main = document.getElementById("main");
  const social = (s.social_media || []).map(m => `<span class="tag">${esc(m)}</span>`).join("") || "—";
  main.innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>${esc(s.vorname)} ${esc(s.name)}</h2>
        <div>
          <button class="btn small" onclick="showSpielerForm(cache.spielerDetail)">Bearbeiten</button>
          <button class="btn small danger" onclick="deleteSpieler(${s.id})">Löschen</button>
        </div>
      </div>
      <div class="grid">
        <div><strong>Adresse</strong><br>${esc(s.adresse) || "—"}</div>
        <div><strong>Telefon</strong><br>${esc(s.telefon) || "—"}</div>
        <div><strong>E-Mail</strong><br>${esc(s.email) || "—"}</div>
        <div><strong>Social Media</strong><br>${social}</div>
        <div class="wide"><strong>Bemerkungen</strong><br>${esc(s.bemerkungen) || "—"}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Rackets (${s.rackets.length})</h3>
        <button class="btn primary small" onclick="showRacketForm(${s.id})">+ Neues Racket</button>
      </div>
      ${s.rackets.length === 0 ? '<p class="empty">Noch keine Rackets erfasst.</p>' :
        s.rackets.map(r => `
          <div class="racket-item" onclick="openRacket(${r.id})">
            <div class="title">${esc(r.bezeichnung || r.hersteller + " " + r.modell || "Racket " + r.id)}</div>
            <div class="sub">${esc(r.hersteller)} ${esc(r.modell)} ·
              Gewicht: ${fmt(r.statisches_gewicht_g, " g")} · Balance: ${fmt(r.balance_point_mm, " mm")}</div>
          </div>`).join("")}
    </div>
  `;
}

async function deleteSpieler(id) {
  if (!confirm("Spieler inkl. aller Rackets, Besaitungen und Messungen löschen?")) return;
  try {
    await api("DELETE", `/api/spieler/${id}`);
    cache.spielerDetail = null;
    document.getElementById("main").innerHTML = '<p class="hint">Wähle links einen Spieler aus oder lege einen neuen an.</p>';
    await loadSpieler(document.getElementById("search").value);
  } catch (e) { alertError(e); }
}

// ---------- Racket ----------

function showRacketForm(spielerId, racket) {
  const isEdit = !!racket;
  openModal(isEdit ? "Racket bearbeiten" : "Neues Racket", `
    <p class="section-note">Hersteller-Spezifikationen als Ausgangsbasis für Tuning-Maßnahmen.</p>
    <div class="grid">
      <label>Bezeichnung<input id="r-bezeichnung" value="${esc(racket?.bezeichnung || "")}" placeholder="z. B. Turnier-Racket"></label>
      <label>Hersteller<input id="r-hersteller" value="${esc(racket?.hersteller || "")}" placeholder="z. B. Yonex"></label>
      <label>Modell<input id="r-modell" value="${esc(racket?.modell || "")}" placeholder="z. B. Astrox 99"></label>
      <label>Seriennummer<input id="r-seriennummer" value="${esc(racket?.seriennummer || "")}"></label>
      <label>Statisches Gewicht (g)<input id="r-gewicht" type="number" step="0.1" value="${racket?.statisches_gewicht_g ?? ""}"></label>
      <label>Balance Point (mm)<input id="r-balance" type="number" step="0.1" value="${racket?.balance_point_mm ?? ""}"></label>
      <label>Länge (mm)<input id="r-laenge" type="number" step="0.1" value="${racket?.laenge_mm ?? ""}"></label>
      <label>Kopfgröße (mm²)<input id="r-kopf" type="number" step="1" value="${racket?.kopfgroesse_mm2 ?? ""}"></label>
      <label>Griffstärke<input id="r-griff" value="${esc(racket?.griffstaerke || "")}" placeholder="z. B. L3"></label>
      <label>Schwinggewicht<input id="r-schwung" type="number" step="0.1" value="${racket?.schwinggewicht ?? ""}"></label>
      <label>Rahmen-Steifigkeit<input id="r-steifigkeit" value="${esc(racket?.rahmen_steifigkeit || "")}" placeholder="z. B. stiff / 70 lbs"></label>
      <label class="wide">Weitere Spezifikationen<textarea id="r-weitere">${esc(racket?.weitere_spezifikationen || "")}</textarea></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveRacket(${spielerId}, ${isEdit ? racket.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveRacket(spielerId, racketId) {
  const body = {
    bezeichnung: str("r-bezeichnung"), hersteller: str("r-hersteller"), modell: str("r-modell"),
    seriennummer: str("r-seriennummer"), statisches_gewicht_g: num("r-gewicht"),
    balance_point_mm: num("r-balance"), laenge_mm: num("r-laenge"), kopfgroesse_mm2: num("r-kopf"),
    griffstaerke: str("r-griff"), schwinggewicht: num("r-schwung"),
    rahmen_steifigkeit: str("r-steifigkeit"), weitere_spezifikationen: str("r-weitere")
  };
  try {
    if (racketId) await api("PUT", `/api/rackets/${racketId}`, body);
    else await api("POST", `/api/spieler/${spielerId}/rackets`, body);
    closeModal();
    await openSpieler(spielerId);
    if (racketId) await openRacket(racketId);
  } catch (e) { alertError(e); }
}

async function openRacket(id) {
  try {
    cache.racket = await api("GET", `/api/rackets/${id}`);
    renderRacketDetail();
  } catch (e) { alertError(e); }
}

function renderRacketDetail() {
  const r = cache.racket;
  const main = document.getElementById("main");
  main.innerHTML = `
    <span class="backlink" onclick="openSpieler(${r.spieler_id})">← zurück zum Spieler</span>
    <div class="card">
      <div class="card-head">
        <h2>${esc(r.bezeichnung || (r.hersteller + " " + r.modell).trim() || "Racket " + r.id)}</h2>
        <div>
          <button class="btn small" onclick="showRacketForm(${r.spieler_id}, cache.racket)">Spezifikationen bearbeiten</button>
          <button class="btn small danger" onclick="deleteRacket(${r.id})">Löschen</button>
        </div>
      </div>
      <div class="grid">
        <div><strong>Hersteller / Modell</strong><br>${esc(r.hersteller)} ${esc(r.modell)}</div>
        <div><strong>Seriennummer</strong><br>${esc(r.seriennummer) || "—"}</div>
        <div><strong>Statisches Gewicht</strong><br>${fmt(r.statisches_gewicht_g, " g")}</div>
        <div><strong>Balance Point</strong><br>${fmt(r.balance_point_mm, " mm")}</div>
        <div><strong>Länge</strong><br>${fmt(r.laenge_mm, " mm")}</div>
        <div><strong>Kopfgröße</strong><br>${fmt(r.kopfgroesse_mm2, " mm²")}</div>
        <div><strong>Griffstärke</strong><br>${esc(r.griffstaerke) || "—"}</div>
        <div><strong>Schwinggewicht</strong><br>${fmt(r.schwinggewicht)}</div>
        <div><strong>Rahmen-Steifigkeit</strong><br>${esc(r.rahmen_steifigkeit) || "—"}</div>
        <div class="wide"><strong>Weitere Spezifikationen</strong><br>${esc(r.weitere_spezifikationen) || "—"}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Besaitungen (${r.besaitungen.length})</h3>
        <button class="btn primary small" onclick="showBesaitungForm(${r.id})">+ Neue Besaitung</button>
      </div>
      ${r.besaitungen.length === 0 ? '<p class="empty">Noch keine Besaitung erfasst.</p>' : `
      <table>
        <thead><tr>
          <th>Datum</th><th>Längssaite</th><th>Stärke</th><th>Quersaite</th><th>Stärke</th>
          <th>Farbe</th><th>Material</th><th>Härte</th><th></th>
        </tr></thead>
        <tbody>
          ${r.besaitungen.map(b => `
            <tr>
              <td>${esc(b.datum)}</td>
              <td>${esc(b.hersteller_laengs) || "—"}</td>
              <td>${fmt(b.staerke_laengs_mm, " mm")}</td>
              <td>${esc(b.hersteller_quer) || (b.hersteller_laengs ? "wie längs" : "—")}</td>
              <td>${fmt(b.staerke_quer_mm, " mm")}</td>
              <td>${esc(b.farbe) || "—"}</td>
              <td>${esc(b.material) || "—"}</td>
              <td>${esc(b.bespannunghaerte) || "—"}</td>
              <td>
                <button class="btn small" onclick="event.stopPropagation();showBesaitungForm(${r.id}, ${JSON.stringify(b).replace(/"/g, "&quot;")})">✎</button>
                <button class="btn small danger" onclick="event.stopPropagation();deleteBesaitung(${b.id})">✕</button>
              </td>
            </tr>
            ${b.bemerkung ? `<tr><td></td><td colspan="8" class="section-note">${esc(b.bemerkung)}</td></tr>` : ""}
          `).join("")}
        </tbody>
      </table>`}
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Messungen &amp; Tuning (${r.messungen.length})</h3>
        <button class="btn primary small" onclick="showMessungForm(${r.id})">+ Neue Messung</button>
      </div>
      <div id="tuning-vergleich"></div>
      ${r.messungen.length === 0 ? '<p class="empty">Noch keine Messung erfasst.</p>' : `
      <table>
        <thead><tr>
          <th>Datum</th><th>Phase</th><th>Gewicht</th><th>Balance</th><th>Schwinggew.</th>
          <th>DT Saitenbett</th><th>Rahmenfreq.</th><th>Weitere Parameter</th><th></th>
        </tr></thead>
        <tbody>
          ${r.messungen.map(m => `
            <tr>
              <td>${esc(fmtDate(m.datum))}</td>
              <td><span class="tag phase-${m.phase}">${esc(PHASE_LABELS[m.phase] || m.phase)}</span></td>
              <td>${fmt(m.gewicht_g, " g")}</td>
              <td>${fmt(m.balance_mm, " mm")}</td>
              <td>${fmt(m.schwinggewicht)}</td>
              <td>${fmt(m.dt_saitenbett, " DT")}</td>
              <td>${fmt(m.rahmenfrequenz_hz, " Hz")}</td>
              <td>${Object.entries(m.parameter || {}).map(([k, v]) => `<span class="tag">${esc(k)}: ${esc(v)}</span>`).join("") || "—"}</td>
              <td>
                <button class="btn small" onclick="event.stopPropagation();showMessungForm(${r.id}, ${JSON.stringify(m).replace(/"/g, "&quot;")})">✎</button>
                <button class="btn small danger" onclick="event.stopPropagation();deleteMessung(${m.id})">✕</button>
              </td>
            </tr>
            ${m.tuning_beschreibung ? `
            <tr><td></td><td colspan="8">
              <div class="tuning-note"><strong>Tuning-Eintrag${m.tuning_datum ? ` (${esc(m.tuning_datum)})` : ""}:</strong><br>${esc(m.tuning_beschreibung)}</div>
            </td></tr>` : ""}
          `).join("")}
        </tbody>
      </table>`}
    </div>
  `;
  renderTuningVergleich();
}

function renderTuningVergleich() {
  const r = cache.racket;
  const el = document.getElementById("tuning-vergleich");
  if (!el) return;
  const vor = r.messungen.filter(m => m.phase === "vor_tuning").sort((a, b) => a.datum.localeCompare(b.datum)).pop();
  const nach = r.messungen.filter(m => m.phase === "nach_tuning").sort((a, b) => a.datum.localeCompare(b.datum)).pop();
  if (!vor || !nach) {
    el.innerHTML = '<p class="section-note">Für einen Vorher/Nachher-Vergleich werden Messungen der Phasen „Vor Tuning“ und „Nach Tuning“ benötigt.</p>';
    return;
  }
  const felder = [
    ["gewicht_g", "Gewicht", " g"], ["balance_mm", "Balance", " mm"],
    ["schwinggewicht", "Schwinggewicht", ""], ["dt_saitenbett", "DT Saitenbett", " DT"],
    ["rahmenfrequenz_hz", "Rahmenfrequenz", " Hz"]
  ];
  const rows = felder.map(([key, label, unit]) => {
    const v = vor[key], n = nach[key];
    if (v == null || n == null) return `<tr><td>${label}</td><td>${fmt(v, unit)}</td><td>${fmt(n, unit)}</td><td>—</td></tr>`;
    const d = n - v;
    const cls = Math.abs(d) < 1e-9 ? "" : (d > 0 ? "delta-up" : "delta-down");
    const sign = d > 0 ? "+" : "";
    return `<tr><td>${label}</td><td>${fmt(v, unit)}</td><td>${fmt(n, unit)}</td><td class="${cls}">${sign}${d.toFixed(2)}${unit}</td></tr>`;
  }).join("");
  const tuning = vor.tuning_beschreibung || nach.tuning_beschreibung;
  el.innerHTML = `
    <h4 style="margin:4px 0 8px">Vergleich Vor → Nach Tuning</h4>
    <table><thead><tr><th>Parameter</th><th>Vor Tuning (${esc(fmtDate(vor.datum))})</th><th>Nach Tuning (${esc(fmtDate(nach.datum))})</th><th>Δ</th></tr></thead>
    <tbody>${rows}</tbody></table>
    ${tuning ? `<div class="tuning-note" style="margin-top:8px"><strong>Tuning-Maßnahme${vor.tuning_datum ? ` (Eintrag: ${esc(vor.tuning_datum)})` : ""}:</strong><br>${esc(tuning)}</div>` : ""}
  `;
}

async function deleteRacket(id) {
  if (!confirm("Racket inkl. aller Besaitungen und Messungen löschen?")) return;
  try {
    const spielerId = cache.racket.spieler_id;
    await api("DELETE", `/api/rackets/${id}`);
    await openSpieler(spielerId);
  } catch (e) { alertError(e); }
}

// ---------- Besaitung ----------

function showBesaitungForm(racketId, besaitung) {
  const isEdit = !!besaitung;
  openModal(isEdit ? "Besaitung bearbeiten" : "Neue Besaitung", `
    <div class="grid">
      <label>Datum<input id="b-datum" type="date" value="${esc((besaitung?.datum || "").slice(0, 10))}"></label>
      <label>Saitenhersteller Längssaite<input id="b-hl" value="${esc(besaitung?.hersteller_laengs || "")}" placeholder="z. B. Yonex BG80"></label>
      <label>Saitenstärke Längs (mm)<input id="b-sl" type="number" step="0.01" value="${besaitung?.staerke_laengs_mm ?? ""}"></label>
      <label>Saitenhersteller Quersaite<input id="b-hq" value="${esc(besaitung?.hersteller_quer || "")}" placeholder="leer = wie Längssaite"></label>
      <label>Saitenstärke Quer (mm)<input id="b-sq" type="number" step="0.01" value="${besaitung?.staerke_quer_mm ?? ""}"></label>
      <label>Farbe<input id="b-farbe" value="${esc(besaitung?.farbe || "")}" placeholder="z. B. gelb"></label>
      <label>Material<input id="b-material" value="${esc(besaitung?.material || "")}" placeholder="z. B. Nylon, Multifilament"></label>
      <label>Bespannungshärte<input id="b-haerte" value="${esc(besaitung?.bespannunghaerte || "")}" placeholder="z. B. 11 kg / 25 lbs"></label>
      <label class="wide">Bemerkung<textarea id="b-bemerkung">${esc(besaitung?.bemerkung || "")}</textarea></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveBesaitung(${racketId}, ${isEdit ? besaitung.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveBesaitung(racketId, id) {
  const body = {
    datum: str("b-datum"), hersteller_laengs: str("b-hl"), staerke_laengs_mm: num("b-sl"),
    hersteller_quer: str("b-hq"), staerke_quer_mm: num("b-sq"), farbe: str("b-farbe"),
    material: str("b-material"), bespannunghaerte: str("b-haerte"), bemerkung: str("b-bemerkung")
  };
  try {
    if (id) await api("PUT", `/api/besaitungen/${id}`, body);
    else await api("POST", `/api/rackets/${racketId}/besaitungen`, body);
    closeModal();
    await openRacket(racketId);
  } catch (e) { alertError(e); }
}

async function deleteBesaitung(id) {
  if (!confirm("Besaitung löschen?")) return;
  try {
    await api("DELETE", `/api/besaitungen/${id}`);
    await openRacket(cache.racket.id);
  } catch (e) { alertError(e); }
}

// ---------- Messung ----------

function paramRows(parameter = {}) {
  const entries = Object.entries(parameter);
  if (!entries.length) entries.push(["", ""]);
  return entries.map(([k, v]) => `
    <div class="param-row">
      <input class="p-key" placeholder="Parameter (z. B. Bleigewicht)" value="${esc(k)}">
      <input class="p-val" placeholder="Wert (z. B. 2 g am 12-Uhr)" value="${esc(v)}">
      <button class="btn small danger" onclick="this.parentElement.remove()">✕</button>
    </div>`).join("");
}

function collectParams() {
  const out = {};
  document.querySelectorAll(".param-row").forEach(row => {
    const k = row.querySelector(".p-key").value.trim();
    if (k) out[k] = row.querySelector(".p-val").value.trim();
  });
  return out;
}

function showMessungForm(racketId, messung) {
  const isEdit = !!messung;
  const datumValue = messung ? String(messung.datum).slice(0, 16).replace(" ", "T") : "";
  openModal(isEdit ? "Messung bearbeiten" : "Neue Messung", `
    <div class="grid">
      <label>Datum / Uhrzeit der Messung *<input id="m-datum" type="datetime-local" value="${esc(datumValue)}"></label>
      <label>Phase
        <select id="m-phase">
          ${Object.entries(PHASE_LABELS).map(([v, l]) =>
            `<option value="${v}" ${messung?.phase === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>Gewicht (g)<input id="m-gewicht" type="number" step="0.1" value="${messung?.gewicht_g ?? ""}"></label>
      <label>Balance (mm)<input id="m-balance" type="number" step="0.1" value="${messung?.balance_mm ?? ""}"></label>
      <label>Schwinggewicht<input id="m-schwung" type="number" step="0.1" value="${messung?.schwinggewicht ?? ""}"></label>
      <label>DT Saitenbett<input id="m-dt" type="number" step="0.1" value="${messung?.dt_saitenbett ?? ""}"></label>
      <label>Rahmenfrequenz (Hz)<input id="m-freq" type="number" step="0.1" value="${messung?.rahmenfrequenz_hz ?? ""}"></label>
      <label class="wide">Weitere Parameter
        <div id="m-params">${paramRows(messung?.parameter || {})}</div>
        <button class="btn small" onclick="document.getElementById('m-params').insertAdjacentHTML('beforeend', paramRowHtml())">+ Parameter hinzufügen</button>
      </label>
      <label class="wide">Tuning-Beschreibung (was und wie wurde getunt?)
        <textarea id="m-tuning" placeholder="z. B. 2 g Blei am 12-Uhr-Position, Griff mit Overgrip ergänzt …">${esc(messung?.tuning_beschreibung || "")}</textarea>
      </label>
      <label>Datum des Tuning-Eintrags<input id="m-tuning-datum" type="date" value="${esc((messung?.tuning_datum || "").slice(0, 10))}"></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveMessung(${racketId}, ${isEdit ? messung.id : "null"})">Speichern</button>
    </div>
  `);
}

function paramRowHtml() {
  return `
    <div class="param-row">
      <input class="p-key" placeholder="Parameter (z. B. Bleigewicht)">
      <input class="p-val" placeholder="Wert (z. B. 2 g am 12-Uhr)">
      <button class="btn small danger" onclick="this.parentElement.remove()">✕</button>
    </div>`;
}

async function saveMessung(racketId, id) {
  const datum = str("m-datum");
  if (!datum) return alert("Bitte Datum/Uhrzeit der Messung angeben.");
  const body = {
    datum, phase: str("m-phase"), gewicht_g: num("m-gewicht"), balance_mm: num("m-balance"),
    schwinggewicht: num("m-schwung"), dt_saitenbett: num("m-dt"), rahmenfrequenz_hz: num("m-freq"),
    parameter: collectParams(), tuning_beschreibung: str("m-tuning"), tuning_datum: str("m-tuning-datum")
  };
  try {
    if (id) await api("PUT", `/api/messungen/${id}`, body);
    else await api("POST", `/api/rackets/${racketId}/messungen`, body);
    closeModal();
    await openRacket(racketId);
  } catch (e) { alertError(e); }
}

async function deleteMessung(id) {
  if (!confirm("Messung löschen?")) return;
  try {
    await api("DELETE", `/api/messungen/${id}`);
    await openRacket(cache.racket.id);
  } catch (e) { alertError(e); }
}

// ---------- Modal ----------

function openModal(title, html) {
  document.getElementById("modal-titel").textContent = title;
  document.getElementById("modal-body").innerHTML = html;
  document.getElementById("modal").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal").classList.add("hidden");
}

loadSpieler();
