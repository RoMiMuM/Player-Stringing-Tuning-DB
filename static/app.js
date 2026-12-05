const SOCIAL_OPTIONS = [
  "WhatsApp", "Instagram", "Facebook", "Signal", "Telegram",
  "Threema", "TikTok", "X (Twitter)", "Snapchat", "YouTube", "E-Mail"
];

const PHASE_LABELS = {
  basis: "Basis",
  vor_tuning: "Vor Tuning",
  nach_tuning: "Nach Tuning"
};

const cache = { spieler: [], spielerDetail: null, racket: null, kategorien: { adressen: [], telefon: [] } };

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

function intOrNull(id) {
  const v = document.getElementById(id).value.trim();
  return v === "" ? null : parseInt(v, 10);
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
      `${s.spieler} Spieler · ${s.adressen || 0} Adressen · ${s.telefonnummern || 0} Tel. · ${s.rackets} Rackets · ${s.besaitungen} Besaitungen · ${s.messungen} Messungen`;
  } catch (e) { /* ignorieren */ }
}

async function loadKategorien() {
  const [a, t] = await Promise.all([
    api("GET", "/api/kategorien/adressen"),
    api("GET", "/api/kategorien/telefon")
  ]);
  cache.kategorien = { adressen: a, telefon: t };
}

async function loadSpieler(q = "") {
  cache.spieler = await api("GET", "/api/spieler" + (q ? "?q=" + encodeURIComponent(q) : ""));
  renderSpielerList();
  loadStats();
}

function firstTelefon(s) { return (s.telefonnummern || [])[0] || null; }
function firstAdresse(s) { return (s.adressen || [])[0] || null; }
function addrText(a) { return [a.strasse, a.plz, a.ort].filter(Boolean).join(", "); }

function renderSpielerList() {
  const ul = document.getElementById("spieler-liste");
  if (!cache.spieler.length) {
    ul.innerHTML = '<li class="empty">Noch keine Spieler angelegt.</li>';
    return;
  }
  ul.innerHTML = cache.spieler.map(s => {
    const t = firstTelefon(s);
    const a = firstAdresse(s);
    const active = cache.spielerDetail && cache.spielerDetail.id === s.id ? "active" : "";
    const telMain = t
      ? `<span class="pl-phone" title="Klicken: weitere Telefonnummern ein-/ausblenden" onclick="event.stopPropagation();toggleSub('tel',${s.id})">📞 ${esc(t.nummer)} <span class="tag">${esc(t.kategorie || "—")}</span></span>`
      : `<span class="pl-phone empty">keine Tel.</span>`;
    const adrMain = a
      ? `<span class="pl-addr">${esc(addrText(a))} <span class="tag">${esc(a.kategorie || "—")}</span>${a.notiz ? ` <span class="note-icon" title="Notiz öffnen" onclick="event.stopPropagation();showNotiz(${s.id},${a.id})">📝</span>` : ""}</span>`
      : `<span class="pl-addr empty">keine Adresse</span>`;
    const subAddr = (s.adressen || []).slice(1).map(x => `
      <div class="pl-subrow">${esc(addrText(x))} <span class="tag">${esc(x.kategorie || "—")}</span>${x.notiz ? ` <span class="note-icon" title="Notiz öffnen" onclick="event.stopPropagation();showNotiz(${s.id},${x.id})">📝</span>` : ""}</div>`
    ).join("") || '<div class="pl-subrow muted">keine weiteren Adressen</div>';
    const subTel = (s.telefonnummern || []).slice(1).map(x => `
      <div class="pl-subrow">📞 ${esc(x.nummer)} <span class="tag">${esc(x.kategorie || "—")}</span></div>`
    ).join("") || '<div class="pl-subrow muted">keine weiteren Telefonnummern</div>';
    return `
    <li class="${active} spieler-item">
      <div class="pl-row">
        <span class="pl-name" title="Klicken: weitere Adressen ein-/ausblenden" onclick="toggleSub('addr',${s.id})">${esc(s.vorname)} ${esc(s.name)} ▾</span>
        ${telMain}
        ${adrMain}
        <button class="btn small" title="Details &amp; Rackets öffnen" onclick="event.stopPropagation();openSpieler(${s.id})">›</button>
      </div>
      <div class="pl-sub hidden" id="sub-addr-${s.id}">${subAddr}</div>
      <div class="pl-sub hidden" id="sub-tel-${s.id}">${subTel}</div>
    </li>`;
  }).join("");
}

function toggleSub(kind, id) {
  const el = document.getElementById(`sub-${kind}-${id}`);
  if (el) el.classList.toggle("hidden");
}

function showNotiz(spielerId, adresseId) {
  const s = cache.spieler.find(x => x.id === spielerId)
    || (cache.spielerDetail && cache.spielerDetail.id === spielerId ? cache.spielerDetail : null);
  const a = (s?.adressen || []).find(x => x.id === adresseId) || firstAdresse(s);
  openModal("Notiz", `
    <div class="tuning-note" style="background:#eef4fb;border-color:#c9dcf5">${esc(a?.notiz || "")}</div>
    <div class="modal-actions"><button class="btn primary" onclick="closeModal()">Schließen</button></div>
  `);
}

// ---------- Kategorien pflegen ----------

async function showKategorien() {
  try {
    await loadKategorien();
    renderKategorien();
  } catch (e) { alertError(e); }
}

function renderKategorien() {
  const main = document.getElementById("main");
  const card = (titel, kind, items) => `
    <div class="card">
      <div class="card-head"><h3>${titel} (${items.length})</h3></div>
      <div class="kat-row">
        <input id="new-kat-${kind}" placeholder="Neue Kategorie …">
        <button class="btn primary small" onclick="addKategorie('${kind}')">+ Hinzufügen</button>
      </div>
      ${items.map(k => `
        <div class="kat-row">
          <input id="kat-${kind}-${k.id}" value="${esc(k.name)}">
          <button class="btn small" onclick="saveKategorie('${kind}', ${k.id})">Speichern</button>
          <button class="btn small danger" onclick="deleteKategorie('${kind}', ${k.id})">✕</button>
        </div>`).join("") || '<p class="empty">Noch keine Kategorien.</p>'}
    </div>`;
  main.innerHTML = `<h2>Kategorien pflegen</h2>`
    + card("Adresskategorien", "adressen", cache.kategorien.adressen)
    + card("Telefonkategorien", "telefon", cache.kategorien.telefon);
}

async function addKategorie(kind) {
  const name = str("new-kat-" + kind);
  if (!name) return alert("Bitte einen Namen eingeben.");
  try {
    await api("POST", `/api/kategorien/${kind}`, { name });
    await loadKategorien();
    renderKategorien();
  } catch (e) { alertError(e); }
}

async function saveKategorie(kind, id) {
  const name = str(`kat-${kind}-${id}`);
  if (!name) return alert("Bitte einen Namen eingeben.");
  try {
    await api("PUT", `/api/kategorien/${kind}/${id}`, { name });
    await loadKategorien();
    renderKategorien();
  } catch (e) { alertError(e); }
}

async function deleteKategorie(kind, id) {
  if (!confirm("Kategorie löschen? Zugeordnete Adressen/Telefonnummern verlieren dadurch die Kategorie.")) return;
  try {
    await api("DELETE", `/api/kategorien/${kind}/${id}`);
    await loadKategorien();
    renderKategorien();
    await loadSpieler(document.getElementById("search").value);
  } catch (e) { alertError(e); }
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
      <label>E-Mail<input id="f-email" type="email" value="${esc(spieler?.email || "")}"></label>
      <label class="wide">Social Media
        <div class="checks">${socialCheckboxes(spieler?.social_media || [])}</div>
      </label>
      <label class="wide">Bemerkungen<textarea id="f-bemerkungen">${esc(spieler?.bemerkungen || "")}</textarea></label>
    </div>
    <p class="section-note">Adressen und Telefonnummern (jeweils mit Kategorie) werden in der Detailansicht des Spielers gepflegt.</p>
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
    name: str("f-name"), vorname: str("f-vorname"),
    email: str("f-email"), social_media: social,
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
        <div><strong>E-Mail</strong><br>${esc(s.email) || "—"}</div>
        <div><strong>Social Media</strong><br>${social}</div>
        <div class="wide"><strong>Bemerkungen</strong><br>${esc(s.bemerkungen) || "—"}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Adressen (${s.adressen.length})</h3>
        <button class="btn primary small" onclick="showAdresseForm(${s.id})">+ Adresse</button>
      </div>
      ${s.adressen.length === 0 ? '<p class="empty">Noch keine Adresse erfasst.</p>' : `
      <table>
        <thead><tr><th>Kategorie</th><th>Straße / Hausnr.</th><th>PLZ</th><th>Ort</th><th>Notiz</th><th></th></tr></thead>
        <tbody>
          ${s.adressen.map(a => `
            <tr>
              <td><span class="tag">${esc(a.kategorie || "—")}</span></td>
              <td>${esc(a.strasse)}</td>
              <td>${esc(a.plz)}</td>
              <td>${esc(a.ort)}</td>
              <td>${a.notiz ? `<span class="note-icon" title="Notiz öffnen" onclick="showNotiz(${s.id},${a.id})">📝</span>` : "—"}</td>
              <td>
                <button class="btn small" onclick="showAdresseForm(${s.id}, ${JSON.stringify(a).replace(/"/g, "&quot;")})">✎</button>
                <button class="btn small danger" onclick="deleteAdresse(${a.id})">✕</button>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>`}
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Telefonnummern (${s.telefonnummern.length})</h3>
        <button class="btn primary small" onclick="showTelefonForm(${s.id})">+ Telefonnummer</button>
      </div>
      ${s.telefonnummern.length === 0 ? '<p class="empty">Noch keine Telefonnummer erfasst.</p>' : `
      <table>
        <thead><tr><th>Kategorie</th><th>Nummer</th><th></th></tr></thead>
        <tbody>
          ${s.telefonnummern.map(t => `
            <tr>
              <td><span class="tag">${esc(t.kategorie || "—")}</span></td>
              <td>${esc(t.nummer)}</td>
              <td>
                <button class="btn small" onclick="showTelefonForm(${s.id}, ${JSON.stringify(t).replace(/"/g, "&quot;")})">✎</button>
                <button class="btn small danger" onclick="deleteTelefon(${t.id})">✕</button>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>`}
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
  if (!confirm("Spieler inkl. aller Adressen, Telefonnummern, Rackets, Besaitungen und Messungen löschen?")) return;
  try {
    await api("DELETE", `/api/spieler/${id}`);
    cache.spielerDetail = null;
    document.getElementById("main").innerHTML = '<p class="hint">Wähle links einen Spieler aus oder lege einen neuen an.</p>';
    await loadSpieler(document.getElementById("search").value);
  } catch (e) { alertError(e); }
}

// ---------- Adressen ----------

async function showAdresseForm(spielerId, adresse) {
  await loadKategorien();
  const isEdit = !!adresse;
  const opts = cache.kategorien.adressen.map(k =>
    `<option value="${k.id}" ${adresse?.kategorie_id === k.id ? "selected" : ""}>${esc(k.name)}</option>`).join("");
  openModal(isEdit ? "Adresse bearbeiten" : "Neue Adresse", `
    <div class="grid">
      <label>Kategorie<select id="a-kat"><option value="">— keine —</option>${opts}</select></label>
      <label>Straße / Hausnr.<input id="a-strasse" value="${esc(adresse?.strasse || "")}"></label>
      <label>PLZ<input id="a-plz" value="${esc(adresse?.plz || "")}"></label>
      <label>Ort<input id="a-ort" value="${esc(adresse?.ort || "")}"></label>
      <label class="wide">Notiz<textarea id="a-notiz">${esc(adresse?.notiz || "")}</textarea></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveAdresse(${spielerId}, ${isEdit ? adresse.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveAdresse(spielerId, id) {
  const body = {
    kategorie_id: intOrNull("a-kat"), strasse: str("a-strasse"),
    plz: str("a-plz"), ort: str("a-ort"), notiz: str("a-notiz")
  };
  try {
    if (id) await api("PUT", `/api/adressen/${id}`, body);
    else await api("POST", `/api/spieler/${spielerId}/adressen`, body);
    closeModal();
    await loadSpieler(document.getElementById("search").value);
    await openSpieler(spielerId);
  } catch (e) { alertError(e); }
}

async function deleteAdresse(id) {
  if (!confirm("Adresse löschen?")) return;
  try {
    await api("DELETE", `/api/adressen/${id}`);
    await loadSpieler(document.getElementById("search").value);
    await openSpieler(cache.spielerDetail.id);
  } catch (e) { alertError(e); }
}

// ---------- Telefonnummern ----------

async function showTelefonForm(spielerId, telefon) {
  await loadKategorien();
  const isEdit = !!telefon;
  const opts = cache.kategorien.telefon.map(k =>
    `<option value="${k.id}" ${telefon?.kategorie_id === k.id ? "selected" : ""}>${esc(k.name)}</option>`).join("");
  openModal(isEdit ? "Telefonnummer bearbeiten" : "Neue Telefonnummer", `
    <div class="grid">
      <label>Kategorie<select id="t-kat"><option value="">— keine —</option>${opts}</select></label>
      <label>Telefonnummer<input id="t-nummer" value="${esc(telefon?.nummer || "")}" placeholder="z. B. 0170 1234567"></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveTelefon(${spielerId}, ${isEdit ? telefon.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveTelefon(spielerId, id) {
  const body = { kategorie_id: intOrNull("t-kat"), nummer: str("t-nummer") };
  try {
    if (id) await api("PUT", `/api/telefon/${id}`, body);
    else await api("POST", `/api/spieler/${spielerId}/telefon`, body);
    closeModal();
    await loadSpieler(document.getElementById("search").value);
    await openSpieler(spielerId);
  } catch (e) { alertError(e); }
}

async function deleteTelefon(id) {
  if (!confirm("Telefonnummer löschen?")) return;
  try {
    await api("DELETE", `/api/telefon/${id}`);
    await loadSpieler(document.getElementById("search").value);
    await openSpieler(cache.spielerDetail.id);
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
      <label>Kennzeichen<input id="r-kennzeichen" value="${esc(racket?.kennzeichen || "")}" placeholder="z. B. Turnier A"></label>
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
    seriennummer: str("r-seriennummer"), kennzeichen: str("r-kennzeichen"), statisches_gewicht_g: num("r-gewicht"),
    balance_point_mm: num("r-balance"), laenge_mm: num("r-laenge"), kopfgroesse_mm2: num("r-kopf"),
    griffstaerke: str("r-griff"), schwinggewicht: num("r-schwung"),
    rahmen_steifigkeit: str("r-steifigkeit"), weitere_spezifikationen: str("r-weitere")
  };
  try {
    if (racketId) await api("PUT", `/api/rackets/${racketId}`, body);
    else await api("POST", `/api/spieler/${spielerId}/rackets`, body);
    closeModal();
    await loadSpieler(document.getElementById("search").value);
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
        <div><strong>Kennzeichen</strong><br>${esc(r.kennzeichen) || "—"}</div>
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
          <th>Datum</th><th>Mains</th><th>mm</th><th>Crosses</th><th>mm</th>
          <th>Farbe</th><th>Material</th><th>Härte</th><th></th>
        </tr></thead>
        <tbody>
          ${r.besaitungen.map(b => `
            <tr>
              <td>${esc(b.datum)}</td>
              <td>${esc([b.hersteller_laengs, b.typ_laengs].filter(Boolean).join(" ") || "—")}</td>
              <td>${fmt(b.staerke_laengs_mm, " mm")}</td>
              <td>${esc([b.hersteller_quer, b.typ_quer].filter(Boolean).join(" ") || (b.hersteller_laengs ? "wie Mains" : "—"))}</td>
              <td>${fmt(b.staerke_quer_mm, " mm")}</td>
              <td>${esc(b.farbe_laengs || b.farbe || "—")}</td>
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
  const b = besaitung || {};
  openModal(isEdit ? "Besaitung / Stringjob bearbeiten" : "Neue Besaitung / Stringjob", `
    <div class="grid">
      <label>Datum<input id="b-datum" type="date" value="${esc((b.datum || "").slice(0, 10))}"></label>
      <label>Besaitungsmuster<input id="b-muster" value="${esc(b.besaitungsmuster || "")}" placeholder="z. B. Hybrid, Vollbespannung"></label>
      <label>Härte<input id="b-haerte" value="${esc(b.bespannunghaerte || "")}" placeholder="z. B. 11 kg / 25 lbs"></label>
      <label>DT<input id="b-dt" type="number" step="0.1" value="${b.dt ?? ""}"></label>
      <label>Rolle/Set<input id="b-rolle" value="${esc(b.rolle_set || "")}"></label>
      <label>Maschine<input id="b-maschine" value="${esc(b.maschine || "")}"></label>
      <label>Method<input id="b-method" value="${esc(b.method || "")}" placeholder="z. B. 2-Punkt, 4-Punkt"></label>
      <label>Ref. Tension<input id="b-reftension" value="${esc(b.ref_tension || "")}" placeholder="z. B. 25 lbs"></label>
      <label>Tension Sheet Date<input id="b-tsdate" type="date" value="${esc((b.tension_sheet_date || "").slice(0, 10))}"></label>
      <label>Tension Sheet No.<input id="b-tsno" value="${esc(b.tension_sheet_no || "")}"></label>
      <label>Material<input id="b-material" value="${esc(b.material || "")}" placeholder="z. B. Nylon, Multifilament"></label>
      <label>Earnings<input id="b-earnings" type="number" step="0.01" value="${b.earnings ?? ""}"></label>
    </div>
    <h4 style="margin:10px 0 6px">Mains (Längssaite)</h4>
    <div class="grid">
      <label>Saitenhersteller<input id="b-hl" value="${esc(b.hersteller_laengs || "")}" placeholder="z. B. Yonex"></label>
      <label>Typ<input id="b-tl" value="${esc(b.typ_laengs || "")}" placeholder="z. B. BG80"></label>
      <label>mm/Gauge<input id="b-sl" type="number" step="0.01" value="${b.staerke_laengs_mm ?? ""}"></label>
      <label>Farbe<input id="b-fl" value="${esc(b.farbe_laengs || "")}" placeholder="z. B. gelb"></label>
    </div>
    <h4 style="margin:10px 0 6px">Crosses (Quersaite)</h4>
    <div class="grid">
      <label>Saitenhersteller<input id="b-hq" value="${esc(b.hersteller_quer || "")}" placeholder="leer = wie Mains"></label>
      <label>Typ<input id="b-tq" value="${esc(b.typ_quer || "")}"></label>
      <label>mm/Gauge<input id="b-sq" type="number" step="0.01" value="${b.staerke_quer_mm ?? ""}"></label>
      <label>Farbe<input id="b-fq" value="${esc(b.farbe_quer || "")}"></label>
    </div>
    <div class="grid">
      <label class="wide">Additional Services<textarea id="b-addserv">${esc(b.additional_services || "")}</textarea></label>
      <label class="wide">Comment<textarea id="b-bemerkung">${esc(b.bemerkung || "")}</textarea></label>
      <label class="wide">Earnings Comment<textarea id="b-earncomment">${esc(b.earnings_comment || "")}</textarea></label>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Abbrechen</button>
      <button class="btn primary" onclick="saveBesaitung(${racketId}, ${isEdit ? besaitung.id : "null"})">Speichern</button>
    </div>
  `);
}

async function saveBesaitung(racketId, id) {
  const farbeLaengs = str("b-fl");
  const body = {
    datum: str("b-datum"), besaitungsmuster: str("b-muster"),
    hersteller_laengs: str("b-hl"), typ_laengs: str("b-tl"), staerke_laengs_mm: num("b-sl"), farbe_laengs: farbeLaengs,
    hersteller_quer: str("b-hq"), typ_quer: str("b-tq"), staerke_quer_mm: num("b-sq"), farbe_quer: str("b-fq"),
    farbe: farbeLaengs, material: str("b-material"), bespannunghaerte: str("b-haerte"), dt: num("b-dt"),
    rolle_set: str("b-rolle"), maschine: str("b-maschine"), method: str("b-method"), ref_tension: str("b-reftension"),
    tension_sheet_date: str("b-tsdate"), tension_sheet_no: str("b-tsno"),
    additional_services: str("b-addserv"), bemerkung: str("b-bemerkung"),
    earnings: num("b-earnings"), earnings_comment: str("b-earncomment")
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

// ---------- Listen-Maske (Stringjobs / Besaitungen) ----------

const LIST_COLUMNS_BESAITUNG = [
  { key: "racket_hersteller", label: "Racket\nHersteller" },
  { key: "racket_modell", label: "Typ" },
  { key: "besaitungsmuster", label: "Besaitungs-\nmuster" },
  { key: "hersteller_laengs", label: "Saitenhersteller\nMains" },
  { key: "typ_laengs", label: "Typ\nMains" },
  { key: "staerke_laengs_mm", label: "mm/Gauge\nMains" },
  { key: "farbe_laengs", label: "Farbe\nMains" },
  { key: "hersteller_quer", label: "Saitenhersteller\nCrosses" },
  { key: "typ_quer", label: "Typ\nCrosses" },
  { key: "staerke_quer_mm", label: "mm/Gauge\nCrosses" },
  { key: "farbe_quer", label: "Farbe\nCrosses" },
  { key: "bespannunghaerte", label: "Härte" },
  { key: "dt", label: "DT" },
  { key: "datum", label: "Datum" },
  { key: "rolle_set", label: "Rolle/Set" },
  { key: "maschine", label: "Maschine" },
  { key: "spieler", label: "Player" },
  { key: "method", label: "Method" },
  { key: "ref_tension", label: "Ref.\nTension" },
  { key: "tension_sheet_date", label: "Tension Sheet\nDate" },
  { key: "tension_sheet_no", label: "Tension Sheet\nNo." },
  { key: "racket_id", label: "Racket-ID" },
  { key: "racket_kennzeichen", label: "Racket\nKennzeichen" },
  { key: "additional_services", label: "Additional\nServices" },
  { key: "bemerkung", label: "Comment" },
  { key: "earnings", label: "Earnings" },
  { key: "earnings_comment", label: "Earnings\nComment" }
];

async function showListMask(titel, columns, path) {
  document.getElementById("home").classList.add("hidden");
  document.getElementById("app").classList.add("hidden");
  const mask = document.getElementById("listmask");
  mask.classList.remove("hidden");
  document.getElementById("listmask-titel").textContent = titel;
  const scroll = document.getElementById("listmask-scroll");
  scroll.innerHTML = '<p class="empty">lädt …</p>';
  let rows;
  try {
    rows = await api("GET", path);
  } catch (e) {
    scroll.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    return;
  }
  if (!rows.length) {
    scroll.innerHTML = '<p class="empty">Keine Einträge vorhanden.</p>';
    return;
  }
  const head = columns.map(c => `<th>${esc(c.label)}</th>`).join("");
  const body = rows.map(r => `<tr>${columns.map(c => {
    let v;
    if (c.key === "spieler") v = `${r.spieler_name || ""}, ${r.spieler_vorname || ""}`.replace(/^, |, $/g, "").trim();
    else if (c.key === "racket_id") v = r.racket_id_ref ?? r.racket_id;
    else v = r[c.key];
    if (v === null || v === undefined || v === "") v = "—";
    return `<td>${esc(v)}</td>`;
  }).join("")}</tr>`).join("");
  scroll.innerHTML = `<table class="list"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function showStringjobs() {
  return showListMask("Stringjobs", LIST_COLUMNS_BESAITUNG, "/api/besaitungen");
}

function showBesaitungen() {
  return showListMask("Besaitungen", LIST_COLUMNS_BESAITUNG, "/api/besaitungen");
}

function showHome() {
  document.getElementById("home").classList.remove("hidden");
  document.getElementById("app").classList.add("hidden");
  document.getElementById("listmask").classList.add("hidden");
  cache.spielerDetail = null;
}

function enterApp() {
  document.getElementById("home").classList.add("hidden");
  document.getElementById("listmask").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  loadSpieler(document.getElementById("search").value);
}

showHome();
