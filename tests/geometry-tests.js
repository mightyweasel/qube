"use strict";

const results = [];
let failures = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function near(actual, expected, tolerance = 1e-9) {
  assert(Math.abs(actual - expected) < tolerance, `${actual} does not match ${expected}`);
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

const edgeKey = (a, b) => [a, b].sort((a, b) => a - b).join(",");
const zeroAngles = () => Object.fromEntries(rotationPlanes4D.map((plane) => [plane, 0]));
const length4D = (v) => Math.hypot(v.x, v.y, v.z, v.w);
const distance4D = (a, b) => length4D({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z, w: a.w - b.w });

test("Maxillary molar is a closed connected mesh with four cusps and three roots", () => {
  const g = createMaxillaryMolarGeometry();
  assert(g.vertices.every((vertex) => [vertex.x, vertex.y, vertex.z].every(Number.isFinite)),
    "Non-finite molar coordinates");
  const edges = new Set(g.edges.map(([a, b]) => edgeKey(a, b)));
  assert(edges.size === g.edges.length, "Duplicate molar edges");
  const incidence = new Map();
  const adjacency = Array.from({ length: g.vertices.length }, () => []);
  for (const [a, b] of g.edges) {
    assert(a !== b && g.vertices[a] && g.vertices[b], "Invalid molar edge");
    adjacency[a].push(b);
    adjacency[b].push(a);
  }
  for (const face of g.faces) {
    assert(new Set(face).size === face.length && face.every((index) => g.vertices[index]), "Invalid molar face");
    for (let i = 0; i < face.length; i++) {
      const a = face[i], b = face[(i + 1) % face.length];
      const key = edgeKey(a, b);
      assert(edges.has(key), "Molar face boundary is missing from wireframe");
      if (!incidence.has(key)) incidence.set(key, []);
      incidence.get(key).push(a < b ? 1 : -1);
    }
    for (let i = 1; i < face.length - 1; i++) {
      const a = g.vertices[face[0]], b = g.vertices[face[i]], c = g.vertices[face[i + 1]];
      const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
      const v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
      assert(Math.hypot(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x) > 1e-8,
        "Degenerate molar triangle");
    }
  }
  assert(incidence.size === edges.size && [...incidence.values()].every((directions) =>
    directions.length === 2 && directions[0] !== directions[1]), "Molar surface has an open or inconsistent seam");
  assert(g.vertices.length - g.edges.length + g.faces.length === 2, "Unexpected molar surface topology");
  const visit = (start, allowed, visited) => {
    const queue = [start];
    visited.add(start);
    for (let i = 0; i < queue.length; i++) {
      for (const next of adjacency[queue[i]]) {
        if (allowed(next) && !visited.has(next)) { visited.add(next); queue.push(next); }
      }
    }
    return queue;
  };
  assert(visit(0, () => true, new Set()).length === g.vertices.length, "Molar surface is disconnected");
  const visited = new Set();
  const roots = [];
  for (let index = 0; index < g.vertices.length; index++) {
    if (g.vertices[index].y > 0.9 && !visited.has(index)) {
      roots.push(visit(index, (next) => g.vertices[next].y > 0.9, visited));
    }
  }
  assert(roots.length === 3, "Molar does not separate into three roots");
  const tips = roots.map((root) => root.map((index) => g.vertices[index]).reduce((a, b) => a.y > b.y ? a : b));
  assert(tips.filter((tip) => tip.z < 0).length === 2 && tips.filter((tip) => tip.z > 0).length === 1,
    "Roots do not form the two-buccal, one-palatal arrangement");
  assert(tips.find((tip) => tip.z > 0).y > Math.max(...tips.filter((tip) => tip.z < 0).map((tip) => tip.y)),
    "The palatal root is not the longest");
  const highest = Math.min(...g.vertices.map((vertex) => vertex.y));
  assert(g.vertices.filter((vertex) => Math.abs(vertex.y - highest) < 1e-9).length === 4,
    "Crown does not have four raised cusps");
  assert(Math.max(...g.vertices.map((vertex) => Math.hypot(vertex.x, vertex.y, vertex.z))) < 2,
    "Molar exceeds the viewing bounds");
});

test("Klein meshes are closed, connected and non-orientable at each resolution", () => {
  for (const [rings, segments] of [[24, 12], [32, 12], [48, 16], [31, 13]]) {
    const g = createKleinBottleGeometry(rings, segments);
    assert(g.vertices.length === rings * segments, "Wrong vertex count");
    const wireEdges = new Set(g.edges.map(([a, b]) => edgeKey(a, b)));
    assert(wireEdges.size === 2 * g.vertices.length && g.faces.length === g.vertices.length, "Inconsistent grid topology");
    const incidence = new Map();
    g.faces.forEach((face, index) => {
      face.forEach((a, corner) => {
        const b = face[(corner + 1) % face.length];
        const key = edgeKey(a, b);
        assert(wireEdges.has(key), "Surface boundary missing from wireframe edges");
        if (!incidence.has(key)) incidence.set(key, []);
        incidence.get(key).push({ face: index, direction: a < b ? 1 : -1 });
      });
    });
    assert([...incidence.values()].every((faces) => faces.length === 2), "Open or non-manifold seam");
    assert(g.vertices.length - incidence.size + g.faces.length === 0, "Incorrect Euler characteristic");
    const adjacency = Array.from({ length: g.faces.length }, () => []);
    for (const [a, b] of incidence.values()) {
      adjacency[a.face].push({ face: b.face, sign: -a.direction * b.direction });
      adjacency[b.face].push({ face: a.face, sign: -a.direction * b.direction });
    }
    const orientation = new Map([[0, 1]]);
    const queue = [0];
    let conflict = false;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const face = queue[cursor];
      for (const next of adjacency[face]) {
        const sign = orientation.get(face) * next.sign;
        if (!orientation.has(next.face)) {
          orientation.set(next.face, sign);
          queue.push(next.face);
        } else if (orientation.get(next.face) !== sign) {
          conflict = true;
        }
      }
    }
    assert(orientation.size === g.faces.length, "Disconnected surface");
    assert(conflict, "Surface unexpectedly orientable; check reversed seam");
    near(Math.max(...g.vertices.map((v) => Math.hypot(v.x, v.y, v.z))), 1.45);
    const seam = g.edges.filter(([a, b]) => a >= (rings - 1) * segments && b < segments);
    assert(seam.length === segments, "Missing seam edges");
    for (const [a, b] of seam) {
      const v = g.vertices[a], w = g.vertices[b];
      assert(Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z) < 0.6, "Discontinuous seam");
    }
  }
});

test("Klein parameterization has smooth identifications and a regular Jacobian", () => {
  const difference = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const h = 1e-5;
  const derivative = (u, v, axis) => {
    const a = kleinBottlePoint(u + (axis === "u" ? h : 0), v + (axis === "v" ? h : 0));
    const b = kleinBottlePoint(u - (axis === "u" ? h : 0), v - (axis === "v" ? h : 0));
    return { x: (a.x - b.x) / (2 * h), y: (a.y - b.y) / (2 * h), z: (a.z - b.z) / (2 * h) };
  };
  for (let u = 0; u < 2 * Math.PI; u += 0.19) {
    for (let v = 0; v < 2 * Math.PI; v += 0.23) {
      near(difference(kleinBottlePoint(u + 2 * Math.PI, v), kleinBottlePoint(u, -v)), 0);
      near(difference(kleinBottlePoint(u, v + 2 * Math.PI), kleinBottlePoint(u, v)), 0);
      const a = derivative(u, v, "u"), b = derivative(u, v, "v");
      const area = Math.hypot(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
      assert(area > 0.4, "Jacobian loses rank (pinch or collapsed parameter direction)");
    }
  }
  for (const v of [0, 0.5, 1, 2, Math.PI]) {
    near(difference(derivative(2 * Math.PI, v, "u"), derivative(0, -v, "u")), 0, 1e-8);
    const end = derivative(2 * Math.PI, v, "v");
    const start = derivative(0, -v, "v");
    near(Math.hypot(end.x + start.x, end.y + start.y, end.z + start.z), 0, 1e-8);
    near(difference(derivative(Math.PI - h, v, "u"), derivative(Math.PI + h, v, "u")), 0, 1e-3);
  }
});

test("Tesseract has exact hypercube topology", () => {
  const g = createTesseractGeometry();
  assert(g.vertices.length === 16 && g.edges.length === 32 && g.faces.length === 24 && g.cells.length === 8,
    "Incorrect topology counts");
  assert(new Set(g.edges.map(([a, b]) => edgeKey(a, b))).size === 32, "Duplicate edges");
  const edgeSet = new Set(g.edges.map(([a, b]) => edgeKey(a, b)));
  for (const [a, b] of g.edges) {
    const difference = a ^ b;
    assert((difference & (difference - 1)) === 0, "Edge changes more than one coordinate");
    near(distance4D(g.vertices[a], g.vertices[b]), 2);
  }
  assert(new Set(g.faces.map((f) => [...f].sort((a, b) => a - b).join(","))).size === 24, "Duplicate faces");
  for (const face of g.faces) {
    assert(new Set(face).size === 4, "Non-square face");
    face.forEach((a, i) => assert(edgeSet.has(edgeKey(a, face[(i + 1) % 4])), "Face boundary is not an edge"));
    near(distance4D(g.vertices[face[0]], g.vertices[face[2]]), Math.sqrt(8));
  }
  assert(new Set(g.cells.map((c) => c.join(","))).size === 8, "Duplicate cells");
  for (const cell of g.cells) {
    assert(cell.length === 8, "Wrong cell vertex count");
    assert(g.edges.filter((edge) => edge.every((v) => cell.includes(v))).length === 12, "Non-cubic cell edges");
    assert(g.faces.filter((face) => face.every((v) => cell.includes(v))).length === 6, "Non-cubic cell faces");
  }
});

test("Every 4D plane rotates its basis correctly and preserves lengths", () => {
  for (const plane of rotationPlanes4D) {
    const angles = zeroAngles();
    angles[plane] = Math.PI / 2;
    const basis = { x: 0, y: 0, z: 0, w: 0, [plane[0]]: 1 };
    const result = rotate4DVertex(basis, angles);
    near(result[plane[0]], 0);
    near(result[plane[1]], 1);
    const g = createTesseractGeometry();
    const rotated = g.vertices.map((v) => rotate4DVertex(v, angles));
    for (const v of rotated) near(length4D(v), 2);
    for (const [a, b] of g.edges) near(distance4D(rotated[a], rotated[b]), 2);
  }
  const angles = { xy: 0.3, xz: -0.5, xw: 1.1, yz: 0.8, yw: -1.7, zw: 2.2 };
  for (const v of createTesseractGeometry().vertices) near(length4D(rotate4DVertex(v, angles)), 2);
  const ordered = rotate4DVertex({ x: 1, y: 2, z: 3, w: 4 },
    { ...zeroAngles(), xy: Math.PI / 2, xw: Math.PI / 2 });
  near(ordered.x, -4); near(ordered.y, 1); near(ordered.z, 3); near(ordered.w, -2);
});

test("W perspective scales depth correctly without mutating source geometry", () => {
  const g = createTesseractGeometry();
  const source = JSON.stringify(g);
  const nearPoint = project4DVertex({ x: 1, y: 0, z: 0, w: 1 }, 4);
  const farPoint = project4DVertex({ x: 1, y: 0, z: 0, w: -1 }, 4);
  near(nearPoint.x / farPoint.x, 5 / 3);
  const angles = Object.fromEntries(rotationPlanes4D.map((plane, i) => [plane, i * 0.4]));
  for (const distance of [3, 4, 8]) {
    const projected = project4DGeometry(g, angles, distance);
    assert(projected.vertices.every((v) => Object.values(v).every(Number.isFinite)), "Non-finite projection");
    assert(projected.edges === g.edges && projected.faces === g.faces, "Topology changed");
    assert(Math.max(...projected.vertices.map((v) => Math.hypot(v.x, v.y, v.z))) < 1.75, "Unsafe render bounds");
  }
  assert(JSON.stringify(g) === source, "Source geometry mutated");
  let rejected = false;
  try { project4DGeometry(g, angles, 2); } catch (error) { rejected = error instanceof RangeError; }
  assert(rejected, "Unsafe projection distance was accepted");
});

test("4D transforms reject non-finite inputs, near-plane crossings and invalid scale", () => {
  function rejects(run, type) {
    let error = null;
    try { run(); } catch (caught) { error = caught; }
    assert(error instanceof type, `Expected ${type.name}`);
  }
  for (const axis of ["x", "y", "z", "w"]) {
    for (const value of [NaN, Infinity, undefined]) {
      const point = { x: 1, y: 1, z: 1, w: 1, [axis]: value };
      rejects(() => rotate4DVertex(point, zeroAngles()), TypeError);
      rejects(() => project4DVertex(point, 4), TypeError);
      rejects(() => project4DGeometry({ vertices: [point] }, zeroAngles(), 4), TypeError);
    }
  }
  rejects(() => project4DVertex({ x: 0, y: 0, z: 0, w: 4 }, 4), RangeError);
  rejects(() => project4DGeometry(createTesseractGeometry(), zeroAngles(), 2 + 1e-8), RangeError);
  rejects(() => project4DGeometry({ ...createTesseractGeometry(), displayScale: NaN }, zeroAngles(), 4), RangeError);
  const geometry = { ...createTesseractGeometry(), surfaceTree: { stale: true } };
  const projected = project4DGeometry(geometry, zeroAngles(), 4);
  assert(!("surfaceTree" in projected) && geometry.surfaceTree.stale, "Stale surface partition survived projection");
});

test("Surface BSP splits intersections and conserves polygon area", () => {
  const geometry = {
    vertices: [
      { x: -1, y: -1, z: 0 }, { x: 1, y: -1, z: 0 }, { x: 0, y: 1, z: 0 },
      { x: -1, y: -0.5, z: -0.5 }, { x: 1, y: -0.5, z: 0.5 }, { x: 0, y: 1, z: 0 }
    ],
    faces: [[0, 1, 2], [3, 4, 5]]
  };
  const tree = buildSurfaceTree(geometry);
  const polygons = orderSurfacePolygons(tree, { x: 0, y: 0, z: 5 });
  assert(polygons.length > 2, "Intersecting polygons were not split");
  function area(points) {
    let sum = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[0], b = points[i], c = points[i + 1];
      sum += Math.hypot(
        (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y),
        (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z),
        (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      ) / 2;
    }
    return sum;
  }
  geometry.faces.forEach((face, index) => near(
    polygons.filter((p) => p.index === index).reduce((sum, p) => sum + area(p.points), 0),
    area(face.map((v) => geometry.vertices[v]))
  ));
  const reverse = orderSurfacePolygons(tree, { x: 0, y: 0, z: -5 });
  assert(polygons[0] !== reverse[0], "Ordering does not respond to the camera");
});

function checkSurfaceRayOrder(g, orthographic = false) {
  const tree = buildSurfaceTree(g);
  const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  function rayHit(camera, direction, a, b, c) {
    const ab = subtract(b, a), ac = subtract(c, a);
    const h = cross(direction, ac), determinant = dot(ab, h);
    if (Math.abs(determinant) < 1e-10) return null;
    const s = subtract(camera, a), u = dot(s, h) / determinant;
    if (u < -1e-8 || u > 1 + 1e-8) return null;
    const q = cross(s, ab), v = dot(direction, q) / determinant;
    if (v < -1e-8 || u + v > 1 + 1e-8) return null;
    const t = dot(ac, q) / determinant;
    return t > 0 ? t : null;
  }
  let multiLayerRays = 0;
  const cameras = [{ x: 0, y: 0, z: 5 }, { x: 5, y: 0, z: 0 }, { x: 0, y: -5, z: 0 }];
  if (orthographic) cameras.push({ x: 3, y: 4, z: 5 });
  for (const camera of cameras) {
    const polygons = orderSurfacePolygons(tree, camera, orthographic);
    const length = Math.hypot(camera.x, camera.y, camera.z);
    const view = { x: camera.x / length, y: camera.y / length, z: camera.z / length };
    const helper = Math.abs(view.z) > 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
    const rightVector = cross(helper, view);
    const rightLength = Math.hypot(rightVector.x, rightVector.y, rightVector.z);
    const right = { x: rightVector.x / rightLength, y: rightVector.y / rightLength, z: rightVector.z / rightLength };
    const up = cross(view, right);
    for (let x = -1; x <= 1; x += 0.13) {
      for (let y = -1; y <= 1; y += 0.17) {
        const origin = orthographic ? {
          x: camera.x + x * right.x + y * up.x,
          y: camera.y + x * right.y + y * up.y,
          z: camera.z + x * right.z + y * up.z
        } : camera;
        const direction = orthographic ? { x: -view.x, y: -view.y, z: -view.z }
          : subtract({ x, y, z: 0.07 }, camera);
        let previous = Infinity;
        let hits = 0;
        for (const polygon of polygons) {
          let hit = null;
          for (let i = 1; i < polygon.points.length - 1; i++) {
            const t = rayHit(origin, direction, polygon.points[0], polygon.points[i], polygon.points[i + 1]);
            if (t !== null) hit = t;
          }
          if (hit !== null) {
            assert(hit <= previous + 1e-7, "Intersecting fragments drawn out of order");
            previous = hit;
            hits++;
          }
        }
        if (hits >= 4) multiLayerRays++;
      }
    }
  }
  return multiLayerRays;
}

test("Klein surface fragments composite far-to-near along intersecting view rays", () => {
  assert(checkSurfaceRayOrder(createKleinBottleGeometry(24, 12)) > 0,
    "Test rays did not cross the intersecting region");
});

test("Projected tesseract faces have correct intersection order at multiple 4D angles", () => {
  for (const angles of [zeroAngles(), { xy: 0.3, xz: -0.5, xw: 1.1, yz: 0.8, yw: -1.7, zw: 2.2 }]) {
    const geometry = project4DGeometry(createTesseractGeometry(), angles, 4);
    assert(checkSurfaceRayOrder(geometry) > 0, "No overlapping tesseract faces tested");
  }
});

test("Orthographic rays correctly order intersecting Klein and tesseract surfaces", () => {
  const klein = createKleinBottleGeometry(24, 12);
  assert(checkSurfaceRayOrder(klein, true) > 0, "No overlapping Klein faces tested");
  for (const angles of [zeroAngles(), { xy: 0.3, xz: -0.5, xw: 1.1, yz: 0.8, yw: -1.7, zw: 2.2 }]) {
    const geometry = project4DGeometry(createTesseractGeometry(), angles, 4);
    assert(checkSurfaceRayOrder(geometry, true) > 0, "No overlapping tesseract faces tested");
  }
});

document.getElementById("results").textContent = results.join("\n") + `\n\n${results.length - failures}/${results.length} passed`;
document.documentElement.dataset.testStatus = failures ? "failed" : "passed";
