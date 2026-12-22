// Pointage C50 : module « commun ». Code sorti tel quel de index.html en v38 (modules natifs, sans compilation).

// ---------- C50 geometry (ISSF précision pistolet) ----------
const ZONE_W = 25;           // mm entre anneaux
const R_BLACK = 100;         // rayon du visuel noir (zones 7 à 10)
const R_X = 12.5;            // 10 intérieur
const MAX_R = 262;
const MOA_PER_MRAD = 3.43775;

const $ = id => document.getElementById(id);
const calMm = () => parseFloat($("fCal").value) || 9;   // valeur « diamètre|clé » : deux calibres peuvent avoir le même Ø
const fmt = (v, d=1) => (v==null||!isFinite(v)) ? "–" : v.toFixed(d).replace(".", ",");
const sgn = (v, d=1) => (v==null||!isFinite(v)) ? "–" : (v>0?"+":"") + fmt(v, d);

const state = {
  img:null, handles:null, holes:[], mode:"add", view:{s:1,ox:0,oy:0},
  undo:[], sample:true
};
const ls = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v==null?d:JSON.parse(v);}catch(e){return d;} },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }   // v36 : dit si l'écriture a réussi
};

export { $, MAX_R, MOA_PER_MRAD, R_BLACK, R_X, ZONE_W, calMm, fmt, ls, sgn, state };
