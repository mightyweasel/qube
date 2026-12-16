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
  drawGeometry = (geometry) => { draws++; original.draw(geometry); };
  const flush = () => {
    assert(queued !== null, "A visual change did not request a frame");
    const callback = queued;
    queued = null;
    callback(performance.now());
  };
  const changed = (name, action) => {
    const before = draws;
    action();
    flush();
    assert(draws === before + 1 && queued === null, `${name} did not render once and become idle`);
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
