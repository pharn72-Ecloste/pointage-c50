// @ts-check
// Pointage C50 : module « main ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).
import { $, ls, state } from "./commun.js";
import { computeStats } from "./score.js";
import { getCal, imgToMm, mmToImg, refineCalib } from "./calage.js";
import { prepareNextSeries, setInk } from "./detection.js";
import { changeArea, colorDiff, colorRaster, diffMap, texGrad, texPoints, texShift } from "./series.js";
import { currentShots, fit, makeSample, resize, setImage, stage, toScreen } from "./interface.js";
import { initStore, loadSettings, renderHistory, today } from "./historique.js";
import { ecranVerrouille } from "./stand.js";
import "./partage.js";   // v48 : « Partager cette séance »
import "./photo-unique.js";   // v63 : une photo à la fin
import { lvCadrageHtml, lvCrop, lvFindOculaire, lvFrame, lvGray4, lvQualite, lvSetRef, lvShift, lvSon, lvSonEstCoup, lvSonNiveau, lvStack, lvStackN } from "./longue-vue.js";

loadSettings();
$("fDate").value = today();
const metrique = ls.get("c50_hmetric", "sdr");
$("hMetric").value = typeof metrique === "string" ? metrique : "sdr";   // v40 : valeur du stockage vérifiée
let lastW = 0;
new ResizeObserver(() => { if ($("view-an").hidden) return; const w = Math.round(stage.getBoundingClientRect().width); resize(); if (state.img && w !== lastW){ lastW = w; fit(); } }).observe(stage);
setImage(makeSample(), true);
window.__c50 = {ecranVerrouille, diffMap, changeArea, imgToMm, texGrad, texPoints, texShift, setInk, lvFrame: (/** @type {HTMLCanvasElement} */ c) => lvFrame(c), lvSetRef, lvFindOculaire, lvCrop, lvQualite, lvCadrageHtml, lvStack, lvShift, lvGray4, lvStackN: () => lvStackN, lvSonNiveau, lvSonEstCoup, lvSonInfo: () => lvSon && {n: lvSon.n, fond: lvSon.fond}, colorDiff, colorRaster, state, getCal, currentShots, computeStats, makeSample, setImage, prepareNextSeries, refineCalib, mmToImg, toScreen};
renderHistory();
initStore();
