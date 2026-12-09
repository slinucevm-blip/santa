mport { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getDatabase, ref, set, onValue, update, onDisconnect, push } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

const firebaseConfig = {
  databaseURL: "https://secret-santa-max-default-rtdb.firebaseio.com"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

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
const playerId = myName.replace(/\s+/g, '_');

let myRole = null;
let timerInterval = null;
let currentTimerEnd = 0;
let currentChat = 'general';
let isVotingPhase = false;
let amIReady = false;
let currentRoomData = null;

const playerRef = ref(db, `rooms/${roomCode}/players/${playerId}`);
set(playerRef, { name: myName, alive: true, isHost: isHost, ready: false });
onDisconnect(playerRef).remove();

onValue(roomRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
        set(roomRef, { status: 'lobby', phase: 'Ожидание', timerEnd: 0 });
        return;
    }
    currentRoomData = data;

    const players = data.players || {};
    const playerListEl = document.getElementById('playerList');
    let count = 0;
    let readyCount = 0;
    let html = '';
    isVotingPhase = data.phase === 'Голосование';
   
    const votes = data.votes || {};
    const voteCounts = {};
    Object.values(votes).forEach(target => { voteCounts[target] = (voteCounts[target] || 0) + 1; });

    for (const [key, p] of Object.entries(players)) {
        count++;
        if (p.ready) readyCount++;
       
        let badge = '';
        if (data.roles && data.roles[key]) {
            const r = data.roles[key];
            badge = `<span class="badge ${r}">${getRoleLabel(r)}</span>`;
            if (key === playerId) myRole = r;
        } else if (data.roles) {
            badge = `<span class="badge civ">МИРНЫЙ</span>`;
            if (key === playerId) myRole = 'civ';
        }
       
        const showBadge = isHost || key === playerId;
        const roleHtml = showBadge ? badge : '<span class="badge">???</span>';
        const readyMark = p.ready ? '🟢' : '🔴';
       
        let voteBtn = '';
        const myVote = votes[playerId];
        const targetVotes = voteCounts[key] || 0;
       
        if (isVotingPhase && p.alive) {
            const isVoted = myVote === key;
            if (key !== playerId) {
                voteBtn = `<button class="vote-btn ${isVoted ? 'voted' : ''}" onclick="event.stopPropagation(); castVote('${key}')">${isVoted ? 'Отменить' : 'Голос'}</button>`;
            }
            if (targetVotes > 0) {
                voteBtn += `<span class="vote-count">Голосов: ${targetVotes}</span>`;
            }
        }

        if (p.alive) {
            html += `<li class="player-item" onclick="openProfile('${key}')">
                <div class="player-info">
                    <span class="player-name">${readyMark} ${p.name} ${key === playerId ? '(Вы)' : ''}</span>
                    ${roleHtml}
                </div>
                <div>${voteBtn}</div>
            </li>`;
        }
    }
    playerListEl.innerHTML = html;
    document.getElementById('playerCount').textContent = count;
    document.getElementById('readyCount').textContent = `(Готовы: ${readyCount}/${count})`;

    const readyBtn = document.getElementById('readyBtn');
    if (readyBtn) {
        const myData = players[playerId];
        if (myData && myData.ready) {
            readyBtn.textContent = 'Вы готовы';
            readyBtn.classList.add('is-ready');
            amIReady = true;
        } else {
            readyBtn.textContent = 'Я готов!';
            readyBtn.classList.remove('is-ready');
            amIReady = false;
        }
    }

    if (myRole && !window.roleIntroduced && !isHost) showIntro(myRole);

    if (isHost) {
        document.getElementById('hostPanel').style.display = 'block';
        document.getElementById('roleCard').style.display = 'none';
        updateRolesSummary(count);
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

    if (isHost || (myRole === 'mafia' || myRole === 'don')) {
        document.getElementById('mafiaTab').style.display = 'block';
    } else {
        document.getElementById('mafiaTab').style.display = 'none';
        if (currentChat === 'mafia') switchChat('general');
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

window.openProfile = function(targetId) {
    if (!currentRoomData) return;
    const p = currentRoomData.players[targetId];
    if (!p) return;
    const role = currentRoomData.roles ? currentRoomData.roles[targetId] : null;
    const votes = currentRoomData.votes || {};
    const votesAgainst = Object.values(votes).filter(v => v === targetId).length;

    document.getElementById('profileName').textContent = p.name;
    const isMe = targetId === playerId;
    if (isHost || isMe) {
        const roleLabel = role ? getRoleLabel(role) : 'Нет роли';
        document.getElementById('profileRole').textContent = `Роль: ${roleLabel}`;
        document.getElementById('profileRole').style.color = role ? `var(--accent-red)` : 'var(--text-muted)';
    } else {
        document.getElementById('profileRole').textContent = 'Роль: Скрыта';
        document.getElementById('profileRole').style.color = 'var(--text-muted)';
    }
    document.getElementById('profileStatus').textContent = p.alive ? 'Жив' : 'Мёртв';
    document.getElementById('profileStatus').style.color = p.alive ? '#2ecc71' : '#ff4d6a';
    document.getElementById('profileReady').textContent = p.ready ? 'Готов' : 'Не готов';
    document.getElementById('profileReady').style.color = p.ready ? '#2ecc71' : '#888';
    document.getElementById('profileVotes').textContent = votesAgainst;
    document.getElementById('profileVotes').style.color = votesAgainst > 0 ? '#ff4d6a' : '#fff';
    document.getElementById('profileModal').classList.add('show');
};

window.closeProfile = function() { document.getElementById('profileModal').classList.remove('show'); };

window.toggleReady = function() {
    if (!myRole) return alert("Роли еще не розданы!");
    update(ref(db, `rooms/${roomCode}/players/${playerId}`), { ready: !amIReady });
};

window.castVote = function(targetId) {
    if (!isVotingPhase) return;
    const votesRef = ref(db, `rooms/${roomCode}/votes`);
    onValue(votesRef, (snapshot) => {
        const votes = snapshot.val() || {};
        const updates = {};
        if (votes[playerId] === targetId) updates[`rooms/${roomCode}/votes/${playerId}`] = null;
        else updates[`rooms/${roomCode}/votes/${playerId}`] = targetId;
        update(ref(db), updates);
    }, { onlyOnce: true });
};

window.startVote = function() { if (!isHost) return; update(roomRef, { phase: 'Голосование', timerEnd: Date.now() + 120000, votes: null }); };
window.startNight = function() { if (!isHost) return; update(roomRef, { phase: 'Ночь', timerEnd: Date.now() + 60000 }); };
window.startDay = function() { if (!isHost) return; update(roomRef, { phase: 'День', timerEnd: Date.now() + 180000 }); };
window.stopTimer = function() { if (!isHost) return; update(roomRef, { timerEnd: 0 }); };

window.resetGame = function() {
    if (!isHost) return;
    if (!confirm("Сбросить все роли и начать заново?")) return;
    onValue(roomRef, (snapshot) => {
        const data = snapshot.val();
        const updates = {};
        updates[`rooms/${roomCode}/roles`] = null;
        updates[`rooms/${roomCode}/votes`] = null;
        updates[`rooms/${roomCode}/phase`] = 'Ожидание';
        updates[`rooms/${roomCode}/timerEnd`] = 0;
        if (data.players) {
            Object.keys(data.players).forEach(key => {
                updates[`rooms/${roomCode}/players/${key}/alive`] = true;
                updates[`rooms/${roomCode}/players/${key}/ready`] = false;
            });
        }
        update(ref(db), updates);
    }, { onlyOnce: true });
    window.roleIntroduced = false;
};

window.assignRoles = function() {
    if (!isHost) return;
    onValue(roomRef, (snapshot) => {
        const data = snapshot.val();
        const playerKeys = Object.keys(data.players || {});
        const n = playerKeys.length;
        const mCount = parseInt(document.getElementById('roleMafia').value) || 0;
        const sCount = parseInt(document.getElementById('roleSheriff').value) || 0;
        const dCount = parseInt(document.getElementById('roleDoctor').value) || 0;
        const donCount = parseInt(document.getElementById('roleDon').value) || 0;
        if (mCount + sCount + dCount + donCount > n) return alert(`Ошибка: Выбрано ролей больше, чем игроков.`);
        if (n < 3) return alert("Нужно минимум 3 игрока");

        let rolesPool = [];
        for(let i=0; i<mCount; i++) rolesPool.push('mafia');
        for(let i=0; i<sCount; i++) rolesPool.push('sheriff');
        for(let i=0; i<dCount; i++) rolesPool.push('doctor');
        for(let i=0; i<donCount; i++) rolesPool.push('don');
        while (rolesPool.length < n) rolesPool.push('civ');
        rolesPool.sort(() => Math.random() - 0.5);
       
        const newRoles = {};
        playerKeys.forEach((key, i) => { newRoles[key] = rolesPool[i]; });
        const updates = { roles: newRoles };
        playerKeys.forEach(key => { updates[`players/${key}/ready`] = false; });
        update(roomRef, updates);
        window.roleIntroduced = false;
    }, { onlyOnce: true });
};

const generalChatRef = ref(db, `rooms/${roomCode}/chat/general`);
const mafiaChatRef = ref(db, `rooms/${roomCode}/chat/mafia`);
onValue(generalChatRef, (snapshot) => { if (currentChat === 'general') renderChat(snapshot.val()); });
onValue(mafiaChatRef, (snapshot) => { if (currentChat === 'mafia' && (isHost || myRole === 'mafia' || myRole === 'don')) renderChat(snapshot.val()); });

window.switchChat = function(type) {
    currentChat = type;
    document.querySelectorAll('.chat-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`.chat-tab[onclick="switchChat('${type}')"]`).classList.add('active');
    const chatRef = type === 'general' ? generalChatRef : mafiaChatRef;
    onValue(chatRef, (snapshot) => { renderChat(snapshot.val()); }, { onlyOnce: true });
};

window.sendMessage = function() {
    const input = document.getElementById('chatInput');
    const text = input.value.trim();
    if (!text) return;
    if (currentChat === 'mafia' && !isHost && myRole !== 'mafia' && myRole !== 'don') return alert("Вы не можете писать в чат мафии!");
    const chatRef = currentChat === 'general' ? generalChatRef : mafiaChatRef;
    set(push(chatRef), { author: myName, text: text, time: Date.now() });
    input.value = '';
};

function renderChat(messages) {
    const box = document.getElementById('chatMessages');
    if (!messages) { box.innerHTML = '<div style="color:#666; font-size:13px; text-align:center; margin-top:20px;">Сообщений пока нет</div>'; return; }
    let html = '';
    Object.values(messages).sort((a, b) => a.time - b.time).forEach(m => {
        html += `<div class="msg ${currentChat === 'mafia' ? 'mafia-msg' : ''}"><span class="author">${escapeHtml(m.author)}</span> ${escapeHtml(m.text)}</div>`;
    });
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
}

function escapeHtml(text) { return text.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }

function startLocalTimer(endTimestamp, phase) {
    stopLocalTimer();
    document.getElementById('phaseDisplay').textContent = phase;
    const updateDisplay = () => {
        const left = Math.max(0, Math.floor((endTimestamp - Date.now()) / 1000));
        document.getElementById('timerDisplay').textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
        if (left <= 0) { stopLocalTimer(); document.getElementById('timerDisplay').textContent = "00:00"; }
    };
    updateDisplay(); timerInterval = setInterval(updateDisplay, 1000);
}
function stopLocalTimer() { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } }

function getRoleLabel(role) { const map = { mafia: 'МАФИЯ', civ: 'МИРНЫЙ', sheriff: 'ШЕРИФ', don: 'ДОН', doctor: 'ДОКТОР' }; return map[role] || role; }
function getRoleDesc(role) { const map = { mafia: 'Убивайте мирных ночью.', civ: 'Найдите мафию днём.', sheriff: 'Проверяйте игроков ночью.', don: 'Ищите шерифа.', doctor: 'Спасайте одного игрока каждую ночь.' }; return map[role] || ''; }

function updateRolesSummary(totalPlayers) {
    const m = parseInt(document.getElementById('roleMafia').value) || 0;
    const s = parseInt(document.getElementById('roleSheriff').value) || 0;
    const d = parseInt(document.getElementById('roleDoctor').value) || 0;
    const dn = parseInt(document.getElementById('roleDon').value) || 0;
    const totalRoles = m + s + d + dn;
    const summary = document.getElementById('rolesSummary');
    if (totalRoles > totalPlayers) { summary.textContent = `Выбрано ролей: ${totalRoles} (Игроков: ${totalPlayers}) — Слишком много!`; summary.style.color = '#ff4d6a'; }
    else { summary.textContent = `Выбрано ролей: ${totalRoles} (Игроков: ${totalPlayers}) — Остальные: Мирные`; summary.style.color = 'var(--text-muted)'; }
}

['roleMafia', 'roleSheriff', 'roleDoctor', 'roleDon'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => updateRolesSummary(document.querySelectorAll('.player-item').length));
});

window.switchTab = function(tabName) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
    if (tabName === 'players') { document.getElementById('tab-players').classList.add('active'); document.getElementById('nav-players').classList.add('active'); }
    else { document.getElementById('tab-chat').classList.add('active'); document.getElementById('nav-chat').classList.add('active'); const box = document.getElementById('chatMessages'); box.scrollTop = box.scrollHeight; }
};

function showIntro(role) {
    const overlay = document.getElementById('introOverlay');
    if (!overlay || window.roleIntroduced) return;
    window.roleIntroduced = true;
    const roleName = document.getElementById('introRoleName');
    roleName.textContent = getRoleLabel(role);
    roleName.className = `intro-role role-${role}`;
    overlay.classList.add('show');
}
window.closeIntro = function() { const overlay = document.getElementById('introOverlay'); if (overlay) overlay.classList.remove('show'); };
