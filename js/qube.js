"use strict";

const canvas = document.getElementById("cube");
const context = canvas.getContext("2d");
const rollButton = document.getElementById("roll-mode");
const autoRotateButton = document.getElementById("auto-rotate");
const resetButton = document.getElementById("reset");
const surfacesButton = document.getElementById("surfaces");
const orthographicButton = document.getElementById("orthographic");
const anaglyphButton = document.getElementById("anaglyph");
const anaglyphControls = document.getElementById("anaglyph-controls");
const eyeSeparationSlider = document.getElementById("eye-separation");
const eyeSeparationValue = document.getElementById("eye-separation-value");
const convergenceSlider = document.getElementById("convergence-distance");
const convergenceValue = document.getElementById("convergence-distance-value");
const projectionViewLabel = document.getElementById("projection-view-label");
const zoomInButton = document.getElementById("zoom-in");
const zoomOutButton = document.getElementById("zoom-out");
const zoomResetButton = document.getElementById("zoom-reset");
const shapeSelect = document.getElementById("shape");
const viewerMenu = document.querySelector(".viewer-menu");
const geometryCount = document.getElementById("geometry-count");
const geometryDescription = document.getElementById("geometry-description");
const verticesCheckbox = document.getElementById("show-vertices");
const edgesCheckbox = document.getElementById("show-edges");
const transparencySlider = document.getElementById("surface-transparency");
const transparencyValue = document.getElementById("surface-transparency-value");
transparencyValue.value = `${transparencySlider.value}%`;
const vertexSizeSelect = document.getElementById("vertex-size");
let vertexRadius = Number(vertexSizeSelect.value) / 2;
const frictionSlider = document.getElementById("friction");
const frictionValue = document.getElementById("friction-value");
let momentumFriction = Number(frictionSlider.value);
frictionValue.value = momentumFriction.toFixed(1);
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
const velocitySampleWindow = 100;
const maxMomentumSpeed = 6;
const minMomentumSpeed = 0.02;
const idleRotationSpeed = 0.15;
const idleResumeDelay = 1200;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let canvasWidth = 0;
let canvasHeight = 0;
let pixelRatio = 0;
let activePointer = null;
const angularVelocity = { x: 0, y: 0, z: 0 };
let momentumStartedAt = 0;
let rollMode = false;
let autoRotationEnabled = true;
let showSurfaces = false;
let orthographicView = false;
let anaglyphEnabled = false;
let eyeSeparation = Number(eyeSeparationSlider.value);
let convergenceDistance = Number(convergenceSlider.value);
let stereoBuffers = null;
eyeSeparationValue.value = eyeSeparation.toFixed(2);
convergenceValue.value = convergenceDistance.toFixed(1);
let zoomPercent = 100;
let resumeRotationAt = 0;
let lastFrameTime = null;
let frameRequest = null;
let resumeTimer = null;
let pixelRatioQuery = null;

function requestFrame() {
  if (!document.hidden && frameRequest === null) {
    frameRequest = requestAnimationFrame((timestamp) => {
      frameRequest = null;
      animate(timestamp);
    });
  }
}

function scheduleAnimation() {
  if (resumeTimer !== null) {
    clearTimeout(resumeTimer);
    resumeTimer = null;
  }
  if (document.hidden || activePointer !== null || reducedMotion.matches) return;
  if (Math.hypot(angularVelocity.x, angularVelocity.y, angularVelocity.z) > 0) {
    requestFrame();
  } else if (autoRotationEnabled) {
    // Wake once after the idle delay instead of rendering unchanged frames.
    const delay = resumeRotationAt - performance.now();
    if (delay > 0) {
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        requestFrame();
      }, delay);
    } else {
      requestFrame();
    }
  }
}

function pauseIdleRotation() {
  resumeRotationAt = performance.now() + idleResumeDelay;
}

function stopMomentum() {
  angularVelocity.x = 0;
  angularVelocity.y = 0;
  angularVelocity.z = 0;
}

const geometries = {
  cube: defineCubeGeometry(),
  pyramid: definePyramidGeometry(),
  sphere: createSphereGeometry(6, 12),
  cylinder: createCylinderGeometry(12),
  torus: createTorusGeometry(16, 8),
  molar: createMaxillaryMolarGeometry(),
  klein: createKleinBottleGeometry(...kleinResolution.value.split(",").map(Number)),
  tesseract: createTesseractGeometry()
};
const geometryDescriptions = {
  cube: "A regular solid with six square faces.",
  pyramid: "A square base joined to four triangular faces.",
  sphere: "A sphere approximated by a latitude-longitude mesh.",
  cylinder: "A cylindrical mesh with two flat polygonal caps.",
  torus: "A ring-shaped surface approximated by a closed mesh.",
  molar: "A stylized upper molar with four cusps and three roots.",
  klein: "A non-orientable surface shown as a self-intersecting 3D immersion.",
  tesseract: "A 4D hypercube projected into 3D, with eight cubic cells."
};
let currentGeometry = geometries[shapeSelect.value];
let cached4DProjection = null;

function updateSelectedGeometry() {
  if (activePointer !== null) activePointer.anchor = null;
  currentGeometry = geometries[shapeSelect.value];
  kleinControls.hidden = shapeSelect.value !== "klein";
  fourDControls.hidden = currentGeometry.dimensions !== 4;
  geometryCount.textContent = `${currentGeometry.vertices.length} vertices / ${currentGeometry.edges.length} edges / ${currentGeometry.faces.length} faces`;
  if (currentGeometry.cells) geometryCount.textContent += ` / ${currentGeometry.cells.length} cells`;
  geometryDescription.textContent = geometryDescriptions[shapeSelect.value];
}

function getRenderGeometry(geometry) {
  if (geometry.dimensions !== 4) return geometry;
  if (cached4DProjection === null || cached4DProjection.source !== geometry ||
      cached4DProjection.distance !== projectionDistance4D ||
      rotationPlanes4D.some((plane) => cached4DProjection.angles[plane] !== angles4D[plane])) {
    cached4DProjection = {
      source: geometry,
      distance: projectionDistance4D,
      angles: { ...angles4D },
      geometry: project4DGeometry(geometry, angles4D, projectionDistance4D)
    };
  }
  return cached4DProjection.geometry;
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
      stopMomentum();
      pauseIdleRotation();
      requestFrame();
    });
    slider.addEventListener("input", () => {
      angles4D[plane] = Number(slider.value) * Math.PI / 180;
      if (activePointer !== null) activePointer.anchor = null;
      update4DControls();
      stopMomentum();
      pauseIdleRotation();
      requestFrame();
    });
  }
  fourDDistance.addEventListener("input", () => {
    projectionDistance4D = Number(fourDDistance.value);
    fourDDistanceValue.value = projectionDistance4D.toFixed(1);
    if (activePointer !== null) activePointer.anchor = null;
    stopMomentum();
    pauseIdleRotation();
    requestFrame();
  });
  update4DControls();
}

function rotateAroundAxis(axis, angle) {
  rotateAroundVector(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0, angle);
}

function rotateAroundVector(axisX, axisY, axisZ, angle) {
  const sine = Math.sin(angle / 2);
  const cosine = Math.cos(angle / 2);
  const dx = axisX * sine;
  const dy = axisY * sine;
  const dz = axisZ * sine;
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

function projectVertex(vertex, eyeOffset = 0) {
  // The camera is farther away than the geometry's bounding sphere.
  const focalLength = Math.min(canvasWidth, canvasHeight) * 1.05 * zoomPercent / 100;
  const scale = focalLength / (orthographicView ? cameraDistance : cameraDistance - vertex.z);
  // Parallel off-axis eyes coincide at the convergence plane; orthographic rays are sheared.
  const parallax = orthographicView
    ? scale * eyeOffset * (cameraDistance - convergenceDistance - vertex.z) / convergenceDistance
    : focalLength * eyeOffset * (1 / convergenceDistance - 1 / (cameraDistance - vertex.z));
  return {
    x: canvasWidth / 2 + vertex.x * scale + parallax,
    y: canvasHeight / 2 + vertex.y * scale
  };
}

function drawSurfaces(vertices, faces, geometry, target = context, eyeOffset = 0) {
  const opacity = (100 - Number(transparencySlider.value)) / 100;
  let polygons;
  if (geometry.surfaceTree) {
    const camera = rotateWithOrientation({
      x: orthographicView ? eyeOffset / convergenceDistance : eyeOffset,
      y: 0,
      z: orthographicView ? 1 : cameraDistance
    },
      { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w });
    polygons = orderSurfacePolygons(geometry.surfaceTree, camera, orthographicView).map(({ points, index }) => ({
      points: points.map((point) => projectVertex(rotateVertex(point), eyeOffset)),
      index
    }));
  } else {
    polygons = faces.map((indices, index) => ({
      points: indices.map((vertexIndex) => vertices[vertexIndex]),
      index,
      depth: indices.reduce((sum, vertexIndex) => sum + vertices[vertexIndex].depth, 0) / indices.length
    })).sort((a, b) => a.depth - b.depth);
  }

  // Composite translucent faces from far to near; colors stay attached to faces.
  for (const { points, index } of polygons) {
    target.beginPath();
    const first = points[0];
    target.moveTo(first.x, first.y);
    for (let corner = 1; corner < points.length; corner++) {
      const vertex = points[corner];
      target.lineTo(vertex.x, vertex.y);
    }
    target.closePath();
    target.fillStyle = `hsla(${(index * 137.508 + 25) % 360}, 65%, 62%, ${opacity})`;
    target.fill();
  }
}

function drawEdges(vertices, edges, target = context) {
  target.lineWidth = 1;
  for (const [start, end] of edges) {
    const a = vertices[start];
    const b = vertices[end];
    const gradient = target.createLinearGradient(a.x, a.y, b.x, b.y);
    gradient.addColorStop(0, `rgba(181, 220, 184, ${0.67 * a.opacity})`);
    gradient.addColorStop(1, `rgba(181, 220, 184, ${0.67 * b.opacity})`);
    target.strokeStyle = gradient;
    target.beginPath();
    target.moveTo(a.x, a.y);
    target.lineTo(b.x, b.y);
    target.stroke();
  }
}

function drawVertices(vertices, target = context) {
  for (const vertex of vertices) {
    target.fillStyle = `rgba(211, 245, 169, ${vertex.opacity})`;
    target.beginPath();
    target.arc(vertex.x, vertex.y, vertexRadius, 0, Math.PI * 2);
    target.fill();
  }
}

function drawGeometry(geometry, target = context, eyeOffset = 0) {
  const radius = geometry.vertices.reduce((maximum, vertex) =>
    Math.max(maximum, Math.hypot(vertex.x, vertex.y, vertex.z)), 0);
  const projectedVertices = geometry.vertices.map((vertex) => {
    const transformed = rotateVertex(vertex);
    // A fixed object-space radius keeps depth fading stable during rotation.
    const depth = radius > 0 ? Math.max(0, Math.min(1, (transformed.z / radius + 1) / 2)) : 0.5;
    return {
      ...projectVertex(transformed, eyeOffset),
      z: transformed.z,
      depth: transformed.z + (orthographicView ? eyeOffset * transformed.x / convergenceDistance : 0),
      opacity: 0.3 + 0.7 * depth
    };
  });
  if (showSurfaces && Number(transparencySlider.value) < 100) {
    if (geometry.surfaceOrdering === "bsp" && !geometry.surfaceTree) geometry.surfaceTree = buildSurfaceTree(geometry);
    drawSurfaces(projectedVertices, geometry.faces || [], geometry, target, eyeOffset);
  }
  if (edgesCheckbox.checked) drawEdges(projectedVertices, geometry.edges, target);
  if (verticesCheckbox.checked) drawVertices(projectedVertices, target);
  return projectedVertices;
}

function pickAnchor(geometry, pointerX, pointerY, eyeOffset = 0) {
  const transformed = geometry.vertices.map(rotateVertex);
  const projected = transformed.map((vertex) => projectVertex(vertex, eyeOffset));
  let closestVertex = null;
  let closestDistance = 12;
  let closestDepth = -Infinity;
  for (let index = 0; index < projected.length; index++) {
    const point = projected[index];
    const distance = Math.hypot(point.x - pointerX, point.y - pointerY);
    const depth = transformed[index].z + (orthographicView ? eyeOffset * transformed[index].x / convergenceDistance : 0);
    if (distance < closestDistance - 1e-8 ||
        (closestVertex !== null && Math.abs(distance - closestDistance) <= 1e-8 && depth > closestDepth)) {
      closestDistance = distance;
      closestVertex = geometry.vertices[index];
      closestDepth = depth;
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

      // Orthographic screen weights are linear; perspective weights require depth correction.
      const corrected = orthographicView ? weights :
        weights.map((weight, index) => weight / (cameraDistance - transformed[indices[index]].z));
      const total = corrected.reduce((sum, weight) => sum + weight, 0);
      const depth = orthographicView
        ? indices.reduce((sum, index, corner) => sum + corrected[corner] *
          (transformed[index].z + eyeOffset * transformed[index].x / convergenceDistance), 0) / total
        : cameraDistance - 1 / total;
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

function drawInteractionMarker(target = context, eyeOffset = 0) {
  if (activePointer === null || activePointer.anchor === null) return;
  const point = projectVertex(rotateVertex(activePointer.anchor), eyeOffset);
  target.beginPath();
  target.arc(point.x, point.y, 10, 0, Math.PI * 2);
  target.fillStyle = "rgba(77, 166, 255, 0.2)";
  target.fill();
  target.beginPath();
  target.arc(point.x, point.y, 5, 0, Math.PI * 2);
  target.fillStyle = "#4da6ff";
  target.fill();
  target.lineWidth = 1;
  target.strokeStyle = "#d6ecff";
  target.stroke();
}

function pickInteractionAnchor(geometry, pointerX, pointerY) {
  if (!anaglyphEnabled) return pickAnchor(geometry, pointerX, pointerY);
  let closest = null;
  let closestDistance = Infinity;
  for (const eyeOffset of [-eyeSeparation / 2, eyeSeparation / 2]) {
    const anchor = pickAnchor(geometry, pointerX, pointerY, eyeOffset);
    if (anchor === null) continue;
    const point = projectVertex(rotateVertex(anchor), eyeOffset);
    const distance = Math.hypot(point.x - pointerX, point.y - pointerY);
    if (distance < closestDistance) {
      closest = anchor;
      closestDistance = distance;
    }
  }
  return closest;
}

function getStereoBuffers() {
  if (stereoBuffers === null) {
    stereoBuffers = Array.from({ length: 2 }, () => {
      const buffer = document.createElement("canvas");
      return { canvas: buffer, context: buffer.getContext("2d", { willReadFrequently: true }) };
    });
  }
  for (const buffer of stereoBuffers) {
    const resized = buffer.canvas.width !== canvas.width || buffer.canvas.height !== canvas.height;
    if (resized) {
      buffer.canvas.width = canvas.width;
      buffer.canvas.height = canvas.height;
    }
    if (resized || buffer.pixelRatio !== pixelRatio) {
      buffer.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      buffer.pixelRatio = pixelRatio;
    }
  }
  return stereoBuffers;
}

function composeAnaglyph(left, right) {
  const leftPixels = left.data;
  const rightPixels = right.data;
  for (let index = 0; index < leftPixels.length; index += 4) {
    const red = 0.299 * leftPixels[index] + 0.587 * leftPixels[index + 1] + 0.114 * leftPixels[index + 2];
    const cyan = 0.299 * rightPixels[index] + 0.587 * rightPixels[index + 1] + 0.114 * rightPixels[index + 2];
    leftPixels[index] = red;
    leftPixels[index + 1] = cyan;
    leftPixels[index + 2] = cyan;
    leftPixels[index + 3] = 255;
  }
  return left;
}

function drawAnaglyph(geometry) {
  if (canvas.width === 0 || canvas.height === 0) return;
  const buffers = getStereoBuffers();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (point) => {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  };
  for (let eye = 0; eye < buffers.length; eye++) {
    const target = buffers[eye].context;
    const eyeOffset = (eye === 0 ? -1 : 1) * eyeSeparation / 2;
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.fillStyle = "#000";
    target.fillRect(0, 0, canvas.width, canvas.height);
    target.restore();
    for (const point of drawGeometry(geometry, target, eyeOffset)) include(point);
    drawInteractionMarker(target, eyeOffset);
    if (activePointer !== null && activePointer.anchor !== null) {
      include(projectVertex(rotateVertex(activePointer.anchor), eyeOffset));
    }
  }
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.restore();

  // All visible geometry lies within its projected vertices; include antialiasing and the marker.
  const margin = Math.max(vertexRadius, activePointer !== null && activePointer.anchor !== null ? 11 : 1) + 2;
  const leftEdge = Math.max(0, Math.floor((minX - margin) * pixelRatio));
  const topEdge = Math.max(0, Math.floor((minY - margin) * pixelRatio));
  const rightEdge = Math.min(canvas.width, Math.ceil((maxX + margin) * pixelRatio));
  const bottomEdge = Math.min(canvas.height, Math.ceil((maxY + margin) * pixelRatio));
  const width = rightEdge - leftEdge;
  const height = bottomEdge - topEdge;
  if (width <= 0 || height <= 0) return;
  const left = buffers[0].context.getImageData(leftEdge, topEdge, width, height);
  const right = buffers[1].context.getImageData(leftEdge, topEdge, width, height);
  context.putImageData(composeAnaglyph(left, right), leftEdge, topEdge);
}

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  canvasWidth = bounds.width;
  canvasHeight = bounds.height;
  const nextPixelRatio = window.devicePixelRatio || 1;
  if (nextPixelRatio !== pixelRatio) {
    if (pixelRatioQuery) pixelRatioQuery.removeEventListener("change", resizeCanvas);
    pixelRatio = nextPixelRatio;
    pixelRatioQuery = window.matchMedia(`(resolution: ${pixelRatio}dppx)`);
    pixelRatioQuery.addEventListener("change", resizeCanvas);
  }
  canvas.width = Math.round(canvasWidth * pixelRatio);
  canvas.height = Math.round(canvasHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  requestFrame();
}

function handlePointerInteractions() {
  document.addEventListener("pointerdown", (event) => {
    if (viewerMenu.open && !viewerMenu.contains(event.target)) viewerMenu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && viewerMenu.open && viewerMenu.contains(document.activeElement)) {
      viewerMenu.open = false;
      viewerMenu.querySelector("summary").focus();
    }
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (activePointer !== null || event.button !== 0) return;
    event.preventDefault();
    stopMomentum();
    const bounds = canvas.getBoundingClientRect();
    activePointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastEventTime: performance.now(),
      lastMovementTime: null,
      samples: [],
      rolling: event.shiftKey || rollMode,
      anchor: pickInteractionAnchor(getRenderGeometry(currentGeometry), event.clientX - bounds.left, event.clientY - bounds.top)
    };
    canvas.setPointerCapture(event.pointerId);
    requestFrame();
  });

  canvas.addEventListener("pointermove", (event) => {
    if (activePointer === null || event.pointerId !== activePointer.id) return;
    const deltaX = event.clientX - activePointer.x;
    const deltaY = event.clientY - activePointer.y;
    const now = performance.now();
    const rolling = event.shiftKey || rollMode;
    if (rolling !== activePointer.rolling) {
      activePointer.samples = [];
      activePointer.lastMovementTime = null;
      activePointer.rolling = rolling;
    }
    const delta = rolling
      ? { x: 0, y: 0, z: deltaX * dragSensitivity }
      : { x: -deltaY * dragSensitivity, y: deltaX * dragSensitivity, z: 0 };
    if (rolling) {
      rotateAroundAxis("z", delta.z);
    } else {
      rotateAroundAxis("y", delta.y);
      rotateAroundAxis("x", delta.x);
    }
    if (delta.x !== 0 || delta.y !== 0 || delta.z !== 0) {
      activePointer.samples.push({
        ...delta,
        start: Math.max(activePointer.lastEventTime, now - velocitySampleWindow),
        time: now
      });
      activePointer.samples = activePointer.samples.filter((sample) => sample.time >= now - velocitySampleWindow);
      activePointer.lastMovementTime = now;
    }
    activePointer.x = event.clientX;
    activePointer.y = event.clientY;
    activePointer.lastEventTime = now;
    requestFrame();
  });

  function endInteraction(event, allowMomentum) {
    if (activePointer !== null && event.pointerId === activePointer.id) {
      const now = performance.now();
      const samples = activePointer.samples.filter((sample) => sample.time >= now - velocitySampleWindow);
      if (allowMomentum && !reducedMotion.matches && samples.length > 0 &&
          now - activePointer.lastMovementTime < velocitySampleWindow) {
        const duration = Math.max(16, now - Math.max(samples[0].start, now - velocitySampleWindow)) / 1000;
        for (const axis of ["x", "y", "z"]) {
          angularVelocity[axis] = samples.reduce((sum, sample) => sum + sample[axis], 0) / duration;
        }
        const speed = Math.hypot(angularVelocity.x, angularVelocity.y, angularVelocity.z);
        if (speed < minMomentumSpeed) stopMomentum();
        else if (speed > maxMomentumSpeed) {
          for (const axis of ["x", "y", "z"]) angularVelocity[axis] *= maxMomentumSpeed / speed;
        }
        momentumStartedAt = now;
      }
      activePointer = null;
      pauseIdleRotation();
      requestFrame();
    }
  }

  canvas.addEventListener("pointerup", (event) => endInteraction(event, true));
  canvas.addEventListener("pointercancel", (event) => endInteraction(event, false));
  canvas.addEventListener("lostpointercapture", (event) => endInteraction(event, false));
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
    stopMomentum();
    pauseIdleRotation();
    requestFrame();
  });

  rollButton.addEventListener("click", () => {
    rollMode = !rollMode;
    rollButton.setAttribute("aria-pressed", String(rollMode));
    stopMomentum();
    pauseIdleRotation();
    requestFrame();
  });
  surfacesButton.addEventListener("click", () => {
    showSurfaces = !showSurfaces;
    surfacesButton.setAttribute("aria-pressed", String(showSurfaces));
    requestFrame();
  });
  orthographicButton.addEventListener("click", () => {
    orthographicView = !orthographicView;
    orthographicButton.setAttribute("aria-pressed", String(orthographicView));
    orthographicButton.title = `Use ${orthographicView ? "perspective" : "orthographic"} 3D projection`;
    projectionViewLabel.textContent = orthographicView ? "ORTHOGRAPHIC VIEW" : "PERSPECTIVE VIEW";
    if (activePointer !== null) activePointer.anchor = null;
    requestFrame();
  });
  anaglyphButton.addEventListener("click", () => {
    anaglyphEnabled = !anaglyphEnabled;
    anaglyphButton.setAttribute("aria-pressed", String(anaglyphEnabled));
    anaglyphControls.hidden = !anaglyphEnabled;
    if (!anaglyphEnabled) stereoBuffers = null;
    requestFrame();
  });
  eyeSeparationSlider.addEventListener("input", () => {
    eyeSeparation = Number(eyeSeparationSlider.value);
    eyeSeparationValue.value = eyeSeparation.toFixed(2);
    requestFrame();
  });
  convergenceSlider.addEventListener("input", () => {
    convergenceDistance = Number(convergenceSlider.value);
    convergenceValue.value = convergenceDistance.toFixed(1);
    requestFrame();
  });
  autoRotateButton.addEventListener("click", () => {
    autoRotationEnabled = !autoRotationEnabled;
    const action = autoRotationEnabled ? "Pause" : "Resume";
    autoRotateButton.textContent = `${action.toUpperCase()} AUTO`;
    autoRotateButton.setAttribute("aria-label", `${action} automatic rotation`);
    autoRotateButton.title = `${action} automatic rotation`;
    if (autoRotationEnabled) resumeRotationAt = performance.now();
    requestFrame();
  });
  function setZoom(percent) {
    zoomPercent = Math.max(50, Math.min(200, percent));
    zoomResetButton.textContent = `${zoomPercent}%`;
    zoomResetButton.setAttribute("aria-label", `Reset zoom, currently ${zoomPercent}%`);
    zoomOutButton.disabled = zoomPercent === 50;
    zoomInButton.disabled = zoomPercent === 200;
    requestFrame();
  }
  zoomOutButton.addEventListener("click", () => setZoom(zoomPercent - 25));
  zoomInButton.addEventListener("click", () => setZoom(zoomPercent + 25));
  zoomResetButton.addEventListener("click", () => setZoom(100));
  vertexSizeSelect.addEventListener("change", () => {
    vertexRadius = Number(vertexSizeSelect.value) / 2;
    requestFrame();
  });
  verticesCheckbox.addEventListener("change", requestFrame);
  edgesCheckbox.addEventListener("change", requestFrame);
  frictionSlider.addEventListener("input", () => {
    momentumFriction = Number(frictionSlider.value);
    frictionValue.value = momentumFriction.toFixed(1);
  });
  transparencySlider.addEventListener("input", () => {
    transparencyValue.value = `${transparencySlider.value}%`;
    requestFrame();
  });
  resetButton.addEventListener("click", () => {
    stopMomentum();
    resetRotation();
    if (currentGeometry.dimensions === 4) {
      for (const plane of rotationPlanes4D) angles4D[plane] = 0;
      update4DControls();
    }
    pauseIdleRotation();
    requestFrame();
  });
  shapeSelect.addEventListener("change", () => {
    stopMomentum();
    updateSelectedGeometry();
    pauseIdleRotation();
    requestFrame();
  });
  kleinResolution.addEventListener("change", () => {
    stopMomentum();
    const [longitudinal, radial] = kleinResolution.value.split(",").map(Number);
    geometries.klein = createKleinBottleGeometry(longitudinal, radial);
    updateSelectedGeometry();
    pauseIdleRotation();
    requestFrame();
  });
}

function animate(timestamp) {
  if (reducedMotion.matches) stopMomentum();
  const speed = Math.hypot(angularVelocity.x, angularVelocity.y, angularVelocity.z);
  if (lastFrameTime !== null && activePointer === null && speed > 0 && !reducedMotion.matches) {
    const elapsed = Math.max(0, timestamp - Math.max(lastFrameTime, momentumStartedAt)) / 1000;
    const duration = Math.min(elapsed, Math.log(speed / minMomentumSpeed) / momentumFriction);
    // Integrate exponential damping so rotation does not depend on frame rate.
    const damping = Math.exp(-momentumFriction * duration);
    const angle = speed * (1 - damping) / momentumFriction;
    rotateAroundVector(angularVelocity.x / speed, angularVelocity.y / speed, angularVelocity.z / speed, angle);
    for (const axis of ["x", "y", "z"]) angularVelocity[axis] *= damping;
    if (speed * damping <= minMomentumSpeed * (1 + 1e-12)) {
      stopMomentum();
      resumeRotationAt = timestamp - (elapsed - duration) * 1000 + idleResumeDelay;
    }
  } else if (lastFrameTime !== null && activePointer === null && autoRotationEnabled && !reducedMotion.matches) {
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
  const geometry = getRenderGeometry(currentGeometry);
  if (anaglyphEnabled) {
    drawAnaglyph(geometry);
  } else {
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    drawGeometry(geometry);
    drawInteractionMarker();
  }
  scheduleAnimation();
}

function initializeCanvas() {
  initialize4DControls();
  resetRotation();
  updateSelectedGeometry();
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  reducedMotion.addEventListener("change", () => {
    lastFrameTime = performance.now();
    requestFrame();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopMomentum();
      lastFrameTime = null;
      if (frameRequest !== null) cancelAnimationFrame(frameRequest);
      frameRequest = null;
      if (resumeTimer !== null) clearTimeout(resumeTimer);
      resumeTimer = null;
    } else {
      pauseIdleRotation();
      requestFrame();
    }
  });
  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  }
  handlePointerInteractions();
  requestFrame();
}

initializeCanvas();