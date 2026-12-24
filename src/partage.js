// @ts-check
// Pointage C50 : module « partage » (v48). « Partager cette séance » : un seul fichier avec les photos de la séance en cours
// et les impacts corrigés, pour qu'un tireur l'envoie par message ou par e-mail et qu'il grossisse le banc d'essai.
//
// Ce qui part : la date de la séance, le calibre, la distance, la munition, la position, le nombre de séries, les coups
// corrigés (mm, série, points fixés à la main) et, pour chaque photo, sa série, ses coups annoncés et l'image.
// Ce qui ne part pas : le nom du tireur, l'arme, la note, le clic, les vitesses, les autres séances, le nom des fichiers.
// Les photos sont redessinées puis réencodées en JPEG : les métadonnées (lieu GPS, date, modèle du téléphone) ne passent pas
// par un canvas. Elles sont ramenées à 2600 px au plus, la taille que l'appli analyse.
//
// Deux temps : « Préparer le fichier », puis « Envoyer ». Le partage du téléphone (navigator.share) exige un toucher récent :
// préparer 30 photos prend plusieurs secondes, après quoi Chrome refuserait le partage. Chrome n'accepte ni .zip ni .json en
// partage (liste des extensions permises de Chromium, share_service_impl.cc) : le fichier part en .txt, son contenu est du
// JSON. « Enregistrer le fichier » le télécharge en .json, pour un téléphone ou un ordinateur sans partage.
import { $, $type, avecDelai, ctx2d, msgErreur, state } from "./commun.js";
import { documentPartage, ecartsCoups } from "./donnees.js";
import { lot, lotShow, occupe, photosDeLaSeance, surRefresh } from "./interface.js";
import { seanceCourante, versionAppli } from "./historique.js";

/** @typedef {import("./donnees.js").PhotoPartagee} PhotoPartagee */
const MAXS = 2600, QUALITE = 0.9, DELAI = 20000, MAIL_MO = 25;

/**
 * Photo relue et réencodée en JPEG, sans ses métadonnées. Pas de recadrage de l'oculaire : l'appli le refait en la relisant.
 * @param {File} file @returns {Promise<{blob: Blob, largeur: number, hauteur: number}>}
 */
async function photoSansMeta(file){
  const url = URL.createObjectURL(file), im = new Image();
  try {
    im.src = url;
    await avecDelai(im.decode(), DELAI, `Lecture de « ${file.name} »`);
    const s = Math.min(1, MAXS / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
    ctx2d(c, false).drawImage(im, 0, 0, c.width, c.height);
    /** @type {Blob} */ const blob = await new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error("Photo impossible à recopier.")), "image/jpeg", QUALITE));
    return {blob, largeur: c.width, hauteur: c.height};
  } finally { URL.revokeObjectURL(url); }
}
/** @param {Blob} b @returns {Promise<string>} contenu en base64, sans le préfixe data: */
function base64(b){
  return new Promise((ok, ko) => { const r = new FileReader();
    r.onload = () => { const t = String(r.result); ok(t.slice(t.indexOf(",") + 1)); };
    r.onerror = () => ko(r.error || new Error("Lecture impossible")); r.readAsDataURL(b); });
}

/** Empreinte de la séance en cours : le fichier préparé n'est plus le bon dès qu'elle change. */
const empreinte = () => { const s = seanceCourante(); return s ? JSON.stringify([s.shots, s.series, s.date, photosDeLaSeance().length]) : ""; };

/** @type {{fichier: Blob, nom: string, sig: string} | null} */ let pret = null;
let enCours = false;

/** @param {string} texte @param {"" | "ok" | "err"} [genre] */
function dit(texte, genre = ""){ const m = $("shareMsg"); m.className = "msg" + (genre ? " " + genre : ""); m.textContent = texte; }

/** Montre le cadre s'il y a des photos et des coups ; oublie le fichier préparé si la séance a changé. */
function majCadre(){
  const avec = !state.sample && photosDeLaSeance().length > 0 && !!seanceCourante();
  $("shareCard").hidden = !avec;
  if (!avec) $("shareWarn").hidden = true;
  if (pret && (!avec || empreinte() !== pret.sig)){ pret = null; $("shareReady").hidden = true; if (!enCours) dit("Séance modifiée : prépare de nouveau le fichier."); }
}

/** @param {{serie: number, coups: number, places: number}} e */
function ligneEcart(e){
  const t = `${e.places} trou${e.places > 1 ? "s" : ""} placé${e.places > 1 ? "s" : ""}`;
  return `<li><b>Série ${e.serie + 1}</b> : ${e.coups === 0 ? `${t}, mais « Coups » est vide.`
    : e.places < e.coups ? `${t} pour ${e.coups} coups. Un trou oublié ?` : `${t} pour ${e.coups} coups. Un faux trou ?`}</li>`;
}

/** v49 : « Préparer quand même » passe outre l'avertissement sur les coups (coup hors de la cible, balle dans un trou). */
async function prepare(forcer = false){
  if (enCours || occupe()) return;
  enCours = true; pret = null; $("shareReady").hidden = true; $("shareWarn").hidden = true; $type("bShare", HTMLButtonElement).disabled = true;
  try {
    if (lot && lot.k !== lot.items.length - 1) await lotShow(lot.items.length - 1);   // revue d'un lot : tous les impacts
    const s = seanceCourante(), liste = photosDeLaSeance();
    if (!s || !liste.length){ dit("Aucune photo ou aucun impact dans cette séance.", "err"); return; }
    // v49 : le fichier sert de vérité au banc d'essai. Un trou oublié ou un nombre de coups vide y deviendrait une erreur de
    // l'appli : on prévient, série par série, sans interdire (un coup peut manquer pour de vrai).
    const ecarts = ecartsCoups(liste, s.shots);
    if (ecarts.length && !forcer){
      $("shareWarnTxt").innerHTML = `<b>Vérifie avant d'envoyer.</b> Le nombre de coups ne correspond pas aux trous placés :<ul>${ecarts.map(ligneEcart).join("")}</ul>`
        + `Place le trou oublié ou corrige « Coups » sur la photo de cette série, puis prépare de nouveau. Si un coup est vraiment hors de la cible ou passé dans un trou, touche « Préparer quand même ».`;
      $("shareWarn").hidden = false; dit(""); return;
    }
    const sig = empreinte();
    /** @type {PhotoPartagee[]} */ const photos = [];
    for (let i = 0; i < liste.length; i++){
      const p = liste[i]; if (!p) continue;
      dit(`Préparation de la photo ${i + 1} sur ${liste.length}…`);
      const r = await photoSansMeta(p.file);
      photos.push({nom: `photo-${String(i + 1).padStart(2, "0")}.jpg`, serie: p.serie, coups: p.coups, largeur: r.largeur, hauteur: r.hauteur, jpeg: await base64(r.blob)});
    }
    const doc = documentPartage(s, photos, versionAppli());
    const fichier = new Blob([JSON.stringify(doc)], {type: "text/plain"}), mo = fichier.size / 1e6;
    pret = {fichier, nom: `pointage-c50-partage-${s.date}`, sig};
    const nS = s.shots.length, nP = photos.length;
    $("shareInfo").innerHTML = `<b>Fichier prêt</b> : ${nP} photo${nP > 1 ? "s" : ""}, ${nS} coup${nS > 1 ? "s" : ""}, ${mo.toFixed(1).replace(".", ",")} Mo.`
      + (mo > MAIL_MO ? ` Trop lourd pour la plupart des e-mails (${MAIL_MO} Mo) : envoie-le comme document dans une messagerie, ou par un lien Drive.` : "");
    const f = new File([fichier], pret.nom + ".txt", {type: "text/plain"});
    $("bShareGo").hidden = !(navigator.canShare && navigator.canShare({files: [f]}));
    $("shareReady").hidden = false; dit("");
  } catch(e){ dit(`Fichier non préparé. ${msgErreur(e)}`, "err"); }
  finally { enCours = false; $type("bShare", HTMLButtonElement).disabled = false; }
}

async function envoie(){
  if (!pret) return;
  const f = new File([pret.fichier], pret.nom + ".txt", {type: "text/plain"});
  try {
    await navigator.share({files: [f], title: "Séance Pointage C50", text: `Séance du ${pret.nom.slice(-10)} : photos et impacts corrigés (Pointage C50).`});
    dit("Fichier transmis à l'application choisie.", "ok");
  } catch(e){
    if (e instanceof Error && e.name === "AbortError"){ dit("Partage annulé."); return; }
    dit(`Le téléphone a refusé le partage (${msgErreur(e)}). Touche « Enregistrer le fichier », puis joins-le à un message.`, "err");
  }
}
function telecharge(){
  if (!pret) return;
  const url = URL.createObjectURL(new Blob([pret.fichier], {type: "application/json"})), a = document.createElement("a");
  a.href = url; a.download = pret.nom + ".json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  dit(`Fichier « ${pret.nom}.json » enregistré dans les téléchargements : joins-le à un message ou à un e-mail.`, "ok");
}

$("bShare").onclick = () => prepare();
$("bShareForce").onclick = () => prepare(true);
$("bShareGo").onclick = envoie;
$("bShareDl").onclick = telecharge;
surRefresh(majCadre);

