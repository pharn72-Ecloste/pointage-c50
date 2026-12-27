# Modèle du second avis (v53)

Ce dossier n'est téléchargé par le téléphone qu'au premier toucher sur « Second avis ». Le service worker le garde ensuite
dans le cache `pointage-c50-modele-1`, qui survit aux mises à jour de l'appli.

| Fichier | Contenu | Licence |
|---|---|---|
| `yolox-c50.onnx` | YOLOX-S (Megvii), une classe « impact », entrée 1280 × 1280 (image collée en haut à gauche, fond gris 114, canaux B, V, R de 0 à 255), sortie décodée (1, N, 6). SHA-256 `68088c86787218711c5e03739e36b4a78783de6bbd6dade620fe2f2c0656a962`. | Apache 2.0 (`LICENCE-YOLOX-Apache-2.0.txt`) |
| `ort/` | ONNX Runtime Web 1.31.1 (Microsoft), version WebAssembly seule : `ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm`, sans modification. | MIT (`ort/LICENCE-onnxruntime-MIT.txt`) |

## Provenance

- Point de départ : les poids publics `yolox_s.pth` de Megvii (dépôt officiel YOLOX, Apache 2.0).
- Réentraîné le 27/12/2026 sur le PC de l'utilisateur, 300 époques, sur les photos du banc (séances du 11/10, 01/11, 06/11,
  15/11 photos 5 à 9, 15/12) et sur les photos envoyées par des camarades, avec leur accord. Validation : 23/10. Le fichier ne
  contient aucune photo, seulement les poids du réseau.
- Photos jamais vues à l'entraînement, gardées pour le test : 20/11, 11/12, 13/12, 24/12, et 5 photos difficiles hors banc.
- Seuil choisi sur la validation : 0,6 pour proposer un trou oublié ; 0,1 pour dire qu'un trou de l'appli est « vu ».

YOLOv8 (Ultralytics) a été écarté : sa licence AGPL-3.0 couvre aussi les poids entraînés, et la licence commerciale est payante.

## Changer de modèle

Remplacer `yolox-c50.onnx` par un modèle de même entrée et de même sortie, puis renommer `CACHE_MODELE` dans `sw.js`
(`pointage-c50-modele-2`), sinon les téléphones garderaient l'ancien. Refaire la mesure du second avis sur les photos de test
et relancer `npm test` (le test d'intégration v53 vérifie les propositions sur la photo du 13/12).
