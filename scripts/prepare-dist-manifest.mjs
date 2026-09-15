// Builds dist/package.json for publishing: main/types point at the compiled
// output (./index.js, ./index.d.ts), unlike the workspace package.json, whose
// main/types point at ./index.ts so Next's transpilePackages can compile the
// source directly for in-monorepo apps. Publishing from dist/ (npm publish
// ./dist) keeps that workspace manifest untouched.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const pkgDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));

const distPkg = {
	name: pkg.name,
	version: pkg.version,
	description: pkg.description,
	main: "./index.js",
	types: "./index.d.ts",
	publishConfig: { registry: "https://npm.pkg.github.com" },
};
if (pkg.dependencies) distPkg.dependencies = pkg.dependencies;

writeFileSync(path.join(pkgDir, "dist", "package.json"), JSON.stringify(distPkg, null, "\t") + "\n");
copyFileSync(path.join(pkgDir, "README.md"), path.join(pkgDir, "dist", "README.md"));

console.log(`Wrote ${pkg.name}@${pkg.version} dist manifest.`);
