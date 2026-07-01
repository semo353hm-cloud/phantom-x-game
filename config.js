// ===== FIREBASE CONFIG =====
export const firebaseConfig = {
  apiKey: "AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  authDomain: "phantom-x-game.firebaseapp.com",
  projectId: "phantom-x-game",
  storageBucket: "phantom-x-game.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890"
};

// ===== GAME CONSTANTS =====
export const GAME_CONFIG = {
  WS_URL: process.env.NODE_ENV === 'production' 
    ? 'wss://phantom-x-server.onrender.com' 
    : 'ws://localhost:3000',
  TICK_RATE: 60,
  PLAYER_SPEED: 4.2,
  CLOAK_SPEED: 2.1,
  CLOAK_ALPHA: 0.25,
  CLOAK_COOLDOWN: 5000,
  MAX_PLAYERS: 16,
  RESPAWN_TIME: 3000,
  BULLET_SPEED: 12,
  BULLET_DAMAGE: 25,
  HEADSHOT_MULTIPLIER: 2.5,
  CRIT_CHANCE: 0.15,
  MAP_WIDTH: 3000,
  MAP_HEIGHT: 3000,
  CAMERA_SMOOTH: 0.1,
  
  // ===== NEW FEATURES =====
  // Drone System
  DRONE_SPEED: 3,
  DRONE_RANGE: 200,
  DRONE_HEALTH: 50,
  DRONE_COOLDOWN: 30000,
  
  // Weather System
  WEATHER_INTERVAL: 180000, // 3 minutes
  WEATHER_TYPES: ['clear', 'rain', 'fog', 'sandstorm'],
  
  // Police System
  POLICE_RESPAWN_DELAY: 5000,
  MAX_WANTED_LEVEL: 5,
  STEAL_TIME: 10000, // 10 seconds to steal
  WANTED_LEVEL_DECAY: 60000 // 1 minute to decay one level
};

// ===== CAR TYPES =====
export const CAR_TYPES = {
  phantom: { 
    name: 'Phantom X', speed: 4.5, accel: 0.3, turn: 0.06, 
    health: 100, armor: 0.8, color: '#c020ff', cloak: true 
  },
  racer: { 
    name: 'Racer', speed: 5.5, accel: 0.4, turn: 0.08, 
    health: 80, armor: 0.6, color: '#0ff', cloak: false 
  },
  tank: { 
    name: 'Tank', speed: 3.0, accel: 0.2, turn: 0.04, 
    health: 150, armor: 0.9, color: '#f80', cloak: false 
  },
  stealth: { 
    name: 'Stealth', speed: 4.0, accel: 0.35, turn: 0.07, 
    health: 90, armor: 0.7, color: '#80f', cloak: true 
  },
  // New car for police
  interceptor: {
    name: 'Interceptor', speed: 5.0, accel: 0.45, turn: 0.09,
    health: 120, armor: 0.85, color: '#00f', cloak: false
  }
};

// ===== WEAPON TYPES =====
export const WEAPONS = {
  primary: { damage: 25, fireRate: 200, range: 400, ammo: 30, reload: 2000 },
  shotgun: { damage: 15, fireRate: 800, range: 200, ammo: 8, reload: 3000, pellets: 6 },
  sniper: { damage: 80, fireRate: 1200, range: 800, ammo: 5, reload: 2500 },
  smg: { damage: 12, fireRate: 80, range: 300, ammo: 45, reload: 1800 }
};

// ===== DRONE TYPES =====
export const DRONE_TYPES = {
  scout: { speed: 3, range: 200, health: 50, detectionRadius: 150 },
  armored: { speed: 2, range: 250, health: 100, detectionRadius: 100 },
  stealth: { speed: 4, range: 150, health: 30, detectionRadius: 200, invisible: true }
};

// ===== WEATHER EFFECTS =====
export const WEATHER_EFFECTS = {
  clear: { vision: 1.0, friction: 1.0, speedMultiplier: 1.0 },
  rain: { vision: 0.7, friction: 0.8, speedMultiplier: 0.9 },
  fog: { vision: 0.4, friction: 1.0, speedMultiplier: 1.0 },
  sandstorm: { vision: 0.3, friction: 0.9, speedMultiplier: 0.8 }
};

// ===== DEFAULT SETTINGS =====
export const defaultSettings = {
  graphics: 'hd',
  soundEnabled: true,
  cloudSync: true,
  volume: { master: 1.0, sfx: 0.8, music: 0.6, voice: 0.9, hit: 0.8 },
  voiceChat: false,
  voicePTT: true,
  subtitles: {
    enabled: true, lang: 'en', font: 'Arial', size: 16, pos: 'bottom'
  },
  controls: {
    forward: 'w', back: 's', left: 'a', right: 'd',
    turnLeft: 'arrowleft', turnRight: 'arrowright',
    cloak: 'f', voice: 'v', record: 'r', bookmark: 'b',
    drone: 'z', // New key for drone
    scoreboard: 'tab', settings: 'escape'
  },
  minimap: { enabled: true, size: 180, zoom: 0.1, opacity: 0.8 },
  particles: { enabled: true, quality: 'high', limit: 200 },
  camera: { shake: true, fov: 90, smoothing: 0.15 }
};

// ===== MAP DATA =====
export const MAPS = {
  arena: { 
    width: 3000, height: 3000, 
    spawnPoints: [[500,500],[2500,500],[500,2500],[2500,2500]],
    stealTargets: [[1000,1000],[2000,1000],[1500,2000]]
  },
  city: { 
    width: 4000, height: 4000, 
    spawnPoints: [[300,300],[3700,300],[300,3700],[3700,3700]],
    stealTargets: [[2000,1000],[3000,2000],[1000,3000]]
  }
};

// ===== I18N =====
export const I18N = {
  en: { 
    hit: 'Hit', crit: 'Critical!', headshot: 'Headshot!', 
    kill: 'Eliminated', death: 'You Died', 
    cloak: 'Cloak Active', decloak: 'Cloak Off',
    drone: 'Drone Deployed', droneDestroyed: 'Drone Destroyed',
    weather: 'Weather Changed: {0}',
    police: 'Police Spotted!', wanted: 'Wanted Level: {0}',
    steal: 'Stealing...', stealComplete: 'Heist Complete!',
    connect: 'Connected', disconnect: 'Disconnected',
    join: 'Player Joined', leave: 'Player Left'
  },
  // ... بقية اللغات بنفس النمط
};