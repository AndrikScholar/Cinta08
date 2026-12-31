// Ejecutar desde la raíz con Node y playwright-core. Usa Chrome, sin acceder al micrófono físico.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs");
const types = {
  js: "application/javascript",
  css: "text/css",
  html: "text/html",
  mp3: "audio/mpeg",
  png: "image/png",
  webmanifest: "application/manifest+json",
};
const server = http.createServer((req, res) => {
  const path = req.url === "/" ? "index.html" : req.url.slice(1);
  if (
    !/^(?:vendor\/)?[\w.-]+$/.test(path) ||
    !types[path.split(".").pop()] ||
    !fs.existsSync(path)
  ) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", types[path.split(".").pop()]);
  res.end(fs.readFileSync(path));
});
server.listen(0, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 920 },
      deviceScaleFactor: 1.5,
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.click("#demo");
    await page.waitForSelector("#export:enabled");
    if (process.env.CAPTURE)
      await page.screenshot({ path: "docs/estudio.png", fullPage: true });
    for (const format of ["MP3", "WAV"]) {
      await page.selectOption("#format", format);
      const [d] = await Promise.all([
        page.waitForEvent("download"),
        page.click("#export"),
      ]);
      assert.ok(fs.statSync(await d.path()).size > 15000);
      console.log(format, "ok");
    }
    for (const width of [320, 375, 430, 768, 1024]) {
      await page.setViewportSize({ width, height: 880 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "ancho " + width,
      );
      if (width === 375 && process.env.CAPTURE) {
        await page.click("summary");
        await page.screenshot({ path: "docs/movil.png", fullPage: true });
        await page.click("summary");
      }
    }
    for (const [amp, pattern] of [
      [0.4, "Toma con señal"],
      [0.008, "Ganancia aplicada"],
      [0, "Sin señal útil"],
      [-1, "Permite el micrófono"],
    ]) {
      await page.evaluate((amp) => {
        navigator.mediaDevices.getUserMedia = async () => {
          if (amp < 0) throw new DOMException("denied", "NotAllowedError");
          const ctx = new AudioContext(),
            osc = ctx.createOscillator(),
            volume = ctx.createGain(),
            dest = ctx.createMediaStreamDestination();
          volume.gain.value = amp;
          osc.connect(volume).connect(dest);
          osc.start();
          await ctx.resume();
          window.testStream = dest.stream;
          return dest.stream;
        };
      }, amp);
      const previous = await page.textContent("#name");
      await page.click("#record");
      if (amp >= 0) {
        await page.waitForSelector("#record[aria-pressed=true]");
        await page.waitForTimeout(1900);
        await page.click("#record");
      }
      await page.waitForFunction(
        (p) => document.querySelector("#micInfo").textContent.includes(p),
        pattern,
      );
      await page.waitForSelector("#export:enabled");
      assert.ok(await page.evaluate(() => !window.testStream.active));
      if (amp <= 0) assert.equal(await page.textContent("#name"), previous);
      console.log(await page.textContent("#micInfo"));
    }
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await page.click("#demo");
    await page.waitForSelector("#export:enabled");
    console.log("Offline OK");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.close();
  }
});
