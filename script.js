const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const width = canvas.width;
const height = canvas.height;

// --- STATE ---
let scale = 45;
let rotation = { x: -0.6, y: 0.8 };
let pan = { x: 0, y: 0 };
let dragging = null;
let rotating = false;
let panning = false;
let lastMouse = null;

let target1 = { x: 1, y: 0, z: 0 };
let target2 = { x: 0, y: 1, z: 0 };
let target3 = { x: 0, y: 0, z: 1 };
let inputVector = { x: 2, y: 1, z: 0 };

const cameraDist = 18;
let matrixCells = [];

// --- MATH ---
const lerp = (a, b, t) => a + (b - a) * t;
const snap = (v) => document.getElementById("snapToggle").checked ? Math.round(v) : v;

function toCanvas(v) {
    let p = { ...v };
    if (document.getElementById("mode3D").checked) {
        // Rotation
        const cosY = Math.cos(rotation.y), sinY = Math.sin(rotation.y);
        let x = cosY * p.x + sinY * p.z;
        let z = -sinY * p.x + cosY * p.z;
        const cosX = Math.cos(rotation.x), sinX = Math.sin(rotation.x);
        let y = cosX * p.y - sinX * z;
        z = sinX * p.y + cosX * z;
        // Perspective
        const f = cameraDist / (cameraDist - z);
        p = { x: x * f, y: y * f, z: z };
    }
    return {
        x: width / 2 + pan.x + p.x * scale,
        y: height / 2 + pan.y - p.y * scale,
        depth: p.z || 0
    };
}

function fromCanvas(x, y) {
    return {
        x: (x - width / 2 - pan.x) / scale,
        y: -(y - height / 2 - pan.y) / scale,
        z: 0
    };
}

function transform(v, b) {
    return {
        x: v.x * b.e1.x + v.y * b.e2.x + v.z * b.e3.x,
        y: v.x * b.e1.y + v.y * b.e2.y + v.z * b.e3.y,
        z: v.x * b.e1.z + v.y * b.e2.z + v.z * b.e3.z
    };
}

// --- DRAWING ---
let drawQueue = [];
const enqueue = (fn, depth) => drawQueue.push({ fn, depth });

function drawLine(a, b, col, weight = 1) {
    const p1 = toCanvas(a), p2 = toCanvas(b);
    enqueue(() => {
        ctx.strokeStyle = col; ctx.lineWidth = weight;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }, (p1.depth + p2.depth) / 2);
}

function drawArrow(v, col) {
    const p1 = toCanvas({x:0,y:0,z:0}), p2 = toCanvas(v);
    enqueue(() => {
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        ctx.beginPath(); ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(p2.x - 12 * Math.cos(ang - 0.5), p2.y - 12 * Math.sin(ang - 0.5));
        ctx.lineTo(p2.x - 12 * Math.cos(ang + 0.5), p2.y - 12 * Math.sin(ang + 0.5));
        ctx.fill();
    }, p2.depth);
}

function drawCircle(v, col) {
    const p = toCanvas(v);
    enqueue(() => {
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI*2); ctx.fill();
    }, p.depth + 0.1);
}

function render() {
    ctx.fillStyle = "black"; ctx.fillRect(0, 0, width, height);
    const t = parseFloat(document.getElementById("slider").value);
    document.getElementById("tValue").textContent = t.toFixed(2);

    const basis = {
        e1: { x: lerp(1, target1.x, t), y: lerp(0, target1.y, t), z: lerp(0, target1.z, t) },
        e2: { x: lerp(0, target2.x, t), y: lerp(1, target2.y, t), z: lerp(0, target2.z, t) },
        e3: { x: lerp(0, target3.x, t), y: lerp(0, target3.y, t), z: lerp(1, target3.z, t) }
    };

    // Grid
    const is3D = document.getElementById("mode3D").checked;
    const r = is3D ? 4 : 15;
    for(let i=-r; i<=r; i++) {
        for(let j=(is3D?-r:0); j<=(is3D?r:0); j++) {
            drawLine({x:-r, y:i, z:j}, {x:r, y:i, z:j}, i===0&&j===0?"#555":"#222");
            drawLine({x:i, y:-r, z:j}, {x:i, y:r, z:j}, i===0&&j===0?"#555":"#222");
        }
    }

    // Vectors & Handles
    drawArrow(basis.e1, "red");
    drawArrow(basis.e2, "green");
    if(is3D) drawArrow(basis.e3, "blue");
    
    drawCircle(target1, "red");
    drawCircle(target2, "green");
    if(is3D) drawCircle(target3, "blue");

    if(document.getElementById("showVector").checked) {
        drawArrow(inputVector, "white");
        drawArrow(transform(inputVector, basis), "yellow");
        drawCircle(inputVector, "white");
    }

    drawQueue.sort((a,b) => a.depth - b.depth).forEach(d => d.fn());
    drawQueue = [];
    syncMatrix();
    requestAnimationFrame(render);
}

// --- UI SYNC ---
function initMatrix() {
    const disp = document.getElementById("matrixDisplay");
    const is3D = document.getElementById("mode3D").checked;
    const size = is3D ? 3 : 2;
    disp.innerHTML = "";
    disp.style.gridTemplateColumns = `auto repeat(${size}, 1fr) auto`;

    const lb = document.createElement("div"); lb.className = "leftBracket";
    lb.style.gridRow = `1 / ${size + 1}`; disp.appendChild(lb);

    const keys = ["x","y","z"], targs = [target1, target2, target3];
    matrixCells = [];
    for(let r=0; r<size; r++) {
        for(let c=0; c<size; c++) {
            const cell = document.createElement("div");
            cell.className = "cell"; cell.contentEditable = true;
            cell.addEventListener("input", () => {
                const val = parseFloat(cell.textContent);
                if(!isNaN(val)) targs[c][keys[r]] = val;
            });
            disp.appendChild(cell);
            matrixCells.push({el: cell, tar: targs[c], k: keys[r]});
        }
    }

    const rb = document.createElement("div"); rb.className = "rightBracket";
    rb.style.gridRow = `1 / ${size + 1}`; disp.appendChild(rb);
}

function syncMatrix() {
    matrixCells.forEach(c => {
        if(document.activeElement !== c.el) c.el.textContent = c.tar[c.k].toFixed(2);
    });
}

// --- EVENTS ---
canvas.addEventListener("mousedown", e => {
    const m = {x: e.offsetX, y: e.offsetY};
    const hit = (v) => Math.hypot(toCanvas(v).x - m.x, toCanvas(v).y - m.y) < 15;
    if(hit(inputVector)) dragging = inputVector;
    else if(hit(target1)) dragging = target1;
    else if(hit(target2)) dragging = target2;
    else if(document.getElementById("mode3D").checked && hit(target3)) dragging = target3;
    else { rotating = true; lastMouse = m; }
});

canvas.addEventListener("mousemove", e => {
    const m = {x: e.offsetX, y: e.offsetY};
    if(dragging) {
        const coord = fromCanvas(m.x, m.y);
        dragging.x = snap(coord.x); dragging.y = snap(coord.y);
    }
    if(rotating) {
        rotation.y += (m.x - lastMouse.x) * 0.01;
        rotation.x += (m.y - lastMouse.y) * 0.01;
    }
    lastMouse = m;
});

window.addEventListener("mouseup", () => { dragging = null; rotating = false; });
document.getElementById("mode3D").onchange = initMatrix;
document.getElementById("resetBtn").onclick = () => location.reload();

initMatrix();
render();