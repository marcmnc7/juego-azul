import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Surf, setSurface } from '../core/surfaces';

// Las sillas de madera de las terrazas: su color caía en marès y salían con dibujo de sillares
setSurface(0xd2a15b, Surf.Wood);
import { buildSurroundings, collidersBox } from './surround';
import { POT_CORE, G, Merger, makeCrowd, crowdPose, newCrowdPose, PersonLook, type CrowdLike } from '../entities/models';
import { Sky, Sun, toon, glowTexture } from '../core/gfx';
import { FerreriesHD, CHURCH_STEP_Z } from './hd/ferreriesHD';
import type { Circle } from '../core/walker';
import { WALK_SPEED, type Behave } from '../entities/crowdRig';
import { menorcaFlagTexture, senyeraTexture, bannerTexture, streetSignTexture, letteringTexture, mergedPlanes } from './deco';

// Ferreries en fiestas, a las 11 de la mañana del 25 de agosto (jaleo d’ases en el Pla de l’Església): calle mayor de este a oeste, plaza con la iglesia al norte,
// casas encaladas con persianas verdes, macetas, farolillos, banderines y bares llenos.

export interface Box2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Muro bajo, piscina, seto…: nadie lo atraviesa, pero la cámara pasa por encima sin acercarse. */
  low?: boolean;
  /** Redondo: un cilindro inscrito en la caja (la verja del obelisco), para rodearlo pegado a él. */
  round?: boolean;
}

export interface Crowd {
  people: CrowdLike;
  base: { x: number; z: number; ry: number; phase: number; speed: number; walk?: Walk; turnT?: number; circ?: Circle }[];
  /** Bailarines de los bares: se mueven más (cadera y brazos), siempre con los pies en el suelo. */
  dance?: boolean;
  /** Chicas (para que, al hablarles, digan un nombre de chica). */
  female?: boolean;
}

/** Paseo de ida y vuelta por un tramo de calle (a lo largo de x en la calle, de z en la plaza). */
interface Walk {
  ax: 'x' | 'z';
  a0: number;
  a1: number;
  dir: 1 | -1;
}

/** Sitio de un balcón donde colgar una bandera. */
interface Hang {
  x: number;
  y: number;
  z: number;
  facing: 1 | -1;
}

/** Carteles del pueblo, para reutilizar las calles en otras fiestas (Sant Joan en Ciutadella). */
export interface TownDressing {
  banner?: [string[], string];
  signs?: [string, string];
  bars?: [string, string, string, string];
}

export interface FerreriesWorld {
  group: THREE.Group;
  colliders: Box2[];
  bounds: Box2;
  spawn: THREE.Vector3;
  pomadaSpots: THREE.Vector3[];
  tofolPos: THREE.Vector3;
  /** Sillas de las terrazas: dónde sentarse y hacia dónde mirar (hacia la mesa). */
  chairs: { x: number; z: number; ry: number }[];
  marcPos: THREE.Vector3;
  plazaCenter: THREE.Vector3;
  crowds: Crowd[];
  /** Gente del público como obstáculos redondos. */
  people: Circle[];
  lights: THREE.Points;
  /** Luces de colores de los bares (parpadean con la música). */
  partyLights: THREE.Points;
  /** Delante de cada barra: de ahí salen las notas musicales. */
  bars: THREE.Vector3[];
  fabioleraPos: THREE.Vector3;
  sky: Sky;
  sun: Sun;
}

// Prisma unitario para tejados a dos aguas: cumbrera a lo largo de X, base en y=0, altura 1.
export const ROOF_GEO = (() => {
  const sh = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(-0.5, 0, 0);
  return g;
})();

const WHITE = [0xfbf7ee, 0xf6f0e3, 0xfdfaf3, 0xf3ead8];
const SHUTTERS = [0x2f6b46, 0x2f6b46, 0x3a7d55, 0x2b5f8a];
const ROOF = 0xc0653d;
const MARES = 0xd8c39a; // piedra de marès de las esquinas
const FLOWERS = [0xe0245e, 0xff5a7a, 0xd7263d, 0xf28f3b];

/**
 * Arco de los soportales: el macizo de encima de un hueco de ancho 2r, con el medio punto recortado; de `h` de
 * alto sobre el arranque y `depth` de fondo (hacia +x desde x=0), centrado en z.
 */
function archGeo(r: number, h: number, depth: number) {
  const sh = new THREE.Shape();
  sh.moveTo(-r, 0);
  sh.lineTo(-r, h);
  sh.lineTo(r, h);
  sh.lineTo(r, 0);
  sh.absarc(0, 0, r * 0.98, 0, Math.PI, false);
  sh.lineTo(-r, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 16 });
  // la forma está en el plano (z, y) del mundo y el fondo va hacia +x
  g.rotateY(Math.PI / 2);
  return g;
}

export function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function groundTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9d8a6c';
  ctx.fillRect(0, 0, S, S);
  const r = rand(7);
  const cell = 64;
  for (let y = 0; y < S; y += cell / 2) {
    const off = (y / (cell / 2)) % 2 ? cell / 2 : 0;
    for (let x = -cell; x < S + cell; x += cell) {
      const v = 190 + Math.floor(r() * 35);
      const w = cell - 6 - r() * 4;
      const h = cell / 2 - 5 - r() * 3;
      const px = x + off + 3;
      const py = y + 3;
      ctx.fillStyle = `rgb(${v},${v - 12},${v - 34})`;
      ctx.beginPath();
      ctx.roundRect(px, py, w, h, 7);
      ctx.fill();
      // brillo superior
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 2, w - 8, h * 0.35, 5);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(26, 26);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Lamp {
  p: THREE.Vector3;
}

/** Casa menorquina: blanca, esquinas de marès, persianas, balcón con macetas, tejado de teja. */
function house(m: Merger, cx: number, cz: number, w: number, d: number, floors: number, facing: 1 | -1, r: () => number, colliders: Box2[], lamps: Lamp[], hangs: Hang[]) {
  const h = floors * 3 + 0.4;
  const wall = WHITE[Math.floor(r() * WHITE.length)];
  const shutter = SHUTTERS[Math.floor(r() * SHUTTERS.length)];
  m.add(G.box, wall, cx, h / 2, cz, 0, 0, 0, w, h, d);
  // Esquinas de piedra y alero
  for (const sx of [-1, 1]) m.add(G.box, MARES, cx + sx * (w / 2 - 0.2), h / 2, cz + facing * (d / 2 - 0.15), 0, 0, 0, 0.42, h, 0.34);
  m.add(G.box, 0xe9dcc2, cx, h - 0.1, cz + facing * (d / 2 + 0.05), 0, 0, 0, w + 0.1, 0.2, 0.25);
  m.add(ROOF_GEO, ROOF, cx, h, cz, 0, 0, 0, w + 0.3, 1.5, d + 0.5);
  m.add(G.box, 0xd8cbb2, cx, 0.35, cz + facing * (d / 2 + 0.01), 0, 0, 0, w, 0.7, 0.04); // zócalo
  const fz = cz + facing * (d / 2 + 0.06);
  const cols = Math.max(1, Math.floor(w / 2.4));
  const balconyFloor = floors > 1 && r() < 0.7 ? 1 : -1;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < cols; i++) {
      const x = cx - w / 2 + (w / cols) * (i + 0.5);
      const y = f * 3 + 1.6;
      if (f === 0 && i === Math.floor(cols / 2)) {
        // Puerta con marco de piedra y farol al lado
        m.add(G.box, MARES, x, 1.25, fz - facing * 0.02, 0, 0, 0, 1.5, 2.6, 0.1);
        m.add(G.box, [0x6b4428, 0x2f6b46, 0x5b3a8a][Math.floor(r() * 3)], x, 1.15, fz + facing * 0.02, 0, 0, 0, 1.1, 2.3, 0.1);
        m.add(G.sphere, 0xd9b45a, x + 0.35, 1.15, fz + facing * 0.08, 0, 0, 0, 0.08, 0.08, 0.08);
        if (r() < 0.6) {
          m.add(G.box, 0x222222, x + 1.0, 2.6, fz + facing * 0.15, 0, 0, 0, 0.06, 0.06, 0.3);
          m.add(G.box, 0x222222, x + 1.0, 2.45, fz + facing * 0.3, 0, 0, 0, 0.26, 0.36, 0.26);
          lamps.push({ p: new THREE.Vector3(x + 1.0, 2.45, fz + facing * 0.3) });
        }
      } else {
        m.add(G.box, 0xffffff, x, y, fz - facing * 0.02, 0, 0, 0, 1.38, 1.58, 0.08); // marco
        m.add(G.box, shutter, x - 0.31, y, fz + facing * 0.02, 0, 0, 0, 0.58, 1.42, 0.08);
        m.add(G.box, shutter, x + 0.31, y, fz + facing * 0.02, 0, 0, 0, 0.58, 1.42, 0.08);
        for (let k = -2; k <= 2; k++) m.add(G.box, darken(shutter), x + (k < 0 ? -0.31 : 0.31), y + k * 0.25, fz + facing * 0.07, 0, 0, 0, 0.5, 0.04, 0.02);
        if (f === balconyFloor) {
          m.add(G.box, 0xe9dcc2, x, y - 0.85, fz + facing * 0.4, 0, 0, 0, 1.8, 0.12, 0.8);
          for (let k = -4; k <= 4; k++) m.add(G.box, 0x222222, x + k * 0.2, y - 0.5, fz + facing * 0.78, 0, 0, 0, 0.03, 0.6, 0.03);
          m.add(G.box, 0x222222, x, y - 0.2, fz + facing * 0.78, 0, 0, 0, 1.8, 0.04, 0.04);
          hangs.push({ x, y: y - 0.2, z: fz + facing * 0.8, facing });
          for (let k = -1; k <= 1; k++) {
            m.add(G.cyl, 0xb5603b, x + k * 0.55, y - 0.65, fz + facing * 0.5, 0, 0, 0, 0.28, 0.28, 0.28);
            m.add(G.sphere, POT_CORE, x + k * 0.55, y - 0.38, fz + facing * 0.5, 0, 0, 0, 0.311, 0.222, 0.311); // (por dentro, macizo: que no se vea a través de las hojas)
            m.add(G.bush, 0x3e7a3a, x + k * 0.55, y - 0.38, fz + facing * 0.5, 0, k, 0, 0.42, 0.3, 0.42);
            m.add(G.sphere, FLOWERS[Math.floor(r() * 4)], x + k * 0.55, y - 0.28, fz + facing * 0.55, 0, 0, 0, 0.3, 0.18, 0.3);
          }
        } else {
          m.add(G.box, 0xffffff, x, y - 0.82, fz + facing * 0.08, 0, 0, 0, 1.5, 0.1, 0.28);
          if (r() < 0.35) {
            m.add(G.cyl, 0xb5603b, x, y - 0.65, fz + facing * 0.16, 0, 0, 0, 0.3, 0.26, 0.3);
            m.add(G.sphere, FLOWERS[Math.floor(r() * 4)], x, y - 0.42, fz + facing * 0.16, 0, 0, 0, 0.4, 0.28, 0.4);
          }
        }
      }
    }
  }
  // Chimenea menorquina encalada con su tejadillo, bajante de zinc y escalón de marès en la puerta
  if (r() < 0.55) {
    const chx = cx + (r() - 0.5) * (w - 1.6), chz = cz - facing * (d / 4);
    m.add(G.box, 0xf4efe4, chx, h + 1.1, chz, 0, 0, 0, 0.7, 2.2, 0.7);
    m.add(G.box, 0xe9dcc2, chx, h + 2.25, chz, 0, 0, 0, 0.85, 0.1, 0.85);
    m.add(ROOF_GEO, ROOF, chx, h + 2.3, chz, 0, 0, 0, 0.9, 0.35, 0.9);
  }
  m.add(G.cyl, 0x8a8e90, cx + w / 2 - 0.5, h / 2, fz + facing * 0.08, 0, 0, 0, 0.12, h, 0.12);
  // Lo que sobresale de la fachada a ras de suelo también choca (franja de `depth` metros delante de ella)
  const front = (x: number, half: number, depth: number) => colliders.push({ minX: x - half, maxX: x + half, minZ: Math.min(fz, fz + facing * depth), maxZ: Math.max(fz, fz + facing * depth) });
  const doorX = cx - w / 2 + (w / cols) * (Math.floor(cols / 2) + 0.5);
  m.add(G.box, MARES, doorX, 0.06, fz + facing * 0.3, 0, 0, 0, 1.7, 0.12, 0.5);
  // El escalón no se pisa: el suelo del pueblo es plano y quien se subía se quedaba con los pies hundidos en él
  front(doorX, 0.85, 0.55);
  if (r() < 0.25) {
    const bx = cx + (r() - 0.5) * (w - 2);
    for (let k = 0; k < 6; k++) m.add(G.sphere, k % 2 ? 0xd6338a : 0x3e7a3a, bx + (r() - 0.5) * 1.6, 1 + r() * 2.5, fz + facing * 0.2, 0, 0, 0, 0.9, 0.7, 0.4);
  }
  // Maceta grande junto a la puerta
  if (r() < 0.5) {
    const px = cx + (r() < 0.5 ? -1 : 1) * (w / 2 - 0.8);
    m.add(G.cyl, 0xb5603b, px, 0.3, fz + facing * 0.4, 0, 0, 0, 0.6, 0.6, 0.6);
    m.add(G.sphere, POT_CORE, px, 0.92, fz + facing * 0.4, 0, 0, 0, 0.703, 0.629, 0.703); // (por dentro, macizo: que no se vea a través de las hojas)
    m.add(G.bush, 0x3e7a3a, px, 0.92, fz + facing * 0.4, 0, 0, 0, 0.95, 0.85, 0.95);
    front(px, 0.45, 0.85);
  }
  colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
}

const darken = (c: number) => new THREE.Color(c).multiplyScalar(0.8).getHex();

/** Bar con su barra, toldo, altavoz y letrero. Se monta en su espacio (la barra mira a +z) y se gira `rot` alrededor de (x, z). */
function bar(m: Merger, x: number, z: number, rot: number, awning: number, colliders: Box2[], name: string, signs: THREE.Object3D[], hdb: FerreriesHD | null) {
  const c = Math.cos(rot), sn = Math.sin(rot);
  const wx = (lx: number, lz: number) => x + lx * c + lz * sn;
  const wz = (lx: number, lz: number) => z - lx * sn + lz * c;
  const qR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
  const eu = new THREE.Euler();
  const q = new THREE.Quaternion();
  const put = (geo: THREE.BufferGeometry, col: number, lx: number, ly: number, lz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    q.setFromEuler(eu.set(rx, ry, rz)).premultiply(qR);
    eu.setFromQuaternion(q, 'XYZ');
    m.add(geo, col, wx(lx, lz), ly, wz(lx, lz), eu.x, eu.y, eu.z, sx, sy, sz);
  };
  // caja del mundo que envuelve un rectángulo del espacio del bar
  const col = (x0: number, x1: number, z0: number, z1: number) => {
    const xs = [wx(x0, z0), wx(x1, z0), wx(x0, z1), wx(x1, z1)], zs = [wz(x0, z0), wz(x1, z0), wz(x0, z1), wz(x1, z1)];
    colliders.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
  };
  // Toldo a rayas con faldón ondulado
  for (let i = 0; i < 7; i++) {
    const cc = i % 2 ? 0xffffff : awning;
    put(G.box, cc, -3 + i + 0.5, 3.25, -0.3, 0.3, 0, 0, 1, 0.07, 2.4);
    put(G.cyl, cc, -3 + i + 0.5, 2.85, 0.85, Math.PI / 2, 0, 0, 1, 0.07, 0.5);
  }
  for (const sx of [-3, 3]) put(G.cyl, 0x444444, sx, 1.5, 0.85, 0, 0, 0, 0.08, 3, 0.08);
  // Barra
  if (hdb) hdb.bar(x, z, rot);
  else {
    put(G.rbox, 0x8a5a36, 0, 0.55, 0, 0, 0, 0, 4, 1.1, 0.8);
    put(G.box, 0xd9c7a5, 0, 1.13, 0, 0, 0, 0, 4.2, 0.06, 1);
  }
  col(-2, 3.05, -0.45, 0.45);
  // Postes del toldo
  for (const sx of [-3, 3]) col(sx - 0.12, sx + 0.12, 0.73, 0.97);
  if (!hdb) {
    for (let i = 0; i < 7; i++) put(G.cyl, [0x2f7d4a, 0x9fd3e8, 0xe9e2b8][i % 3], -1.6 + i * 0.52, 1.36, -0.25, 0, 0, 0, 0.11, 0.42, 0.11);
    for (let i = 0; i < 4; i++) put(G.cyl, 0xfff4b0, -1 + i * 0.6, 1.24, 0.2, 0, 0, 0, 0.12, 0.18, 0.12);
    put(G.cyl, 0x9fc9b0, 1.6, 1.45, 0.15, 0, 0, 0, 0.26, 0.6, 0.26);
    put(G.cyl, 0x9fc9b0, 1.6, 1.85, 0.15, 0, 0, 0, 0.1, 0.25, 0.1);
    put(G.smile, 0x9fc9b0, 1.75, 1.6, 0.15, 0, 0, Math.PI / 2, 0.22, 0.22, 0.3);
    put(G.box, 0xf4efe2, 1.6, 1.45, 0.29, 0, 0, 0, 0.18, 0.2, 0.01);
    put(G.cyl, 0x7a4a2a, 2.6, 0.5, 0, 0, 0, 0, 0.8, 1, 0.8);
  }
  // Altavoz para la música del bar
  put(G.box, 0x222228, -3.6, 0.7, 0, 0, 0, 0, 0.7, 1.4, 0.6);
  put(G.cyl, 0x555560, -3.6, 0.9, 0.31, Math.PI / 2, 0, 0, 0.45, 0.02, 0.45);
  put(G.cyl, 0x555560, -3.6, 0.4, 0.31, Math.PI / 2, 0, 0, 0.25, 0.02, 0.25);
  col(-3.95, -3.25, -0.3, 0.3);
  // Letrero
  const tex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#' + new THREE.Color(awning).getHexString();
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 34);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // Un tablero de verdad (con canto) sobre la parte de delante del toldo, con dos patas
  const edge = new THREE.MeshLambertMaterial({ color: darken(awning) });
  // (con luz: sin ella, el cartel brillaba solo, sin la sombra de tebeo de lo de alrededor; defecto del cap. 1)
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.07), [edge, edge, edge, edge, face, face]);
  sign.position.set(wx(0, 0.45), 3.47, wz(0, 0.45));
  sign.rotation.y = rot;
  signs.push(sign);
  for (const sx of [-0.9, 0.9]) put(G.box, 0x333333, sx, 3.1, 0.45, 0, 0, 0, 0.05, 0.16, 0.05);
}

function table(m: Merger, x: number, z: number, colliders: Box2[], r: () => number) {
  m.add(G.cyl, 0xeeeeee, x, 0.75, z, 0, 0, 0, 1.1, 0.05, 1.1);
  m.add(G.cyl, 0x777777, x, 0.37, z, 0, 0, 0, 0.08, 0.75, 0.08);
  m.add(G.cyl, 0x777777, x, 0.03, z, 0, 0, 0, 0.5, 0.05, 0.5);
  for (const a of [0, Math.PI]) {
    const cx = x + Math.cos(a) * 0.95;
    const cz = z + Math.sin(a) * 0.95;
    m.add(G.box, 0xd2a15b, cx, 0.45, cz, 0, 0, 0, 0.45, 0.06, 0.45);
    m.add(G.box, 0xd2a15b, cx + Math.cos(a) * 0.2, 0.75, cz, 0, 0, 0, 0.06, 0.6, 0.45);
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) m.add(G.box, 0x9a6a3a, cx + dx, 0.22, cz + dz, 0, 0, 0, 0.04, 0.45, 0.04);
  }
  if (r() < 0.8) m.add(G.cyl, 0xe9e2b8, x + 0.25, 0.86, z - 0.1, 0, 0, 0, 0.12, 0.18, 0.12);
  // Mesa y las dos sillas a los lados
  colliders.push({ minX: x - 1.2, maxX: x + 1.2, minZ: z - 0.55, maxZ: z + 0.55 });
}

const MARC = new THREE.Vector3(-5.2, 0, 21.6);
/** Los dos pinos de la plaza, con su banco de piedra redondo alrededor. */
export const PINES: [number, number][] = [[-8.2, 20.4], [8.5, 22.4]];
/** La arena de la plaza, donde saltan los ases (una elipse). */
export const SAND = { x: 0, z: 14, rx: 8, rz: 6.8 };
// Sol de las 11 de la mañana a finales de agosto: alto (unos 55°) y desde el sureste
const MORNING_DIR = new THREE.Vector3(-0.55, 1.1, 0.35).normalize();

export function buildFerreries(scene: THREE.Scene, town?: TownDressing): FerreriesWorld {
  const group = new THREE.Group();
  const colliders: Box2[] = [];
  const lamps: Lamp[] = [];
  const signs: THREE.Object3D[] = [];
  const hangs: Hang[] = [];
  const r = rand(42);

  // El jaleo d'ases es el día de Sant Bartomeuet (25 de agosto) a las 11 de la mañana: sol alto de verano
  scene.fog = new THREE.Fog(0xcfe0ee, 70, 180);
  // Cielo de tebeo: azul intenso arriba, horizonte cálido, con nubes de tebeo
  const sky = new Sky({
    top: 0x2a6fd0,
    mid: 0x7fbdf2,
    bottom: 0xf6ead2,
    sun: { color: 0xfff4dc, dir: MORNING_DIR, size: 70 },
    clouds: { count: 11, tint: 0xffffff },
  });
  group.add(sky.group);
  // (la luz de ambiente del pueblo, repartida como la daba su cielo de día: ver settleAmbient)
  scene.userData.hemiScale = 0.35;

  group.add(new THREE.HemisphereLight(0xeaf2ff, 0x8a7a64, 1.0));
  const sun = new Sun(scene, 0xfff1dc, 3.4, MORNING_DIR, 24);

  // Casas, iglesia y suelo con sus dibujos de tebeo (ver hd/ferreriesHD.ts)
  const hdb: FerreriesHD | null = new FerreriesHD();
  if (hdb) hdb.ground(220);
  else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), toon({ map: groundTexture() }));
    ground.rotation.x = -Math.PI / 2;
    ground.userData.noCast = true;
    group.add(ground);
  }

  const m = new Merger();
  const hdOut = { lamps, hangs, blocks: colliders };

  // Calle mayor (z -5..5) y plaza (x -12..12, z 5..26)
  let x = -50;
  while (x < 50) {
    const w = 5 + Math.floor(r() * 4);
    const floors = 1 + Math.floor(r() * 3);
    if (hdb) {
      hdb.house(m, x + w / 2, -9, w, 8, floors, 0, SHUTTERS[Math.floor(r() * SHUTTERS.length)], r, hdOut);
      colliders.push({ minX: x, maxX: x + w, minZ: -13, maxZ: -5 });
    } else house(m, x + w / 2, -9, w, 8, floors, 1, r, colliders, lamps, hangs);
    x += w;
  }
  for (const [from, to] of [[-50, -12], [12, 50]]) {
    x = from;
    while (x < to) {
      const w = Math.min(to - x, 5 + Math.floor(r() * 4));
      const floors = 1 + Math.floor(r() * 3);
      if (hdb) {
        hdb.house(m, x + w / 2, 9, w, 8, floors, Math.PI, SHUTTERS[Math.floor(r() * SHUTTERS.length)], r, hdOut);
        colliders.push({ minX: x, maxX: x + w, minZ: 5, maxZ: 13 });
      } else house(m, x + w / 2, 9, w, 8, floors, -1, r, colliders, lamps, hangs);
      x += w;
    }
  }
  // Laterales de la plaza (fachadas mirando al centro)
  for (const side of [-1, 1] as const) {
    // (a la derecha, el Ayuntamiento ocupa de z 13 a 21,2: sus casas empiezan detrás; antes se metían en sus soportales)
    let z = side > 0 ? 21.2 : 13;
    while (z < 26) {
      const dd = Math.min(5 + Math.floor(r() * 3), 26 - z);
      const cx = side * 16;
      const cz = z + dd / 2;
      const floors = 1 + Math.floor(r() * 2);
      const h = floors * 3 + 0.4;
      const shutter = SHUTTERS[Math.floor(r() * 4)];
      if (hdb) {
        hdb.house(m, cx, cz, dd, 8, floors, side < 0 ? Math.PI / 2 : -Math.PI / 2, shutter, r, hdOut, { balconies: false });
        colliders.push({ minX: cx - 4, maxX: cx + 4, minZ: z, maxZ: z + dd });
        z += dd;
        continue;
      }
      m.add(G.box, WHITE[Math.floor(r() * 4)], cx, h / 2, cz, 0, 0, 0, 8, h, dd);
      m.add(ROOF_GEO, ROOF, cx, h, cz, 0, Math.PI / 2, 0, dd + 0.1, 1.5, 8.5);
      const fx = cx - side * 4.06;
      for (let f = 0; f < floors; f++) {
        m.add(G.box, 0xffffff, fx + side * 0.02, f * 3 + 1.6, cz, 0, 0, 0, 0.08, 1.58, 1.38);
        m.add(G.box, shutter, fx, f * 3 + 1.6, cz - 0.31, 0, 0, 0, 0.08, 1.42, 0.58);
        m.add(G.box, shutter, fx, f * 3 + 1.6, cz + 0.31, 0, 0, 0, 0.08, 1.42, 0.58);
        m.add(G.cyl, 0xb5603b, fx - side * 0.15, f * 3 + 0.95, cz, 0, 0, 0, 0.3, 0.26, 0.3);
        m.add(G.sphere, FLOWERS[Math.floor(r() * 4)], fx - side * 0.15, f * 3 + 1.18, cz, 0, 0, 0, 0.4, 0.28, 0.4);
      }
      colliders.push({ minX: cx - 4, maxX: cx + 4, minZ: z, maxZ: z + dd });
      z += dd;
    }
  }

  // Iglesia de Sant Bartomeu al fondo del Pla de l'Església: fachada con frontón y rosetón,
  // y el campanario a la derecha con arcos, reloj y remate piramidal con cruz.
  const TX = 8.6;
  const TZ = 27.4;
  if (hdb) hdb.church(m);
  else {
    const STONE = 0xe6d3ad;
    m.add(G.box, STONE, 0, 5, 30, 0, 0, 0, 14, 10, 8);
    m.add(ROOF_GEO, 0xa9573a, 0, 10, 30, 0, Math.PI / 2, 0, 8.4, 3, 14.4);
    m.add(ROOF_GEO, STONE, 0, 10, 26.1, 0, 0, 0, 14.2, 3.2, 0.3); // frontón
    m.add(G.box, 0xd8c39a, 0, 10.05, 25.95, 0, 0, 0, 14.4, 0.3, 0.4); // cornisa
    for (const sx of [-7, 7]) m.add(G.box, 0xd8c39a, sx, 5, 26.2, 0, 0, 0, 0.8, 10, 0.6);
    for (const sx of [-3.6, 3.6]) m.add(G.box, 0xdcc79f, sx, 5, 26.0, 0, 0, 0, 0.5, 10, 0.3); // pilastras
    m.add(G.box, 0xd8c39a, 0, 13.4, 26.0, 0, 0, 0, 0.15, 1.2, 0.15); // cruz del frontón
    m.add(G.box, 0xd8c39a, 0, 13.6, 26.0, 0, 0, 0, 0.7, 0.15, 0.15);
    // Campanario
    m.add(G.box, 0xe0cba2, TX, 8, TZ, 0, 0, 0, 3.6, 16, 3.6);
    for (const y of [5.3, 10.6]) m.add(G.box, 0xd8c39a, TX, y, TZ, 0, 0, 0, 3.9, 0.3, 3.9); // impostas
    m.add(G.box, 0xd8c39a, TX, 16.15, TZ, 0, 0, 0, 4.1, 0.35, 4.1);
    m.add(G.box, 0xe0cba2, TX, 18, TZ, 0, 0, 0, 3.2, 3.4, 3.2); // cuerpo de campanas
    for (const [dx, dz, ry] of [[0, -1.61, 0], [0, 1.61, 0], [-1.61, 0, Math.PI / 2], [1.61, 0, Math.PI / 2]]) {
      m.add(G.box, 0x2a1d16, TX + dx, 17.8, TZ + dz, 0, ry, 0, 1.3, 2.2, 0.06); // hueco
      m.add(G.cyl, 0x2a1d16, TX + dx, 18.9, TZ + dz, Math.PI / 2, ry, 0, 1.3, 0.06, 1.3); // arco
    }
    m.add(G.cone, 0xd9a83a, TX, 17.5, TZ - 1.0, 0, 0, 0, 0.9, 1.0, 0.9); // campana
    m.add(G.box, 0xd8c39a, TX, 19.85, TZ, 0, 0, 0, 3.6, 0.3, 3.6);
    m.add(G.cone, 0xb86a42, TX, 21.2, TZ, 0, Math.PI / 4, 0, 3.6, 2.5, 3.6); // chapitel
    m.add(G.box, 0x444444, TX, 23.1, TZ, 0, 0, 0, 0.1, 1.4, 0.1);
    m.add(G.box, 0x444444, TX, 23.3, TZ, 0, 0, 0, 0.7, 0.1, 0.1);
    m.add(G.cyl, 0xfbf7ee, TX, 13.2, TZ - 1.82, Math.PI / 2, 0, 0, 1.8, 0.08, 1.8); // reloj
    m.add(G.cyl, 0x2a1d16, TX, 13.2, TZ - 1.88, Math.PI / 2, 0, 0, 0.2, 0.05, 0.2);
    m.add(G.box, 0x2a1d16, TX, 13.45, TZ - 1.9, 0, 0, 0, 0.06, 0.55, 0.03);
    m.add(G.box, 0x2a1d16, TX + 0.17, 13.2, TZ - 1.9, 0, 0, 0, 0.38, 0.06, 0.03);
    m.add(G.box, 0xd8c39a, 0, 2.2, 25.98, 0, 0, 0, 3.4, 4.6, 0.1); // portal
    m.add(G.box, 0x6b4428, 0, 2, 25.9, 0, 0, 0, 2.4, 4, 0.1);
    m.add(G.cyl, 0xd8c39a, 0, 4.1, 25.92, Math.PI / 2, 0, 0, 2.4, 0.1, 2.4);
    m.add(G.cyl, 0x6b4428, 0, 4.1, 25.88, Math.PI / 2, 0, 0, 2.0, 0.1, 2.0);
    m.add(G.cyl, 0xd8c39a, 0, 7.4, 25.95, Math.PI / 2, 0, 0, 2.8, 0.1, 2.8); // rosetón
    m.add(G.cyl, 0x8fb3d9, 0, 7.4, 25.9, Math.PI / 2, 0, 0, 2.2, 0.1, 2.2);
    for (let k = 0; k < 8; k++) m.add(G.box, 0xd8c39a, 0, 7.4, 25.86, 0, 0, (k * Math.PI) / 8, 0.1, 2.2, 0.05);
    // Escalones macizos hasta la fachada: el de abajo, el más ancho, es el que sale más a la plaza
    for (let k = 0; k < 3; k++) {
      const z0 = CHURCH_STEP_Z + k * 0.4;
      m.add(G.box, 0xcab58e, 0, 0.1 * (k + 1), (z0 + 25.9) / 2, 0, 0, 0, 6 - k, 0.2 * (k + 1), 25.9 - z0);
    }
  }
  colliders.push({ minX: TX - 1.8, maxX: TX + 1.8, minZ: TZ - 1.8, maxZ: TZ + 1.8 });
  colliders.push({ minX: -7, maxX: 7, minZ: 26, maxZ: 34 });
  // Los escalones del portal: el suelo es plano, así que no se suben, se rodean
  colliders.push({ minX: -3, maxX: 3, minZ: CHURCH_STEP_Z, maxZ: 26 });

  // Vallas al final de la calle
  for (const ex of [-46, 46]) {
    for (let z = -4.5; z <= 4.5; z += 1.5) {
      m.add(G.box, 0x3a6ab0, ex, 0.6, z, 0, 0, 0, 0.1, 0.9, 1.4);
      m.add(G.box, 0xffffff, ex, 0.6, z, 0, 0, 0, 0.12, 0.2, 1.4);
    }
  }

  for (let x = -11.5; x <= -7.4; x += 1.5) {
    m.add(G.box, 0x3a6ab0, x, 0.6, 25.5, 0, 0, 0, 1.4, 0.9, 0.1);
    m.add(G.box, 0xffffff, x, 0.6, 25.5, 0, 0, 0, 1.4, 0.2, 0.12);
  }

  // Bares
  // (el Bar Es Pla, de lado contra la pared de la casa de la esquina, con Tòfol entre la barra y la pared; antes
  // estaba suelto en medio de la entrada de la plaza)
  const BARS: [number, number, number, number, string][] = [
    [10.1, 9, -Math.PI / 2, 0x2a7a50, town?.bars?.[0] ?? 'Bar Es Pla'],
    [-28, -3.6, 0, 0xc23b3b, town?.bars?.[1] ?? 'Cas Ferrer'],
    [30, 3.6, Math.PI, 0x2f5fb3, town?.bars?.[2] ?? 'Sa Penya'],
    [-7.5, 24.2, Math.PI, 0x7a3fa0, town?.bars?.[3] ?? 'Bar Sa Font'],
  ];
  for (const [bx, bz, brot, aw, bn] of BARS) bar(m, bx, bz, brot, aw, colliders, bn, signs, hdb);
  // delante de cada barra (a 2,2 m de la barra, en su espacio) y su orientación
  const barFronts = BARS.map(([bx, bz, brot]) => new THREE.Vector3(bx + 2.2 * Math.sin(brot), 0, bz + 2.2 * Math.cos(brot)));
  const barRot = BARS.map((b) => b[2]);
  const tables: [number, number][] = [[7.5, 18], [-6, 18], [-24, -1.5], [33, 1.2], [-9, 7], [-31, -1.4], [27, 1.3]];
  tables.forEach(([tx, tz]) => table(m, tx, tz, colliders, r));

  // Pinos en la plaza y bancos
  // (lejos de las fachadas de los lados, que tienen puertas a 12 m del centro)
  for (const [px, pz] of PINES) {
    m.add(G.cyl, 0x6b4a30, px, 1.8, pz, 0, 0, 0.05, 0.5, 3.6, 0.5);
    m.add(G.sphere, 0x3d6b3a, px, 4.5, pz, 0, 0, 0, 4.4, 2.2, 4.4);
    m.add(G.sphere, 0x4a7d44, px + 0.6, 5.3, pz - 0.4, 0, 0, 0, 3, 1.6, 3);
    m.add(G.cyl, 0xd8c39a, px, 0.25, pz, 0, 0, 0, 1.6, 0.5, 1.6);
    colliders.push({ minX: px - 0.8, maxX: px + 0.8, minZ: pz - 0.8, maxZ: pz + 0.8 });
  }
  for (const bz of [9.5, 15]) {
    for (const sx of [-1, 1]) {
      if (sx > 0 && bz < 12) continue; // ahí está ahora el Bar Es Pla
      // (de espaldas a la plaza, no delante de las puertas de las casas de los lados)
      const bx = sx * 9.6;
      m.add(G.box, 0x8a5a36, bx, 0.45, bz, 0, 0, 0, 0.5, 0.08, 2);
      m.add(G.box, 0x8a5a36, bx + sx * 0.22, 0.75, bz, 0, 0, 0, 0.06, 0.5, 2);
      m.add(G.box, 0x333333, bx, 0.22, bz - 0.8, 0, 0, 0, 0.45, 0.45, 0.06);
      m.add(G.box, 0x333333, bx, 0.22, bz + 0.8, 0, 0, 0, 0.45, 0.45, 0.06);
      colliders.push({ minX: bx - 0.3, maxX: bx + 0.3, minZ: bz - 1, maxZ: bz + 1 });
    }
  }
  hdb?.finish(group);
  // Arena en la plaza, donde saltan los ases
  const sand = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), toon({ color: 0xe2c48e, surf: Surf.Sand }));
  sand.scale.set(SAND.rx, 1, SAND.rz);
  sand.position.set(SAND.x, 0.015, SAND.z);
  sand.userData.noCast = true;
  group.add(sand);

  // Banderines y bombillas cruzando la calle y la plaza
  const flagGeo = new THREE.ConeGeometry(0.25, 0.5, 3);
  const flagColors = [0xd7263d, 0xf4d35e, 0x1b998b, 0xffffff, 0x2e86ab];
  const lightPts: number[] = [];
  const strings: [number, number, number, number][] = [];
  // (una guirnalda cada 12 m, no cada 8: la calle se veía cargada)
  // (la de -30 no: ahí va la pancarta de la entrada)
  for (let sx = -42; sx <= 42; sx += 12) if (Math.abs(sx) > 12 && sx !== -30) strings.push([sx, -5, sx, 5]);
  for (let sz = 8; sz <= 22; sz += 7) strings.push([-12, sz, 12, sz]);
  strings.push([-12, 4, 12, 24], [12, 4, -12, 24]);
  for (const [x1, z1, x2, z2] of strings) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.floor(len / 0.85);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      const py = 6.2 - Math.sin(t * Math.PI) * 1.3;
      if (i % 2) m.add(flagGeo, flagColors[i % flagColors.length], px, py - 0.25, pz, Math.PI, Math.atan2(x2 - x1, z2 - z1), 0);
      else lightPts.push(px, py - 0.1, pz);
    }
  }
  for (const l of lamps) lightPts.push(l.p.x, l.p.y, l.p.z);
  // El hilo del que cuelgan banderines y bombillas (antes flotaban en el aire)
  {
    const tubes: THREE.BufferGeometry[] = [];
    for (const [x1, z1, x2, z2] of strings) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        pts.push(new THREE.Vector3(x1 + (x2 - x1) * t, 6.2 - Math.sin(t * Math.PI) * 1.3, z1 + (z2 - z1) * t));
      }
      tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.014, 4, false));
    }
    const wire = new THREE.Mesh(mergeGeometries(tubes), new THREE.MeshBasicMaterial({ color: 0x2e2620 }));
    wire.userData.noCast = true;
    group.add(wire);
  }

  // ---- Ambiente de Sant Bartomeu ----
  // Banderas de Menorca y senyeres colgando de los balcones
  const flagMat = (tex: THREE.Texture) => toon({ map: tex, side: THREE.DoubleSide });
  const menorcaPlanes: Parameters<typeof mergedPlanes>[0] = [];
  const senyeraPlanes: Parameters<typeof mergedPlanes>[0] = [];
  hangs.forEach((h, i) => {
    if (i % 3 === 2) return;
    const ry = h.facing > 0 ? 0 : Math.PI;
    if (i % 3 === 0) menorcaPlanes.push({ w: 1.5, h: 1.0, x: h.x, y: h.y - 0.6, z: h.z + h.facing * 0.03, ry });
    else senyeraPlanes.push({ w: 0.9, h: 1.35, x: h.x, y: h.y - 0.75, z: h.z + h.facing * 0.03, ry });
  });
  const menorcaMat = flagMat(menorcaFlagTexture());
  const senyeraMat = flagMat(senyeraTexture());
  if (menorcaPlanes.length) group.add(mergedPlanes(menorcaPlanes, menorcaMat));
  if (senyeraPlanes.length) group.add(mergedPlanes(senyeraPlanes, senyeraMat));

  // Pancartas de las fiestas cruzando la calle y a la entrada del Pla de l'Església
  const bannerMat = toon({ map: (town?.banner ? bannerTexture(...town.banner) : bannerTexture(["Festes de Sant Bartomeu", 'Ferreries · Menorca'], "23, 24 i 25 d'agost")) });
  const banners: Parameters<typeof mergedPlanes>[0] = [];
  const cables: [number, number, number, number, number, number][] = [];
  // (la de la entrada, algo más adentro: a -34 quedaba encima de la cámara al empezar y tapaba el marcador en vertical; en el sitio de la guirnalda de -30, que se quita)
  for (const bx of [-30, 22]) {
    banners.push({ w: 8, h: 2, x: bx, y: 5.3, z: 0, ry: -Math.PI / 2 }, { w: 8, h: 2, x: bx + 0.03, y: 5.3, z: 0, ry: Math.PI / 2 });
    cables.push([bx, 6.35, 0, 0.03, 0.03, 10]);
  }
  banners.push({ w: 9, h: 2.25, x: 0, y: 5.6, z: 5.4, ry: Math.PI }, { w: 9, h: 2.25, x: 0, y: 5.6, z: 5.43, ry: 0 });
  cables.push([0, 6.75, 5.4, 24, 0.03, 0.03]);
  group.add(mergedPlanes(banners, bannerMat));
  // Los cables de las pancartas, finos, oscuros y sin sombra (su sombra y su brillo eran rayas raras en las paredes)
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x2e2620 });
  for (const [cx2, cy2, cz2, sx, sy, sz] of cables) {
    const c = new THREE.Mesh(G.box, cableMat);
    c.position.set(cx2, cy2, cz2);
    c.scale.set(sx, sy, sz);
    c.userData.noCast = true;
    group.add(c);
  }

  // Placas de calle (con luz, como las de piedra del cap. 2: sin ella brillaban solas a pleno sol)
  const sign1 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.52), new THREE.MeshStandardMaterial({ map: streetSignTexture(town?.signs?.[0] ?? 'Carrer de Sant Bartomeu'), roughness: 0.9 }));
  sign1.position.set(-43.6, 2.78, -4.86); // (por debajo de la cornisa y sin ninguna farola delante)
  const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.52), new THREE.MeshStandardMaterial({ map: streetSignTexture(town?.signs?.[1] ?? "Pla de l'Església"), roughness: 0.9 }));
  sign2.position.set(-11.86, 3.0, 14.6);
  sign2.rotation.y = Math.PI / 2;
  const sign3 = sign2.clone();
  sign3.position.set(-11.2, 2.78, 4.86); // (donde no le cuelga una bandera delante)
  sign3.rotation.y = Math.PI;
  group.add(sign1, sign2, sign3);

  // Ajuntament de Ferreries en el lateral derecho de la plaza: soportales, balcón, banderas y reloj
  // Es un edificio entero (no una fachada suelta): cuerpo con fondo y tejado, soportales de verdad con sus
  // pilares y arcos, las puertas al fondo del porche, y ventanas con marco, alféizar y persianas en relieve.
  const AX = 11.7;
  const AJ = 0xefe4cc, AJ_STONE = 0xd8c39a, AJ_GREEN = 0x2f6b46;
  const PORCH = 1.6; // fondo de los soportales
  m.add(G.box, AJ, (AX + PORCH + 20) / 2, 4.1, 17.1, 0, 0, 0, 20 - AX - PORCH, 8.2, 8.2); // cuerpo, detrás del porche, hasta la manzana de atrás
  m.add(G.box, AJ, AX + PORCH / 2, 4.1, 13.9, 0, 0, 0, PORCH, 8.2, 1.8); // ala de la esquina, a ras de fachada
  m.add(G.box, AJ_STONE, AX + 0.02, 1.45, 13.9, 0, 0, 0, 0.12, 2.9, 1.0); // con su puerta de servicio
  m.add(G.box, 0x6b4428, AX - 0.02, 1.25, 13.9, 0, 0, 0, 0.08, 2.4, 0.8);
  m.add(ROOF_GEO, 0xb8603c, (AX + 20) / 2, 8.2, 17.1, 0, Math.PI / 2, 0, 8.6, 1.8, 20 - AX + 0.4); // tejado a dos aguas, cumbrera paralela a la fachada
  m.add(G.box, AJ, AX + PORCH / 2, 5.55, 18, 0, 0, 0, PORCH, 5.3, 6.4); // planta de arriba, sobre el porche
  m.add(G.box, AJ_STONE, AX + 0.6, 2.95, 18, 0, 0, 0, 1.25, 0.18, 6.6); // imposta sobre los arcos
  m.add(G.box, AJ_STONE, AX + 0.6, 8.3, 17.1, 0, 0, 0, 1.35, 0.3, 8.6); // cornisa
  m.add(ROOF_GEO, AJ_STONE, AX + 0.15, 8.45, 18, 0, 0, 0, 0.4, 1.2, 3); // frontón con el reloj (el triángulo mira a la plaza)
  m.add(G.cyl, 0xfbf7ee, AX - 0.06, 8.95, 18, 0, 0, Math.PI / 2, 0.75, 0.1, 0.75);
  m.add(G.box, 0x2a1d16, AX - 0.13, 9.05, 18, 0, 0, 0, 0.04, 0.32, 0.05);
  m.add(G.box, 0x2a1d16, AX - 0.13, 8.95, 18.1, 0, 0, 0, 0.04, 0.05, 0.24);
  // Soportales: pilares entre los arcos, con el arco recortado encima de cada hueco
  const ARCH = archGeo(0.7, 0.8, PORCH);
  const piers: [number, number][] = [[14.8, 15.1], [16.5, 17.3], [18.7, 19.5], [20.9, 21.2]];
  for (const [z0, z1] of piers) m.add(G.box, AJ, AX + PORCH / 2, 1.1, (z0 + z1) / 2, 0, 0, 0, PORCH, 2.2, z1 - z0);
  for (const az of [15.8, 18, 20.2]) {
    m.add(ARCH, AJ, AX, 2.2, az, 0, 0, 0, 1, 1, 1);
    // al fondo del porche: puerta de madera con su marco
    m.add(G.box, AJ_STONE, AX + PORCH - 0.02, 1.15, az, 0, 0, 0, 0.06, 2.3, 1.15);
    m.add(G.box, 0x6b4428, AX + PORCH - 0.05, 1.05, az - 0.24, 0, 0, 0, 0.06, 2.05, 0.46);
    m.add(G.box, 0x6b4428, AX + PORCH - 0.05, 1.05, az + 0.24, 0, 0, 0, 0.06, 2.05, 0.46);
    // ventana de arriba: marco de piedra que sale, persianas verdes en relieve, alféizar y guardapolvo
    m.add(G.box, AJ_STONE, AX - 0.05, 5.6, az, 0, 0, 0, 0.14, 2.05, 1.45);
    m.add(G.box, 0x223a2e, AX - 0.08, 5.6, az, 0, 0, 0, 0.1, 1.8, 1.15);
    for (const s of [-1, 1]) m.add(G.box, AJ_GREEN, AX - 0.16, 5.6, az + s * 0.29, 0, s * 0.18, 0, 0.06, 1.72, 0.55);
    m.add(G.box, AJ_STONE, AX - 0.12, 4.52, az, 0, 0, 0, 0.3, 0.1, 1.6);
    m.add(G.box, AJ_STONE, AX - 0.12, 6.72, az, 0, 0, 0, 0.3, 0.14, 1.65);
  }
  m.add(G.box, 0xe9dcc2, AX - 0.5, 4.2, 18, 0, 0, 0, 0.9, 0.14, 6); // balcón corrido
  for (let k = -14; k <= 14; k++) m.add(G.box, 0x222222, AX - 0.9, 4.55, 18 + k * 0.2, 0, 0, 0, 0.05, 0.6, 0.05);
  m.add(G.box, 0x222222, AX - 0.9, 4.85, 18, 0, 0, 0, 0.07, 0.07, 6);
  colliders.push({ minX: AX - 0.2, maxX: 20, minZ: 13, maxZ: 21.2 });
  const ajLetters = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.55), new THREE.MeshStandardMaterial({ map: letteringTexture('AJUNTAMENT DE FERRERIES', '#5a3a22'), transparent: true, roughness: 0.9 }));
  ajLetters.position.set(AX - 0.1, 7.3, 18);
  ajLetters.rotation.y = -Math.PI / 2;
  group.add(ajLetters);
  // Mástiles inclinados con la bandera de Menorca y la senyera
  [[16.6, menorcaMat], [19.4, senyeraMat]].forEach(([fz, mat]) => {
    m.add(G.cyl, 0xd9b45a, AX - 1.5, 5.6, fz as number, 0, 0, 0.7, 0.05, 2.6, 0.05);
    const f = mergedPlanes([{ w: 1.3, h: 0.9, x: AX - 1.9, y: 6.1, z: fz as number, ry: -Math.PI / 2 }], mat as THREE.Material);
    group.add(f);
  });
  group.add(m.mesh());
  signs.forEach((s) => group.add(s));

  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lightPts, 3));
  const lights = new THREE.Points(lg, new THREE.PointsMaterial({ map: glowTexture(), color: 0xffd98a, size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  group.add(lights);

  // Guirnaldas de colores bajo los toldos de los bares
  const pp: number[] = [];
  const pc: number[] = [];
  const col = new THREE.Color();
  barFronts.forEach((b, bi) => {
    // a lo largo del borde del toldo (0,95 m por delante de la barra), en el espacio de cada bar
    const ro = barRot[bi], cx = b.x - 2.2 * Math.sin(ro), cz = b.z - 2.2 * Math.cos(ro);
    for (let i = 0; i <= 14; i++) {
      const lx = -3.2 + i * (6.4 / 14), lz = 0.95;
      pp.push(cx + lx * Math.cos(ro) + lz * Math.sin(ro), 2.7 - Math.sin((i / 14) * Math.PI) * 0.25, cz - lx * Math.sin(ro) + lz * Math.cos(ro));
      col.setHSL((i * 0.13 + bi * 0.3) % 1, 0.95, 0.6);
      pc.push(col.r, col.g, col.b);
    }
  });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
  const partyLights = new THREE.Points(pg, new THREE.PointsMaterial({ map: glowTexture(), vertexColors: true, size: 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  group.add(partyLights);

  // Multitud (4 variantes instanciadas). Evitamos el círculo central donde van los ases.
  const looks: PersonLook[] = [
    { skin: 0xe8b894, shirt: 0xffffff, pants: 0x3b4a6b, hair: 0x2b1d14, hairStyle: 'short', shorts: true },
    { skin: 0xd9a27c, shirt: 0xd7263d, pants: 0x222222, hair: 0x5a3a22, hairStyle: 'long', skirt: true, shorts: true },
    { skin: 0xf0c8a6, shirt: 0x1b998b, pants: 0xe8e0d0, hair: 0xb07a3a, hairStyle: 'cap', shorts: true },
    { skin: 0xc98e64, shirt: 0xf4d35e, pants: 0x3b4a6b, hair: 0x111111, hairStyle: 'pony', skirt: true, shorts: true },
    { skin: 0xe2b28c, shirt: 0xffffff, pants: 0x6b4a2b, hair: 0x8a8a8a, hairStyle: 'short', shorts: true },
    { skin: 0xf0c8a6, shirt: 0x2e86ab, pants: 0x222222, hair: 0x3a2516, hairStyle: 'bun', skirt: true, shorts: true },
  ];
  const spots: { x: number; z: number; ry: number }[] = [];
  const near = (px: number, pz: number, cx: number, cz: number, rr: number) => Math.hypot(px - cx, pz - cz) < rr;
  // (algo menos de gente en las aceras: envolvente sin agobiar, y más ligero en el móvil)
  for (let i = 0; i < 600 && spots.length < 68; i++) {
    let px: number, pz: number;
    if (r() < 0.55) {
      const a = r() * Math.PI * 2;
      const rad = 9 + r() * 2.2;
      px = Math.cos(a) * rad;
      pz = 14 + Math.sin(a) * rad * 0.85;
    } else {
      px = -44 + r() * 88;
      pz = r() < 0.5 ? -4.3 + r() * 0.6 : 3.7 + r() * 0.6;
    }
    const bad =
      colliders.some((c) => px > c.minX - 0.6 && px < c.maxX + 0.6 && pz > c.minZ - 0.6 && pz < c.maxZ + 0.6) ||
      near(px, pz, 0, 14, 8) ||
      near(px, pz, MARC.x, MARC.z, 2.5) ||
      barFronts.some((b) => near(px, pz, b.x, b.z, 3.2)) ||
      near(px, pz, 9, 9.5, 2.5) ||
      near(px, pz, 4.2, 5.6, 1.2) || // (4.4.16: la entrada de la plaza junto al Es Pla, sin corrillo que la tape)
      spots.some((s) => near(px, pz, s.x, s.z, 1.0));
    if (!bad) spots.push({ x: px, z: pz, ry: pz > 5 ? Math.atan2(0 - px, 14 - pz) : (pz < 0 ? 0 : Math.PI) + (r() - 0.5) });
  }
  // Qué hace cada uno: los que están cerca, de dos en dos, charlando de cara; los demás pasean, beben de su
  // vaso o miran el móvil (nadie plantado sin más)
  type Spot = (typeof spots)[number] & { behave?: Behave; walk?: Walk };
  const sp = spots as Spot[];
  for (const a of sp) {
    if (a.behave) continue;
    let best: Spot | null = null, bd = 1.9;
    for (const b of sp) if (b !== a && !b.behave && near(a.x, a.z, b.x, b.z, bd)) { bd = Math.hypot(a.x - b.x, a.z - b.z); best = b; }
    if (best && r() < 0.75) {
      a.behave = best.behave = 'talk';
      a.ry = Math.atan2(best.x - a.x, best.z - a.z);
      best.ry = a.ry + Math.PI;
      continue;
    }
    const k = r();
    if (k < 0.5) {
      // Paseo: el tramo más largo libre de obstáculos alrededor de su sitio (hasta 9 m a cada lado)
      const ax: 'x' | 'z' = Math.abs(a.z) < 5.5 ? 'x' : 'z';
      const free = (x: number, z: number) => !colliders.some((c) => x > c.minX - 0.45 && x < c.maxX + 0.45 && z > c.minZ - 0.45 && z < c.maxZ + 0.45) && Math.abs(x) < 45 && z > -4.6 && z < 24.5;
      const base = ax === 'x' ? a.x : a.z;
      let a0 = base, a1 = base;
      while (a0 > base - 9 && free(ax === 'x' ? a0 - 0.4 : a.x, ax === 'x' ? a.z : a0 - 0.4)) a0 -= 0.4;
      while (a1 < base + 9 && free(ax === 'x' ? a1 + 0.4 : a.x, ax === 'x' ? a.z : a1 + 0.4)) a1 += 0.4;
      if (a1 - a0 > 3) {
        a.behave = 'walk';
        a.walk = { ax, a0, a1, dir: r() < 0.5 ? 1 : -1 };
        continue;
      }
    }
    a.behave = k < 0.75 ? 'drink' : 'phone';
  }
  const crowds: Crowd[] = looks.map((look, li) => {
    const mine = sp.filter((_, i) => i % looks.length === li);
    const people = makeCrowd(look, mine.length, false, mine.map((s) => s.behave ?? 'idle'));
    group.add(people.group);
    return { people, female: !(look.male || look.beard || look.hairStyle === 'short' || look.hairStyle === 'cap'), base: mine.map((s) => ({ ...s, phase: r() * 6, speed: 6 + r() * 4 })) };
  });

  // Gente bailando delante de cada bar (alternan brazos arriba y abajo al ritmo)
  const dancers: { x: number; z: number; ry: number }[] = [];
  const pomadaAt = [[-24, -1.5], [33, 1.2], [-6, 18]];
  barFronts.forEach((b, bi) => {
    const ro = barRot[bi];
    for (let i = 0; i < 80 && dancers.filter((d) => near(d.x, d.z, b.x, b.z, 4)).length < 11; i++) {
      const lx = (r() - 0.5) * 6.5, lz = r() * 2.6 - 0.2;
      const px = b.x + lx * Math.cos(ro) + lz * Math.sin(ro);
      const pz = b.z - lx * Math.sin(ro) + lz * Math.cos(ro);
      const bad =
        colliders.some((c) => px > c.minX - 0.5 && px < c.maxX + 0.5 && pz > c.minZ - 0.5 && pz < c.maxZ + 0.5) ||
        near(px, pz, MARC.x, MARC.z, 1.4) ||
        (bi === 3 && px > MARC.x - 0.6) ||
        near(px, pz, 11.1, 9, 2) ||
        pomadaAt.some(([qx, qz]) => near(px, pz, qx, qz, 2.2)) ||
        pz < -4.3 || pz > 24.5 ||
        [...spots, ...dancers].some((s) => near(px, pz, s.x, s.z, 1.25));
      if (!bad) dancers.push({ x: px, z: pz, ry: r() * Math.PI * 2 });
    }
  });
  const partyLooks: PersonLook[] = [
    { skin: 0xf0c8a6, shirt: 0xffffff, pants: 0x2b2b3a, hair: 0x6a4a2a, hairStyle: 'short', shorts: true },
    { skin: 0xe8b894, shirt: 0xd7263d, pants: 0xffffff, hair: 0x2b1d14, hairStyle: 'long', skirt: true, shorts: true },
    { skin: 0xd9a27c, shirt: 0xf4d35e, pants: 0x2b2b3a, hair: 0x111111, hairStyle: 'bun', skirt: true, shorts: true },
  ];
  partyLooks.forEach((look, li) => {
    const mine = dancers.filter((_, i) => i % partyLooks.length === li);
    if (!mine.length) return;
    const people = makeCrowd(look, mine.length, true);
    group.add(people.group);
    crowds.push({ people, dance: true, female: !(look.male || look.beard || look.hairStyle === 'short' || look.hairStyle === 'cap'), base: mine.map((s) => ({ ...s, phase: r() * 6, speed: 9 + r() * 3 })) });
  });

  // Fuera del centro, el pueblo sigue: manzanas de casas, y al fondo las lomas (no un suelo infinito)
  {
    const core = collidersBox(colliders);
    buildSurroundings(scene, { keepOut: [core], half: 110, center: { x: (core.minX + core.maxX) / 2, z: (core.minZ + core.maxZ) / 2 }, cell: 11, town: true, field: false, seed: 5 });
  }
  scene.add(group);
  return {
    group,
    colliders,
    bounds: { minX: -45, maxX: 45, minZ: -4.6, maxZ: 25 },
    spawn: new THREE.Vector3(-38, 0, 0),
    pomadaSpots: [new THREE.Vector3(-24, 0.82, -1.5), new THREE.Vector3(33, 0.82, 1.2), new THREE.Vector3(-6, 0.82, 18)],
    tofolPos: new THREE.Vector3(11.1, 0, 9),
    marcPos: MARC.clone(),
    plazaCenter: new THREE.Vector3(0, 0, 14),
    crowds,
    // (cada persona, también las que pasean, con su círculo de choque: animateCrowd lo lleva con ella)
    people: crowds.flatMap((c) => c.base.map((b) => (b.circ = { x: b.x, z: b.z, r: 0.35 }))),
    lights,
    partyLights,
    bars: barFronts,
    chairs: tables.flatMap(([tx, tz]) => [0, Math.PI].map((a) => ({ x: tx + Math.cos(a) * 0.95, z: tz + Math.sin(a) * 0.95, ry: Math.atan2(-Math.cos(a), -Math.sin(a)) }))),
    fabioleraPos: new THREE.Vector3(3.6, 0, 23.4),
    sky,
    sun,
  };
}

const tq = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const pose = newCrowdPose();
const _all: { x: number; z: number; w: boolean }[] = [];
export function animateCrowd(crowds: Crowd[], t: number, energy = 1, clear?: { x: number; z: number; r: number }, dt = 1 / 60, avoid: readonly { x: number; z: number; r: number }[] = [], hideNear?: { x: number; z: number; r: number }) {
  // (quien quede pegado a la cámara se esconde bajo el suelo: apartarse no basta cuando la cámara va deprisa)
  const hy = (x: number, z: number) => (hideNear && Math.hypot(x - hideNear.x, z - hideNear.z) < hideNear.r ? -60 : undefined);
  const k = Math.min(1, dt * 5);
  const who = avoid[0];
  // dónde está cada uno ahora: los que pasean esquivan a los demás (antes se atravesaban)
  _all.length = 0;
  for (const c of crowds) for (const b of c.base) {
    const bb = b as typeof b & { ox?: number; oz?: number };
    _all.push({ x: b.x + (bb.ox ?? 0), z: b.z + (bb.oz ?? 0), w: !!b.walk });
  }
  for (const c of crowds) {
    c.base.forEach((b, i) => {
      // La gente se aparta: para dejar un claro (p. ej. alrededor de una pareja) y para dejar pasar
      // a quien se le acerca. El desplazamiento es suave (se van haciendo a un lado, no saltan).
      let tx = 0, tz = 0;
      for (const a of clear && clear.r > 0 ? [clear, ...avoid] : avoid) {
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
        if (d < a.r) { tx += (dx / d) * (a.r - d); tz += (dz / d) * (a.r - d); }
      }

      const bb = b as typeof b & { ox?: number; oz?: number };
      bb.ox = (bb.ox ?? 0) + (tx - (bb.ox ?? 0)) * k;
      bb.oz = (bb.oz ?? 0) + (tz - (bb.oz ?? 0)) * k;
      if (b.walk) {
        // Paseando: avanza por su tramo y da media vuelta al final (girando, no de golpe)
        const w = b.walk;
        const cur = w.ax === 'x' ? b.x : b.z;
        let nx = cur + w.dir * WALK_SPEED * dt;
        // si tiene a alguien delante (a menos de 0,9 m en su camino), da media vuelta: nada de empujar ni
        // de atravesar a nadie (empujar de lado hacía temblar a los dos)
        const ox0 = bb.ox ?? 0, oz0 = bb.oz ?? 0;
        const px = (w.ax === 'x' ? nx : b.x) + ox0, pz = (w.ax === 'x' ? b.z : nx) + oz0;
        const blocked = _all.some((o) => {
          const ox = o.x - (b.x + ox0), oz = o.z - (b.z + oz0);
          const ahead = (w.ax === 'x' ? ox : oz) * w.dir;
          const side = Math.abs(w.ax === 'x' ? oz : ox);
          return ahead > 0.05 && ahead < 0.9 && side < 0.55 && Math.hypot(o.x - px, o.z - pz) > 0.01;
        }) || (!!who && (() => {
          // (y delante de Azul también se paran y dan media vuelta: ya no se la atraviesa)
          const ox = who.x - (b.x + ox0), oz = who.z - (b.z + oz0);
          const ahead = (w.ax === 'x' ? ox : oz) * w.dir;
          return ahead > 0.05 && ahead < 1.1 && Math.abs(w.ax === 'x' ? oz : ox) < 0.7;
        })());
        if (blocked && (b.turnT ?? 0) <= 0) {
          w.dir = (-w.dir) as 1 | -1;
          b.turnT = 1.2;
          nx = cur;
        }
        b.turnT = Math.max(0, (b.turnT ?? 0) - dt);
        if (blocked) nx = cur;
        if (nx > w.a1 || nx < w.a0) {
          w.dir = (-w.dir) as 1 | -1;
          nx = THREE.MathUtils.clamp(nx, w.a0, w.a1);
        }
        if (w.ax === 'x') b.x = nx;
        else b.z = nx;
        const want = w.ax === 'x' ? (w.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : w.dir > 0 ? 0 : Math.PI;
        b.ry += Math.atan2(Math.sin(want - b.ry), Math.cos(want - b.ry)) * Math.min(1, dt * 5);
        pose.sway = pose.twist = pose.shift = 0;
        tq.setFromAxisAngle(up, b.ry);
        c.people.set(i, b.x + bb.ox, b.z + bb.oz, tq, pose, hy(b.x + bb.ox, b.z + bb.oz));
        if (b.circ) { b.circ.x = b.x + bb.ox; b.circ.z = b.z + bb.oz; }
        return;
      }
      // De pie, gesticulando; los bailarines con más energía y girando un poco sobre sí mismos
      crowdPose(pose, t, b.phase, c.dance ? 0.55 + energy * 0.35 : energy * 0.45);
      if (c.dance) {
        pose.sway *= 2.4;
        pose.shift = Math.sin(t * b.speed * 0.5 + b.phase) * 0.07;
      }
      tq.setFromAxisAngle(up, b.ry + (c.dance ? Math.sin(t * 0.8 + b.phase) * 0.6 : Math.sin(t * 0.4 + b.phase) * 0.2));
      c.people.set(i, b.x + bb.ox, b.z + bb.oz, tq, pose, hy(b.x + bb.ox, b.z + bb.oz));
      if (b.circ) { b.circ.x = b.x + bb.ox; b.circ.z = b.z + bb.oz; }
    });
    c.people.commit();
  }
}
