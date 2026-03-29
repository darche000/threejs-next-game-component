import * as THREE from 'three';

/**
 * A literal half-square prism:
 * take a square, split it diagonally into two equal triangles, extrude one triangle.
 * The profile lies on the XY plane and extrudes along Z.
 */
export function createWedgeGeometry() {
  const vertices = new Float32Array([
    // front triangle (z = -0.5)
    -0.5, -0.5, -0.5,
     0.5, -0.5, -0.5,
     0.5,  0.5, -0.5,

    // back triangle (z = 0.5)
    -0.5, -0.5, 0.5,
     0.5, -0.5, 0.5,
     0.5,  0.5, 0.5
  ]);

  const indices = [
    // front
    0, 1, 2,
    // back
    5, 4, 3,
    // bottom rectangle
    0, 4, 1,
    0, 3, 4,
    // diagonal rectangle
    1, 5, 2,
    1, 4, 5,
    // left rectangle
    0, 2, 3,
    2, 5, 3
  ];

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
