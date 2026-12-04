/**
 * Préparation des commandes : photos des bons dans Google Drive
 *
 * Range chaque photo de bon dans ton Google Drive :
 *   « Bons de livraison - Préparation » > un dossier par jour (ex. 2026-12-04)
 *
 * Installation (une seule fois) :
 *  1. script.google.com > Nouveau projet > efface tout > colle ce code > Enregistrer
 *  2. Déployer > Nouveau déploiement > type « Application Web »
 *       Exécuter en tant que : Moi        Qui a accès : Tout le monde
 *  3. Autorise l'accès, puis copie l'URL de l'application Web
 *  4. Appli Préparation : Admin > Drive > colle l'URL > « Tester et enregistrer »
 */
const SB_URL = "https://ujvihkryzjrawamekwpu.supabase.co";
const SB_KEY = "sb_publishable_s6F8C6S_gDlh68L5BfJ47Q_coFMjWKI";
const ROOT_NAME = "Bons de livraison - Préparation";
const TZ = "Europe/Brussels";

function doPost(e) {
  let res;
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!login_(q.user, q.pass)) res = { ok: false, error: "Accès refusé" };
    else if (q.action === "save") res = save_(q);
    else if (q.action === "get") res = get_(q);
    else if (q.action === "trash") res = trash_(q);
    else if (q.action === "ping") res = { ok: true, folder: root_().getUrl() };
    else res = { ok: false, error: "Action inconnue" };
  } catch (err) {
    res = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(res);
}

function doGet() {
  return json_({ ok: true, app: "Préparation - photos des bons" });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Même compte que l'appli (nom + mot de passe), vérifié chez Supabase, gardé 10 minutes
function login_(user, pass) {
  if (!user || !pass) return null;
  const cache = CacheService.getScriptCache();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    String(user).trim().toLowerCase() + "\n" + String(pass), Utilities.Charset.UTF_8);
  const key = "u" + Utilities.base64EncodeWebSafe(digest);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = UrlFetchApp.fetch(SB_URL + "/rest/v1/rpc/pl_login", {
    method: "post",
    contentType: "application/json",
    headers: { apikey: SB_KEY },
    payload: JSON.stringify({ p_user: String(user), p_pass: String(pass) }),
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) return null;
  const role = JSON.parse(r.getContentText() || "null");
  if (role) cache.put(key, String(role), 600);
  return role;
}

// Dossier principal, créé la première fois
function root_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("ROOT_ID");
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  const it = DriveApp.getRootFolder().getFoldersByName(ROOT_NAME);
  const f = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(ROOT_NAME);
  props.setProperty("ROOT_ID", f.getId());
  return f;
}

// Dossier du jour, ex. « 2026-12-04 »
function dayFolder_(day) {
  const cache = CacheService.getScriptCache();
  const id = cache.get("d" + day);
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const root = root_();
    const it = root.getFoldersByName(day);
    const f = it.hasNext() ? it.next() : root.createFolder(day);
    cache.put("d" + day, f.getId(), 21600);
    return f;
  } finally {
    lock.releaseLock();
  }
}

function save_(q) {
  if (!q.b64) return { ok: false, error: "Photo vide" };
  const cache = CacheService.getScriptCache();
  const already = q.id ? cache.get("o" + q.id) : null;   // même photo envoyée deux fois
  if (already) return { ok: true, fileId: already };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.day || "") ? q.day : Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  const name = clean_(q.name || ("Bon " + Utilities.formatDate(new Date(), TZ, "HH'h'mm"))) + ".jpg";
  const blob = Utilities.newBlob(Utilities.base64Decode(q.b64), "image/jpeg", name);
  const file = dayFolder_(day).createFile(blob);
  if (q.info) file.setDescription(String(q.info).slice(0, 3000));
  if (q.id) cache.put("o" + q.id, file.getId(), 21600);
  return { ok: true, fileId: file.getId() };
}

function get_(q) {
  const file = mine_(q.fileId);
  if (!file) return { ok: false, error: "Photo introuvable" };
  const blob = file.getBlob();
  return { ok: true, mime: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) };
}

function trash_(q) {
  const file = mine_(q.fileId);
  if (!file) return { ok: false, error: "Photo introuvable" };
  file.setTrashed(true);
  return { ok: true };
}

// Seulement les photos rangées dans « Bons de livraison - Préparation »
function mine_(id) {
  let file;
  try { file = DriveApp.getFileById(String(id || "")); } catch (e) { return null; }
  const rootId = root_().getId();
  const ps = file.getParents();
  while (ps.hasNext()) {
    const p = ps.next();
    if (p.getId() === rootId) return file;
    const gs = p.getParents();
    while (gs.hasNext()) if (gs.next().getId() === rootId) return file;
  }
  return null;
}

function clean_(s) {
  return String(s).replace(/[\\\/:*?"<>|\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
}

// Facultatif : bouton ▶ Exécuter dans l'éditeur, pour autoriser et créer le dossier tout de suite
function autoriser() {
  const f = root_();
  UrlFetchApp.fetch(SB_URL + "/rest/v1/", { headers: { apikey: SB_KEY }, muteHttpExceptions: true });
  Logger.log("OK. Dossier : " + f.getUrl());
}
