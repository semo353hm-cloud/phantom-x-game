import { GAME_CONFIG, CAR_TYPES, WEAPONS, PARTICLE_CONFIG, DRONE_TYPES, WEATHER_EFFECTS, MAPS } from './config.js';

// ===== CANVAS SETUP =====
export const canvas = document.getElementById('gameCanvas');
export const ctx = canvas.getContext('2d');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

export const minimapCanvas = document.getElementById('minimap');
export const minimapCtx = minimapCanvas?.getContext('2d');

// ===== GAME STATE =====
export let localPlayer = {
  id: null, x: 500, y: 500, rot: 0, vx: 0, vy: 0,
  car: 'phantom', team: 0, isHost: false, cloaked: false,
  health: 100, maxHealth: 100, armor: 0.8,
  weapon: 'primary', ammo: 30, maxAmmo: 30,
  kills: 0, deaths: 0, ping: 0,
  lastShot: 0, reloadStart: 0, isReloading: false,
  
  // ===== NEW PROPERTIES =====
  wantedLevel: 0,
  isStealing: false,
  stealProgress: 0,
  isPolice: false,
  faction: 'civilian', // 'civilian', 'police', 'criminal'
  
  // Drone
  drone: {
    active: false,
    x: 0, y: 0,
    health: 50,
    type: 'scout',
    cooldown: 0
  }
};

export let players = {};
export let bullets = [];
export let particles = [];
export let drones = [];
export let stealTargets = [];
export let weather = {
  current: 'clear',
  nextChange: Date.now() + GAME_CONFIG.WEATHER_INTERVAL,
  transition: 0
};
export let keys = {};
export let mouse = { x: 0, y: 0, down: false };
export let camera = { x: 0, y: 0, shake: 0, zoom: 1 };
export let lastEvent = null;

// ===== WEATHER SYSTEM =====
export function updateWeather() {
  const now = Date.now();
  if (now >= weather.nextChange) {
    const types = GAME_CONFIG.WEATHER_TYPES;
    let newWeather = types[Math.floor(Math.random() * types.length)];
    // Avoid same weather twice
    while (newWeather === weather.current && types.length > 1) {
      newWeather = types[Math.floor(Math.random() * types.length)];
    }
    weather.current = newWeather;
    weather.nextChange = now + GAME_CONFIG.WEATHER_INTERVAL;
    weather.transition = 0;
    
    // Broadcast weather change
    if (ws && ws.readyState === 1) {
      sendWS({ type: 'weather', weather: newWeather });
    }
    
    addSubtitle('weather', newWeather);
  }
  
  // Smooth transition
  if (weather.transition < 1) {
    weather.transition += 0.01;
  }
}

export function getWeatherEffect() {
  return WEATHER_EFFECTS[weather.current] || WEATHER_EFFECTS.clear;
}

// ===== DRONE SYSTEM =====
export function deployDrone() {
  const now = Date.now();
  if (localPlayer.drone.cooldown > now) return;
  if (localPlayer.drone.active) return;
  
  const droneType = DRONE_TYPES.scout; // Upgrade later with tech tree
  localPlayer.drone.active = true;
  localPlayer.drone.x = localPlayer.x;
  localPlayer.drone.y = localPlayer.y;
  localPlayer.drone.health = droneType.health;
  localPlayer.drone.type = 'scout';
  localPlayer.drone.cooldown = now + GAME_CONFIG.DRONE_COOLDOWN;
  
  drones.push({
    owner: localPlayer.id,
    x: localPlayer.x,
    y: localPlayer.y,
    targetX: mouse.x + camera.x,
    targetY: mouse.y + camera.y,
    health: droneType.health,
    type: 'scout',
    detectionRadius: droneType.detectionRadius
  });
  
  addSubtitle('drone');
  createParticles(localPlayer.x, localPlayer.y, 'spark');
}

export function updateDrones() {
  drones = drones.filter(d => {
    // Move drone towards target
    const dx = d.targetX - d.x;
    const dy = d.targetY - d.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist > 5) {
      d.x += (dx / dist) * GAME_CONFIG.DRONE_SPEED;
      d.y += (dy / dist) * GAME_CONFIG.DRONE_SPEED;
    }
    
    // Detect nearby players
    Object.values(players).forEach(p => {
      if (p.id === d.owner) return;
      const pDist = Math.sqrt((p.x - d.x)**2 + (p.y - d.y)**2);
      if (pDist < d.detectionRadius) {
        // Reveal cloaked players
        if (p.cloaked) {
          p.cloaked = false;
          createParticles(p.x, p.y, 'spark');
        }
        // Mark on minimap
        p.detected = true;
      }
    });
    
    // Check drone health (can be shot)
    return d.health > 0;
  });
}

// ===== STEALING SYSTEM (Cops & Robbers) =====
export function startStealing() {
  if (localPlayer.team === 0) return; // Police can't steal
  if (localPlayer.isStealing) return;
  
  // Check if near a steal target
  let nearTarget = false;
  MAPS.arena.stealTargets.forEach(target => {
    const dist = Math.sqrt((localPlayer.x - target[0])**2 + (localPlayer.y - target[1])**2);
    if (dist < 50) nearTarget = true;
  });
  
  if (!nearTarget) return;
  
  localPlayer.isStealing = true;
  localPlayer.stealProgress = 0;
  addSubtitle('steal');
}

export function updateStealing() {
  if (!localPlayer.isStealing) return;
  
  localPlayer.stealProgress += 0.02;
  createParticles(localPlayer.x + (Math.random()-0.5)*20, localPlayer.y + (Math.random()-0.5)*20, 'spark');
  
  if (localPlayer.stealProgress >= 1) {
    // Steal complete!
    localPlayer.isStealing = false;
    localPlayer.wantedLevel = Math.min(localPlayer.wantedLevel + 2, GAME_CONFIG.MAX_WANTED_LEVEL);
    addSubtitle('stealComplete');
    createParticles(localPlayer.x, localPlayer.y, 'explosion');
    
    // Broadcast to server
    if (ws && ws.readyState === 1) {
      sendWS({ type: 'heist', playerId: localPlayer.id, location: {x: localPlayer.x, y: localPlayer.y} });
    }
    
    // Spawn police response
    spawnPolice();
  }
}

function spawnPolice() {
  // Spawn police cars near the heist location
  for (let i = 0; i < localPlayer.wantedLevel; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 200 + Math.random() * 100;
    const x = localPlayer.x + Math.cos(angle) * dist;
    const y = localPlayer.y + Math.sin(angle) * dist;
    
    // Add police NPC
    const policeId = 'police_' + Date.now() + '_' + i;
    players[policeId] = {
      id: policeId,
      x, y,
      rot: angle,
      car: 'interceptor',
      team: 0,
      isPolice: true,
      health: 100,
      maxHealth: 100,
      armor: 0.85,
      speed: 5.0,
      target: localPlayer.id,
      type: 'npc'
    };
  }
}

// ===== PHYSICS (Updated with weather) =====
export function updatePlayer() {
  const carData = CAR_TYPES[localPlayer.car];
  const weatherEffect = getWeatherEffect();
  const speed = localPlayer.cloaked ? GAME_CONFIG.CLOAK_SPEED : (carData.speed * weatherEffect.speedMultiplier);
  const accel = carData.accel * weatherEffect.friction;
  const turnSpeed = carData.turn;
  
  // Movement (same as before but with weather effects)
  if (keys[defaultSettings.controls.forward]) {
    localPlayer.vx += Math.cos(localPlayer.rot) * accel;
    localPlayer.vy += Math.sin(localPlayer.rot) * accel;
  }
  if (keys[defaultSettings.controls.back]) {
    localPlayer.vx -= Math.cos(localPlayer.rot) * accel * 0.5;
    localPlayer.vy -= Math.sin(localPlayer.rot) * accel * 0.5;
  }
  if (keys[defaultSettings.controls.left]) localPlayer.rot -= turnSpeed;
  if (keys[defaultSettings.controls.right]) localPlayer.rot += turnSpeed;
  
  // Drone key
  if (keys[defaultSettings.controls.drone] && !localPlayer.drone.active) {
    deployDrone();
    keys[defaultSettings.controls.drone] = false; // Prevent spam
  }
  
  // Stealing
  if (keys['e'] && !localPlayer.isStealing && localPlayer.team !== 0) {
    startStealing();
  }
  
  // ... Rest of physics (friction, boundaries, camera) same as before
  
  // Update drone cooldown
  if (localPlayer.drone.cooldown > 0) {
    localPlayer.drone.cooldown = Math.max(0, localPlayer.drone.cooldown - 16);
  }
}

// ===== RENDER (Updated with new features) =====
export function renderGame() {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  
  // Apply weather vision effect
  const weatherEffect = getWeatherEffect();
  if (weatherEffect.vision < 1) {
    ctx.fillStyle = `rgba(100, 100, 100, ${1 - weatherEffect.vision})`;
    ctx.fillRect(camera.x, camera.y, canvas.width, canvas.height);
  }
  
  // ... Rest of rendering (grid, particles, bullets) same as before
  
  // Render drones
  drones.forEach(d => {
    ctx.fillStyle = '#0ff';
    ctx.shadowBlur = 20;
    ctx.shadowColor = '#0ff';
    ctx.beginPath();
    ctx.arc(d.x, d.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Detection range indicator
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.detectionRadius, 0, Math.PI * 2);
    ctx.stroke();
  });
  
  // Render steal targets
  MAPS.arena.stealTargets.forEach(target => {
    const dist = Math.sqrt((localPlayer.x - target[0])**2 + (localPlayer.y - target[1])**2);
    const isNear = dist < 50;
    
    ctx.fillStyle = isNear ? '#ff0' : '#ff8800';
    ctx.shadowBlur = isNear ? 30 : 10;
    ctx.shadowColor = '#ff8800';
    ctx.beginPath();
    ctx.arc(target[0], target[1], 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Progress bar when stealing
    if (localPlayer.isStealing && isNear) {
      ctx.fillStyle = '#000';
      ctx.fillRect(target[0] - 25, target[1] - 30, 50, 6);
      ctx.fillStyle = '#0f0';
      ctx.fillRect(target[0] - 25, target[1] - 30, 50 * localPlayer.stealProgress, 6);
    }
  });
  
  // Render players (same as before but with wanted level indicator)
  Object.values(players).forEach(p => {
    if (p.isPolice && p.type === 'npc') {
      // Police NPC flashing light
      ctx.fillStyle = '#f00';
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#f00';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 30, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // ... drawCar code
  });
  
  ctx.restore();
}

// ===== MINIMAP (Updated) =====
export function renderMinimap() {
  if (!minimapCtx) return;
  
  const size = 180;
  minimapCtx.fillStyle = 'rgba(0,0,0,0.9)';
  minimapCtx.fillRect(0, 0, size, size);
  
  const scale = size / GAME_CONFIG.MAP_WIDTH;
  
  // Show steal targets
  MAPS.arena.stealTargets.forEach(target => {
    minimapCtx.fillStyle = '#ff8800';
    minimapCtx.beginPath();
    minimapCtx.arc(target[0] * scale, target[1] * scale, 4, 0, Math.PI * 2);
    minimapCtx.fill();
  });
  
  // Show players
  Object.values(players).forEach(p => {
    let color = p.id === localPlayer.id ? '#0ff' : 
                p.team === localPlayer.team ? '#0f0' : '#f00';
    if (p.isPolice) color = '#00f';
    if (p.type === 'npc') color = '#888';
    
    minimapCtx.fillStyle = color;
    minimapCtx.beginPath();
    minimapCtx.arc(p.x * scale, p.y * scale, 3, 0, Math.PI * 2);
    minimapCtx.fill();
  });
  
  // ... border
}

// ===== HELPERS =====
export function addSubtitle(key, ...args) {
  // Will be implemented in system.js
}

export function sendWS(data) {
  // Will be implemented in system.js
}

export function createParticles(x, y, type) {
  // Same as before
}