const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const matrixDisplay = document.getElementById("matrixDisplay");

const width = canvas.width;
const height = canvas.height;

// App State
let scale = 45;
let dragging = null;
let rotating = false;
let panning = false;
let lastMouse = null;
let rotation = { x: -0.6, y: 0.8 };
let pan = { x: 0, y: 0 };

let target1 = { x: 1, y: 0, z: 0 };
let target2 = { x: 0, y: 1, z: 0 };
let target3 = { x: 0, y: 0, z: 1 };
let inputVector = { x: 2, y: 1, z: 0 };

const cameraDistance = 18;
let matrixCells = [];

// Math Utilities
const snap = (v, size = 1) => Math.round(v / size) * size;
const lerp = (a, b, t) => a + (b - a) * t;

function interpolateBasis(t) {
    return {
        e1: { x: lerp(1, target1.x, t), y: lerp(0, target1.y, t), z: lerp(0, target1.z, t) },
        e2: { x: lerp(0, target2.x, t), y: lerp(1, target2.y, t), z: lerp(0, target2.z, t) },
        e3: { x: lerp(0, target3.x, t), y: lerp(0, target3.y, t), z: lerp(1, target3.z, t) }
    };
}

function transform(v, b) {
    return {
        x: v.x * b.e1.x + v.y * b.e2.x + v.z * b.e3.x,
        y: v.x * b.e1.y + v.y * b.e2.y + v.z * b.e3.y,
        z: v.x * b.e1.z + v.y * b.e2.z + v.z * b.e3.z
    };
}

function rotate3D(v) {
    let { x, y, z } = v;
    const cosY = Math.cos(rotation.y), sinY = Math.sin(rotation.y);
    let dx = cosY * x + sinY * z;
    let dz = -sinY * x + cosY * z;
    const cosX = Math.cos(rotation.x), sinX = Math.sin(rotation.x);
    let dy = cosX * y - sinX * dz;
    dz = sinX * y + cosX * dz;
    return { x: dx, y: dy, z: dz };
}

function project(v) {
    if (!document.getElementById("mode3D").checked) return { x: v.x, y: v.y, z: 0 };
    const r = rotate3D(v);
    const perspective = cameraDistance / (cameraDistance - r.z);
    return { x: r.x * perspective, y: r.y * perspective, z: r.z };
}

function toCanvas(v) {
    const p = project(v);
    return {
        x: width / 2 + pan.x + p.x * scale,
        y: height / 2 + pan.y - p.y * scale,
        depth: p.z
    };
}

function fromCanvas(x, y) {
    return {
        x: (x - width / 2 - pan.x) / scale,
        y: -(y - height / 2 - pan.y) / scale,
        z: 0
    };
}

// Drawing Queue (for depth sorting in 3D)
let drawQueue = [];
const enqueue = (drawFunc, depth) => drawQueue.push({ drawFunc, depth });
function flushDrawQueue() {
    drawQueue.sort((a, b) => a.depth - b.depth);
    drawQueue.forEach(item => item.drawFunc());
    drawQueue = [];
}

// Drawing Primitives
function drawLine3D(a, b, color, lineWidth = 1) {
    const p1 = toCanvas(a), p2 = toCanvas(b);
    enqueue(() => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
    }, (p1.depth + p2.depth) / 2);
}

function drawArrow3D(v, color) {
    const start = toCanvas({ x: 0, y: 0, z: 0 }), end = toCanvas(v);
    enqueue(() => {
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - 12 * Math.cos(angle - Math.PI / 6), end.y - 12 * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(end.x - 12 * Math.cos(angle + Math.PI / 6), end.y - 12 * Math.sin(angle + Math.PI / 6));
        ctx.fill();
    }, end.depth);
}

function drawCircle3D(v, color) {
    const p = toCanvas(v);
    enqueue(() => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
    }, p.depth);
}

function drawPolygon3D(points, color) {
    const projected = points.map(toCanvas);
    const depth = projected.reduce((s, p) => s + p.depth, 0) / points.length;
    enqueue(() => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(projected[0].x, projected[0].y);
        projected.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.closePath(); ctx.fill();
    }, depth);
}

function drawFull3DGrid(transformed, basis) {
    const is3D = document.getElementById("mode3D").checked;
    const range = is3D ? 3 : 20;
    const jRange = is3D ? range : 0;

    for (let i = -range; i <= range; i++) {
        for (let j = -jRange; j <= jRange; j++) {
            const axes = [
                { s: { x: -range, y: i, z: j }, e: { x: range, y: i, z: j }, axis: (i === 0 && j === 0) },
                { s: { x: i, y: -range, z: j }, e: { x: i, y: range, z: j }, axis: (i === 0 && j === 0) }
            ];
            if (is3D) axes.push({ s: { x: i, y: j, z: -range }, e: { x: i, y: j, z: range }, axis: (i === 0 && j === 0) });

            axes.forEach(l => {
                const a = transformed ? transform(l.s, basis) : l.s;
                const b = transformed ? transform(l.e, basis) : l.e;
                let color = transformed ? `rgba(0,255,255,0.2)` : `rgba(120,120,120,0.2)`;
                if (l.axis) color = transformed ? `rgba(0,255,255,0.8)` : `rgba(255,255,255,0.5)`;
                drawLine3D(a, b, color, l.axis ? 2 : 1);
            });
        }
    }
}

// UI Logic
function initMatrixDisplay() {
    const is3D = document.getElementById("mode3D").checked;
    const size = is3D ? 3 : 2;
    matrixDisplay.innerHTML = "";
    matrixDisplay.style.gridTemplateColumns = `auto repeat(${size}, 50px) auto`;
    matrixCells = [];

    const lb = document.createElement("div"); lb.className = "bracket leftBracket";
    lb.style.gridRow = `1 / ${size + 1}`; matrixDisplay.appendChild(lb);

    const keys = ["x", "y", "z"], targs = [target1, target2, target3];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const cell = document.createElement("div");
            cell.className = "cell"; cell.contentEditable = true;
            cell.textContent = targs[c][keys[r]].toFixed(2);
            cell.addEventListener("input", () => {
                const v = parseFloat(cell.textContent);
                if (!isNaN(v)) targs[c][keys[r]] = v;
            });
            matrixDisplay.appendChild(cell);
            matrixCells.push({ el: cell, target: targs[c], axis: keys[r] });
        }
    }
    const rb = document.createElement("div"); rb.className = "bracket rightBracket";
    rb.style.gridRow = `1 / ${size + 1}`; matrixDisplay.appendChild(rb);
}

function syncMatrixValues() {
    matrixCells.forEach(c => {
        if (document.activeElement !== c.el) c.el.textContent = c.target[c.axis].toFixed(2);
    });
}

function draw() {
    ctx.clearRect(0, 0, width, height);
    const t = parseFloat(document.getElementById("slider").value);
    document.getElementById("tValue").textContent = t.toFixed(2);
    const basis = interpolateBasis(t);

    syncMatrixValues();
    drawFull3DGrid(false, basis);
    drawFull3DGrid(true, basis);

    drawArrow3D(basis.e1, "red");
    drawArrow3D(basis.e2, "green");
    if (document.getElementById("mode3D").checked) drawArrow3D(basis.e3, "blue");

    if (document.getElementById("showVector").checked) {
        drawArrow3D(inputVector, "white");
        drawArrow3D(transform(inputVector, basis), "yellow");
    }

    flushDrawQueue();
    requestAnimationFrame(draw);
}

// Event Listeners
canvas.addEventListener("mousedown", e => {
    const click = { x: e.offsetX, y: e.offsetY };
    const isHit = (v) => Math.hypot(toCanvas(v).x - click.x, toCanvas(v).y - click.y) < 15;

    if (isHit(inputVector)) dragging = inputVector;
    else if (isHit(target1)) dragging = target1;
    else if (isHit(target2)) dragging = target2;
    else if (document.getElementById("mode3D").checked && isHit(target3)) dragging = target3;
    else if (document.getElementById("mode3D").checked && !e.shiftKey) { rotating = true; lastMouse = click; }
    else { panning = true; lastMouse = click; }
});

canvas.addEventListener("mousemove", e => {
    if (dragging) {
        const m = fromCanvas(e.offsetX, e.offsetY);
        dragging.x = document.getElementById("snapToggle").checked ? snap(m.x) : m.x;
        dragging.y = document.getElementById("snapToggle").checked ? snap(m.y) : m.y;
    }
    if (rotating) {
        rotation.y += (e.offsetX - lastMouse.x) * 0.01;
        rotation.x += (e.offsetY - lastMouse.y) * 0.01;
    }
    if (panning) {
        pan.x += (e.offsetX - lastMouse.x);
        pan.y += (e.offsetY - lastMouse.y);
    }
    lastMouse = { x: e.offsetX, y: e.offsetY };
});

window.addEventListener("mouseup", () => { dragging = null; rotating = false; panning = false; });
canvas.addEventListener("wheel", e => {
    e.preventDefault();
    scale *= (e.deltaY > 0) ? 0.9 : 1.1;
}, { passive: false });

document.getElementById("mode3D").onchange = initMatrixDisplay;
document.getElementById("resetBtn").onclick = () => location.reload();

initMatrixDisplay();
draw();