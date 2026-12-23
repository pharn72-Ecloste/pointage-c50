// @ts-check
// v42 (lot 3) : lecture vérifiée du stockage du téléphone et des sauvegardes. Règle : ce que l'appli a écrit ressort identique,
// ce qui est illisible est mis de côté sans jamais être perdu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armeLue, clicLu, reglagesLus, seancesLues, tireursLus } from "../../src/donnees.js";

const seanceAppli = { id: "l1797536028628", date: "2026-12-13", arme: "P320 X-Carry", mun: "9 mm 124 gr", pos: "Debout", calibre: "9.0|9mm",
  caliberMm: 9, distanceM: 15, v0: null, series: 3, createdAt: 1797536028628, v: 1, note: "", clickVal: 0.1, clickUnit: "mrad",
  shots: [[1.2, -3.4, 0], [10.5, 22.1, 1, 9], [-40, 7, 2]] };

test("séances écrites par l'appli : relues à l'identique, rien de mis de côté", () => {
  const v = [structuredClone(seanceAppli), {...structuredClone(seanceAppli), id: "l2", tireur: "Paul"}];
  const r = seancesLues({etat: "ok", v: structuredClone(v)});
  assert.deepEqual(r.seances, v);
  assert.deepEqual(r.abimees, []);
});

test("séance abîmée : mise de côté telle quelle, les autres restent lisibles", () => {
  const r = seancesLues({etat: "ok", v: [structuredClone(seanceAppli), {bad: 1}, "texte", {date: "2026-12-01"}]});
  assert.equal(r.seances.length, 1);
  assert.deepEqual(r.abimees, [{bad: 1}, "texte", {date: "2026-12-01"}]);
});

test("texte JSON cassé : gardé entier, jamais remplacé par une liste vide", () => {
  const brut = '[{"id":"l1","date":"2026-12-13","shots":[[1,2,0]]},{"id":"l2"';
  assert.deepEqual(seancesLues({etat: "casse", brut}), {seances: [], abimees: [brut]});
});

test("valeur qui n'est pas une liste : gardée ; clé absente ou stockage inaccessible : rien", () => {
  assert.deepEqual(seancesLues({etat: "ok", v: {x: 1}}), {seances: [], abimees: [{x: 1}]});
  assert.deepEqual(seancesLues({etat: "absent"}), {seances: [], abimees: []});
  assert.deepEqual(seancesLues({etat: "inaccessible"}), {seances: [], abimees: []});
});

test("séance sans identifiant : en reçoit un, stable d'une lecture à l'autre", () => {
  const s = structuredClone(seanceAppli); delete /** @type {Record<string, unknown>} */ (s).id;
  const a = seancesLues({etat: "ok", v: [s]}).seances[0].id, b = seancesLues({etat: "ok", v: [structuredClone(s)]}).seances[0].id;
  assert.equal(a, "x0-1797536028628"); assert.equal(a, b);
});

test("valeur d'un clic : nombre, ou texte avec point ou virgule ; sinon null", () => {
  assert.equal(clicLu(0.1), 0.1); assert.equal(clicLu("0.1"), 0.1); assert.equal(clicLu(" 0,25 "), 0.25);
  for (const v of [0, -1, 101, "", "abc", null, undefined, NaN, {}]) assert.equal(clicLu(v), null, String(v));
});

test("arme d'une sauvegarde : clic écrit en texte repris, unité inconnue ramenée à mrad", () => {
  assert.deepEqual(armeLue({arme: "P320", cal: "9.0", dist: 25, click: "0.1", unit: "MOA?"}),
    {arme: "P320", cal: "9.0", dist: 25, click: 0.1, unit: "mrad"});
  assert.deepEqual(armeLue({arme: "Bergara", cal: "7.82", dist: 100, click: 0.25, unit: "moa"}),
    {arme: "Bergara", cal: "7.82", dist: 100, click: 0.25, unit: "moa"});
  assert.equal(armeLue({cal: "9.0"}), null); assert.equal(armeLue({arme: "  "}), null); assert.equal(armeLue("P320"), null);
});

test("arme du stockage d'avant la v16 : clic et unité restent absents (reprise des anciens réglages)", () => {
  assert.deepEqual(armeLue({arme: "P320", cal: "9.0", dist: 25}, true), {arme: "P320", cal: "9.0", dist: 25});
});

test("tireurs du stockage : écrits par l'appli, relus à l'identique", () => {
  const v = [{nom: "Théo", armes: [{arme: "P320 X-Five Legion", cal: "9.0", dist: 25, click: 0.1, unit: "mrad"}, {arme: "DDM4", cal: "7.82|blk", dist: 50, click: null, unit: "moa"}]},
    {nom: "Paul", armes: []}];
  assert.deepEqual(tireursLus(structuredClone(v), true), v);
});

test("un tireur mal formé ne fait plus perdre les autres", () => {
  const r = tireursLus([{nom: "Théo", armes: [{arme: "P320", cal: "9.0", dist: 25}, {cal: "x"}]}, {armes: []}, null, {nom: "Paul"}], true);
  assert.deepEqual(r, [{nom: "Théo", armes: [{arme: "P320", cal: "9.0", dist: 25}]}, {nom: "Paul", armes: []}]);
  assert.deepEqual(tireursLus("Théo"), []);
});

test("réglages : textes et nombres gardés, le reste ignoré, textes coupés à 200 caractères", () => {
  const r = reglagesLus({arme: "P320", dist: 25, cal: {x: 1}, click: "0.1", mun: "x".repeat(300), autre: "y"});
  assert.deepEqual(r, {arme: "P320", dist: 25, click: "0.1", mun: "x".repeat(200)});
  assert.deepEqual(reglagesLus(null), {}); assert.deepEqual(reglagesLus("texte"), {});
});

test("stockage : aucun texte tronqué, même une note de plusieurs milliers de caractères (contrôle v42)", () => {
  const s = {...structuredClone(seanceAppli), note: "n".repeat(5000), arme: "a".repeat(300), mun: "m".repeat(250), pos: "p".repeat(201)};
  assert.deepEqual(seancesLues({etat: "ok", v: [structuredClone(s)]}).seances[0], s);
});

test("fichier importé : la note est gardée jusqu'à 10 000 caractères, les autres textes à 200", async () => {
  const { nettoieSeance } = await import("../../src/donnees.js");
  const r = nettoieSeance({...structuredClone(seanceAppli), note: "n".repeat(5000)});
  assert.equal(r?.note?.length, 5000);
  assert.equal(nettoieSeance({...structuredClone(seanceAppli), note: "n".repeat(20000)})?.note?.length, 10000);
});
