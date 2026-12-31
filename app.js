"use strict";
const $ = (id) => document.getElementById(id),
  ui = $("status"),
  wave = $("wave"),
  g = wave.getContext("2d");
let ac,
  original,
  mono,
  wet,
  playing = null,
  start = 0,
  offset = 0,
  processed = true,
  prefix = 0,
  filename = "",
  job = 0,
  loading = false,
  encoding = false,
  worker,
  revision = 0,
  peaks = [],
  timer;
// Ajustes de cada circuito: filtros, desgaste, ruido, cuantización y señal inicial.
const presets = {
  "Grabadora clásica": [300, 3400, 0, 0, false, true],
  "Radio AM": [180, 2750, 34, 37, false, false],
  VHS: [110, 3700, 53, 23, false, false],
  "Walkie-talkie": [470, 2250, 29, 45, true, false],
  "Teléfono antiguo": [410, 2950, 12, 14, false, false],
  "Casete gastado": [120, 3550, 83, 39, false, false],
  "Arcade 8 bits": [140, 3100, 8, 0, true, false],
};
for (const label of Object.keys(presets))
  $("preset").add(new Option(label, label));
$("preset").onchange = () => {
  const p = presets[$("preset").value];
  ["low", "high", "dirt", "noise"].forEach((id, i) => ($(id).value = p[i]));
  $("eight").checked = p[4];
  $("beep").checked = p[5];
  update();
};
const trim = $("trim"),
  tctx = trim.getContext("2d"),
  bars = Array.from({ length: 12 }, () =>
    $("meters").appendChild(document.createElement("i")),
  );
let shape = [],
  renderRate = 1,
  renderA = 0,
  renderB = 0,
  renderRev = false;
function resetClip() {
  const n = mono?.length || 0;
  shape = [];
  if (n)
    for (let i = 0; i < 400; i++) {
      let level = 0;
      for (let j = Math.floor((i * n) / 400); j < ((i + 1) * n) / 400; j++)
        level = Math.max(level, Math.abs(mono[j]));
      shape.push(Math.sqrt(level));
    }
  for (const id of ["a", "b"]) {
    $(id).max = Math.max(0.01, Math.ceil(n / 80) / 100);
    $(id).value = id === "a" ? 0 : $(id).max;
  }
  for (const id of ["reverse", "fadeIn", "fadeOut"]) $(id).checked = false;
  renderA = 0;
  renderB = n / 8000;
  renderRate = 1;
  renderRev = false;
  offset = prefix = 0;
  drawTrim();
}
function drawTrim() {
  let n = +$("b").max;
  for (const id of ["a", "b"]) {
    let v = +$(id).value;
    $(id + "V").textContent = v.toFixed(2) + " s";
    $(id).style.setProperty("--x", (100 * v) / n + "%");
  }
  $("spanInfo").textContent = mono
    ? (+$("b").value - $("a").value).toFixed(2) + " s"
    : "Carga o graba audio";
  tctx.clearRect(0, 0, 1200, 90);
  const a = (1200 * $("a").value) / n,
    b = (1200 * $("b").value) / n;
  shape.forEach((h, i) => {
    tctx.fillStyle = i * 3 >= a && i * 3 < b ? "#96e1b9" : "#54645d";
    tctx.fillRect(i * 3, 44 - 42 * h, 2, 2 + 84 * h);
  });
  tctx.fillStyle = "#ff8845";
  for (let x of [a, b]) tctx.fillRect(Math.min(x, 1194), 0, 6, 90);
}
function cut(id) {
  if (id === "a") $("a").value = Math.min(+$("a").value, +$("b").value - 0.01);
  else $("b").value = Math.max(+$("b").value, +$("a").value + 0.01);
  stop(true);
  drawTrim();
  compare(true);
  update();
}
for (const id of ["a", "b"]) $(id).oninput = () => cut(id);
for (const id of ["reverse", "fadeIn", "fadeOut"])
  $(id).onchange = () => cut("a");
$("undo").onclick = () => {
  stop(true);
  resetClip();
  compare(true);
  update();
};
let edge;
function adjust(e, first) {
  if (!mono || $("tools").disabled) return;
  const r = trim.getBoundingClientRect(),
    v = ((e.clientX - r.left) / r.width) * $("b").max;
  if (first)
    edge = Math.abs(v - $("a").value) < Math.abs(v - $("b").value) ? "a" : "b";
  $(edge).value = v;
  cut(edge);
}
trim.onpointerdown = (e) => {
  trim.setPointerCapture(e.pointerId);
  adjust(e, true);
};
trim.onpointermove = (e) => {
  if (trim.hasPointerCapture(e.pointerId)) adjust(e, false);
};
function quality() {
  const mp = $("format").value === "MP3";
  $("quality").replaceChildren(
    ...(mp ? [16, 32, 48, 64] : [8, 16]).map(
      (n) => new Option(n + (mp ? " kbps" : " bits PCM"), n),
    ),
  );
  $("quality").value = mp ? "32" : "16";
}
$("format").onchange = quality;
quality();
let promptEvent;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptEvent = e;
});
$("install").onclick = async () => {
  if (promptEvent) {
    const e = promptEvent;
    promptEvent = null;
    await e.prompt();
    return;
  }
  $("help").showModal();
};
if ("serviceWorker" in navigator && window.isSecureContext)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
const params = [
  ["pitch", "Tono", -12, 12, 0, 1, "st"],
  ["speed", "Velocidad", 50, 200, 100, 5, "%"],
  ["low", "Corte de graves", 100, 650, 300, 10, "Hz"],
  ["high", "Corte de agudos", 1600, 3800, 3400, 50, "Hz"],
  ["dirt", "Desgaste de cinta", 0, 100, 0, 1, "%"],
  ["noise", "Ruido de fondo", 0, 100, 0, 1, "%"],
];
for (const [id, label, min, max, value, step, unit] of params) {
  $("sliders").insertAdjacentHTML(
    "beforeend",
    '<div class="ctrl"><div class="row"><label for="' +
      id +
      '">' +
      label +
      '</label><output id="' +
      id +
      'V"></output></div><input type="range" id="' +
      id +
      '" min="' +
      min +
      '" max="' +
      max +
      '" value="' +
      value +
      '" step="' +
      step +
      '"></div>',
  );
  $(id).oninput = update;
}
function knobs() {
  for (const [id, , min, max, , , unit] of params) {
    const v = +$(id).value;
    $(id + "V").textContent = v + " " + unit;
    $(id).style.setProperty("--x", ((v - min) / (max - min)) * 100 + "%");
  }
  $("spec").textContent =
    !processed && original
      ? original.numberOfChannels + " CAN. · " + original.sampleRate + " Hz"
      : "MONO · 8 kHz · " + ($("eight").checked ? 8 : 16) + " bits";
}
function settings() {
  return {
    a: +$("a").value,
    b: +$("b").value,
    rate: $("speed").value / 100,
    semi: +$("pitch").value,
    revClip: $("reverse").checked,
    fadeIn: $("fadeIn").checked,
    fadeOut: $("fadeOut").checked,
    preset: $("preset").value,
    low: +$("low").value,
    high: +$("high").value,
    dirt: $("dirt").value / 100,
    noise: $("noise").value / 100,
    eight: $("eight").checked,
    beep: $("beep").checked,
  };
}
function paint() {
  const buf = processed ? wet : original;
  peaks = [];
  if (buf) {
    const a = buf.getChannelData(0);
    for (let i = 0; i < 480; i++) {
      const end = ((i + 1) * a.length) / 480;
      let m = 0;
      for (let j = Math.floor((i * a.length) / 480); j < end; j++)
        m = Math.max(m, Math.abs(a[j]));
      peaks.push(m);
    }
  }
  draw();
}
function draw() {
  bars.forEach(
    (b, i) =>
      (b.style.height =
        (playing
          ? 4 +
            20 *
              (peaks[
                Math.min(
                  479,
                  Math.floor((position() / current().duration) * 470) + i,
                )
              ] || 0) **
                0.5
          : 4) + "px"),
  );
  let dur = current()?.duration || 0,
    pos = Math.min(dur, position()),
    f = dur ? pos / dur : 0;
  const fmt = (s) =>
    [Math.floor(s / 60), Math.floor(s % 60)]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  $("time").textContent = fmt(pos) + " / " + fmt(dur);
  $("leftTape").setAttribute("r", 85 - 37 * f);
  $("rightTape").setAttribute("r", 48 + 37 * f);
  wave.setAttribute("aria-valuenow", Math.round(f * 100));
  g.clearRect(0, 0, 1440, 134);
  g.fillStyle = "#2a4138";
  for (let j = 0; j < 1440; j += 36) g.fillRect(j, 6, 1, 122);
  for (let j = 7; j < 134; j += 30) g.fillRect(0, j, 1440, 1);
  for (let i = 0; i < 480; i++) {
    let h = peaks.length
      ? 1 + 62 * Math.sqrt(peaks[i])
      : i % 10 === 0
        ? 5
        : 1.5;
    g.fillStyle = i < 480 * f ? "#ffc078" : "#93dfb8";
    g.fillRect(3 * i, 67 - h, 2, h * 2);
  }
  if (dur) {
    g.fillStyle = "#ff8c50";
    g.fillRect(1437 * f, 0, 3, 134);
  }
}
function current() {
  return processed ? wet : original;
}
function position() {
  return playing ? Math.max(0, ac.currentTime - start) : offset;
}
// La captura nunca se conecta a los altavoces. Solo se dibuja el nivel del micrófono.
// El nivel se calcula sobre muestras locales. No se conserva ninguna toma en disco.
function peakOf(samples) {
  let max = 0;
  for (let i = 0; i < samples.length; i++)
    max = Math.max(max, Math.abs(samples[i]));
  return max;
}
const device = $("device"),
  message = $("micInfo"),
  level = $("level");
async function listInputs(active = "") {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const selected = device.value;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default",
    );
    device.replaceChildren(new Option("Micrófono predeterminado", ""));
    devices.forEach((d, i) =>
      device.add(new Option(d.label || "Micrófono " + (i + 1), d.deviceId)),
    );
    if (devices.some((d) => d.deviceId === selected)) device.value = selected;
    if (active && devices.some((d) => d.deviceId === active))
      device.value = active;
  } catch {
    /* Algunos navegadores solo muestran el dispositivo predeterminado. */
  }
}
listInputs();
navigator.mediaDevices?.addEventListener?.("devicechange", () => listInputs());
device.onchange = () => {
  message.textContent = "Entrada seleccionada. Graba para comprobar el nivel.";
};
function meter(s, samples) {
  const db = 20 * Math.log10(Math.max(1e-5, peakOf(samples)));
  level.value = Math.max(0, 60 + db);
  const now = performance.now();
  if (db > -55) s.lastSignal = now;
  if (now - (s.updated || 0) < 250) return;
  s.updated = now;
  const silent = now - (s.lastSignal || s.began) > 1500;
  message.textContent = s.track.muted
    ? "Entrada suspendida. Revisa el micrófono."
    : silent
      ? "Sin señal. Revisa el silencio o cambia de entrada."
      : db < -55
        ? "Habla para comprobar la señal…"
        : (db < -36 ? "Señal baja" : "Señal detectada") +
          " · " +
          Math.round(db) +
          " dBFS";
}

let capture = null;
const record = $("record");
function releaseMic(s) {
  cancelAnimationFrame(s.frame);
  clearInterval(s.clock);
  if (s.input) s.input.disconnect();
  if (s.analyser) s.analyser.disconnect();
  s.stream?.getTracks().forEach((track) => track.stop());
}
function messageForMic(text) {
  return text === "Procesando voz…" ? "Comprobando la señal…" : text;
}
function endSession(s, message) {
  releaseMic(s);
  if (capture !== s) return;
  capture = null;
  level.value = 0;
  $("micInfo").textContent = messageForMic(message);
  $("name").textContent = s.label;
  ui.textContent = message;
  controls();
  knobs();
  paint();
}
function finishRecording(s) {
  if (s !== capture || s.stage !== "live") return;
  s.stage = "saving";
  controls();
  ui.textContent = "Finalizando la grabación…";
  if (s.rec.state !== "inactive") s.rec.stop();
  releaseMic(s);
}
function showMic(s) {
  const samples = new Float32Array(s.analyser.fftSize);
  function trace() {
    if (capture !== s || s.stage !== "live") return;
    s.analyser.getFloatTimeDomainData(samples);
    meter(s, samples);
    g.clearRect(0, 0, 1440, 134);
    g.fillStyle = "#2a4138";
    for (let j = 0; j < 1440; j += 36) g.fillRect(j, 6, 1, 122);
    g.fillRect(0, 67, 1440, 1);
    g.lineWidth = 3;
    g.strokeStyle = "#ffac80";
    g.beginPath();
    for (let j = 0; j < samples.length; j++)
      g.lineTo(
        (1440 * j) / samples.length,
        67 - 63 * Math.tanh(4 * samples[j]),
      );
    g.stroke();
    s.frame = requestAnimationFrame(trace);
  }
  function clock() {
    const t = Math.floor((performance.now() - s.began) / 1000);
    $("time").textContent =
      "REC  " +
      [Math.floor(t / 60), t % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
  }
  clock();
  s.clock = setInterval(clock, 250);
  trace();
}
async function beginMic() {
  if (capture || loading || encoding || timer) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    ui.textContent =
      "Micrófono no disponible. Abre cinta08.vercel.app en Safari o Chrome y permite la grabación.";
    return;
  }
  stop(true);
  const s = { stage: "request", chunks: [], label: $("name").textContent };
  capture = s;
  controls();
  ui.textContent = "Permite usar el micrófono en el navegador.";
  try {
    ac ??= new AudioContext();
    await ac.resume();
    if (capture !== s) return;
    const audio = {
      channelCount: { ideal: 1 },
      autoGainControl: { ideal: true },
    };
    if (device.value) audio.deviceId = { exact: device.value };
    s.stream = await navigator.mediaDevices.getUserMedia({
      audio,
      video: false,
    });
    if (capture !== s) {
      releaseMic(s);
      return;
    }
    s.track = s.stream.getAudioTracks()[0];
    listInputs(s.track.getSettings?.().deviceId);
    s.input = ac.createMediaStreamSource(s.stream);
    s.analyser = ac.createAnalyser();
    s.analyser.fftSize = 2048;
    s.input.connect(s.analyser);
    const mime = [
      "audio/webm;codecs=opus",
      "audio/ogg;codecs=opus",
      "audio/mp4",
    ].find((m) => MediaRecorder.isTypeSupported?.(m));
    const rec = (s.rec = new MediaRecorder(
      s.stream,
      mime ? { mimeType: mime } : {},
    ));
    rec.ondataavailable = (e) => {
      if (e.data.size) s.chunks.push(e.data);
    };
    rec.onerror = () =>
      endSession(
        s,
        "No se pudo grabar. Comprueba el micrófono e inténtalo de nuevo.",
      );
    rec.onstop = () => {
      if (capture !== s) return;
      const type = s.chunks[0]?.type || rec.mimeType || "audio/webm";
      const ext = type.includes("mp4")
        ? "m4a"
        : type.includes("ogg")
          ? "ogg"
          : "webm";
      const stamp = new Date()
        .toLocaleTimeString("es-ES", { hour12: false })
        .replace(/:/g, "-");
      const clip = new File(s.chunks, "Mi voz " + stamp + "." + ext, { type });
      endSession(s, "Procesando voz…");
      if (!clip.size) {
        message.textContent = ui.textContent =
          "No se recibió audio. Vuelve a grabar.";
        return;
      }
      load(clip, true);
    };
    for (const track of s.stream.getAudioTracks())
      track.onended = () => finishRecording(s);
    rec.start(1000);
    s.stage = "live";
    s.began = performance.now();
    $("name").textContent = "Grabando tu voz";
    ui.textContent = "Pulsa Detener para aplicar el efecto";
    $("spec").textContent = "Micrófono";
    controls();
    showMic(s);
  } catch (err) {
    listInputs();
    const errors = {
      OverconstrainedError: "Entrada desconectada. Elige otro micrófono.",
      NotAllowedError:
        "Permite el micrófono en los ajustes del navegador y vuelve a intentarlo.",
      NotFoundError: "No se encontró un micrófono conectado.",
      NotReadableError: "El micrófono está ocupado o no está disponible.",
    };
    endSession(
      s,
      errors[err.name] ||
        "No se pudo iniciar la grabación. Comprueba el micrófono.",
    );
  }
}
record.onclick = () => {
  if (!capture) beginMic();
  else if (capture.stage === "request")
    endSession(capture, "Solicitud cancelada");
  else finishRecording(capture);
};
window.addEventListener("pagehide", () => {
  if (capture) endSession(capture, "Grabación cancelada");
});
function controls() {
  const active = capture?.stage === "live",
    busy = !!capture || loading || encoding;
  $("tools").disabled = busy || !mono;
  $("quality").disabled = $("preset").disabled = busy;
  device.disabled = busy;
  record.disabled =
    loading || encoding || !!timer || capture?.stage === "saving";
  record.textContent = active
    ? "Detener"
    : capture?.stage === "request"
      ? "Cancelar"
      : capture
        ? "Guardando…"
        : "Grabar voz";
  record.setAttribute("aria-pressed", String(active));
  document.body.classList.toggle("recording", active);
  $("dry").disabled = $("wet").disabled = !!capture || loading;
  wave.style.pointerEvents = capture ? "none" : "";

  $("play").disabled = $("rew").disabled = !current() || loading || !!capture;
  $("export").disabled = !wet || busy || !!timer;
  for (const id of [
    "loadBtn",
    "demo",
    "format",
    "reset",
    "eight",
    "beep",
    ...params.map((p) => p[0]),
  ])
    $(id).disabled = busy;
  const verb = playing ? "Pausar" : "Reproducir";
  $("play").setAttribute("aria-label", verb);
  $("play").innerHTML =
    '<svg class="ico" viewBox="0 0 24 24"><path fill="currentColor" d="' +
    (playing ? "M6 4h4v16H6zM15 4h4v16h-4z" : "M6 3l14 9-14 9z") +
    '"/></svg>' +
    verb;
  $("bay").classList.toggle("moving", !!playing || active);
}
let anim;
function stop(reset = false) {
  if (playing) {
    offset = position();
    playing.onended = null;
    playing.stop();
    playing.disconnect();
    playing = null;
  }
  if (reset) offset = 0;
  cancelAnimationFrame(anim);
  controls();
  draw();
}
function play() {
  const b = current();
  if (!b || loading || capture) return;
  ac.resume();
  if (offset >= b.duration) offset = 0;
  const s = ac.createBufferSource();
  s.buffer = b;
  s.connect(ac.destination);
  s.onended = () => {
    if (playing === s) stop(true);
  };
  start = ac.currentTime - offset;
  s.start(0, offset);
  playing = s;
  controls();
  function tick() {
    draw();
    if (playing) anim = requestAnimationFrame(tick);
  }
  tick();
}
function seek(t) {
  if (capture || !current()) return;
  let run = !!playing;
  stop();
  offset = Math.max(0, Math.min(current().duration, t));
  if (run) play();
  else draw();
}
function compare(next) {
  if (next === processed) return;
  let run = !!playing;
  stop();
  if (original && offset > 0) {
    const edge = renderRev ? renderB : renderA,
      sign = renderRev ? -1 : 1;
    offset = next
      ? offset < renderA || offset >= renderB
        ? 0
        : prefix + (sign * (offset - edge)) / renderRate
      : Math.max(0, edge + sign * Math.max(0, offset - prefix) * renderRate);
  }
  processed = next;
  $("dry").setAttribute("aria-pressed", !next);
  $("wet").setAttribute("aria-pressed", next);
  knobs();
  controls();
  paint();
  if (run) play();
}
$("play").onclick = () => (playing ? stop() : play());
$("rew").onclick = () => seek(0);
$("dry").onclick = () => compare(false);
$("wet").onclick = () => compare(true);
function scrub(e) {
  let r = wave.getBoundingClientRect();
  seek(((e.clientX - r.left) / r.width) * (current()?.duration || 0));
}
wave.onpointerdown = (e) => {
  wave.setPointerCapture(e.pointerId);
  scrub(e);
};
wave.onpointermove = (e) => {
  if (wave.hasPointerCapture(e.pointerId)) scrub(e);
};
wave.onkeydown = (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    seek(position() + (e.key === "ArrowLeft" ? -2 : 2));
  }
};
document.onkeydown = (e) => {
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    $("play").click();
  }
};
// Filtros de cuarto orden, muestreo a 8 kHz y cuantización PCM.
function dsp() {
  let input;
  function biquad(x, hz, high, q) {
    const w = (Math.PI * hz) / 4000,
      c = Math.cos(w),
      a = Math.sin(w) / (2 * q),
      s = 1 / (1 + a);
    const b0 = (high ? 1 + c : 1 - c) * 0.5 * s,
      b1 = (high ? -2 : 2) * b0,
      a1 = -2 * c * s,
      a2 = (1 - a) * s;
    let u = 0,
      v = 0;
    for (let i = 0; i < x.length; i++) {
      let a = x[i],
        y = b0 * a + u;
      u = b1 * a - a1 * y + v;
      v = b0 * a - a2 * y;
      x[i] = y;
    }
  }
  // Síntesis por solapamiento de ventanas alineadas por correlación (WSOLA).
  function stretch(x, rate, semi) {
    if (rate === 1 && !semi) return x;
    const pitch = 2 ** (semi / 12),
      n = Math.max(1, Math.round(x.length / rate)),
      out = new Float32Array(n);
    const hop = 160,
      span = 320,
      ref = new Float32Array(hop);
    function read(k) {
      k = Math.max(0, Math.min(x.length - 1, k));
      const i = Math.floor(k);
      return x[i] + ((x[i + 1] ?? x[i]) - x[i]) * (k - i);
    }
    if (pitch > 1) biquad(x, 3700 / pitch, false, 0.707);
    for (let i = 0; i < n; i += hop) {
      const target = i * rate;
      let base = target,
        score = -Infinity;
      if (i && target + span * pitch < x.length) {
        for (
          let k = Math.max(0, Math.round(target) - 80);
          k <= Math.min(x.length - span * pitch, target + 80);
          k += 2
        ) {
          let cross = 0,
            power = 0.000001;
          for (let j = 0; j < hop; j += 4) {
            let s = x[Math.floor(k + j * pitch)];
            cross += ref[j] * s;
            power += s * s;
          }
          const r = cross / Math.sqrt(power) - 0.00004 * Math.abs(k - target);
          if (r > score) {
            score = r;
            base = k;
          }
        }
      }
      for (let j = 0; j < hop && i + j < n; j++) {
        let f = i ? 0.5 - 0.5 * Math.cos((Math.PI * j) / hop) : 1;
        out[i + j] = ref[j] * (1 - f) + read(base + j * pitch) * f;
        ref[j] = read(base + (hop + j) * pitch);
      }
    }
    return out;
  }
  self.onmessage = ({ data: d }) => {
    if (d.mono) input = d.mono;
    const { a, b, revClip, rate, semi, preset, fadeIn, fadeOut } = d.cfg;
    let x = input.slice(
        Math.min(input.length - 1, Math.round(a * 8000)),
        Math.round(b * 8000),
      ),
      { low, high, dirt, noise, eight, beep } = d.cfg;
    if (revClip) x.reverse();
    x = stretch(x, rate, semi);
    for (let q of [0.5411961, 1.306563]) {
      biquad(x, low, true, q);
      biquad(x, high, false, q);
    }
    const lead = beep ? 3200 : 0,
      out = new Float32Array(x.length + lead);
    let seed = 983,
      prev = 0,
      pk = 0;
    function random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    }
    for (let i = 0; i < x.length; i++) {
      let v = x[i];
      if (dirt) {
        const t = i / 8000,
          idx = Math.max(
            0,
            Math.min(
              x.length - 1,
              i +
                dirt *
                  (17 * Math.sin(4.6 * t) +
                    2.8 * Math.sin(46 * t) +
                    0.55 * Math.sin(147 * t)),
            ),
          );
        const j = Math.floor(idx),
          val = x[j] + ((x[j + 1] ?? x[j]) - x[j]) * (idx - j);
        v =
          val * (1 - dirt) + dirt * 0.64 * Math.tanh(val * (1.75 + 3.5 * dirt));
      }
      switch (preset) {
        case "Radio AM":
          v =
            0.58 * Math.tanh(3 * v) * (1 + 0.09 * Math.sin(i * 0.002)) +
            0.003 * Math.sin(i * 1.2);
          break;
        case "VHS":
          v =
            0.8 * v + 0.15 * (x[i - 138] || 0) + 0.005 * Math.sin(0.047124 * i);
          if (i % 11309 < 85) v *= 0.22;
          break;
        case "Walkie-talkie":
          v =
            0.52 * Math.tanh(v * 5) +
            random() * 0.11 * Math.max(0, 1 - Math.min(i, x.length - i) / 500);
          break;
        case "Teléfono antiguo":
          v =
            0.55 * Math.tanh(3.6 * (v - 0.47 * (x[i - 3] || 0))) +
            0.1 * (x[i - 470] || 0);
          break;
        case "Arcade 8 bits":
          v = Math.round(x[i - (i % 3)] * 48) / 48;
          break;
      }
      if (noise) {
        let r = random();
        v += noise * noise * 0.054 * (r - 0.58 * prev);
        prev = r;
      }
      const fade = Math.min(2400, x.length / 2);
      v *= Math.min(
        1,
        (i + 1) / (fadeIn ? fade : 32),
        (x.length - i) / (fadeOut ? fade : 32),
      );
      pk = Math.max(pk, Math.abs(v));
      out[i + lead] = v;
    }
    const gain = pk > 0.96 ? 0.96 / pk : 1;
    if (beep) {
      const amp = Math.min(0.28, Math.max(0.075, pk * 0.45));
      for (let i = 0; i < 2080; i++)
        out[i] =
          amp *
          Math.sin((2 * Math.PI * 1000 * i) / 8000) *
          Math.min(1, i / 40, (2080 - i) / 40);
    }
    const step = eight ? 128 : 32768;
    for (let i = 0; i < out.length; i++)
      out[i] = Math.round(out[i] * (i >= lead ? gain : 1) * step) / step;
    postMessage({ rev: d.rev, out, lead }, [out.buffer]);
  };
}
function runWorker(fn, extra = "") {
  const url = URL.createObjectURL(
    new Blob([extra, "\n(", fn.toString(), ")();"], {
      type: "text/javascript",
    }),
  );
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}
function update() {
  knobs();
  clearTimeout(timer);
  timer = 0;
  if (!mono) return;
  ++revision;
  ui.textContent = "Aplicando efecto…";
  timer = setTimeout(() => processAudio(false), 120);
  controls();
}
function processAudio(first) {
  const rev = ++revision;
  if (first) {
    worker?.terminate();
    worker = runWorker(dsp);
    worker.onerror = () => {
      loading = false;
      timer = 0;
      ui.textContent = "Error de proceso. Vuelve a cargar el audio.";
      controls();
    };
    worker.onmessage = ({ data: d }) => {
      if (d.rev !== revision) return;
      let run = !!playing && processed;
      if (run) stop();
      const cfg = settings();
      if (processed && offset > 0)
        offset = Math.max(
          0,
          ((offset - prefix) * renderRate) / cfg.rate + d.lead / 8000,
        );
      renderRate = cfg.rate;
      renderA = cfg.a;
      renderB = Math.min(cfg.b, mono.length / 8000);
      renderRev = cfg.revClip;
      prefix = d.lead / 8000;
      wet = ac.createBuffer(1, d.out.length, 8000);
      wet.copyToChannel(d.out, 0);
      loading = false;
      timer = 0;
      ui.textContent = "Efecto listo";
      controls();
      knobs();
      paint();
      if (run) play();
    };
  }
  timer = -1;
  worker.postMessage({ mono: first ? mono : null, cfg: settings(), rev });
  controls();
}
$("beep").onchange = $("eight").onchange = update;
$("reset").onclick = () => {
  $("preset").selectedIndex = 0;
  for (let [id, , , v] of params) $(id).value = v;
  $("beep").checked = true;
  $("eight").checked = false;
  update();
};
async function load(f, fromMic = false) {
  if (!f || encoding || loading || capture) return;
  loading = true;
  stop(true);
  clearTimeout(timer);
  timer = 0;
  ++revision;
  ui.textContent = fromMic ? "Procesando tu voz…" : "Leyendo audio…";
  try {
    ac ??= new AudioContext();
    await ac.resume();
    const buffer = await ac.decodeAudioData(await f.arrayBuffer());
    const context = new OfflineAudioContext(
      1,
      Math.max(1, Math.round(buffer.duration * 8000)),
      8000,
    );
    const src = context.createBufferSource();
    src.buffer = buffer;
    src.connect(context.destination);
    src.start();
    const down = await context.startRendering();
    const samples = down.getChannelData(0);
    if (fromMic) {
      const peak = peakOf(samples);
      if (peak < 0.0005) {
        loading = false;
        message.textContent = ui.textContent =
          "Sin señal útil. Revisa el silencio, elige otro micrófono y repite la toma.";
        controls();
        return;
      }
      const gain = peak < 0.12 ? Math.min(12, 0.18 / peak) : 1;
      if (gain > 1) for (let i = 0; i < samples.length; i++) samples[i] *= gain;
      message.textContent =
        gain > 1
          ? "Entrada baja · Ganancia aplicada ×" + gain.toFixed(1)
          : "Toma con señal · " + Math.round(20 * Math.log10(peak)) + " dBFS";
    } else message.textContent = "Al grabar podrás comprobar la señal.";
    original = buffer;
    mono = samples;
    wet = null;
    resetClip();
    filename = f.name.replace(/\.[^.]+$/, "");
    $("name").textContent = f.name;
    $("cassLabel").textContent =
      filename.length > 21 ? filename.slice(0, 19) + "…" : filename;
    compare(true);
    ui.textContent = "Aplicando efecto…";
    processAudio(true);
  } catch (e) {
    loading = false;
    if (fromMic)
      message.textContent = "Grabación incompatible o demasiado corta.";
    ui.textContent = fromMic
      ? "No se pudo leer la grabación. Prueba otra toma más larga."
      : "No se pudo abrir. Prueba con un MP3 o WAV válido.";
    controls();
  }
}
$("loadBtn").onclick = () => $("file").click();
$("file").onchange = (e) => {
  load(e.target.files[0]);
  e.target.value = "";
};
$("demo").onclick = async () => {
  try {
    ac ??= new AudioContext();
    await ac.resume();
    const r = await fetch("/demo.mp3");
    if (!r.ok) throw Error();
    await load(
      new File([await r.blob()], "Mensaje de Ana.mp3", { type: "audio/mpeg" }),
    );
  } catch {
    ui.textContent = "No se pudo cargar la demostración.";
  }
};
document.ondragover = (e) => {
  e.preventDefault();
  $("bay").classList.add("drag");
};
document.ondragleave = () => $("bay").classList.remove("drag");
document.ondrop = (e) => {
  e.preventDefault();
  $("bay").classList.remove("drag");
  load(e.dataTransfer.files[0]);
};
$("export").onclick = () => {
  if (!wet || encoding || timer || loading || capture) return;
  encoding = true;
  controls();
  const format = $("format").value.toLowerCase();
  ui.textContent = "Preparando " + format + "…";
  const w = new Worker("/encode.js");
  function done(msg) {
    w.terminate();
    encoding = false;
    controls();
    ui.textContent = msg;
  }
  w.onerror = () => done("No se pudo exportar. Prueba WAV.");
  w.onmessage = ({ data }) => {
    if (!data.buf) {
      ui.textContent = "Codificando " + data.progress + " %";
      return;
    }
    const url = URL.createObjectURL(data.buf),
      a = document.createElement("a");
    a.href = url;
    a.download = filename + " - " + $("preset").value + "." + format;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    done("Descarga preparada · " + format);
  };
  const samples = wet.getChannelData(0).slice();
  w.postMessage(
    {
      samples,
      format,
      eight: $("quality").value === "8",
      kbps: +$("quality").value,
    },
    [samples.buffer],
  );
};
resetClip();
knobs();
controls();
paint();
