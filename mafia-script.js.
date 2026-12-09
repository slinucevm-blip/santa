import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getDatabase, ref, set, onValue, update, onDisconnect } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// ==== ВАШ КОНФИГ FIREBASE ====
const firebaseConfig = {
  databaseURL: "https://secret-santa-max-default-rtdb.firebaseio.com"
};
// =============================

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// Получаем параметры из URL
const urlParams = new URLSearchParams(window.location.search);
const roomCode = urlParams.get('room');
const myName = localStorage.getItem('mafiaName');
const isHost = localStorage.getItem('mafiaHost') === 'true';

if (!roomCode || !myName) {
    alert("Ошибка: нет данных комнаты или имени. Вернитесь на главную.");
    window.location.href = "mafia.html";
}

document.getElementById('roomCodeDisplay').textContent = roomCode;
document.getElementById('myNameDisplay').textContent = myName;
document.getElementById('app').style.display = 'block';

const roomRef = ref(db, `rooms/${roomCode}`);
let myRole = null;
let timerInterval = null;
let currentTimerEnd = 0;

// 1. Инициализация игрока в базе
const playerId = myName.replace(/\s+/g, '_'); 
const playerRef = ref(db, `rooms/${roomCode}/players/${playerId}`);
set(playerRef, { name: myName, alive: true, isHost: isHost });

onDisconnect(playerRef).remove();

// 2. Подписка на изменения в комнате
onValue(roomRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
        set(roomRef, { status: 'lobby', phase: 'Ожидание', timerEnd: 0 });
        return;
    }

    // Обновляем список игроков
    const players = data.players || {};
    const playerListEl = document.getElementById('playerList');
    let count = 0;
    let html = '';
    
    for (const [key, p] of Object.entries(players)) {
        count++;
        let badge = '';
        if (data.roles && data.roles[key]) {
            const r = data.roles[key];
            badge = `<span class="badge ${r}">${getRoleLabel(r)}</span>`;
            if (key === playerId) myRole = r;
        }
        
        const showBadge = isHost || key === playerId;
        const roleHtml = showBadge ? badge : '<span class="badge">???</span>';
        
        html += `<li class="player-item ${p.alive ? '' : 'dead'}">
            <span>${p.name} ${key === playerId ? '(Вы)' : ''}</span>
            ${roleHtml}
        </li>`;
    }
    playerListEl.innerHTML = html;
    document.getElementById('playerCount').textContent = count;

    if (isHost) {
        document.getElementById('hostPanel').style.display = 'block';
        document.getElementById('roleCard').style.display = 'none';
    } else {
        document.getElementById('hostPanel').style.display = 'none';
        if (myRole) {
            document.getElementById('roleCard').style.display = 'block';
            const rName = document.getElementById('myRoleName');
            rName.textContent = getRoleLabel(myRole);
            rName.className = `role-name role-${myRole}`;
            document.getElementById('myRoleDesc').textContent = getRoleDesc(myRole);
        }
    }

    if (data.timerEnd && data.timerEnd > Date.now()) {
        if (currentTimerEnd !== data.timerEnd) {
            currentTimerEnd = data.timerEnd;
            startLocalTimer(currentTimerEnd, data.phase);
        }
    } else {
        stopLocalTimer();
        document.getElementById('timerDisplay').textContent = "00:00";
        document.getElementById('phaseDisplay').textContent = data.phase || 'Ожидание';
    }
});

// 3. Функции ведущего
window.assignRoles = function() {
    if (!isHost) return;
    onValue(roomRef, (snapshot) => {
        const data = snapshot.val();
        const playerKeys = Object.keys(data.players || {});
        if (playerKeys.length < 3) return alert("Нужно минимум 3 игрока");
        
        let rolesPool = ['mafia', 'sheriff'];
        while (rolesPool.length < playerKeys.length) rolesPool.push('civ');
        rolesPool.sort(() => Math.random() - 0.5);
        
        const newRoles = {};
        playerKeys.forEach((key, i) => {
            newRoles[key] = rolesPool[i];
        });

        update(roomRef, { roles: newRoles });
    }, { onlyOnce: true });
};

window.startNight = function() {
    if (!isHost) return;
    update(roomRef, { phase: 'Ночь', timerEnd: Date.now() + 60000 });
};

window.startDay = function() {
    if (!isHost) return;
    update(roomRef, { phase: 'День', timerEnd: Date.now() + 180000 });
};

window.stopTimer = function() {
    if (!isHost) return;
    update(roomRef, { timerEnd: 0 });
};

// 4. Вспомогательные функции таймера
function startLocalTimer(endTimestamp, phase) {
    stopLocalTimer();
    document.getElementById('phaseDisplay').textContent = phase;
    
    const updateDisplay = () => {
        const left = Math.max(0, Math.floor((endTimestamp - Date.now()) / 1000));
        const m = String(Math.floor(left / 60)).padStart(2, '0');
        const s = String(left % 60).padStart(2, '0');
        document.getElementById('timerDisplay').textContent = `${m}:${s}`;
        
        if (left <= 0) {
            stopLocalTimer();
            document.getElementById('timerDisplay').textContent = "00:00";
        }
    };
    
    updateDisplay();
    timerInterval = setInterval(updateDisplay, 1000);
}

function stopLocalTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function getRoleLabel(role) {
    const map = { mafia: 'МАФИЯ', civ: 'МИРНЫЙ', sheriff: 'ШЕРИФ', don: 'ДОН' };
    return map[role] || role;
}

function getRoleDesc(role) {
    const map = {
        mafia: 'Убивайте мирных ночью.',
        civ: 'Найдите мафию днём.',
        sheriff: 'Проверяйте игроков ночью.',
        don: 'Ищите шерифа.'
    };
    return map[role] || '';
}
