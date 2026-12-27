import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const outputDirectory = path.resolve("dist/client");
const nestedProjectDirectory = path.join(outputDirectory, "bitcoin-history");
const nestedAssets = path.join(nestedProjectDirectory, "_next");
const publishedAssets = path.join(outputDirectory, "_next");

try {
  await access(nestedAssets, constants.R_OK);
} catch {
  throw new Error(
    `Expected GitHub Pages assets at ${nestedAssets}, but the directory was not generated.`,
  );
}

// Vinext mirrors assetPrefix into the output tree. GitHub project Pages already
// mounts the artifact at /bitcoin-history, so leaving that directory in place
// would publish every stylesheet and script one project segment too deep.
await rm(publishedAssets, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await rename(nestedAssets, publishedAssets);
await rm(nestedProjectDirectory, { recursive: true, force: true });

// The static export skips metadata routes, so ask the built site for its own sitemap
// (app/sitemap.ts). Crawlers read robots.txt only from the root of a domain, so the one for
// this project path is not published.
const { default: site } = await import(pathToFileURL(path.resolve("dist/server/index.js")).href);
const sitemap = await site.fetch(new Request("http://localhost/sitemap.xml"), {
  ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
}, { waitUntil() {}, passThroughOnException() {} });
const sitemapXml = await sitemap.text();
if (sitemap.status !== 200 || !sitemapXml.includes("<urlset")) {
  throw new Error(`Expected a sitemap from the built site, but got status ${sitemap.status}.`);
}
await writeFile(path.join(outputDirectory, "sitemap.xml"), sitemapXml);

console.log("Prepared GitHub Pages assets at dist/client/_next, and sitemap.xml.");
