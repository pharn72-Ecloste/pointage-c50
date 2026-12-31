# Passation du projet Pointage C50

Ce document reprend ce qui a été appris pendant la construction de l'application, entre le
28 septembre et le 4 octobre 2026. Il complète `CLAUDE.md`, qui décrit l'état actuel.

## Pourquoi cette application

L'utilisateur tire au pistolet et à la carabine sur des cibles C50. Il comptait ses points à la main et
marquait chaque série au crayon de couleur. Il voulait un outil qui lise la cible sur photo, compte
les points, mesure la dispersion et garde l'historique, pour suivre sa progression et repérer ses
fautes de tir (coup de doigt, respiration).

Son matériel et ses habitudes :

- Pistolet Sig Sauer P320 X-Five Legion, 9 mm, ogive FMJ ronde. Distances : 10, 15 et 25 m.
- Carabine Bergara Wilderness Thumbhole en .300 Win Mag, à 100 et 200 m sur C50.
- Carabine Daniel Defense DDM4 300S en .300 AAC Blackout.
- Il recharge ses munitions de carabine : comparer des recettes l'intéresse.
- 5 à 30 coups par cible, par séries de 10. Il photographie la cible après chaque série,
  sur le porte-cible, avec le vide du pas de tir derrière.
- Téléphone Android et PC Windows 10. L'appli est installée depuis Chrome.

## Ce que fait l'application (version 27)

- Calage automatique de la cible, avec correction de perspective, et poignées de réglage manuel.
- Détection des impacts, correction à la main : ajouter, supprimer, déplacer, annuler.
- Mode séries : une photo par série, seuls les nouveaux trous sont comptés, une couleur par série.
- Points entiers, décimaux, mouches ; correction des points à la jauge.
- Groupement : point moyen d'impact (PMI), écart-types horizontal, vertical et radial avec fourchette
  à 95 %, rayon moyen, écart maximal ; valeurs en mm, MOA et mrad.
- Réglage de hausse conseillé, calculé sans les coups écartés, et « dans le bruit » si le décalage
  n'est pas significatif.
- Coups écartés : impacts au-delà de 3 σ du cœur du groupement, avec une piste de faute par direction.
- Carnet : arme, munition ou recette, position, vitesse au chronographe, note.
- Historique : courbe d'évolution, filtres, comparaison des munitions, export CSV,
  sauvegarde et restauration en `.json`.
- Fiche d'une séance enregistrée : munition ou recette, position, vitesse, écart-type et note restent modifiables
  (v14). Calibre, distance et impacts restent figés : ils fixent les points et les MOA.
- Plusieurs tireurs (v15) : chaque tireur a sa liste d'armes (arme, calibre, distance) ; chaque séance est rangée
  à son nom ; l'historique se filtre par tireur ; la sauvegarde `.json` d'un autre tireur s'importe à son nom
  sans toucher aux séances du propriétaire. Le tireur d'une séance enregistrée reste modifiable dans sa fiche.
  Les statistiques « Tous » mélangent les tireurs : filtrer sur un tireur pour lire les siennes.
- Valeur du clic par arme (v16) : choisir une arme remet sa valeur et son unité ; modifier la valeur l'enregistre
  dans l'arme choisie. À la mise à jour, l'ancienne valeur commune est allée à l'arme réglée à ce moment-là.
- Comparaison des munitions par arme (v17) : un tableau par arme (et par tireur s'il y en a plusieurs), qui
  n'apparaît que si cette arme a été tirée avec au moins deux munitions. Avant, le tableau mettait côte à côte
  le P320 tenu à la main et la DDM4 en appui : il mesurait l'arme et le tireur, pas la munition. Sur les 170 coups
  Magtech au P320 (6 séances, 10 à 25 m), la dispersion reste vers 10 MOA quelle que soit la distance : elle vient
  surtout du tireur, et une munition de pistolet se juge en appui stable.
- Moyenne glissante sur la courbe (v18) : pour les courbes d'écart-type radial, un pointillé donne l'écart-type mis
  en commun sur les 3 dernières séances (tous leurs coups). Il ne s'affiche que pour un même tireur et une même arme,
  et en mm pour une même distance : en mm, mêler 10 et 25 m faisait monter la courbe sans que le tir change. Un cumul
  depuis la première séance a été écarté : il devient inerte et cache les progrès. L'info-bulle reste dans le cadre
  et touche aussi le premier et le dernier point.
- Mode Longue-Vue (v19 écrit par l'utilisateur, corrigé en v20) : la caméra filme la cible à l'oculaire. « Caler la
  cible » prend l'image de référence et exige les trois cordons (r = 50, 75, 100). Toutes les 3 s, l'image passe par le
  mode séries, avec 1 coup annoncé et les coups estimés (est) ignorés. Un trou nouveau n'est annoncé à la voix (points,
  heure, « environ » près d'un cordon) qu'après deux images de suite au même endroit, à 4 mm près. Sinon, l'état est
  rendu tel qu'avant l'image. La séance se retrouve dans l'onglet Analyse. Rejeu des vraies séries (plusieurs coups
  entre deux images, ce qui n'est pas le cas réel) : aucune annonce sur une cible inchangée ; le 11/10, 17 annonces
  sur 18 tombent à moins de 3 mm d'un coup noté, et 3 coups sur 20 sont manqués ; une image décalée et éclaircie,
  vue deux fois, a créé un faux trou. Environ 2 s de calcul par image sur la machine de test, sans doute plus sur le
  téléphone. **Rien n'a été testé à travers une longue-vue.**
- Banc d'essai élargi (v21) : séance du 23/10/2026 (P320 X-Carry, 15 m, fond bleu, 6 × 5 coups), 27 coups sur 30 à 3 mm.
  Ses erreurs : trois faux trous sur l'ombre du carton courbé en haut de la photo 5, la déchirure à droite du centre
  du 10 (trois coups à moins de 8 mm, en séries 1, 3 et 5 : lambeaux qui bougent d'une photo à l'autre), deux trous
  collés en série 4 comptés pour un, un trou sur le « 9 » coupé en deux. La v21 rejette, dans la zone claire, un
  candidat au contour mou (moins de 2,5 × le seuil de netteté) ET allongé (plus de 1,7) : sur les 5 séances, les faux
  trous d'ombre sont à 1,3–2 × le seuil et 1,9–4,9 d'allongement, les 13 vrais trous du clair à 3,3 × au moins et
  1,6 au plus. Résultat : 5 → 3 impacts en trop sur le 23/10 (série 5 : 48 points comme l'utilisateur, au lieu de 52),
  aucun changement sur les autres séances.
- Choix de l'objectif en mode Longue-Vue (v23) : sur le Samsung S21 de l'utilisateur (d'abord annoncé comme un S10), l'image vidéo à travers
  l'oculaire était minuscule alors que l'appareil photo Samsung marchait bien. facingMode « environment » laisse le
  navigateur choisir parmi les trois caméras arrière. L'appli liste désormais les caméras, ouvre par défaut la
  principale (« camera2 0, facing back » sous Chrome Android, non vérifié sur ce téléphone), propose un menu
  « Objectif » et, si la caméra le permet, un curseur de zoom ; choix et zoom sont gardés dans c50_lvcam. Résolution
  demandée : 3840×2160 (le navigateur donne ce qu'il peut). Changer d'objectif ou de zoom impose de recaler la cible.
  Testé avec une caméra simulée à quatre objectifs, pas sur le téléphone.
- Premier essai réel du mode Longue-Vue (27/10, S21, SV28) et v24. Chrome y voit deux caméras arrière nommées
  « camera 0, facing back » et « camera 2, facing back » (le téléobjectif n'est pas proposé) et deux avant ; la
  caméra 0 offre un zoom. Le calage échouait : à travers l'oculaire, le plus sombre de l'image est le cadre noir
  autour du cercle, pas le visuel (gris) ; autoCalib l'écarte (il touche les bords) et abandonne. v24 : au calage,
  le disque clair de l'oculaire est repéré (pixels au-dessus de 0,3 × le 95e centile, bords de l'image sombres,
  zone claire en disque), chaque image est recadrée dessus et le noir autour repeint de la couleur du papier. Sur la
  capture de l'utilisateur, le visuel est alors trouvé avec les cordons du 8 et du bord, pas celui du 9 : calage
  toujours refusé. Image à environ 2 px/mm, floue, croissant d'ombre (téléphone décentré), cible à 10 noir (jamais
  testée). Aussi en v24 : bouton « Enregistrer l'image » (image brute de la caméra en JPEG, sans métadonnées), les
  trous vus au calage ne servent plus que de référence (bilan et séance ne comptent que les coups tirés ensuite),
  noms « camera N » reconnus. Testé sur une longue-vue simulée avec les photos du 23/10 : série 2 annoncée en
  5 coups, 48 points comme l'utilisateur.
- Images enregistrées à l'oculaire le 28/10 (S21, SV28, cible à 10 noir, fond sombre) et v25. Image entière : oculaire
  repéré, trois cordons, calage juste (cordons calculés posés sur les cordons imprimés), environ 4 px/mm. Images trop
  zoomées (visuel coupé) : calage refusé, comme voulu. Détection : aucun des vrais trous vu (taches à peine plus
  sombres que le visuel), 49 faux trous au calage (bord de l'oculaire côté croissant d'ombre, chiffres blancs).
  Tremblements simulés (6 à 15 px, < 1°) : 9 faux impacts annoncés en 6 images. v25 : (1) le bord réel du champ est
  relevé à chaque image sur 180 rayons, en partant de 1,08 × le rayon vers l'intérieur (premier pixel clair, médiane
  de 7 rayons, marge de 4 % du rayon) et tout ce qui est au-delà est repeint couleur papier ; (2) un trou n'est annoncé
  qu'après trois images de suite au même endroit (4 mm). Sur 45 images bougées : 0 faux impact annoncé ; 16 faux trous
  au calage (chiffres, liseré), qui ne comptent pas. Reste à faire : rendre les vrais trous visibles (adaptateur de
  digiscopie, fond clair) ; si besoin, détection par différence entre images, à évaluer sur une paire avant/après tir.
- v26, référence glissante en mode Longue-Vue. Deux nouvelles images à l'oculaire (28/10, plus de lumière) : calage
  juste sur les deux (trois cordons, ~3,6 px/mm), vrais trous toujours invisibles. Données l'une après l'autre, la
  cible n'ayant pas changé : 1 et 5 fausses annonces, des chiffres imprimés qui changent d'aspect (échelle +3 %,
  luminance du visuel +14 %, du papier +6 %). Corrections : (1) une image sans trou nouveau devient la référence de la
  suivante ; tant qu'un trou attend sa confirmation, la référence ne bouge pas ; (2) mesures globales à chaque image
  (échelle, luminance du visuel à 55–70 mm et du papier à 105–120 mm, hors des axes) : écart > 2 % d'échelle ou > 8 %
  de lumière, l'image devient la référence sans annonce ; (3) marge d'exclusion autour de l'existant portée de 1 à
  2 mm (state.exclCells, mode Longue-Vue seulement) ; (4) images suivantes acceptées avec le bord du visuel et un seul
  cordon (le calage initial en exige toujours trois). Résultats : 0 fausse annonce sur la paire réelle et sur 45 images
  bougées ; longue-vue simulée avec les photos des séries 2 et 3 du 23/10 (même lumière) : 4 impacts annoncés,
  « 9 points » à 3, 9, 4 et 4 heures, les 4 coups séparés de la série 3 ; le 5e, dans la déchirure, n'est pas vu.
- Stand du 01/11 et v27. Mode Longue-Vue : voix muette. Photos prises après chaque coup (5 coups, 25 m, cible à 10
  noir, soleil en bande), importées en mode photo : 4 coups sur 5, 15 faux trous. Causes, vérifiées sur les photos et
  sur les captures de l'utilisateur : (1) les chiffres blancs « 8 » et « 9 » du visuel, éclatants, survivent au nettoyage
  à ~3,7 px/mm ; ils entrent aussi dans la mémoire « déjà troué », même supprimés à la main, et deux coups tombés sur le
  « 9 » et le « 8 » du bas étaient perdus ; (2) le champ de l'oculaire déborde de l'image : la méthode du disque entier
  (v24) ne le voyait plus, d'où des faux trous au bord sombre ; (3) en direct, la confirmation exigeait le même ensemble
  de trous sur trois images. La bande de soleil ne donnait qu'un faux trou. Corrections : (1) candidat « chiffre »
  (centré à 3 mm sur l'emplacement, ≥ 20 % d'encre claire neutre, < 30 % de sombre) écarté avant la mémoire ; mesures :
  chiffres 22–91 % d'encre et 2–15 % de sombre, vrais trous 94–100 % de sombre ; exception en mode séries pour un candidat
  nouveau de la taille d'une balle (coup du 11/10 au centre du « 7 » : 64 mm², chiffres apparus après coup ≤ 48 mm²).
  Deux essais écartés : écarter les pixels d'encre un à un (11/10 : 28 → 14 puis 25 coups) ; (2) cercle de l'oculaire
  ajusté par moindres carrés sur le contour clair/noir extérieur (quatre passes de 25 % à 4 %), aucune des 21 photos
  ordinaires du banc ne le déclenche ; recadrage limité à la photo (peindre au-delà créait des faux trous le long des
  côtés) ; bord du champ traité comme le bord d'une photo (3 mm) ; photos importées à l'oculaire recadrées aussi ;
  (3) confirmation trou par trou ; en direct, chiffres écartés sans exception, tolérance 5 mm sur l'axe et 4,5 sur le rayon.
  Résultats : 01/11 en mode photo 5/5 et 4 en trop ; les quatre autres séances inchangées ; rejeu en direct du 01/11 :
  4 coups annoncés sur 4, 1 fausse annonce ; 45 images bougées et paire du 28/10 : 0 fausse annonce.
- Séance longue-vue du 06/11 (30 photos, cible à 10 blanc, 25 m) et v28. Reconstitution : 25 trous, un par photo sauf
  photos 21–23, 27, 30 ; JSON de l'utilisateur incomplet (20 coups, série 19 vide, s'arrête à la photo 20), à refaire avant
  d'entrer au banc. Rejeu v27 (1 coup par photo utile) : 11 coups sur 25 à la bonne photo, 12 faux trous (chiffres doublés
  par le flou, décalés de 3 à 6 mm de leur emplacement), 6 coups estimés hors du carton. Critère « noirceur seule »
  vérifié et écarté : vrais trous 16–100 % de sombre (médiane 87 %), les deux coups tombés sur un chiffre à 16 et 41 %.
  Retouches d'image essayées (contraste, gris, négatif) : aucune nette amélioration, le négatif fait échouer le calage.
  v28 (saisie) : séries vides affichées, « Annuler la dernière photo », alerte photo identique ou sans trou, suppression
  d'une série dans l'historique, numéro de série près de chaque impact, aucune estimation dans une déchirure qui touche un
  bord. Banc inchangé. 06/11 en v28 : 9 coups sur 25 à la bonne photo, 14 faux, 3 estimés dans la cible (1 juste) ; l'écart
  avec la v27 vient du recalage par les trous, instable sur ces photos (décalage de 3 à 4 mm aux photos 8–9). Essai
  d'une variante sans estimation sur les images d'oculaire : rejeté, la séance DDM4 tombait (149 → 129 points), signe que ses photos sont recadrées comme prises à l'oculaire : à vérifier.
- v29, import par lot, demandé par l'utilisateur après la saisie du 06/11 (30 photos une à une). Tri par le dernier
  groupe de chiffres du nom (numérotation de la galerie Android), sinon par date du fichier. Coups modifiables photo par
  photo (séries de 1 à 5 coups). Chaque série garde son calage (poignées, perspective) ; les impacts sont tenus en mm et
  replacés sur la photo de la série affichée, les séries suivantes mises de côté. Enregistrer revient d'abord à la
  dernière série, pour tout sauver. Essai sur le 06/11 : 30 photos analysées en ~40 s sur la machine de test, mêmes
  impacts par série que l'import photo par photo ; banc inchangé.
- Rotation entre photos (v22). Mesure de référence hors de l'appli : corrélation angulaire, sur 360°, de chacun des trois
  anneaux de chiffres (9, 8, 7) entre la photo k et la photo 1 ; les trois concordent à 0,05° près sur 11 paires de photos.
  Sur le 23/10, la v21 (centre des pixels blancs des quatre « 9 ») donnait 1,44 / 0,77 / 0,73 / −0,11 / 0,70° pour
  1,79 / 1,17 / 1,97 / 1,54 / 2,88° réels : un trou dans la fenêtre d'un « 9 » et la photo 1 penchée de 3,6° faisaient
  manquer 0,3 à 0,5° à chaque photo, et l'erreur s'accumulait. Autres séances : écart de 0,33° au plus. La v22 corrèle les
  anneaux sur le calage brut de chaque photo (pas sur le repère recalé : le décalage tiré des trous, près de 1 mm, faisait
  tomber la corrélation de 0,8 à 0,5 et l'angle s'égarait), puis ajoute la rotation de la photo précédente. Résultat :
  toutes les rotations à 0,1° de la référence ; 23/10 : 28 sur 30 et 2 en trop (au lieu de 27 et 3), un faux trou du
  clair en série 4 disparaît (ancien trou mal retiré) et la déchirure en haut à droite est découpée en deux coups ;
  écart au comptage de l'utilisateur : 1 point (série 3) au lieu de 2. Aucun changement de points ni de comptage sur
  les autres séances ; des trous bougent de moins de 1 mm, un faux impact du 11/10 (série 5, au bord du visuel) de 1,8 mm.

## Les mesures de terrain

Faites par l'utilisateur au pied à coulisse, sur du 9 mm FMJ dans le carton GEF :

| Mesure | Valeur |
|---|---|
| Ouverture visible (le vide) | 5 à 8 mm |
| Zone abîmée, fibres comprises | 10 à 11 mm |
| Trou dans le noir, mesuré | 10,35 mm |
| Trou dans le blanc, mesuré | 9,41 mm |
| Deux balles superposées (impact n° 9) | 15 à 16 mm |

Dans le blanc du 10, une corolle grise entoure le trou. Dans le noir elle est invisible : on voit
une couronne de fibres blanches arrachées. Le code n'utilise pas la corolle comme critère, les
filtres de forme ont suffi sur les photos disponibles.

## Ce qui a échoué, et pourquoi

**Détection par contraste simple (v1).** Sur les vraies cibles, le 10 blanc était pris pour un
énorme trou. Corrigé en traitant le 10 comme une zone à part.

**Détection par la couleur du fond (v2 à v7).** Elle cherchait la teinte vue à travers les trous :
le bois de la table sur les photos de septembre. Au stand, la cible est sur un porte-cible avec le
vide derrière, donc sans couleur stable. L'algorithme a pris la baguette en bois du porte-cible
pour la couleur des trous et a posé tous les impacts dessus. Cette méthode reste disponible en
secours sous le bouton « Trou modèle », mais n'est plus automatique.

**Centrage sur le visuel noir seul.** Une photo prise de biais décale le centre apparent d'un cercle
d'autant plus qu'il est grand. Erreur mesurée : jusqu'à 3,6 mm entre deux photos de la même cible.
Corrigé en v8 avec les trois anneaux. Après correction, trois photos prises à main levée concordent
à moins d'1 mm.

**Centre du trou sur toute la zone abîmée.** Les fibres partent d'un seul côté et tiraient le centre
d'environ 0,5 mm. Corrigé en v9 : centre sur l'ouverture.

**Positions inventées.** Quand le nombre de coups annoncé dépassait le nombre de trous, l'appli
doublait des trous isolés pour atteindre le total. Remplacé en v8 par un signalement
« non localisé ».

**Fragment de chiffre imprimé.** Le « 4 » en haut de la cible a été pris pour un impact après un
simple réenregistrement de la photo en JPEG. Corrigé en v11 par un filtre sur les positions connues
des chiffres. Cet épisode montre que la détection reste sensible à de petites variations d'image.

**Cible vue 25 % trop petite (v12).** Le 04/10/2026, une photo prise depuis l'appli a donné 71 « impacts » posés
sur le bord du visuel noir. Le calage cherche le visuel sur une copie réduite à 720 pixels, où un cordon blanc ne
fait qu'un ou deux pixels. Quand il survit à la réduction, il coupe le visuel en un disque et des couronnes ;
seul le disque intérieur au cordon du 8 (ou du 9) a une forme de disque, il était pris pour le visuel entier.
La couronne noire tombait alors là où l'appli attend du papier blanc. Reproduit sur 17 photos de contrôle sur 56
(les deux photos du 04/10 recadrées ou redimensionnées), corrigé de trois façons : un bord du visuel n'est accepté
que si le papier reste clair au-delà ; si les trois anneaux ne sont pas retrouvés, on réessaie aux échelles
100/75 et 100/50, puis avec une fermeture morphologique ; sans bord ni deux anneaux, le calage est signalé
douteux et rien n'est détecté. Le réessai aux autres échelles corrige seul les 56 photos, la fermeture aussi ;
la fermeture reste pourtant en dernier recours. Elle n'est pas appliquée d'office : elle déplaçait le calage des photos saines de quelques dixièmes de mm, assez pour
faire réapparaître le « 4 » du bas comme impact et fusionner deux coups d'une déchirure sur la série 2 du 04/10.

## La séance de référence (02/10/2026)

P320, 9 mm, 10 m, 30 coups en trois séries sur une même cible. Photos dans `tests/photos/`.

| Série | Trouvés automatiquement | Points en automatique | Après correction de l'utilisateur |
|---|---|---|---|
| 1 | 9 sur 10 | 83 | 91 |
| 2 | 10 sur 10 | 93 | 93 |
| 3 | 9 sur 10 | 89 | 99 |
| Total | 28 sur 30 | 265 | 283 sur 300 |

Les trois corrections de l'utilisateur :

1. Impact n° 4, à 2 h contre le disque blanc : à 0,1 mm du cordon du 10. Compté 9 à la jauge.
2. Impact ajouté en série 1 à côté du n° 9, à 4 h : deux balles presque superposées, trou de
   15 à 16 mm. Position posée à la main vers (28, −15) mm : 9 points.
3. Impact ajouté en série 3 entre le n° 22 et le n° 12 : corolle grise visible sur la cible, pont de
   carton emporté sur 14 mm. Position posée à la main vers (−10, −2) mm : 10 points.

Les positions 2 et 3 sont estimées à 1 ou 2 mm près.

Deux cibles de septembre (photos sur table en bois, trous entourés au crayon de couleur) ont servi
aux premiers réglages. Elles ne sont pas dans le dépôt : elles montrent l'intérieur du logement.

## La séance du 04/10/2026

P320, 9 mm, Magtech 124 gr, 25 m, appui, 20 coups en deux séries. Photos dans `tests/photos/`, reçues déjà
recompressées en 1500 × 2000 sans métadonnées. Les recadrages `_recadree` (200 px en moins en haut) servent au
test du calage.

| Série | Trouvés automatiquement | Points |
|---|---|---|
| 1 | 10 sur 10 | 70 |
| 2 | 10 sur 10 (déchirure de gauche découpée en 4) | 74 |
| Total | 20 sur 20 | 144 |

L'utilisateur a enregistré ce résultat tel quel. Deux impacts sont à moins d'1 mm d'un cordon : le n° 2 de la
série 1 (0,3 mm du cordon du 7, compté 6) et le dernier de la série 2 (0,8 mm du cordon du 6, compté 6). Le premier
n'a pas été vérifié à la jauge. Lors d'un autre essai, l'utilisateur a obtenu 19 sur 20 à cause d'un double impact
très proche ; ce cas n'a pas été reproduit sur ces fichiers.

## La séance DDM4 .300 BLK (25 m, v13)

Daniel Defense DDM4 300S, .300 AAC Blackout supersonique, 25 m, 15 coups en trois séries de 5 sur une cible C50
à 10 blanc. Fond noir derrière la cible : les trous sont noirs, y compris dans le visuel. Comptage de l'utilisateur
à la jauge : 50, 50, 49 = 149. Le coup à 3 h de la série 1 touche le 10 de 0,2 à 0,3 mm (mesure photo : 0,5 à 0,8 mm),
alors que le trou visible ne touche pas le blanc. Mesures au pied à coulisse : trou n° 1, ouverture 7,80 mm et
8,22 mm avec la corolle ; trou n° 2, 5,58 et 6,00 mm. Le trou est plus petit que l'ogive (7,82 mm), au contraire
du 9 mm rond qui arrache le carton.

Cette séance a révélé trois défauts, corrigés en v13.

**Perspective doublée (v8 à v12).** Le centre de la cible était juste, mais le décalage des anneaux était appliqué
deux fois : jusqu'à 3 à 5 mm d'erreur au bord du visuel sur une photo de biais. Mesuré indépendamment (cercles
ajustés sur l'image brute) : après correction, le bord du visuel tombe à 100 ± 0,4 mm sur 16 rayons, sur toutes
les photos. Effets : un faux impact sur le bord du visuel (série 3 DDM4), l'impact n° 4 du 02/10 passe de 10 à 9
comme à la jauge, plusieurs impacts du 04/10 bougent de 1 à 4 mm sans changer le total.

**Coups cachés dans le groupement.** À 25 m à la carabine, les coups se chevauchent : le mode séries effaçait
4 coups sur 15 avec les anciens trous. La surface gagnée par chaque déchirure les retrouve tous (149 points,
égal au comptage). Le même calcul place le coup de la série 3 du 02/10, en zone et en points justes, mais à 17 mm
de la position notée par l'utilisateur.

**Rotation entre photos fausse de 4 à 5°.** Avec des trous tous près du centre, une rotation les déplace trop peu
pour être mesurée sur eux. Les quatre « 9 » imprimés la donnent à 0,02° près (essai sur une photo tournée de 3°).

## La séance du 11/10/2026 (9 mm, 25 m) : premier banc d'essai

P320, Magtech 124 gr, 25 m, deux mains debout, 30 coups : 10, puis quatre séries de 5. Photos dans `tests/photos/`,
reçues sans métadonnées. Vérité terrain : les positions de la sauvegarde `.json` de l'utilisateur, après ses
corrections au stand (`tests/verite-2026-10-11.json`). Son total : 72, 40, 37, 43, 39 = 231.

Résultat de la v14 : 28 coups sur 30 retrouvés à 3 mm dans la bonne série, 4 impacts en trop, 248 points. Les deux
coups manqués (série 1 dans le 7 en haut à gauche, série 3 dans le 7 en haut à droite) sont des trous du visuel
noir vus une série trop tard. Le fond vu à travers était brun-gris, de la luminance du carton noir (écart de −1 à
−13) : seul un écart de teinte les trahit, juste sous le seuil (33 pour 34). Le reste en découle : faute de trouver
le coup annoncé, l'appli découpe à tort un trou voisin, puis compte le trou en retard dans une série suivante.

Mesure de la teinte : indice de chaleur (bleu en moins + rouge en plus par rapport au carton) de 11 à 15 dans les
trous ratés, sous 10 sur le carton noir intact (sous 8 dans 99,9 % des pixels). Essai d'un critère « chaleur ≥ 10
dans le noir » : série 2 parfaite, mais un faux impact sur un chiffre « 8 », un trou du groupe perdu et le trou de
la série 3 toujours raté, soit 26 sur 30. Non retenu. Piste pratique sans code : un fond clair derrière la cible.

## La séance du 06/11/2026 (9 mm, 25 m, mode Longue-Vue) : au banc depuis le 08/11

Trente images de la caméra en mode Longue-Vue (2160 × 3840, ramenées à 2600 px comme le fait l'appli), cible à 10 blanc,
un coup par photo. Vérité terrain : sauvegarde de l'utilisateur refaite avec l'import par lot (v29). Comparée aux photos
recalées entre elles : 29 coups laissent une trace nouvelle à la position notée. Le coup de la série 21 est noté dans le
trou de la série 19 (0,5 mm) sans aucune trace nouvelle : aucune méthode sur photo ne le retrouvera. Une première
reconstitution (« 25 trous », 08/11) avait manqué les coups des photos 22, 23, 27 et 30, tombés dans ou contre une
déchirure existante. L'utilisateur signale que les photos où la détection peine sont fortement floues.

Niveau v29 : 14 sur 30 à 3 mm dans la bonne série, 19 en trop. Sept séries ne donnent rien ; le recalage par les trous
dérive de 2 à 3,5 mm aux photos 6 et 11 (zoom changé) et 8-9 (floues), d'où un plafond `decalageMax` de 3,5 mm propre
à cette séance. C'est la séance la plus dure du banc : la régler sans faire reculer les quatre autres.

## v30 (08/11/2026) : recalage par l'image et contrôle par la photo précédente

Sur le 06/11, le recalage par les trous s'égarait de 2 à 4 mm (photos floues, zoom changé) : tous les chiffres
imprimés devenaient de nouveaux trous, et les vrais coups étaient pris pour d'anciens trous. Le décalage entre photos
vient désormais de l'image entière : relief (gradient de luminance) relevé tous les 0,5 mm entre 15 et 105 mm du centre,
corrélé à celui de la photo précédente pour la rotation donnée par les anneaux (pic net exigé, sinon retour aux trous).
Sur les cinq autres séances il tombe sous 0,1 mm (au lieu de 0,25 à 0,5 mm), mêmes points. Essai d'affinage par les
trous à ± 0,5 mm : le banc recule (23/10 : 29 → 28 sur 30, 06/11 : 27 → 24), abandonné.

Photos à la longue-vue seulement : carte de ce qui a changé depuis la photo précédente (luminance lissée sur 1,5 mm,
corrigée de l'écart local de lumière). Mesuré sur le 06/11 : un vrai coup assombrit 20 à 63 mm² dans un disque de
5,5 mm ; un chiffre ou un ancien trou repris à tort, au plus 22, et un chiffre flou s'éclaircit autant qu'il
s'assombrit. Règle : un nouvel impact doit avoir assombri au moins 18 mm² et s'éclaircir de moins de 0,9 fois autant ;
s'il manque des coups annoncés, les zones assombries les plus fortes (au moins 18 mm², à plus de 7 mm d'un impact de
la série) deviennent des impacts, avant les positions estimées. Appliquée aux photos sur papier, elle faisait perdre
15 coups sur 60 (11/10, 23/10) : là, un trou du visuel noir éclaircit souvent. Un apprentissage du sens zone par zone,
sur les anciens trous, a été essayé et rejeté (06/11 : 11 sur 30).

Banc après v30 : 06/11 27 sur 30, 3 en trop (14 et 19 en v29) ; 23/10 29 sur 30, 1 en trop ; 01/11 5 sur 5, 1 en trop ;
11/10 28 sur 30, 4 en trop ; 02/10, 04/10 et DDM4 : mêmes impacts et mêmes points (149 à la jauge). Temps ajouté par
photo sur ordinateur : environ 0,2 s.

## v31 (15/11/2026) : changement de couleur, direct qui ne repart plus de zéro, assistant de calage

Séance du 15/11 (P320 X-Five, 25 m, 15 coups, 9 photos à la longue-vue puis une photo directe en fin de séance) : la
v30 ne voyait aucun des 10 trous du visuel noir, ni en séries ni en direct. Le fond derrière la cible était clair : à
travers la longue-vue, un trou du noir paraissait un peu plus clair et brun, pas plus sombre. Écart de luminosité au
voisinage 8 à 17, contre 66 à 76 pour les chiffres et cordons blancs : aucun seuil possible. En couleur seule, 7 à 8 trous
sur 8 à 10 ressortaient au-dessus de tout le reste. Le contrôle v30 (« un nouveau trou doit assombrir ») les écartait.

Nouvelle méthode (photos à la longue-vue et mode direct, `colorRaster`, `colorDiff`, `colRefine`) : chaque image est relevée
en Lab tous les 0,5 mm dans le repère de la cible (jusqu'à 125 mm) ; recalage fin affine sur la précédente (`lkAlign`,
jusqu'à 1 mm corrigé au bord du visuel) ; flou égalisé par carrés de 20 mm (le bas des photos du 15/11 est plus flou) ;
écart de chaque case à la plage de l'image précédente sur ± 0,5 mm, luminosité comptée à 30 % ; moyenne sur 5,5 mm ;
maxima locaux tous les 5 mm. Un changement centré sur un chiffre imprimé compte moitié, sur un ancien trou 20 % de moins.
Avec le nombre de coups annoncé, on garde les meilleurs candidats : impact trouvé sur la photo s'il a changé (au moins 9
et la moitié du plus fort changement), changement seul s'il dépasse 10 et le candidat suivant de 20 %. Position d'un
changement seul : barycentre de la zone, pointillé « à vérifier » comme en v30.

Prototype hors appli (Python) avant codage : le plus fort changement était le vrai coup 25 fois sur 28 paires (06/11,
hors balle passée dans un trou) et 5 sur 6 (15/11). Réglages choisis sur ces deux séances : risque de sur-ajustement.

Mode direct : un coup placé par le changement de couleur n'est plus effacé ; l'image ne redevient référence qu'au-delà de
6 % d'échelle ou 25 % de lumière (2 % et 8 % avant : le 15/11, chaque image repartait de zéro). Direct simulé (chaque photo
vue 3 fois) : 06/11, 23 annonces justes sur 29 coups et 1 fausse (série 21, balle sans trace) ; 15/11, 5 justes, 0 fausse
(v30 : 0 annonce). 64 images sans coup (décalées, plus ou moins claires et floues) : 0 fausse annonce.

Assistant de calage (onglet Longue-Vue) : toutes les 2 s avant la surveillance, puis à chaque image, la ligne « Cadrage »
dit en vert, orange ou rouge si la cible est centrée dans l'oculaire, jusqu'où elle est visible tout autour, la netteté
(largeur du bord du visuel) et la résolution, avec un conseil. Repère : photos 6 à 9 du 15/11 (« acceptable », 3,8 px/mm,
bord flou sur 2 à 3 mm). Zoomer au-delà n'apporte rien : la détection travaille à 3,5 px/mm.

Banc après v31 : 06/11 27 sur 30, 1 en trop (3 en v30) ; 01/11 5 sur 5, 0 en trop (1) ; 02/10, 04/10, DDM4, 11/10 et
23/10 strictement identiques. 15/11 en mode séries (hors banc, vérité à fixer) : 6 coups justes sur 15, 2 faux (v30 : 2
justes, 5 faux) ; les photos 1 à 4 restent mal servies (calage refusé sur la 2, oculaire non repéré sur la 3 et la 4,
première photo sans comparaison). Temps ajouté par image sur ordinateur : environ 1 s.

Séance du 15/11 au banc (après la v31) : `tests/verite-2026-11-15.json`, 9 photos ramenées à 2600 px. Le JSON longue-vue
de l'utilisateur rangeait 8 coups en série 5 ; la vérité les range sur la première photo où le trou se voit, contrôlé sur
les images redressées : 2, 2, 2, 2, 3, 1, 1, 1, 1 coups. Photos 1 et 2 confirmées par l'utilisateur. Deux corrections par
rapport au premier rangement : (−52,9 ; 53,3) se voit dès la photo 3, (−76,5 ; 53,1) dès la photo 4. Le coup
(−124 ; 75,7) est hors du champ sur les photos 1, 3 et 4 : rangé photo 5 par convention. v31 : 6 sur 15, 2 en trop
(deux faux trous en série 3 sur les chiffres 8 et 9 à 12 h, à (0,2 ; 64,9) et (0,3 ; 35,7)). Plancher 6 et plafond 2.

## v32 (15/11/2026) : caméra figée après le calage, référence moyennée

Suite de l'étude des applis similaires (doc « Pointage C50 : ce que font les applis similaires ») : aucune appli ne détecte
à travers une longue-vue ; le brevet US 9 129 356 (Shotspot) prend comme référence une pile d'images ; les capteurs
automatiques du téléphone (exposition, balance des blancs, mise au point) changent l'image sans que rien ne bouge.

Contrôle d'abord : l'import par lot du 15/11 fait sur le téléphone en v31 (JSON « V2 », 16 à 17 s pour 9 photos) donne les
mêmes 8 coups que le rejeu sur ordinateur, à 0,6 mm près (6 justes, 2 faux sur les chiffres 8 et 9 à 12 h).

Direct simulé bruité (`tests/direct-simule.cjs`) : 5 images différentes par photo, décalage de ±3 px, bruit de capteur
(σ = 5), et en mode « auto » un gain de ±8 % et une balance des blancs de ±3 % tirés à chaque image (« fige » : ±1 % et
±0,5 %). Ces amplitudes sont supposées : je ne les ai pas mesurées sur le S21. Résultats (annonces justes / fausses) :

| | v31 auto | v31 figée | v32 auto | v32 figée |
|---|---|---|---|---|
| 06/11, 3 tirages (87 coups) | 47 / 0 | 59 / 3 | 51 / 0 | 59 / 1 |
| 15/11, 1 tirage (13 coups) | 3 / 0 | 4 / 0 | 3 / 0 | 4 / 0 |

Sans perturbation (images identiques), 06/11 : v31 24 justes 1 fausse, v32 23 et 1 ; 15/11 : 5 et 0 dans les deux.
Lecture : figer la caméra est le gain le plus net (+12 sur 87), à condition que le téléphone l'accepte. La référence
moyennée ne fait guère mieux que le hasard des tirages ; gardée car elle n'ajoute pas de temps et ôte 2 fausses annonces
sur 3 en mode figé, à surveiller. Banc d'essai (photos) inchangé : ces deux changements ne touchent que le direct.

## v34 (16/11/2026) : pile d'images, analyse au bruit du coup, retrait d'une annonce, sonde ISO

Suite de l'étude des applis similaires. L'utilisateur n'a pas le temps d'essayer Impact Pro AI ni Tirium et a demandé de
s'inspirer de ce qui paraît prometteur. Aucun éditeur ne publie sa méthode : seuls des comportements visibles sont repris.
Impact Pro AI (mode jumelles) analyse toutes les 3 s, comme nous, et permet d'ajouter ou de retirer un impact en direct ;
les caméras de stand et le brevet Shotspot (US 9 129 356) travaillent sur des piles d'images. Un détecteur appris (IA) reste
écarté : deux séances longue-vue au banc (06/11, 15/11), c'est trop peu pour entraîner quoi que ce soit sans sur-ajuster.

Pile d'images (`lvStack`, `lvRawStack`, `LV_STACK` = 3) : chaque analyse moyenne trois images de la caméra prises à environ
0,15 s d'écart, recalées sur la première (translation de Lucas-Kanade sur une image réduite au quart : erreur sous 0,2 px
sur des décalages de 1 à 12 px). Une image décalée de plus de 8 px, ou qui reste différente après recalage, est laissée de
côté. La v32 moyennait déjà la référence ; la v34 moyenne aussi l'image courante. Direct simulé (`tests/direct-simule.cjs`,
5 images par photo ; une rafale partage gain, balance des blancs et décalage, avec ±0,5 px de tremblement et son propre
bruit, hypothèses non mesurées sur le S21) :

| | v33 | v34 |
|---|---|---|
| 06/11 figée, 3 tirages (87 coups) | 59 justes / 1 fausse | 65 / 1 |
| 06/11 automatique, 3 tirages | 49 / 0 | 51 / 1 |
| 15/11 figée, 2 tirages (26 coups) | 9 / 0 | 9 / 0 |
| 15/11 automatique, 1 tirage (13 coups) | 2 / 0 | 2 / 0 |

Lecture : la pile ne sert que contre le bruit du capteur, pas contre une lumière qui flotte (partagée par les trois
images) : le gain se voit caméra figée (+6 sur 87), pas en automatique (+2, dans le hasard des tirages). Le contrôle
indépendant de la PR #27, sur six tirages caméra figée du 06/11, trouve 126 justes sur 174 contre 117 (écarts par tirage
+4, +4, 0, +1, 0, 0) : un gain de l'ordre de 5 %, pas nettement au-dessus du hasard. À tenir pour probable, pas pour acquis. Rien sur le 15/11,
où les coups manqués le sont pour d'autres raisons (photos mal cadrées). Confirmer sur 2 images au lieu de 3 donnait 23 et
23 justes au lieu de 22 et 23, mais une fausse annonce de plus à chaque tirage : gardé à 3. Coût mesuré sur ordinateur :
0,3 s par analyse pour trois images de 2000 × 1500 ; sur le téléphone, je ne l'ai pas mesuré.

Analyse au bruit du coup (case « Analyser aussitôt après le bruit d'un coup », décochée par défaut, gardée dans
`c50_lvcam.son`) : le micro du téléphone est écouté toutes les 30 ms (crête au-dessus de 0,5 et énergie huit fois au-dessus
du fond, une fois par seconde au plus). Le son ne décide de rien : il avance seulement l'analyse (0,5 s après le bruit, le
temps que les vibrations cessent) puis la répète sans attendre les 3 s pendant 8 s, jusqu'à l'annonce. Les coups des
voisins déclenchent aussi une analyse, sans rien annoncer de plus. Essai sur un signal de synthèse de 20 s : 4 coups sur 4
retrouvés, rien sur une voix forte (crête 0,35), un claquement (0,45) ni un vent qui monte ; deux coups à 0,4 s d'écart n'en
font qu'un. Direct de bout en bout avec caméra et micro simulés (`tests/direct-camera.cjs`, photos 12 à 18 du 06/11,
ordinateur) : 5 coups sur 6 annoncés dans les deux cas, délai moyen 16,1 s sans le son, 9,3 s avec. Sur le téléphone le
temps de calcul dominera : je ne peux pas chiffrer le gain là-bas. Risque non vérifié : avec des écouteurs Bluetooth,
Android peut prendre le micro du casque et passer le son en qualité « appel » ; d'où la case décochée par défaut.

« Retirer le dernier coup » (onglet Longue-Vue) : retire la dernière annonce de la séance sans arrêter la surveillance ; le
trou reste dans l'image de référence et n'est pas annoncé de nouveau.

Défauts de la v33 relevés au contrôle, corrigés : un téléphone qui accepte la demande d'ISO sans l'appliquer, ou une caméra
qui met plus de 0,65 s à l'appliquer, faisait afficher « luminosité à 0 % près » sur un ISO deviné. Une sonde suit
maintenant l'ISO deviné : ISO doublé (ou divisé par 4, par 8 si le blanc sature) et attente, jusqu'à 3 s, que la luminosité
suive. Sans réponse, l'exposition repasse en automatique et le statut dit « la caméra n'applique pas l'ISO demandé ». Le
délai mesuré règle l'attente des essais suivants. Caméra simulée (script du contrôle v33) : 16 cas, dont « ignore »,
délai de 0,3 à 0,9 s, scène claire avec délai, dérive de lumière, ISO refusé ou absent : luminosité rendue à 1 % près ou
repli annoncé, 2 à 10 s pour caler et figer. Balance des blancs et mise au point : toujours non vérifiables (Chrome ne les
relit pas).

Défaut trouvé au contrôle de la PR #27, corrigé : en scène très claire (ISO automatique près du minimum du capteur), l'ISO
deviné sature le blanc et, même à l'ISO le plus bas, le papier reste presque blanc ; la baisse de 40 % attendue ne venait
jamais et la v34 concluait « la caméra n'applique pas l'ISO », là où la v33 figeait correctement. Partant d'un blanc saturé,
toute baisse visible suffit désormais, et une image restée blanche ne prouve plus rien : la recherche continue comme en v33
et le statut dit « papier presque blanc : je ne peux pas contrôler que l'ISO est appliqué ». Caméra simulée, 20 scénarios
dont 4 en scène claire : clair (ISO auto 55) figé à 3 % près comme en v33 ; ISO auto au minimum (50) figé, statut prudent ;
clair avec 0,7 s de délai figé à 3 % ; téléphone qui ignore l'ISO en scène claire : image juste, statut prudent (le défaut
« statut faux » ne peut pas être levé quand le papier sature déjà en automatique). Les 16 scénarios d'avant : inchangés.
Reste non traité : au-delà de 3,5 s de délai, cas jugé rare au contrôle.
Avec le micro, les trois images de confirmation tombent en 2 s environ au lieu de 9 : moins de temps pour que le carton se
stabilise après l'impact. Non mesuré sur de vraies images.

Banc d'essai (photos) : sortie de `npm test` identique à la v33. Rien n'a été essayé au stand ni sur le S21.

## v35 (17/12/2026) : trous sombres du noir, élastiques, trous doubles

Deux séances sur papier envoyées le 17/12 : 20/11 (P320 X-Carry, 15 m, 3 × 5 coups) et 11/12 (P320 X-Five, 15 m, 5 + 4 + 11
coups, saisie datée du 17/12 par l'utilisateur). Fond bleu derrière la cible, élastiques tendus en haut du carton. Une troisième
photo du 11/12 (18 h 32, autre cible, 4 trous) n'a pas de vérité saisie : elle n'est pas au banc.

v34 sur ces séances : 9 sur 15 et 5 en trop ; 15 sur 20 et 3 en trop. Trois causes, vérifiées sur les images :
- Trous du noir sur fond bleu marine : l'écart au papier vaut 31 à 48 pour un seuil de 54 (écart médian du papier 7). La
  luminosité du fond égale presque celle de l'encre ; seule la couleur les sépare.
- Élastique : un morceau survit au nettoyage et passe pour un trou du clair. Il prend la place d'un coup annoncé, et le trou
  double voisin n'est plus découpé.
- Trou double allongé (16 × 8 mm) : son aire seule (1,27 trou isolé) ne déclenchait pas le découpage.

Corrections :
- Dans le noir, un pixel dont l'écart vient surtout de la couleur (1,4 × écart de couleur > écart de luminance) passe à 55 % du
  seuil. Pas sur les photos à l'oculaire (`img.field`) : le 01/11 y gagnait un faux trou.
- Un candidat du clair (r > 105 mm) dont la tache du masque brut fait plus de 150 mm de large et moins de la moitié en hauteur
  est rejeté (« bande »). Version écartée : rejeter toute tache brute de plus de 40 mm, qui perdait de vrais trous du clair
  le 04/10 et le 11/10 (reliés dans le masque brut à une tache de 250 à 300 mm dans les deux sens).
- Un trou long d'au moins 1,8 fois sa largeur et 1,5 calibre reçoit un deuxième coup s'il en manque.

Banc : 11/10 passe à 30 sur 30 et 0 en trop (28 et 4), points égaux à ceux de l'utilisateur série par série ; 23/10 reste à 29
sur 30 et 1 en trop, ses points de séries 2 et 6 deviennent égaux à ceux de l'utilisateur, mais le premier coup (21 ; 65) est
centré 1,9 mm plus haut qu'avant (0,1 mm), même zone ; autres séances inchangées sur la vérité. Références réécrites : 11/10 et
23/10 seulement. Nouvelles séances : 20/11 14 sur 15, 1 en trop (le manqué est dans la déchirure centrale, placé à 5 mm) ;
11/12 18 sur 20, 1 en trop (deux coups notés à 2 mm l'un de l'autre dans la déchirure en haut à droite du 10, non séparables).
Le seuil abaissé n'est réglé que sur trois séances à fond bleu (23/10, 20/11, 11/12) et une à fond sombre (11/10) : à
surveiller sur une séance avec un autre fond. Rotation de référence (`rotRef`) non mesurée pour les deux nouvelles séances.

### 13/12/2026 au banc ; essais à contre-jour (17/12)

Séance du 13/12 (P320 X-Carry, 15 m, une seule photo après 15 coups, vérité = séance l1797536028628 de la sauvegarde du 17/12) :
v35 12 sur 15 à 3 mm, 3 en trop, 142 points des deux côtés. Manqués : le trou du noir collé au « 9 » de gauche (fondu avec
le chiffre dans le masque, effacé avec lui), un trou mince en haut du 10 blanc (vu au masque, effacé à l'ouverture), le bout
gauche de la déchirure. La déchirure contient 6 coups ; l'appli y en met 8 pour atteindre le total, dont 5 à 3 mm d'un vrai.
Photos à contre-jour (cible éclairée par derrière, hors du stand, sans saisie) : les trous du noir y sont très nets, ceux du blanc
ont la teinte du papier et un trou sur un chiffre blanc est effacé comme de l'encre. Deux retouches réservées au contre-jour
(seuil clair abaissé, chiffre gardé s'il contient du blanc saturé) gagnaient 11 trous vrais sur 6 photos, banc identique,
mais l'utilisateur n'aura pas de contre-jour au stand : non codées. Chantier conseillé ensuite : le trou collé à un chiffre.

## v36 (21/12/2026) : vitesse par photo, calage échoué, enregistrement refusé

Revue complète du 21/12 (rapport : dossier du projet, `revue-2026-12-21/revue-coherence-detection-vitesse.md`).
Vitesse : une photo de série lançait trois passes de `detectHoles`, dont deux sans effet sur le résultat (passe avant recalage,
utile seulement au recalage de repli quand les anneaux manquent ; passe de `prepareNextSeries` refaite à l'identique). La première
est calculée à la demande, la seconde réutilisée grâce à une empreinte (image, calage, calibre, mode), annulée quand un coup tombé
sur un chiffre est conservé. Boucle par pixel allégée (teinte et saturation seulement en mode « Trou modèle »), `morph` réécrit.
Mesuré sur ordinateur : photo de série 1,9 s → 1,0 s (médiane), lot du 15/11 18,3 → 12,0 s ; sortie du banc identique à la v35
octet pour octet. Pas mesuré sur le S21 : l'import par lot affiche désormais « N séries analysées en X s ».
Calage échoué (`calibrate()` faux) : la détection tournait quand même sur le calage de repli (image sans cible : 163 impacts,
663 points). Elle ne tourne plus, comme pour le calage douteux. Stockage : `ls.set` avalait les erreurs, l'appli annonçait
« Séance enregistrée » alors que rien n'était écrit ; l'enregistrement affiche maintenant une erreur et la ligne d'état avertit
(modifier, supprimer, restaurer, importer : la ligne d'état seulement ; les réglages restent silencieux). « ≈ » ne s'allume
plus près du centre exact (aucun cordon à r = 0).

## v37 (22/12/2026) : corrections de l'audit, banc automatique

Audit en lecture seule du 22/12 (Claude Doc « Audit du dépôt pointage-c50 (v36) »), quatre défauts reproduits puis corrigés :
1. `sw.js` gardait toute réponse de navigation sous le nom `index.html`, même une erreur 503 ou 404, ou une autre page du site :
   hors ligne, l'appli affichait l'erreur. Seule une vraie page de l'appli est gardée ; une erreur du serveur sert la copie hors
   ligne ; au-delà de 3 s de réseau, la page vient du cache (serveur local à 8 s : page en 3,5 s, mise à jour gardée pour l'ouverture
   suivante).
2. Une sauvegarde piégée pouvait exécuter du code (date, distance, vitesse affichées sans échappement). « Restaurer » et
   « Importer un tireur » passent chaque séance par `nettoieSeance` ; l'affichage échappe ces champs.
3. Pendant l'analyse d'un lot, « Photo série suivante », une autre photo ou « Enregistrer » remplaçaient l'état en cours (erreur
   JavaScript, deux cibles mélangées, séance incomplète). L'onglet Analyse est verrouillé jusqu'à la fin du lot.
4. « Caler la cible » fermait le lot avant de demander confirmation : « Annuler » perdait les séries cachées d'une revue.
Banc lancé par GitHub Actions sur chaque demande de fusion. Sortie du banc identique à la v36.

## v38 (22/12/2026) : modules natifs et outillage de test (lots 0 et 1 du plan de modernisation)

Plan validé par l'utilisateur le 22/12 (Claude Doc « Plan de modernisation du code de Pointage C50 », lots 0 et 1 seulement).
- Le JavaScript de `index.html` est sorti tel quel en 10 modules natifs `src/*.js`, par un découpage automatique (analyse des
  portées : chaque nom utilisé ailleurs est exporté, puis importé). Seules retouches : quatre variables réaffectées depuis un
  autre bloc passent par une fonction (`setInk`, `lvSetRef`, `setLvColLast`), et `esc` + `nettoieSeance` vont dans `donnees.js`
  pour être testées sous Node. Aucune ligne de calcul modifiée : sortie du banc identique à la v37 ligne pour ligne.
- `sw.js` : liste des modules en cache ; les modules suivent la règle de la page (réseau d'abord, 3 s au plus). En « cache
  d'abord », la première ouverture après une mise à jour aurait associé la nouvelle page aux anciens modules.
- Tests : le banc est servi en http (`tests/serveur.cjs`, Chromium refuse les modules en `file://`) ; tests unitaires `node:test`
  (score, cordon, calage et perspective, `nettoieSeance`, règles du dépôt) ; tests d'intégration Chromium (démarrage, hors ligne,
  erreur 503, fichier piégé, restauration à l'identique) ; vérification des types TypeScript 7 en mode strict sur les fichiers
  `// @ts-check` (tests pour l'instant, modules de l'appli au lot 2). GitHub Actions : Node 26, actions v7.
- Restent du plan : lot 2 (typage strict des modules, 1 984 erreurs mesurées sur la v37), lot 3 (validation aux frontières,
  délais), lot 4 (`catch` vides, `detectHoles` découpée), lot 5 optionnel (Web Worker). Les réglages `window.__…` sont encore lus
  en production (lot 4).

## v39 (23/12/2026) : mise à jour d'un seul bloc (service worker)

Le contrôle de la v38 (22/12) a montré qu'un module servi en plus de 3 s venait de l'ancienne version, mêlé aux nouveaux : la page
restait blanche à cette ouverture (« does not provide an export named »). Reproduit en test avec une version suivante simulée.
- `sw.js` : la page et ses 10 modules forment une coquille. Chaque ouverture en ligne télécharge les 11 fichiers (`cache: "no-cache"`) ;
  s'ils arrivent tous, valides, en moins de 3 s, ils deviennent la coquille courante, sinon la page et tous ses modules viennent de la
  précédente. Les modules d'une page viennent de la coquille qui a servi cette page (suivi par page). Deux coquilles gardées au plus.
  Fichiers identiques : rien n'est réécrit. Les corps sont lus dès leur arrivée : laissés en attente, ils bloquaient tout le réseau du
  service worker dans Chromium.
- Tests : nouveau test d'intégration « mise à jour sur réseau lent » (échoue avec le `sw.js` de la v38, passe en v39) ; le test hors ligne
  voit maintenant un module absent de `MODULES` (il ne le voyait pas en v38). Passage v38 → v39 vérifié à part (réseau normal et lent,
  puis hors ligne) : v39 affichée, aucune erreur.

## v40 (23/12/2026) : typage strict, première partie (lot 2 du plan de modernisation)

Vérification des types en mode strict (TypeScript sur le JavaScript, commentaires JSDoc, sans compilation ni dépendance nouvelle).
- Typés, 0 erreur : `commun` (`$` typé par les id de la page, `state`), `score`, `calage`, `donnees`, `main`. Restent à typer :
  `detection` (96 erreurs), `series` (177), `longue-vue` (186), `historique` (311), `interface` (325).
- `types/c50.d.ts` : coup, calage, poignées, mesure d'anneau, statistiques, séance, arme, tireur, état. `types/elements.d.ts` : généré
  depuis `index.html` par `outils/elements.cjs`, vérifié par `tests/unit/regles.test.js`.
- `$` lève « Élément #id absent de la page » au lieu de rendre `null` ; `$dyn` rend `null` pour les éléments du détail de l'historique,
  créés à chaque affichage. Vérifié dans Chromium : boutons Modifier, Annuler, Supprimer, Garder, Supprimer la série sans erreur.
- `noUncheckedIndexedAccess` laissé de côté : sur les tableaux de pixels il imposerait une conversion à chaque lecture.
- Banc identique à la v37 ligne pour ligne ; tests unitaires 26 sur 26, intégration 6 sur 6.

## v41 (23/12/2026) : typage strict, fin du lot 2

Les cinq modules restants (`detection`, `series`, `longue-vue`, `historique`, `interface`) sont typés : 0 erreur sur les dix.
`Etat` n'a plus de champ libre, chaque champ de `state` est décrit dans `types/c50.d.ts`. Aucun calcul changé : banc identique à la v37.
Pour garder le banc, les conversions implicites de JavaScript ont été écrites à la main (`Number(x)`, `?? 0` là où `null` valait 0,
`?? NaN` là où `undefined` donnait NaN). Nouveaux outils dans `commun` : `ctx2d(canvas, lu)` (contexte 2D, erreur s'il manque),
`$type(id, Type)` (élément d'un type précis), `msgErreur`, `codeErreur`.

Cas limites dont le comportement change (tous sur des situations qui plantaient ou perdaient des données) :
- `prepareNextSeries` rend `false` sans grille de la photo précédente (avant : erreur) ; « Photo série suivante » charge alors la photo
  comme une nouvelle séance.
- `c50_lvcam` et `c50_settings` sont relus champ par champ : un champ du mauvais type est ignoré au lieu d'être injecté dans la page.
- Une séance stockée illisible (pas un objet, ou sans tableau `shots`) est mise de côté, hors de l'historique, et réécrite telle quelle
  à chaque enregistrement : rien n'est effacé. Avant, elle restait dans la liste, où l'absence de coups pouvait faire planter l'affichage.
  Une valeur de `c50_seances` qui ne serait pas une liste est gardée de la même façon au lieu d'être écrasée.
- Armes d'une sauvegarde : `cal` ou `dist` manquants deviennent "" (`armeLue`), comme une arme créée dans l'appli.
- Pincement à deux doigts : si un doigt se lève, l'autre ne fait plus rien jusqu'au lâcher (avant : une erreur à chaque mouvement).
- `$type`, `ctx2d` : un élément ou un canvas 2D absent lève une erreur nommée au lieu d'un plantage plus loin.

Banc identique à la v37 ligne pour ligne ; tests unitaires 26 sur 26, intégration 6 sur 6. Vérifié dans Chromium : détail de
l'historique (6 boutons), ajout d'un impact au toucher puis annulation, correction à la jauge, enregistrement d'une séance avec une
entrée illisible gardée, sans erreur.

## v42 (23/12/2026) : validation aux frontières (lot 3 du plan de modernisation)

Tout ce qui entre dans l'appli est vérifié : stockage du téléphone, base de la page hébergée par Claude, sauvegardes, photos,
saisies, caméra et micro. Aucun calcul changé : banc identique à la v37.
- Stockage : `ls.lire` distingue une clé absente d'un texte JSON cassé. Avant, un `c50_seances` cassé était remplacé par une liste
  vide au premier enregistrement. Il est maintenant gardé entier comme séance abîmée. `seancesLues` passe chaque séance par
  `nettoieSeance` (comme un fichier importé) ; une séance sans identifiant en reçoit un, stable (`x<rang>-<createdAt>`).
- Séances abîmées : bandeau rouge en haut de l'historique, champ `abimees` dans la sauvegarde `.json`, repris par « Restaurer »
  sans doublon. Une version plus ancienne ignore ce champ. Dans la page hébergée par Claude (base), elles ne sont pas réécrites.
- Tireurs : `tireursLus` écarte un tireur sans nom et les armes sans nom, garde les autres. Avant, un seul tireur mal formé faisait
  repartir de la liste par défaut, qui écrasait les vrais au premier enregistrement. Une arme sans clic (d'avant la v16) le reste,
  pour que la reprise des anciens réglages fonctionne toujours.
- Sauvegardes : clic écrit en texte repris (« 0.1 », « 0,1 ») ; unité autre que « moa » ramenée à « mrad » ; champs inconnus gardés.
- Photos : refus avant décodage (fichier vide, plus de 40 Mo) et lecture limitée à 20 s, avec le nom du fichier dans le
  message. Le type annoncé ne compte pas : le contrôle a montré qu'une photo en « application/octet-stream », que la v41
  ouvrait, était refusée par la première version de la v42. Un fichier qui n'est pas une image échoue au décodage. Dans un lot, la photo fautive est nommée ; en revue ◀ ▶, une photo devenue illisible laisse la série affichée.
- Caméra et micro : 60 s au plus (le temps de répondre à l'autorisation) ; `AudioContext.resume()`, qui peut rester en attente
  sans fin sur Android sans toucher récent, est limité à 3 s et le statut dit alors « micro mis en pause par le navigateur ».
  `AbortSignal.timeout` n'a pas servi : ni `getUserMedia` ni le décodage d'une image n'acceptent de signal d'abandon.
- Saisies : `distM` (1 à 3000 m, sinon 0 = pas de conversion), `nbCoups` (0 à 500), `clicVal` (0 à 100, sinon aucun).
- Textes : `nettoieSeance(x, false)` pour le stockage et la base : rien n'est tronqué. Le contrôle avait montré qu'une note de
  plus de 200 caractères était coupée à la première réécriture. Fichier importé : note gardée jusqu'à 10 000 caractères, autres
  textes à 200 comme en v37. « Importer un tireur » appelait `lu.map(nettoieSeance)`, qui aurait passé le rang comme 2e argument :
  corrigé, repéré par la vérification des types.
- Limite connue : si le premier tireur stocké est illisible, le suivant devient le propriétaire du téléphone.
- Tests : `tests/unit/stockage.test.js` (13 tests) et deux tests d'intégration (stockage abîmé, photo en octet-stream).
  39 unitaires, 8 intégration.
  Les 7 sauvegardes réelles de `uploads` : séances et tireurs relus à l'identique par `seancesLues` et `tireursLus`.

## v43 (23/12/2026) : score honnête

Demandé par l'utilisateur après la maquette du mode « Stand » (deux versions : v43 le score, v44 l'écran Stand).
- `src/score.js` : `DOUTE_MM` (1 mm), `autreCote` (points de l'autre côté du cordon le plus proche, bornés 0–10),
  `fourchette(coups, calibre, nonLocalisés)` → total, bas, haut, coups à vérifier. Un coup corrigé à la main (`o`) n'est plus
  à vérifier. Chaque coup annoncé non localisé ajoute 0 à 10 au haut de la fourchette (série en cours seulement : les séries
  précédentes ne gardent pas leur nombre de coups annoncés).
- Carte « Points » : « entre … et … » sous le total, cadre « À vérifier » (Voir / deux chiffres, boutons de 44 px), tableau
  repliable « Fiabilité mesurée sur tes cibles » (banc de la v42, texte fixe). Le ≈ du tableau des impacts passe de 0,4 à 1 mm.
- Mesure du seuil (hors appli, script et résultat dans les fichiers du projet « etude-demarquer-2026-12-23 ») : 5 séances papier,
  18 séries, 110 coups. Erreurs de cordon : 2 (bord à 0,45 et 0,52 mm). Seuil 0,4 mm : 0/2 signalées ; 0,75 et 1 mm : 2/2, 11 et
  12 coups à vérifier. Seuil plus large pour les trous découpés : inutile (écart radial médian 0,33 mm contre 0,21 mm, 95 % à
  1,6 contre 1,4 mm). Vrai score dans la fourchette : 17 séries sur 18, 18 avec les non localisés. 3 séries ont un trou manqué
  et un faux trou de même valeur : la fourchette tombe juste par chance.
- Contrôle (autre fil) : à la fin d'un import par lot, « Coups » reprenait sa valeur d'avant le lot (défaut de la v29), et la
  fourchette oubliait le coup non localisé de la dernière série. Corrigé : « Coups » reprend les coups de la dernière photo
  analysée ; test d'intégration sur le 11/12 (échoue sans le correctif). 11/12 : « entre 176 et 187 · 1 coup à vérifier · 1 non
  localisé », vrai score 187 (sauvegarde de l'utilisateur). Il tombe pile sur le haut de la fourchette, et par compensation : la
  série 3 a 2 trous manqués (+20) et 1 faux trou (−10), l'appli ne voit qu'un coup non localisé (+10). Avec un faux trou de moins
  de valeur, le vrai score sortirait de la fourchette : c'est la limite écrite dans l'appli.
- Aucun changement de détection : banc identique.

## v44 (23/12/2026) : barre Stand

Deuxième moitié du choix de l'utilisateur (« v43 score, puis v44 mode Stand »), d'après la maquette cliquable du 23/12.
- `src/stand.js` (nouveau module, ajouté à `MODULES` de `sw.js`) : barre fixe en bas de l'écran (≤ 760 px). Ligne 1 : points de
  la série en cours, total sur le maximum, « entre … et … », coups non localisés ou en trop, bouton « ≈ N à vérifier » (fait
  défiler jusqu'au cadre de la v43). Ligne 2 : − / + sur « Coups », « Photo série N » (`fileNextCam`, `capture="environment"` :
  appareil photo direct), « Enregistrer » (fait défiler jusqu'au cadre d'enregistrement). Rien de neuf n'est calculé : la barre
  relit `fShots`, `fourchette` et `scoreShot` après chaque `refresh` (`surRefresh` dans `interface.js`).
- − / + : le chiffre change aussitôt, « Coups » ne reçoit la valeur qu'après 0,7 s sans toucher (une détection par série de
  touchers, pas une par toucher). Un nombre en attente est appliqué avant la photo suivante.
- Après une photo prise depuis la barre, la cible est remise à l'écran.
- Écran allumé : `navigator.wakeLock.request("screen")` tant qu'une vraie photo est dans l'onglet Analyse et la page visible ;
  rendu dans les autres onglets, redemandé au retour. Refus silencieux (le téléphone garde son réglage).
- Brouillon (`c50_brouillon`, point M5 de l'audit du 22/12) : `seanceCourante()` (sortie de `saveSession`) écrite 0,6 s après
  chaque changement ; à l'ouverture, `reprendBrouillon` la range dans l'historique par `rangeSeance` (même chemin
  qu'« Enregistrer ») et l'affiche dans un cadre. Pas d'écriture pendant un lot ni en revue d'une série ancienne, ni en
  Longue-Vue. Si le rangement échoue (stockage refusé), le brouillon n'est plus réécrit jusqu'à la fermeture, pour ne pas le perdre.
- Mesuré à 360 × 720 (Chromium, 20/11) : série 2 « 47 · 96 / 100 · entre 96 et 97 · ≈ 1 à vérifier », série 3 « 46 · 142 / 150 ·
  entre 142 et 143 », comme la carte Points. Test d'intégration : barre, − / +, Wake Lock simulé (pris, rendu dans l'Historique,
  repris), page rechargée sans enregistrer → 1 séance de 15 coups rangée, 0 en double après « Enregistrer ».
- Aucun changement de détection ni du format des séances : banc identique.

## v45 (23/12/2026) : corrections après le contrôle de la v44

La v44 a été fusionnée pendant son contrôle ; il l'a gardée (aucune séance enregistrée touchée) et a reproduit ces défauts.
- Brouillon : (1) stockage plein à l'ouverture, brouillon gardé de côté puis effacé au premier enregistrement d'une autre
  séance → il n'est plus jamais effacé tant qu'il n'est pas rangé, et repasse après chaque enregistrement réussi
  (`rangeEnAttente`). (2) Doublons : séance enregistrée puis série suivante ou coup corrigé → le brouillon porte `brouillonDe`
  et la reprise met à jour la même séance (`rangeSeance(doc, remplace)`, coups et séries seulement) ; séance enregistrée puis
  changement de tireur → la signature ne compte plus que coups et séries. Une nouvelle première photo coupe le lien
  (`nouvelleSeance`).
- Barre : (3) en revue d'une série ancienne d'un lot, « Photo série N » restait actif (12 coups en 2 séries au lieu de 15 en 3)
  → désactivé comme « + Photo série suivante », et `photoSuivante` refuse la photo. (4) − / + réglait la photo affichée et
  relançait sa détection, au lieu de la série à venir comme dans la maquette validée par l'utilisateur ; un nombre en attente
  passait aussi à la photo suivante → − / + règle désormais la prochaine série, appliqué quand sa photo est décodée
  (`surAvantPhoto`) ; la photo affichée se corrige par « Photo affichée : N coups ✎ » (champ « Coups »). Le doublon « − / +
  puis Enregistrer dans les 0,7 s » disparaît avec.
- Défaut présent depuis la v28 : (5) après une photo suivante, « Ajout en » restait sur la série 1 → passe sur la nouvelle série.
- Tests d'intégration : 5 nouveaux, qui échouent tous sur la v44 et passent en v45 ; 11/12 photo par photo avec − / + (5, 4,
  11) : « entre 176 et 187 · 1 coup à vérifier · 1 non localisé », comme l'import par lot.
- Aucun changement de détection : banc identique.

## v46 (23/12/2026) : barre Stand lisible

Demandé par l'utilisateur : la barre « ne me gêne pas mais pas très lisible et accessible ». Mesures v45 à 360 × 800 (taille du
S21) : libellés de 11 à 13 px en gris (#77817D, contraste 4:1 sur blanc, sous le minimum de 4,5:1), − / + de 42 px de large, total
et fourchette sur une ligne de 12 px. v46 : trois lignes hiérarchisées (score, actions secondaires, geste principal), libellés en
--ink-2 (7,9:1), chiffres de 30 px, total incertain écrit « 96–97 » (le maximum et le texte « entre … et … » restent dans la carte
Points), « ≈ à vérifier » en texte foncé bordé d'orange, cibles de 48 à 56 px. Police à 130 % (simulée en multipliant les tailles
de la barre) : 302 px de haut, rien ne déborde. Plein soleil : non mesurable ici ; le contraste est le seul indicateur.
L'écran n'est plus gardé allumé après « Enregistrer » (relevé au contrôle de la v45), jusqu'à la photo suivante.
Aucun changement de détection ni de données : banc identique.

## v47 (23/12/2026) : page sous les barres d'Android

Retour de l'utilisateur en v46 sur le S21 : « la mise en page est en dessous de ligne de commande android ainsi que le haut ».
- Cause retenue : la balise viewport portait `viewport-fit=cover` (depuis longtemps, pensé pour l'iPhone). Avec elle, le navigateur
  dessine la page bord à bord, sous la barre d'état et la barre de navigation ; la page doit alors se décaler elle-même avec
  `env(safe-area-inset-*)`, qui peut valoir 0 (pas de garantie trouvée pour Samsung Internet ni pour l'appli installée). Le guide
  « Chrome on Android edge-to-edge migration guide » (Chrome 135, février 2025) dit que la page ne descend sous la barre de
  navigation que si elle le demande par `viewport-fit=cover`. Sans elle, le navigateur garde la page entre ses barres : rien à
  compenser, aucun vide ajouté. Les `env()` restent (ils valent 0) ; un test empêche le retour de `viewport-fit=cover`.
- La barre Stand s'efface quand un champ a le clavier (focus), pour ne cacher ni le champ ni le clavier.
- Défaut de la v46 trouvé au contrôle : un `</div>` en trop après la barre Stand sortait les onglets Longue-Vue et Historique de
  `.wrap` ; retiré, un test vérifie l'équilibre des `<div>`. Le verrou visuel de la barre pendant un lot visait encore la
  classe de la v45 (`.stand-act`) : il vise les lignes de la v46.
- Non vérifié sur le téléphone : Chromium de bureau ne reproduit pas les barres d'Android. Banc identique.
- Ajout après la capture de l'utilisateur (v46, Samsung Internet, appli ouverte depuis l'icône, navigation à 3 boutons) : environ
  26 px cachés en haut et 42 en bas, sur 360 × 800. Un autre projet (relaxing-solitaire) note que retirer `viewport-fit=cover` n'a pas
  suffi dans l'appli installée. Donc marge de secours : si la fenêtre a la hauteur de l'écran (barres dessinées par-dessus), 28 px
  en haut et 48 en bas, en `max()` avec `env()`. Si la fenêtre est plus basse (le système a réservé), aucune marge. Pendant la saisie
  (clavier ouvert, fenêtre rétrécie), la marge ne bouge pas. Testé à 360 × 800 et 360 × 726 dans Chromium. Ligne de diagnostic en bas
  de l'Historique, à capturer si ça ne suffit pas.
- La barre ne s'efface plus pour une liste (« Ajout en » gardait le focus après le choix et la barre restait cachée).
- Couleurs de la capture : bouton photo rouge foncé à texte blanc, onglet choisi foncé. Le thème sombre de l'appli donne un orange vif à
  texte foncé : c'est le thème clair recoloré par le mode sombre forcé de Samsung Internet (défaut depuis la version 24.0.7 selon
  le forum développeurs de Samsung). Samsung dit que le mode « adaptatif » respecte la balise `color-scheme` ; des développeurs disent
  que non sur certaines versions. Balise ajoutée ; sinon, réglage du navigateur (Paramètres > Mode sombre / « thème sombre du site »).

## v48 (24/12/2026) : partager une séance

Demande de l'utilisateur (24/12) : prêter le lien de l'appli à deux ou trois camarades et récupérer leurs photos avec les coups
corrigés, pour grossir le banc d'essai (et peut-être, plus tard, entraîner un tri vrais/faux trous). Avant la v48, une séance
partait sans photo : la sauvegarde `.json` ne garde que les coups, et contient tout l'historique avec le nom du tireur et ses notes.

- Cadre « Partager cette séance » sous « Enregistrer la séance », visible dès qu'une vraie photo et un impact sont dans l'onglet
  Analyse. `src/partage.js` ; la liste des photos de la séance est tenue par `src/interface.js` (`notePhoto`, `photosDeLaSeance`) :
  remise à zéro à chaque première photo, une entrée par « Photo série suivante » ou par photo d'un lot, retirée par « Annuler la
  dernière photo ». Seule une référence au fichier est gardée : rien après la fermeture de la page, donc rien depuis l'historique.
- Contenu (`documentPartage`, `src/donnees.js`, testé sous Node) : date, calibre, distance, munition, position, séries, coups
  (`shots` comme une séance), et par photo sa série, ses coups annoncés, sa taille et l'image en base64. Ni nom, ni arme, ni note,
  ni clic, ni vitesses, ni identifiant, ni nom de fichier. Champs choisis un par un : un champ ajouté plus tard ne part pas seul.
- Photos relues et redessinées dans un canvas (2600 px au plus, la taille analysée par l'appli), JPEG qualité 0,9 : EXIF et GPS
  ne passent pas (test d'intégration avec un bloc EXIF ajouté). Pas de recadrage de l'oculaire : l'appli le refait à la relecture.
- Deux temps : « Préparer le fichier » puis « Envoyer… » (partage du téléphone) ou « Enregistrer le fichier » (téléchargement
  `.json`). Le partage exige un toucher récent, que la préparation de nombreuses photos ferait expirer. Chrome ne partage ni `.zip`
  ni `.json` (liste `kPermitted` de `chrome/browser/webshare/share_service_impl.cc`) : le fichier part en `.txt`, contenu JSON. Un
  seul fichier plutôt que des JPEG séparés : WhatsApp et d'autres messageries recompressent les images envoyées comme photos.
- Aller-retour mesuré (Chromium, 11/12, lot 5 + 4 + 11) : 2,3 Mo pour 3 photos, préparé en 0,3 s sur ordinateur ; les photos
  déballées puis relues par l'appli donnent les mêmes 19 impacts dans les mêmes séries, à 0,6 mm au plus (0,2 mm en général) :
  la détection bouge un peu avec la recompression JPEG, la vérité (positions corrigées par le tireur, en mm) n'en dépend pas.
- `node outils/partage.cjs <fichier reçu> <dossier>` déballe un fichier reçu en JPEG et en `verite-<date>.json` au format du banc,
  à contrôler sur les photos avant tout ajout.
- Non vérifié sur un téléphone : `navigator.canShare` avec un fichier (Samsung Internet, autres marques). Si le téléphone ne
  partage pas de fichier, seul « Enregistrer le fichier » est proposé.
- Contrôle avant fusion (24/12), 4 défauts reproduits et corrigés, chacun avec un test qui échoue sur la première version :
  l'outil de déballage écrivait hors du dossier prévu avec une date piégée et plantait sur un fichier abîmé (tout est vérifié
  avant d'écrire) ; « Coups » corrigé après la photo restait figé (les coups sont relus au partage : champ « Coups » pour la
  dernière photo, coups du lot en revue, valeur d'avant la photo suivante pour les précédentes) ; photo illisible puis « Annuler
  la dernière photo » retirait une vraie photo (la liste suit maintenant les séries restaurées) ; après un calage Longue-Vue, les
  photos de la séance précédente partaient (setImage tient la liste : une image sans fichier ouvre une séance sans photo).
- Mention « © 2026 Pascal, tous droits réservés » (demande du 24/12) : `LICENSE`, `README.md`, bas de l'onglet Historique. Le
  dépôt reste public, sans licence accordée.
- Joint à cette version : `margesEcran` compare désormais les proportions de la fenêtre et de l'écran (le S21 donne une fenêtre
  de 411 × 914 pour un écran de 360 × 800) ; un onglet de 800 px de haut ne prend plus la marge de secours. Test à 411 px ajouté.

## v49 (24/12/2026) : nombre de coups vérifié avant le partage

Premier envoi réel de l'utilisateur (24/12, S21, WhatsApp et Messenger) : le fichier arrive intact en `.txt`. Mais la séance
d'essai avait 9 trous placés pour 10 trous visibles, et « Coups » vide (`coupsParPhoto: [0]`). Ce fichier serait entré au banc
avec un coup en moins dans la vérité. Choix de l'utilisateur (carte du 24/12) : ajouter ce contrôle avant de diffuser.

- « Préparer le fichier » compare, série par série, les coups annoncés de la photo de la série (la dernière photo si elle a été
  reprise) aux trous placés (`ecartsCoups`, `src/donnees.js`, testé sous Node). En cas d'écart, un cadre dit quelle série et
  pourquoi (« Coups » vide, trou oublié, faux trou) et rien n'est préparé. « Préparer quand même » passe outre : un coup hors de
  la cible ou passé dans un trou existant reste possible. Le cadre disparaît dès que les nombres concordent.
- Contrôle avant fusion : l'alerte restait affichée après une correction (elle disparaît maintenant dès que les coups, les
  coups annoncés ou les positions estimées changent) ; un coup en position estimée (pointillé) partait comme une vérité (il est
  signalé dans la même alerte). Reste préexistant, pour une v50 : changer « Coups » en revue d'une ancienne série d'un lot
  relance la détection et efface les trous de cette série.
- Sur la photo d'essai de l'utilisateur, relue par la v49 avec « Coups » vide : 9 trous détectés, avertissement « Série 1 : 9
  trous placés, mais « Coups » est vide ». Le contrôle ne voit pas un trou oublié si « Coups » est faux de la même façon.

## v51 (24/12/2026) : changer « Coups » n'efface plus les corrections

Trouvé par le contrôle de la v49, préexistant : changer « Coups » relançait toujours la détection de la série affichée
(`detectAndMerge`). Les corrections à la main de cette série disparaissaient, et en revue d'une ancienne série d'un lot ses trous
étaient remplacés par une détection faite contre la dernière photo. L'alerte de partage de la v49 invite justement à corriger
« Coups ». Choix de l'utilisateur (carte du 24/12) : corriger.

- `sigDetection` (`src/interface.js`) garde les trous de la série affichée juste après chaque détection (photo, « Détecter les
  impacts », couleur des trous, « Coups »). Au changement de « Coups », la détection n'est relancée que si cette série n'a pas bougé
  depuis ; sinon (trou ajouté, déplacé, effacé, points fixés), et toujours en revue d'une ancienne série d'un lot ou après
  « Annuler la dernière photo » (série inconnue), les trous restent et un message le dit. « Détecter les impacts » relance à la
  demande. Le nombre annoncé de la série du lot est bien retenu (compteur « pour N coups annoncés »).
- Revue de la dernière série d'un lot après ◀ ▶ : les trous sont reconstruits depuis les mm, la série est donc « inconnue » et
  « Coups » ne relance plus la détection (le bouton, si).
- Message quand « Coups » ne relance rien : il ne dit plus « tu as corrigé à la main » (faux après « Annuler la dernière photo »
  ou un aller-retour ◀ ▶), seulement que la détection n'est pas relancée pour ne pas écraser une correction.
- Numéro v51 : branche recalée sur main après la fusion de la v50 (trou collé à un cordon), le 24/12.

## Banc : premier envoi d'un camarade (26/12/2026, sans changement de l'appli)

Fichier « Partager cette séance » (v51) reçu d'un camarade de l'utilisateur, déballé par `outils/partage.cjs` : séance du 15/12,
.45 ACP (11,43 mm) à 25 m, une main debout, une photo 1950 × 2600 de 5 coups, cible à 10 noir, fond clair derrière les trous.
Photo sans GPS ni nom (EXIF réduit à l'espace couleur et aux dimensions), ne montrant que la cible ; publiée avec l'accord du
tireur, transmis par l'utilisateur le 26/12.

- Les positions du fichier sont celles de la détection du téléphone, sans correction (écart ≤ 0,2 mm avec le rejeu v51). Elles
  ont été vérifiées une à une sur la photo : trous centrés. Points 9, 8, 8, 8, 7 = 40, aucun bord à moins de 1 mm d'un cordon.
- Rejeu v51 (Chromium de bureau, rendu normal et sans lissage) : calage sur les trois anneaux, 8,55 px/mm, 5 sur 5, 0 en trop.
- Premier .45 ACP du banc et première photo directe d'une cible à 10 noir. Un anneau bleu-vert entoure chaque trou, d'un diamètre
  proche du calibre (hypothèse : enrobage des ogives TC-HP) ; il ne gêne pas la détection ici. Cas facile (trous espacés) : il ne
  dit rien des groupements serrés au .45.
- Le tableau « Fiabilité mesurée sur tes cibles » (`index.html`) n'est pas mis à jour : il reste celui de la v42 (le 24/12 n'y
  est pas non plus) ; le changer demanderait une nouvelle version de l'appli.
- Le camarade est volontaire pour envoyer d'autres séances.

## v52 (26/12/2026) : R50 et R90, rapport PDF, confirmation d'un toucher

Idées relevées dans TargetLab, l'appli Android d'un camarade de l'utilisateur (analyse statique du 26/12) : reprises comme idées,
sans rien de son code. Choix de l'utilisateur (carte « A et B », 26/12). La détection ne change pas : banc identique à la v51.

- **R50 / R90** (`rayons`, `src/score.js`) : plus petit cercle centré sur le PMI qui contient au moins 50 % (90 %) des centres
  d'impact, soit le ⌈p·n⌉-ième rayon trié, sans interpolation, pour que le cercle contienne vraiment ces coups. Sous 10 coups, R90 est
  le rayon du coup le plus éloigné (dit dans le rapport). Lignes ajoutées à Groupement et au détail de l'historique ; deux colonnes
  `r50_mm`, `r90_mm` à la FIN du CSV pour ne pas décaler un tableur existant.
- **Rapport PDF** (`src/rapport.js`, nouveau module ajouté à `MODULES`) : PDF 1.4 d'une page écrit à la main (texte, traits,
  cercles en Bézier ; Helvetica et Helvetica-Bold du lecteur, WinAnsi). Choisi plutôt que `window.print()` : un vrai fichier, hors
  ligne, à envoyer par WhatsApp, sans dépendre de l'impression de Samsung Internet. Contenu : en-tête (date, tireur, arme, calibre,
  distance, munition, position), cible dessinée en vecteurs avec impacts aux couleurs des séries, PMI, R50 (plein) et R90 (tirets),
  points et fourchette, tableau de groupement mm / MOA / mrad, séries (deux colonnes au-delà de 8, coupées et annoncées si la page
  manque), coups (n°, série, points, ~ près d'un cordon, j points fixés), note, pied de page. Testé sous Node (structure, table
  xref, une page même à 120 coups en 30 séries) et rendu avec pdftoppm sur 11/10, 06/11 et 15/12. Taille : 10 à 37 Ko sur ces trois séances.
  La photo n'est pas dans le rapport (piste si l'utilisateur la veut).
- **Confirmation d'un toucher** : le cadre « À vérifier » liste aussi les cercles en pointillé (`est` : déchirure ou zone assombrie ;
  `split` : découpé d'un trou groupé) avec Voir, ✓ (le cercle devient plein, comme après un déplacement) et ✕ (retire l'impact). En
  mode Déplacer, toucher un cercle en pointillé sans le glisser le confirme. « Annuler » revient en arrière. Un coup en pointillé
  comptait déjà dans le total : rien ne change aux points. Confirmé, il ne compte plus comme « à vérifier » dans l'import par lot ni
  dans l'alerte de partage.
- La barre Stand garde son compteur des seuls coups près d'un cordon : y ajouter les pointillés le gonflait de 4 sur la photo 1 du
  20/11 (trous découpés).
- Note du tableau Impacts corrigée : « ≈ » signale un bord à moins de 1 mm d'un cordon depuis la v43 (le texte disait 0,4 mm).

## v53 (27/12/2026) : bouton « Second avis » (modèle YOLOX dans le téléphone)

Choix de l'utilisateur (carte « v53 », 27/12, après la maquette validée en fond noir). YOLOv8 écarté pour sa licence (AGPL, poids
compris) ; YOLOX-S (Apache 2.0) réentraîné sur le PC de l'utilisateur, export ONNX, moteur ONNX Runtime Web 1.31.1 (MIT) en
WebAssembly seul (WebGL refusé par le S21). La détection de l'appli ne change pas : banc identique à la v52.

- `src/avis.js` (pur, testé sous Node) : décodage de la sortie YOLOX (confiance objet × classe, NMS 0,5, retour à l'échelle de la
  photo) et règles mesurées : oublié ≥ 0,6 à plus de 3 mm de tout trou ; douteux = trou jugeable (série en cours, pas posé à la main)
  sans détection ≥ 0,1 à 3 mm ; douteux + oublié à moins de 6 mm = un seul trou « à recentrer » (corrige le doublon de la maquette).
- `src/second-avis.js` : charge `modele/` à la demande (rien au démarrage), progression du téléchargement, session gardée, tampon
  d'entrée et canvas réutilisés (mémoire stable sur 10 photos de suite), sorties libérées.
- `interface.js` : cercles en pointillé aux couleurs du second avis (orange « + », jaune « ? », violet « ↔ » avec flèche), petit cercle
  pour les oubliés (la maquette chargeait trop le centre), question oui / non au toucher (`#avisPop`) et liste dans « À vérifier ».
  Rien n'est compté sans réponse ; « Annuler » ; une nouvelle détection, « Effacer » ou une autre photo effacent le second avis.
- `sw.js` : `modele/` en cache d'abord dans `pointage-c50-modele-1`, gardé à l'activation des versions suivantes ; erreurs de quota
  ignorées (le second avis retélécharge alors). `tests/serveur.cjs` sert `.mjs` et `.wasm` avec le bon type.
- Tests : unitaires (règles, décodage), intégration (photo du 13/12 : 3 oubliés, 4 douteux, 1 à recentrer comme la maquette ; oui au
  toucher, non dans la liste, annuler, effacement à la redétection ; hors ligne après un premier usage, mêmes propositions).
- Non vérifié : dans l'appli sur le S21 (5,3 s mesurés avec la page d'essai), au stand, et la place libre du téléphone pour 49 Mo.

## v55 (27/12/2026) : flèches entre séances et nuage cumulé dans l'historique

Demande de l'utilisateur : faire défiler les séances depuis la cible de l'historique et additionner les impacts en un nuage.
Maquette d'abord (fond sombre, 360 px, vraies séances du banc ; un écran de 300 impacts inventés pour juger la lisibilité),
validée telle quelle avec trois choix : case « Compter dans le nuage » par séance (`horsNuage: true`, tir « fun » ou essai),
10 dernières séances par défaut, et pas de nuage quand le filtre mélange tireurs, armes ou distances (boutons par combinaison).
Sur les vraies séances du X-Five à 25 m (11/10, 01/11, 06/11, 15/11 ; trois à la longue-vue), 80 coups : PMI −18,5 / −2,5 mm,
R50 51,3 mm, R90 108,4 mm. Écart-type radial de l'appli (√(σH² + σV²)) : 69,8 mm ; la maquette affichait 49,4 mm, calculé à tort
avec √((σH² + σV²)/2). Détection, score et format des séances inchangés (un champ facultatif ajouté).

## v56 (27/12/2026) : conseil de réglage de la hausse sous le nuage cumulé

Demande de l'utilisateur : un conseil de hausse tiré de l'historique cumulé, par arme. Même règle que l'onglet Analyse, mise en
commun (`partHausse`), pour que les deux écrans ne se contredisent pas sur les mêmes coups. Quatre points propres au cumul :
- Hausse réglée entre deux séances : l'utilisateur l'a fait une fois sur le X-Five, « fin octobre », date oubliée ; jamais sur le
  X-Carry. L'appli ne peut pas le savoir : date « Hausse réglée le » par arme, le conseil ne compte que les séances depuis.
  Hypothèse sur les séances du banc (4 seulement, le téléphone en a d'autres) : PMI vertical −32 mm le 11/10, puis −26, +6 et
  +42 mm les 01/11, 06/11 et 15/11 ; compatible avec un réglage entre le 11/10 et le 06/11, sans le prouver.
- Coups d'une séance corrélés : erreur-type entre séances (PMI de séance) prise si elle dépasse celle des coups. X-Five à 25 m :
  PMI H −17,4 mm, 5,3 mm par les coups (le conseil aurait dit « 17 mm à droite »), 14,2 mm entre séances (PMI H de −34 à +31) :
  « dans le bruit ». X-Carry à 15 m : PMI H +7,6 mm, 3,2 et 3,6 mm : « 8 mm à gauche ».
- Séances à la longue-vue mal cadrées (15/11) : rien dans la séance ne le dit ; la case « Compter dans le nuage » les retire.
- Valeur du clic : celle de l'arme (organes de visée actuels), sinon celle de la séance la plus récente qui en porte une.

## v57 (27/12/2026) : conseil de hausse plus prudent

Le contrôle de la v56 (après fusion) a trouvé un conseil trop affirmatif avec peu de séances. Deux cas sur la sauvegarde de
l'utilisateur : X-Carry 15 m, PMI de séance d'environ +12, +7, +3 et +2 mm, la v56 conseillait 1 clic à gauche (la vieille séance du
23/10, 30 coups, tirait la moyenne) ; X-Five 25 m avec un réglage noté au 06/11, la v56 conseillait 3 clics à droite et 3 vers le bas
en comptant les trois séances du 15/11 comme trois mesures, alors que les deux journées se contredisent en hauteur (+6 puis +49 mm).

Règle v57 (`bruitJournees` dans `src/score.js`, testée sous Node) : une journée = une mesure ; décalage = moyenne des PMI de journée
(et non des coups) ; erreur-type = max(σ des coups / √n, écart-type des PMI de journée / √k) ; correction seulement au-delà de
t(0,975 ; k − 1) erreurs-types. Avec une journée, pas de conseil sur le cumul (l'onglet Analyse juge la séance). Sur la sauvegarde
(calcul Node, mêmes fonctions) : X-Carry 4 journées, 6 mm et 4 mm, seuil 3,18 × 2,8 et 3,18 × 4,4 mm : dans le bruit ; X-Five depuis
le 06/11 : 25 et 24 mm, seuil 12,7 × 5,6 et 12,7 × 18,8 mm : dans le bruit ; X-Five sans date (6 journées) : dans le bruit comme en v56.
Le seuil est un choix : avec 2 journées il ne conseillera presque jamais, il faut 4 à 5 journées qui penchent du même côté.

Date « Hausse réglée le » : « ＋ Ajouter cette arme » remplaçait l'arme sans la date ; une restauration ignorait la date quand l'arme
existait déjà sur le téléphone, ce qui est le cas du X-Five sur un téléphone neuf (liste par défaut, `PRESETS`). Les deux la gardent ;
la restauration reprend aussi la valeur du clic si l'arme du téléphone n'en a pas (même cause). Test d'intégration v57.

Après un message de l'utilisateur (« pour le X-Five j'ai du mal à stabiliser le réglage et je ne comprends pas bien » ; X-Carry
peut-être réglé de quelques clics après le 23/10) : texte du cumul réécrit sans « erreur-type » ni « bruit » (« ne touche à rien » ou
« corrige de N clics vers … », avec le point moyen en mm) ; la date du réglage se choisit dans la liste des séances du filtre (« Hausse
réglée juste avant la séance du », avec la note « Réglée à la fin d'une séance ? Choisis la séance d'après ») au lieu d'un calendrier,
pour qu'un réglage de fin de séance ne laisse pas compter la séance du jour. Le champ stocké ne change pas.

## v59 (28/12/2026) : audit de la v57, second avis sur plusieurs cœurs

Audit demandé par l'utilisateur le 28/12 (« relance l'audit et optimise s'il y a des possibilités »). Tests et banc de la v57 :
tout passe, banc identique aux références. Temps mesurés dans Chromium de bureau (4 cœurs) : 18 photos papier du banc entre 0,45 et
1,1 s chacune, sans calcul qui domine (détection 25 %, morphologie 8 %, recalage par l'image 6 %, rotation 4 %) ; photos à la
longue-vue 1,8 s (flou de `gaussNaN` en tête, chantier en pause). Rien n'y a été changé : quelques pourcents à gagner pour un risque
de changer un résultat.

Le second avis tournait sur un seul cœur : sans les en-têtes COOP / COEP, que GitHub Pages n'envoie pas, le navigateur refuse la
mémoire partagée dont ONNX Runtime a besoin pour calculer sur plusieurs cœurs. Le service worker les ajoute aux réponses qu'il sert
(page, modules, modèle, icônes ; pas aux réponses opaques des polices). COEP `credentialless` plutôt que `require-corp` : les
polices de Google se chargent sans en-tête CORP. La première ouverture (page pas encore servie par le service worker) reste sur un
cœur. Photo du 13/12 : calcul 4,0 s → 1,1 s, bouton → réponse 4,3 s → 1,5 s, 15 détections identiques au dix-millième, mêmes
propositions (3 oubliés, 5 douteux, 1 à recentrer dans mon essai, où « Coups » n'était pas rempli ; le test d'intégration v53, à 15 coups, donne 4 douteux).
Détection et score inchangés : banc identique à la v57. Ce qui reste à vérifier sur le S21 : la ligne « Écran : » de l'Historique
doit finir par « second avis sur 4 cœurs », et le temps d'un second avis (5,3 s mesurés sur un cœur le 27/12).

Points de l'audit du 22/12 : C1 et M1 à M3 corrigés en v37, M5 (brouillon) en v44, F1 (calage raté dans un lot) en v36. M4 tient
toujours : deux onglets de l'appli ouverts en même temps peuvent écraser les séances l'un de l'autre (aucune écoute de `storage`).

## v60 (28/12/2026) : audit de sécurité, question avant de restaurer la sauvegarde d'un autre tireur

Audit de sécurité de la v59 demandé par l'utilisateur le 28/12, fait à la main (lecture du code et essais dans Chromium ; l'outil
Claude Security n'a pas pu tourner dans la session cloud). Une sauvegarde piégée dans tous ses champs texte, restaurée puis importée
comme autre tireur sous un nom piégé, n'a lancé aucun code, avant comme après rechargement. Rapport PDF : texte échappé (`pdfTexte`).
`outils/partage.cjs` : date AAAA-MM-JJ obligatoire, rien n'est écrit hors du dossier de sortie. Dépôt : ni clé ni mot de passe, aucune
des 78 images (historique compris) ne porte de position GPS. Petits points laissés tels quels : pas de taille maximale pour un `.json`
importé, polices chez Google, pas de `package-lock.json` pour le banc, pas de règle CSP.

Seul point corrigé, choisi par l'utilisateur : « Restaurer » range le premier tireur d'une sauvegarde au nom du propriétaire du
téléphone. Avec la sauvegarde d'un camarade, ses armes et ses séances entraient à son nom. Une question le dit maintenant avant
tout changement (nom différent, casse et espaces ignorés) ; « Annuler » ne change rien. La relecture du changement a trouvé deux
contournements, corrigés avant la livraison : une entrée vide placée devant le vrai tireur sautait la question, et un nom avec des
sauts de ligne pouvait réécrire le texte de la question pour faire toucher « OK ». Le contrôle par un autre fil a demandé de ne pas
questionner sa propre sauvegarde sur un téléphone neuf (tireur « Moi ») : pas de question si le téléphone s'appelle « Moi » sans
aucune séance, ni si la sauvegarde contient une de ses séances déjà présentes (seconde restauration). Une sauvegarde de camarade
restaurée sur un téléphone neuf passe donc sans question.

Demande de l'utilisateur le même jour : la durée du second avis s'affiche avec son résultat, « Second avis (1,2 s) : … », sans le
téléchargement ni la préparation du moteur et du modèle (la première version du contrôle comptait encore les 14 Mo du moteur). Détection et score inchangés : banc identique à la v59.

v61 (demande de l'utilisateur du 28/12) : la mention devient « © 2026 Pascal HARDY, tous droits réservés » (`LICENSE`,
`README.md`, bas de l'onglet Historique). Texte seul : détection et score inchangés.

## Banc : deuxième envoi d'un camarade (30/12/2026, sans changement de l'appli)

Fichier « Partager cette séance » (v61) reçu d'un camarade de l'utilisateur, déballé par `outils/partage.cjs` : séance du 24/10,
**.38 Special** 158 gr TC à 25 m (le fichier dit « 9 mm Luger », le calibre choisi dans l'appli, qui n'a pas de .38 Special ; précisé par l'utilisateur le 30/12), une main debout, cible C50 à 10 noir sur un mur clair (trous bruns ou gris), 6 photos d'environ 2600 px de la
même cible, 10 + 5 + 5 + 5 + 10 + 10 coups. Photos sans GPS ni nom (EXIF réduit à l'espace couleur et aux dimensions), ne montrant
que la cible ; publiées avec l'accord du tireur, transmis par l'utilisateur le 30/12.

- Le tireur a laissé « Coups » à 0 sur les photos 2 à 5 : le banc rejoue avec le nombre de coups de chaque série de sa vérité.
  Avec ses réglages, la v61 donnait 362 points (pas de coup estimé, série 5 à 9 coups).
- Positions corrigées par le tireur. Les 3 coups que la v61 manque ont été vérifiés photo à photo : vrais. Série 4 (−40,6 ; 0,5),
  trou collé au « 9 » de gauche ; série 6 (−36,1 ; 6,4), sur ce même « 9 » et fondu dans deux anciens trous ; série 6
  (−28,3 ; −19,7), collé à un ancien trou.
- Rejeu v61 (Chromium de bureau) : calage sur les trois anneaux, 4,6 à 5,3 px/mm, rotations de 0,5 à 0,8°, aucun quart de tour ;
  42 sur 45, 3 en trop, 380 points pour 381. Les 3 en trop sont des coups estimés (pointillé) posés sur d'anciens trous de la
  série 3 et de la série 5. Comparés à la photo d'avant, ces trous gardent leur taille et leur forme ; seul un halo de fibres
  claires apparaît autour, comme autour de tous les anciens trous (vérifié à l'œil, l'utilisateur les avait pris pour des
  impacts). Hypothèse : ce halo augmente la surface « gagnée » d'une photo à l'autre et attire les coups estimés.
- Second avis (rejeu hors banc) : retrouve le trou de la série 4 (confiance 0,92), ne voit pas les deux de la série 6, juge
  douteux un des coups en trop, une fausse alerte en série 3 entre deux trous.
- Calibre : ogive .357 = 9,07 mm contre 9,0 ; aucun des 45 coups ne change de points (le bord le plus proche d'un cordon est à
  0,38 mm, l'écart de rayon à 0,035 mm). La vérité porte 9,07 mm, le rejeu se fait avec « 9 mm Luger » comme sur le téléphone.
- Tableau « Fiabilité mesurée sur tes cibles » (`index.html`) inchangé, comme pour le 15/12.

## v62 (30/12/2026) : calibre .38 Special

Demandé par l'utilisateur après l'ajout au banc de la séance du 24/10 d'un camarade, tirée au .38 Special mais saisie
« 9 mm Luger » faute de choix. Ajout d'une ligne « .38 Special · 9,1 mm » (valeur `9.07`, ogive .357 in) dans la liste des calibres,
juste sous le 9 mm. Rien d'autre ne change : le 9 mm garde sa valeur `9.0`, les séances enregistrées gardent leur calibre,
le format du stockage est inchangé. Un test unitaire vérifie que chaque calibre a une valeur et un nom uniques (le nom est gardé
dans la séance et sert à retrouver l'arme lors d'un « Importer un tireur »).

Mesures : banc identique à la v61 ligne pour ligne. Puis, sur accord de l'utilisateur (30/12), la séance du 24/10 est jouée
au banc en .38 Special (`cal: "9.07"`, `tests/attendu-2026-10-24.json` réécrit) : mêmes 42 coups sur 45 et 3 en trop ; 381 points
au lieu de 380 (vérité : 381). Série 6 : le trou collé à un ancien (−28,3 ; −19,7) est retrouvé à 1,1 mm, deux trous voisins du bas
(−2,1 ; −72,3) et (1 ; −77,2) sont fondus en un, posé à 0,5 mm du premier. Les 39 autres coups bougent de 0,1 mm au plus.

## Séances du 30/12/2026 au banc (sans changement de l'appli)

Une même soirée à 15 m, 9 mm, fond bleu : P320 X-Carry (photos de 19 h 14 à 19 h 20) puis P320 X-Five (19 h 24 à 19 h 31), chacun
sur sa cible, 4 photos de 5 coups. Photos du S21 remises droites (elles portaient l'orientation « tournée de 90° »), réenregistrées
sans métadonnées (JPEG 95). Vérité : séances `l1798656575721` et `l1798663109151` de la sauvegarde du 31/12, chaque position
contrôlée sur la dernière photo (20 trous visibles sur chaque cible, un cercle sur chacun).

Rejeu v62 dans Chromium : calage 50/75/100 sur les 8 photos. X-Carry 19 sur 20, 1 en trop : le coup de la série 4 posé dans la grande
déchirure du haut du 10 est placé à 3,1 mm de la position notée (17,9 ; 25,3 contre 18,6 ; 22,3) ; l'utilisateur a fixé ce coup à 10,
l'appli le compte 9 (180 points pour 181). Dans une déchirure, aucune des deux positions ne se vérifie sur la photo. X-Five 19 sur 20,
1 en trop : le trou de la série 3 collé au « 9 » de gauche (−42,9 ; 2,3) est manqué (limite connue) et l'appli découpe à sa place un
ancien trou à droite du 10 (27,6 ; 4,2, en pointillé) ; 175 points pour 174.

Second avis (même rejeu) : il ne retrouve pas le trou collé au « 9 ». Une seule proposition utile (le trou découpé à tort du X-Five,
« douteux »). Quatre vrais coups marqués douteux, et trois « peut-être oubliés » posés sur d'anciens trous des séries précédentes,
à plus de 3 mm de la position retenue pour eux (déchirures et trous allongés) : y répondre oui ajouterait un faux coup.

## v63 (31/12/2026) : une photo à la fin

Demande de l'utilisateur après l'essai d'Impact Pro AI : une seule photo en fin de tir, résultat rapide, sans photos intermédiaires.
Mesure avant le code (v62, Chromium, dernière photo de 10 séances papier du banc passée seule, 210 coups ; positions ramenées dans le
repère de la vérité par le calage de la séance jouée en séries, appariement à 3 mm ; réponses au second avis supposées justes). Cibles
jamais vues du modèle YOLOX : 24/10, 20/11, 11/12, 13/12, 24/12, 30/12 X-Carry et X-Five (145 coups).

| Photo seule, cibles jamais vues | Justes | En trop | Vrai total dans la fourchette |
|---|---|---|---|
| Avec « Coups », sans réponse | 124 | 9 | 7 sur 7 |
| Avec « Coups », réponses justes (20 questions) | 133 | 2 | 7 sur 7 |
| Sans « Coups », sans réponse | 120 | 16 | 0 sur 7 |
| Sans « Coups », réponses justes (30 questions) | 134 | 6 | 1 sur 7 |
| Par séries (banc) | 133 | 10 | |

Sans le nombre de coups, 12 coups sur 145 ne sont vus ni par l'appli ni par le modèle, et le nombre sert aussi de garde-fou (20/11 et
13/12 : 19 trous sans, 15 avec). Choix de l'utilisateur : garder « Coups », prérempli, et garder la saisie par séries. Cibles vues à
l'entraînement (11/10, 15/12, 23/10 en validation) : avec « Coups » 54 justes et 6 en trop, puis 62 et 3 après réponses. Durée dans
Chromium de bureau : détection 0,5 s par photo (0,9 au plus) ; second avis 4,5 s sur un cœur ; sur le S21, 2 à 2,8 s d'après
l'utilisateur pour le second avis, détection non mesurée.

Code : `src/photo-unique.js`, interrupteur en haut de l'onglet Analyse, clé `c50_mode`. Aucun calcul changé, banc identique à la v62.
Recontrôle du 31/12 : un « Coups » repris d'une séance enregistrée compte ses trous enregistrés (20 coups annoncés et 17 trouvés
donnent 17, et la cible suivante aurait affiché « 17 sur 17 » sans fourchette). Ce nombre se confirme donc une fois avant la photo,
par un toucher sur le nombre ou par − / + ; le nombre repris de la dernière cible en photo unique, lui, passe sans confirmation.

## Pistes d'évolution

L'utilisateur a dit avoir des idées d'évolution sans les avoir encore détaillées : demande-les lui avant de
proposer les tiennes. Ce qui a été évoqué ou qui découle des limites :

- Tester le .300 Win Mag (100 et 200 m), le .300 BLK subsonique (trous ovales possibles) et la C50 à 10 noir.
- Cibles vierges des deux modèles, promises par l'utilisateur : test « zéro impact » et calage du modèle à 10 noir.
- Enrichir le banc d'essai à chaque séance réelle : photos + sauvegarde `.json` (vérité terrain), puis régler la détection
  des trous sur fond sombre sur l'ensemble des séances.
- Découper `index.html` en modules, une fois les tests en place, sans changer le déploiement.
- Carte cumulée des coups écartés sur toutes les séances, pour repérer une faute récurrente.
- Synchronisation de l'historique entre téléphone et PC, aujourd'hui remplacée par l'export `.json`.
- Détection des trous refermés (balles superposées), en s'appuyant sur la longueur de la zone abîmée.

## Points d'attention

- La carte « direction du coup écarté → faute » est une grille d'enseignement du tir au pistolet,
  pas une vérité. Elle est inversée pour un gaucher et ne s'applique pas à la carabine.
- Les fichiers produits par PWABuilder (keystore, `.apk`, `.aab`) ne doivent jamais entrer dans le
  dépôt. L'utilisateur a abandonné l'APK au profit de l'installation depuis Chrome.
- L'utilisateur n'a pas donné la valeur d'un clic de ses organes de visée : ne suppose aucune valeur par défaut.
