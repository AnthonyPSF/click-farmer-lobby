// Enlace de Google Drive al ClickFarmer.exe. Mientras esté vacío, el botón muestra un aviso.
const DOWNLOAD_URL = "https://drive.google.com/drive/folders/1WZxqjJK3UsEwRIzOeo4SxF1R-oIyf3IA?usp=sharing";

// Mismos datos que Balance.CROPS, CROP_ANIM_FPS y CROP_COLORS del juego. "clicks" es solo para la franja del lobby.
const CROPS = {
  carrot:     { fps: 8,  speed: 140, value: 2,   clicks: 1, color: [1.0, 0.55, 0.15] },
  radish:     { fps: 8,  speed: 165, value: 9,   clicks: 2, color: [0.95, 0.3, 0.45] },
  tomato:     { fps: 12, speed: 120, value: 32,  clicks: 3, color: [0.9, 0.15, 0.1] },
  watermelon: { fps: 8,  speed: 70,  value: 150, clicks: 6, color: [0.2, 0.65, 0.2], size: 1.5 },
};
const SPAWN_FPS = 12, DEATH_FPS = 20;
// Multiplicadores de los dorados (Balance.GOLDEN_*).
const GOLDEN = { value: 5, hp: 1.5, speed: 1.3 };

// Tiras horizontales de cuadros de 32 px: assets/crops/<cultivo>_<normal|golden>_<spawn|move|death>.png
const stripUrl = (id, golden, anim) => `assets/crops/${id}_${golden ? "golden" : "normal"}_${anim}.png`;
const FRAMES = new Map(); // url -> número de cuadros (ancho / 32), leído al cargar cada tira
const stripsReady = Promise.all(
  Object.keys(CROPS).flatMap((id) => [false, true].flatMap((g) => ["spawn", "move", "death"].map((anim) => {
    const url = stripUrl(id, g, anim), img = new Image();
    img.src = url;
    return img.decode().then(() => FRAMES.set(url, img.naturalWidth / 32), () => FRAMES.set(url, 1));
  }))),
);
const MOVE_FRAMES = { carrot: 4, radish: 4, tomato: 4, watermelon: 6 };

function spriteVars(el, id, golden, anim = "move") {
  const url = stripUrl(id, golden, anim);
  el.style.setProperty("--src", `url("${url}")`);
  el.style.setProperty("--frames", FRAMES.get(url) ?? MOVE_FRAMES[id]);
  el.style.setProperty("--fps", anim === "move" ? CROPS[id].fps : anim === "spawn" ? SPAWN_FPS : DEATH_FPS);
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
// Copia de los efectos de la partida (Crop, gameplay, ClickRing, CoinFx, floating_text): cursor y anillo
// del clic, destello blanco, squash, empujón, barra de vida, animaciones de aparición y muerte, estallido
// de partículas, texto "+$", monedas que vuelan al contador, destellos de los dorados y sacudida.
const field = document.getElementById("field");
const moneyEl = document.getElementById("money");
const coinIcon = document.querySelector(".hud-money img");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const CLICK_RADIUS = 10; // Balance.BASE_CLICK_RADIUS
const HIT_RADIUS = 34;   // Crop.HIT_RADIUS
const SCALE = 3;         // Crop.SPRITE_SCALE
const FLASH_TIME = 0.12, SQUASH_TIME = 0.18, TURN_SPEED = 3;
const GOLD = [1.0, 0.85, 0.2];
const rgba = ([r, g, b], a = 1) => `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
const rand = (a, b) => a + Math.random() * (b - a);
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
// Tween.TRANS_ELASTIC + EASE_OUT
const elasticOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1);

// Escenario: capa trasera (destellos de los dorados), cultivos y capa delantera (anillos, partículas, vida).
const stage = document.createElement("div");
stage.className = "stage";
const back = document.createElement("canvas"), front = document.createElement("canvas");
back.className = front.className = "fx";
stage.append(back);
field.append(stage);
const bctx = back.getContext("2d"), fctx = front.getContext("2d");
let W = field.clientWidth, H = field.clientHeight;
const PAD_TOP = 140, PAD_BOTTOM = 40; // las capas sobresalen del campo para que las partículas no se corten
new ResizeObserver(() => {
  W = field.clientWidth; H = field.clientHeight;
  const dpr = devicePixelRatio || 1;
  for (const c of [back, front]) {
    c.width = W * dpr; c.height = (H + PAD_TOP + PAD_BOTTOM) * dpr;
    c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, PAD_TOP * dpr);
  }
  updateCursor(); // la escala cambia al cruzar el corte de escritorio
}).observe(field);

// Escala de la página (zoom de style.css): píxeles en pantalla por píxel de la franja.
const zoomOf = () => stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;

// Cursor de la partida: punto central y anillo del radio de clic (el cursor no se escala con la página).
let cursorRing = 0;
function updateCursor() {
  const ring = Math.max(6, Math.round(CLICK_RADIUS * zoomOf()));
  if (ring === cursorRing) return;
  cursorRing = ring;
  const px = ring * 2 + 8, c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d"), img = g.createImageData(px, px), mid = px / 2 - 0.5;
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const d = Math.hypot(x - mid, y - mid);
    const col = d <= 3 ? [255, 255, 255, 255] : d <= 4.5 ? [0, 0, 0, 204]
      : Math.abs(d - ring) <= 1 ? [255, 255, 255, 230]
      : Math.abs(d - ring) <= 2 ? [0, 0, 0, 153] : null;
    if (col) img.data.set(col, (y * px + x) * 4);
  }
  g.putImageData(img, 0, 0);
  field.style.cursor = `url(${c.toDataURL()}) ${px / 2} ${px / 2}, crosshair`;
}
updateCursor();

// ---------- Efectos ----------
const rings = [], particles = [], sparkles = [];
let shakeAmp = 0, shakeLeft = 0, shakeDur = 0.1;

// ClickRing: anillo del radio de clic que crece ×1.35 y se desvanece en 0.25 s.
const ring = (x, y) => rings.push({ x, y, t: 0 });

// gameplay._burst: 12 cuadros a la vez, en todas direcciones, con gravedad.
function burst(x, y, color) {
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, v = rand(80, 220);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 300, size: rand(3, 6), life: 0.6, t: 0, color });
  }
}

// floating_text: aparece con rebote, sube 60 px y se desvanece en la segunda mitad.
function floatText(text, golden, x, y) {
  const el = document.createElement("span");
  el.className = "float-text" + (golden ? " golden" : "");
  el.textContent = text;
  el.style.left = x + "px";
  el.style.top = y + "px";
  stage.append(el);
  const life = 900;
  el.animate([{ scale: 0.6 }, { scale: 1 }], { duration: 120, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "forwards" });
  el.animate([{ translate: "-50% -50%" }, { translate: "-50% calc(-50% - 60px)" }], { duration: life, fill: "forwards" });
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: life / 2, delay: life / 2, fill: "forwards" })
    .finished.then(() => el.remove());
}

// CoinFx.fly: la moneda salta un poco y vuela al contador de dinero de la barra.
function coins(x, y, n) {
  // Coordenadas de pantalla pasadas a las de la página escalada, donde viven las monedas.
  const z = zoomOf(), f = stage.getBoundingClientRect(), t = coinIcon.getBoundingClientRect();
  const fx = f.left / z + x, fy = f.top / z + y, tx = (t.left + t.width / 2) / z, ty = (t.top + t.height / 2) / z;
  const at = (px, py, s = 1) => ({ transform: `translate(${px - 6}px, ${py - 6}px) scale(${s})` });
  for (let i = 0; i < n; i++) {
    const el = document.createElement("span");
    el.className = "coin";
    document.body.append(el);
    const a = Math.random() * Math.PI * 2, r = rand(16, 40);
    const bx = fx + Math.cos(a) * r, by = fy + Math.sin(a) * r;
    el.animate([at(fx, fy), at(bx, by)], { duration: 120, easing: "cubic-bezier(0.5, 1, 0.89, 1)", fill: "forwards" }).finished
      .then(() => el.animate([at(bx, by), at(tx, ty, 0.5)], { duration: 400, easing: "cubic-bezier(0.32, 0, 0.67, 0)", fill: "forwards" }).finished)
      .then(() => el.remove());
  }
}

// Sacudida leve: mueve cultivos y efectos, no la barra ni el fondo.
function shake(amp, dur) {
  if (reduceMotion) return;
  const current = shakeLeft > 0 ? shakeAmp * (shakeLeft / shakeDur) : 0;
  if (amp < current) return;
  shakeAmp = amp; shakeDur = Math.max(dur, 0.01); shakeLeft = shakeDur;
}

// ---------- Cultivos ----------
const NAMES = { carrot: "zanahoria", radish: "rábano", tomato: "tomate", watermelon: "sandía" };
// [cultivo, dorado, posición inicial como fracción del ancho]
const PARADE = [
  ["carrot", false, 0.05], ["radish", false, 0.2], ["tomato", false, 0.35], ["carrot", false, 0.5],
  ["watermelon", false, 0.65], ["radish", false, 0.8], ["carrot", true, 0.92], ["watermelon", true, 0.28],
];
const walkers = [];
let money = 0;

class Walker {
  constructor(id, golden, at) {
    this.id = id;
    this.golden = golden;
    this.c = CROPS[id];
    this.scale = SCALE * (this.c.size ?? 1);
    this.hitRadius = HIT_RADIUS * (this.c.size ?? 1);
    this.speed = reduceMotion ? 0 : this.c.speed * (golden ? GOLDEN.speed : 1);
    this.hpMax = Math.ceil(this.c.clicks * (golden ? GOLDEN.hp : 1));
    // Zanahoria y rábano tienen la punta hacia abajo; tomate y sandía, las hojas arriba (Crop._rot_offset).
    this.rotOffset = id === "tomato" || id === "watermelon" ? Math.PI / 2 : -Math.PI / 2;
    this.sparkleAcc = 0;

    this.el = document.createElement("button");
    this.el.type = "button";
    this.el.className = "walker";
    this.el.setAttribute("aria-label", `Cosechar ${NAMES[id]}${golden ? " dorada" : ""}`);
    this.sprite = document.createElement("span");
    this.sprite.className = "sprite";
    this.sprite.style.setProperty("--s", this.scale);
    this.el.append(this.sprite);
    // Teclado: Enter o Espacio golpean al cultivo (los clics del mouse los gestiona el campo).
    this.el.addEventListener("click", (e) => {
      if (e.detail !== 0 || !this.hittable) return;
      ring(this.x, this.y);
      this.hit();
    });
    this.sprite.addEventListener("animationend", () => this.onAnimationEnd());
    stage.append(this.el);
    this.spawn(at * W, true);
  }

  get hittable() { return this.state === "move"; }

  // Brota en x con la animación de aparición; `walking` lo pone ya caminando (al cargar la página).
  spawn(x, walking = false) {
    this.x = x;
    this.y = rand(this.hitRadius, H - this.hitRadius * 0.8);
    this.angle = this.target = rand(-0.3, 0.3);
    this.kickX = this.kickY = 0;
    this.changeIn = 0;
    this.hp = this.hpMax;
    this.flash = 0;
    this.squashT = 1;
    this.el.hidden = false;
    this.play(walking ? "move" : "spawn");
  }

  play(anim) {
    this.state = anim;
    spriteVars(this.sprite, this.id, this.golden, anim);
    this.sprite.classList.toggle("once", anim !== "move");
    this.sprite.style.animation = "none";
    void this.sprite.offsetWidth; // reinicia la animación de cuadros
    this.sprite.style.animation = "";
  }

  onAnimationEnd() {
    if (this.state === "spawn") this.play("move");
    else if (this.state === "death") {
      this.state = "gone";
      this.el.hidden = true;
      // Vuelve a brotar en otro punto del campo.
      setTimeout(() => this.spawn(rand(0.05, 0.75) * W), rand(1200, 3000));
    }
  }

  hit(damage = 1) {
    if (!this.hittable) return;
    this.hp -= damage;
    this.flash = 1;
    if (this.hp <= 0) {
      this.die();
      return;
    }
    this.squashT = 0;
    // desvío + pequeño empujón
    this.target += rand(-Math.PI / 4, Math.PI / 4);
    const a = Math.random() * Math.PI * 2;
    this.kickX = Math.cos(a) * 90;
    this.kickY = Math.sin(a) * 90;
  }

  die() {
    this.squashT = 1;
    this.play("death");
    const gain = this.c.value * (this.golden ? GOLDEN.value : 1);
    money += gain;
    moneyEl.textContent = "$ " + money.toLocaleString("en-US");
    floatText("+$" + gain.toLocaleString("en-US"), this.golden, this.x, this.y - 30);
    burst(this.x, this.y, this.golden ? GOLD : this.c.color);
    coins(this.x, this.y, this.golden ? 4 : 2);
    if (this.golden) shake(5, 0.25);
  }

  update(dt) {
    if (this.state === "gone") return;
    this.flash = Math.max(0, this.flash - dt / FLASH_TIME);
    this.squashT = Math.min(1, this.squashT + dt / SQUASH_TIME);
    if (this.state === "move") {
      this.changeIn -= dt;
      if (this.changeIn <= 0) {
        this.changeIn = rand(0.8, 1.8);
        this.target += rand(-Math.PI / 6, Math.PI / 6);
      }
      // En la franja siempre avanzan hacia la derecha: el rumbo se queda dentro de ±35°.
      this.target = Math.max(-0.6, Math.min(0.6, this.target));
      this.angle = lerpAngle(this.angle, this.target, Math.min(1, TURN_SPEED * dt));
      const k = Math.exp(-8 * dt);
      this.kickX *= k;
      this.kickY *= k;
      this.x += (Math.cos(this.angle) * this.speed + this.kickX) * dt;
      this.y += (Math.sin(this.angle) * this.speed + this.kickY) * dt;
      const lo = this.hitRadius, hi = H - this.hitRadius * 0.8;
      if (this.y < lo) { this.y = lo; this.target = Math.abs(this.target); }
      else if (this.y > hi) { this.y = hi; this.target = -Math.abs(this.target); }
      if (this.x > W + this.hitRadius * 2) this.x = -this.hitRadius * 2; // sale por la derecha, entra por la izquierda
    }
    const half = 16 * this.scale;
    this.el.style.transform = `translate(${this.x - half}px, ${this.y - half}px)`;
    // Squash & stretch: se ensancha y se aplasta a lo alto, y vuelve con rebote elástico.
    const e = elasticOut(this.squashT);
    this.sprite.style.transform = `rotate(${this.angle + this.rotOffset}rad) scale(${1.3 - 0.3 * e}, ${0.75 + 0.25 * e})`;
    // Destello blanco del shader de la partida: mix(color, blanco, flash).
    this.sprite.style.filter = this.flash > 0 ? `invert(1) brightness(${1 - this.flash}) invert(1)` : "";
    if (this.golden && this.state !== "death") this.sparkle(dt);
  }

  // Crop._add_sparkles: 6 destellos dorados cada 0.9 s alrededor del cultivo, detrás de él.
  sparkle(dt) {
    this.sparkleAcc += (dt * 6) / 0.9;
    for (; this.sparkleAcc >= 1; this.sparkleAcc--) {
      const r = 30 * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      const d = rand(-Math.PI / 4, Math.PI / 4), v = rand(5, 20);
      sparkles.push({ x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r, vx: Math.cos(d) * v, vy: Math.sin(d) * v, g: -20, size: rand(2, 4), life: 0.9, t: 0 });
    }
  }

  // Barra de vida mini (solo si tiene más de 1 de vida y ya recibió daño).
  drawHp(g) {
    if (this.state !== "move" && this.state !== "spawn") return;
    if (this.hpMax <= 1 || this.hp >= this.hpMax) return;
    const w = 44, x = this.x - w / 2, y = this.y - this.hitRadius - 22, f = Math.max(0, this.hp / this.hpMax), m = 1 - f;
    g.fillStyle = "rgba(0, 0, 0, 0.75)";
    g.fillRect(x - 1.5, y - 1.5, w + 3, 9);
    g.fillStyle = rgba([0.25, 0.1, 0.1]);
    g.fillRect(x, y, w, 6);
    g.fillStyle = rgba([0.4 + 0.55 * m, 0.9 - 0.65 * m, 0.3 - 0.1 * m]);
    g.fillRect(x, y, w * f, 6);
  }
}

// Clic de la partida: anillo en el punto y daño a todo cultivo que toque el radio.
field.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault(); // sin foco ni selección de texto al hacer clic
  const z = zoomOf(), r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / z, y = (e.clientY - r.top) / z;
  ring(x, y);
  for (const w of walkers)
    if (w.hittable && Math.hypot(w.x - x, w.y - y) <= CLICK_RADIUS + w.hitRadius) w.hit();
});

function drawParticles(g, list, dt, color) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.t += dt;
    if (p.t >= p.life) { list.splice(i, 1); continue; }
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    g.fillStyle = color(p);
    g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  for (const w of walkers) w.update(dt);

  let ox = 0, oy = 0;
  if (shakeLeft > 0) {
    shakeLeft = Math.max(shakeLeft - dt, 0);
    const k = shakeAmp * (shakeLeft / shakeDur);
    ox = rand(-1, 1) * k;
    oy = rand(-1, 1) * k;
  }
  stage.style.transform = ox || oy ? `translate(${ox}px, ${oy}px)` : "";

  for (const g of [bctx, fctx]) g.clearRect(0, -PAD_TOP, W, H + PAD_TOP + PAD_BOTTOM);
  drawParticles(bctx, sparkles, dt, (p) => rgba([1, 0.9, 0.3], 0.72 * (1 - p.t / p.life)));
  for (const w of walkers) w.drawHp(fctx);
  drawParticles(fctx, particles, dt, (p) => rgba(p.color));
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt / 0.25;
    if (r.t >= 1) { rings.splice(i, 1); continue; }
    fctx.globalAlpha = 1 - r.t;
    fctx.beginPath();
    fctx.arc(r.x, r.y, CLICK_RADIUS * (1 + 0.35 * r.t), 0, Math.PI * 2);
    fctx.lineWidth = 4;
    fctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
    fctx.stroke();
    fctx.lineWidth = 2;
    fctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    fctx.stroke();
    fctx.globalAlpha = 1;
  }
  requestAnimationFrame(frame);
}

stripsReady.then(() => {
  W = field.clientWidth;
  H = field.clientHeight;
  for (const [id, golden, at] of PARADE) walkers.push(new Walker(id, golden, at));
  stage.append(front); // la capa delantera va encima de los cultivos
  renderCrops(toggle.getAttribute("aria-pressed") === "true"); // ya con el número real de cuadros
  requestAnimationFrame(frame);
});
