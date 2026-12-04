"use strict";

const get = id => document.getElementById(id);
const canvas = get("track");
const ctx = canvas.getContext("2d");
const stage = canvas.parentElement;
const lanes = [-3.6, 0, 3.6];
const keys = new Set();
let width, height, focal, horizon;
let mode = "ready", distance = 0, scenery = 0, player = 0, lean = 0;
let obstacles = [], nextBarrier = 35, previousFrame = 0;
const maxLevel = 100;
let level = 1, levelStart = 0, checkpointCoins = 0;
let coins = 0, pickups = [], profile = null;
let audio, soundOn = false;
let best = 0;
try { best = Math.max(0, Number(localStorage.getItem("neon-drift-best")) || 0); } catch {}

function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  ctx.setTransform(density, 0, 0, density, 0, 0);
  focal = Math.min(width * .89, height * .94);
  horizon = height * .42;
}
new ResizeObserver(resize).observe(canvas);
resize();

function project(x, y, z) {
  const scale = focal / z;
  return [width / 2 + x * scale, horizon + (3.5 - y) * scale];
}

function polygon(points, fill) {
  ctx.beginPath();
  for (const [index, point] of points.entries()) {
    const [x, y] = project(...point);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function strip(x1, x2, near, far, fill) {
  polygon([[x1,0,near],[x2,0,near],[x2,0,far],[x1,0,far]], fill);
}

function box(x, y, z, w, h, d, colors) {
  const left = x - w / 2, right = x + w / 2, far = z + d, top = y + h;
  polygon([[left,y,z],[left,y,far],[left,top,far],[left,top,z]], colors[0]);
  polygon([[right,y,z],[right,y,far],[right,top,far],[right,top,z]], colors[0]);
  polygon([[left,top,z],[left,top,far],[right,top,far],[right,top,z]], colors[1]);
  polygon([[left,y,z],[left,top,z],[right,top,z],[right,y,z]], colors[2]);
}

function noise(index) {
  const value = Math.sin(index * 127.1 + 9.2) * 43758.5453;
  return value - Math.floor(value);
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#09091d");
  sky.addColorStop(.43, "#482052");
  sky.addColorStop(.72, "#13132d");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 105; i++) {
    ctx.fillStyle = i % 7 === 0 ? "#eeb6fdaa" : "#e8d9ff54";
    ctx.fillRect(noise(i) * width, noise(i + 160) * horizon, i % 7 === 0 ? 2 : 1, 1);
  }
  const sunX = width * .74, sunY = horizon * .72, radius = Math.min(width, height) * .12;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, radius * 2.6);
  glow.addColorStop(0, "#fc60b978");
  glow.addColorStop(1, "#fc60b900");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - radius * 3, sunY - radius * 3, radius * 6, radius * 6);
  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius, 0, Math.PI * 2);
  ctx.clip();
  const sun = ctx.createLinearGradient(0, sunY - radius, 0, sunY + radius);
  sun.addColorStop(0, "#ffe09a");
  sun.addColorStop(1, "#f244a3");
  ctx.fillStyle = sun;
  for (let band = 0; band < 12; band++) {
    ctx.fillRect(sunX - radius, sunY - radius + band * radius / 6, radius * 2, radius / 6 * (1 - band * .046));
  }
  ctx.restore();
}

function drawStreet() {
  strip(-160,160,1,190,"#151329");
  strip(-5.7,5.7,1,190,"#191932");
  for (const edge of [-5.7, 5.7]) {
    strip(edge - .24,edge + .24,1,190,"#255269");
    strip(edge - .055,edge + .055,1,190,"#68fff0");
  }
  for (let segment = 0; segment < 33; segment++) {
    const z = 1 + segment * 6 - scenery % 6;
    if (z < 1) continue;
    strip(-5.6,5.6,z,z + .06,"#383050");
    for (const divider of [-1.8, 1.8]) strip(divider - .035,divider + .035,z,z + 2.3,"#a19ac288");
    strip(-25,-5.95,z,z + .08,"#363054");
    strip(5.95,25,z,z + .08,"#363054");
  }
  const row = Math.floor(scenery / 9);
  for (let i = 24; i >= 0; i--) {
    const z = 3 + i * 9 - scenery % 9;
    if (z < 2) continue;
    for (const side of [-1, 1]) {
      const seed = (row + i) * 3 + side;
      const x = side * (9.5 + noise(seed) * 3);
      const top = 3 + noise(seed + 390) * 12;
      const buildingWidth = 2.5 + noise(seed + 621) * 2.3;
      box(x,0,z,buildingWidth,top,7,["#181732","#3b2c57","#211b3b"]);
      const accent = seed % 3 === 0 ? "#ff6cc9" : "#58dbc9";
      polygon([[x-buildingWidth/2,top,z],[x+buildingWidth/2,top,z],[x+buildingWidth/2,top-.07,z],[x-buildingWidth/2,top-.07,z]], accent);
      for (let floor = 1; floor < top - .4; floor += 1.15) {
        for (let window = -1; window <= 1; window++) {
          if (noise(seed * 11 + floor * 8 + window) < .4) continue;
          const wx = x + window * buildingWidth * .27;
          polygon([[wx-.22,floor,z],[wx+.22,floor,z],[wx+.22,floor+.14,z],[wx-.22,floor+.14,z]], accent + "9a");
        }
      }
    }
  }
}

function drawBarrier(obstacle) {
  const z = obstacle.at - distance + 7;
  if (z < 1.2 || z > 190) return;
  box(obstacle.x,.12,z,2.55,1.25,.95,["#9b245f","#ff83ca","#511941"]);
  box(obstacle.x,1.13,z-.05,2.55,.12,.12,["#ff87c9","#ffcfeb","#ff6dad"]);
  for (const tick of [-.72, 0, .72]) {
    const x = obstacle.x + tick;
    polygon([[x-.25,.35,z-.05],[x+.04,.35,z-.05],[x+.38,.96,z-.05],[x+.09,.96,z-.05]], "#ff66b8");
  }
}

function drawCoin(coin) {
  const z = coin.at - distance + 7;
  if (z < 1.2 || z > 190) return;
  const [x, y] = project(coin.x, .9 + Math.sin(scenery * .16 + coin.at) * .13, z);
  const radius = focal * .46 / z;
  const horizontal = radius * (.25 + .75 * Math.abs(Math.cos(scenery * .14 + coin.at)));
  ctx.beginPath();
  ctx.ellipse(x, y, horizontal, radius, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd95b";
  ctx.fill();
  ctx.strokeStyle = "#fff1ae";
  ctx.lineWidth = Math.max(1, radius * .14);
  ctx.stroke();
}

function drawCraft() {
  const x = player, nose = x + lean * .38;
  polygon([[x-1.25,.02,5.9],[x+1.25,.02,5.9],[nose+.6,.02,9.8],[nose-.6,.02,9.8]], "#52fff45b");
  polygon([[x-1.07,.4,6.3],[x+1.07,.4,6.3],[nose+.33,.62,10.6],[nose-.33,.62,10.6]], "#5eece4");
  polygon([[x-.8,.46,6.35],[x+.8,.46,6.35],[nose+.51,.96,7.2],[nose+.24,1.03,9.77],[nose-.24,1.03,9.77],[nose-.51,.96,7.2]], "#d6caff");
  polygon([[x-.51,.8,6.85],[x+.51,.8,6.85],[nose+.25,1.19,8.1],[nose-.25,1.19,8.1]], "#32275d");
  box(x,.32,6.19,1.38,.18,.24,["#805fbd","#80fff6","#76fff5"]);
  for (const side of [-1,1]) {
    polygon([[x+side*.52,.38,6.22],[x+side*.84,.38,6.22],[x+side*.65,.26,5.4]], "#abfff2");
  }
}

function showDistance(id, meters) {
  get(id).firstChild.nodeValue = String(Math.floor(meters)).padStart(4, "0") + " ";
}

function levelLength() {
  return 125 + (level - 1) * 1.5;
}

function updateHud() {
  showDistance("distance", distance);
  get("level").textContent = level + " / " + maxLevel;
  get("coins").textContent = coins;
  get("level-progress").value = Math.min(1, (distance - levelStart) / levelLength());
}

function activateSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    if (audio.state === "suspended") audio.resume().catch(() => {});
  } catch {}
}

function playSound(notes, type = "sine") {
  if (!soundOn || audio?.state !== "running") return;
  notes.forEach((frequency, index) => {
    const start = audio.currentTime + index * .09;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = type;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.0001, start);
    volume.gain.exponentialRampToValueAtTime(.12, start + .015);
    volume.gain.exponentialRampToValueAtTime(.0001, start + .18);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + .19);
  });
}

function setMode(next) {
  mode = next;
  keys.clear();
  stage.classList.toggle("playing", mode === "playing");
  get("menu").hidden = mode === "playing";
  get("pause").disabled = mode !== "playing";
  get("player-fields").hidden = mode !== "ready";
  get("player-fields").disabled = mode !== "ready";
  get("contact").hidden = mode !== "crashed";
  if (mode === "playing") {
    get("pause").focus({preventScroll:true});
    return;
  }
  const paused = mode === "paused";
  const won = mode === "won";
  get("kicker").textContent = paused ? "RACE PAUSED" : won ? "ALL 100 LEVELS CLEARED" : "GAME OVER";
  get("title").textContent = paused ? "PAUSED" : won ? "VICTORY" : "CRASHED";
  get("message").textContent = paused
    ? "Resume level " + level + " when you’re ready."
    : won
      ? profile.name + " from " + profile.state + " finished with " + coins + " coins."
      : profile.name + ", you reached level " + level + " and collected " + coins + " coins.";
  get("action").textContent = paused ? "Resume race" : won ? "Play from level 1" : "Retry level";
  get("announcement").textContent = get("kicker").textContent + ". " + get("message").textContent;
  get("action").focus({preventScroll:true});
}

function resetLevel() {
  distance = scenery = levelStart;
  player = lean = 0;
  coins = checkpointCoins;
  nextBarrier = levelStart + 35;
  obstacles = [];
  pickups = [{at: levelStart + 15, x: 0}];
  updateHud();
}

function startRace() {
  if (mode === "ready" || mode === "won") {
    level = 1;
    levelStart = checkpointCoins = 0;
  }
  if (mode !== "paused") resetLevel();
  setMode("playing");
  playSound([392, 523, 659]);
}

function advance(dt) {
  const difficulty = (level - 1) / (maxLevel - 1);
  const speed = 19 + 23 * difficulty;
  const direction = Number(keys.has("ArrowRight") || keys.has("d")) - Number(keys.has("ArrowLeft") || keys.has("a"));
  lean += (direction - lean) * Math.min(1,dt * 10);
  player = Math.max(-4.65,Math.min(4.65,player + direction * dt * 10));
  distance += speed * dt;
  scenery = distance;
  const finish = levelStart + levelLength();
  while (nextBarrier < Math.min(distance + 155, finish - 12)) {
    const blocked = Math.floor(Math.random() * lanes.length);
    obstacles.push({at:nextBarrier,x:lanes[blocked]});
    const safe = (blocked + (Math.random() < .5 ? 1 : 2)) % lanes.length;
    if (level > 3 && Math.random() < .12 + difficulty * .83) {
      obstacles.push({at:nextBarrier,x:lanes[3 - blocked - safe]});
    }
    pickups.push({at:nextBarrier - 5,x:lanes[safe]});
    pickups.push({at:nextBarrier,x:lanes[safe]});
    nextBarrier += speed * (1.6 - .75 * difficulty + Math.random() * .22);
  }
  obstacles = obstacles.filter(obstacle => obstacle.at > distance - 8);
  pickups = pickups.filter(coin => {
    if (Math.abs(coin.at - distance) < 1.4 && Math.abs(coin.x - player) < 1.05) {
      coins++;
      playSound([880, 1320]);
      return false;
    }
    return coin.at > distance - 5;
  });
  updateHud();
  if (obstacles.some(obstacle => Math.abs(obstacle.at - distance - 1) < 1.4 && Math.abs(obstacle.x - player) < 1.86)) {
    saveBest();
    playSound([165, 110, 65], "triangle");
    setMode("crashed");
  } else if (distance >= finish) {
    saveBest();
    playSound([523, 659, 784, 1047]);
    if (level === maxLevel) {
      setMode("won");
      return;
    }
    level++;
    levelStart = finish;
    checkpointCoins = coins;
    resetLevel();
    get("announcement").textContent = "Level " + level + " of " + maxLevel;
  }
}

function saveBest() {
  if (Math.floor(distance) <= best) return;
  best = Math.floor(distance);
  showDistance("best", best);
  try { localStorage.setItem("neon-drift-best", String(best)); } catch {}
}

function frame(time) {
  const dt = Math.min(.035,(time - (previousFrame || time)) / 1000);
  previousFrame = time;
  if (mode === "playing") advance(dt);
  if (mode === "ready" && !matchMedia("(prefers-reduced-motion: reduce)").matches) scenery += dt * 6;
  drawSky();
  drawStreet();
  for (let i = obstacles.length - 1; i >= 0; i--) {
    if (obstacles[i].at > distance) drawBarrier(obstacles[i]);
  }
  for (const coin of pickups) drawCoin(coin);
  drawCraft();
  for (let i = obstacles.length - 1; i >= 0; i--) {
    if (obstacles[i].at <= distance) drawBarrier(obstacles[i]);
  }
  requestAnimationFrame(frame);
}

get("race-form").addEventListener("submit",event => {
  event.preventDefault();
  if (mode === "playing") return;
  if (mode === "ready") {
    const fields = event.currentTarget.elements;
    const name = fields.playerName.value.trim();
    const state = fields.playerState.value.trim();
    for (const [field, value] of [[fields.playerName,name], [fields.playerState,state]]) {
      if (!value) {
        field.value = "";
        field.reportValidity();
        return;
      }
    }
    profile = {name,state};
    if (get("sound").dataset.preference !== "off") soundOn = true;
    updateSoundButton();
  }
  if (soundOn) activateSound();
  startRace();
});
function updateSoundButton() {
  get("sound").textContent = soundOn ? "Sound on" : "Sound off";
  get("sound").setAttribute("aria-pressed", String(soundOn));
}
get("sound").addEventListener("click", () => {
  soundOn = !soundOn;
  get("sound").dataset.preference = soundOn ? "on" : "off";
  updateSoundButton();
  if (soundOn) activateSound();
});
get("pause").addEventListener("click",() => setMode("paused"));
const steering = ["ArrowLeft","ArrowRight","a","d"];
window.addEventListener("keydown",event => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (steering.includes(key) && mode === "playing") {
    event.preventDefault();
    keys.add(key);
  }
  if (key === "Escape" && !event.repeat) {
    if (mode === "playing") setMode("paused");
    else if (mode === "paused") startRace();
  }
});
window.addEventListener("keyup",event => keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
window.addEventListener("blur",() => { if (mode === "playing") setMode("paused"); });
for (const [id,key] of [["left","ArrowLeft"],["right","ArrowRight"]]) {
  const button = get(id);
  button.addEventListener("pointerdown",event => {
    button.setPointerCapture(event.pointerId);
    keys.add(key);
  });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    button.addEventListener(type,() => keys.delete(key));
  }
}
showDistance("best",best);
requestAnimationFrame(frame);
