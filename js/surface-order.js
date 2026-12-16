"use strict";

function buildSurfaceTree(geometry) {
  const epsilon = 1e-7;
  // Parametric quads can be non-planar; match the picking pipeline's triangle fan.
  const polygons = geometry.faces.flatMap((face, index) =>
    Array.from({ length: face.length - 2 }, (_, corner) => ({
      points: [face[0], face[corner + 1], face[corner + 2]].map((vertex) => geometry.vertices[vertex]),
      index
    })));

  function polygonNormal(points) {
    const normal = { x: 0, y: 0, z: 0 };
    points.forEach((point, index) => {
      const next = points[(index + 1) % points.length];
      normal.x += (point.y - next.y) * (point.z + next.z);
      normal.y += (point.z - next.z) * (point.x + next.x);
      normal.z += (point.x - next.x) * (point.y + next.y);
    });
    return normal;
  }

  function build(polygons) {
    // Clipping can leave zero-area slivers, which have no visible contribution.
    polygons = polygons.filter(({ points }) => {
      const normal = polygonNormal(points);
      return Math.hypot(normal.x, normal.y, normal.z) > 1e-12;
    });
    if (polygons.length === 0) return null;
    const points = polygons[Math.floor(polygons.length / 2)].points;
    const a = points[0];
    const normal = polygonNormal(points);
    const length = Math.hypot(normal.x, normal.y, normal.z);
    for (const axis of ["x", "y", "z"]) normal[axis] /= length;
    const offset = normal.x * a.x + normal.y * a.y + normal.z * a.z;
    const distance = (point) => normal.x * point.x + normal.y * point.y + normal.z * point.z - offset;
    const node = { normal, offset, polygons: [], front: null, back: null };
    const front = [];
    const back = [];

    for (const polygon of polygons) {
      const distances = polygon.points.map(distance);
      const hasFront = distances.some((value) => value > epsilon);
      const hasBack = distances.some((value) => value < -epsilon);
      if (!hasFront && !hasBack) {
        node.polygons.push(polygon);
      } else if (!hasBack) {
        front.push(polygon);
      } else if (!hasFront) {
        back.push(polygon);
      } else {
        // Split intersecting polygons so each fragment has an unambiguous depth order.
        const frontPoints = [];
        const backPoints = [];
        polygon.points.forEach((point, index) => {
          const next = (index + 1) % polygon.points.length;
          const d = distances[index];
          const e = distances[next];
          if (d >= -epsilon) frontPoints.push(point);
          if (d <= epsilon) backPoints.push(point);
          if ((d > epsilon && e < -epsilon) || (d < -epsilon && e > epsilon)) {
            const t = d / (d - e);
            const end = polygon.points[next];
            const intersection = {
              x: point.x + t * (end.x - point.x),
              y: point.y + t * (end.y - point.y),
              z: point.z + t * (end.z - point.z)
            };
            frontPoints.push(intersection);
            backPoints.push(intersection);
          }
        });
        front.push({ points: frontPoints, index: polygon.index });
        back.push({ points: backPoints, index: polygon.index });
      }
    }
    node.front = build(front);
    node.back = build(back);
    return node;
  }

  return build(polygons);
}

function orderSurfacePolygons(tree, camera, orthographic = false) {
  const polygons = [];
  function visit(node) {
    if (node === null) return;
    // Orthographic rays are parallel, so only the direction toward the viewer matters.
    const distance = node.normal.x * camera.x + node.normal.y * camera.y + node.normal.z * camera.z -
      (orthographic ? 0 : node.offset);
    visit(distance >= 0 ? node.back : node.front);
    polygons.push(...node.polygons);
    visit(distance >= 0 ? node.front : node.back);
  }
  visit(tree);
  return polygons;
}
