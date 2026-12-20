import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const file = "public/ui-credits.txt";
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const current = read(file);
const marker = "Additional frontend package notices";
const manual = current.split(marker)[0].trimEnd();
const sections = [manual, marker];

// Keep the adapted component credits and font notices above the marker.
// Tailwind is a build dependency whose CSS ships in the browser.
const { packages } = JSON.parse(read("package-lock.json"));
for (const [path, pkg] of Object.entries(packages)) {
  if (!path || (pkg.dev && path !== "node_modules/tailwindcss")) continue;
  const name = path.split("node_modules/").at(-1);
  const files = readdirSync(path)
    .filter((f) => /^(licen[cs]e|notice)(\.(md|txt))?$/i.test(f))
    .sort();
  if (!files.length) throw new Error("Review missing licence for " + name);
  const notices = files.map((f) => read(path + "/" + f).trim());
  if (
    name.startsWith("@fontsource-variable/") &&
    notices.every((text) => manual.includes(text))
  )
    continue;
  sections.push([name + " " + pkg.version, ...notices].join("\n\n"));
}

const expected = sections.join("\n\n") + "\n";
if (process.argv.includes("--write")) writeFileSync(file, expected);
else if (expected !== current) {
  throw new Error("Run npm run credits and review public/ui-credits.txt");
}
