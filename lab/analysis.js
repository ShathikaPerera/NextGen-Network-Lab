const video = $("source"),
  screenCanvas = $("compare"),
  pen = screenCanvas.getContext("2d");
const w = 960,
  h = 540,
  buffer = [],
  input = document.createElement("canvas"),
  result = document.createElement("canvas");
for (const c of [input, result]) {
  c.width = w;
  c.height = h;
}
const lhs = input.getContext("2d", { willReadFrequently: true }),
  rhs = result.getContext("2d", { willReadFrequently: true });
let version = 0,
  cursor = -1,
  playing = true,
  view = "pair",
  activeId = null,
  lastSeq = -1,
  holdUntil = 0,
  working = false;
function quality() {
  const a = lhs.getImageData(0, 0, w, h),
    b = rhs.getImageData(0, 0, w, h),
    diff = pen.createImageData(w, h);
  let err = 0,
    total = 0,
    blocks = 0;
  for (let y = 0; y < h; y += 8)
    for (let x = 0; x < w; x += 8) {
      let sx = 0,
        sy = 0,
        sxx = 0,
        syy = 0,
        sxy = 0,
        n = 0;
      for (let j = y; j < Math.min(y + 8, h); j++)
        for (let i = x; i < x + 8; i++) {
          const k = 4 * (j * w + i),
            m = a.data,
            t = b.data;
          const l = 0.299 * m[k] + 0.587 * m[k + 1] + 0.114 * m[k + 2],
            r = 0.299 * t[k] + 0.587 * t[k + 1] + 0.114 * t[k + 2];
          sx += l;
          sy += r;
          sxx += l * l;
          syy += r * r;
          sxy += l * r;
          n++;
          const sq =
            (m[k] - t[k]) ** 2 +
            (m[k + 1] - t[k + 1]) ** 2 +
            (m[k + 2] - t[k + 2]) ** 2;
          err += sq;
          const delta = Math.sqrt(sq / 3),
            p = diff.data;
          p[k] = 10 + delta * 11;
          p[k + 1] = 18 + Math.min(185, delta * 3.5);
          p[k + 2] = Math.max(22, 48 + Math.min(120, delta * 12) - delta * 6);
          p[k + 3] = 255;
        }
      const u = sx / n,
        v = sy / n;
      total +=
        ((2 * u * v + 6.5025) * (2 * (sxy / n - u * v) + 58.5225)) /
        ((u * u + v * v + 6.5025) *
          (sxx / n - u * u + syy / n - v * v + 58.5225));
      blocks++;
    }
  return {
    psnr: err ? 10 * Math.log10((255 ** 2 * w * h * 3) / err) : Infinity,
    ssim: total / blocks,
    diff,
  };
}
function setView(key) {
  view = key;
  $("slider").hidden = view !== "wipe";
  screenCanvas.width = view === "pair" ? w * 2 : w;
  document
    .querySelectorAll("[data-view]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === key));
  paint();
}
function paint() {
  const sample = buffer[cursor];
  if (!sample) return;
  const target = demo() ? "JPEG preview" : "Received";
  $("left").textContent = view === "heat" ? "RGB error" : "Original";
  $("right").textContent =
    view === "heat" ? "Dark = close · warm = different" : target;
  if (view === "heat") pen.putImageData(sample.metrics.diff, 0, 0);
  else {
    pen.drawImage(sample.a, 0, 0, w, h);
    if (view === "pair") pen.drawImage(sample.b, w, 0, w, h);
    else {
      const cut = Math.round((w * $("split").value) / 100);
      pen.save();
      pen.beginPath();
      pen.rect(cut, 0, w - cut, h);
      pen.clip();
      pen.drawImage(sample.b, 0, 0, w, h);
      pen.restore();
      pen.fillStyle = "white";
      pen.fillRect(cut - 1, 0, 3, h);
    }
  }
  $("caption").textContent =
    sample.info +
    (sample.hold
      ? " · Simulated hold. Images are from different times."
      : sample.gap
        ? " · Receiver gap over 500 ms"
        : "") +
    (view === "heat" ? " · Brighter pixels indicate greater RGB error." : "");
}
function dispose(item) {
  item.a.close();
  item.b.close();
  item.metrics = null;
}
function display() {
  const sample = buffer[cursor];
  $("empty").hidden = !!sample;
  $("save").disabled = !sample;
  $("back").disabled = cursor < 1;
  $("forward").disabled = cursor >= buffer.length - 1;
  $("index").textContent = sample
    ? cursor + 1 + " / " + buffer.length
    : "0 / 0";
  $("seek").max = Math.max(0, buffer.length - 1);
  $("seek").value = Math.max(cursor, 0);
  if (!sample) {
    pen.clearRect(0, 0, screenCanvas.width, h);
    $("left").textContent =
      $("right").textContent =
      $("caption").textContent =
        "";
    $("history").replaceChildren();
    stats("measurements", {
      PSNR: "—",
      SSIM: "—",
      "Frame size": "—",
      Missing: "—",
    });
    return;
  }
  if (!sample.metrics) {
    lhs.drawImage(sample.a, 0, 0, w, h);
    rhs.drawImage(sample.b, 0, 0, w, h);
    sample.metrics = quality();
  }
  const { psnr, ssim } = sample.metrics;
  stats("measurements", {
    "Preview PSNR": sample.hold
      ? "—"
      : psnr === Infinity
        ? "Exact"
        : number(psnr, " dB"),
    "Preview SSIM": sample.hold ? "—" : ssim.toFixed(4),
    "JPEG size": number(sample.bytes / 1000, " kB"),
    Resolution: sample.size,
  });
  $("history").replaceChildren(
    ...buffer.map((v, k) => {
      const b = document.createElement("button");
      b.title = v.info;
      b.setAttribute("aria-label", "Review " + v.info);
      b.className =
        (v.gap || v.hold ? "hold " : "") + (cursor === k ? "current" : "");
      b.onclick = () => review(k);
      return b;
    }),
  );
  paint();
}
function play(flag) {
  playing = flag;
  $("play").textContent = flag ? "Pause" : demo() ? "Play" : "Resume live";
  if (flag && analysis() && demo() && !document.hidden)
    video.play().catch(() => {});
  else video.pause();
}
function review(k) {
  if (!buffer[k]) return;
  play(false);
  cursor = k;
  display();
}
function resetVideo() {
  version++;
  activeId = null;
  lastSeq = -1;
  holdUntil = 0;
  video.pause();
  buffer.forEach(dispose);
  buffer.length = 0;
  cursor = -1;
  display();
  $("practice").hidden = !demo();
  $("hold").disabled = false;
  $("empty").textContent = demo()
    ? "Loading local footage…"
    : "Waiting for a Challenge stream";
  if (demo() && analysis()) {
    video.src = "/scene" + $("clip").value + ".mp4";
    video.load();
  }
  play(true);
}
function syncRun() {
  if (!analysis() || demo()) return;
  const id = statusData?.run_id;
  if (id && id !== activeId) {
    resetVideo();
    activeId = id;
  }
  const i = Number($("clip").value),
    final = statusData?.final?.streams?.find((r) => r.stream_id === i);
  $("empty").textContent =
    liveNow() && !row(i - 1)
      ? "This stream is isolated"
      : "Waiting for a complete frame";
  const age = row(i - 1)?.frame_age_ms;
  if (liveNow() && age > 500) {
    $("notice").textContent =
      "Pi " +
      i +
      " · Last complete frame " +
      Math.round(age) +
      " ms ago. Waiting for new data.";
    if (buffer.length) {
      buffer.at(-1).gap = true;
      $("history").lastElementChild?.classList.add("hold");
    }
  }
  if (final)
    $("notice").textContent =
      "Pi " +
      i +
      " · " +
      final.missing_frames +
      " missing of " +
      final.sent_frames +
      " sent · " +
      final.intentional_skips +
      " intentional skips · " +
      final.complete_frames +
      " complete.";
  if (!liveNow() && buffer.length && !final)
    $("notice").textContent =
      "Last sampled frames · No active stream. Waiting for current measurements.";
}
async function fetchImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw Error("Image unavailable");
  return res.blob();
}
async function sample() {
  if (!analysis() || !playing || document.hidden || working) return;
  const id = version,
    stream = Number($("clip").value);
  let a,
    b,
    added = false;
  working = true;
  try {
    let info,
      bytes,
      size,
      hold = false,
      gap = false,
      seq;
    if (demo()) {
      if (video.readyState < 2 || video.seeking) return;
      const n = Math.floor(video.currentTime * 12);
      if (n === lastSeq) return;
      seq = n;
      hold = performance.now() < holdUntil && buffer.length > 0;
      lhs.drawImage(video, 0, 0, w, h);
      a = await createImageBitmap(input);
      if (hold) {
        const prior = buffer.at(-1);
        b = await createImageBitmap(prior.b);
        bytes = prior.bytes;
      } else {
        const blob = await new Promise((resolve) =>
          input.toBlob(resolve, "image/jpeg", Number($("quality").value)),
        );
        b = await createImageBitmap(blob);
        bytes = blob.size;
      }
      size = "960 × 540";
      info =
        "Practice · Source " +
        n +
        " · JPEG " +
        Math.round(100 * $("quality").value) +
        "%";
    } else {
      if (!activeId || !liveNow() || !row(stream - 1)) return;
      const run = activeId;
      const res = await fetch(
        "/api/challenge/frame/" +
          stream +
          "?run_id=" +
          encodeURIComponent(run) +
          "&after=" +
          lastSeq,
        { signal: AbortSignal.timeout(3000) },
      );
      if (res.status === 204 || res.headers.get("X-Run-ID") !== run || !res.ok)
        return;
      seq = Number(res.headers.get("X-Frame-Seq"));
      if (seq <= lastSeq) return;
      const index = Number(res.headers.get("X-Source-Index")),
        level = res.headers.get("X-Quality-Level");
      const received = await res.blob();
      bytes = received.size;
      const reference = await fetchImage(
        "/api/challenge/reference/" + stream + "/" + index,
      );
      a = await createImageBitmap(reference);
      b = await createImageBitmap(received);
      size = b.width + " × " + b.height;
      info =
        "Pi " +
        stream +
        " · Source " +
        index +
        " · Received #" +
        seq +
        " · Q" +
        level;
      gap = row(stream - 1)?.frame_age_ms > 500;
    }
    if (id !== version || !playing) return;
    lastSeq = seq;
    for (const item of buffer) item.metrics = null;
    if (buffer.length >= 48) dispose(buffer.shift());
    buffer.push({ a, b, info, bytes, size, hold, gap });
    added = true;
    cursor = buffer.length - 1;
    display();
  } catch (e) {
    if (id === version)
      $("caption").textContent = "Waiting for a readable frame. " + e.message;
  } finally {
    if (!added) {
      a?.close();
      b?.close();
    }
    working = false;
  }
}
$("clip").onchange = () => {
  selected = Number($("clip").value) - 1;
  resetVideo();
  syncRun();
};
$("quality").onchange = resetVideo;
$("play").onclick = () => play(!playing);
$("back").onclick = () => review(cursor - 1);
$("forward").onclick = () => review(cursor + 1);
$("seek").oninput = (e) => review(Number(e.target.value));
$("split").oninput = paint;
$("hold").onclick = () => {
  holdUntil = performance.now() + 1200;
  play(true);
};
$("save").onclick = () => {
  const link = document.createElement("a");
  link.href = screenCanvas.toDataURL();
  link.download =
    (demo() ? "practice" : "challenge") +
    "-pi" +
    $("clip").value +
    "-" +
    view +
    "-" +
    cursor +
    ".png";
  link.click();
};
$("full").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await $("viewer").requestFullscreen();
};
document.onfullscreenchange = () => {
  $("full").textContent = document.fullscreenElement
    ? "Exit full screen"
    : "Full screen";
};
document.addEventListener("visibilitychange", () => play(playing));
document
  .querySelectorAll("[data-view]")
  .forEach((b) => (b.onclick = () => setView(b.dataset.view)));
if (location.search === "?live") $("mode").value = "live";
video.onerror = () => {
  $("empty").textContent =
    "Cannot decode video. Use a browser with H.264 playback.";
};
setView("pair");
route();
poll();
setInterval(sample, 140);
