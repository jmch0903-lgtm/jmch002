/**
 * Tower of Hanoi - Core Game Logic & Audio Synthesis
 */

// Game State
let state = {
    ringCount: 5,
    rods: [[], [], []], // rod 0 (A), rod 1 (B), rod 2 (C)
    selectedRod: null,  // index of currently selected rod (for click-to-move)
    moves: 0,
    startTime: null,
    elapsedTime: 0,     // in seconds
    timerInterval: null,
    history: [],        // State history for Undo [ {rodsState, moves, elapsedTime} ]
    historyIndex: -1,   // Current pointer in history
    isSolving: false,
    solveGenerator: null,
    solveTimeoutId: null,
    solveSpeed: 1.0,    // Multiplier
    soundMuted: false,
    bestScores: {}      // { ringCount: { moves, time } }
};

// DOM Cache - Using lazy getters to ensure they are queried only when needed (after DOM is parsed)
const dom = {
    get ringCountSlider() { return document.getElementById('ring-count'); },
    get ringCountVal() { return document.getElementById('ring-count-val'); },
    get statMoves() { return document.getElementById('stat-moves'); },
    get statOptimalMoves() { return document.getElementById('stat-optimal-moves'); },
    get statTimer() { return document.getElementById('stat-timer'); },
    get btnRestart() { return document.getElementById('btn-restart'); },
    get btnUndo() { return document.getElementById('btn-undo'); },
    get btnRedo() { return document.getElementById('btn-redo'); },
    get btnSolveToggle() { return document.getElementById('btn-solve-toggle'); },
    get solveText() { return document.getElementById('solve-text'); },
    get solveSpeedSlider() { return document.getElementById('solve-speed'); },
    get solveSpeedVal() { return document.getElementById('solve-speed-val'); },
    get btnSound() { return document.getElementById('btn-sound'); },
    get iconSoundOn() { return document.querySelector('.icon-sound-on'); },
    get iconSoundOff() { return document.querySelector('.icon-sound-off'); },
    get btnHelp() { return document.getElementById('btn-help'); },
    get btnHelpClose() { return document.getElementById('btn-help-close'); },
    get helpModal() { return document.getElementById('help-modal'); },
    get victoryModal() { return document.getElementById('victory-modal'); },
    get modalMoves() { return document.getElementById('modal-moves'); },
    get modalOptimal() { return document.getElementById('modal-optimal'); },
    get modalTime() { return document.getElementById('modal-time'); },
    get modalEfficiency() { return document.getElementById('modal-efficiency'); },
    get btnModalRestart() { return document.getElementById('btn-modal-restart'); },
    get rods() {
        return [
            document.getElementById('rod-0'),
            document.getElementById('rod-1'),
            document.getElementById('rod-2')
        ];
    },
    get confettiCanvas() { return document.getElementById('confetti-canvas'); }
};

// Web Audio API Setup
let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

function playTone(freq, type, duration, volume = 0.15) {
    if (state.soundMuted) return;
    try {
        initAudio();
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
        // Smooth decay
        gainNode.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + duration);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
        console.warn('Audio playback failed:', e);
    }
}

const sound = {
    select: () => playTone(600, 'sine', 0.1, 0.1),
    deselect: () => playTone(450, 'sine', 0.08, 0.08),
    drop: () => playTone(350, 'triangle', 0.15, 0.2),
    error: () => {
        playTone(150, 'sawtooth', 0.25, 0.15);
        playTone(145, 'sawtooth', 0.25, 0.15); // Dual oscillator thick dissonance
    },
    success: () => {
        const now = audioCtx ? audioCtx.currentTime : 0;
        const scale = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
        scale.forEach((f, i) => {
            setTimeout(() => playTone(f, 'sine', 0.2, 0.1), i * 70);
        });
    },
    victory: () => {
        const chords = [
            [261.63, 329.63, 392.00, 523.25], // C Major
            [349.23, 440.00, 523.25, 698.46], // F Major
            [392.00, 493.88, 587.33, 783.99], // G Major
            [523.25, 659.25, 783.99, 1046.50] // C Major Octave Up
        ];
        chords.forEach((chord, chordIdx) => {
            setTimeout(() => {
                chord.forEach(freq => {
                    playTone(freq, 'sine', 0.6, 0.08);
                });
            }, chordIdx * 300);
        });
    }
};

// Canvas Confetti System
const confetti = {
    get ctx() { return dom.confettiCanvas.getContext('2d'); },
    particles: [],
    active: false,
    
    resize: function() {
        dom.confettiCanvas.width = window.innerWidth;
        dom.confettiCanvas.height = window.innerHeight;
    },
    
    start: function() {
        this.resize();
        this.particles = [];
        const colors = ['#00f2fe', '#4facfe', '#9b51e0', '#ff007f', '#2ecc71', '#feca57'];
        
        for (let i = 0; i < 150; i++) {
            this.particles.push({
                x: Math.random() * dom.confettiCanvas.width,
                y: Math.random() * dom.confettiCanvas.height - dom.confettiCanvas.height,
                size: Math.random() * 8 + 4,
                color: colors[Math.floor(Math.random() * colors.length)],
                speedX: Math.random() * 4 - 2,
                speedY: Math.random() * 5 + 3,
                rotation: Math.random() * 360,
                rotationSpeed: Math.random() * 4 - 2
            });
        }
        
        if (!this.active) {
            this.active = true;
            this.loop();
        }
    },
    
    stop: function() {
        this.active = false;
        this.ctx.clearRect(0, 0, dom.confettiCanvas.width, dom.confettiCanvas.height);
    },
    
    loop: function() {
        if (!confetti.active) return;
        confetti.ctx.clearRect(0, 0, dom.confettiCanvas.width, dom.confettiCanvas.height);
        
        let alive = false;
        confetti.particles.forEach(p => {
            p.y += p.speedY;
            p.x += p.speedX;
            p.rotation += p.rotationSpeed;
            
            if (p.y < dom.confettiCanvas.height) {
                alive = true;
            }
            
            confetti.ctx.save();
            confetti.ctx.translate(p.x, p.y);
            confetti.ctx.rotate((p.rotation * Math.PI) / 180);
            confetti.ctx.fillStyle = p.color;
            confetti.ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            confetti.ctx.restore();
        });
        
        if (alive) {
            requestAnimationFrame(confetti.loop);
        } else {
            confetti.active = false;
        }
    }
};

window.addEventListener('resize', () => {
    if (confetti.active) confetti.resize();
});

// Setup Game Board & Ring Initialization
function initGame() {
    stopSolver();
    stopTimer();
    
    state.ringCount = parseInt(dom.ringCountSlider.value);
    dom.ringCountVal.textContent = state.ringCount;
    
    // Clear rods and fill rod 0 with rings [ringCount, ..., 1]
    state.rods = [[], [], []];
    for (let i = state.ringCount; i >= 1; i--) {
        state.rods[0].push(i);
    }
    
    state.selectedRod = null;
    state.moves = 0;
    state.elapsedTime = 0;
    state.history = [];
    state.historyIndex = -1;
    
    const minMoves = Math.pow(2, state.ringCount) - 1;
    dom.statOptimalMoves.textContent = minMoves;
    dom.statMoves.textContent = '0';
    dom.statTimer.textContent = '00:00';
    
    saveHistoryState();
    updateUndoRedoButtons();
    renderRods();
    confetti.stop();
    
    // Load high scores from localStorage if available
    loadBestScores();
}

function renderRods() {
    state.rods.forEach((ringArray, rodIndex) => {
        const rodContainer = dom.rods[rodIndex];
        const stackElement = rodContainer.querySelector('.ring-stack');
        
        // Remove selection/hover effects
        rodContainer.classList.remove('selected', 'drag-over', 'drag-over-invalid');
        if (state.selectedRod === rodIndex) {
            rodContainer.classList.add('selected');
        }
        
        // Render rings inside this stack
        stackElement.innerHTML = '';
        ringArray.forEach((ringSize, index) => {
            const isTop = (index === ringArray.length - 1);
            const ringEl = document.createElement('div');
            ringEl.className = `ring ring-size-${ringSize}`;
            ringEl.textContent = ringSize;
            
            // Apply absolute position calculation for visual stack height
            // We use standard layouts but let's set draggable attributes
            if (isTop && !state.isSolving) {
                ringEl.setAttribute('draggable', 'true');
                ringEl.classList.add('draggable-top');
                
                // Drag start
                ringEl.addEventListener('dragstart', (e) => {
                    initAudio();
                    e.dataTransfer.setData('text/plain', rodIndex.toString());
                    // Delay adding class to keep original visible during drag start
                    setTimeout(() => ringEl.classList.add('dragging'), 0);
                });
                
                ringEl.addEventListener('dragend', () => {
                    ringEl.classList.remove('dragging');
                    // Clean drag over feedback on all rods
                    dom.rods.forEach(r => r.classList.remove('drag-over', 'drag-over-invalid'));
                });
            } else {
                ringEl.setAttribute('draggable', 'false');
            }
            
            stackElement.appendChild(ringEl);
        });
    });
}

// History Management
function saveHistoryState() {
    // Slice history up to historyIndex to discard any redo steps if we do a new move
    state.history = state.history.slice(0, state.historyIndex + 1);
    
    state.history.push({
        rods: JSON.parse(JSON.stringify(state.rods)),
        moves: state.moves,
        elapsedTime: state.elapsedTime
    });
    
    state.historyIndex = state.history.length - 1;
}

function updateUndoRedoButtons() {
    dom.btnUndo.disabled = (state.historyIndex <= 0 || state.isSolving);
    dom.btnRedo.disabled = (state.historyIndex >= state.history.length - 1 || state.isSolving);
}

function undo() {
    if (state.historyIndex > 0 && !state.isSolving) {
        state.historyIndex--;
        loadHistoryState(state.historyIndex);
        sound.deselect();
    }
}

function redo() {
    if (state.historyIndex < state.history.length - 1 && !state.isSolving) {
        state.historyIndex++;
        loadHistoryState(state.historyIndex);
        sound.select();
    }
}

function loadHistoryState(idx) {
    const hist = state.history[idx];
    state.rods = JSON.parse(JSON.stringify(hist.rods));
    state.moves = hist.moves;
    state.elapsedTime = hist.elapsedTime;
    
    dom.statMoves.textContent = state.moves;
    updateTimerDisplay();
    state.selectedRod = null;
    
    renderRods();
    updateUndoRedoButtons();
}

// Timer Controls
function startTimer() {
    if (state.timerInterval) return;
    state.startTime = Date.now() - (state.elapsedTime * 1000);
    state.timerInterval = setInterval(() => {
        state.elapsedTime = Math.floor((Date.now() - state.startTime) / 1000);
        updateTimerDisplay();
    }, 1000);
}

function stopTimer() {
    if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
    }
}

function updateTimerDisplay() {
    const mins = Math.floor(state.elapsedTime / 60).toString().padStart(2, '0');
    const secs = (state.elapsedTime % 60).toString().padStart(2, '0');
    dom.statTimer.textContent = `${mins}:${secs}`;
}

// Core Game Move Execution
function isValidMove(fromRod, toRod) {
    if (fromRod === toRod) return false;
    const sourceStack = state.rods[fromRod];
    const targetStack = state.rods[toRod];
    
    if (sourceStack.length === 0) return false;
    if (targetStack.length === 0) return true;
    
    const movingRing = sourceStack[sourceStack.length - 1];
    const topTargetRing = targetStack[targetStack.length - 1];
    
    return movingRing < topTargetRing;
}

function executeMove(fromRod, toRod, isManual = true) {
    if (!isValidMove(fromRod, toRod)) {
        if (isManual) {
            triggerErrorFeedback(fromRod);
        }
        return false;
    }
    
    // Start timer on the first move
    if (state.moves === 0 && !state.isSolving) {
        startTimer();
    }
    
    const ring = state.rods[fromRod].pop();
    state.rods[toRod].push(ring);
    state.moves++;
    dom.statMoves.textContent = state.moves;
    
    if (isManual) {
        sound.drop();
        saveHistoryState();
        updateUndoRedoButtons();
    }
    
    renderRods();
    checkVictory();
    return true;
}

function triggerErrorFeedback(rodIndex) {
    sound.error();
    
    // Animate shake on the top ring of the selected rod
    const stackElement = dom.rods[rodIndex].querySelector('.ring-stack');
    const topRingEl = stackElement.lastElementChild;
    if (topRingEl) {
        topRingEl.classList.add('shake');
        topRingEl.addEventListener('animationend', () => {
            topRingEl.classList.remove('shake');
        }, { once: true });
    }
}

function checkVictory() {
    const targetRod = 2; // Destination is rod C (index 2)
    if (state.rods[targetRod].length === state.ringCount) {
        stopTimer();
        stopSolver();
        
        setTimeout(() => {
            sound.victory();
            confetti.start();
            showVictoryModal();
        }, 300);
    }
}

// Solver implementation using Generators
// Yields moves: { from: 0, to: 2 }
function* solveHanoi(n, from, to, aux) {
    if (n === 1) {
        yield { from, to };
        return;
    }
    yield* solveHanoi(n - 1, from, aux, to);
    yield { from, to };
    yield* solveHanoi(n - 1, aux, to, from);
}

function startSolver() {
    initAudio();
    if (state.isSolving) return;
    
    // If we've already made moves, let's reset to clean start first
    // because standard solver assumes all rings are stacked on A (rod 0)
    // If not on A, let's reset first for consistency.
    const isCleanStart = state.rods[0].length === state.ringCount;
    if (!isCleanStart) {
        initGame();
    }
    
    state.isSolving = true;
    state.selectedRod = null;
    stopTimer(); // Solver doesn't count towards standard timer
    
    dom.btnSolveToggle.classList.remove('btn-accent');
    dom.btnSolveToggle.classList.add('btn-secondary');
    dom.btnSolveToggle.querySelector('.icon-play').classList.add('hidden');
    dom.btnSolveToggle.querySelector('.icon-pause').classList.remove('hidden');
    dom.solveText.textContent = "일시 정지";
    
    // Disable Undo/Redo/Count slider during auto-solving
    dom.ringCountSlider.disabled = true;
    updateUndoRedoButtons();
    
    state.solveGenerator = solveHanoi(state.ringCount, 0, 2, 1);
    runSolverStep();
}

function runSolverStep() {
    if (!state.isSolving) return;
    
    const nextMove = state.solveGenerator.next();
    if (!nextMove.done) {
        const { from, to } = nextMove.value;
        
        // Visual highlight source rod briefly
        dom.rods[from].classList.add('selected');
        sound.select();
        
        setTimeout(() => {
            dom.rods[from].classList.remove('selected');
            executeMove(from, to, false); // false = solver mode (no history save)
            sound.drop();
            
            // Schedule next step based on speed
            const baseInterval = 800; // ms
            const interval = baseInterval / state.solveSpeed;
            state.solveTimeoutId = setTimeout(runSolverStep, interval);
        }, 150 / state.solveSpeed);
    } else {
        // Solving complete
        stopSolver();
        checkVictory();
    }
}

function pauseSolver() {
    if (!state.isSolving) return;
    state.isSolving = false;
    if (state.solveTimeoutId) {
        clearTimeout(state.solveTimeoutId);
        state.solveTimeoutId = null;
    }
    
    dom.btnSolveToggle.classList.add('btn-accent');
    dom.btnSolveToggle.classList.remove('btn-secondary');
    dom.btnSolveToggle.querySelector('.icon-play').classList.remove('hidden');
    dom.btnSolveToggle.querySelector('.icon-pause').classList.add('hidden');
    dom.solveText.textContent = "자동 해결 재개";
    
    // Re-enable controls
    dom.ringCountSlider.disabled = false;
    updateUndoRedoButtons();
}

function stopSolver() {
    state.isSolving = false;
    if (state.solveTimeoutId) {
        clearTimeout(state.solveTimeoutId);
        state.solveTimeoutId = null;
    }
    state.solveGenerator = null;
    
    dom.btnSolveToggle.classList.add('btn-accent');
    dom.btnSolveToggle.classList.remove('btn-secondary');
    dom.btnSolveToggle.querySelector('.icon-play').classList.remove('hidden');
    dom.btnSolveToggle.querySelector('.icon-pause').classList.add('hidden');
    dom.solveText.textContent = "자동 해결 시작";
    
    dom.ringCountSlider.disabled = false;
    updateUndoRedoButtons();
}

// Drag & Drop event bindings for rods
function setupDragAndDrop() {
    state.rods.forEach((_, rodIndex) => {
        const rodContainer = dom.rods[rodIndex];
        
        // Drag Over
        rodContainer.addEventListener('dragover', (e) => {
            e.preventDefault();
            const sourceRodIndex = parseInt(e.dataTransfer.getData('text/plain'));
            if (isNaN(sourceRodIndex)) return;
            
            if (isValidMove(sourceRodIndex, rodIndex)) {
                rodContainer.classList.add('drag-over');
                rodContainer.classList.remove('drag-over-invalid');
            } else {
                rodContainer.classList.add('drag-over-invalid');
                rodContainer.classList.remove('drag-over');
            }
        });
        
        // Drag Leave
        rodContainer.addEventListener('dragleave', () => {
            rodContainer.classList.remove('drag-over', 'drag-over-invalid');
        });
        
        // Drop
        rodContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            rodContainer.classList.remove('drag-over', 'drag-over-invalid');
            
            const sourceRodIndex = parseInt(e.dataTransfer.getData('text/plain'));
            if (isNaN(sourceRodIndex)) return;
            
            executeMove(sourceRodIndex, rodIndex);
        });
    });
}

// Click-to-move bindings for rods
function setupClickToMove() {
    state.rods.forEach((_, rodIndex) => {
        const rodContainer = dom.rods[rodIndex];
        rodContainer.addEventListener('click', (e) => {
            initAudio();
            if (state.isSolving) return;
            
            if (state.selectedRod === null) {
                // If selecting first rod
                if (state.rods[rodIndex].length > 0) {
                    state.selectedRod = rodIndex;
                    sound.select();
                    renderRods();
                } else {
                    // Clicking empty rod is a fail sound
                    sound.error();
                }
            } else {
                // If rod is already selected
                if (state.selectedRod === rodIndex) {
                    // Clicking selected rod again deselects it
                    state.selectedRod = null;
                    sound.deselect();
                    renderRods();
                } else {
                    // Attempting move
                    const source = state.selectedRod;
                    const success = executeMove(source, rodIndex);
                    if (success) {
                        state.selectedRod = null;
                        renderRods();
                    } else {
                        // Keep selection but trigger error feedback
                        triggerErrorFeedback(source);
                    }
                }
            }
        });
    });
}

// Modals UI Actions
function showVictoryModal() {
    const optimal = Math.pow(2, state.ringCount) - 1;
    const efficiency = Math.round((optimal / state.moves) * 100);
    
    dom.modalMoves.textContent = state.moves;
    dom.modalOptimal.textContent = optimal;
    
    const mins = Math.floor(state.elapsedTime / 60).toString().padStart(2, '0');
    const secs = (state.elapsedTime % 60).toString().padStart(2, '0');
    dom.modalTime.textContent = `${mins}:${secs}`;
    dom.modalEfficiency.textContent = `${efficiency}%`;
    
    dom.victoryModal.classList.remove('hidden');
    
    // Save high score
    saveHighScore(state.ringCount, state.moves, state.elapsedTime);
}

function saveHighScore(rings, moves, time) {
    const key = `hanoi_best_r${rings}`;
    const saved = localStorage.getItem(key);
    
    let isBetter = false;
    if (saved) {
        const score = JSON.parse(saved);
        if (moves < score.moves || (moves === score.moves && time < score.time)) {
            isBetter = true;
        }
    } else {
        isBetter = true;
    }
    
    if (isBetter) {
        localStorage.setItem(key, JSON.stringify({ moves, time }));
        loadBestScores();
    }
}

function loadBestScores() {
    const key = `hanoi_best_r${state.ringCount}`;
    const saved = localStorage.getItem(key);
    // Display if we have saved scores somewhere in the UI, or could log
    if (saved) {
        const score = JSON.parse(saved);
        const mins = Math.floor(score.time / 60).toString().padStart(2, '0');
        const secs = (score.time % 60).toString().padStart(2, '0');
        // Console log or UI integration can go here if needed.
    }
}

// Global Event Listeners
function setupEvents() {
    // Ring Count slider
    dom.ringCountSlider.addEventListener('input', () => {
        initGame();
    });
    
    // Restart button
    dom.btnRestart.addEventListener('click', () => {
        sound.deselect();
        initGame();
    });
    
    // Modal buttons
    dom.btnModalRestart.addEventListener('click', () => {
        dom.victoryModal.classList.add('hidden');
        initGame();
    });
    
    // Undo / Redo
    dom.btnUndo.addEventListener('click', undo);
    dom.btnRedo.addEventListener('click', redo);
    
    // Solver toggle
    dom.btnSolveToggle.addEventListener('click', () => {
        if (state.isSolving) {
            pauseSolver();
        } else {
            startSolver();
        }
    });
    
    // Solve Speed
    dom.solveSpeedSlider.addEventListener('input', (e) => {
        state.solveSpeed = parseFloat(e.target.value);
        dom.solveSpeedVal.textContent = state.solveSpeed.toFixed(1);
    });
    
    // Sound Toggle
    state.soundMuted = localStorage.getItem('hanoi_muted') === 'true';
    updateSoundButtonUI();
    
    dom.btnSound.addEventListener('click', () => {
        state.soundMuted = !state.soundMuted;
        localStorage.setItem('hanoi_muted', state.soundMuted.toString());
        updateSoundButtonUI();
        initAudio();
        if (!state.soundMuted) {
            sound.select();
        }
    });
    
    // Help modal triggers
    dom.btnHelp.addEventListener('click', () => {
        dom.helpModal.classList.remove('hidden');
        sound.select();
    });
    
    dom.btnHelpClose.addEventListener('click', () => {
        dom.helpModal.classList.add('hidden');
        sound.deselect();
    });
    
    // Click outside to close modals
    window.addEventListener('click', (e) => {
        if (e.target === dom.helpModal) {
            dom.helpModal.classList.add('hidden');
            sound.deselect();
        }
    });
    
    // Keyboard navigation (Arrow keys to navigate/select)
    window.addEventListener('keydown', (e) => {
        if (state.isSolving) return;
        if (e.key === '1' || e.key === '2' || e.key === '3') {
            const rodIdx = parseInt(e.key) - 1;
            dom.rods[rodIdx].querySelector('.rod-clickable-area').click();
        }
    });
}

function updateSoundButtonUI() {
    if (state.soundMuted) {
        dom.iconSoundOn.classList.add('hidden');
        dom.iconSoundOff.classList.remove('hidden');
    } else {
        dom.iconSoundOn.classList.remove('hidden');
        dom.iconSoundOff.classList.add('hidden');
    }
}

// Initial Kick-off
document.addEventListener('DOMContentLoaded', () => {
    setupEvents();
    setupDragAndDrop();
    setupClickToMove();
    initGame();
});
