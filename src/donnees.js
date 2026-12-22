// Pointage C50 : module « donnees ». Fonctions pures sur les données (aucun accès à la page), testables sous Node.
// Code sorti tel quel de index.html en v38.

// Échappe un texte avant de l'insérer dans du HTML (v37 : tout ce qui vient d'un fichier importé passe par là).
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c])); }

// v37 : une séance venue d'un fichier (« Restaurer », « Importer un tireur ») est vérifiée champ par champ avant d'entrer
// dans l'historique. Un fichier piégé pouvait glisser du code dans la date ou la distance, affichées telles quelles, ou un
// nombre de séries démesuré qui figeait la page. Une séance enregistrée par l'appli passe sans changement de valeur.
const MAX_SERIES = 1000;
function nettoieSeance(raw){
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.shots)) return null;
  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const fin = v => typeof v === "number" && isFinite(v), shots = [];
  for (const p of raw.shots){
    if (!Array.isArray(p) || !fin(p[0]) || !fin(p[1]) || Math.abs(p[0]) > 1000 || Math.abs(p[1]) > 1000) continue;
    const a = [p[0], p[1], Number.isInteger(p[2]) && p[2] >= 0 && p[2] < MAX_SERIES ? p[2] : 0];
    if (fin(p[3]) && p[3] >= 0 && p[3] <= 10.9) a.push(p[3]);
    shots.push(a);
  }
  const doc = {...raw, date, shots};
  for (const k of ["arme", "mun", "pos", "calibre", "note", "tireur", "clickUnit"]) if (k in doc){
    if (typeof doc[k] === "string") doc[k] = doc[k].slice(0, 200); else if (fin(doc[k])) doc[k] = String(doc[k]); else delete doc[k]; }
  for (const k of ["caliberMm", "distanceM", "v0", "vsd", "clickVal", "createdAt", "v"]) if (k in doc && doc[k] !== null && !fin(doc[k])) delete doc[k];
  const maxS = shots.reduce((m, a) => Math.max(m, a[2] + 1), 1);
  if (!(Number.isInteger(doc.series) && doc.series >= maxS && doc.series <= MAX_SERIES)) doc.series = maxS;
  return doc;
}

export { MAX_SERIES, esc, nettoieSeance };
