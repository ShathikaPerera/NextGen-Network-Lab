const $ = (id) => document.getElementById(id),
  demo = () => $("mode").value === "sample",
  analysis = () => location.hash === "#analysis";
const labels = ["Pi 1", "Pi 2", "Pi 3", "Controller", "Receiver"],
  teal = "#5ce5c6",
  blue = "#83acff",
  grey = "#8092a7",
  orange = "#ff9d76";
let statusData = null,
  selected = 3,
  epoch = 0;
const liveNow = () => statusData?.active && statusData.phase === "streaming";
const row = (i) =>
  statusData?.receiver?.streams?.find((r) => r.stream_id === i + 1);
const number = (v, u = "") => (Number.isFinite(v) ? v.toFixed(2) + u : "—");
function stats(id, values) {
  $(id).replaceChildren(
    ...Object.entries(values).map(([key, value]) => {
      const div = document.createElement("div"),
        a = document.createElement("small"),
        b = document.createElement("strong");
      a.textContent = key;
      b.textContent = value;
      div.append(a, b);
      return div;
    }),
  );
}
function device(i) {
  const pi = i < 3,
    n = statusData?.nodes?.find((n) => n.device_id === "nextgen-pi" + (i + 1));
  const rate = demo()
    ? [2.35, 1.42, 0, 3.77, 3.77][i]
    : liveNow()
      ? pi
        ? row(i)?.received_mbps
        : statusData.receiver?.streams?.reduce((a, r) => a + r.received_mbps, 0)
      : null;
  const inactive = pi && (demo() ? i === 2 : liveNow() && !row(i));
  const state = inactive
    ? "Isolated"
    : demo()
      ? "Simulated"
      : i === 4
        ? statusData
          ? "Local"
          : "Unavailable"
        : !n ||
            statusData.ssh_check_age_s == null ||
            statusData.ssh_check_age_s >= 20
          ? "Unverified"
          : !n.connected
            ? "Offline"
            : n.current_flags
              ? "Power alert"
              : n.current_flags === 0
                ? "Connected"
                : "Power unknown";
  const color = ["Offline", "Power alert", "Power unknown"].includes(state)
    ? orange
    : ["Isolated", "Unverified", "Unavailable"].includes(state)
      ? grey
      : i === 4
        ? blue
        : teal;
  return {
    state,
    color,
    rate: inactive ? null : rate,
    temp: demo()
      ? ["48 °C", "46 °C", "—", "51 °C", "—"][i]
      : n?.temperature?.replace("temp=", "") || "—",
  };
}
function inspect() {
  const i = selected,
    d = device(i),
    r = row(i),
    last = statusData?.history?.at(-1);
  $("device").textContent = labels[i];
  $("role").textContent = [
    "Ocean swell · Generator",
    "City lights · Generator",
    "Caucasus peaks · Generator",
    "Wi-Fi router · Ethernet shaper",
    "Windows · Video receiver",
  ][i];
  $("inspect").hidden = i >= 3;
  const values = {
    Status: d.state,
    Interface: i < 3 ? "Wi-Fi" : i === 3 ? "Wi-Fi + Ethernet" : "Ethernet",
    Temperature: d.temp,
    "Received rate": number(d.rate, " Mb/s"),
  };
  if (i < 3) {
    values["Receiver FPS"] = demo()
      ? i === 2
        ? "—"
        : [10, 8][i]
      : liveNow()
        ? (r?.receiver_fps ?? "—")
        : "—";
    values["Frame age"] = demo()
      ? ["76 ms", "110 ms", "—"][i]
      : liveNow()
        ? number(r?.frame_age_ms, " ms")
        : "—";
  } else
    values["Policy"] = demo()
      ? "Reactive"
      : liveNow()
        ? statusData.policy
        : "—";
  $("specs").replaceChildren(
    ...Object.entries(values).map(([k, v]) => {
      const el = document.createElement("div");
      for (const [tag, t] of [
        ["dt", k],
        ["dd", v],
      ]) {
        const child = document.createElement(tag);
        child.textContent = t;
        el.append(child);
      }
      return el;
    }),
  );
  [...$("devices").children].forEach((b, k) =>
    b.setAttribute("aria-pressed", i === k),
  );
  stats("signals", {
    "Link cap": number(
      demo() ? 5 : liveNow() ? last?.capacity_mbps : null,
      " Mb/s",
    ),
    Received: number(device(4).rate, " Mb/s"),
    Streams: demo()
      ? "2 of 3"
      : liveNow()
        ? (statusData.receiver?.streams?.length ?? 0) + " of 3"
        : "—",
    Policy: demo() ? "Reactive" : liveNow() ? statusData.policy : "—",
  });
}
labels.forEach((label, i) => {
  const b = document.createElement("button");
  b.textContent = ["Pi 1", "Pi 2", "Pi 3", "C1", "PC"][i];
  b.title = label;
  b.onclick = () => {
    selected = i;
    inspect();
    dirty = true;
  };
  $("devices").append(b);
});
$("inspect").onclick = () => {
  $("clip").value = String(selected + 1);
};
const map = $("map"),
  ctx = map.getContext("2d"),
  loc = [
    [-238, 0, -168],
    [-238, 0, 0],
    [-238, 0, 168],
    [15, 0, 0],
    [248, 0, 0],
  ];
let yaw = 0.29,
  pitch = 0.72,
  zoom = 1,
  W,
  H,
  scale,
  centers = [],
  drag = null,
  paused = matchMedia("(prefers-reduced-motion:reduce)").matches,
  dirty = true,
  clock = 0,
  prev = 0;
function project([x, y, z]) {
  const u = x * Math.cos(yaw) - z * Math.sin(yaw),
    v = x * Math.sin(yaw) + z * Math.cos(yaw);
  return [
    W / 2 + scale * u,
    H * 0.54 + scale * (v * Math.sin(pitch) - y * Math.cos(pitch)),
    v * Math.cos(pitch) + y * Math.sin(pitch),
  ];
}
function path(points, color, width = 1, fill = false) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function disc(x, y, r, c) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();
}
function mesh(index, color) {
  const origin = loc[index],
    faces = [];
  function block(x, y, z, w, h, d, top, front = "#25455f", side = "#142d47") {
    const verts = Array.from({ length: 8 }, (_, j) =>
      project([
        origin[0] + x + (j & 1 ? w : 0),
        y + (j & 2 ? h : 0),
        origin[2] + z + (j & 4 ? d : 0),
      ]),
    );
    for (const [indices, c] of [
      [[2, 3, 7, 6], top],
      [Math.cos(yaw) > 0 ? [4, 5, 7, 6] : [0, 1, 3, 2], front],
      [Math.sin(yaw) > 0 ? [1, 5, 7, 3] : [0, 4, 6, 2], side],
    ]) {
      const points = indices.map((k) => verts[k]);
      faces.push({
        points,
        c,
        depth: points.reduce((sum, p) => sum + p[2] / 4, 0),
      });
    }
  }
  if (index < 3) {
    block(
      -47,
      5,
      -32,
      94,
      6,
      64,
      index === 2 && color === grey ? "#42566a" : "#168575",
      "#175650",
      "#1b4647",
    );
    block(-18, 11, -12, 28, 6, 27, "#203447");
    block(-14, 17, -8, 20, 1, 19, "#94aaba");
    for (let n = 0; n < 3; n++) {
      block(27, 11, -30 + n * 21, 23, 16, 18, "#c5deed", "#7697b2", "#91b4c6");
      block(50, 14, -27 + n * 21, 1, 9, 12, "#0c1825", "#0c1825", "#0c1825");
    }
    for (let n = 0; n < 14; n++)
      block(-42 + n * 4, 11, -29, 2, 7, 5, "#ffe0a7", "#ecb761", "#a56726");
    for (let n = 0; n < 3; n++)
      block(-40 + n * 19, 11, 21, 13, 7, 13, "#bccddb", "#4d687f");
    block(-40, 11, -7, 15, 5, 20, "#253346");
    block(15, 12, 16, 6, 2, 5, color);
  } else if (index === 3) {
    for (let k = 0; k < 3; k++) {
      const y = k * 19;
      block(-58, y, -45, 116, 16, 90, "#47748c", "#284860", "#1c334c");
      block(-56, y + 16, -43, 112, 2, 86, color, color, color);
      for (let x = -45; x <= 40; x += 14)
        block(x, y + 5, 45, 9, 5, 2, "#0c1e2c", x < 0 ? color : "#102432");
    }
    block(-57, 56, -44, 114, 6, 88, "#467087");
    block(-50, 62, -37, 100, 2, 74, "#15364f");
    for (const x of [-45, 41])
      block(x, 55, -38, 4, 51, 4, "#6deddd", "#7894ac");
    for (let k = -3; k <= 3; k++)
      block(
        k * 8 - 2,
        64,
        -(4 - Math.abs(k)) * 5,
        4,
        2,
        (4 - Math.abs(k)) * 10,
        color,
      );
  } else {
    block(-62, 3, -38, 124, 7, 76, "#8ca9c4", "#58738b");
    for (let k = 0; k < 5; k++)
      for (let j = 0; j < 12; j++)
        block(-54 + 9 * j, 10, -26 + k * 8, 8, 1, 7, "#192e48");
    block(-14, 10, 17, 28, 1, 16, "#6987a5");
    block(-62, 8, -42, 124, 80, 5, "#a8cbdf", "#426580");
    block(-58, 13, -37, 116, 70, 1, "#142739", "#0c203b");
    for (let k = 0; k < 18; k++)
      block(
        k * 6 - 52,
        24,
        -35,
        4,
        9 + Math.sin(k * 0.39) ** 2 * 32,
        1,
        blue,
        k < 11 ? teal : blue,
      );
  }
  faces.forEach((f) => path(f.points, f.c, 0, true));
}
function draw() {
  W = map.clientWidth;
  H = map.clientHeight;
  if (!W || !H) return;
  const ratio = Math.min(2, devicePixelRatio);
  if (
    map.width !== Math.round(W * ratio) ||
    map.height !== Math.round(H * ratio)
  ) {
    map.width = Math.round(W * ratio);
    map.height = Math.round(H * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, W, H);
  scale = Math.min(W / 755, (H - 106) / 398) * zoom;
  for (let i = -800; i <= 800; i += 40)
    for (const axis of [0, 1])
      path(
        [-900, 900].map((j) => project(axis ? [i, 0, j] : [j, 0, i])),
        "#6facc41a",
      );
  centers = loc.map(project);
  const data = loc.map((_, i) => device(i));
  for (const i of [0, 1, 2, 4]) {
    const d = data[i],
      a = i === 4 ? loc[3] : loc[i],
      b = i === 4 ? loc[i] : loc[3];
    const curve = (t) =>
      project([
        a[0] + (b[0] - a[0]) * t,
        8 + Math.sin(Math.PI * t) * (i === 4 ? 0 : 29),
        a[2] + (b[2] - a[2]) * t,
      ]);
    const line = Array.from({ length: 41 }, (_, j) => curve(j / 40));
    ctx.setLineDash(d.color === grey ? [5, 6] : []);
    path(line, d.color + "20", 9);
    path(line, d.color, 1.7);
    ctx.setLineDash([]);
    if (d.rate > 0)
      for (let j = 0; j < 3; j++) {
        const [x, y] = curve((clock * (0.12 + 0.09 * d.rate) + j / 3) % 1);
        disc(x, y, 8, d.color + "42");
        disc(x, y, 3, "white");
      }
  }
  centers
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p[2] - b.p[2])
    .forEach(({ p: [x, y], i }) => {
      const c = data[i].color;
      const radius = scale * (i < 3 ? 69 : 88);
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * Math.sin(pitch), 0, 0, 7);
      ctx.fillStyle = c + (i === selected ? "24" : "0d");
      ctx.fill();
      ctx.strokeStyle = c + (i === selected ? "dd" : "45");
      ctx.stroke();
      mesh(i, c);
    });
  centers.forEach(([x, y], i) => {
    const name = W < 520 ? ["Pi 1", "Pi 2", "Pi 3", "C1", "PC"][i] : labels[i];
    ctx.font = "600 12px Segoe UI, Arial";
    const w = ctx.measureText(name).width + 30;
    const top = y + scale * (i < 3 ? 45 : 62) * Math.sin(pitch) + 4;
    ctx.fillStyle = "#0b1425ef";
    ctx.beginPath();
    ctx.roundRect(x - w / 2, top, w, 24, 7);
    ctx.fill();
    if (i === selected) {
      ctx.strokeStyle = teal;
      ctx.stroke();
    }
    disc(x - w / 2 + 11, top + 12, 3, data[i].color);
    ctx.fillStyle = "white";
    ctx.fillText(name, x - w / 2 + 19, top + 16);
  });
}
function animate(t) {
  if (
    !$("network").hidden &&
    !analysis() &&
    !document.hidden &&
    (dirty || (!paused && t - prev > 40))
  ) {
    if (!paused) clock += Math.min(0.1, (t - prev) / 1000);
    prev = t;
    dirty = false;
    draw();
  }
  requestAnimationFrame(animate);
}
function adjust(dx, dy, z) {
  yaw += dx;
  pitch = Math.min(1.38, Math.max(0.24, pitch + dy));
  zoom = Math.min(2.3, Math.max(0.52, zoom * z));
  dirty = true;
}
map.onpointerdown = (e) => {
  map.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, 0];
};
map.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  drag = [e.clientX, e.clientY, drag[2] + Math.hypot(dx, dy)];
  adjust(-dx * 0.008, dy * 0.007, 1);
};
map.onpointercancel = () => (drag = null);
map.onpointerup = (e) => {
  if (drag && drag[2] < 6) {
    let dist = Infinity;
    centers.forEach(([x, y], i) => {
      const r = Math.hypot(e.offsetX - x, e.offsetY - y);
      if (r < dist && r < Math.max(45, scale * 95)) {
        selected = i;
        dist = r;
      }
    });
    inspect();
    dirty = true;
  }
  drag = null;
};
map.onwheel = (e) => {
  e.preventDefault();
  adjust(0, 0, Math.exp(-e.deltaY * 0.001));
};
map.onkeydown = (e) => {
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    adjust(
      { ArrowLeft: -0.14, ArrowRight: 0.14 }[e.key] || 0,
      { ArrowUp: 0.1, ArrowDown: -0.1 }[e.key] || 0,
      1,
    );
  }
};
$("reset").onclick = () => {
  yaw = 0.29;
  pitch = 0.72;
  zoom = 1;
  dirty = true;
};
$("more").onclick = () => adjust(0, 0, 1.15);
$("less").onclick = () => adjust(0, 0, 1 / 1.15);
function motion() {
  $("motion").textContent = paused ? "Resume motion" : "Pause motion";
}
$("motion").onclick = () => {
  paused = !paused;
  motion();
};
motion();
new ResizeObserver(() => (dirty = true)).observe(map);
requestAnimationFrame(animate);
async function poll() {
  const id = epoch;
  if (!demo() && !document.hidden) {
    let s = null;
    try {
      const res = await fetch("/api/challenge/status", {
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) s = await res.json();
    } catch {}
    if (id === epoch) {
      statusData = s;
      update();
      syncRun();
    }
  }
  setTimeout(poll, 800);
}
function update() {
  $("badge").textContent = demo()
    ? "Simulated"
    : statusData?.phase || "Unavailable";
  $("notice").textContent = demo()
    ? "Practice uses sample network values and local footage. No lab measurements are recorded."
    : !statusData
      ? "Waiting for the local dashboard."
      : liveNow()
        ? "Live Challenge telemetry · Frame analysis samples one stream at a time."
        : "Start a run in Challenge to see live data. Hardware status is shown when available.";
  inspect();
  dirty = true;
}
function route() {
  epoch++;
  statusData = null;
  $("network").hidden = analysis();
  $("analysis").hidden = !analysis();
  $("title").textContent = analysis()
    ? "Frame analysis"
    : "Network digital twin";
  document
    .querySelectorAll(".tabs a")
    .forEach((a) =>
      a.classList.toggle(
        "active",
        a.hash === (analysis() ? "#analysis" : "#network"),
      ),
    );
  update();
  resetVideo();
}
window.onhashchange = route;
$("mode").onchange = route;
