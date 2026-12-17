"use strict";

const results = [];
let failures = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function test(name, run) {
  try {
    run();
    results.push(`PASS ${name}`);
  } catch (error) {
    failures++;
    results.push(`FAIL ${name}: ${error.message}`);
    console.error(name, error);
  }
}

function pointer(type, options = {}) {
  canvas.dispatchEvent(new PointerEvent(type, {
    pointerId: 1, pointerType: "touch", button: 0, bubbles: true, ...options
  }));
}

function drag(options = {}) {
  pointer("pointerdown", { clientX: 0, clientY: 0, shiftKey: options.roll });
  activePointer.lastEventTime = performance.now() - 50;
  pointer("pointermove", { clientX: 40, clientY: -20, shiftKey: options.roll });
}

function speed() {
  return Math.hypot(angularVelocity.x, angularVelocity.y, angularVelocity.z);
}

canvas.setPointerCapture = () => {};

test("Display controls preserve the original defaults", () => {
  assert(verticesCheckbox.checked && edgesCheckbox.checked, "Vertices or edges were hidden by default");
  assert(transparencySlider.value === "60" && transparencyValue.value === "60%", "Default surface transparency changed");
});

test("Controls stay open inside and close outside without blocking canvas input", () => {
  viewerMenu.open = true;
  viewerMenu.querySelector("button").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  assert(viewerMenu.open, "Inside interaction closed the menu");
  pointer("pointerdown");
  assert(!viewerMenu.open && activePointer !== null, "Canvas interaction did not close the menu and begin dragging");
  pointer("pointercancel");
  viewerMenu.open = true;
  shapeSelect.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  assert(!viewerMenu.open, "Shape selector did not close the menu");
});

test("Escape closes controls and returns focus to their summary", () => {
  viewerMenu.open = true;
  viewerMenu.querySelector("button").focus();
  document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert(!viewerMenu.open && document.activeElement === viewerMenu.querySelector("summary"), "Escape did not close and restore focus");
});

test("Touch release starts bounded momentum, while cancellation and held releases do not", () => {
  drag();
  pointer("pointerup");
  assert(angularVelocity.x > 0 && angularVelocity.y > 0 && angularVelocity.z === 0, "Incorrect drag velocity");
  assert(speed() <= maxMomentumSpeed, "Momentum speed exceeds its limit");

  drag();
  assert(speed() === 0, "New drag did not stop momentum");
  pointer("pointercancel");
  assert(activePointer === null && speed() === 0, "Cancelled pointer started momentum");

  drag();
  activePointer.lastMovementTime -= velocitySampleWindow + 1;
  pointer("pointerup");
  assert(speed() === 0, "A stationary release started momentum");
});

test("Roll momentum uses the Z axis and reduced motion disables momentum", () => {
  drag({ roll: true });
  pointer("pointerup");
  assert(angularVelocity.x === 0 && angularVelocity.y === 0 && angularVelocity.z > 0, "Incorrect roll velocity");

  reducedMotion.matches = true;
  drag();
  pointer("pointerup");
  assert(speed() === 0, "Reduced motion allowed momentum");
  reducedMotion.matches = false;
});

test("Momentum damping is frame-rate independent and delays idle animation", () => {
  const originalRequestAnimationFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = () => 0;
  try {
    const run = (steps, duration) => {
      Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
      Object.assign(angularVelocity, { x: 1, y: 2, z: 0.5 });
      lastFrameTime = 0;
      momentumStartedAt = 0;
      resumeRotationAt = 0;
      for (let frame = 1; frame <= steps; frame++) animate(duration * frame / steps);
      return { rotation: { ...rotation }, velocity: { ...angularVelocity }, resume: resumeRotationAt };
    };
    const slow = run(10, 1000);
    const fast = run(120, 1000);
    for (const component of ["x", "y", "z", "w"]) {
      assert(Math.abs(slow.rotation[component] - fast.rotation[component]) < 1e-10, "Frame rate changed orientation");
    }
    for (const component of ["x", "y", "z"]) {
      assert(Math.abs(slow.velocity[component] - fast.velocity[component]) < 1e-10, "Frame rate changed velocity");
    }
    const stopped = run(240, 2000);
    assert(speed() === 0 && stopped.resume > 2000, "Idle animation was not delayed after momentum stopped");
  } finally {
    window.requestAnimationFrame = originalRequestAnimationFrame;
  }
});

test("Friction adjusts ongoing momentum and remains positive at its minimum", () => {
  const originalRequestAnimationFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = () => 0;
  const setFriction = (value) => {
    frictionSlider.value = value;
    frictionSlider.dispatchEvent(new Event("input", { bubbles: true }));
  };
  try {
    setFriction("0");
    assert(momentumFriction > 0 && frictionValue.value === "0.5", "Minimum friction was not applied");
    Object.assign(angularVelocity, { x: 0, y: 1, z: 0 });
    lastFrameTime = 0;
    momentumStartedAt = 0;
    animate(500);
    const lowSpeed = speed();
    assert(Math.abs(lowSpeed - Math.exp(-0.25)) < 1e-10, "Low friction did not slow momentum correctly");

    setFriction("8");
    assert(speed() === lowSpeed && frictionValue.value === "8.0", "Changing friction interrupted momentum");
    animate(600);
    assert(Math.abs(speed() - lowSpeed * Math.exp(-0.8)) < 1e-10, "High friction did not apply immediately");
    animate(1500);
    assert(speed() === 0, "High friction did not stop momentum");

    setFriction("0.5");
    Object.assign(angularVelocity, { x: 0, y: 1, z: 0 });
    lastFrameTime = 0;
    momentumStartedAt = 0;
    animate(15000);
    assert(speed() === 0, "Minimum friction did not eventually stop momentum");
  } finally {
    setFriction("3");
    window.requestAnimationFrame = originalRequestAnimationFrame;
  }
});

test("Pausing automatic 3D and 4D rotation preserves manual movement and momentum", () => {
  const originalRequestAnimationFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = () => 0;
  try {
    autoRotateButton.click();
    assert(!autoRotationEnabled && autoRotateButton.getAttribute("aria-label") === "Resume automatic rotation", "Auto-rotation did not pause");
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    assert(!autoRotationEnabled, "Shape change or reset resumed auto-rotation");
    const slider = planeControls.get("xy").slider;
    slider.value = "30";
    slider.dispatchEvent(new Event("input"));
    assert(Math.abs(angles4D.xy - Math.PI / 6) < 1e-10, "Manual 4D rotation did not work while paused");

    lastFrameTime = 0;
    resumeRotationAt = 0;
    const initialRotation = JSON.stringify(rotation);
    const initialAngles = JSON.stringify(angles4D);
    animate(1000);
    assert(JSON.stringify(rotation) === initialRotation && JSON.stringify(angles4D) === initialAngles, "Automatic rotation continued while paused");

    drag();
    assert(JSON.stringify(rotation) !== initialRotation, "Dragging did not rotate while paused");
    pointer("pointerup");
    assert(speed() > 0, "Drag did not start momentum while paused");
    autoRotateButton.click();
    autoRotateButton.click();
    assert(speed() > 0 && !autoRotationEnabled, "Toggling auto-rotation interrupted momentum");
    lastFrameTime = 1000;
    momentumStartedAt = 1000;
    const releasedRotation = JSON.stringify(rotation);
    animate(1100);
    assert(JSON.stringify(rotation) !== releasedRotation && speed() > 0, "Momentum did not rotate while paused");
    animate(10000);
    assert(speed() === 0, "Momentum did not stop");
    const stoppedRotation = JSON.stringify(rotation);
    animate(15000);
    assert(JSON.stringify(rotation) === stoppedRotation && JSON.stringify(angles4D) === initialAngles, "Auto-rotation resumed after momentum stopped");

    autoRotateButton.click();
    assert(autoRotationEnabled && autoRotateButton.getAttribute("aria-label") === "Pause automatic rotation", "Auto-rotation did not resume");
    resumeRotationAt = 0;
    animate(15016);
    assert(JSON.stringify(rotation) !== stoppedRotation && angles4D.xw !== 0, "3D and 4D auto-rotation did not resume");
  } finally {
    if (!autoRotationEnabled) autoRotateButton.click();
    window.requestAnimationFrame = originalRequestAnimationFrame;
  }
});

test("Orthographic projection removes depth scaling and preserves view state", () => {
  const originalRotation = JSON.stringify(rotation);
  const originalAngles = JSON.stringify(angles4D);
  const nearPoint = { x: 1, y: 0.5, z: 1 };
  const farPoint = { x: 1, y: 0.5, z: -1 };
  const perspectiveNear = projectVertex(nearPoint);
  const perspectiveFar = projectVertex(farPoint);
  assert(perspectiveNear.x !== perspectiveFar.x, "Perspective did not scale with depth");
  orthographicButton.click();
  try {
    const near = projectVertex(nearPoint);
    const far = projectVertex(farPoint);
    assert(near.x === far.x && near.y === far.y, "Orthographic projection scaled with depth");
    assert(orthographicButton.getAttribute("aria-pressed") === "true" &&
      projectionViewLabel.textContent === "ORTHOGRAPHIC VIEW", "Projection control did not reflect the mode");
    assert(JSON.stringify(rotation) === originalRotation && JSON.stringify(angles4D) === originalAngles,
      "Switching projection changed the rotation");
    const baseline = near.x - canvasWidth / 2;
    zoomInButton.click();
    assert(Math.abs((projectVertex(nearPoint).x - canvasWidth / 2) / baseline - 1.25) < 1e-10,
      "Orthographic zoom did not scale uniformly");
    shapeSelect.value = "cube";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    assert(orthographicView && zoomPercent === 125, "Shape change or rotation reset changed the projection or zoom");
  } finally {
    zoomResetButton.click();
    if (orthographicView) orthographicButton.click();
  }
  assert(orthographicButton.getAttribute("aria-pressed") === "false" &&
    projectionViewLabel.textContent === "PERSPECTIVE VIEW", "Perspective mode was not restored");
});

test("Surface and overlapping-vertex picking use the selected projection", () => {
  const savedRotation = { ...rotation };
  Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
  const geometry = {
    vertices: [{ x: -1, y: -1, z: 0 }, { x: 1, y: -1, z: 1 }, { x: 0, y: 1, z: -1 }],
    faces: [[0, 1, 2]]
  };
  const expected = { x: 0.1, y: 0, z: -0.2 };
  try {
    for (const mode of [false, true]) {
      if (orthographicView !== mode) orthographicButton.click();
      const position = projectVertex(expected);
      const hit = pickAnchor(geometry, position.x, position.y);
      assert(hit !== null && ["x", "y", "z"].every((axis) => Math.abs(hit[axis] - expected[axis]) < 1e-9),
        "Picked surface point does not match the projected position");
    }
    const cube = defineCubeGeometry();
    const center = projectVertex({ x: 0, y: 0, z: 1 });
    const faceHit = pickAnchor(cube, center.x, center.y);
    assert(faceHit !== null && Math.abs(faceHit.z - 1) < 1e-9, "Did not pick the closest overlapping face");
    const vertex = projectVertex({ x: -1, y: -1, z: 1 });
    const vertexHit = pickAnchor(cube, vertex.x, vertex.y);
    assert(vertexHit !== null && vertexHit.z === 1, "Did not pick the closest overlapping vertex");
  } finally {
    if (orthographicView) orthographicButton.click();
    Object.assign(rotation, savedRotation);
  }
});

test("Shape information follows the selected geometry and Klein mesh resolution", () => {
  const expected = {
    cube: ["8 vertices / 12 edges / 6 faces", "six square faces"],
    pyramid: ["5 vertices / 8 edges / 5 faces", "four triangular faces"],
    sphere: ["62 vertices / 132 edges / 72 faces", "latitude-longitude mesh"],
    cylinder: ["24 vertices / 36 edges / 14 faces", "polygonal caps"],
    torus: ["128 vertices / 256 edges / 128 faces", "ring-shaped"],
    molar: ["299 vertices / 621 edges / 324 faces", "four cusps and three roots"],
    klein: ["384 vertices / 768 edges / 384 faces", "non-orientable"],
    tesseract: ["16 vertices / 32 edges / 24 faces / 8 cells", "4D hypercube"]
  };
  const orientation = JSON.stringify(rotation);
  for (const [shape, [counts, description]] of Object.entries(expected)) {
    shapeSelect.value = shape;
    shapeSelect.dispatchEvent(new Event("change"));
    assert(geometryCount.textContent === counts, `Incorrect counts for ${shape}`);
    assert(geometryDescription.textContent.includes(description), `Incorrect description for ${shape}`);
    assert(JSON.stringify(rotation) === orientation, `Changing to ${shape} reset the orientation`);
  }
  shapeSelect.value = "klein";
  shapeSelect.dispatchEvent(new Event("change"));
  kleinResolution.value = "24,12";
  kleinResolution.dispatchEvent(new Event("change"));
  assert(geometryCount.textContent === "288 vertices / 576 edges / 288 faces", "Klein counts did not update with mesh resolution");
  assert(geometryDescription.textContent.includes("non-orientable"), "Klein description changed with mesh resolution");
});

test("Display controls independently render layers and adjust face transparency", () => {
  const savedRotation = { ...rotation };
  const setChecked = (input, checked) => { if (input.checked !== checked) input.click(); };
  const setTransparency = (value) => {
    transparencySlider.value = String(value);
    transparencySlider.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const geometry = {
    vertices: [{ x: -1, y: -1, z: 0 }, { x: 1, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }],
    edges: [[0, 1], [1, 2], [2, 0]],
    faces: [[0, 1, 2]]
  };
  const render = () => {
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    drawGeometry(geometry);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let pixels = 0;
    for (let index = 3; index < data.length; index += 4) if (data[index] !== 0) pixels++;
    const center = projectVertex({ x: 0, y: -1 / 3, z: 0 });
    const alpha = context.getImageData(Math.floor(center.x * pixelRatio), Math.floor(center.y * pixelRatio), 1, 1).data[3];
    return { pixels, alpha };
  };
  try {
    Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
    if (showSurfaces) surfacesButton.click();
    setChecked(edgesCheckbox, false);
    setChecked(verticesCheckbox, true);
    const vertices = render().pixels;
    setChecked(edgesCheckbox, true);
    setChecked(verticesCheckbox, false);
    const edges = render().pixels;
    setChecked(verticesCheckbox, true);
    const both = render().pixels;
    setChecked(edgesCheckbox, false);
    setChecked(verticesCheckbox, false);
    assert(edges > 0 && vertices > 0 && both > edges && both > vertices,
      `Visible layers were not rendered independently: edges=${edges}, vertices=${vertices}, both=${both}`);
    assert(render().pixels === 0, "Hidden layers were still rendered");
    const center = projectVertex({ x: 0, y: -1 / 3, z: 0 });
    assert(pickAnchor(geometry, center.x, center.y) !== null, "Hiding layers disabled picking");

    surfacesButton.click();
    for (const [transparency, alpha] of [[0, 255], [35, 166], [60, 102], [100, 0]]) {
      setTransparency(transparency);
      assert(transparencyValue.value === `${transparency}%`, "Transparency output did not update");
      assert(Math.abs(render().alpha - alpha) <= 1, `Incorrect alpha at ${transparency}% transparency`);
    }
    setChecked(edgesCheckbox, true);
    setChecked(verticesCheckbox, true);
    assert(render().pixels === both, "Fully transparent surfaces changed the wireframe");
    setChecked(edgesCheckbox, false);
    setChecked(verticesCheckbox, false);
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    assert(!edgesCheckbox.checked && !verticesCheckbox.checked && transparencySlider.value === "100" && showSurfaces,
      "Shape change or reset discarded display settings");
  } finally {
    if (showSurfaces) surfacesButton.click();
    setChecked(edgesCheckbox, true);
    setChecked(verticesCheckbox, true);
    setTransparency(60);
    Object.assign(rotation, savedRotation);
  }
});

test("Stereo projections converge at the selected plane in both projection modes", () => {
  const savedConvergence = convergenceDistance;
  const savedProjection = orthographicView;
  try {
    for (const orthographic of [false, true]) {
      if (orthographicView !== orthographic) orthographicButton.click();
      for (const distance of [3.5, 5, 6.5]) {
        convergenceSlider.value = String(distance);
        convergenceSlider.dispatchEvent(new Event("input"));
        const zeroPlane = cameraDistance - distance;
        const disparity = (z) => {
          const point = { x: 0.25, y: -0.5, z };
          const left = projectVertex(point, -0.3);
          const right = projectVertex(point, 0.3);
          const mono = projectVertex(point);
          assert(Math.abs((left.x + right.x) / 2 - mono.x) < 1e-9 &&
            left.y === mono.y && right.y === mono.y, "Eyes are not symmetric about the mono view");
          return left.x - right.x;
        };
        assert(Math.abs(disparity(zeroPlane)) < 1e-9, "Convergence plane has parallax");
        assert(disparity(zeroPlane + 0.5) > 0 && disparity(zeroPlane - 0.5) < 0,
          "Near and far stereo disparities are reversed or absent");
      }
    }
  } finally {
    convergenceSlider.value = String(savedConvergence);
    convergenceSlider.dispatchEvent(new Event("input"));
    if (orthographicView !== savedProjection) orthographicButton.click();
  }
});

test("Anaglyph compositing uses left luminance for red and right luminance for cyan", () => {
  const left = new ImageData(new Uint8ClampedArray([50, 100, 150, 255, 0, 0, 0, 255]), 2, 1);
  const right = new ImageData(new Uint8ClampedArray([200, 100, 50, 255, 255, 255, 255, 255]), 2, 1);
  const pixels = composeAnaglyph(left, right).data;
  assert([...pixels].join(",") === "91,124,124,255,0,255,255,255", "Incorrect red/cyan channel composition");
});

test("Bounded stereo compositing matches a full-frame render", () => {
  const saved = {
    rotation: { ...rotation }, projection: orthographicView, surfaces: showSurfaces,
    vertices: verticesCheckbox.checked, edges: edgesCheckbox.checked,
    transparency: transparencySlider.value, zoom: zoomPercent, pointer: activePointer,
    pixelRatio: Object.getOwnPropertyDescriptor(window, "devicePixelRatio")
  };
  const setChecked = (input, value) => { if (input.checked !== value) input.click(); };
  const reference = (geometry) => {
    const buffers = getStereoBuffers();
    for (let eye = 0; eye < buffers.length; eye++) {
      const target = buffers[eye].context;
      const offset = (eye === 0 ? -1 : 1) * eyeSeparation / 2;
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.fillStyle = "#000";
      target.fillRect(0, 0, canvas.width, canvas.height);
      target.restore();
      drawGeometry(geometry, target, offset);
      drawInteractionMarker(target, offset);
    }
    return composeAnaglyph(
      buffers[0].context.getImageData(0, 0, canvas.width, canvas.height),
      buffers[1].context.getImageData(0, 0, canvas.width, canvas.height)).data;
  };
  const offscreenLine = {
    vertices: [{ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }],
    edges: [[0, 1]], faces: []
  };
  try {
    Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
    setChecked(verticesCheckbox, true);
    setChecked(edgesCheckbox, true);
    transparencySlider.value = "60";
    transparencySlider.dispatchEvent(new Event("input"));
    for (const orthographic of [false, true]) {
      if (orthographicView !== orthographic) orthographicButton.click();
      activePointer = { anchor: { x: 2, y: 0.5, z: 0.5 } };
      for (const zoom of [100, 200]) {
        zoomPercent = zoom;
        for (const surfaces of [false, true]) {
          if (showSurfaces !== surfaces) surfacesButton.click();
          for (const geometry of [geometries.cube, getRenderGeometry(geometries.tesseract), offscreenLine]) {
            const expected = reference(geometry);
            drawAnaglyph(geometry);
            const actual = context.getImageData(0, 0, canvas.width, canvas.height).data;
            assert(actual.every((value, index) => value === expected[index]),
              `Stereo output differed from full-frame rendering: orthographic=${orthographic}, zoom=${zoom}, surfaces=${surfaces}`);
          }
        }
      }
    }
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1.5 });
    resizeCanvas();
    zoomPercent = 100;
    const expectedHighDpi = reference(geometries.cube);
    drawAnaglyph(geometries.cube);
    const actualHighDpi = context.getImageData(0, 0, canvas.width, canvas.height).data;
    assert(actualHighDpi.every((value, index) => value === expectedHighDpi[index]),
      "Bounded stereo output differed from full-frame rendering at fractional device pixel ratio");
    drawAnaglyph({ vertices: [], edges: [], faces: [] });
    activePointer = null;
    drawAnaglyph({ vertices: [], edges: [], faces: [] });
    const empty = context.getImageData(0, 0, canvas.width, canvas.height).data;
    assert(empty.every((value, index) => value === (index % 4 === 3 ? 255 : 0)),
      "Empty stereo scene retained pixels from an earlier frame");
  } finally {
    Object.assign(rotation, saved.rotation);
    if (orthographicView !== saved.projection) orthographicButton.click();
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    setChecked(verticesCheckbox, saved.vertices);
    setChecked(edgesCheckbox, saved.edges);
    transparencySlider.value = saved.transparency;
    transparencySlider.dispatchEvent(new Event("input"));
    zoomPercent = saved.zoom;
    activePointer = saved.pointer;
    stereoBuffers = null;
    if (saved.pixelRatio) Object.defineProperty(window, "devicePixelRatio", saved.pixelRatio);
    else delete window.devicePixelRatio;
    resizeCanvas();
  }
});

test("4D projection and surface partitions are reused only while their inputs are unchanged", () => {
  const saved = {
    shape: shapeSelect.value, rotation: { ...rotation }, angles: { ...angles4D },
    distance: fourDDistance.value, surfaces: showSurfaces,
    transparency: transparencySlider.value, cache: cached4DProjection
  };
  try {
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    if (!showSurfaces) surfacesButton.click();
    transparencySlider.value = "60";
    transparencySlider.dispatchEvent(new Event("input"));
    cached4DProjection = null;
    const first = getRenderGeometry(currentGeometry);
    drawGeometry(first);
    const tree = first.surfaceTree;
    assert(tree && getRenderGeometry(currentGeometry) === first, "Unchanged 4D geometry was rebuilt");
    rotateAroundAxis("y", 0.2);
    const rotated = getRenderGeometry(currentGeometry);
    drawGeometry(rotated);
    assert(rotated === first && rotated.surfaceTree === tree, "3D rotation rebuilt the 4D surface partition");

    const slider = planeControls.get("xw").slider;
    slider.value = "33";
    slider.dispatchEvent(new Event("input"));
    const changedAngle = getRenderGeometry(currentGeometry);
    assert(changedAngle !== first && JSON.stringify(changedAngle.vertices) !== JSON.stringify(first.vertices),
      "A changed 4D angle reused stale projected vertices");
    drawGeometry(changedAngle);
    assert(changedAngle.surfaceTree && changedAngle.surfaceTree !== tree, "A changed 4D angle reused a stale surface partition");

    fourDDistance.value = "5.5";
    fourDDistance.dispatchEvent(new Event("input"));
    const changedDistance = getRenderGeometry(currentGeometry);
    assert(changedDistance !== changedAngle &&
      JSON.stringify(changedDistance.vertices) !== JSON.stringify(changedAngle.vertices),
    "A changed 4D distance reused stale projected vertices");
    const otherGeometry = { ...currentGeometry };
    assert(getRenderGeometry(otherGeometry) !== changedDistance, "A different 4D geometry reused the previous projection");
  } finally {
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    transparencySlider.value = saved.transparency;
    transparencySlider.dispatchEvent(new Event("input"));
    fourDDistance.value = saved.distance;
    fourDDistance.dispatchEvent(new Event("input"));
    shapeSelect.value = saved.shape;
    shapeSelect.dispatchEvent(new Event("change"));
    Object.assign(rotation, saved.rotation);
    Object.assign(angles4D, saved.angles);
    update4DControls();
    cached4DProjection = saved.cache;
  }
});

test("Stereo eyes preserve layers and transparency and restore the mono image", () => {
  const saved = {
    rotation: { ...rotation }, projection: orthographicView,
    vertices: verticesCheckbox.checked, edges: edgesCheckbox.checked,
    surfaces: showSurfaces, transparency: transparencySlider.value,
    separation: eyeSeparationSlider.value, convergence: convergenceSlider.value
  };
  const setChecked = (input, value) => { if (input.checked !== value) input.click(); };
  const setSlider = (slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input"));
  };
  const sample = (target, point) => [...target.getImageData(
    Math.floor(point.x * pixelRatio), Math.floor(point.y * pixelRatio), 1, 1).data];
  const triangle = {
    vertices: [{ x: -1, y: -1, z: 0 }, { x: 1, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }],
    edges: [[0, 1], [1, 2], [2, 0]], faces: [[0, 1, 2]]
  };
  try {
    Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
    if (orthographicView) orthographicButton.click();
    if (!showSurfaces) surfacesButton.click();
    setChecked(edgesCheckbox, false);
    setChecked(verticesCheckbox, false);
    setSlider(eyeSeparationSlider, 0.8);
    setSlider(convergenceSlider, 5);
    const center = projectVertex({ x: 0, y: -1 / 3, z: 0 });
    setSlider(transparencySlider, 0);
    drawAnaglyph(triangle);
    const opaque = sample(getStereoBuffers()[0].context, center);
    setSlider(transparencySlider, 60);
    drawAnaglyph(triangle);
    const left = sample(getStereoBuffers()[0].context, center);
    const right = sample(getStereoBuffers()[1].context, center);
    const combined = sample(context, center);
    assert(left[3] === 255 && right[3] === 255 && left.slice(0, 3).every((channel, index) =>
      Math.abs(channel - opaque[index] * 0.4) <= 1 && channel === right[index]),
    "Each eye did not composite the translucent face on black independently");
    assert(combined[0] === combined[1] && combined[1] === combined[2] && combined[3] === 255,
      "Converged translucent faces did not combine to neutral gray");
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    drawGeometry(triangle);
    const mono = context.getImageData(0, 0, canvas.width, canvas.height).data;
    drawAnaglyph(triangle);
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    drawGeometry(triangle);
    const restored = context.getImageData(0, 0, canvas.width, canvas.height).data;
    assert(mono.every((value, index) => value === restored[index]), "Stereo rendering altered subsequent mono rendering");

    setSlider(transparencySlider, 100);
    const dot = { vertices: [{ x: 0, y: 0, z: 1.5 }], edges: [], faces: [] };
    setChecked(verticesCheckbox, true);
    for (const orthographic of [false, true]) {
      if (orthographicView !== orthographic) orthographicButton.click();
      drawAnaglyph(dot);
      const leftPoint = projectVertex(dot.vertices[0], -eyeSeparation / 2);
      const rightPoint = projectVertex(dot.vertices[0], eyeSeparation / 2);
      const red = sample(context, leftPoint);
      const cyan = sample(context, rightPoint);
      assert(red[0] > 0 && red[1] === 0 && red[2] === 0 &&
        cyan[0] === 0 && cyan[1] > 0 && cyan[1] === cyan[2], "Eye channels or vertex visibility are incorrect");
      setChecked(verticesCheckbox, false);
      setChecked(edgesCheckbox, true);
      const line = {
        vertices: [{ x: 0, y: -1, z: 1.5 }, { x: 0, y: 1, z: 1.5 }],
        edges: [[0, 1]], faces: []
      };
      drawAnaglyph(line);
      const redLine = sample(context, leftPoint);
      const cyanLine = sample(context, rightPoint);
      assert(redLine[0] > 0 && redLine[1] === 0 && cyanLine[0] === 0 && cyanLine[1] > 0,
        "Eye channels or edge visibility are incorrect");
      setChecked(verticesCheckbox, true);
      setChecked(edgesCheckbox, false);
    }
    setSlider(eyeSeparationSlider, 0);
    drawAnaglyph(dot);
    const neutral = sample(context, projectVertex(dot.vertices[0]));
    assert(neutral[0] > 0 && neutral[0] === neutral[1] && neutral[1] === neutral[2],
      "Zero separation did not produce coincident eyes");
    setChecked(verticesCheckbox, false);
    drawAnaglyph(triangle);
    assert(sample(context, center).join(",") === "0,0,0,255", "Invisible layers did not render black");
  } finally {
    Object.assign(rotation, saved.rotation);
    if (orthographicView !== saved.projection) orthographicButton.click();
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    setChecked(verticesCheckbox, saved.vertices);
    setChecked(edgesCheckbox, saved.edges);
    setSlider(transparencySlider, saved.transparency);
    setSlider(eyeSeparationSlider, saved.separation);
    setSlider(convergenceSlider, saved.convergence);
    stereoBuffers = null;
  }
});

test("Stereo controls preserve settings and pick either eye", () => {
  const savedRotation = { ...rotation };
  const savedShape = shapeSelect.value;
  try {
    Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
    assert(!anaglyphEnabled && anaglyphControls.hidden, "Stereo was enabled by default");
    anaglyphButton.click();
    assert(anaglyphEnabled && !anaglyphControls.hidden && anaglyphButton.getAttribute("aria-pressed") === "true",
      "Stereo controls did not open");
    eyeSeparationSlider.value = "0.8";
    eyeSeparationSlider.dispatchEvent(new Event("input"));
    convergenceSlider.value = "6";
    convergenceSlider.dispatchEvent(new Event("input"));
    assert(eyeSeparationValue.value === "0.80" && convergenceValue.value === "6.0", "Stereo values did not update");
    const geometry = { vertices: [{ x: 0, y: 0, z: 1.5 }], edges: [], faces: [] };
    for (const eye of [-eyeSeparation / 2, eyeSeparation / 2]) {
      const point = projectVertex(geometry.vertices[0], eye);
      assert(pickInteractionAnchor(geometry, point.x, point.y) !== null, "Could not pick a stereo eye");
    }
    shapeSelect.value = "cube";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    assert(anaglyphEnabled && eyeSeparation === 0.8 && convergenceDistance === 6,
      "Shape change or reset discarded stereo settings");
    drawAnaglyph(geometries.cube);
    anaglyphButton.click();
    assert(!anaglyphEnabled && anaglyphControls.hidden && stereoBuffers === null,
      "Disabling stereo did not restore mono mode and release its buffers");
  } finally {
    if (anaglyphEnabled) anaglyphButton.click();
    eyeSeparationSlider.value = "0.3";
    eyeSeparationSlider.dispatchEvent(new Event("input"));
    convergenceSlider.value = "5";
    convergenceSlider.dispatchEvent(new Event("input"));
    shapeSelect.value = savedShape;
    shapeSelect.dispatchEvent(new Event("change"));
    Object.assign(rotation, savedRotation);
  }
});

test("Intersecting stereo surfaces are ordered from each eye", () => {
  const saved = {
    rotation: { ...rotation }, projection: orthographicView, surfaces: showSurfaces,
    transparency: transparencySlider.value, separation: eyeSeparationSlider.value,
    convergence: convergenceSlider.value, order: orderSurfacePolygons
  };
  const geometry = {
    vertices: [
      { x: -1, y: -1, z: 0 }, { x: 1, y: -1, z: 0 }, { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: -1 }, { x: 0, y: -1, z: 1 }, { x: 0, y: 1, z: 0 }
    ],
    edges: [], faces: [[0, 1, 2], [3, 4, 5]], surfaceOrdering: "bsp"
  };
  const calls = [];
  orderSurfacePolygons = (tree, camera, orthographic) => {
    const polygons = saved.order(tree, camera, orthographic);
    calls.push({ camera, orthographic, polygons });
    return polygons;
  };
  try {
    Object.assign(rotation, { x: 0, y: 0, z: 0, w: 1 });
    if (!showSurfaces) surfacesButton.click();
    transparencySlider.value = "60";
    transparencySlider.dispatchEvent(new Event("input"));
    eyeSeparationSlider.value = "0.8";
    eyeSeparationSlider.dispatchEvent(new Event("input"));
    convergenceSlider.value = "5";
    convergenceSlider.dispatchEvent(new Event("input"));
    for (const orthographic of [false, true]) {
      if (orthographicView !== orthographic) orthographicButton.click();
      calls.length = 0;
      drawAnaglyph(geometry);
      assert(calls.length === 2 && calls.every((call) => call.orthographic === orthographic),
        "Surfaces were not ordered separately for each eye");
      const expectedX = orthographic ? 0.4 / convergenceDistance : 0.4;
      assert(Math.abs(calls[0].camera.x + expectedX) < 1e-10 &&
        Math.abs(calls[1].camera.x - expectedX) < 1e-10, "Incorrect eye cameras for surface ordering");
      assert(calls[0].polygons[0] !== calls[1].polygons[0], "Eye-dependent intersection order was lost");
    }
  } finally {
    orderSurfacePolygons = saved.order;
    Object.assign(rotation, saved.rotation);
    if (orthographicView !== saved.projection) orthographicButton.click();
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    transparencySlider.value = saved.transparency;
    transparencySlider.dispatchEvent(new Event("input"));
    eyeSeparationSlider.value = saved.separation;
    eyeSeparationSlider.dispatchEvent(new Event("input"));
    convergenceSlider.value = saved.convergence;
    convergenceSlider.dispatchEvent(new Event("input"));
    stereoBuffers = null;
  }
});

test("Tesseract control combinations retain visible surfaces across stereo transitions", () => {
  const saved = {
    request: window.requestAnimationFrame,
    cancel: window.cancelAnimationFrame,
    hidden: Object.getOwnPropertyDescriptor(document, "hidden"),
    auto: autoRotationEnabled,
    shape: shapeSelect.value,
    rotation: { ...rotation },
    angles: { ...angles4D },
    projection: orthographicView,
    stereo: anaglyphEnabled,
    surfaces: showSurfaces,
    vertices: verticesCheckbox.checked,
    edges: edgesCheckbox.checked,
    transparency: transparencySlider.value,
    menu: viewerMenu.open
  };
  if (frameRequest !== null) cancelAnimationFrame(frameRequest);
  if (resumeTimer !== null) clearTimeout(resumeTimer);
  frameRequest = null;
  resumeTimer = null;
  let queued = null;
  window.requestAnimationFrame = (callback) => {
    assert(queued === null, "More than one animation frame was queued");
    queued = callback;
    return 1;
  };
  window.cancelAnimationFrame = () => { queued = null; };
  const flush = (label) => {
    assert(queued !== null, `${label} did not request a redraw`);
    const callback = queued;
    queued = null;
    callback(performance.now());
    assert(queued === null, `${label} kept rendering while paused`);
  };
  const setChecked = (input, value) => { if (input.checked !== value) input.click(); };
  const pixels = () => context.getImageData(0, 0, canvas.width, canvas.height).data;
  const equal = (a, b) => a.every((value, index) => value === b[index]);
  try {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    autoRotationEnabled = false;
    activePointer = null;
    stopMomentum();
    viewerMenu.open = true;
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    const angle = planeControls.get("xw").slider;
    angle.value = "30";
    angle.dispatchEvent(new Event("input"));
    if (anaglyphEnabled) anaglyphButton.click();
    if (showSurfaces) surfacesButton.click();
    flush("Tesseract setup");

    for (const orthographic of [false, true]) {
      for (const [vertices, edges] of [[false, false], [true, false], [false, true], [true, true]]) {
        for (const transparency of ["60", "100"]) {
          const label = `${orthographic ? "orthographic" : "perspective"}, vertices=${vertices}, edges=${edges}, transparency=${transparency}`;
          if (orthographicView !== orthographic) orthographicButton.click();
          setChecked(verticesCheckbox, vertices);
          setChecked(edgesCheckbox, edges);
          transparencySlider.value = transparency;
          transparencySlider.dispatchEvent(new Event("input"));
          flush(`${label} setup`);
          const monoWithoutSurfaces = pixels();

          surfacesButton.click();
          flush(`${label} mono surfaces`);
          const monoWithSurfaces = pixels();
          assert(equal(monoWithoutSurfaces, monoWithSurfaces) === (transparency === "100"),
            `${label}: mono surface visibility was incorrect`);

          anaglyphButton.click();
          flush(`${label} stereo on`);
          const stereoWithSurfaces = pixels();
          surfacesButton.click();
          flush(`${label} stereo surfaces off`);
          const stereoWithoutSurfaces = pixels();
          assert(equal(stereoWithSurfaces, stereoWithoutSurfaces) === (transparency === "100"),
            `${label}: stereo surface visibility was incorrect`);
          surfacesButton.click();
          flush(`${label} stereo surfaces on`);
          anaglyphButton.click();
          flush(`${label} stereo off`);
          assert(showSurfaces && surfacesButton.getAttribute("aria-pressed") === "true" &&
            equal(pixels(), monoWithSurfaces), `${label}: stereo off did not restore mono surfaces`);

          surfacesButton.click();
          flush(`${label} mono surfaces off`);
          assert(equal(pixels(), monoWithoutSurfaces), `${label}: surfaces remained after disabling them`);
          surfacesButton.click();
          flush(`${label} mono surfaces on again`);
          assert(equal(pixels(), monoWithSurfaces), `${label}: surfaces did not reappear after stereo was disabled`);
          surfacesButton.click();
          flush(`${label} cleanup`);
        }
      }
    }

    anaglyphButton.click();
    shapeSelect.value = "cube";
    shapeSelect.dispatchEvent(new Event("change"));
    surfacesButton.click();
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    resetButton.click();
    transparencySlider.value = "0";
    transparencySlider.dispatchEvent(new Event("input"));
    flush("Stereo shape change and reset");
    assert(viewerMenu.open && showSurfaces && anaglyphEnabled && !fourDControls.hidden &&
      transparencyValue.value === "0%", "Shape change or reset discarded control-panel settings");
    anaglyphButton.click();
    flush("Return to mono after shape change");
    const opaqueSurfaces = pixels();
    surfacesButton.click();
    flush("Hide opaque surfaces after shape change");
    assert(!equal(pixels(), opaqueSurfaces), "Opaque surfaces were missing after stereo and shape changes");
  } finally {
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    if (anaglyphEnabled !== saved.stereo) anaglyphButton.click();
    if (orthographicView !== saved.projection) orthographicButton.click();
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    setChecked(verticesCheckbox, saved.vertices);
    setChecked(edgesCheckbox, saved.edges);
    transparencySlider.value = saved.transparency;
    transparencySlider.dispatchEvent(new Event("input"));
    shapeSelect.value = saved.shape;
    shapeSelect.dispatchEvent(new Event("change"));
    Object.assign(rotation, saved.rotation);
    Object.assign(angles4D, saved.angles);
    update4DControls();
    viewerMenu.open = saved.menu;
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    autoRotationEnabled = saved.auto;
    window.requestAnimationFrame = saved.request;
    window.cancelAnimationFrame = saved.cancel;
    if (saved.hidden) Object.defineProperty(document, "hidden", saved.hidden);
    else delete document.hidden;
    requestFrame();
  }
});

test("Control settings coexist across zoom, shape changes and tesseract reset", () => {
  const plane = planeControls.get("xw").slider;
  const planeCheckbox = document.querySelector('[aria-label="Animate XW plane"]');
  const saved = {
    shape: shapeSelect.value, rotation: { ...rotation }, angles: { ...angles4D },
    projection: orthographicView, stereo: anaglyphEnabled, surfaces: showSurfaces,
    vertices: verticesCheckbox.checked, edges: edgesCheckbox.checked,
    transparency: transparencySlider.value, size: vertexSizeSelect.value, zoom: zoomPercent,
    separation: eyeSeparationSlider.value, convergence: convergenceSlider.value,
    distance: fourDDistance.value, plane: planeCheckbox.checked
  };
  const setChecked = (input, value) => { if (input.checked !== value) input.click(); };
  const setSlider = (input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  try {
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    if (!anaglyphEnabled) anaglyphButton.click();
    if (!orthographicView) orthographicButton.click();
    if (!showSurfaces) surfacesButton.click();
    setChecked(verticesCheckbox, false);
    setChecked(edgesCheckbox, true);
    setChecked(planeCheckbox, false);
    setSlider(plane, 45);
    setSlider(fourDDistance, 5.5);
    setSlider(transparencySlider, 35);
    setSlider(eyeSeparationSlider, 0.5);
    setSlider(convergenceSlider, 6);
    vertexSizeSelect.value = "2";
    vertexSizeSelect.dispatchEvent(new Event("change"));

    for (let i = 0; i < 10; i++) zoomInButton.click();
    assert(zoomPercent === 200 && zoomInButton.disabled && !zoomOutButton.disabled &&
      zoomResetButton.textContent === "200%", "Zoom did not stop at its upper limit");
    for (let i = 0; i < 10; i++) zoomOutButton.click();
    assert(zoomPercent === 50 && zoomOutButton.disabled && !zoomInButton.disabled &&
      zoomResetButton.textContent === "50%", "Zoom did not stop at its lower limit");
    zoomResetButton.click();
    assert(zoomPercent === 100 && !zoomInButton.disabled && !zoomOutButton.disabled &&
      zoomResetButton.getAttribute("aria-label") === "Reset zoom, currently 100%", "Zoom reset failed");

    shapeSelect.value = "cube";
    shapeSelect.dispatchEvent(new Event("change"));
    assert(fourDControls.hidden && !anaglyphControls.hidden, "Shape-specific controls have incorrect visibility");
    shapeSelect.value = "tesseract";
    shapeSelect.dispatchEvent(new Event("change"));
    assert(!fourDControls.hidden && plane.value === "45" && fourDDistance.value === "5.5",
      "Shape changes discarded 4D settings");
    resetButton.click();
    assert(plane.value === "0" && fourDDistance.value === "5.5" && !planeCheckbox.checked,
      "Reset did not preserve the 4D distance and animation plane");
    assert(anaglyphEnabled && orthographicView && showSurfaces && !verticesCheckbox.checked &&
      edgesCheckbox.checked && transparencyValue.value === "35%" && vertexRadius === 1 &&
      eyeSeparationValue.value === "0.50" && convergenceValue.value === "6.0" && zoomPercent === 100,
    "Shape changes or reset discarded unrelated display settings");
  } finally {
    if (anaglyphEnabled !== saved.stereo) anaglyphButton.click();
    if (orthographicView !== saved.projection) orthographicButton.click();
    if (showSurfaces !== saved.surfaces) surfacesButton.click();
    setChecked(verticesCheckbox, saved.vertices);
    setChecked(edgesCheckbox, saved.edges);
    setChecked(planeCheckbox, saved.plane);
    setSlider(transparencySlider, saved.transparency);
    setSlider(eyeSeparationSlider, saved.separation);
    setSlider(convergenceSlider, saved.convergence);
    setSlider(fourDDistance, saved.distance);
    vertexSizeSelect.value = saved.size;
    vertexSizeSelect.dispatchEvent(new Event("change"));
    zoomResetButton.click();
    while (zoomPercent < saved.zoom) zoomInButton.click();
    while (zoomPercent > saved.zoom) zoomOutButton.click();
    shapeSelect.value = saved.shape;
    shapeSelect.dispatchEvent(new Event("change"));
    Object.assign(rotation, saved.rotation);
    Object.assign(angles4D, saved.angles);
    update4DControls();
  }
});

test("Still views render on demand and animation wakes only when needed", () => {
  const original = {
    request: window.requestAnimationFrame,
    cancel: window.cancelAnimationFrame,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    draw: drawGeometry,
    auto: autoRotationEnabled,
    pixelRatio: Object.getOwnPropertyDescriptor(window, "devicePixelRatio"),
    hidden: Object.getOwnPropertyDescriptor(document, "hidden")
  };
  if (frameRequest !== null) cancelAnimationFrame(frameRequest);
  if (resumeTimer !== null) clearTimeout(resumeTimer);
  frameRequest = null;
  resumeTimer = null;
  let queued = null;
  let timer = null;
  let draws = 0;
  window.requestAnimationFrame = (callback) => {
    assert(queued === null, "More than one animation frame was queued");
    queued = callback;
    return 1;
  };
  window.cancelAnimationFrame = () => { queued = null; };
  window.setTimeout = (callback, delay) => { timer = { callback, delay }; return 1; };
  window.clearTimeout = () => { timer = null; };
  drawGeometry = (...args) => { draws++; return original.draw(...args); };
  const flush = () => {
    assert(queued !== null, "A visual change did not request a frame");
    const callback = queued;
    queued = null;
    callback(performance.now());
  };
  const changed = (name, action, expectedDraws = 1) => {
    const before = draws;
    action();
    flush();
    assert(draws === before + expectedDraws && queued === null, `${name} did not render and become idle`);
  };
  try {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    autoRotationEnabled = false;
    activePointer = null;
    stopMomentum();
    lastFrameTime = performance.now();
    requestFrame();
    requestFrame();
    flush();
    assert(draws === 1 && queued === null && timer === null, "Paused view kept rendering");

    changed("Shape change", () => {
      shapeSelect.value = "cube";
      shapeSelect.dispatchEvent(new Event("change"));
    });
    changed("Surface toggle", () => surfacesButton.click());
    changed("Edge toggle", () => edgesCheckbox.click());
    changed("Vertex toggle", () => verticesCheckbox.click());
    changed("Transparency", () => {
      transparencySlider.value = "35";
      transparencySlider.dispatchEvent(new Event("input"));
    });
    changed("Vertex size", () => vertexSizeSelect.dispatchEvent(new Event("change")));
    changed("Zoom", () => zoomInButton.click());
    changed("Projection", () => orthographicButton.click());
    changed("Roll mode", () => rollButton.click());
    changed("Reset", () => resetButton.click());
    changed("Keyboard rotation", () => canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })));
    changed("Anaglyph toggle", () => anaglyphButton.click(), 2);
    changed("Eye separation", () => {
      eyeSeparationSlider.value = "0.5";
      eyeSeparationSlider.dispatchEvent(new Event("input"));
    }, 2);
    changed("Convergence distance", () => {
      convergenceSlider.value = "6";
      convergenceSlider.dispatchEvent(new Event("input"));
    }, 2);
    changed("Mono toggle", () => anaglyphButton.click());
    changed("Resize", () => window.dispatchEvent(new Event("resize")));
    const oldPixelRatio = window.devicePixelRatio;
    changed("Pixel ratio change", () => {
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: oldPixelRatio * 2 });
      pixelRatioQuery.dispatchEvent(new Event("change"));
    });
    assert(pixelRatio === oldPixelRatio * 2 && canvas.width === Math.round(canvasWidth * pixelRatio),
      "Pixel ratio change did not resize the canvas");
    if (original.pixelRatio) Object.defineProperty(window, "devicePixelRatio", original.pixelRatio);
    else delete window.devicePixelRatio;
    changed("Pixel ratio restoration", () => pixelRatioQuery.dispatchEvent(new Event("change")));

    changed("Pointer down", () => pointer("pointerdown", { clientX: 0, clientY: 0 }));
    changed("Pointer move", () => pointer("pointermove", { clientX: 30, clientY: 20 }));
    changed("Pointer cancellation", () => pointer("pointercancel"));
    changed("Tesseract selection", () => {
      shapeSelect.value = "tesseract";
      shapeSelect.dispatchEvent(new Event("change"));
    });
    changed("4D animation plane", () => document.querySelector('[aria-label="Animate XY plane"]').click());
    changed("4D angle", () => {
      const slider = planeControls.get("xy").slider;
      slider.value = "45";
      slider.dispatchEvent(new Event("input"));
    });
    changed("4D distance", () => {
      fourDDistance.value = "5";
      fourDDistance.dispatchEvent(new Event("input"));
    });
    changed("Klein selection", () => {
      shapeSelect.value = "klein";
      shapeSelect.dispatchEvent(new Event("change"));
    });
    changed("Klein resolution", () => {
      kleinResolution.value = "32,12";
      kleinResolution.dispatchEvent(new Event("change"));
    });

    drag();
    pointer("pointerup");
    assert(speed() > 0, "Drag did not start momentum");
    flush();
    assert(queued !== null, "Momentum did not request another frame");
    lastFrameTime = performance.now() - 10000;
    momentumStartedAt = lastFrameTime;
    flush();
    assert(speed() === 0 && queued === null && timer === null, "Stopped momentum kept rendering while auto was paused");

    autoRotationEnabled = true;
    resumeRotationAt = performance.now() + idleResumeDelay;
    requestFrame();
    flush();
    assert(queued === null && timer !== null && timer.delay > 0, "Idle delay kept rendering or did not schedule a wakeup");
    resumeRotationAt = performance.now() - 1;
    const wake = timer.callback;
    timer = null;
    wake();
    flush();
    assert(queued !== null, "Automatic rotation did not resume after the idle delay");

    reducedMotion.matches = true;
    reducedMotion.dispatchEvent(new Event("change"));
    flush();
    assert(queued === null && timer === null, "Reduced motion kept the animation running");
    reducedMotion.matches = false;
    reducedMotion.dispatchEvent(new Event("change"));
    flush();
    assert(queued !== null, "Automatic rotation did not restart after reduced motion was disabled");

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    assert(queued === null && timer === null, "Hidden document retained scheduled animation");
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    flush();
    assert(queued === null && timer !== null, "Visible document did not schedule the delayed auto-resume");
  } finally {
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    if (resumeTimer !== null) clearTimeout(resumeTimer);
    frameRequest = null;
    resumeTimer = null;
    reducedMotion.matches = false;
    autoRotationEnabled = original.auto;
    stopMomentum();
    drawGeometry = original.draw;
    window.requestAnimationFrame = original.request;
    window.cancelAnimationFrame = original.cancel;
    window.setTimeout = original.setTimeout;
    window.clearTimeout = original.clearTimeout;
    if (original.pixelRatio) Object.defineProperty(window, "devicePixelRatio", original.pixelRatio);
    else delete window.devicePixelRatio;
    if (original.hidden) Object.defineProperty(document, "hidden", original.hidden);
    else delete document.hidden;
    requestFrame();
  }
});

document.getElementById("results").textContent =
  `${results.join("\n")}\n\n${results.length - failures}/${results.length} passed`;
