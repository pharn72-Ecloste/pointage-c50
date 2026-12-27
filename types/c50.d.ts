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

/** Composante connexe d'un masque (components) : pixels (indices), boîte englobante, aire. */
interface Composante { id: number; area: number; minx: number; maxx: number; miny: number; maxy: number; touch: boolean; px: number[] }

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
  /** v53, second avis : « doute » (le modèle ne voit pas de trou ici) ou « recentrer » (vers la position vers) ; en attente d'une réponse */
  avis?: "doute" | "recentrer" | undefined;
  /** v53 : centre proposé par le second avis, px image */
  vers?: Point | undefined;
}

/** Statistiques d'un groupe de coups (computeStats). */
interface Stats {
  n: number; total: number; dec: number; x: number;
  /** point moyen d'impact, mm */
  mx?: number; my?: number; off?: number; avg?: number;
  sdx?: number; sdy?: number; sdr?: number; mr?: number; es?: number; esI?: number; esJ?: number;
  sdrCI?: [number, number] | null;
  /** v52 : rayons autour du PMI contenant 50 % et 90 % des coups, mm (dès 2 coups) */
  r50?: number; r90?: number;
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
interface Seance extends SeanceSansId {
  /** texte ; un nombre dans une séance très ancienne restaurée avant la v37 */
  id: string | number;
}
/** Séance avant son rangement dans l'historique (v44 : séance en cours, brouillon). */
interface SeanceSansId {
  date: string;
  shots: CoupSauve[];
  series?: number;
  tireur?: string;
  arme?: string; mun?: string; pos?: string; calibre?: string; note?: string; clickUnit?: string;
  caliberMm?: number | null; distanceM?: number | null; v0?: number | null; vsd?: number | null; clickVal?: number | null;
  createdAt?: number | null; v?: number | null;
  /** v55 : true si la séance est retirée du nuage cumulé (absent : comptée) */
  horsNuage?: boolean;
  [autre: string]: unknown;
}

/** Arme d'un tireur (c50_tireurs). */
interface Arme { arme: string; cal: string; dist: number | string; click?: number | null; unit?: string;
  /** v56 : date (AAAA-MM-JJ) du dernier réglage de la hausse ; le conseil du nuage ne prend que les séances de ce jour ou après */
  hausse?: string }
/** Tireur (c50_tireurs) : le premier est le propriétaire du téléphone. */
interface Tireur { nom: string; armes: Arme[] }

/** Champ de l'oculaire d'une longue-vue sur une image recadrée (lvCrop) : centre, rayon, et rayon réel par angle. */
interface ChampOculaire { cx: number; cy: number; R: number; r: number[] | null }

/** Image de travail : un canvas, avec le champ de l'oculaire quand la photo a été prise à la longue-vue. */
interface HTMLCanvasElement { field?: ChampOculaire | undefined }

/** Relevé de luminance tous les 0,5 mm dans le repère de la cible, sur ±half mm (NaN hors image). */
interface ReleveLum { n: number; half: number; v: Float32Array }
/** Relief (gradient de luminance), même grille que ReleveLum. */
interface ReleveGrad { n: number; half: number; g: Float32Array }
/** Couleur Lab, même grille ; lk : recalage affine appliqué (lkAlign). */
interface ReleveCouleur { n: number; half: number; L: Float32Array; A: Float32Array; B: Float32Array; lk?: number[] }
/** Assombrissement depuis la photo précédente (diffMap). */
interface CarteDiff { n: number; half: number; D: Float32Array; thr: number; cur: Float32Array }
/** Maximum local du changement de couleur, mm ; w : valeur pondérée (chiffre, ancien trou). */
interface PicCouleur { x: number; y: number; v: number; w: number }
/** Changement de couleur depuis l'image précédente (colorDiff). */
interface CarteCouleur {
  n: number; half: number; S: Float32Array; peaks: PicCouleur[]; Ca: ReleveCouleur;
  tm: number[]; lk: number[] | null; flou: string;
}

/** Coup reporté d'une photo à la suivante (mode séries), position en mm. */
interface CoupReporte {
  mm: Coup; s: number;
  split?: boolean | undefined; o?: number | undefined; manual?: boolean | undefined; est?: boolean | undefined; diff?: boolean | undefined;
}

/** Compte rendu du contrôle par la photo précédente (diffRefine, colRefine). */
interface InfoDiff {
  veto: number; ajout: number;
  ms?: number[]; tm?: number[]; couleur?: boolean; flou?: string; lk?: number[] | null; pics?: number[][];
}
/** Compte rendu de la dernière détection (detectHoles), affiché et lu par les tests. */
interface InfoDetection {
  blobs: number; total: number; missing: number; clips?: number;
  rejected: { bord: number; flou: number; taille: number; chiffre: number; ombre: number; bande: number };
  a1mm?: number[]; dbg?: (number | string)[][]; diff?: InfoDiff;
}
/** Recalage de la photo sur la précédente (alignToPrev). rot en °, tx, ty en mm. */
interface InfoRecalage {
  rot: number; tx: number; ty: number; gain: number; chiffres: boolean; source: string | null;
  corr: number | null; pic: number | null;
}

/** État de l'analyse en cours (src/commun.js). */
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
  calInfo?: MesureAnneau[] | undefined;
  calSuspect?: boolean | undefined;
  /** série en cours (0 = première) */
  curSeries: number;
  /** teinte (°) du trou modèle touché par l'utilisateur ; null : détection par la forme */
  holeHue?: number | null;
  holeHueUsed?: number | null | undefined;
  detectMode?: string;
  lastDetect?: InfoDetection | null | undefined;
  /** v43 : rayon (mm) du cordon montré en pointillé autour d'un coup à vérifier ; effacé par un nouveau cadrage */
  cordonVu?: number | undefined;
  lastAlign?: InfoRecalage | null;
  fileSig?: string | null;
  /** grilles 1040 × 1040 (cases de 0,5 mm) : trous de cette photo, de la précédente, chiffres déjà pris pour des trous */
  curGrid?: Uint8Array;
  curGridKey?: string | null;
  curGridImg?: HTMLCanvasElement | null;
  prevGrid?: Uint8Array | null;
  prevHoleGrid?: Uint8Array | null;
  inkGrid?: Uint8Array | null;
  /** aires d'un trou isolé apprises sur la 1re photo, mm² (noir, clair) */
  a1mm?: { D: number; L: number } | null;
  prevDigits?: (number | null)[] | null;
  prevRings?: Float32Array | null;
  prevRingTh?: number;
  ringRef?: { img: HTMLCanvasElement | null; rings: Float32Array | null; th: number } | null;
  /** points des trous de la photo précédente, mm */
  prevPts?: number[][] | null;
  prevTex?: Float32Array | null;
  prevLum?: ReleveLum | null;
  prevCol?: { img: HTMLCanvasElement | null; cal: Calage; raster?: ReleveCouleur | null; avgN?: number } | null;
  carry?: CoupReporte[] | null;
  /** mode Longue-Vue : marge d'exclusion autour de l'existant (cases), règles plus strictes */
  exclCells?: number;
  lvStrict?: boolean;
  /** v53 : trous proposés par le second avis, px image, pas encore comptés (en attente d'un oui) */
  avisOublis?: {x: number; y: number; c: number}[];
  /** v53 : photo jugée par le second avis (ses propositions ne valent que pour elle) */
  avisImg?: HTMLCanvasElement | null;
}

/** Fonctions internes exposées aux tests (tests/*.cjs) par src/main.js, et réglages d'essai lus au chargement. */
interface Window {
  __c50?: Record<string, unknown>;
  __noTex?: boolean; __noDiff?: boolean; __noCol?: boolean;
  __colRatio?: number; __colOld?: number; __lvStack?: number; __lvAvg?: number; __lvConfirm?: number;
}

// Réglages de caméra de la spécification « Image Capture » (Chrome Android), absents des types DOM de TypeScript.
interface MediaSettingsRangeC50 { max: number; min: number; step?: number }
interface MediaTrackCapabilities {
  zoom?: MediaSettingsRangeC50; iso?: MediaSettingsRangeC50; focusDistance?: MediaSettingsRangeC50;
  exposureMode?: string[]; whiteBalanceMode?: string[]; focusMode?: string[];
}
interface MediaTrackSettings { zoom?: number; iso?: number; focusDistance?: number; exposureMode?: string; whiteBalanceMode?: string; focusMode?: string }
interface MediaTrackConstraintSet { zoom?: number; iso?: number; focusDistance?: number; exposureMode?: string; whiteBalanceMode?: string; focusMode?: string }
/** Safari ancien : AudioContext préfixé. */
interface Window { webkitAudioContext?: typeof AudioContext }

/** Page hébergée par Claude : window.claude.use("db") et use("downloads") (absent dans l'appli autonome). */
interface Window { claude?: { use?: (nom: string) => Promise<unknown> } }

/** v53 : ONNX Runtime Web (modele/ort/ort.wasm.min.js), chargé à la demande par src/second-avis.js. Seul ce qui sert est décrit. */
interface OrtTenseur { data: Float32Array; dims: readonly number[]; dispose?: () => void }
interface OrtSession { inputNames: readonly string[]; outputNames: readonly string[]; run(entrees: Record<string, OrtTenseur>): Promise<Record<string, OrtTenseur | undefined>> }
interface OrtModule {
  env: { wasm: { wasmPaths?: string; numThreads?: number } };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => OrtTenseur;
  InferenceSession: { create(modele: Uint8Array, options?: { executionProviders?: string[] }): Promise<OrtSession> };
}
interface Window { ort?: OrtModule }