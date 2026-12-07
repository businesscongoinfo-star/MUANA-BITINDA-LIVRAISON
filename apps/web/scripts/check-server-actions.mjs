#!/usr/bin/env node
/**
 * Garde-fou : un fichier `"use server"` ne peut exporter que des fonctions
 * asynchrones.
 *
 * Next.js refuse le module à l'exécution (« A "use server" file can only export
 * async functions, found object »). En production, cela se traduit par l'écran
 * générique « Cette page n'a pas pu être chargée » — sans indiquer la vraie
 * cause, et la page Newsletter est tombée ainsi.
 *
 * Ce contrôle lit les sources (pas besoin de compiler) et sort en erreur si un
 * fichier `"use server"` exporte une valeur, une constante ou une fonction
 * synchrone. Les valeurs initiales des formulaires vivent donc dans un module
 * séparé (par exemple `@/lib/action-state`).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const SRC = process.argv[2] ?? "src";

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

/** Vrai quand le fichier commence par la directive `"use server"`. */
function isServerFile(source) {
  const head = source.slice(0, 200).replace(/^\/\*[\s\S]*?\*\//, "").trimStart();
  return /^(["'])use server\1\s*;?/.test(head);
}

const problems = [];

for (const file of await walk(SRC)) {
  const source = await readFile(file, "utf8");
  if (!isServerFile(source)) continue;

  for (const match of source.matchAll(/^export\s+((?:const|let|var)\s+\w+|function\s+\w+|class\s+\w+)/gm)) {
    const declaration = match[1];
    const asyncFn = /^function\s/.test(declaration)
      ? source.slice(match.index).slice(0, 200).match(/^export\s+async\s+function/)
      : null;
    if (!asyncFn) {
      problems.push(
        `${file}: export non autorisé dans un fichier "use server" → ${declaration}. ` +
          `Déplacez cette valeur dans un module séparé et n'exportez que des fonctions async.`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error("\n✖ Exports invalides dans des fichiers \"use server\" :\n");
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error(
    "\nCes exports font planter la page à l'exécution (écran d'erreur générique en production).\n",
  );
  process.exit(1);
}

console.log('✔ Fichiers "use server" : seuls des exports valides.');
