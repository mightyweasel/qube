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
