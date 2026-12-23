// Types partagés de Pointage C50 (lot 2 du plan de modernisation, v40). Lus par la vérification des types seulement :
// ce fichier n'est jamais chargé par l'appli. Unités : millimètres sur la cible (origine au centre, y vers le haut),
// pixels sur l'image (origine en haut à gauche, y vers le bas).

/** Point en pixels image ou en millimètres selon le contexte. */
interface Point { x: number; y: number }

/** Coup en millimètres, avec les points corrigés à la main (`o`) s'il y en a. */
interface Coup extends Point { o?: number | undefined }

/** Coup tel qu'il est sauvegardé : [x, y, série, pointsCorrigés?] en millimètres. */
type CoupSauve = [number, number, number] | [number, number, number, number];

/** Poignées du calage : quatre points posés sur le bord du visuel noir (Ø 200 mm), en pixels image. */
interface Poignees { t: Point; r: Point; b: Point; l: Point }

/** Matrice 2 × 2 [a, b, c, d] en px/mm : colonnes = axes x et y (vers le bas) de la cible. */
type Matrice2 = [number, number, number, number];

/** Calage : p = c0 + M·u / (1 + w·u). */
interface Calage {
  /** vrai centre (perspective corrigée), px */
  cx: number; cy: number;
  /** centre de l'ellipse du visuel noir, px */
  chx: number; chy: number;
  /** perspective */
  w: [number, number];
  M: Matrice2;
  /** inverse de M */
  Mi: Matrice2;
  /** échelle, px/mm */
  pxmm: number;
}

/** Anneau relevé par refineCalib : rayon nominal R, rayon mesuré R0, décalage de son centre (dx, dy), en mm. */
interface MesureAnneau { R: number; R0: number; dx: number; dy: number; n: number; sd: number }

/** Impact sur la photo, en pixels image. */
interface Trou extends Point {
  /** série (0 = première) */
  s?: number | undefined;
  /** points corrigés à la main */
  o?: number | undefined;
  /** position estimée (déchirure, zone assombrie) : cercle en pointillé */
  est?: boolean | undefined;
  /** ajouté par le contrôle de la photo précédente */
  diff?: boolean | undefined;
  /** issu du découpage d'un trou multiple */
  split?: boolean | undefined;
  /** posé ou déplacé à la main */
  manual?: boolean | undefined;
}

/** Statistiques d'un groupe de coups (computeStats). */
interface Stats {
  n: number; total: number; dec: number; x: number;
  /** point moyen d'impact, mm */
  mx?: number; my?: number; off?: number; avg?: number;
  sdx?: number; sdy?: number; sdr?: number; mr?: number; es?: number; esI?: number; esJ?: number;
  sdrCI?: [number, number] | null;
  toMrad: (v: number | null | undefined) => number | null;
  toMoa: (v: number | null | undefined) => number | null;
}

/** Points d'un coup (scoreShot). */
interface PointsCoup {
  pts: number; dec: number; x: boolean;
  /** points calculés */
  auto: number;
  /** distance du bord du trou au cordon le plus proche, mm (≈ sous 0,4) */
  near: number;
  /** points corrigés à la main */
  forced: boolean;
}

/** Séance enregistrée (localStorage c50_seances, sauvegardes .json). Champs facultatifs selon la version qui l'a écrite. */
interface Seance {
  id: string;
  date: string;
  shots: CoupSauve[];
  series?: number;
  tireur?: string;
  arme?: string; mun?: string; pos?: string; calibre?: string; note?: string; clickUnit?: string;
  caliberMm?: number | null; distanceM?: number | null; v0?: number | null; vsd?: number | null; clickVal?: number | null;
  createdAt?: number | null; v?: number | null;
  [autre: string]: unknown;
}

/** Arme d'un tireur (c50_tireurs). */
interface Arme { arme: string; cal: string; dist: number | string; click?: number | null; unit?: string }
/** Tireur (c50_tireurs) : le premier est le propriétaire du téléphone. */
interface Tireur { nom: string; armes: Arme[] }

/** État de l'analyse en cours (src/commun.js). Les champs des modules pas encore typés restent ouverts. */
interface Etat {
  img: HTMLCanvasElement | null;
  handles: Poignees | null;
  persp?: [number, number] | undefined;
  holes: Trou[];
  mode: string;
  view: { s: number; ox: number; oy: number };
  /** pile d'annulation (états sérialisés en JSON) */
  undo: string[];
  sample: boolean;
  calInfo?: MesureAnneau[];
  calSuspect?: boolean;
  curSeries?: number;
  [autre: string]: unknown;
}

/** Fonctions internes exposées aux tests (tests/*.cjs) par src/main.js. */
interface Window { __c50?: Record<string, unknown> }
