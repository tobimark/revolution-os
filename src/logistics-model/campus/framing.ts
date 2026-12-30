import * as THREE from 'three';
import { SITE } from './layout';

export type Presentation = 'home' | 'follow';
const yardCenter = (SITE.front + SITE.rear) / 2;

/** Reserve the visible part of the full-screen canvas for the model. */
export function presentationCenter(width: number, presentation?: Presentation) {
  if (!presentation) return { x: .5, y: .5 };
  if (width <= 900) return { x: .5, y: presentation === 'home' ? .45 : .38 };
  // The compact card remains docked to the left on 901–1150 px tablets.
  const cardRight = width <= 1150 ? 292 : 26 + THREE.MathUtils.clamp(width * .226, 298, 348);
  const x = Math.max(.6, .5 + (cardRight - 70) / (2 * width));
  return { x, y: presentation === 'home' ? .545 : .46 };
}

/** A perspective view places the near corner of the forecourt much closer to the
 * bottom than the far side is to the top. Fit their *projected* bounds, then shift
 * the principal point without changing FOV, distorting the model or cropping it. */
export function campusFraming(direction: THREE.Vector3, tanV: number, width: number, height: number, presentation?: Presentation) {
  const center = new THREE.Vector3(0, 5, yardCenter);
  const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const tanH = tanV * width / height;
  const points = [];
  for (const x of [SITE.left, SITE.right]) for (const y of [0, 12]) for (const z of [SITE.rear, SITE.front]) {
    const p = new THREE.Vector3(x, y, z).sub(center);
    points.push({ x: p.dot(right) / tanH, y: -p.dot(up) / tanV, depth: p.dot(direction) });
  }
  const position = presentationCenter(width, presentation);
  const availableWidth = position.x > .5 ? Math.min(.71, 2 * (1 - position.x - 82 / width)) : .89;
  const availableHeight = presentation && width <= 900 ? .5 : .72;
  let near = Math.max(...points.map(p => p.depth));
  let far = near + Math.max(...points.map(p => Math.max(Math.abs(p.x) / availableWidth, Math.abs(p.y) / availableHeight)));
  let offsetX = 0, offsetY = 0;
  for (let i = 0; i < 18; i++) {
    const distance = (near + far) / 2;
    const xs = points.map(p => .5 * p.x / (distance - p.depth));
    const ys = points.map(p => .5 * p.y / (distance - p.depth));
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    if (right - left > availableWidth || bottom - top > availableHeight) {
      near = distance;
    } else {
      far = distance;
      offsetX = (left + right) / 2 + .5 - position.x;
      offsetY = (top + bottom) / 2 + .5 - position.y;
    }
  }
  return { center, distance: far, offsetX, offsetY };
}
