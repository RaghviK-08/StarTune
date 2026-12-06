const titleScreen = document.getElementById("titleScreen");
const playScreen = document.getElementById("playScreen");
const enterPlayBtn = document.getElementById("enterPlayBtn");
const backHomeBtn = document.getElementById("backHomeBtn");
const charPills = document.querySelectorAll(".char-pill");

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const comboEl = document.getElementById("combo");
const statusEl = document.getElementById("status");
const startBtn = document.getElementById("startBtn");
const unmuteBtn = document.getElementById("unmuteBtn");
const audioUpload = document.getElementById("audioUpload");

// Load clean lantern street background
const bgImg = new Image();
bgImg.src = "assets/street_bg.png";

let selectedChar = "duo"; // "duo" | "girl" | "boy"
let isInGame = false;
let audioCtx = null;
let mode = "youtube"; // "youtube" | "builtin" | "mp3"
let score = 0;
let combo = 0;
let customAudio = null;
let analyser = null;
let dataArray = null;

const GROUND_Y = 365;
const PLAYER_X = 185;
const SCROLL_SPEED = 420;

const player = {
  x: PLAYER_X,
  y: GROUND_Y,
  vy: 0,
  jumping: false,
  slashTimer: 0
};

let targets = [];
let damagePopups = [];
let nextSpawnTime = 0;
let lastMp3SpawnTime = 0;

const MELODY = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 698.46, 880, 698.46];
let noteIndex = 0;
let nextNoteTime = 0;

// Character selector on Main Screen
charPills.forEach((btn) => {
  btn.addEventListener("click", () => {
    charPills.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedChar = btn.dataset.char;
  });
});

// Transition: Main Screen -> Playing Screen
enterPlayBtn.addEventListener("click", () => {
  titleScreen.classList.add("hidden");
  playScreen.classList.remove("hidden");
  isInGame = true;
  mode = "youtube";
  resetGame();

  if (window.ytPlayer && typeof window.ytPlayer.playVideo === "function") {
    window.ytPlayer.unMute();
    window.ytPlayer.playVideo();
    unmuteBtn.textContent = "🔇 Mute Ayanam";
    statusEl.textContent = "Playing Ayanam";
  } else {
    statusEl.textContent = "Loading Ayanam...";
  }
});

// Transition: Playing Screen -> Main Screen
backHomeBtn.addEventListener("click", () => {
  isInGame = false;
  if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === "function") {
    window.ytPlayer.pauseVideo();
  }
  if (customAudio) {
    customAudio.pause();
  }
  playScreen.classList.add("hidden");
  titleScreen.classList.remove("hidden");
});

unmuteBtn.addEventListener("click", () => {
  if (!window.ytPlayer) return;
  if (window.ytPlayer.isMuted()) {
    window.ytPlayer.unMute();
    window.ytPlayer.playVideo();
    unmuteBtn.textContent = "🔇 Mute Ayanam";
    statusEl.textContent = "Playing Ayanam";
  } else {
    window.ytPlayer.mute();
    unmuteBtn.textContent = "🔊 Unmute Ayanam";
    statusEl.textContent = "Ayanam (Muted)";
  }
});

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playSynthNote(freq, time) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, time);
  gain.gain.setValueAtTime(0.18, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(time);
  osc.stop(time + 0.36);
}

function resetGame() {
  score = 0;
  combo = 0;
  targets = [];
  damagePopups = [];
  nextSpawnTime = 0;
  lastMp3SpawnTime = 0;
  noteIndex = 0;
  updateHUD();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  comboEl.textContent = combo;
}

startBtn.addEventListener("click", () => {
  initAudio();
  mode = "builtin";
  if (customAudio) {
    customAudio.pause();
    customAudio = null;
  }
  if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === "function") {
    window.ytPlayer.pauseVideo();
  }
  resetGame();
  nextNoteTime = audioCtx.currentTime;
  statusEl.textContent = "Fantasy BGM";
});

audioUpload.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  initAudio();
  mode = "mp3";
  if (customAudio) customAudio.pause();
  if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === "function") {
    window.ytPlayer.pauseVideo();
  }

  const url = URL.createObjectURL(file);
  customAudio = new Audio(url);
  const source = audioCtx.createMediaElementSource(customAudio);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  dataArray = new Uint8Array(analyser.frequencyBinCount);

  source.connect(analyser);
  analyser.connect(audioCtx.destination);

  resetGame();
  customAudio.play();
  statusEl.textContent = file.name.slice(0, 18);
});

function getSongClock() {
  if (!isInGame) return null;
  if (mode === "youtube") {
    if (!window.ytPlayer || typeof window.ytPlayer.getCurrentTime !== "function") return null;
    const state = typeof window.ytPlayer.getPlayerState === "function" ? window.ytPlayer.getPlayerState() : -1;
    if (state !== 1) return null;
    return window.ytPlayer.getCurrentTime();
  }
  if (mode === "mp3" && customAudio) {
    return customAudio.paused ? null : customAudio.currentTime;
  }
  if (mode === "builtin" && audioCtx) {
    return audioCtx.currentTime;
  }
  return null;
}

function triggerJump() {
  if (!isInGame) return;
  if (!player.jumping) {
    player.vy = -14.5;
    player.jumping = true;
  }
  checkHit("air");
}

function triggerSlash() {
  if (!isInGame) return;
  player.slashTimer = 12;
  checkHit("ground");
}

function checkHit(type) {
  const now = getSongClock();
  if (now === null) return;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t.hit && t.type === type && Math.abs(t.hitTime - now) < 0.25) {
      t.hit = true;
      combo++;
      const dmg = Math.floor((14500 + Math.random() * 8500) * (1 + combo * 0.1));
      score += dmg;
      damagePopups.push({
        x: player.x + 45,
        y: t.y - 35,
        text: `${dmg.toLocaleString()}!`,
        alpha: 1
      });
      updateHUD();
      return;
    }
  }
}

window.addEventListener("keydown", (e) => {
  if (!isInGame) return;
  if (e.code === "KeyF" || e.code === "ArrowUp") triggerJump();
  if (e.code === "KeyJ" || e.code === "Space") {
    e.preventDefault();
    triggerSlash();
  }
});

// Draw Chibi Girl (Denim Overalls + White Tee + Long Dark Hair)
function drawChibiGirl(x, y, bounce) {
  const by = y + bounce;
  // Back hair
  ctx.fillStyle = "#2b1e24";
  ctx.beginPath();
  ctx.roundRect(x - 20, by - 46, 40, 48, 16);
  ctx.fill();

  // Denim Overalls & White Shirt
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - 13, by - 10, 26, 14);
  ctx.fillStyle = "#4b79b8";
  ctx.beginPath();
  ctx.roundRect(x - 14, by - 4, 28, 24, 6);
  ctx.fill();

  // Shoes
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - 11, by + 20, 9, 6);
  ctx.fillRect(x + 2, by + 20, 9, 6);

  // Head & Blush
  ctx.fillStyle = "#ffe0c8";
  ctx.beginPath();
  ctx.arc(x, by - 28, 21, 0, Math.PI * 2);
  ctx.fill();

  // Bangs
  ctx.fillStyle = "#2b1e24";
  ctx.beginPath();
  ctx.arc(x, by - 33, 21, Math.PI, 0);
  ctx.fill();

  // Cute Eyes & Blush
  ctx.fillStyle = "#2b1e24";
  ctx.beginPath();
  ctx.arc(x - 7, by - 26, 2.6, 0, Math.PI * 2);
  ctx.arc(x + 7, by - 26, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ff8fa3";
  ctx.beginPath();
  ctx.ellipse(x - 12, by - 22, 4, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 12, by - 22, 4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Draw Chibi Boy (White Tee + Denim Jeans + Dark Hair)
function drawChibiBoy(x, y, bounce) {
  const by = y + bounce;
  // White Tee & Denim Jeans
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(x - 14, by - 10, 28, 16, 5);
  ctx.fill();

  ctx.fillStyle = "#3b659e";
  ctx.fillRect(x - 13, by + 6, 11, 14);
  ctx.fillRect(x + 2, by + 6, 11, 14);

  // Sneakers
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - 13, by + 20, 11, 6);
  ctx.fillRect(x + 2, by + 20, 11, 6);

  // Head
  ctx.fillStyle = "#ffe0c8";
  ctx.beginPath();
  ctx.arc(x, by - 29, 21, 0, Math.PI * 2);
  ctx.fill();

  // Spiky-soft Dark Hair
  ctx.fillStyle = "#261c21";
  ctx.beginPath();
  ctx.arc(x, by - 34, 22, Math.PI * 0.95, Math.PI * 0.05);
  ctx.fill();

  // Eyes & Blush
  ctx.fillStyle = "#261c21";
  ctx.beginPath();
  ctx.arc(x - 7, by - 27, 2.6, 0, Math.PI * 2);
  ctx.arc(x + 7, by - 27, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ff8fa3";
  ctx.beginPath();
  ctx.ellipse(x - 12, by - 23, 4, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 12, by - 23, 4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPastelSlime(x, y, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y + 6, 20, Math.PI, 0);
  ctx.roundRect(x - 20, y + 4, 40, 18, 8);
  ctx.fill();

  // Glossy shine & eyes
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.ellipse(x - 8, y - 3, 6, 3, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#3e2723";
  ctx.beginPath();
  ctx.arc(x - 6, y + 9, 2.4, 0, Math.PI * 2);
  ctx.arc(x + 6, y + 9, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

function gameLoop(timestamp) {
  const now = getSongClock();

  if (isInGame) {
    if (mode === "builtin" && now !== null) {
      while (nextNoteTime < now + 1.5) {
        playSynthNote(MELODY[noteIndex % MELODY.length], nextNoteTime);
        const isAir = noteIndex % 3 === 2;
        targets.push({
          type: isAir ? "air" : "ground",
          hitTime: nextNoteTime,
          y: isAir ? GROUND_Y - 95 : GROUND_Y,
          color: noteIndex % 2 === 0 ? "#81d4fa" : "#f48fb1",
          hit: false
        });
        noteIndex++;
        nextNoteTime += 0.5;
      }
    } else if (mode === "youtube" && now !== null) {
      if (nextSpawnTime === 0) nextSpawnTime = now + 1.4;
      while (nextSpawnTime < now + 1.5) {
        const idx = Math.floor(nextSpawnTime * 2);
        const isAir = idx % 3 === 2;
        targets.push({
          type: isAir ? "air" : "ground",
          hitTime: nextSpawnTime,
          y: isAir ? GROUND_Y - 95 : GROUND_Y,
          color: idx % 2 === 0 ? "#80deea" : "#f48fb1",
          hit: false
        });
        nextSpawnTime += 0.5;
      }
    } else if (mode === "mp3" && now !== null && analyser) {
      analyser.getByteFrequencyData(dataArray);
      const bassEnergy = dataArray[2];
      if (bassEnergy > 210 && now - lastMp3SpawnTime > 0.42) {
        const isHigh = dataArray[25] > 140;
        targets.push({
          type: isHigh ? "air" : "ground",
          hitTime: now + 1.4,
          y: isHigh ? GROUND_Y - 95 : GROUND_Y,
          color: isHigh ? "#ffd54f" : "#81d4fa",
          hit: false
        });
        lastMp3SpawnTime = now;
      }
    }

    // Jump physics
    player.y += player.vy;
    if (player.y < GROUND_Y) {
      player.vy += 0.85;
    } else {
      player.y = GROUND_Y;
      player.vy = 0;
      player.jumping = false;
    }
    if (player.slashTimer > 0) player.slashTimer--;

    // Draw Street Background
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);
    }

    // Draw Selected Chibi Character(s)
    const bounce = player.jumping ? 0 : Math.sin(timestamp / 110) * 3;
    if (selectedChar === "duo") {
      drawChibiBoy(player.x - 28, player.y, -bounce);
      drawChibiGirl(player.x + 18, player.y, bounce);
    } else if (selectedChar === "girl") {
      drawChibiGirl(player.x, player.y, bounce);
    } else {
      drawChibiBoy(player.x, player.y, bounce);
    }

    // Heart-sparkle Slash Arc
    if (player.slashTimer > 0) {
      ctx.strokeStyle = "#fff59d";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(player.x + 36, player.y - 5, 48, -0.85, 0.85);
      ctx.stroke();
    }

    // Draw Targets
    if (now !== null) {
      targets.forEach((t) => {
        if (t.hit) return;
        const x = player.x + (t.hitTime - now) * SCROLL_SPEED;
        if (x < -40) {
          t.hit = true;
          combo = 0;
          updateHUD();
          return;
        }

        if (t.type === "ground") {
          drawPastelSlime(x, t.y, t.color);
        } else {
          ctx.fillStyle = "#ffd54f";
          ctx.beginPath();
          ctx.arc(x, t.y, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.font = "bold 16px sans-serif";
          ctx.fillText("♪", x - 5, t.y + 6);
        }
      });
    }

    // Floating Maple-style Damage Numbers
    damagePopups.forEach((p) => {
      p.y -= 1.6;
      p.alpha -= 0.02;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.font = "900 26px Impact, sans-serif";
      ctx.strokeStyle = "#ad1457";
      ctx.lineWidth = 4;
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = "#fff176";
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    });
    damagePopups = damagePopups.filter((p) => p.alpha > 0);
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);