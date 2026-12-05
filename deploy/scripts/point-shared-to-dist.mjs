#!/usr/bin/env node
/**
 * Rewrites @h4ck/shared package.json so Node can load the compiled
 * JavaScript under dist/ (local development keeps the TypeScript entry).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const packagePath = join(root, "packages/shared/package.json");
const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));

packageJson.main = "./dist/index.js";
packageJson.types = "./dist/index.d.ts";
packageJson.exports = {
  ".": "./dist/index.js",
};

writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
console.log("Pointed @h4ck/shared package entry to dist/");
