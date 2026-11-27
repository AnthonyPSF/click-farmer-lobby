// Enlace de Google Drive al ClickFarmer.exe. Mientras esté vacío, el botón muestra un aviso.
const DOWNLOAD_URL = "";

// Mismos datos que Balance.CROPS y CROP_ANIM_FPS del juego. "clicks" es solo para la franja del lobby.
const CROPS = {
  carrot:     { frames: 4, fps: 8, speed: 140, value: 2,   clicks: 1 },
  radish:     { frames: 4, fps: 8, speed: 165, value: 9,   clicks: 2 },
  tomato:     { frames: 4, fps: 8, speed: 120, value: 32,  clicks: 3 },
  watermelon: { frames: 6, fps: 8, speed: 70,  value: 150, clicks: 6, size: 1.5 },
};
// Multiplicadores de los dorados (Balance.GOLDEN_*).
const GOLDEN = { value: 5, hp: 1.5, speed: 1.3 };

function spriteVars(el, id, golden) {
  const c = CROPS[id];
  el.style.setProperty("--src", `url("assets/crops/${id}_${golden ? "golden" : "normal"}.png")`);
  el.style.setProperty("--frames", c.frames);
  el.style.setProperty("--fps", c.fps);
}

// ---------- Descarga ----------
const dl = document.getElementById("download");
if (DOWNLOAD_URL) {
  dl.href = DOWNLOAD_URL;
  dl.target = "_blank";
} else {
  dl.setAttribute("aria-disabled", "true");
  document.getElementById("download-note").hidden = false;
  dl.addEventListener("click", (e) => e.preventDefault());
}

// ---------- Tarjetas de cultivos ----------
// Altura real de la barra superior (cambia si el menú se parte en dos líneas), para scroll-padding-top.
const hud = document.querySelector(".hud");
new ResizeObserver(() => document.documentElement.style.setProperty("--hud-h", `${hud.offsetHeight}px`)).observe(hud);

const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(1));
function renderCrops(golden) {
  for (const card of document.querySelectorAll(".crop")) {
    spriteVars(card.querySelector(".sprite"), card.dataset.crop, golden);
    const hp = card.querySelector("[data-hp]");
    const value = card.querySelector("[data-value]");
    const speed = card.querySelector("[data-speed]");
    hp.textContent = fmt(+hp.dataset.hp * (golden ? GOLDEN.hp : 1));
    value.textContent = "$" + fmt(+value.dataset.value * (golden ? GOLDEN.value : 1));
    speed.textContent = fmt(+speed.dataset.speed * (golden ? GOLDEN.speed : 1));
  }
  document.getElementById("crops").classList.toggle("golden", golden);
}
const toggle = document.getElementById("golden-toggle");
toggle.addEventListener("click", () => {
  const golden = toggle.getAttribute("aria-pressed") !== "true";
  toggle.setAttribute("aria-pressed", String(golden));
  toggle.textContent = golden ? "Ver normales" : "Ver dorados";
  renderCrops(golden);
});
renderCrops(false);

// ---------- Franja de cultivos que se pueden cosechar ----------
const field = document.getElementById("field");
const moneyEl = document.getElementById("money");
let money = 0;
const PARADE = [
  ["carrot", false, 0], ["radish", false, 3], ["tomato", false, 6], ["carrot", false, 9],
  ["watermelon", false, 2], ["radish", false, 12], ["carrot", true, 15], ["watermelon", true, 11],
];
// Distancia aproximada que recorre cada cultivo: el ancho de la ventana más los márgenes de la animación.
const travel = () => window.innerWidth + 200;

for (const [id, golden, delay] of PARADE) {
  const c = CROPS[id];
  const w = document.createElement("button");
  w.type = "button";
  w.className = "walker";
  w.setAttribute("aria-label", `Cosechar ${id === "watermelon" ? "sandía" : id}${golden ? " dorada" : ""}`);
  const speed = c.speed * (golden ? GOLDEN.speed : 1);
  w.style.setProperty("--dur", (travel() / speed).toFixed(1) + "s");
  w.style.setProperty("--delay", -delay + "s");
  const s = document.createElement("span");
  s.className = "sprite";
  spriteVars(s, id, golden);
  if (c.size) s.style.setProperty("--s", 3 * c.size);
  w.append(s);
  let hits = 0;
  const clicks = Math.ceil(c.clicks * (golden ? GOLDEN.hp : 1));
  w.addEventListener("click", () => {
    if (w.classList.contains("popped")) return;
    hits += 1;
    // Conserva la rotación del sprite (--tilt en style.css) durante el golpe.
    const tilt = getComputedStyle(s).getPropertyValue("--tilt").trim();
    s.animate([{ transform: `rotate(${tilt}) scale(1.15, 0.85)` }, { transform: `rotate(${tilt})` }], { duration: 120 });
    if (hits < clicks) return;
    hits = 0;
    const gain = c.value * (golden ? GOLDEN.value : 1);
    money += gain;
    moneyEl.textContent = "$ " + money.toLocaleString("en-US");
    const r = w.getBoundingClientRect(), f = field.getBoundingClientRect();
    const loot = document.createElement("span");
    loot.className = "loot";
    loot.textContent = "+$" + gain;
    loot.style.left = r.left - f.left + r.width / 2 - 20 + "px";
    loot.style.top = r.top - f.top - 10 + "px";
    field.append(loot);
    loot.addEventListener("animationend", () => loot.remove());
    w.classList.add("popped");
  });
  // Vuelve a brotar en la siguiente vuelta.
  w.addEventListener("animationiteration", (e) => { if (e.target === w) w.classList.remove("popped"); });
  field.append(w);
}
