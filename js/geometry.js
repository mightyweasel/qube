"use strict";

function defineCubeGeometry() {
  return {
    vertices: [
      { x: -1, y: -1, z: -1 }, { x: 1, y: -1, z: -1 },
      { x: 1, y: 1, z: -1 }, { x: -1, y: 1, z: -1 },
      { x: -1, y: -1, z: 1 }, { x: 1, y: -1, z: 1 },
      { x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ],
    // Faces support surface picking and optional translucent fills.
    faces: [
      [0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4],
      [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]
    ]
  };
}

function definePyramidGeometry() {
  return {
    vertices: [
      { x: -1, y: 1, z: -1 }, { x: 1, y: 1, z: -1 },
      { x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 },
      { x: 0, y: -1, z: 0 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 4], [2, 4], [3, 4]],
    faces: [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]
  };
}

function createSphereGeometry(latitudeSegments, longitudeSegments) {
  const vertices = [{ x: 0, y: -1.25, z: 0 }];
  const edges = [];
  const faces = [];

  for (let latitude = 1; latitude < latitudeSegments; latitude++) {
    const polar = Math.PI * latitude / latitudeSegments;
    for (let longitude = 0; longitude < longitudeSegments; longitude++) {
      const azimuth = 2 * Math.PI * longitude / longitudeSegments;
      vertices.push({
        x: 1.25 * Math.sin(polar) * Math.cos(azimuth),
        y: -1.25 * Math.cos(polar),
        z: 1.25 * Math.sin(polar) * Math.sin(azimuth)
      });
    }
  }

  const bottomPole = vertices.length;
  vertices.push({ x: 0, y: 1.25, z: 0 });
  for (let latitude = 0; latitude < latitudeSegments - 1; latitude++) {
    for (let longitude = 0; longitude < longitudeSegments; longitude++) {
      const index = 1 + latitude * longitudeSegments + longitude;
      const next = 1 + latitude * longitudeSegments + (longitude + 1) % longitudeSegments;
      edges.push([index, next]);
      if (latitude === 0) {
        edges.push([0, index]);
        faces.push([0, index, next]);
      }
      if (latitude < latitudeSegments - 2) {
        edges.push([index, index + longitudeSegments]);
        faces.push([index, next, next + longitudeSegments, index + longitudeSegments]);
      } else {
        edges.push([index, bottomPole]);
        faces.push([index, next, bottomPole]);
      }
    }
  }
  return { vertices, edges, faces };
}

function createCylinderGeometry(segments) {
  const vertices = [];
  const edges = [];
  const faces = [];
  for (const y of [-1, 1]) {
    for (let segment = 0; segment < segments; segment++) {
      const angle = 2 * Math.PI * segment / segments;
      vertices.push({ x: Math.cos(angle), y, z: Math.sin(angle) });
    }
  }
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    edges.push([segment, next], [segment + segments, next + segments], [segment, segment + segments]);
    faces.push([segment, next, next + segments, segment + segments]);
  }
  faces.push(
    Array.from({ length: segments }, (_, index) => index),
    Array.from({ length: segments }, (_, index) => index + segments)
  );
  return { vertices, edges, faces };
}

function createTorusGeometry(ringSegments, tubeSegments) {
  const vertices = [];
  const edges = [];
  const faces = [];
  const majorRadius = 0.95;
  const tubeRadius = 0.35;

  for (let ring = 0; ring < ringSegments; ring++) {
    const ringAngle = 2 * Math.PI * ring / ringSegments;
    for (let tube = 0; tube < tubeSegments; tube++) {
      const tubeAngle = 2 * Math.PI * tube / tubeSegments;
      const radius = majorRadius + tubeRadius * Math.cos(tubeAngle);
      vertices.push({
        x: radius * Math.cos(ringAngle),
        y: radius * Math.sin(ringAngle),
        z: tubeRadius * Math.sin(tubeAngle)
      });

      // Wrap both circles to close the mesh without duplicate seam vertices.
      const index = ring * tubeSegments + tube;
      const nextTube = ring * tubeSegments + (tube + 1) % tubeSegments;
      const nextRing = ((ring + 1) % ringSegments) * tubeSegments + tube;
      const nextBoth = ((ring + 1) % ringSegments) * tubeSegments + (tube + 1) % tubeSegments;
      edges.push([index, nextTube], [index, nextRing]);
      faces.push([index, nextTube, nextBoth, nextRing]);
    }
  }
  return { vertices, edges, faces };
}

function createMaxillaryMolarGeometry() {
  const vertices = [];
  const faces = [];
  const segments = 24;
  const sectorSegments = segments / 3;
  const startAngle = -7 * Math.PI / 6;

  function addVertex(x, y, z) {
    vertices.push({ x, y, z });
    return vertices.length - 1;
  }

  function crownPoint(angle, scale, y) {
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    return addVertex(
      scale * Math.sign(cosine) * Math.pow(Math.abs(cosine), 0.8),
      y,
      0.9 * scale * Math.sign(sine) * Math.pow(Math.abs(sine), 0.8)
    );
  }

  const crown = [
    { y: 0.28, scale: 0.70 },
    { y: 0.05, scale: 0.83 },
    { y: -0.32, scale: 0.96 },
    { y: -0.62, scale: 0.95 }
  ].map(({ y, scale }, level) => Array.from({ length: segments }, (_, index) => {
    const angle = startAngle + 2 * Math.PI * index / segments;
    const cusps = (1 - Math.cos(4 * angle)) / 2;
    return crownPoint(angle, scale, y - (level === 3 ? 0.10 * cusps : 0));
  }));

  for (let level = 0; level < crown.length - 1; level++) {
    for (let index = 0; index < segments; index++) {
      const next = (index + 1) % segments;
      faces.push([crown[level][index], crown[level][next], crown[level + 1][next], crown[level + 1][index]]);
    }
  }

  // Four raised cusps surround a lower central chewing surface.
  let outer = crown[crown.length - 1];
  for (const [scale, height] of [[0.68, 0.24], [0.34, 0.09]]) {
    const inner = Array.from({ length: segments }, (_, index) => {
      const angle = startAngle + 2 * Math.PI * index / segments;
      const cusps = (1 - Math.cos(4 * angle)) / 2;
      return crownPoint(angle, scale, -0.59 - height * cusps);
    });
    for (let index = 0; index < segments; index++) {
      const next = (index + 1) % segments;
      faces.push([outer[index], outer[next], inner[next], inner[index]]);
    }
    outer = inner;
  }
  const topCenter = addVertex(0, -0.57, 0);
  for (let index = 0; index < segments; index++) {
    faces.push([outer[index], outer[(index + 1) % segments], topCenter]);
  }

  // Three adjoining sectors share the neck; each tapers into a separate root.
  const junction = addVertex(0, 0.28, 0);
  const rootLevels = [
    { y: 0.38, center: 0.43, radius: 0.34, blend: 0.58 },
    { y: 0.62, center: 0.48, radius: 0.30, blend: 1 },
    { y: 0.91, center: 0.54, radius: 0.23, blend: 1 },
    { y: 1.18, center: 0.60, radius: 0.15, blend: 1 },
    { y: 1.35, center: 0.64, radius: 0.07, blend: 1 }
  ];
  for (let root = 0; root < 3; root++) {
    const angle = startAngle + (root + 0.5) * 2 * Math.PI / 3;
    const length = [0.98, 0.88, 1.08][root];
    const width = [1, 0.92, 1.12][root];
    const boundary = [junction];
    for (let offset = 0; offset <= sectorSegments; offset++) {
      boundary.push(crown[0][(root * sectorSegments + offset) % segments]);
    }
    let previous = boundary;
    for (const level of rootLevels) {
      const ring = boundary.map((vertexIndex, index) => {
        const theta = angle + 2 * Math.PI * (index / boundary.length - 0.5);
        const base = vertices[vertexIndex];
        const x = level.center * Math.cos(angle) + width * level.radius * Math.cos(theta);
        const z = 0.9 * (level.center * Math.sin(angle) + width * level.radius * Math.sin(theta));
        return addVertex(base.x * (1 - level.blend) + x * level.blend, 0.28 + (level.y - 0.28) * length,
          base.z * (1 - level.blend) + z * level.blend);
      });
      for (let index = 0; index < ring.length; index++) {
        const next = (index + 1) % ring.length;
        faces.push([previous[next], previous[index], ring[index], ring[next]]);
      }
      previous = ring;
    }
    const tip = addVertex(0.68 * Math.cos(angle), 0.28 + 1.17 * length, 0.9 * 0.68 * Math.sin(angle));
    for (let index = 0; index < previous.length; index++) {
      faces.push([previous[(index + 1) % previous.length], previous[index], tip]);
    }
  }

  const edges = [];
  const seen = new Set();
  for (const face of faces) {
    face.forEach((start, index) => {
      const end = face[(index + 1) % face.length];
      const key = start < end ? `${start},${end}` : `${end},${start}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([start, end]);
      }
    });
  }
  return { vertices, edges, faces };
}

function kleinBottlePoint(u, v) {
  const cosine = Math.cos(u / 2);
  const sine = Math.sin(u / 2);
  const first = Math.sin(v);
  const second = Math.sin(2 * v);
  // A rotated figure-eight cross-section; radius > sqrt(2) keeps the immersion regular.
  const radius = 2 + cosine * first - sine * second;
  return {
    x: radius * Math.cos(u),
    y: radius * Math.sin(u),
    z: sine * first + cosine * second
  };
}

function createKleinBottleGeometry(longitudinalSegments = 32, radialSegments = 12) {
  if (!Number.isInteger(longitudinalSegments) || longitudinalSegments < 8 ||
      !Number.isInteger(radialSegments) || radialSegments < 8) {
    throw new RangeError("Klein bottle resolution requires at least 8 segments in each direction.");
  }
  const vertices = [];
  const edges = [];
  const faces = [];
  for (let ring = 0; ring < longitudinalSegments; ring++) {
    const u = 2 * Math.PI * ring / longitudinalSegments;
    for (let segment = 0; segment < radialSegments; segment++) {
      const v = 2 * Math.PI * segment / radialSegments;
      vertices.push(kleinBottlePoint(u, v));

      const index = ring * radialSegments + segment;
      const next = ring * radialSegments + (segment + 1) % radialSegments;
      // F(2*pi, v) = F(0, -v): reverse the radial parameter at the seam.
      const nextRingIndex = (offset) => ring + 1 < longitudinalSegments
        ? (ring + 1) * radialSegments + offset % radialSegments
        : (radialSegments - offset) % radialSegments;
      const across = nextRingIndex(segment);
      const diagonal = nextRingIndex(segment + 1);
      edges.push([index, next], [index, across]);
      faces.push([index, next, diagonal, across]);
    }
  }

  const center = {};
  for (const axis of ["x", "y", "z"]) {
    const values = vertices.map((vertex) => vertex[axis]);
    center[axis] = (Math.min(...values) + Math.max(...values)) / 2;
  }
  const radius = Math.max(...vertices.map((vertex) =>
    Math.hypot(vertex.x - center.x, vertex.y - center.y, vertex.z - center.z)));
  for (const vertex of vertices) {
    for (const axis of ["x", "y", "z"]) vertex[axis] = (vertex[axis] - center[axis]) * 1.45 / radius;
  }
  return { vertices, edges, faces, surfaceOrdering: "bsp" };
}

function createTesseractGeometry() {
  const axes = ["x", "y", "z", "w"];
  const vertices = Array.from({ length: 16 }, (_, index) =>
    Object.fromEntries(axes.map((axis, bit) => [axis, index & (1 << bit) ? 1 : -1])));
  const edges = [];
  const faces = [];
  const cells = [];

  for (let index = 0; index < vertices.length; index++) {
    for (let axis = 0; axis < 4; axis++) {
      if (!(index & (1 << axis))) edges.push([index, index | (1 << axis)]);
    }
  }
  // Each pair of varying axes defines four squares, one for each fixed-axis assignment.
  for (let first = 0; first < 4; first++) {
    for (let second = first + 1; second < 4; second++) {
      const a = 1 << first;
      const b = 1 << second;
      for (let index = 0; index < vertices.length; index++) {
        if (!(index & a) && !(index & b)) faces.push([index, index | a, index | a | b, index | b]);
      }
    }
  }
  // Fix one coordinate at either sign to obtain each of the eight boundary cubes.
  for (let fixedAxis = 0; fixedAxis < 4; fixedAxis++) {
    for (let sign = 0; sign < 2; sign++) {
      cells.push(vertices.map((_, index) => index).filter((index) =>
        Boolean(index & (1 << fixedAxis)) === Boolean(sign)));
    }
  }
  return { dimensions: 4, displayScale: 0.65, surfaceOrdering: "bsp", vertices, edges, faces, cells };
}
