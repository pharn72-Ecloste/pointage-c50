# Pointage C50

Application web autonome qui analyse la photo d'une cible de tir C50 : elle retrouve les impacts,
compte les points selon la règle ISSF, mesure le groupement (écart-types, point moyen d'impact)
et garde un historique des séances. Elle sert à un seul tireur, sur son téléphone Android, au stand
et sans réseau.

Ce fichier donne l'essentiel. L'historique des décisions et les mesures de terrain sont dans
`docs/PASSATION.md` : lis-le avant de toucher à la détection.

## Avec qui tu travailles

L'utilisateur est tireur sportif. Il n'est pas développeur et découvre GitHub : explique chaque manipulation
pas à pas, sans jargon, et propose toujours le chemin le plus simple.

- Réponds en français, d'un ton direct. Phrases de longueur variée, pas de transitions lourdes,
  pas de listes quand un paragraphe suffit.
- Ne valide jamais une affirmation sans la vérifier. S'il se trompe, dis-le clairement. Si tu ne peux
  pas vérifier, dis « je ne peux pas vérifier ».
- Termine une analyse par ton niveau de confiance (élevé, moyen, faible) et par la meilleure décision.
- Son poste Windows n'a ni Node ni terminal de développement : tout se fait dans les sessions cloud.
- Il juge l'appli sur ses vraies cibles. Une affirmation du type « la détection marche » doit s'appuyer
  sur les photos de test, jamais sur une cible de synthèse seule.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | HTML et CSS de l'application ; charge le JavaScript par `<script type="module" src="src/main.js">`. |
| `src/*.js` | Depuis la v38, le JavaScript en modules natifs, sans compilation : `commun` (constantes, `$`, `state`, `ls`), `score` (points, statistiques), `calage`, `detection`, `series` (recalage entre photos, contrôle par la photo précédente), `interface` (dessin, saisie, import par lot), `donnees` (`esc`, `nettoieSeance`, testables sous Node), `historique` (tireurs, réglages, stockage, historique, export, import), `longue-vue`, `stand` (v44 : barre au pouce en bas de l'écran du téléphone, écran gardé allumé), `partage` (v48 : « Partager cette séance »), `rapport` (v52 : rapport PDF d'une page écrit à la main, sans bibliothèque, testable sous Node), `avis` (v53 : règles du second avis, testables sous Node), `second-avis` (v53 : modèle YOLOX chargé à la demande), `photo-unique` (v63 : « Une photo à la fin »), `main` (démarrage, `window.__c50` pour les tests). Un module ne peut pas réaffecter la variable d'un autre : passer par une fonction (`setInk`, `setLvColLast`). |
| `sw.js` | Service worker : cache pour le fonctionnement hors ligne. Depuis la v39, la page et ses modules forment une « coquille » mise à jour d'un seul bloc : à chaque ouverture en ligne, les 17 fichiers sont téléchargés (16 avant la v63, 14 avant la v53, 13 avant la v52, 12 avant la v48, 11 avant la v44) ; s'ils arrivent tous en moins de 3 s, ils remplacent la coquille, sinon la page et tous ses modules viennent de la précédente. **Tout nouveau module doit être ajouté à `MODULES`** (vérifié par `tests/unit/regles.test.js` et par le test hors ligne). |
| `modele/` | v53, second avis : `yolox-c50.onnx` (YOLOX-S, Apache 2.0, réentraîné sur les photos du banc et des camarades, entrée 1280 px, 34 Mo) et `ort/` (ONNX Runtime Web 1.31.1, MIT : `ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs` et `.wasm`, 14 Mo). Rien n'est téléchargé avant le premier « Second avis » (depuis la v63, en mode « Une photo à la fin », la première photo analysée le lance seule, donc le téléchargement aussi) ; ensuite le service worker les garde dans le cache `pointage-c50-modele-1`, qui survit aux mises à jour (à renommer si le modèle change). Provenance et licences : `modele/LISEZMOI.md`. |
| `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png` | Installation comme appli (PWA). |
| `outils/partage.cjs` | v48 : déballe un fichier « Partager cette séance » reçu d'un tireur en photos JPEG et en `verite-<date>.json`, à contrôler avant l'ajout au banc. |
| `tests/detection.test.cjs` | Test de non-régression de la détection (`npm run banc`). Depuis la v38, l'appli est servie en http par `tests/serveur.cjs` : les modules ne se chargent pas en `file://`. |
| `tests/unit/*.test.js` | Tests unitaires `node:test` (score et règle du cordon, calage et perspective, vérification des séances importées, règles du dépôt). |
| `tests/integration.test.cjs` | Tests dans Chromium : démarrage, hors ligne complet, page d'erreur 503, fichier piégé, restauration à l'identique, mise à jour sur réseau lent (v39 : jamais la nouvelle page avec d'anciens modules). |
| `tsconfig.json` | Vérification des types (TypeScript sur le JavaScript, sans compilation) des fichiers marqués `// @ts-check`, en mode strict, sauf `noUncheckedIndexedAccess`, laissé de côté exprès : sur les tableaux de pixels il imposerait une vérification à chaque lecture. Une case de tableau lue hors limites n'est donc pas signalée. Aucun `any`, `@ts-ignore` ni `@ts-nocheck`. |
| `types/c50.d.ts`, `types/elements.d.ts` | Depuis la v40, types partagés (coup, calage, séance, état `state`…) et types des éléments de la page. `elements.d.ts` est généré par `node outils/elements.cjs` : **à relancer après tout ajout ou changement d'`id` dans `index.html`** (un test le vérifie). `$("id")` lève une erreur si l'élément manque ; pour un élément créé plus tard par le code (détail de l'historique), utiliser `$dyn("id")`, qui rend `null`. |
| `tests/photos/` | Séances réelles : 02/10/2026 (9 mm, 10 m, 3 photos), 04/10/2026 (9 mm, 25 m, 2 photos, plus deux recadrages pour le calage), DDM4 .300 BLK (25 m, 3 photos de 5 coups ; la série 1 porte les annotations au pied à coulisse de l'utilisateur), 11/10/2026 (9 mm, 25 m, 5 photos : 10 + 5 + 5 + 5 + 5 coups), 23/10/2026 (P320 X-Carry, 9 mm, 15 m, fond bleu, 6 photos de 5 coups), 01/11/2026 (9 mm, 25 m, photos prises à l'oculaire d'une longue-vue, cible à 10 noir, 5 photos d'un coup), 06/11/2026 (9 mm, 25 m, images de la caméra en mode Longue-Vue ramenées à 2600 px, cible à 10 blanc, 30 photos d'un coup), 15/11/2026 (9 mm, 25 m, photos à travers la longue-vue ramenées à 2600 px, cible à 10 blanc, fond clair derrière la cible, 9 photos pour 15 coups), 20/11/2026 (P320 X-Carry, 9 mm, 15 m, fond bleu, 3 photos de 5 coups), 11/12/2026 (P320 X-Five, 9 mm, 15 m, fond bleu foncé, 3 photos : 5 + 4 + 11 coups), 13/12/2026 (P320 X-Carry, 9 mm, 15 m, une seule photo après 15 coups, grande déchirure dans le 10), 15/12/2026 (.45 ACP, 25 m, une photo de 5 coups envoyée par un camarade avec « Partager cette séance », cible à 10 noir, publiée avec son accord), 24/10/2026 (.38 Special, 25 m, 6 photos d'une même cible, 10 + 5 + 5 + 5 + 10 + 10 coups, envoyées par un camarade avec « Partager cette séance », cible à 10 noir sur un mur clair, publiées avec son accord), 24/12/2026 (9 mm, 15 m, une photo de 10 coups tirée d'un fichier « Partager cette séance », sans EXIF ; trou sur le cordon 4/5), 30/12/2026 (9 mm, 15 m, fond bleu, une même journée : P320 X-Carry puis P320 X-Five, chacun sur sa cible, 4 photos de 5 coups). |
| `tests/direct-simule.cjs` | Direct Longue-Vue simulé sur une séance (images bruitées, caméra automatique ou figée), hors de `npm test`. |
| `tests/direct-camera.cjs` | Direct de bout en bout avec caméra et micro simulés : délai entre un coup et son annonce, avec ou sans le bruit du coup, hors de `npm test`. |
| `tests/attendu*.json` | Résultats de référence, vérifiés sur l'image et contre le comptage de l'utilisateur. |
| `tests/verite-*.json` | Vérité terrain : positions de l'utilisateur après correction, tirées de sa sauvegarde `.json`. Base du banc d'essai. |
| `docs/PASSATION.md` | Historique, mesures au pied à coulisse, décisions et pistes. |
| `.claude/settings.json`, `.claude/hooks/types.cjs` | Réglages des sessions Claude Code (28/12, aucun effet sur l'appli) : refus d'un envoi direct ou forcé sur `main`, question avant `--record` et avant toute modification de `tests/attendu*.json` ou `tests/verite-*.json`, vérification des types après chaque modification d'un `.js`, `.cjs` ou `.ts` (sautée sans `npm install`). Depuis le 28/12, `main` est aussi protégée sur GitHub : la fusion exige le check « banc » vert, administrateur compris. |
| `.github/workflows/banc.yml` | Banc d'essai (`npm test`) lancé par GitHub sur chaque demande de fusion vers `main` : voyant vert ou rouge sur la page de la demande. |

## Mise en ligne

GitHub Pages publie la branche `main`, dossier racine. **Tout commit sur `main` est en production
en une à deux minutes**, sur le téléphone de l'utilisateur. Travaille donc sur une branche, fais passer le test,
puis propose la fusion.

À chaque livraison :

1. Incrémente le numéro de version affiché sous le titre : cherche `· v63` dans `src/historique.js`.
2. Incrémente le nom du cache dans `sw.js` (`pointage-c50-v63`). Un test vérifie que les deux numéros sont égaux.
3. Dis à l'utilisateur quel numéro il doit lire sur son téléphone pour confirmer la mise à jour.

Les séances sont stockées dans le `localStorage` du téléphone (`c50_seances`, `c50_settings`,
`c50_hmetric`, et depuis la v15 `c50_tireurs` : la liste des tireurs et de leurs armes ; depuis la v16, chaque arme
porte aussi `click` et `unit`, la valeur d'un clic de ses organes de visée ; depuis la v23, `c50_lvcam` garde l'objectif et le zoom choisis en mode Longue-Vue, et depuis la v32 `fige: false` si l'utilisateur a décoché « Figer la lumière et la mise au point », depuis la v34 `son: true` s'il a coché « Analyser aussitôt après le bruit d'un coup »). **Ne change jamais leur format sans conserver la lecture de l'ancien** : il n'existe
aucune autre copie que les sauvegardes `.json` que l'utilisateur fait à la main. Depuis la v42, toute lecture du stockage passe
par `src/donnees.js` (`seancesLues`, `tireursLus`, `reglagesLus`, testés sous Node) : ce que l'appli a écrit ressort identique, une
entrée illisible (ou un texte JSON cassé) est mise de côté dans `illisibles`, réécrite telle quelle en fin de `c50_seances`, signalée
dans l'historique et sauvée dans le champ `abimees` de la sauvegarde `.json` (« Restaurer » la reprend). Une séance contient
`shots: [[x, y, série, pointsCorrigés?], …]` en millimètres, origine au centre, y vers le haut.
Depuis la v44, `c50_brouillon` garde la séance en cours au format d'une séance (réécrite 0,6 s après chaque changement, onglet
Analyse et vraie photo seulement) : si la page a été fermée sans « Enregistrer », elle est rangée dans l'historique à l'ouverture
suivante et un cadre le dit. Elle est effacée dès que la séance est enregistrée ou vidée. Depuis la v45, si la séance en cours
prolonge une séance déjà enregistrée, le brouillon porte `brouillonDe` (son identifiant) et la reprise met à jour cette séance
(coups et séries, le reste tel qu'enregistré) au lieu d'en ajouter une ; seuls les coups et les séries font un brouillon (changer de
tireur ou d'arme, non) ; un brouillon que le stockage refuse de ranger n'est jamais effacé et repasse après chaque enregistrement réussi.
Depuis la v15, une séance peut porter `tireur` : le nom d'un autre tireur. Les séances du propriétaire du
téléphone (le premier de `c50_tireurs`) n'ont **pas** ce champ, celles d'avant la v15 non plus : elles suivent son
nom même s'il le renomme. « Restaurer » reprend ses propres séances ; « Importer un tireur » range la sauvegarde
d'un autre tireur à son nom, avec des identifiants préfixés `t-<nom>-` pour ne jamais se mélanger aux siennes.

Le même `index.html` a aussi tourné comme page hébergée par Claude, où `window.claude.use("db")`
et `use("downloads")` existent. En version autonome `window.claude` est absent : l'historique passe
par `localStorage` et les exports par un lien de téléchargement. Garde ces deux branches intactes. Depuis la v38 (modules), une page hébergée par Claude devrait servir tout le dossier `src/` avec `index.html` : un seul fichier ne suffit plus.

## La cible et le calcul des points

Cible C50 (GEF n° 50, précision pistolet ISSF) : zones de 25 mm de large, zone 10 de rayon 25 mm,
visuel noir de rayon 100 mm (zones 7 à 10), 10 intérieur de rayon 12,5 mm. Deux modèles existent :
centre du 10 blanc (celui utilisé ici) ou noir. Le code détecte lequel.

Règle du cordon : un impact compte la zone supérieure dès que le bord de l'ogive touche le cordon.
On calcule donc avec `distance au centre − calibre / 2`, et avec le diamètre de l'ogive (9 mm), pas
celui du trou visible. Depuis la v43 (« score honnête », `DOUTE_MM` et `fourchette` dans `src/score.js`), un coup dont le
bord passe à moins de 1 mm d'un cordon est « à vérifier » : ≈ dans le tableau, ligne dans le cadre « À vérifier » sous les points
(« Voir » cadre la photo sur le coup et trace le cordon ; un chiffre fixe ses points comme la jauge, `h.o`), et le total s'affiche
« entre … et … ». Chaque coup annoncé non localisé dans la série en cours élargit la fourchette de 0 à 10 points ; un faux trou
n'est pas couvert. Seuil mesuré le 23/12 sur les 5 séances papier (18 séries, 110 coups) : les 2 erreurs de cordon (bord à 0,45 et
0,52 mm) signalées, environ 0,7 coup à vérifier par série ; l'ancien seuil de 0,4 mm n'en signalait aucune. Réglé sur 2 erreurs
seulement. Le tableau « Fiabilité mesurée sur tes cibles » (`index.html`) reprend le banc de la v42 : à mettre à jour à la main
quand le banc change.

## La détection, dans l'ordre (`detectHoles`)

1. **Calage** (`calibrate`, qui appelle `autoCalib` puis `refineCalib`). Le visuel noir donne une première ellipse. Puis on relève
   sur 240 rayons les cordons blancs du 9 (r = 50) et du 8 (r = 75) et le bord du visuel (r = 100).
   Le décalage de leurs centres, proportionnel à r², donne la perspective. Modèle :
   `p = c0 + M·u / (1 + w·u)`. Sans cette étape le centre est faux de 3 mm sur une photo prise de biais.
   Le cercle de rayon r a pour image une ellipse décalée de −M·w·r² (pas r²/2 : erreur des v8 à v12, qui
   doublait la perspective et déplaçait de 3 à 5 mm les points proches du bord du visuel).
   Si les trois anneaux ne sont pas retrouvés, le disque noir pris au départ était sans doute l'intérieur
   d'un cordon : on réessaie à l'échelle 100/75 et 100/50, puis avec une fermeture morphologique. Sans bord
   du visuel ou avec un seul anneau, le calage est « douteux » : rien n'est détecté, l'utilisateur recale.
2. **Masque « pas du papier »**. Le carton n'a que deux teintes. Un pixel qui s'écarte de la teinte
   locale attendue (luminance et couleur, par cellules de 40 mm) est un candidat. Cette méthode ne
   dépend pas de ce qu'il y a derrière la cible.
3. **Nettoyage** : fermeture puis ouverture morphologiques, qui effacent cordons et chiffres.
4. **Tri par la forme** : on rejette ce qui touche le bord de la photo, ce dont le contour est flou
   (ombres), ce qui est démesuré, et les fragments de chiffres imprimés.
5. **Taille d'un trou isolé**, apprise sur la cible et bornée par les mesures au pied à coulisse,
   séparément sur le noir et sur le clair.
6. **Nombre d'impacts par trou** : un trou nettement plus grand que la normale est découpé (k-means).
   Si le nombre de coups annoncé n'est pas atteint, le reste est signalé « non localisé », jamais inventé.
7. **Centre de l'impact** : sur l'ouverture (le vide), pas sur les fibres arrachées.
8. **Séries** : à la photo suivante, on recale sur la précédente puis on retire tout ce qui était
   déjà troué. Seuls les nouveaux trous sont comptés. Depuis la v22, la rotation entre photos vient de la
   corrélation des trois anneaux de chiffres blancs (9, 8 et 7, entre 29 et 96 mm) relevés sur le calage brut
   de chaque photo (`ringPolar`, `ringRotation`) ; à défaut, des quatre « 9 » (`digitAngles`). Les trous
   n'affinent que le décalage. Sur un groupement serré, les trous seuls se trompaient de 4 à 5° ; les quatre « 9 »
   seuls dérivaient sur le 23/10 (2,2° d'erreur à la photo 6), un trou près d'un chiffre tirant leur mesure.
   Depuis la v30, quand la rotation vient des anneaux, le décalage vient de l'image entière (`texGrad`, `texShift` :
   relief des cordons, chiffres et trous entre 15 et 105 mm, tous les 0,5 mm) et non plus des trous, qui
   s'égaraient de 2 à 4 mm sur les photos floues ou au zoom changé du 06/11. Sur les autres séances le décalage
   tombe sous 0,1 mm, points inchangés. Photos à la longue-vue seulement (champ de l'oculaire repéré) : contrôle par
   la photo précédente (`diffMap`, `diffRefine`) ; un nouvel impact qui n'a pas assombri au moins 18 mm² autour de
   lui, ou qui s'éclaircit presque autant (chiffre flou), est écarté ; s'il manque des coups annoncés, les zones les
   plus assombries deviennent des impacts, avant les positions estimées dans les déchirures. Sur papier un trou peut
   éclaircir (11/10, 23/10) : la règle y faisait perdre 15 coups sur 60, elle n'y est pas appliquée.
   Depuis la v31, ce contrôle porte sur le changement de couleur (`colorRaster`, `colorDiff`, `colRefine`) : recalage fin
   affine, flou égalisé par carrés de 20 mm, Lab avec la luminosité comptée à 30 %. Le 15/11 (fond clair), un trou du noir
   éclaircissait et brunissait : la v30 n'en voyait aucun sur 10. Un changement sur un chiffre compte moitié, sur un ancien
   trou 20 % de moins ; un changement seul devient un coup s'il dépasse 10 et le suivant de 20 % (pointillé, à vérifier).
9. **Coups tombés dans une déchirure** (mode séries, seulement s'il manque des coups annoncés) : pour chaque
   déchirure, surplus = surface gagnée depuis la photo précédente − surface des nouveaux impacts comptés
   dedans. Chaque coup manquant va à la déchirure au plus grand surplus (au moins 0,4 trou isolé), en
   position estimée (`est`, pointillé). Le bruit d'une photo à l'autre reste sous 0,5 trou. La surface dit
   où, jamais combien : le nombre vient de l'utilisateur.

## Tester avant de livrer

```
npm install
npx playwright install chromium
npm test
```

`npm test` enchaîne la vérification des types (`npm run types`), les tests unitaires (`npm run test:unit`), les tests
d'intégration (`npm run test:integration`) et le banc d'essai (`npm run banc`, environ 2 minutes).

Depuis la v37, GitHub lance aussi ce test sur chaque demande de fusion vers `main` (`.github/workflows/banc.yml`). Un voyant
rouge sur la demande veut dire qu'il ne faut pas fusionner. Le voyant ne remplace pas le regard sur l'image avant `--record`.

Le test rejoue la séance du 02/10/2026 et compare à `tests/attendu.json` : 9, 10 puis 9 impacts
localisés, 265 points en automatique. Après les trois corrections manuelles de l'utilisateur, la séance vaut
283 points sur 300 (91, 93, 99). Depuis la v13 (perspective corrigée, coup caché placé), l'automatique donne 82, 175 puis 274 :
l'impact n° 4 passe à 9 comme à la jauge, et le coup ajouté à la main en série 3 est placé, compté 10.
Il rejoue aussi la séance du 04/10/2026 (25 m) : 10 puis 10 impacts, 70 + 74 = 144 points ; la séance
DDM4 .300 BLK (25 m, 5 + 5 + 5) : 15 coups, 50, 50 et 49 points, égal au comptage de l'utilisateur à la
jauge (149), dont 5 coups placés dans des déchirures ; et le calage sur deux recadrages qui le faisaient
échouer en v11.

**Banc d'essai (vérité terrain).** Pour la séance du 11/10/2026, le test compare aussi l'appli aux 30 positions
corrigées par l'utilisateur (`tests/verite-2026-10-11.json`) : coups retrouvés à 3 mm dans la bonne série, et
impacts en trop. Niveau de la v14 : 28 sur 30, 4 en trop ; v35 : 30 sur 30, 0 en trop. Même banc pour la séance du 23/10/2026
(`tests/verite-2026-10-23.json`) : 28 sur 30, 2 en trop depuis la v22. Et pour le 01/11/2026 (`tests/verite-2026-11-01.json`,
photos à l'oculaire) : 5 sur 5, 1 en trop depuis la v30 (4 en trop en v27, 15 en v26). Et pour le 06/11/2026 (`tests/verite-2026-11-06.json`, 30 photos en mode Longue-Vue, saisie avec l'import par lot) : 27 sur 30, 3 en trop depuis la v30 (14 sur 30 et 19 en trop en v29) ; le coup de la série 21, passé dans un trou existant, est introuvable. 23/10 : 29 sur 30, 1 en trop depuis la v30. v31 : 06/11 27 sur 30 et 1 en trop, 01/11 5 sur 5 et 0 en trop, autres séances identiques. Et pour le 15/11/2026 (`tests/verite-2026-11-15.json`, longue-vue, fond clair, coups rangés photo par photo) : 6 sur 15, 2 en trop en v31 ; rien de juste sur les photos 1 à 4, mal cadrées. Et pour le 20/11/2026 (`tests/verite-2026-11-20.json`) : 14 sur 15, 1 en trop en v35 (9 sur 15 et 5 en trop en v34) ; et le 11/12/2026 (`tests/verite-2026-12-11.json`) : 18 sur 20, 1 en trop (15 et 3 en v34) ; et le 13/12/2026 (`tests/verite-2026-12-13.json`, une seule photo) : 12 sur 15, 3 en trop en v35 (trou collé au « 9 » de gauche, trou mince en haut du 10 et bout de la déchirure manqués ; la déchirure reçoit 8 coups au lieu de 6). Et le 15/12/2026 (`tests/verite-2026-12-15.json`, .45 ACP, une photo, positions de la détection v51 du téléphone vérifiées sur la photo) : 5 sur 5, 0 en trop en v51. Et le 24/10/2026 d'un camarade (`tests/verite-2026-10-24.json`, 6 photos, 45 coups, positions corrigées par le tireur et contrôlées sur les photos) : 42 sur 45, 3 en trop en v61, 380 points pour 381 (.38 Special joué en 9 mm, l'appli n'ayant pas ce calibre ; depuis la v62 joué en .38 Special, 42 sur 45, 3 en trop, 381 points ; deux trous collés au « 9 » de gauche, un collé à un ancien trou ; les 3 en trop sont des coups estimés posés sur d'anciens trous entourés d'un halo de fibres). Et le 24/12/2026 (`tests/verite-2026-12-24.json`, une photo, 10 coups ; 9 positions de la détection v48 du téléphone sans correction, la 10e de la v50, toutes vérifiées sur la photo) : jouée deux fois, en rendu normal (9 sur 10, 0 en trop : le trou sur le « 7 » du bas, 21,9 mm² pour un seuil de 22,9, est écarté comme fragment de chiffre) et « sans lissage » (`sansLissage` : toute image dessinée sur un canvas est réduite sans lissage, rendu qui reproduit au dixième de mm les 9 coups du téléphone ; 10 sur 10, 0 en trop en v50, 9 sur 10 en v48). Le banc ne mesure que le Chromium de bureau : sans lissage sur tout le banc, la v48 comme la v50 donnent 06/11 26 sur 30 et un faux trou de plus sur 06/11, 15/11 et 11/12. Et le 30/12/2026, deux séances du même jour (`tests/verite-2026-12-30-xcarry.json` et `-xfive.json`, 4 × 5 coups chacune, positions corrigées par l'utilisateur et contrôlées sur les photos) : X-Carry 19 sur 20, 1 en trop en v62 (coup de la série 4 dans la grande déchirure du haut du 10 placé 3,1 mm au-dessus de la position notée, 180 points pour 181) ; X-Five 19 sur 20, 1 en trop (trou de la série 3 collé au « 9 » de gauche manqué, un ancien trou découpé à sa place, 175 points pour 174). Le test vérifie aussi chaque rotation entre
photos à 0,2° près contre une référence (`rotRef`) mesurée hors de l'appli sur les trois anneaux de chiffres. Attention :
la vérité terrain hérite du recalage de l'appli du téléphone pour les coups non déplacés, elle ne juge pas la rotation. Le plancher échoue si l'on recule ; quand une
amélioration le dépasse, relève-le. Chaque nouvelle séance avec photos et sauvegarde `.json` s'ajoute de la
même façon : c'est sur l'ensemble des séances qu'on règle la détection, jamais sur une seule.
Dans la session cloud, si Playwright ne trouve pas son navigateur, lance le test avec
`PW_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npm test` (chemin du 22/12/2026 ; s'il change : `find /opt/pw-browsers -maxdepth 3 -name chrome -type f`). N'utilise `--record` qu'après avoir regardé le résultat sur l'image :
réécrire la référence pour faire passer un test, c'est perdre le garde-fou.

## Limites connues, à ne pas présenter comme résolues

- Une balle passée entièrement dans un trou existant ne laisse aucune trace. Aucune méthode sur photo
  ne la retrouvera.
- Un trou dont le carton s'est refermé n'est pas vu : sur la photo 1, deux balles superposées à 4 h
  ont été comptées pour une.
- Dans les grandes déchirures, le nombre d'impacts est fiable avec le mode séries, mais leur position
  est estimée. Sur le 02/10, le coup placé en série 3 tombe à 17 mm de la position notée par l'utilisateur
  (même zone, même score) : ne présente jamais une position estimée comme mesurée.
- Validé sur des séances réelles : 9 mm à 10, 15 et 25 m, .300 BLK supersonique à 25 m, .45 ACP à 25 m (une seule photo de
  5 coups espacés, 15/12), .38 Special à 25 m (24/10, joué en .38 Special au banc depuis la v62) ; le modèle à 10 noir sur trois séances (01/11 à l'oculaire, 15/12 et 24/10 en photo directe). Rien n'a été testé au .300 Win Mag, en subsonique, ni au-delà de 25 m.
- Chiffres blancs du visuel (v27) : un candidat centré sur l'emplacement d'un chiffre (3 mm), fait d'encre claire et
  neutre (≥ 20 %) et presque sans sombre (< 30 %) est écarté, et retiré de la mémoire « déjà troué ». En mode séries,
  s'il apparaît sur un chiffre jamais pris pour un trou avant et qu'il a la taille d'une balle (≥ 85 % de la section de
  l'ogive), il est gardé : c'est un coup. Sur la première photo, un coup sur fond clair tombé au centre d'un chiffre
  peut donc être écarté.
- Au .300 BLK, le trou visible est plus petit que l'ogive (5,6 à 7,8 mm pour 7,82 mm) : près d'un cordon,
  le comptage à l'œil peut donner un point de moins que la jauge et que l'appli.
- Fond sombre derrière la cible : à travers un trou du visuel noir, il peut avoir la luminance du carton.
  Le trou ne se distingue plus que par sa teinte et passait sous le seuil (11/10 : deux trous vus une série trop tard ;
  11/12 : trois trous sur fond bleu marine jamais vus). Depuis la v35, dans le noir, un écart surtout de couleur passe à 55 % du
  seuil (pas sur les photos à l'oculaire) : 11/10 à 30 sur 30. Réglé sur 4 séances (fond bleu ou sombre) seulement.
- Élastique tendu en haut du carton (v35) : rejeté s'il forme sur le masque brut une bande de plus de 150 mm de large et
  deux fois moins haute. Un élastique plus court ou en travers pourrait encore donner un faux trou.
  v50 : une bande dont plus de la moitié des pixels sont à moins de 1,5 mm d'un cordon (rayon multiple de 25 mm) n'est pas un
  élastique : un trou posé sur un cordon y reste relié à l'arc imprimé (24/12, trou du cordon 4/5 rejeté en v48 sur le téléphone).
  Arcs de cordon mesurés à 86–88 %, élastiques du 20/11 et du 11/12 à 11–13 % : réglé sur 2 élastiques et 1 trou de cordon. Un
  élastique posé le long d'un cordon redeviendrait un faux trou.
- Trou double allongé (v35) : découpé en deux s'il fait au moins 1,8 fois sa largeur et 1,5 calibre et qu'un coup manque.
- La détection reste sensible à de petits écarts de calage : un décalage de quelques dixièmes de mm
  suffit à faire apparaître un fragment de chiffre ou à changer le découpage d'une déchirure.
- Mode Longue-Vue : un seul essai réel (27/10, Samsung S21, longue-vue SV28, cible à 10 noir) : calage refusé, le
  cordon du 9 n'est pas retrouvé sur une image floue à environ 2 px/mm. Depuis la v24, le cercle de l'oculaire est
  repéré et le noir autour repeint couleur papier (sans quoi le calage prenait le cadre noir pour le visuel), et le
  bouton « Enregistrer l'image » sauve l'image réelle de la caméra pour régler le calage. Images enregistrées le 28/10 :
  calage juste quand le visuel est entier dans l'oculaire, mais les vrais trous (fond sombre, 25 m) restent invisibles
  à la détection. v25 : bord réel de l'oculaire retiré à chaque image, annonce après trois images identiques ; sur
  45 images bougées tirées de celle du 28/10, plus aucune fausse annonce. v26 : chaque image est comparée à la
  précédente (référence glissante) ; un changement brusque d'échelle (> 2 %) ou de lumière (> 8 %) fait de l'image la
  nouvelle référence sans rien annoncer (un coup tiré à cet instant est perdu) ; marge d'exclusion de 2 mm autour de
  l'existant. Deux images réelles du 28/10 (lumière et zoom différents) ne donnent plus de fausse annonce. Un artefact
  qui reste au même endroit sur trois images peut encore être annoncé ; une balle passée dans un trou existant ne l'est pas.
  v27 : confirmation trou par trou (la voix était restée muette au stand le 01/11 : des faux trous qui clignotent
  empêchaient de confirmer le vrai) ; cercle de l'oculaire ajusté sur son contour, même s'il déborde de l'image ; bord du
  champ traité comme le bord d'une photo ; photos importées prises à l'oculaire recadrées de la même façon. Rejeu du
  01/11 en direct : les 4 coups suivant le calage annoncés, 1 fausse annonce (bande d'ombre). Jamais vérifié en direct.
- Ombre portée sur la zone claire (carton courbé en haut) : depuis la v21, un morceau de cordon épaissi par l'ombre,
  allongé et au contour mou, est rejeté (3 faux trous de moins le 23/10). Une ombre plus nette ou un vrai trou très
  allongé dans le clair pourraient passer du mauvais côté de la règle : elle n'est réglée que sur 5 séances.
- Saisie des séries (v28) : une série sans impact reste affichée (« 0 coup ») et comptée dans `series` ; « Annuler la dernière
  photo » (un seul niveau) retire la dernière photo importée par « Photo série suivante » avec sa série ; alerte si cette
  photo est le même fichier que la précédente ou n'apporte aucun trou ; « Supprimer la série N » dans l'historique
  renumérote les suivantes. Un coup estimé n'est plus placé dans une « déchirure » qui touche le bord de la photo ou du champ
  de l'oculaire (06/11 : 11 coups à 12–15 cm du centre, hors du carton) ; sur cette séance il tombe alors dans une vraie
  déchirure, au bon endroit 1 fois sur 3. Le décalage de 3 à 4 mm du recalage par les trous (photos 8–9) est corrigé en
  v30 par le recalage sur l'image.
- Import par lot (v29) : « Importer une série de photos » prend toutes les photos d'une séance, une par série, rangées
  par numéro de fichier (sinon par date) ; liste à vérifier (ordre, doublons, coups par photo), puis analyse enchaînée,
  identique à « Photo série suivante » photo après photo (06/11 : mêmes impacts par série). Revue « ◀ Série k / N ▶ » :
  chaque série sur sa photo (redécodée à la demande, les fichiers ne sont pas gardés après la séance), anciens impacts
  en gris, « Détecter » désactivé hors de la dernière série. Corriger une série ne recalcule pas les suivantes.
  v30 : le compteur « N impacts pour N coups » et le ⚠ suivent les corrections ; après ◀ ▶, « Photo série suivante »
  retrouve les anneaux bruts de la dernière photo (rotation du 23/10 : 2,86°, comme sans retour arrière).
- Contrôle par la photo précédente (v30, photos à la longue-vue) : réglé sur deux séances seulement (01/11 et 06/11,
  25 m, fond sombre derrière la cible). Un coup ajouté par ce contrôle est placé au centre de la zone assombrie, qui
  peut s'écarter de 3 mm du trou (06/11, série 8). Si aucun coup n'a laissé de trace (balle passée dans un trou), la
  plus forte zone assombrie par le flou autour d'un ancien trou peut être prise pour lui (06/11, séries 14 et 21, à 5 cm
  du vrai coup). Ces coups (18 sur 30 le 06/11, dont 3 faux) sont donc marqués `est` et `diff` : cercle en pointillé,
  message dédié, série comptée « à vérifier » dans l'import par lot ; la marque suit la série aux photos suivantes et
  tombe quand l'utilisateur déplace le cercle (de même pour un coup estimé dans une déchirure).
- Mode direct et changement de couleur (v31) : réglés sur deux séances seulement (06/11 fond sombre, 15/11 fond clair),
  jamais essayés en direct au stand. Direct simulé : 06/11 23 annonces justes sur 29, 1 fausse ; 15/11 5 justes, 0 fausse.
  Au-delà de 6 % de zoom ou 25 % de lumière, l'image redevient référence sans rien annoncer. La séance du 15/11 est au banc
  (6 sur 15) ; sa vérité range chaque coup sur la première photo où son trou se voit (photos 1 et 2 confirmées par
  l'utilisateur), un coup hors du champ sur les photos 1, 3 et 4 a pu être tiré plus tôt.
  L'assistant de calage (ligne « Cadrage ») ne mesure que l'image : il ne règle rien tout seul.
- Caméra figée et référence moyennée (v32, direct Longue-Vue) : après le calage, l'appli demande au téléphone de figer
  exposition, balance des blancs et mise au point (`lvFigerCamera`, `applyConstraints`) ; tout repasse en automatique avant
  un nouveau calage ou un changement d'objectif ou de zoom. Jamais essayé sur un vrai téléphone : chaque modèle n'honore pas
  tout, le statut dit ce qui a été figé. Le gain n'est mesuré qu'en simulation (`tests/direct-simule.cjs`, images bruitées
  avec une exposition et une balance des blancs qui flottent de ±8 % et ±3 %, amplitudes supposées, pas mesurées) : 06/11,
  3 tirages, 47 annonces justes sur 87 en automatique contre 59 figée. La référence moyennée (`LV_AVG` = 4 images sans coup,
  recalées) ne change rien sur le 15/11 et peu sur le 06/11 (automatique 47 → 51 justes, figée 59 → 59 et 3 → 1 fausse).
  Premier essai réel (15/11, Android) : image très sombre dès que la caméra est figée. Cause, lue dans le code de Chrome
  Android (`VideoCaptureCamera2.java`) : `exposureMode: "manual"` coupe l'exposition automatique et garde la durée de pose,
  mais n'impose l'ISO que si la page le donne, et `getSettings()` ne donne pas l'ISO en automatique ; le capteur retombait
  sur sa sensibilité par défaut. v33 : l'ISO est cherché (6 essais au plus) pour retrouver la luminosité du papier mesurée
  juste avant ; à plus de 25 % d'écart, l'exposition repasse en automatique et le statut le dit. La balance des blancs est
  verrouillée sans température imposée. Chrome ne relit pas ces verrous dans `getSettings()` : seule la luminosité est
  contrôlée. Vérifié sur une caméra simulée seulement, pas encore sur le téléphone.
- Pile d'images, bruit du coup, sonde ISO (v34, direct Longue-Vue) : chaque analyse moyenne 3 images recalées (`lvStack`) ;
  direct simulé 06/11 caméra figée 65 justes sur 87 contre 59 en v33 (contrôle sur six tirages : 126 contre 117 sur 174,
  gain d'environ 5 %, pas nettement au-dessus du hasard), sans gain net en automatique ni sur le 15/11. La case
  « Analyser aussitôt après le bruit d'un coup » (décochée par défaut) avance l'analyse au bruit du départ : réglée sur des
  sons de synthèse, jamais entendue au stand ; avec des écouteurs Bluetooth, Android peut basculer sur le micro du casque
  (non vérifié). La sonde ISO repère un téléphone qui ignore l'ISO ou l'applique lentement (caméra simulée seulement) ;
  papier saturé en scène très claire : rien ne peut le prouver, le statut le dit.
  « Retirer le dernier coup » retire une fausse annonce en direct.
- La rotation de la première photo n'est pas corrigée (seule la rotation entre photos d'une série l'est) :
  une photo penchée fausse la répartition horizontal/vertical, pas le score. Depuis la v58, une cible couchée ou tête en bas
  (quart de tour exact) est remise droite, voir plus bas ; un petit angle ne l'est toujours pas.
- Cible couchée (v58, `quartsPourRedresser` et `tourneCanvas` dans `src/series.js`) : une cible posée à plat et photographiée
  d'au-dessus arrive souvent couchée, le téléphone écrivant une orientation fausse dans la photo (S21, 27/12 : quatre photos de
  travers d'un quart de tour étiquetées « tournée de 180° » ; un fichier « Partager cette séance » plaçait le tir 29 mm à droite au
  lieu de 29 mm trop haut). À la première analyse de chaque photo, les douze chiffres blancs du visuel (9, 8, 7 sur les axes) disent
  le sens : un chiffre est plus haut que large, un « 7 » a son encre en haut. Si la cible n'est pas droite, la photo est tournée puis
  recalée, et un message le dit. Mesuré le 28/12 : 72 photos du banc tournées dans les 4 sens, 280 justes, 8 sans réponse, 0 faux ;
  86 photos reçues, 5 redressées (toutes justes à l'œil), 0 faux. Le banc est inchangé (toutes ses photos sont droites). Les quarts
  de tour sont gardés par fichier pour la séance (`quarts`, `src/interface.js`) : la revue d'un lot et « Partager cette séance »
  reprennent la photo dans le même sens. « ↻ Quart de tour » (séance d'une seule photo, hors lot) tourne la photo d'un quart de
  plus et la réanalyse (retouches perdues). Dans le détail d'une séance de l'historique, « ↺ ¼ tour » et « ↻ ¼ tour » tournent ses
  coups autour du centre (format inchangé, points inchangés, point moyen et hausse changés). Une cible d'un autre modèle, sans chiffres
  blancs lisibles, n'est jamais tournée d'office. Jamais essayé sur le S21.
- Calibre .38 Special (v62, demandé par l'utilisateur, calibre courant en concours) : valeur `9.07` dans la liste `fCal`
  (ogive .357 in, valeur nominale ; Shooting Times donne la norme SAAMI à .358 in chemisée et .359 in plomb, soit 9,09 et 9,12 mm,
  écart sans effet mesurable ici). Les séances enregistrées gardent leur calibre (`calibre`, `caliberMm`) : rien n'est relu ni recalculé.
  Banc inchangé sauf le 24/10 (tiré au .38), joué en .38 depuis la v62 à la demande de l'utilisateur : 42 sur 45 et 3 en trop
  comme en 9 mm, 381 points (vérité 381) contre 380 ; en série 6, le trou collé à un ancien (−28,3 ; −19,7) est retrouvé, mais les deux
  trous voisins du bas (−2,1 ; −72,3) et (1 ; −77,2) ne font plus qu'un. Calibre choisi par le tireur, jamais deviné sur la photo.
- Service worker (v37) : seule une vraie page de l'appli (réponse correcte, HTML, adresse de l'appli) remplace la copie hors
  ligne ; au-delà de 3 s de réseau, la page vient du cache et la réponse tardive met le cache à jour. Avant, une erreur 503 ou 404
  de GitHub Pages, ou une autre page du site, remplaçait l'appli hors ligne. Vérifié sur un serveur local avec Chromium, pas sur
  Samsung Internet.
- Fichiers importés (v37, `nettoieSeance`) : une séance sans date AAAA-MM-JJ est ignorée ; les coups non numériques sont retirés,
  les textes coupés à 200 caractères (la note à 10 000 depuis la v42), les nombres invalides supprimés, `series` ramené entre le nombre de séries des coups et 1000.
  Une sauvegarde faite par l'appli passe sans changement (15 séances du 15/11 vérifiées). Tout ce qui s'affiche passe par `esc`.
  v60 (audit de sécurité du 28/12) : « Restaurer » prend le premier tireur d'une sauvegarde pour le propriétaire du téléphone. Si son
  nom (casse et espaces ignorés) n'est pas celui du propriétaire, une question le dit avant tout changement : « Annuler » ne touche à
  rien et renvoie vers « Importer un tireur », « OK » restaure comme avant. Pas de question quand c'est sûrement la sienne : téléphone
  neuf (tireur « Moi » par défaut, aucune séance), ou sauvegarde contenant l'une de ses séances déjà présentes (même identifiant, sans
  champ `tireur`), pour une seconde restauration sur un téléphone resté « Moi ». La sauvegarde d'un camarade restaurée sur un téléphone
  neuf n'est donc pas questionnée. Une sauvegarde sans tireurs (avant la v15) ne l'est pas non plus. Le propriétaire de la sauvegarde est son premier tireur lisible
  (une entrée vide devant ne cache pas la question) ; son nom est montré sans saut de ligne ni guillemets, coupé à 40 caractères,
  pour qu'il ne puisse pas réécrire la question. Vérifié dans Chromium, pas sur Samsung Internet.
- Pendant l'analyse d'un lot (v37), l'onglet Analyse et « Caler la cible » sont verrouillés : seul le cadre du lot reste actif.

- Modules (v38) : le JavaScript a été sorti de `index.html` tel quel, banc d'essai identique ligne pour ligne à la v37. L'ordre
  d'exécution du chargement change entre modules (dépendances croisées) : aucune erreur constatée dans Chromium, et aucun
  élément de la page ne reçoit le même événement depuis deux modules. Vérifié sur Chromium seulement, pas sur Samsung Internet.
  Typage (v40, v41) : les dix modules sont vérifiés en mode strict, sans `noUncheckedIndexedAccess` (0 erreur, un test garde leur
  `// @ts-check`). Le typage n'a changé aucun calcul : banc identique à la v37. Ajouts au comportement : `$`, `$type` et `ctx2d`
  lèvent une erreur explicite si un élément ou le canvas 2D manque ; `c50_hmetric`, `c50_lvcam` et `c50_settings` sont relus champ
  par champ (un champ du mauvais type est ignoré) ; une séance stockée illisible est mise de côté et réécrite telle quelle, jamais
  effacée ; les armes d'une sauvegarde importée sont normalisées (`armeLue`). Vérifié sur Chromium, pas sur Samsung Internet.

- Données entrantes (v42, lot 3) : stockage relu champ par champ (voir « Mise en ligne ») ; un tireur mal formé n'efface plus
  les autres ; un clic écrit en texte (« 0,1 ») dans une sauvegarde est repris. Photos : refusées si le fichier est vide ou dépasse
  40 Mo ; le type annoncé ne compte pas (une vraie photo peut arriver en « application/octet-stream »), le décodage tranche ;
  lecture limitée à 20 s (`avecDelai`). Aucun texte du stockage n'est tronqué (`nettoieSeance(x, false)`). Caméra et micro : 60 s au plus pour s'ouvrir, demande
  d'autorisation comprise ; une caméra ouverte trop tard est refermée. Saisies : distance hors de 1 à 3000 m comptée comme vide
  (`distM`), coups annoncés bornés à 500 (`nbCoups`), clic hors de 0 à 100 ignoré (`clicVal`). Vérifié sur Chromium et sur les 7
  sauvegardes réelles de `uploads` (relues à l'identique), pas sur Samsung Internet.

- Coquille du service worker (v39) : une ouverture en ligne retélécharge la page et les 10 modules (environ 270 Ko, sans
  réécriture sur le téléphone s'ils n'ont pas changé). Une mise à jour arrivée en plus de 3 s ne sert qu'à l'ouverture suivante.
  Si le navigateur arrête le service worker entre la page et ses modules, ceux-ci viennent de la coquille courante (la même,
  sauf mise à jour arrivée dans cet intervalle). Le passage v38 → v39 suit encore la règle de la v38 : seuls `sw.js` et le
  numéro de version changent, un mélange à cette ouverture-là est sans effet. Vérifié dans Chromium, pas sur Samsung Internet.

- Barre Stand (v44, revue en v45 ; écrans de 760 px de large au plus) : score de la série, total et fourchette, « ≈ N à vérifier »,
  « Photo affichée : N coups ✎ » (mène au champ « Coups » pour corriger la photo affichée), coups de la PROCHAINE série en − / +
  (v45, comme la maquette : rien n'est relancé sur la photo affichée ; le nombre passe dans « Coups » quand la photo suivante
  arrive, par la barre ou par les boutons de la page), « Photo série N » (appareil photo direct, même chemin que « + Photo série
  suivante », désactivée en revue d'une série ancienne d'un lot), « Enregistrer » (fait défiler jusqu'au cadre, n'enregistre pas
  seul). Écran gardé allumé (Wake Lock) tant qu'une vraie photo est dans l'onglet Analyse. Brouillon `c50_brouillon` : voir
  « Mise en ligne ». Depuis la v45, « Ajout en » passe sur la nouvelle série à chaque photo suivante (restait sur la série 1).
  v46 (demande de l'utilisateur : « pas très lisible et accessible ») : trois lignes, score (« Série N » et « Total » en 30 px, total
  incertain écrit « 96–97 »), actions secondaires (« Photo : N coups ✎ », « Enregistrer »), geste principal (− / + et photo).
  Mesuré à 360 × 800 : textes de 13 à 30 px (11 à 22 px en v45), contraste ≥ 7,3:1 sauf le bouton photo (4,9:1, blanc sur orange,
  18 px gras ; 4:1 pour les libellés gris de la v45), cibles de 48 à 56 px (42 px pour − / +) ; hauteur 183 px (169 en v45), 302 px
  avec la police à 130 %, sans rien qui déborde. L'écran n'est plus gardé allumé après « Enregistrer », jusqu'à la photo suivante.
  v47 : sur le S21, le haut de la page passait sous la barre d'état et la barre Stand sous la barre de navigation d'Android.
  Cause retenue : `viewport-fit=cover` dans la balise viewport, qui demande à Android de dessiner la page jusque sous ses barres
  (bord à bord, Chrome 135 et suivants selon le guide « edge-to-edge » de Chrome), alors que `env(safe-area-inset-*)` peut y valoir
  0. Retiré : le navigateur réserve lui-même la place de ses barres, sans vide ajouté par la page (un test le garde). Clavier ouvert
  sur un champ de texte (pas une liste) : la barre s'efface. Capture du S21 (Samsung Internet, appli ouverte depuis l'icône, navigation
  à 3 boutons) : environ 26 px cachés en haut et 42 en bas, page aussi haute que l'écran. Marge de secours (`margesEcran`, `src/stand.js`) :
  si la fenêtre a la hauteur de l'écran, 28 px en haut et 48 en bas, en `max()` avec `env()` (jamais additionnés) ; aucune marge si
  le système a réservé la place. Ligne de diagnostic `diagEcran` en bas de l'Historique (fenêtre, écran, encarts, mode, thème). Couleurs
  de la capture : le thème clair recoloré par le mode sombre forcé de Samsung Internet (bouton photo rouge foncé) ; `<meta
  name="color-scheme" content="light dark">` ajouté pour qu'il prenne le thème sombre de l'appli (efficacité discutée selon les versions).
  Non vérifié sur le téléphone : à confirmer par l'utilisateur.
  Vérifié dans Chromium à 360 px, Wake Lock simulé ; pas sur Samsung Internet (Wake Lock y existe depuis la version 14, selon
  caniuse et MDN).

- Partager une séance (v48) : un seul fichier (photos recopiées sans métadonnées, 2600 px au plus, JPEG 0,9 ; coups corrigés ;
  ni nom, arme, note ni autres séances), envoyé par le partage du téléphone en `.txt` (Chrome refuse `.zip` et `.json`) ou
  téléchargé en `.json`. Les photos ne sont connues que pendant la séance : rien depuis l'historique ni après fermeture de la page.
  Relues par l'appli, les photos recopiées donnent les mêmes impacts à 0,6 mm près (11/12). Partage de fichier non vérifié sur
  Samsung Internet ni sur d'autres téléphones. Une séance reçue se contrôle sur les photos avant d'entrer au banc, et les photos
  d'un camarade n'entrent dans le dépôt public qu'avec son accord.
  v49 : avant de préparer le fichier, un écart entre « Coups » et les trous placés d'une série (ou « Coups » vide) est signalé
  série par série, comme un coup en position estimée (pointillé) ; « Préparer quand même » passe outre.
- Changer « Coups » (v51) relance la détection de la série affichée seulement si elle n'a pas été retouchée à la main depuis sa
  dernière détection (trou ajouté, déplacé, effacé, points fixés) ; jamais en revue d'une ancienne série d'un lot, ni après
  « Annuler la dernière photo ». Sinon les trous restent et un message le dit ; « Détecter les impacts » relance à la demande.
- R50, R90, rapport PDF et confirmation d'un toucher (v52, idées vues dans l'appli d'un camarade, rien de son code). R50 / R90 :
  rayon du plus petit cercle centré sur le PMI contenant au moins 50 % / 90 % des centres d'impact (⌈p·n⌉-ième rayon, sans
  interpolation) ; sous 10 coups, R90 = coup le plus éloigné. Affichés dans Groupement, le détail de l'historique, le CSV (deux
  colonnes ajoutées à la fin) et le rapport. Rapport PDF (`src/rapport.js`) : une page A4, cible dessinée en vecteurs (pas la
  photo), points et fourchette, groupement, séries (au plus deux colonnes, coupées et annoncées au-delà), coups, note ; Helvetica
  du lecteur PDF en WinAnsi (≈ devient « ~ »). Depuis l'onglet Analyse (séance en cours, coups non localisés de la série affichée
  dans la fourchette) ou le détail d'une séance enregistrée (sans non localisés : ils ne sont pas enregistrés). Téléchargé par un
  lien, aussi dans la page hébergée par Claude (son service « downloads » ne prend que du texte). Vérifié dans Chromium et avec
  pdftoppm ; pas encore ouvert sur le S21. Cercles en pointillé (`est` ou `split`) : une ligne chacun sous « À confirmer » dans le
  cadre « À vérifier », ✓ rend le cercle plein (comme un déplacement), ✕ retire l'impact ; en mode Déplacer, toucher un cercle en
  pointillé sans le glisser le confirme. Le coup comptait déjà : total inchangé. La barre Stand ne compte toujours que les coups
  près d'un cordon (les trous découpés d'un groupement serré l'auraient gonflée : 4 sur la photo 1 du 20/11).

- Second avis (v53, bouton « Second avis » sous la photo) : un modèle YOLOX entraîné sur les cibles du banc relit la photo dans le
  téléphone et la compare aux trous de l'appli (`src/avis.js`, `src/second-avis.js`). Trou « peut-être oublié » (cercle orange « + »,
  pas compté) : détection de confiance ≥ 0,6 à plus de 3 mm de tout trou ; trou « douteux » (jaune « ? », compté) : trou de la série
  en cours, non posé à la main, sans détection ≥ 0,1 à 3 mm ; un douteux et un oublié à moins de 6 mm deviennent un trou « à recentrer »
  (violet, flèche). Chaque proposition attend un oui ou un non (toucher sur le cercle, ou liste « Second avis » du cadre « À vérifier ») ;
  rien ne change sans réponse, « Annuler » revient en arrière, une nouvelle détection ou une autre photo efface le second avis.
  Mesuré le 27/12/2026 hors de l'appli (Python, mêmes règles) : 13 photos jamais vues du modèle (154 trous), appli seule 129 justes et
  19 en trop, après les réponses 151 et 1 ; reste du banc jugé par 3 modèles entraînés chacun sans les séances jugées (dernière photo de
  chaque séance) : 23/10 30 sur 30 et 0 en trop, 06/11 29 sur 30 et 0, 01/11 une seule fausse alerte sur 5 photos. Dans l'appli
  (Chromium), photo du 13/12 : 3 oubliés, 4 douteux, 1 à recentrer, comme la maquette (test d'intégration). Temps : 3,3 s par photo dans
  Chromium de bureau sur un cœur, 5,3 s mesurés sur le S21 avec la page d'essai ; mémoire stable sur 10 photos de suite (tampon et
  canvas réutilisés). Premier usage : environ 49 Mo à télécharger avec du réseau. GitHub Pages n'est pas isolé (cross-origin) : un
  seul cœur. v59 : le service worker ajoute lui-même les en-têtes COOP `same-origin` et COEP `credentialless` aux réponses de
  l'appli (`ISOLE`, `isole` dans `sw.js`) ; dès la deuxième ouverture la page est isolée et le second avis calcule sur 4 cœurs
  (`coeursAvis`, écrit en fin de la ligne « Écran : » de l'Historique). 13/12 dans Chromium de bureau : 4,0 s → 1,1 s de calcul,
  4,3 s → 1,5 s du bouton à la réponse, détections identiques au dix-millième (test d'intégration v59 : mêmes propositions
  qu'avec un cœur, polices de Google chargées, isolée hors ligne). Non vérifié sur Samsung Internet : s'il ignore ces en-têtes,
  un seul cœur comme avant. Le modèle a vu les séances d'entraînement : ses chiffres sur ces photos-là sont optimistes. Jamais essayé au stand ni dans
  l'appli sur le S21 : à confirmer par l'utilisateur.
  v60 : la durée s'affiche avec le résultat (« Second avis (1,2 s) : … ») : le chrono part une fois le moteur et le modèle prêts, sans
  leur téléchargement ni leur préparation (une fois par ouverture de la page).
  v54 (deux restes du contrôle de la v53) : un coup à la fois en pointillé et douteux ou à recentrer n'a plus qu'une ligne, dans
  « Second avis », et une seule réponse : garder le coup, le déplacer ou le laisser où il est confirme aussi sa position (13/12 :
  coups 5, 8, 10 et 11) ; ✓ sur un tel coup répond aussi au second avis. En revue de lot, les trous peut-être oubliés sont gardés
  en mm avec leur série (`PhotoLot.avis`) et reviennent après ◀ ▶ (reproduit en v53 sur le 11/12 : 3 propositions, 2 après le
  retour). Détection et score inchangés.

- Historique, flèches et nuage cumulé (v55, maquette validée par l'utilisateur le 27/12) : sous le tableau, « Une séance » (détail
  de la séance choisie, flèches ◀ ▶ et glissement du doigt sur la cible pour passer d'une séance du filtre à l'autre, par date) ou
  « Nuage cumulé » (coups des séances du filtre superposés, PMI, cercles R50 plein et R90 pointillé, écart-type radial ; mêmes
  calculs que `computeStats`). Le nuage n'additionne qu'un tireur, une arme et une distance : si le filtre en mélange, rien n'est
  dessiné et un bouton par combinaison règle les filtres. Par défaut les 10 dernières séances comptées (5, 10 ou toutes). Case
  « Compter dans le nuage » sur chaque séance : décochée, la séance porte `horsNuage: true` (champ facultatif ; absent, donc toute
  séance d'avant la v55, elle compte ; `nettoieSeance` ne garde que `true`). Munitions différentes seulement signalées. Les coups
  non localisés ne sont pas enregistrés, donc absents du nuage. Vérifié dans Chromium à 360 px, pas encore sur le S21.
  v56 (demande de l'utilisateur) : « Réglage de la hausse » sous le nuage, même règle et mêmes mots que l'onglet Analyse
  (`partHausse`, `src/score.js`) : coups écartés retirés, correction seulement au-delà de 2 erreurs-types. Propre au cumul : erreur-type
  = la plus grande de celle des coups (σ/√n) et de celle des PMI de séance (écart-type entre séances / √k, dès 2 séances), car les coups
  d'une même séance se ressemblent ; sur le X-Five à 25 m (banc), PMI −17 mm, erreur-type 5 mm par les coups mais 14 mm entre
  séances : « dans le bruit ». Clic : celui de l'arme dans la liste du tireur, sinon de la séance la plus récente qui en porte un,
  sinon pas de clics (aucune valeur supposée). « Hausse réglée le » : date notée par l'utilisateur sur l'arme (`hausse`, AAAA-MM-JJ,
  champ facultatif de `c50_tireurs`, relu par `armeLue`) ; le conseil ne prend que les séances de ce jour ou après, la liste les marque
  « avant le réglage ». L'appli ne devine pas cette date. Les séances à la longue-vue mal cadrées ne sont pas repérées : à décocher.
  v57 (contrôle de la v56 : conseil trop affirmatif avec peu de séances) : les séances d'un même jour forment une journée, comptée pour
  une seule mesure ; décalage = moyenne des PMI de journée ; erreur-type = la plus grande de celle des coups et de celle des PMI de
  journée ; seuil = t de Student bilatéral à 95 % à k − 1 degrés de liberté (12,7 pour 2 journées, 3,2 pour 4, 2,6 pour 6) au lieu
  de 2 (`bruitJournees`, `studentT975`, `src/score.js`). Une seule journée : aucun conseil sur le cumul. Sauvegarde de l'utilisateur :
  X-Carry 15 m (4 journées) et X-Five 25 m depuis un réglage au 06/11 (2 journées) passent « dans le bruit » (la v56 conseillait 1 clic,
  puis 3 et 3). La date « Hausse réglée le » survit à « ＋ Ajouter cette arme » et est reprise d'une sauvegarde restaurée,
  avec la valeur du clic si l'arme du téléphone n'en a pas (le X-Five de la liste par défaut d'un téléphone neuf n'avait ni l'une ni l'autre).
  Texte du cumul sans mot de statistique (l'utilisateur dit mal comprendre le réglage) : « ne touche à rien. Ton point moyen est à …
  du centre, mais cet écart n'est pas assez net ni assez régulier… » ou « corrige de N clics vers la gauche… » ; l'onglet Analyse garde
  ses mots et sa règle (une séance, σ/√n, 2 erreurs-types). La date se choisit dans la liste des séances (« Hausse réglée juste avant
  la séance du ») : un réglage fait en fin de séance s'indique par la séance suivante, celle du jour ne compte pas. Même champ `hausse`
  qu'en v56 (date de la première séance comptée), sans changement de format. X-Carry : l'utilisateur a peut-être réglé quelques clics
  après le 23/10, sans certitude ; rien n'est noté d'office.

- Une photo à la fin (v63, `src/photo-unique.js`, demandé par l'utilisateur le 31/12 après l'essai d'Impact Pro AI, maquette validée) :
  en haut de l'onglet Analyse, « Une photo à la fin | Par séries » (clé `c50_mode` = `{mode, coups}`, ajoutée en v63 ; absente : par
  séries, comme avant). En photo unique : « Coups tirés sur la cible » en − / +, repris de la dernière cible en photo unique, sinon du total des coups de la dernière séance enregistrée, à confirmer une fois (toucher sur le nombre, ou − / +) avant la photo, car il compte les trous enregistrés et non les coups tirés ; total et questions juste sous la photo ; boutons photo de la barre d'outils cachés ; une photo ; le second
  avis se lance seul ; ses questions se posent une à une en plein écran, vue de 24 mm autour du trou ; « Enregistrer » est celui de la
  carte « Enregistrer la séance » ; « Nouvelle cible » demande un second toucher si la cible affichée n'est pas enregistrée. Pas de passage en photo unique pendant une séance de plusieurs séries ou un lot ; le second avis n'est lancé d'office que dans l'onglet Analyse (pas pendant le direct Longue-Vue), une fois par photo et après une détection relancée, jamais après un « Coups » changé sur des trous corrigés à la main. Boutons de série, import par lot et barre Stand cachés ; détection, second avis et score inchangés.
  Le nombre de coups reste demandé : mesuré le 31/12 sur la dernière photo de 10 séances papier du banc (v62), sur les 7 cibles jamais
  vues du modèle (145 coups) : avec « Coups », 124 trous justes et 9 en trop, vrai total dans la fourchette 7 fois sur 7 ; après des
  réponses justes, 133 et 2 pour 20 questions ; sans « Coups », vrai total dans la fourchette 1 fois sur 7 (12 coups vus ni par l'appli
  ni par le modèle). Le mode par séries garde la saisie des coups par photo et « Coups pour toutes ». Vérifié dans Chromium à 360 px,
  pas encore sur le S21 ; durée de la détection sur le téléphone non mesurée.

## À ne jamais faire

- Publier un keystore, un `.apk` ou `signing-key-info.txt` : le dépôt est public.
- Ajouter des photos montrant autre chose que la cible, ou contenant des métadonnées de localisation.
- Remplacer un impact « non localisé » par une position inventée pour atteindre un total.
- Annoncer un score ou un taux de réussite sans l'avoir mesuré sur les photos de test.
