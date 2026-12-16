import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pairs = [
  ["assets/pointer", "desktop/renderer/vendor/pointer"],
  ["assets/brand", "desktop/renderer/vendor/brand"],
];

for (const [from, to] of pairs) {
  const source = path.join(root, from);
  const target = path.join(root, to);
  fs.mkdirSync(target, { recursive: true });
  for (const name of fs.readdirSync(source)) {
    const src = path.join(source, name);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(target, name));
  }
}
