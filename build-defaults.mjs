import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const publicPath = path.join(rootDir, "defaults.public.json");
const localPath = path.join(rootDir, "defaults.local.json");
const outputPath = path.join(rootDir, "defaults.js");

const publicDefaults = readJson(publicPath);
const localDefaults = fs.existsSync(localPath) ? readJson(localPath) : {};
const mergedDefaults = {
  ...publicDefaults,
  ...localDefaults
};

const fileContents =
  "const DEFAULT_SETTINGS = " +
  JSON.stringify(mergedDefaults, null, 2) +
  ";\n";

fs.writeFileSync(outputPath, fileContents, "utf8");
console.log(`Wrote ${path.basename(outputPath)}`);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}
