import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AREAS } from "./areas.ts";

test("as áreas do site são as mesmas de config/tecnocracia.yaml, na mesma ordem", () => {
  const yaml = readFileSync(new URL("../../../config/tecnocracia.yaml", import.meta.url), "utf8");
  const bloco = yaml.split(/^areas:\s*$/m)[1].split(/^\S/m)[0];
  const doYaml = [...bloco.matchAll(/^ {2}(\w+): (.+)$/gm)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(doYaml, AREAS);
  // toda área citada num tema existe na lista
  const ids = new Set(AREAS.map(([id]) => id));
  const temas = yaml.split(/^temas:\s*$/m)[1];
  for (const m of temas.matchAll(/\[([^\]]*)\]/g))
    for (const a of m[1].split(",").map((x) => x.trim()).filter(Boolean)) assert.ok(ids.has(a), a);
});
