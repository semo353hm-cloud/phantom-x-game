import { GAME_CONFIG, CAR_TYPES, WEAPONS, MAPS } from './config.js';
import { 
  canvas, ctx, minimapCanvas, minimapCtx,
  localPlayer, players, bullets, particles, drones, weather,
  updatePlayer, updateBullets, updateParticles, updateDrones, updateWeather, updateStealing,
  renderGame, renderMinimap,
  setupInput, setPlayers, setLastEvent, handleResize,
  shoot, startReload, addCameraShake, createParticles, getPlayerById,
  deployDrone, startStealing
} from './core.js';
import {
  auth, db, settings, loadSettings, saveSettings,
  addSubtitle, updateSubtitles, subtitleQueue,
  initVoice, stopVoice, toggleVoice, setRadioChannel,
  startReplayRecord, stopReplayRecord, recordFrame, addBookmark, isRecording,
  connectWS, sendWS, initAuth, startMatchmaking, setTeam, getScoreboardData,
  saveGameState, loadGameState, t, isVoiceActive,
  signUp, signIn, signInWithGoogle, loadUserData
} from './systems.js';

// ===== DOM ELEMENTS =====
const loadingScreen = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');
// ... rest of DOM elements

// ===== GAME LOOP (Updated) =====
function gameLoop(timestamp) {
  // FPS Counter
  // ... same as before
  
  if (timestamp - lastTick >= TICK_MS) {
    // Update core systems
    updatePlayer();
    updateBullets();
    updateParticles();
    updateDrones();
    updateWeather();
    updateStealing();
    recordFrame();
    
    // Auto-shoot logic
    // ... same as before
    
    // Send state to server
    // ... same as before
    
    lastTick = timestamp;
  }
  
  // Render
  renderGame();
  renderMinimap();
  renderUI();
  updateSubtitles();
  
  requestAnimationFrame(gameLoop);
}

// ===== UI RENDER (Updated) =====
function renderUI() {
  // HUD updates
  document.getElementById('hudWeather').textContent = weather.current.toUpperCase();
  document.getElementById('hudWanted').textContent = '★'.repeat(localPlayer.wantedLevel);
  document.getElementById('hudTeam').textContent = localPlayer.team === 0 ? '👮 POLICE' : '🦹 CRIMINAL';
  document.getElementById('hudDrone').textContent = localPlayer.drone.active ? '🛸 ACTIVE' : '⏳ ' + Math.ceil(localPlayer.drone.cooldown/1000) + 's';
  
  // ... rest of HUD
}

// ===== AUTH SCREEN =====
function showAuthScreen() {
  // Show login/signup overlay
  const authScreen = document.getElementById('authScreen');
  authScreen.style.display = 'flex';
  
  document.getElementById('loginBtn').onclick = async () => {
    const email = document.getElementById('emailInput').value;
    const password = document.getElementById('passwordInput').value;
    const result = await signIn(email, password);
    if (result.success) {
      authScreen.style.display = 'none';
      initGame();
    } else {
      alert('Login failed: ' + result.error);
    }
  };
  
  document.getElementById('signupBtn').onclick = async () => {
    const email = document.getElementById('emailInput').value;
    const password = document.getElementById('passwordInput').value;
    const result = await signUp(email, password);
    if (result.success) {
      authScreen.style.display = 'none';
      initGame();
    } else {
      alert('Signup failed: ' + result.error);
    }
  };
  
  document.getElementById('googleBtn').onclick = async () => {
    const result = await signInWithGoogle();
    if (result.success) {
      authScreen.style.display = 'none';
      initGame();
    }
  };
}

// ===== INIT =====
async function initGame() {
  // Load user data from Firebase
  const user = auth.currentUser;
  if (user) {
    await loadUserData(user.uid);
  }
  
  // Choose team (show team selection)
  const team = await showTeamSelection();
  await startMatchmaking(team);
  
  // Start game loop
  requestAnimationFrame(gameLoop);
}

async function showTeamSelection() {
  return new Promise(resolve => {
    const teamScreen = document.getElementById('teamScreen');
    teamScreen.style.display = 'flex';
    
    document.getElementById('policeBtn').onclick = () => {
      teamScreen.style.display = 'none';
      resolve(0);
    };
    
    document.getElementById('criminalBtn').onclick = () => {
      teamScreen.style.display = 'none';
      resolve(1);
    };
  });
}

// ===== START =====
window.addEventListener('load', () => {
  // Show auth screen first
  showAuthScreen();
});

// ... rest of input handlers, settings, etc.