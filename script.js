// ==========================================
// 画面切り替えの制御
// ==========================================
const homeScreen = document.getElementById('home-screen');
const rankingScreen = document.getElementById('ranking-screen');
const playScreen = document.getElementById('play-screen');

const startBtn = document.getElementById('start-btn');
const rankBtn = document.getElementById('rank-btn');
const backBtn = document.getElementById('back-to-menu-btn');

function showScreen(screen) {
    homeScreen.classList.add('hidden');
    rankingScreen.classList.add('hidden');
    playScreen.classList.add('hidden');
    screen.classList.remove('hidden');
}

startBtn.addEventListener('click', () => {
    showScreen(playScreen);
    initGame();
});

rankBtn.addEventListener('click', () => {
    showScreen(rankingScreen);
    updateRankingDisplay();
});

backBtn.addEventListener('click', () => showScreen(homeScreen));


// ==========================================
// ランキング機能 (Local Storage)
// ==========================================
let highScores = JSON.parse(localStorage.getItem('pinball_scores')) || [0, 0, 0];

function saveScore(newScore) {
    highScores.push(newScore);
    highScores.sort((a, b) => b - a);
    highScores = highScores.slice(0, 3);
    localStorage.setItem('pinball_scores', JSON.stringify(highScores));
}

function updateRankingDisplay() {
    const list = document.getElementById('ranking-list');
    list.innerHTML = '';
    highScores.forEach((score, index) => {
        const li = document.createElement('li');
        li.textContent = `${index + 1}ST: ${String(score).padStart(6, '0')}`;
        list.appendChild(li);
    });
}


// ==========================================
// ピンボールの物理エンジン & ゲームロジック
// ==========================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let score = 0;
let ballsLeft = 3;
let gameState = 'LAUNCH'; 
let animationId;

// 重力（落下の加速）はまったり速度をキープ
const gravity = 0.12; 
let ball = { x: 0, y: 0, vx: 0, vy: 0, radius: 5.5 }; 

// フリッパーの定義
let leftFlipper = { 
    x: 90, y: 335, length: 35, 
    angle: 0.3, prevAngle: 0.3, targetAngle: 0.3, 
    baseAngle: 0.3, upAngle: -0.4 
};
let rightFlipper = { 
    x: 170, y: 335, length: 35, 
    angle: Math.PI - 0.3, prevAngle: Math.PI - 0.3, targetAngle: Math.PI - 0.3, 
    baseAngle: Math.PI - 0.3, upAngle: Math.PI + 0.4 
};

// バンパー
let bumpers = [
    { x: 80, y: 140, radius: 16, color: '#ff0055', score: 100 },
    { x: 180, y: 140, radius: 16, color: '#ff0055', score: 100 },
    { x: 130, y: 195, radius: 18, color: '#00ffff', score: 200 }
];

// 固定壁とサイドレーン（仕切り）
let sideWalls = [
    { x1: 25, y1: 320, x2: 90, y2: 335 },
    { x1: 235, y1: 320, x2: 170, y2: 335 },
    { x1: 0, y1: 150, x2: 0, y2: 310 },
    { x1: 290, y1: 150, x2: 290, y2: 310 },
    { x1: 260, y1: 400, x2: 260, y2: 45 },
    // 左側レーン仕切り
    { x1: 25, y1: 270, x2: 25, y2: 320 },
    { x1: 25, y1: 270, x2: 55, y2: 310 },
    // 右側レーン仕切り
    { x1: 235, y1: 270, x2: 235, y2: 320 },
    { x1: 235, y1: 270, x2: 205, y2: 310 }
];

// 右上天井の円弧
let curveWall = { x: 245, y: 45, radius: 45, startAngle: Math.PI * 1.5, endAngle: Math.PI * 2 };

// ABCターゲット
let targets = [
    { x: 15, y: 95, w: 25, h: 15, label: 'A', active: true },
    { x: 122, y: 85, w: 25, h: 15, label: 'B', active: true },
    { x: 220, y: 95, w: 25, h: 15, label: 'C', active: true }
];

// 得点スロット
let slots = [
    { x: 40, y: 0, w: 30, h: 40, label: '1', active: false },
    { x: 105, y: 0, w: 30, h: 40, label: '2', active: false },
    { x: 170, y: 0, w: 30, h: 40, label: '3', active: false }
];

// 左右のドロップターゲット
let dropTargets = [
    { x: 5, y: 180, w: 10, h: 20, label: 'D', active: true, side: 'left' },
    { x: 5, y: 210, w: 10, h: 20, label: 'E', active: true, side: 'left' },
    { x: 245, y: 180, w: 10, h: 20, label: 'F', active: true, side: 'right' },
    { x: 245, y: 210, w: 10, h: 20, label: 'G', active: true, side: 'right' }
];

// 通過センサー（レーン）
let sensors = [
    { x: 2, y: 320, w: 20, h: 10, type: 'out', label: 'OUT', score: 1000 },
    { x: 238, y: 320, w: 20, h: 10, type: 'out', label: 'OUT', score: 1000 },
    { x: 60, y: 320, w: 25, h: 10, type: 'return', label: 'RET', score: 500 },
    { x: 205, y: 320, w: 25, h: 10, type: 'return', label: 'RET', score: 500 }
];

canvas.width = 290;
canvas.height = 400;

function initGame() {
    score = 0;
    ballsLeft = 3;
    document.getElementById('score-val').textContent = '000000';
    document.getElementById('ball-val').textContent = ballsLeft;
    targets.forEach(t => t.active = true);
    slots.forEach(s => s.active = false);
    dropTargets.forEach(dt => dt.active = true);
    resetBall();
    
    if (animationId) cancelAnimationFrame(animationId);
    gameLoop();
}

function resetBall() {
    ball.x = 275; 
    ball.y = 380;
    ball.vx = 0;
    ball.vy = 0;
    gameState = 'LAUNCH';
}

function launchBall() {
    if (gameState === 'LAUNCH') {
        ball.vy = -16.0; 
        ball.vx = 0;
        gameState = 'PLAYING';
    }
}

// ==========================================
// コントローラー設定
// ==========================================
const keys = { left: false, right: false };

window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd') keys.right = true;
    if (e.key === ' ' || e.key === 'ArrowUp') launchBall();
});

window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
});

document.getElementById('left-touch').addEventListener('touchstart', (e) => { e.preventDefault(); keys.left = true; });
document.getElementById('left-touch').addEventListener('touchend', () => keys.left = false);
document.getElementById('right-touch').addEventListener('touchstart', (e) => { e.preventDefault(); keys.right = true; });
document.getElementById('right-touch').addEventListener('touchend', () => keys.right = false);
document.getElementById('launch-touch').addEventListener('touchstart', (e) => { e.preventDefault(); launchBall(); });


// ==========================================
// 物理シミュレーションのアップデート
// ==========================================
function update() {
    leftFlipper.prevAngle = leftFlipper.angle;
    rightFlipper.prevAngle = rightFlipper.angle;

    leftFlipper.targetAngle = keys.left ? leftFlipper.upAngle : leftFlipper.baseAngle;
    rightFlipper.targetAngle = keys.right ? rightFlipper.upAngle : rightFlipper.baseAngle;

    leftFlipper.angle += (leftFlipper.targetAngle - leftFlipper.angle) * 0.4;
    rightFlipper.angle += (rightFlipper.targetAngle - rightFlipper.angle) * 0.4;

    if (gameState === 'LAUNCH' || gameState === 'GAMEOVER') return;

    const substeps = 4;
    for (let step = 0; step < substeps; step++) {
        ball.vy += gravity / substeps;
        ball.x += ball.vx / substeps;
        ball.y += ball.vy / substeps;

        // リミッターの上限は維持（打ち出し速度を殺さないため）
        ball.vx = Math.max(-12, Math.min(12, ball.vx));
        ball.vy = Math.max(-18, Math.min(12, ball.vy));

        if (ball.x - ball.radius < 0) { ball.x = ball.radius; ball.vx *= -0.6; }
        if (ball.x + ball.radius > canvas.width) { ball.x = canvas.width - ball.radius; ball.vx *= -0.6; }
        if (ball.y - ball.radius < 0) { ball.y = ball.radius; ball.vy *= -0.6; }

        sideWalls.forEach(wall => {
            // 【修正】壁への激突時の反発（bounciness）を 0.5 -> 0.25 に半減
            checkLineCollision(wall.x1, wall.y1, wall.x2, wall.y2, 0.25);
        });

        let dxCurve = ball.x - curveWall.x;
        let dyCurve = ball.y - curveWall.y;
        let distCurve = Math.sqrt(dxCurve * dxCurve + dyCurve * dyCurve);
        
        if (distCurve > (curveWall.radius - ball.radius) && ball.x > curveWall.x && ball.y < curveWall.y) {
            let angle = Math.atan2(dyCurve, dxCurve);
            ball.x = curveWall.x + Math.cos(angle) * (curveWall.radius - ball.radius);
            
            let tangentX = -Math.sin(angle);
            let tangentY = Math.cos(angle);
            let speedOnTangent = ball.vx * tangentX + ball.vy * tangentY;
            
            ball.vx = tangentX * speedOnTangent * 0.95;
            ball.vy = tangentY * speedOnTangent * 0.95;
        }

        // バンパーとの衝突
        bumpers.forEach(bumper => {
            let dx = ball.x - bumper.x;
            let dy = ball.y - bumper.y;
            let distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < ball.radius + bumper.radius) {
                let angle = Math.atan2(dy, dx);
                ball.x = bumper.x + Math.cos(angle) * (ball.radius + bumper.radius);
                
                ball.vx = Math.cos(angle) * 4.8;
                ball.vy = Math.sin(angle) * 4.8;
                if (step === 0) addScore(bumper.score);
            }
        });

        checkFlipperPhysics(leftFlipper, false, substeps);
        checkFlipperPhysics(rightFlipper, true, substeps);
    }

    // ドロップターゲットの衝突判定
    dropTargets.forEach(dt => {
        if (!dt.active) return;
        if (ball.x + ball.radius > dt.x && ball.x - ball.radius < dt.x + dt.w &&
            ball.y + ball.radius > dt.y && ball.y - ball.radius < dt.y + dt.h) {
            
            dt.active = false;
            ball.vx *= -1.1; 
            addScore(500);

            let sideTargets = dropTargets.filter(t => t.side === dt.side);
            if (sideTargets.every(t => !t.active)) {
                addScore(3000); 
                setTimeout(() => {
                    sideTargets.forEach(t => t.active = true);
                }, 1500);
            }
        }
    });

    // 通過センサー（レーン）の判定
    sensors.forEach(s => {
        if (ball.x > s.x && ball.x < s.x + s.w && ball.y > s.y && ball.y < s.y + s.h) {
            if (ball.vy > 0 && !s.cooldown) {
                addScore(s.score);
                s.cooldown = true;
                setTimeout(() => s.cooldown = false, 1000);
            }
        }
    });

    // スロットの判定
    slots.forEach(s => {
        if (ball.x > s.x && ball.x < s.x + s.w && ball.y > s.y && ball.y < s.y + s.h) {
            if (!s.active) {
                s.active = true;
                addScore(500);
                if (slots.every(slot => slot.active)) {
                    addScore(5000);
                    setTimeout(() => slots.forEach(slot => slot.active = false), 1500);
                }
            }
        }
    });

    // ABCターゲットの判定
    targets.forEach(t => {
        if (!t.active) return;
        if (ball.x + ball.radius > t.x && ball.x - ball.radius < t.x + t.w &&
            ball.y + ball.radius > t.y && ball.y - ball.radius < t.y + t.h) {
            t.active = false;
            ball.vy *= -1.1; 
            addScore(300);
            if (targets.every(tar => !tar.active)) {
                addScore(2000);
                setTimeout(() => targets.forEach(tar => tar.active = true), 1000);
            }
        }
    });

    // 落下判定
    if (ball.y > canvas.height) {
        ballsLeft--;
        document.getElementById('ball-val').textContent = ballsLeft;
        if (ballsLeft > 0) {
            resetBall();
        } else {
            gameState = 'GAMEOVER';
            cancelAnimationFrame(animationId); 
            saveScore(score);
            setTimeout(() => {
                alert(`GAME OVER\nSCORE: ${score}`);
                showScreen(homeScreen); 
            }, 50);
        }
    }
}

function addScore(pts) {
    score += pts;
    document.getElementById('score-val').textContent = String(score).padStart(6, '0');
}

function checkLineCollision(x1, y1, x2, y2, bounciness = 1.0) {
    let ABx = ball.x - x1;
    let ABy = ball.y - y1;
    let CDx = x2 - x1;
    let CDy = y2 - y1;

    let dot = ABx * CDx + ABy * CDy;
    let len_sq = CDx * CDx + CDy * CDy;
    let param = len_sq !== 0 ? dot / len_sq : -1;

    let xx, yy;
    if (param < 0) { xx = x1; yy = y1; }
    else if (param > 1) { xx = x2; yy = y2; }
    else { xx = x1 + param * CDx; yy = y1 + param * CDy; }

    let dx = ball.x - xx;
    let dy = ball.y - yy;
    let dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < ball.radius) {
        let angle = Math.atan2(dy, dx);
        ball.x = xx + Math.cos(angle) * ball.radius;
        ball.y = yy + Math.sin(angle) * ball.radius;
        
        let nx = Math.cos(angle);
        let ny = Math.sin(angle);
        let tx = -ny;
        let ty = nx;

        let vn = ball.vx * nx + ball.vy * ny; 
        let vt = ball.vx * tx + ball.vy * ty; 

        if (vn < 0) vn = -vn * bounciness;

        ball.vx = vn * nx + vt * tx;
        ball.vy = vn * ny + vt * ty;
    }
}

function checkFlipperPhysics(flipper, isRight, substeps) {
    let tipX = flipper.x + Math.cos(flipper.angle) * flipper.length;
    let tipY = flipper.y + Math.sin(flipper.angle) * flipper.length;

    let ABx = ball.x - flipper.x;
    let ABy = ball.y - flipper.y;
    let CDx = tipX - flipper.x;
    let CDy = tipY - flipper.y;

    let dot = ABx * CDx + ABy * CDy;
    let len_sq = CDx * CDx + CDy * CDy;
    let param = len_sq !== 0 ? dot / len_sq : -1;

    let xx, yy;
    if (param < 0) { xx = flipper.x; yy = flipper.y; }
    else if (param > 1) { xx = tipX; yy = tipY; }
    else { xx = flipper.x + param * CDx; yy = flipper.y + param * CDy; }

    let dx = ball.x - xx;
    let dy = ball.y - yy;
    let dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < ball.radius) {
        let angle = Math.atan2(dy, dx);
        ball.x = xx + Math.cos(angle) * ball.radius;
        ball.y = yy + Math.sin(angle) * ball.radius;

        let nx = Math.cos(angle);
        let ny = Math.sin(angle);
        let tx = -ny;
        let ty = nx;

        let angularVelocity = (flipper.angle - flipper.prevAngle) * substeps;
        let distFromBase = Math.sqrt((xx - flipper.x) ** 2 + (yy - flipper.y) ** 2);
        let flipperVx = -angularVelocity * distFromBase * Math.sin(flipper.angle);
        let flipperVy = angularVelocity * distFromBase * Math.cos(flipper.angle);

        let relVx = ball.vx - flipperVx;
        let relVy = ball.vy - flipperVy;

        let vn = relVx * nx + relVy * ny; 
        let vt = relVx * tx + relVy * ty; 

        if (vn < 0) {
            // 【修正】フリッパーから伝わる力を約半分に減衰 (0.42 -> 0.22)
            vn = -vn * 0.22;
        }

        ball.vx = (vn * nx + vt * tx) + flipperVx;
        ball.vy = (vn * ny + vt * ty) + flipperVy;
    }
}

// ==========================================
// 描画処理
// ==========================================
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 固定壁の描画
    ctx.strokeStyle = '#3333cc'; 
    ctx.lineWidth = 4;
    sideWalls.forEach(wall => {
        ctx.beginPath();
        ctx.moveTo(wall.x1, wall.y1);
        ctx.lineTo(wall.x2, wall.y2);
        ctx.stroke();
        ctx.closePath();
    });

    // 右上天井の円弧を描画
    ctx.beginPath();
    ctx.arc(curveWall.x, curveWall.y, curveWall.radius, curveWall.startAngle, curveWall.endAngle);
    ctx.stroke();
    ctx.closePath();

    // 通過センサー（レーン）のガイド線描画
    sensors.forEach(s => {
        ctx.strokeStyle = s.type === 'out' ? 'rgba(255, 0, 0, 0.4)' : 'rgba(0, 255, 0, 0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y + s.h/2);
        ctx.lineTo(s.x + s.w, s.y + s.h/2);
        ctx.stroke();
    });

    // ドロップターゲットの描画
    dropTargets.forEach(dt => {
        if (!dt.active) return;
        ctx.fillStyle = '#00ffaa';
        ctx.fillRect(dt.x, dt.y, dt.w, dt.h);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(dt.x, dt.y, dt.w, dt.h);
        ctx.fillStyle = '#000';
        ctx.font = '10px monospace';
        ctx.fillText(dt.label, dt.x + 2, dt.y + 14);
    });

    // 最上部スロット
    slots.forEach(s => {
        ctx.strokeStyle = s.active ? '#00ff00' : '#444'; 
        ctx.fillStyle = s.active ? 'rgba(0, 255, 0, 0.2)' : 'transparent';
        ctx.lineWidth = 2;
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeRect(s.x, s.y, s.w, s.h);

        ctx.fillStyle = s.active ? '#00ff00' : '#666';
        ctx.font = '10px "Press Start 2P"';
        ctx.fillText(s.label, s.x + s.w/2 - 4, s.y + s.h/2 + 4);
    });

    // ABCターゲット
    targets.forEach(t => {
        if (!t.active) return;
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(t.x, t.y, t.w, t.h);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(t.x, t.y, t.w, t.h);

        ctx.fillStyle = '#000';
        ctx.font = '9px "Press Start 2P"';
        ctx.fillText(t.label, t.x + t.w / 2 - 4, t.y + t.h / 2 + 4);
    });

    // バンパー
    bumpers.forEach(bumper => {
        ctx.beginPath();
        ctx.arc(bumper.x, bumper.y, bumper.radius, 0, Math.PI * 2);
        ctx.fillStyle = bumper.color;
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
    });

    // 左フリッパーの描画
    ctx.beginPath();
    ctx.moveTo(leftFlipper.x, leftFlipper.y);
    ctx.lineTo(leftFlipper.x + Math.cos(leftFlipper.angle) * leftFlipper.length, leftFlipper.y + Math.sin(leftFlipper.angle) * leftFlipper.length);
    ctx.strokeStyle = '#ff0055';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.closePath();

    // 右フリッパーの描画
    ctx.beginPath();
    ctx.moveTo(rightFlipper.x, rightFlipper.y);
    ctx.lineTo(rightFlipper.x + Math.cos(rightFlipper.angle) * rightFlipper.length, rightFlipper.y + Math.sin(rightFlipper.angle) * rightFlipper.length);
    ctx.strokeStyle = '#ff0055';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.closePath();

    // ボールの描画
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.closePath();
}

function gameLoop() {
    update();
    draw();
    animationId = requestAnimationFrame(gameLoop);
}