// Render the editable scenes with cached static holds and pipe JPEGs into FFmpeg.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { once } = require("node:events");
const puppeteer = require("puppeteer-core");

const timeline = JSON.parse(fs.readFileSync("timeline.json"));
const fps = 24;
const selectedChapter = process.argv[3];
if (selectedChapter && !timeline.some((item) => item.chapter === selectedChapter)) {
  throw new Error(`Unknown chapter: ${selectedChapter}`);
}
const overlays = Array.from({ length: 5 }, () => '<div class="slice"></div>').join("");
const colors = ["#eee", "#aaa", "#101010", "#777", "#eee"];
const slices = [
  [7, 7], [23, 2.5], [42, 14], [66, 4], [84, 10],
].map(([top, height], i) => `.slice:nth-child(${i+1}){top:${top}%;height:${height}%;background:${colors[i]}}`).join("");
const wrap = (chapter) => {
  const body = fs.readFileSync(`compositions/${chapter}.html`, "utf8").trim()
    .replace(/^<template>/, "").replace(/<\/template>$/, "");
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <style>@font-face{font-family:Departure;src:url('/assets/DepartureMono-Regular.woff2')}
  *{box-sizing:border-box}html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#060606}
  #glitch{position:absolute;inset:0;z-index:20;overflow:hidden;pointer-events:none}
  .slice{position:absolute;left:-8%;width:116%;opacity:0;transform-origin:left center}
  ${slices}</style><script src="/assets/gsap.min.js"></script>
  <body>${body}<div id="glitch">${overlays}</div></body></html>`;
};
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname.slice(1));
  if (timeline.some((item) => item.chapter === name)) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(wrap(name));
  }
  if (/^assets\/[a-zA-Z0-9._-]+$/.test(name) && fs.existsSync(name)) {
    const types = { ".svg": "image/svg+xml", ".js": "application/javascript", ".woff2": "font/woff2" };
    res.writeHead(200, { "Content-Type": types[path.extname(name)] || "application/octet-stream" });
    return fs.createReadStream(name).pipe(res);
  }
  res.writeHead(404).end();
});
async function main() {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await puppeteer.launch({
    executablePath: process.env.KUJO_DEMO_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--disable-background-networking", "--disable-extensions", "--disable-crash-reporter"],
  });
  const picture = (() => {
    const child = spawn("ffmpeg", [
      "-nostdin", "-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps),
      "-vcodec", "mjpeg", "-i", "-", "-an", "-c:v", "libx264", "-threads", "4",
      "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      process.argv[2] || "picture.mp4",
    ], { stdio: ["pipe", "inherit", "inherit"] });
    return { child, closed: once(child, "exit") };
  })();

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    page.on("pageerror", (error) => process.stderr.write(error.message + "\n"));
    for (const [index, scene] of timeline.entries()) {
      if (selectedChapter && selectedChapter !== scene.chapter) continue;
      await page.goto(`http://127.0.0.1:${server.address().port}/${scene.chapter}`, { waitUntil: "load" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, (image) => image.decode()));
      });
      const start = Math.round(scene.start * fps);
      const end = Math.round((scene.start + scene.duration) * fps);
      const motion = await page.evaluate((id) => window.__timelines[id].totalDuration(), scene.chapter);
      let frame;
      let key;
      for (let i = start; i < end; i += 1) {
        const t = (i - start) / fps;
        const edge = index > 0 && t < .33 ? t + .25 : index < timeline.length - 1 && i >= end - 6 ? (i - end) / fps + .25 : -1;
        const phase = Math.min(motion, Math.floor((i-start)/2)*2/fps);
        const nextKey = `${phase}:${edge}`;
        if (nextKey !== key) {
          await page.evaluate(({ id, phase, edge }) => {
            window.__timelines[id].totalTime(phase, false);
            for (const [j, band] of Array.from(document.querySelectorAll(".slice")).entries()) {
              const point = edge - j * .025;
              const opacity = edge < 0 || point < .02 || point > .39
                ? 0 : Math.min(.64, (.39 - point) * 5);
              band.style.opacity = opacity;
              band.style.transform = `translateX(${point < .17 ? 118 : -90 + point * 110}px) scaleX(${point < .09 ? .6 : 1})`;
            }
          }, { id: scene.chapter, phase, edge });
          frame = await page.screenshot({ type: "jpeg", quality: 91 });
          key = nextKey;
        }
        if (!picture.child.stdin.write(frame)) {
          await Promise.race([
            once(picture.child.stdin, "drain"),
            picture.closed.then(([code]) => { if (code) throw new Error(`FFmpeg returned ${code}`); }),
          ]);
        }
      }
      process.stdout.write(`${scene.chapter}\n`);
    }
    picture.child.stdin.end();
    const [result] = await picture.closed;
    if (result) throw new Error(`FFmpeg returned ${result}`);
  } finally {
    picture.child.stdin.end();
    await browser.close();
    server.close();
  }
}
main().catch((error) => { console.error(error); server.close(); process.exitCode = 1; });
