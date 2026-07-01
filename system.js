import { firebaseConfig, defaultSettings, I18N, GAME_CONFIG } from './config.js';
import { localPlayer, players, weather, addSubtitle as coreAddSubtitle } from './core.js';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';

// ===== FIREBASE INIT =====
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// ===== AUTH SYSTEM (Upgraded) =====
export async function signUp(email, password) {
  try {
    const userCred = await createUserWithEmailAndPassword(auth, email, password);
    await saveUserData(userCred.user.uid);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function signIn(email, password) {
  try {
    await signInWithEmailAndPassword(auth, email, password);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function signInWithGoogle() {
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function saveUserData(uid) {
  const userData = {
    uid,
    displayName: 'Player_' + uid.slice(0, 6),
    createdAt: Date.now(),
    lastLogin: Date.now(),
    settings: defaultSettings,
    stats: {
      kills: 0,
      deaths: 0,
      heists: 0,
      arrests: 0,
      wantedLevel: 0,
      droneLevel: 1
    },
    unlocked: {
      cars: ['phantom', 'racer', 'tank', 'stealth'],
      drones: ['scout'],
      weapons: ['primary', 'shotgun']
    }
  };
  
  await setDoc(doc(db, 'users', uid), userData);
  return userData;
}

// ===== LOAD USER DATA =====
export async function loadUserData(uid) {
  const docRef = doc(db, 'users', uid);
  const docSnap = await getDoc(docRef);
  
  if (docSnap.exists()) {
    const data = docSnap.data();
    // Merge with local player
    localPlayer.kills = data.stats?.kills || 0;
    localPlayer.deaths = data.stats?.deaths || 0;
    // Load drone level
    localPlayer.drone.type = ['scout', 'armored', 'stealth'][data.stats?.droneLevel - 1] || 'scout';
    return data;
  } else {
    return await saveUserData(uid);
  }
}

// ===== WEATHER =====
export function addSubtitle(key, ...args) {
  // Pass to core's addSubtitle
  coreAddSubtitle(key, ...args);
}

// ===== MATCHMAKING (Updated with Factions) =====
export async function startMatchmaking(team) {
  // team: 0 = police, 1 = criminal
  localPlayer.team = team || 0;
  
  // Check if player has high wanted level, they must join criminals
  if (localPlayer.wantedLevel >= 3) {
    localPlayer.team = 1;
  }
  
  // Find or create room
  const roomsQuery = query(
    collection(db, 'rooms'),
    where('playerCount', '<', GAME_CONFIG.MAX_PLAYERS),
    where('inProgress', '==', false)
  );
  
  const snap = await getDocs(roomsQuery);
  let joinedRoom = null;
  
  snap.forEach(doc => {
    const room = doc.data();
    // Try to balance teams
    const policeCount = room.policeCount || 0;
    const criminalCount = room.criminalCount || 0;
    if (team === 0 && policeCount <= criminalCount) {
      joinedRoom = doc.id;
    } else if (team === 1 && criminalCount <= policeCount) {
      joinedRoom = doc.id;
    }
  });
  
  if (!joinedRoom) {
    // Create new room
    const newRoom = {
      host: auth.currentUser.uid,
      playerCount: 1,
      policeCount: team === 0 ? 1 : 0,
      criminalCount: team === 1 ? 1 : 0,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
      inProgress: false,
      map: 'arena',
      created: Date.now()
    };
    const docRef = await addDoc(collection(db, 'rooms'), newRoom);
    joinedRoom = docRef.id;
    localPlayer.isHost = true;
  }
  
  connectToRoom(joinedRoom);
}

// ===== LEADERBOARD (Updated) =====
export async function getGlobalLeaderboard() {
  const usersRef = collection(db, 'users');
  const q = query(usersRef, orderBy('stats.kills', 'desc'), limit(10));
  const snap = await getDocs(q);
  
  return snap.docs.map(doc => ({
    id: doc.id,
    name: doc.data().displayName,
    kills: doc.data().stats.kills,
    heists: doc.data().stats.heists,
    wantedLevel: doc.data().stats.wantedLevel
  }));
}