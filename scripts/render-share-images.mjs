// Renders the link preview images in public/share/. Run by hand after changing the design:
//   node scripts/render-share-images.mjs
// Needs Playwright with Chromium, which is not a project dependency.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../", import.meta.url);
const logo = `data:image/png;base64,${readFileSync(new URL("app/icon.png", root)).toString("base64")}`;
const out = new URL("public/share/", root);

// No job counts here: apps cache these images, so a number would go stale.
const IMAGES = [
  { file: "internships.jpg", lines: ["Internships,", "verified hourly"] },
  { file: "early-career.jpg", lines: ["Early-career jobs,", "verified hourly"] },
  { file: "default.jpg", lines: ["Internships and", "early-career jobs,", "verified hourly"] },
];

const html = (lines) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;position:relative;overflow:hidden;background:radial-gradient(circle at 82% 45%,#3a2c55 0,transparent 560px),#17181d;color:#f4f3f7;font-family:Arial,"Liberation Sans",sans-serif}
canvas{position:absolute;inset:0}
.rocket{position:absolute;right:20px;top:58px;width:500px;height:500px;background:#b08bff;-webkit-mask:url(${logo}) center/contain no-repeat;mask:url(${logo}) center/contain no-repeat}
.copy{position:absolute;left:72px;top:64px;bottom:64px;display:flex;flex-direction:column;justify-content:space-between}
.name{font-size:44px;font-weight:700;letter-spacing:-.03em}
h1{font-size:${lines.length > 2 ? 80 : 86}px;line-height:1.04;letter-spacing:-.04em;white-space:nowrap}
p{font-size:34px;line-height:1.35;color:#c9c8d3}
</style><canvas width="1200" height="630"></canvas><div class="rocket"></div>
<div class="copy"><div class="name">empluzzed</div><h1>${lines.join("<br>")}</h1><p>Free, with no sign-up.<br>Apply on the employer’s site.</p></div>
<script>{
// The site's gravity dot field, pulled toward the rocket.
const c=document.querySelector("canvas").getContext("2d"),cx=940,cy=300,r=300;
for(let px=14;px<1200;px+=28)for(let py=14;py<630;py+=28){
  const dx=cx-px,dy=cy-py,g=Math.exp(-(dx*dx+dy*dy)/(r*r));
  c.fillStyle="rgba(176,139,255,"+(.16+.4*g)+")";
  c.beginPath();c.arc(px+dx*.3*g,py+dy*.3*g,1.3+g,0,7);c.fill();
}
}</script>`;

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const { file, lines } of IMAGES) {
  await page.setContent(html(lines), { waitUntil: "load" });
  await page.screenshot({ path: fileURLToPath(new URL(file, out)), type: "jpeg", quality: 92 });
}
await browser.close();
