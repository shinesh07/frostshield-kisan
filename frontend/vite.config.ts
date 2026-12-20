import { defineConfig, type Connect } from "vite";
import tailwindcss from "@tailwindcss/vite";

const folders = ["/forecast", "/advisories", "/guide"];
// Match directory hosts when a copied URL has lost its final slash.
const directoryIndex: Connect.NextHandleFunction = (req, _res, next) => {
  if (req.url) {
    const path = req.url.split("?")[0];
    if (folders.includes(path))
      req.url = path + "/" + req.url.slice(path.length);
  }
  next();
};

export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: "field-directory-index",
      configureServer(server) {
        server.middlewares.use(directoryIndex);
      },
      configurePreviewServer(server) {
        server.middlewares.use(directoryIndex);
      },
    },
  ],
  appType: "mpa",
  build: {
    rollupOptions: {
      input: [
        "index.html",
        ...folders.map((folder) => folder.slice(1) + "/index.html"),
      ],
    },
  },
});
