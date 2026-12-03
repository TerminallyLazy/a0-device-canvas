import { execFileSync } from "node:child_process";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const revision = "23edd5bf83519a18e85277abc618d79e07447513";
const checkout = resolve(process.env.T3CODE_SOURCE || "../t3code");
const head = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== revision) throw new Error(`The viewer requires T3 Code at ${revision}.`);

const modules = fileURLToPath(new URL("node_modules/", import.meta.url));
const output = fileURLToPath(new URL("../webui/vendor/", import.meta.url));
await build({
  stdin: {
    contents: [
      'export {createPhoneViewer} from "./phoneViewer";',
      'export {createPhoneInteraction, phoneWheelNavigation} from "./phoneInteraction";',
      'export {resolveDeviceShape} from "./shapeProfile";',
    ].join("\n"),
    resolveDir: join(checkout, "packages/client-runtime/src/device"),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  target: "es2022",
  nodePaths: [modules],
  minify: true,
  legalComments: "eof",
  outfile: join(output, "phone.js"),
});

const icons = [
  "house", "chevron-left", "square", "rotate-ccw", "moon", "type", "sliders-horizontal",
  "camera", "ellipsis", "box", "smartphone", "maximize", "panel-right-open",
  "picture-in-picture-2", "grip-horizontal", "x",
];
const symbols = await Promise.all(icons.map(async (name) => {
  const svg = await readFile(join(modules, "lucide-static/icons", `${name}.svg`), "utf8");
  const body = svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.indexOf("</svg>"));
  return `<symbol id="${name}" viewBox="0 0 24 24">${body}</symbol>`;
}));
await writeFile(join(output, "rail.svg"), `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join("\n")}</svg>\n`);
await copyFile(join(modules, "lucide-static/LICENSE"), join(output, "LICENSE-lucide"));
await copyFile(join(modules, "three/LICENSE"), join(output, "LICENSE-three"));
