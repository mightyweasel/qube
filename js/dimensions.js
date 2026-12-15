"use strict";

const rotationPlanes4D = ["xy", "xz", "xw", "yz", "yw", "zw"];
const projectionNearDistance4D = 1e-6;

function validate4DVertex(vertex) {
  if (!vertex || !["x", "y", "z", "w"].every((axis) => Number.isFinite(vertex[axis]))) {
    throw new TypeError("All four vertex coordinates must be finite numbers.");
  }
}

function rotate4DVertex(vertex, angles) {
  validate4DVertex(vertex);
  const result = { ...vertex };
  for (const plane of rotationPlanes4D) {
    const [first, second] = plane;
    const angle = angles[plane];
    if (!Number.isFinite(angle)) throw new TypeError(`Invalid ${plane.toUpperCase()} rotation angle.`);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const a = result[first];
    const b = result[second];
    // A plane rotation is a 2D orthogonal matrix; the other two coordinates stay fixed.
    result[first] = a * cosine - b * sine;
    result[second] = a * sine + b * cosine;
  }
  return result;
}

function project4DVertex(vertex, distance) {
  validate4DVertex(vertex);
  if (!Number.isFinite(distance) || distance <= 0 || distance - vertex.w <= projectionNearDistance4D) {
    throw new RangeError("4D projection distance must remain in front of the vertex.");
  }
  const scale = distance / (distance - vertex.w);
  return { x: vertex.x * scale, y: vertex.y * scale, z: vertex.z * scale };
}

function project4DGeometry(geometry, angles, distance) {
  const radius = geometry.vertices.reduce((maximum, vertex) => {
    validate4DVertex(vertex);
    return Math.max(maximum, Math.hypot(vertex.x, vertex.y, vertex.z, vertex.w));
  }, 0);
  if (!Number.isFinite(distance) || distance - radius <= projectionNearDistance4D) {
    throw new RangeError("4D projection distance must exceed the geometry's 4D bounding radius by the near-plane margin.");
  }
  const scale = geometry.displayScale === undefined ? 1 : geometry.displayScale;
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RangeError("The geometry display scale must be finite and positive.");
  }
  const projected = {
    ...geometry,
    dimensions: 3,
    vertices: geometry.vertices.map((vertex) => {
      const point = project4DVertex(rotate4DVertex(vertex, angles), distance);
      return { x: point.x * scale, y: point.y * scale, z: point.z * scale };
    })
  };
  // Surface partitions must be rebuilt from the current projected XYZ coordinates.
  delete projected.surfaceTree;
  return projected;
}
