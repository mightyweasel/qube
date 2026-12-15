"use strict";

const canvas = document.getElementById("cube");
const context = canvas.getContext("2d");
const rollButton = document.getElementById("roll-mode");
const resetButton = document.getElementById("reset");
const surfacesButton = document.getElementById("surfaces");
const zoomInButton = document.getElementById("zoom-in");
const zoomOutButton = document.getElementById("zoom-out");
const zoomResetButton = document.getElementById("zoom-reset");
const shapeSelect = document.getElementById("shape");
const geometryCount = document.getElementById("geometry-count");
const vertexSizeSelect = document.getElementById("vertex-size");
let vertexRadius = Number(vertexSizeSelect.value) / 2;
const kleinControls = document.getElementById("klein-controls");
const kleinResolution = document.getElementById("klein-resolution");
const fourDControls = document.getElementById("four-d-controls");
const fourDDistance = document.getElementById("four-d-distance");
const fourDDistanceValue = document.getElementById("four-d-distance-value");
const angles4D = Object.fromEntries(rotationPlanes4D.map((plane) => [plane, 0]));
const activePlanes4D = new Set(["xw", "yw"]);
const planeControls = new Map();
let projectionDistance4D = Number(fourDDistance.value);

const initialRotation = { x: -0.35, y: 0.55, z: 0 };
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const cameraDistance = 5;
const dragSensitivity = 0.008;
const idleRotationSpeed = 0.15;
const idleResumeDelay = 1200;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let canvasWidth = 0;
let canvasHeight = 0;
let pixelRatio = 0;
let activePointer = null;
let rollMode = false;
let showSurfaces = false;
let zoomPercent = 100;
let resumeRotationAt = 0;
let lastFrameTime = null;

function pauseIdleRotation() {
  resumeRotationAt = performance.now() + idleResumeDelay;
}

const geometries = {
  cube: defineCubeGeometry(),
  pyramid: definePyramidGeometry(),
  sphere: createSphereGeometry(6, 12),
  cylinder: createCylinderGeometry(12),
  torus: createTorusGeometry(16, 8),
  klein: createKleinBottleGeometry(...kleinResolution.value.split(",").map(Number)),
  tesseract: createTesseractGeometry()
};
let currentGeometry = geometries[shapeSelect.value];

function updateSelectedGeometry() {
  if (activePointer !== null) activePointer.anchor = null;
  currentGeometry = geometries[shapeSelect.value];
  kleinControls.hidden = shapeSelect.value !== "klein";
  fourDControls.hidden = currentGeometry.dimensions !== 4;
  geometryCount.textContent = `${currentGeometry.vertices.length} vertices / ${currentGeometry.edges.length} edges`;
  if (currentGeometry.cells) geometryCount.textContent += ` / ${currentGeometry.cells.length} cells`;
}

function getRenderGeometry(geometry) {
  return geometry.dimensions === 4 ? project4DGeometry(geometry, angles4D, projectionDistance4D) : geometry;
}

function update4DControls() {
  for (const [plane, controls] of planeControls) {
    const degrees = Math.round(angles4D[plane] * 180 / Math.PI);
    controls.slider.value = String(degrees);
    controls.output.value = `${degrees}\u00b0`;
  }
}

function initialize4DControls() {
  const container = document.getElementById("rotation-planes");
  for (const plane of rotationPlanes4D) {
    const row = document.createElement("div");
    row.className = "rotation-plane";
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = activePlanes4D.has(plane);
    checkbox.setAttribute("aria-label", `Animate ${plane.toUpperCase()} plane`);
    label.append(checkbox, plane.toUpperCase());
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "-180";
    slider.max = "180";
    slider.step = "1";
    slider.value = "0";
    slider.id = `angle-${plane}`;
    slider.setAttribute("aria-label", `${plane.toUpperCase()} angle`);
    const output = document.createElement("output");
    output.setAttribute("for", slider.id);
    output.setAttribute("aria-live", "off");
    row.append(label, slider, output);
    container.append(row);
    planeControls.set(plane, { slider, output });
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) activePlanes4D.add(plane);
      else activePlanes4D.delete(plane);
      pauseIdleRotation();
    });
    slider.addEventListener("input", () => {
      angles4D[plane] = Number(slider.value) * Math.PI / 180;
      if (activePointer !== null) activePointer.anchor = null;
      update4DControls();
      pauseIdleRotation();
    });
  }
  fourDDistance.addEventListener("input", () => {
    projectionDistance4D = Number(fourDDistance.value);
    fourDDistanceValue.value = projectionDistance4D.toFixed(1);
    if (activePointer !== null) activePointer.anchor = null;
    pauseIdleRotation();
  });
  update4DControls();
}

function rotateAroundAxis(axis, angle) {
  const sine = Math.sin(angle / 2);
  const cosine = Math.cos(angle / 2);
  const dx = axis === "x" ? sine : 0;
  const dy = axis === "y" ? sine : 0;
  const dz = axis === "z" ? sine : 0;
  const { x, y, z, w } = rotation;

  // Pre-multiply the orientation quaternion to rotate around screen-aligned axes.
  rotation.x = cosine * x + dx * w + dy * z - dz * y;
  rotation.y = cosine * y - dx * z + dy * w + dz * x;
  rotation.z = cosine * z + dx * y - dy * x + dz * w;
  rotation.w = cosine * w - dx * x - dy * y - dz * z;
  const length = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  for (const component of ["x", "y", "z", "w"]) rotation[component] /= length;
}

function resetRotation() {
  Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
  for (const axis of ["x", "y", "z"]) rotateAroundAxis(axis, initialRotation[axis]);
}

function rotateVertex(vertex) {
  return rotateWithOrientation(vertex, rotation);
}

function rotateWithOrientation(vertex, orientation) {
  const { x, y, z, w } = orientation;
  // Rotate a vector with the unit quaternion: v' = v + w*t + q.xyz cross t.
  const tx = 2 * (y * vertex.z - z * vertex.y);
  const ty = 2 * (z * vertex.x - x * vertex.z);
  const tz = 2 * (x * vertex.y - y * vertex.x);
  return {
    x: vertex.x + w * tx + y * tz - z * ty,
    y: vertex.y + w * ty + z * tx - x * tz,
    z: vertex.z + w * tz + x * ty - y * tx
  };
}

function projectVertex(vertex) {
  // The camera is farther away than the geometry's bounding sphere.
  const focalLength = Math.min(canvasWidth, canvasHeight) * 1.05 * zoomPercent / 100;
  const scale = focalLength / (cameraDistance - vertex.z);
  return {
    x: canvasWidth / 2 + vertex.x * scale,
    y: canvasHeight / 2 + vertex.y * scale
  };
}

function drawSurfaces(vertices, faces, geometry) {
  let polygons;
  if (geometry.surfaceTree) {
    const camera = rotateWithOrientation({ x: 0, y: 0, z: cameraDistance },
      { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w });
    polygons = orderSurfacePolygons(geometry.surfaceTree, camera).map(({ points, index }) => ({
      points: points.map((point) => projectVertex(rotateVertex(point))),
      index
    }));
  } else {
    polygons = faces.map((indices, index) => ({
      points: indices.map((vertexIndex) => vertices[vertexIndex]),
      index,
      depth: indices.reduce((sum, vertexIndex) => sum + vertices[vertexIndex].z, 0) / indices.length
    })).sort((a, b) => a.depth - b.depth);
  }

  // Composite translucent faces from far to near; colors stay attached to faces.
  for (const { points, index } of polygons) {
    context.beginPath();
    const first = points[0];
    context.moveTo(first.x, first.y);
    for (let corner = 1; corner < points.length; corner++) {
      const vertex = points[corner];
      context.lineTo(vertex.x, vertex.y);
    }
    context.closePath();
    context.fillStyle = `hsla(${(index * 137.508 + 25) % 360}, 65%, 62%, 0.4)`;
    context.fill();
  }
}

function drawEdges(vertices, edges) {
  context.lineWidth = 1;
  for (const [start, end] of edges) {
    const a = vertices[start];
    const b = vertices[end];
    const gradient = context.createLinearGradient(a.x, a.y, b.x, b.y);
    gradient.addColorStop(0, `rgba(181, 220, 184, ${0.67 * a.opacity})`);
    gradient.addColorStop(1, `rgba(181, 220, 184, ${0.67 * b.opacity})`);
    context.strokeStyle = gradient;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
}

function drawVertices(vertices) {
  for (const vertex of vertices) {
    context.fillStyle = `rgba(211, 245, 169, ${vertex.opacity})`;
    context.beginPath();
    context.arc(vertex.x, vertex.y, vertexRadius, 0, Math.PI * 2);
    context.fill();
  }
}

function drawGeometry(geometry) {
  const radius = geometry.vertices.reduce((maximum, vertex) =>
    Math.max(maximum, Math.hypot(vertex.x, vertex.y, vertex.z)), 0);
  const projectedVertices = geometry.vertices.map((vertex) => {
    const transformed = rotateVertex(vertex);
    // A fixed object-space radius keeps depth fading stable during rotation.
    const depth = radius > 0 ? Math.max(0, Math.min(1, (transformed.z / radius + 1) / 2)) : 0.5;
    return { ...projectVertex(transformed), z: transformed.z, opacity: 0.3 + 0.7 * depth };
  });
  if (showSurfaces) {
    if (geometry.surfaceOrdering === "bsp" && !geometry.surfaceTree) geometry.surfaceTree = buildSurfaceTree(geometry);
    drawSurfaces(projectedVertices, geometry.faces || [], geometry);
  }
  drawEdges(projectedVertices, geometry.edges);
  drawVertices(projectedVertices);
}

function pickAnchor(geometry, pointerX, pointerY) {
  const transformed = geometry.vertices.map(rotateVertex);
  const projected = transformed.map(projectVertex);
  let closestVertex = null;
  let closestDistance = 12;
  for (let index = 0; index < projected.length; index++) {
    const point = projected[index];
    const distance = Math.hypot(point.x - pointerX, point.y - pointerY);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestVertex = geometry.vertices[index];
    }
  }
  if (closestVertex !== null) return { ...closestVertex };

  let anchor = null;
  let nearestDepth = -Infinity;
  for (const face of geometry.faces || []) {
    for (let triangle = 1; triangle < face.length - 1; triangle++) {
      const indices = [face[0], face[triangle], face[triangle + 1]];
      const [a, b, c] = indices.map((index) => projected[index]);
      const denominator = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(denominator) < 1e-8) continue;
      const u = ((b.y - c.y) * (pointerX - c.x) + (c.x - b.x) * (pointerY - c.y)) / denominator;
      const v = ((c.y - a.y) * (pointerX - c.x) + (a.x - c.x) * (pointerY - c.y)) / denominator;
      const weights = [u, v, 1 - u - v];
      if (weights.some((weight) => weight < -1e-8)) continue;

      // Perspective-correct barycentric weights locate the hit in object space.
      const corrected = weights.map((weight, index) => weight / (cameraDistance - transformed[indices[index]].z));
      const total = corrected.reduce((sum, weight) => sum + weight, 0);
      const depth = cameraDistance - 1 / total;
      if (depth <= nearestDepth) continue;
      nearestDepth = depth;
      anchor = { x: 0, y: 0, z: 0 };
      indices.forEach((index, corner) => {
        const weight = corrected[corner] / total;
        const vertex = geometry.vertices[index];
        anchor.x += vertex.x * weight;
        anchor.y += vertex.y * weight;
        anchor.z += vertex.z * weight;
      });
    }
  }
  return anchor;
}

function drawInteractionMarker() {
  if (activePointer === null || activePointer.anchor === null) return;
  const point = projectVertex(rotateVertex(activePointer.anchor));
  context.beginPath();
  context.arc(point.x, point.y, 10, 0, Math.PI * 2);
  context.fillStyle = "rgba(77, 166, 255, 0.2)";
  context.fill();
  context.beginPath();
  context.arc(point.x, point.y, 5, 0, Math.PI * 2);
  context.fillStyle = "#4da6ff";
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = "#d6ecff";
  context.stroke();
}

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  canvasWidth = bounds.width;
  canvasHeight = bounds.height;
  pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvasWidth * pixelRatio);
  canvas.height = Math.round(canvasHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function handlePointerInteractions() {
  canvas.addEventListener("pointerdown", (event) => {
    if (activePointer !== null || event.button !== 0) return;
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    activePointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      anchor: pickAnchor(getRenderGeometry(currentGeometry), event.clientX - bounds.left, event.clientY - bounds.top)
    };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (activePointer === null || event.pointerId !== activePointer.id) return;
    const deltaX = event.clientX - activePointer.x;
    const deltaY = event.clientY - activePointer.y;
    if (event.shiftKey || rollMode) {
      rotateAroundAxis("z", deltaX * dragSensitivity);
    } else {
      rotateAroundAxis("y", deltaX * dragSensitivity);
      rotateAroundAxis("x", -deltaY * dragSensitivity);
    }
    activePointer.x = event.clientX;
    activePointer.y = event.clientY;
  });

  function endInteraction(event) {
    if (activePointer !== null && event.pointerId === activePointer.id) {
      activePointer = null;
      pauseIdleRotation();
    }
  }

  canvas.addEventListener("pointerup", endInteraction);
  canvas.addEventListener("pointercancel", endInteraction);
  canvas.addEventListener("lostpointercapture", endInteraction);
  canvas.addEventListener("dragstart", (event) => event.preventDefault());

  canvas.addEventListener("keydown", (event) => {
    const step = 0.1;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      rotateAroundAxis(event.shiftKey || rollMode ? "z" : "y", direction * step);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      rotateAroundAxis("x", (event.key === "ArrowUp" ? -1 : 1) * step);
    } else {
      return;
    }
    event.preventDefault();
    pauseIdleRotation();
  });

  rollButton.addEventListener("click", () => {
    rollMode = !rollMode;
    rollButton.setAttribute("aria-pressed", String(rollMode));
  });
  surfacesButton.addEventListener("click", () => {
    showSurfaces = !showSurfaces;
    surfacesButton.setAttribute("aria-pressed", String(showSurfaces));
  });
  function setZoom(percent) {
    zoomPercent = Math.max(50, Math.min(200, percent));
    zoomResetButton.textContent = `${zoomPercent}%`;
    zoomResetButton.setAttribute("aria-label", `Reset zoom, currently ${zoomPercent}%`);
    zoomOutButton.disabled = zoomPercent === 50;
    zoomInButton.disabled = zoomPercent === 200;
  }
  zoomOutButton.addEventListener("click", () => setZoom(zoomPercent - 25));
  zoomInButton.addEventListener("click", () => setZoom(zoomPercent + 25));
  zoomResetButton.addEventListener("click", () => setZoom(100));
  vertexSizeSelect.addEventListener("change", () => {
    vertexRadius = Number(vertexSizeSelect.value) / 2;
  });
  resetButton.addEventListener("click", () => {
    resetRotation();
    if (currentGeometry.dimensions === 4) {
      for (const plane of rotationPlanes4D) angles4D[plane] = 0;
      update4DControls();
    }
    pauseIdleRotation();
  });
  shapeSelect.addEventListener("change", () => {
    updateSelectedGeometry();
    pauseIdleRotation();
  });
  kleinResolution.addEventListener("change", () => {
    const [longitudinal, radial] = kleinResolution.value.split(",").map(Number);
    geometries.klein = createKleinBottleGeometry(longitudinal, radial);
    updateSelectedGeometry();
    pauseIdleRotation();
  });
}

function animate(timestamp) {
  if (lastFrameTime !== null && activePointer === null && !reducedMotion.matches) {
    const elapsed = Math.max(0, timestamp - Math.max(lastFrameTime, resumeRotationAt));
    rotateAroundAxis("y", idleRotationSpeed * Math.min(elapsed, 50) / 1000);
    if (currentGeometry.dimensions === 4) {
      for (const plane of activePlanes4D) {
        const angle = angles4D[plane] + 0.35 * Math.min(elapsed, 50) / 1000;
        angles4D[plane] = (angle + Math.PI) % (2 * Math.PI) - Math.PI;
      }
      update4DControls();
    }
  }
  lastFrameTime = timestamp;
  if ((window.devicePixelRatio || 1) !== pixelRatio) resizeCanvas();
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  drawGeometry(getRenderGeometry(currentGeometry));
  drawInteractionMarker();
  requestAnimationFrame(animate);
}

function initializeCanvas() {
  initialize4DControls();
  resetRotation();
  updateSelectedGeometry();
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  }
  handlePointerInteractions();
  requestAnimationFrame(animate);
}

initializeCanvas();