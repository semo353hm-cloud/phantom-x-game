// ============================================================
//  server.js - خادم Phantom X (WebSocket + Game Logic)
//  يعمل على Node.js مع مكتبتي ws و express
// ============================================================

// ===== 1. استيراد المكتبات =====
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid'); // لإنشاء معرفات فريدة

// ===== 2. إعداد Express (لخدمة الملفات الثابتة - اختياري) =====
const app = express();
const server = http.createServer(app);

// ===== 3. إعداد WebSocket Server =====
const wss = new WebSocket.Server({ server });

// ===== 4. حالة اللعبة (Game State) =====
// هذه الكائنات تحتفظ بكل بيانات اللاعبين والمباريات في الذاكرة
const gameState = {
  players: {},        // { playerId: { id, x, y, rot, team, health, ... } }
  rooms: {},          // { roomId: { id, players: [], policeCount, criminalCount, ... } }
  bullets: [],        // { id, x, y, vx, vy, owner, damage }
  drones: [],         // { id, owner, x, y, health, detectionRadius }
  weather: 'clear',   // الحالة الجوية الحالية
  nextWeatherChange: Date.now() + 180000, // 3 دقائق
  stealTargets: [     // أهداف السرقة (تظهر على الخريطة)
    { x: 1000, y: 1000, available: true },
    { x: 2000, y: 1000, available: true },
    { x: 1500, y: 2000, available: true }
  ],
  lastTick: Date.now(),
  tickRate: 60,       // عدد التحديثات في الثانية
};

// ===== 5. إعدادات اللعبة (مطابقة لـ config.js) =====
const GAME_CONFIG = {
  MAP_WIDTH: 3000,
  MAP_HEIGHT: 3000,
  MAX_PLAYERS: 16,
  BULLET_SPEED: 12,
  BULLET_DAMAGE: 25,
  HEADSHOT_MULTIPLIER: 2.5,
  CRIT_CHANCE: 0.15,
  RESPAWN_TIME: 3000,
  DRONE_SPEED: 3,
  DRONE_RANGE: 200,
  DRONE_HEALTH: 50,
  WEATHER_INTERVAL: 180000,
  STEAL_TIME: 10000,
  MAX_WANTED_LEVEL: 5,
  POLICE_RESPAWN_DELAY: 5000,
};

// ===== 6. دوال مساعدة =====
function getRandomSpawnPoint() {
  const spawns = [
    [500, 500], [2500, 500], [500, 2500], [2500, 2500]
  ];
  return spawns[Math.floor(Math.random() * spawns.length)];
}

function distance(x1, y1, x2, y2) {
  return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);
}

function generatePlayerId() {
  return 'player_' + uuidv4().slice(0, 8);
}

// ===== 7. إنشاء لاعب جديد =====
function createPlayer(ws, team = 0) {
  const id = generatePlayerId();
  const [x, y] = getRandomSpawnPoint();
  
  return {
    id,
    ws,
    x,
    y,
    rot: 0,
    vx: 0,
    vy: 0,
    team, // 0 = شرطة, 1 = مجرم
    car: team === 0 ? 'interceptor' : 'phantom',
    health: 100,
    maxHealth: 100,
    armor: 0.8,
    cloaked: false,
    weapon: 'primary',
    ammo: 30,
    maxAmmo: 30,
    kills: 0,
    deaths: 0,
    ping: 0,
    wantedLevel: 0,
    isStealing: false,
    stealProgress: 0,
    isPolice: team === 0,
    drone: {
      active: false,
      x: 0,
      y: 0,
      health: 50,
      type: 'scout',
      cooldown: 0
    },
    lastShot: 0,
    reloadStart: 0,
    isReloading: false,
    lastInputTime: Date.now(),
    isAlive: true,
    respawnTimer: 0,
  };
}

// ===== 8. إدارة الغرف =====
function findOrCreateRoom(team) {
  // البحث عن غرفة متاحة
  for (const roomId in gameState.rooms) {
    const room = gameState.rooms[roomId];
    if (room.players.length < GAME_CONFIG.MAX_PLAYERS && !room.inProgress) {
      // محاولة توازن الفرق
      if (team === 0 && room.policeCount <= room.criminalCount) {
        return roomId;
      }
      if (team === 1 && room.criminalCount <= room.policeCount) {
        return roomId;
      }
    }
  }
  
  // إنشاء غرفة جديدة
  const roomId = 'room_' + uuidv4().slice(0, 8);
  gameState.rooms[roomId] = {
    id: roomId,
    players: [],
    policeCount: 0,
    criminalCount: 0,
    maxPlayers: GAME_CONFIG.MAX_PLAYERS,
    inProgress: false,
    map: 'arena',
    created: Date.now(),
    host: null,
  };
  
  return roomId;
}

function addPlayerToRoom(player, roomId) {
  const room = gameState.rooms[roomId];
  if (!room) return false;
  
  if (room.players.length >= room.maxPlayers) return false;
  
  room.players.push(player.id);
  if (player.team === 0) room.policeCount++;
  else room.criminalCount++;
  
  if (room.players.length >= 2) {
    room.inProgress = true;
    broadcastToRoom(roomId, {
      type: 'match_start',
      message: 'Match Starting!'
    });
  }
  
  return true;
}

function removePlayerFromRoom(playerId) {
  for (const roomId in gameState.rooms) {
    const room = gameState.rooms[roomId];
    const index = room.players.indexOf(playerId);
    if (index !== -1) {
      room.players.splice(index, 1);
      if (gameState.players[playerId]) {
        if (gameState.players[playerId].team === 0) room.policeCount--;
        else room.criminalCount--;
      }
      
      // إذا أصبحت الغرفة فارغة، احذفها
      if (room.players.length === 0) {
        delete gameState.rooms[roomId];
      }
      
      return roomId;
    }
  }
  return null;
}

// ===== 9. البث (Broadcast) =====
function broadcastToRoom(roomId, message) {
  const room = gameState.rooms[roomId];
  if (!room) return;
  
  const messageStr = JSON.stringify(message);
  room.players.forEach(playerId => {
    const player = gameState.players[playerId];
    if (player && player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(messageStr);
    }
  });
}

function broadcastToAll(message) {
  const messageStr = JSON.stringify(message);
  for (const playerId in gameState.players) {
    const player = gameState.players[playerId];
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(messageStr);
    }
  }
}

// ===== 10. معالجة الرسائل الواردة =====
function handleMessage(player, data) {
  const message = JSON.parse(data);
  
  switch (message.type) {
    case 'ping':
      player.ws.send(JSON.stringify({ type: 'pong' }));
      break;
      
    case 'input':
      // تحديث موقع اللاعب وحركته
      if (message.player) {
        player.x = message.player.x || player.x;
        player.y = message.player.y || player.y;
        player.rot = message.player.rot || player.rot;
        player.vx = message.player.vx || player.vx;
        player.vy = message.player.vy || player.vy;
        player.cloaked = message.player.cloaked !== undefined ? message.player.cloaked : player.cloaked;
        player.health = message.player.health || player.health;
        player.weapon = message.player.weapon || player.weapon;
        player.ammo = message.player.ammo || player.ammo;
        player.team = message.player.team || player.team;
        player.lastInputTime = Date.now();
      }
      break;
      
    case 'shoot':
      handleShoot(player, message);
      break;
      
    case 'event':
      // أحداث مثل التخفي، الطائرة، السرقة
      if (message.action === 'cloak') {
        player.cloaked = message.value;
        broadcastToRoom(player.roomId, {
          type: 'event',
          action: 'cloak',
          playerId: player.id,
          value: message.value
        });
      }
      
      if (message.action === 'drone') {
        deployDrone(player);
      }
      
      if (message.action === 'steal') {
        startStealing(player);
      }
      break;
      
    case 'heist':
      // اكتملت عملية سرقة
      player.wantedLevel = Math.min(player.wantedLevel + 2, GAME_CONFIG.MAX_WANTED_LEVEL);
      broadcastToRoom(player.roomId, {
        type: 'event',
        text: 'Heist Complete!',
        playerId: player.id,
        wantedLevel: player.wantedLevel
      });
      spawnPolice(player);
      break;
      
    case 'chat':
      broadcastToRoom(player.roomId, {
        type: 'chat',
        playerId: player.id,
        message: message.text
      });
      break;
      
    case 'team_change':
      // تغيير الفريق (يحتاج إلى إعادة توازن)
      // سيتم تنفيذه في الإصدارات القادمة
      break;
      
    default:
      console.log('Unknown message type:', message.type);
  }
}

// ===== 11. نظام إطلاق النار =====
function handleShoot(player, message) {
  if (!player.isAlive) return;
  if (player.isReloading) return;
  if (player.ammo <= 0) return;
  
  const now = Date.now();
  const fireRate = 200; // مطابق لـ WEAPONS.primary.fireRate
  
  if (now - player.lastShot < fireRate) return;
  
  player.lastShot = now;
  player.ammo--;
  
  // إنشاء رصاصة
  const angle = message.angle || player.rot;
  const bullet = {
    id: 'bullet_' + uuidv4().slice(0, 6),
    x: player.x + Math.cos(angle) * 25,
    y: player.y + Math.sin(angle) * 25,
    vx: Math.cos(angle) * GAME_CONFIG.BULLET_SPEED,
    vy: Math.sin(angle) * GAME_CONFIG.BULLET_SPEED,
    owner: player.id,
    damage: GAME_CONFIG.BULLET_DAMAGE,
    life: 100,
    team: player.team
  };
  
  gameState.bullets.push(bullet);
  
  // بث الرصاصة للغرفة
  broadcastToRoom(player.roomId, {
    type: 'bullet',
    bullet
  });
  
  // تحقق من إصابة الرأس (احتمال 10%)
  if (Math.random() < 0.1) {
    // إرسال حدث إصابة رأس
    broadcastToRoom(player.roomId, {
      type: 'event',
      text: 'Headshot!',
      playerId: player.id,
      isHeadshot: true
    });
  }
}

// ===== 12. نظام الطائرات بدون طيار =====
function deployDrone(player) {
  const now = Date.now();
  if (player.drone.cooldown > now) return;
  if (player.drone.active) return;
  
  player.drone.active = true;
  player.drone.x = player.x;
  player.drone.y = player.y;
  player.drone.health = 50;
  player.drone.cooldown = now + 30000; // 30 ثانية
  
  const drone = {
    id: 'drone_' + uuidv4().slice(0, 6),
    owner: player.id,
    x: player.x,
    y: player.y,
    targetX: player.x + 100,
    targetY: player.y + 100,
    health: 50,
    detectionRadius: 150,
    type: 'scout'
  };
  
  gameState.drones.push(drone);
  
  broadcastToRoom(player.roomId, {
    type: 'event',
    action: 'drone',
    playerId: player.id,
    drone: drone
  });
}

// ===== 13. نظام السرقة =====
function startStealing(player) {
  if (player.team === 0) return; // الشرطة لا تسرق
  if (player.isStealing) return;
  
  // التحقق من القرب من هدف السرقة
  let nearTarget = false;
  for (const target of gameState.stealTargets) {
    if (!target.available) continue;
    if (distance(player.x, player.y, target.x, target.y) < 50) {
      nearTarget = true;
      target.available = false; // يصبح غير متاح مؤقتاً
      break;
    }
  }
  
  if (!nearTarget) return;
  
  player.isStealing = true;
  player.stealProgress = 0;
  
  broadcastToRoom(player.roomId, {
    type: 'event',
    text: 'Stealing in progress...',
    playerId: player.id
  });
}

// ===== 14. نظام الشرطة (استدعاء الشرطة عند السرقة) =====
function spawnPolice(player) {
  const room = gameState.rooms[player.roomId];
  if (!room) return;
  
  const count = Math.min(player.wantedLevel, GAME_CONFIG.MAX_WANTED_LEVEL);
  
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 200 + Math.random() * 100;
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;
    
    const policeId = 'police_' + uuidv4().slice(0, 6);
    
    const police = {
      id: policeId,
      x,
      y,
      rot: angle,
      team: 0,
      isPolice: true,
      isNPC: true,
      car: 'interceptor',
      health: 100,
      maxHealth: 100,
      armor: 0.85,
      target: player.id,
      speed: 5.0,
      isAlive: true,
      respawnTimer: 0,
    };
    
    gameState.players[policeId] = police;
    
    // إضافة الشرطي إلى الغرفة
    room.players.push(policeId);
    room.policeCount++;
    
    broadcastToRoom(player.roomId, {
      type: 'player_join',
      player: police
    });
  }
}

// ===== 15. تحديث حالة اللعبة (Server Tick) =====
function updateGameState() {
  const now = Date.now();
  
  // تحديث الرصاص
  gameState.bullets = gameState.bullets.filter(bullet => {
    bullet.x += bullet.vx;
    bullet.y += bullet.vy;
    bullet.life--;
    
    // التحقق من التصادم مع اللاعبين
    for (const playerId in gameState.players) {
      const target = gameState.players[playerId];
      if (target.id === bullet.owner) continue;
      if (!target.isAlive) continue;
      
      // إذا كان في نفس الفريق، لا يصاب (تجنب إطلاق النار على الزملاء)
      if (target.team === bullet.team) continue;
      
      const dist = distance(target.x, target.y, bullet.x, bullet.y);
      if (dist < 20) {
        // إصابة!
        applyDamage(target, bullet);
        bullet.life = 0;
        return false;
      }
    }
    
    return bullet.life > 0 && 
           bullet.x > 0 && bullet.x < GAME_CONFIG.MAP_WIDTH &&
           bullet.y > 0 && bullet.y < GAME_CONFIG.MAP_HEIGHT;
  });
  
  // تحديث الطائرات بدون طيار
  gameState.drones = gameState.drones.filter(drone => {
    // تحريك الطائرة نحو الهدف
    const dx = drone.targetX - drone.x;
    const dy = drone.targetY - drone.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist > 5) {
      drone.x += (dx / dist) * GAME_CONFIG.DRONE_SPEED;
      drone.y += (dy / dist) * GAME_CONFIG.DRONE_SPEED;
    }
    
    // كشف اللاعبين المختبئين
    for (const playerId in gameState.players) {
      const p = gameState.players[playerId];
      if (p.id === drone.owner) continue;
      if (!p.isAlive) continue;
      
      const pDist = distance(p.x, p.y, drone.x, drone.y);
      if (pDist < drone.detectionRadius) {
        // إلغاء التخفي
        if (p.cloaked) {
          p.cloaked = false;
          broadcastToRoom(p.roomId, {
            type: 'event',
            text: 'Player revealed by drone!',
            playerId: p.id
          });
        }
        p.detected = true;
      }
    }
    
    return drone.health > 0;
  });
  
  // تحديث الطقس
  if (now >= gameState.nextWeatherChange) {
    const types = ['clear', 'rain', 'fog', 'sandstorm'];
    let newWeather = types[Math.floor(Math.random() * types.length)];
    while (newWeather === gameState.weather) {
      newWeather = types[Math.floor(Math.random() * types.length)];
    }
    gameState.weather = newWeather;
    gameState.nextWeatherChange = now + GAME_CONFIG.WEATHER_INTERVAL;
    
    broadcastToAll({
      type: 'weather',
      weather: newWeather
    });
  }
  
  // تحديث عمليات السرقة
  for (const playerId in gameState.players) {
    const player = gameState.players[playerId];
    if (player.isStealing) {
      player.stealProgress += 0.02;
      
      if (player.stealProgress >= 1) {
        // اكتملت السرقة
        player.isStealing = false;
        player.wantedLevel = Math.min(player.wantedLevel + 2, GAME_CONFIG.MAX_WANTED_LEVEL);
        
        // إعادة تفعيل هدف السرقة
        for (const target of gameState.stealTargets) {
          if (distance(player.x, player.y, target.x, target.y) < 50) {
            target.available = true;
            break;
          }
        }
        
        broadcastToRoom(player.roomId, {
          type: 'heist_complete',
          playerId: player.id,
          wantedLevel: player.wantedLevel
        });
        
        spawnPolice(player);
      }
    }
  }
  
  // تحديث الشرطة NPC (تتبع المجرمين)
  for (const playerId in gameState.players) {
    const player = gameState.players[playerId];
    if (player.isNPC && player.isPolice) {
      // تتبع الهدف
      const target = gameState.players[player.target];
      if (target && target.isAlive) {
        const angle = Math.atan2(target.y - player.y, target.x - player.x);
        player.rot = angle;
        player.x += Math.cos(angle) * 3;
        player.y += Math.sin(angle) * 3;
        
        // إذا اقترب الشرطي من الهدف، يطلق النار
        if (distance(player.x, player.y, target.x, target.y) < 100) {
          // إطلاق نار من الشرطي (ضرر منخفض)
          const bullet = {
            id: 'bullet_' + uuidv4().slice(0, 6),
            x: player.x + Math.cos(angle) * 25,
            y: player.y + Math.sin(angle) * 25,
            vx: Math.cos(angle) * 8,
            vy: Math.sin(angle) * 8,
            owner: player.id,
            damage: 10,
            life: 100,
            team: 0
          };
          gameState.bullets.push(bullet);
        }
      }
    }
  }
  
  // إعادة إحياء اللاعبين الميتين
  for (const playerId in gameState.players) {
    const player = gameState.players[playerId];
    if (!player.isAlive && !player.isNPC) {
      if (now - player.respawnTimer > GAME_CONFIG.RESPAWN_TIME) {
        const [x, y] = getRandomSpawnPoint();
        player.x = x;
        player.y = y;
        player.health = player.maxHealth;
        player.isAlive = true;
        player.ammo = player.maxAmmo;
        
        broadcastToRoom(player.roomId, {
          type: 'respawn',
          playerId: player.id,
          x, y
        });
      }
    }
  }
  
  // إرسال تحديث الحالة الكامل للاعبين
  for (const roomId in gameState.rooms) {
    const room = gameState.rooms[roomId];
    if (room.players.length === 0) continue;
    
    const playersData = {};
    room.players.forEach(playerId => {
      const p = gameState.players[playerId];
      if (p) {
        playersData[playerId] = {
          id: p.id,
          x: p.x,
          y: p.y,
          rot: p.rot,
          team: p.team,
          health: p.health,
          cloaked: p.cloaked,
          kills: p.kills,
          deaths: p.deaths,
          wantedLevel: p.wantedLevel || 0,
          isPolice: p.isPolice || false,
          isNPC: p.isNPC || false,
          car: p.car
        };
      }
    });
    
    broadcastToRoom(roomId, {
      type: 'state',
      players: playersData,
      weather: gameState.weather,
      drones: gameState.drones,
      stealTargets: gameState.stealTargets
    });
  }
}

// ===== 16. تطبيق الضرر =====
function applyDamage(target, bullet) {
  // حساب الضرر
  let damage = bullet.damage;
  let isCrit = Math.random() < 0.15;
  let isHeadshot = Math.random() < 0.1;
  
  if (isHeadshot) damage *= 2.5;
  if (isCrit) damage *= 1.5;
  
  // تطبيق الدرع
  damage *= (1 - target.armor);
  
  target.health -= damage;
  
  // بث حدث الضرر
  broadcastToRoom(target.roomId, {
    type: 'damage',
    targetId: target.id,
    health: target.health,
    isCrit,
    isHeadshot,
    damage: Math.round(damage)
  });
  
  if (target.health <= 0) {
    target.isAlive = false;
    target.respawnTimer = Date.now();
    target.deaths++;
    
    // زيادة عدد القتلى للمهاجم
    const attacker = gameState.players[bullet.owner];
    if (attacker) {
      attacker.kills++;
      broadcastToRoom(target.roomId, {
        type: 'kill',
        killerId: attacker.id,
        victimId: target.id,
        kills: attacker.kills
      });
    }
    
    broadcastToRoom(target.roomId, {
      type: 'event',
      text: target.isPolice ? 'Police eliminated!' : 'Criminal down!',
      playerId: target.id
    });
  }
}

// ===== 17. اتصال WebSocket =====
wss.on('connection', (ws, req) => {
  console.log('New connection from:', req.socket.remoteAddress);
  
  // انتظار أول رسالة (التي تحتوي على اختيار الفريق)
  let player = null;
  let roomId = null;
  
  ws.on('message', (data) => {
    try {
      // إذا كان اللاعب غير مسجل بعد، سجل أولاً
      if (!player) {
        const message = JSON.parse(data);
        if (message.type === 'join_room') {
          const team = message.team || 0;
          player = createPlayer(ws, team);
          gameState.players[player.id] = player;
          
          roomId = findOrCreateRoom(team);
          player.roomId = roomId;
          addPlayerToRoom(player, roomId);
          
          // إرسال تأكيد الانضمام
          ws.send(JSON.stringify({
            type: 'joined',
            playerId: player.id,
            roomId: roomId,
            team: team,
            map: 'arena'
          }));
          
          // إعلام باقي اللاعبين
          broadcastToRoom(roomId, {
            type: 'player_join',
            player: {
              id: player.id,
              x: player.x,
              y: player.y,
              team: player.team,
              car: player.car
            }
          });
          
          console.log(`Player ${player.id} joined room ${roomId} as ${team === 0 ? 'Police' : 'Criminal'}`);
          return;
        }
      }
      
      // إذا كان اللاعب مسجلاً، تعامل مع الرسالة كالمعتاد
      if (player && player.id) {
        handleMessage(player, data);
      }
      
    } catch (error) {
      console.error('Error handling message:', error);
    }
  });
  
  ws.on('close', () => {
    if (player) {
      console.log(`Player ${player.id} disconnected`);
      
      // حذف اللاعب من الغرفة
      if (player.roomId) {
        removePlayerFromRoom(player.id);
        broadcastToRoom(player.roomId, {
          type: 'player_leave',
          playerId: player.id
        });
      }
      
      // حذف اللاعب من الحالة العامة
      delete gameState.players[player.id];
    }
  });
  
  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

// ===== 18. حلقة الخادم الرئيسية (Server Loop) =====
function serverLoop() {
  const now = Date.now();
  
  // تحديث حالة اللعبة بمعدل 60 إطار في الثانية
  if (now - gameState.lastTick >= 1000 / gameState.tickRate) {
    updateGameState();
    gameState.lastTick = now;
  }
  
  setImmediate(serverLoop);
}

// ===== 19. تشغيل الخادم =====
const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Phantom X Server running on port ${PORT}`);
  console.log(`📡 WebSocket endpoint: ws://localhost:${PORT}`);
  console.log(`🌦️ Weather updates every ${GAME_CONFIG.WEATHER_INTERVAL/1000} seconds`);
  console.log(`👥 Max players per room: ${GAME_CONFIG.MAX_PLAYERS}`);
  
  // بدء حلقة الخادم
  serverLoop();
});

// ===== 20. معالجة إيقاف الخادم =====
process.on('SIGINT', () => {
  console.log('🛑 Shutting down server...');
  wss.close();
  server.close();
  process.exit(0);
});

// ===== 21. نقطة نهاية الـ Ping (لإبقاء الخادم نشطاً) =====
app.get('/ping', (req, res) => {
  res.json({
    status: 'alive',
    players: Object.keys(gameState.players).length,
    rooms: Object.keys(gameState.rooms).length,
    weather: gameState.weather,
    uptime: process.uptime()
  });
});

// ===== 22. نقطة نهاية الإحصائيات (للإدارة) =====
app.get('/stats', (req, res) => {
  const stats = {
    players: Object.keys(gameState.players).length,
    rooms: Object.keys(gameState.rooms).length,
    bullets: gameState.bullets.length,
    drones: gameState.drones.length,
    weather: gameState.weather,
    uptime: process.uptime()
  };
  res.json(stats);
});