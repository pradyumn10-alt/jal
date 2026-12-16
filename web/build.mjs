import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "web", "dist");

function copyDir(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const name of fs.readdirSync(source)) {
    const from = path.join(source, name);
    const to = path.join(target, name);
    if (fs.statSync(from).isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

fs.rmSync(dist, { recursive: true, force: true });
copyDir(path.join(root, "web", "src"), dist);
copyDir(path.join(root, "assets", "pointer"), path.join(dist, "pointer"));
copyDir(path.join(root, "assets", "brand"), path.join(dist, "brand"));
copyDir(path.join(root, "assets", "explainer"), path.join(dist, "explainer"));
copyDir(path.join(root, "web", "public"), dist);
console.log("web/dist");
