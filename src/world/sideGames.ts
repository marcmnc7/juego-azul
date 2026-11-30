import * as THREE from 'three';
import { audio } from '../core/audio';
import { cinema } from '../core/cinema';
import { Sky, Sun, settleAmbient, applyShadows, makeSea, vibrate } from '../core/gfx';
import { steerTo, steerSpeed, faceTo, type SteerState } from '../core/steer';
import { comicFlash } from '../core/comic';
import { Walker, WALK_SPEED, type Circle } from '../core/walker';
import type { Input } from '../core/input';
import { Lost } from '../core/lost';
import { MARC_LOOK, MARGAUX_LOOK, castLook, AZUL_DIARIO, GAS_DIARIO } from '../data/characters';
import { SIDE } from '../data/story';
import { twoBone } from '../entities/embrace';
import type { Particles } from '../entities/fx';
import { G, Merger, animatePerson, makePerson, type Person, type PersonLook } from '../entities/models';
import { rigPost, leanTorso } from '../entities/rig';
import { bark, comicWord, dialogue, later, timingGauge, type Hud } from '../ui/ui';
import type { Box2 } from './ferreries';
import { canvasTex } from './deco';
import { comicBulbTexture } from '../core/comicTiles';
import { disposeScene } from './level';

// Los minijuegos que hay que pasar para seguir con la historia. Fallar nunca hace perder: se repite ahí mismo.

const uiRoot = () => document.getElementById('ui')!;
const el = (tag: string, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Gotas de agua (o lo que sea) con su gravedad: un solo dibujado para todas. */
class Droplets {
  private im: THREE.InstancedMesh;
  private list: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private m = new THREE.Matrix4();
  constructor(sc: THREE.Scene, private cap = 160) {
    this.im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 6, 5), new THREE.MeshBasicMaterial({ color: 0xc8eeff, transparent: true, opacity: 0.9 }), cap);
    this.im.frustumCulled = false;
    this.im.count = 0;
    this.im.userData.noCast = true;
    sc.add(this.im);
  }
  /** Chorro de `from` a `to`, que tarda `time` segundos en llegar. */
  jet(from: THREE.Vector3, to: THREE.Vector3, time: number, n = 16) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= this.cap) this.list.shift();
      const t = time * (0.9 + Math.random() * 0.2);
      const k = i / n;
      this.list.push({
        x: from.x, y: from.y, z: from.z,
        vx: (to.x - from.x) / t + (Math.random() - 0.5) * 0.9,
        vy: (to.y - from.y) / t + 4.9 * t + (Math.random() - 0.5) * 0.7,
        vz: (to.z - from.z) / t + (Math.random() - 0.5) * 0.9,
        life: t + 0.3 - k * 0.1,
      });
    }
  }
  update(dt: number) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const d = L[i];
      d.life -= dt;
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.life <= 0 || d.y < 0.02) L.splice(i, 1);
    }
    this.im.count = L.length;
    L.forEach((d, i) => this.im.setMatrixAt(i, this.m.makeTranslation(d.x, d.y, d.z)));
    this.im.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.im.removeFromParent();
  }
}

// ---------------- Capítulo 1: guerra de pistolas de agua ----------------

const KIDS: PersonLook[] = [
  { skin: 0xf0c8a6, shirt: 0xe2547a, pants: 0x3b4a6b, hair: 0x6b3f22, hairStyle: 'pony', shorts: true },
  { skin: 0xe2b08c, shirt: 0x3cc6b0, pants: 0x2d2d3a, hair: 0x2b1d14, hairStyle: 'short', male: true, shorts: true },
  { skin: 0xf3d2b6, shirt: 0xf4c95d, pants: 0x3b4a6b, hair: 0xa8743c, hairStyle: 'short', male: true, shorts: true },
  { skin: 0xd9a27c, shirt: 0x5aa9e6, pants: 0x6f8fb8, hair: 0x1f1610, hairStyle: 'long', shorts: true },
  { skin: 0xf0c8a6, shirt: 0xf26b3a, pants: 0x2d2d3a, hair: 0x4a2c18, hairStyle: 'short', male: true, shorts: true },
];
const WET_NEED = 2;

let warnTex: THREE.CanvasTexture | null = null;
/** El «!» de tebeo de un crío que va a disparar (disco amarillo con su aro de tinta, como el de los burros). */
function warnTexture() {
  if (warnTex) return warnTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#2a1a2e';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2a1a2e';
  ctx.font = 'bold 92px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 64, 70);
  warnTex = new THREE.CanvasTexture(c);
  warnTex.colorSpace = THREE.SRGBColorSpace;
  return warnTex;
}

function toyGun(c: number) {
  return new Merger(false)
    .add(G.rbox, c, 0, 0, 0.05, 0, 0, 0, 0.05, 0.08, 0.2)
    .add(G.rbox, 0xffd23f, 0, 0.055, 0.03, 0, 0, 0, 0.09, 0.05, 0.09)
    .add(G.rbox, 0x2a7ac8, 0, -0.06, -0.015, 0, 0, 0, 0.038, 0.1, 0.05)
    .mesh();
}

export class WaterFight {
  private kids: { p: Person; st: SteerState; goal: THREE.Vector3; goalT: number; wet: number; fireT: number; warn: number; out: boolean; flinch: number; dodge: number; alert: THREE.Sprite }[] = [];
  private drops: Droplets;
  private cool = 0;
  private armT = 0;
  private gun: THREE.Object3D;
  private pending: { t: number; run: () => void }[] = [];
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  soaked = 0;
  out = 0;
  finished = false;
  /** Los críos no disparan hasta que Azul se mueve o dispara: es lo primero del juego y hay que poder mirar con calma. */
  private engaged = false;
  private start: THREE.Vector3;

  constructor(sc: THREE.Scene, private player: Person, private walker: Walker, private fx: Particles, private colliders: readonly Box2[], private people: readonly { x: number; z: number; r: number }[], private zone: Box2, private onChange: () => void, private onDone: () => void) {
    this.drops = new Droplets(sc);
    this.start = player.root.position.clone();
    this.gun = toyGun(0x2fb24a);
    this.gun.position.set(0, -0.05, 0.05);
    player.handR.add(this.gun);
    KIDS.forEach((look, i) => {
      // (un niño de verdad, no un adulto encogido)
      // (los tres primeros, con su VRM de niño si ya está hecho)
      const p = makePerson(i < 3 ? castLook({ ...look, kid: true }, `nino_${i + 1}`) : { ...look, kid: true });
      const x = zone.minX + ((i + 0.5) / KIDS.length) * (zone.maxX - zone.minX);
      p.root.position.set(x, 0, (i % 2 ? 1 : -1) * 1.4);
      const g = toyGun(i % 2 ? 0xe2547a : 0x3b7bd8);
      g.position.set(0, -0.05, 0.05);
      p.handR.add(g);
      sc.add(p.root);
      // (el aviso de que va a disparar: un «!» de tebeo encima de la cabeza; antes, el emoji del sistema)
      const alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTexture(), depthTest: false, transparent: true }));
      alert.scale.setScalar(0.55);
      alert.renderOrder = 5;
      alert.visible = false;
      sc.add(alert);
      this.kids.push({ p, st: {}, goal: p.root.position.clone(), goalT: 0, wet: 0, fireT: 1.6 + i * 0.7, warn: 0, out: false, flinch: 0, dodge: 0, alert });
    });
  }

  /** Un crío no se mete dentro de Azul: si se le echa encima, se queda pegado por fuera. */
  private keepOff(r: THREE.Object3D) {
    const pp = this.player.root.position;
    const dx = r.position.x - pp.x, dz = r.position.z - pp.z, d = Math.hypot(dx, dz), min = 0.62;
    if (d < min && d > 1e-4) {
      r.position.x = pp.x + (dx / d) * min;
      r.position.z = pp.z + (dz / d) * min;
    }
  }

  /** Los críos como bultos redondos (no se les atraviesa). */
  circles(out: { x: number; z: number; r: number }[]) {
    for (const k of this.kids) if (k.p.root.visible) out.push({ x: k.p.root.position.x, z: k.p.root.position.z, r: 0.32 });
  }

  /** El crío que hay que perseguir. */
  nearest() {
    const pp = this.player.root.position;
    let best: THREE.Vector3 | null = null, bd = 1e9;
    for (const k of this.kids) {
      if (k.out) continue;
      const d = k.p.root.position.distanceTo(pp);
      if (d < bd) {
        bd = d;
        best = k.p.root.position;
      }
    }
    return best;
  }

  shoot() {
    if (this.cool > 0 || this.finished) return;
    this.engaged = true;
    this.cool = 0.45;
    this.armT = 0.5;
    const pp = this.player.root.position;
    // Apunta sola al que tiene delante, si lo hay
    let target: (typeof this.kids)[number] | null = null;
    let score = 1e9;
    for (const k of this.kids) {
      if (k.out) continue;
      const q = k.p.root.position;
      const d = Math.hypot(q.x - pp.x, q.z - pp.z);
      const ang = Math.abs(wrap(Math.atan2(q.x - pp.x, q.z - pp.z) - this.walker.facing));
      // (más difícil: hay que encararlos de verdad, la puntería automática solo ayuda un poco y de cerca)
      if (d > 6.2 || ang > 0.42) continue;
      if (d + ang * 2 < score) {
        score = d + ang * 2;
        target = k;
      }
    }
    if (target) this.walker.facing = Math.atan2(target.p.root.position.x - pp.x, target.p.root.position.z - pp.z);
    const f = this.v1.set(Math.sin(this.walker.facing), 0, Math.cos(this.walker.facing));
    const from = this.v2.copy(pp).addScaledVector(f, 0.45).setY(1.22).clone();
    const to = target ? target.p.root.position.clone().setY(0.85) : pp.clone().addScaledVector(f, 7).setY(0.3);
    const time = Math.max(0.2, from.distanceTo(to) / 10.5);
    this.drops.jet(from, to, time, 20);
    audio.knock(0.25, 1400, 0.06);
    if (target) {
      const k = target;
      const moved = k.p.root.position.clone();
      // Los críos espabilados: a veces ven venir el chorro y se apartan de un salto (más si ya van mojados o estás lejos)
      const far = Math.hypot(moved.x - pp.x, moved.z - pp.z) > 3.2;
      if (k.warn <= 0 && Math.random() < (k.wet ? 0.5 : 0.3) + (far ? 0.15 : 0)) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const a = Math.atan2(moved.x - pp.x, moved.z - pp.z) + side * Math.PI / 2;
        const z = this.zone;
        k.goal.set(THREE.MathUtils.clamp(moved.x + Math.sin(a) * 2.6, z.minX, z.maxX), 0, THREE.MathUtils.clamp(moved.z + Math.cos(a) * 2.6, z.minZ, z.maxZ));
        k.goalT = 0.9;
        k.dodge = 0.6;
      }
      this.pending.push({
        t: time,
        run: () => {
          // Si se ha apartado mucho, falla
          if (k.out || k.p.root.position.distanceTo(moved) > 0.75) return;
          k.wet++;
          k.flinch = 0.5;
          this.fx.burst(k.p.root.position.clone().setY(1), 'spray', 10, 1.6, 0.8);
          audio.pop();
          vibrate(18);
          if (k.wet >= WET_NEED) {
            k.out = true;
            this.out++;
            audio.luck();
            // (los toast no se ven en el cómic: la cuenta, como onomatopeya; el contador del HUD dice cuántos)
            comicWord(SIDE.water.out[Math.min(this.out - 1, SIDE.water.out.length - 1)], 'splash');
            this.onChange();
            if (this.out >= KIDS.length) this.finish();
          }
        },
      });
    }
  }

  private finish() {
    this.finished = true;
    this.gun.removeFromParent();
    dialogue(SIDE.water.end, () => {
      this.roaming = true;
      this.onDone();
    });
  }

  /** Ganada la pelea, los críos se quedan por la calle correteando (y se mojan entre ellos de vez en cuando). */
  private roaming = false;
  private roam(dt: number, busy: boolean) {
    const z = this.zone;
    const pp = this.player.root.position;
    for (const k of this.kids) {
      const r = k.p.root;
      k.alert.visible = false;
      if (busy) {
        animatePerson(k.p, dt, 'idle');
        continue;
      }
      k.goalT -= dt;
      const d = Math.hypot(pp.x - r.position.x, pp.z - r.position.z);
      if (k.goalT <= 0 || r.position.distanceTo(k.goal) < 0.6) {
        k.goalT = 2 + Math.random() * 3;
        k.goal.set(THREE.MathUtils.randFloat(z.minX - 8, z.maxX + 8), 0, THREE.MathUtils.randFloat(z.minZ, z.maxZ));
      }
      k.fireT -= dt;
      if (k.fireT <= 0) {
        // Un chorro a otro crío, de juego
        k.fireT = 3 + Math.random() * 4;
        const o = this.kids[(this.kids.indexOf(k) + 1 + Math.floor(Math.random() * (this.kids.length - 1))) % this.kids.length];
        if (o !== k && o.p.root.position.distanceTo(r.position) < 6) {
          this.drops.jet(r.position.clone().setY(0.92), o.p.root.position.clone().setY(0.8), 0.45, 12);
          if (d < 10) audio.knock(0.1, 1300, 0.05);
        }
      }
      const run = d < 2.5 ? 3.6 : 2.8;
      steerTo(r, k.st, k.goal.x, k.goal.z, run, dt, this.people as never, 6, 0.26, undefined, this.colliders as Box2[]);
      this.keepOff(r);
      animatePerson(k.p, dt, 'walk', 0.95);
    }
  }

  update(dt: number, busy: boolean) {
    this.cool -= dt;
    this.drops.update(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      this.pending[i].t -= dt;
      if (this.pending[i].t <= 0) {
        const r = this.pending[i].run;
        this.pending.splice(i, 1);
        r();
      }
    }
    if (this.roaming) return this.roam(dt, busy);
    const pp = this.player.root.position;
    if (!this.engaged && !busy && Math.hypot(pp.x - this.start.x, pp.z - this.start.z) > 1.5) this.engaged = true;
    for (const k of this.kids) {
      const r = k.p.root;
      k.flinch -= dt;
      k.alert.visible = k.warn > 0 && !k.out && !busy;
      if (k.alert.visible) {
        k.p.head.getWorldPosition(k.alert.position);
        k.alert.position.y += 0.55;
        k.alert.scale.setScalar(0.5 + Math.abs(Math.sin(k.warn * 18)) * 0.12);
      }
      if (k.out) {
        // Rendido: se aparta a un lado, celebrando que le han mojado
        animatePerson(k.p, dt, 'cheer');
        r.rotation.y = Math.atan2(pp.x - r.position.x, pp.z - r.position.z);
        continue;
      }
      if (busy) {
        animatePerson(k.p, dt, 'idle');
        continue;
      }
      const d = Math.hypot(pp.x - r.position.x, pp.z - r.position.z);
      k.goalT -= dt;
      if (k.goalT <= 0 || (d < 3 && k.goalT < 0.9)) {
        k.goalT = 1 + Math.random() * 1.2;
        const z = this.zone;
        // Si te acercas, corren en dirección contraria; si no, van a su aire
        const a = d < 4.5 ? Math.atan2(r.position.x - pp.x, r.position.z - pp.z) + (Math.random() - 0.5) * 1.3 : Math.random() * 6.28;
        k.goal.set(THREE.MathUtils.clamp(r.position.x + Math.sin(a) * 4, z.minX, z.maxX), 0, THREE.MathUtils.clamp(r.position.z + Math.cos(a) * 3, z.minZ, z.maxZ));
      }
      if (k.warn > 0) {
        // A punto de disparar: se para y te apunta (se ve venir)
        k.warn -= dt;
        r.rotation.y = Math.atan2(pp.x - r.position.x, pp.z - r.position.z);
        animatePerson(k.p, dt, 'idle');
        k.p.armR.rotation.x = -1.4;
        if (k.warn <= 0) {
          const from = r.position.clone().setY(0.92);
          const land = pp.clone().setY(0.9);
          this.drops.jet(from, land, 0.5, 18);
          audio.knock(0.18, 1300, 0.06);
          this.pending.push({
            t: 0.5,
            run: () => {
              if (Math.hypot(pp.x - land.x, pp.z - land.z) > 1) return;
              this.soaked++;
              this.onChange();
              // Con el agua en la cara, un segundo sin poder disparar
              this.cool = Math.max(this.cool, 1.0);
              this.walker.shake(0.22);
              this.fx.burst(pp.clone().setY(1.5), 'spray', 10, 1.6, 0.8);
              audio.hit();
              vibrate(40);
              comicWord(SIDE.water.soaked, 'splash');
            },
          });
          k.fireT = 1.7 + Math.random() * 2;
        }
        continue;
      }
      if (this.engaged) k.fireT -= dt;
      if (k.fireT <= 0 && d < 8) k.warn = 0.65;
      // Huyendo de ti (y más los ya mojados, o al esquivar) corren más
      k.dodge -= dt;
      const run = k.dodge > 0 ? 5.2 : d < 4.5 ? (k.wet ? 4.3 : 3.8) : 3.1;
      steerTo(r, k.st, k.goal.x, k.goal.z, run, dt, this.people as never, k.dodge > 0 ? 12 : 6, 0.26, undefined, this.colliders as Box2[]);
      this.keepOff(r);
      animatePerson(k.p, dt, 'walk', run > 3.5 ? 1 : 0.9);
    }
  }

  /** La pose de disparar, encima de la animación. */
  pose(dt: number) {
    this.armT -= dt;
    if (!this.finished && this.armT > 0) {
      this.player.armR.rotation.x = -1.45;
      this.player.elbowR.rotation.x = -0.15;
    }
  }

  dispose() {
    this.drops.dispose();
    this.gun.removeFromParent();
    for (const k of this.kids) {
      k.p.root.removeFromParent();
      k.alert.removeFromParent();
    }
    this.kids.length = 0;
  }
}

// ---------------- Capítulo 3: ruta de pinchos en la Laurel ----------------

const PINCHOS: { name: string; icon: string; build: (m: Merger, x: number, y: number, z: number) => void }[] = [
  {
    name: 'Champiñón', icon: '🍄',
    build: (m, x, y, z) => {
      m.add(G.rbox, 0xd9b27a, x, y + 0.02, z, 0, 0, 0, 0.17, 0.035, 0.1);
      for (let i = 0; i < 3; i++) {
        m.add(G.dome, 0xe7dcc6, x, y + 0.045 + i * 0.05, z, 0, 0, 0, 0.1, 0.1, 0.1);
        m.add(G.cyl, 0xcfc0a4, x, y + 0.08 + i * 0.05, z, 0, 0, 0, 0.018, 0.04, 0.018);
      }
      m.add(G.cyl, 0xb9a988, x, y + 0.16, z, 0, 0, 0, 0.006, 0.26, 0.006);
      m.add(G.sphere, 0x8c1f1f, x + 0.04, y + 0.055, z + 0.03, 0, 0, 0, 0.018, 0.012, 0.018);
    },
  },
  {
    name: 'Tortilla', icon: '🍳',
    build: (m, x, y, z) => {
      m.add(G.rbox, 0xd9b27a, x, y + 0.02, z, 0, 0, 0, 0.17, 0.035, 0.1);
      m.add(G.rbox, 0xeec95a, x, y + 0.075, z, 0, 0, 0, 0.14, 0.07, 0.09);
      m.add(G.rbox, 0xc99a3c, x, y + 0.115, z, 0, 0, 0, 0.13, 0.012, 0.085);
      m.add(G.cyl, 0xb9a988, x, y + 0.13, z, 0, 0, 0, 0.006, 0.2, 0.006);
    },
  },
  {
    name: 'Jamón', icon: '🍖',
    build: (m, x, y, z) => {
      m.add(G.rbox, 0xd9b27a, x, y + 0.02, z, 0, 0, 0, 0.17, 0.035, 0.1);
      for (let i = 0; i < 3; i++) m.add(G.rbox, i % 2 ? 0xa83a44 : 0xbc4a50, x + (i - 1) * 0.03, y + 0.05 + i * 0.012, z + (i % 2) * 0.012, 0.2, 0, (i - 1) * 0.3, 0.13, 0.016, 0.08);
      m.add(G.cyl, 0xb9a988, x, y + 0.11, z, 0, 0, 0, 0.006, 0.18, 0.006);
    },
  },
  {
    name: 'Gamba', icon: '🍤',
    build: (m, x, y, z) => {
      m.add(G.rbox, 0xd9b27a, x, y + 0.02, z, 0, 0, 0, 0.17, 0.035, 0.1);
      m.add(new THREE.TorusGeometry(0.045, 0.02, 8, 12, 4.4).rotateX(Math.PI / 2 - 0.5), 0xf07a54, x, y + 0.075, z);
      m.add(G.sphere, 0xf6c04a, x - 0.02, y + 0.05, z + 0.03, 0, 0, 0, 0.05, 0.02, 0.04);
      m.add(G.cyl, 0xb9a988, x, y + 0.12, z, 0, 0, 0, 0.006, 0.18, 0.006);
    },
  },
  {
    name: 'Pimiento', icon: '🌶️',
    build: (m, x, y, z) => {
      m.add(G.rbox, 0xd9b27a, x, y + 0.02, z, 0, 0, 0, 0.17, 0.035, 0.1);
      m.add(G.capsule, 0xb82a22, x, y + 0.06, z, 0, 0, Math.PI / 2, 0.045, 0.1, 0.045);
      m.add(G.capsule, 0x8f1f1a, x, y + 0.09, z + 0.01, 0, 0.2, Math.PI / 2, 0.04, 0.09, 0.04);
      m.add(G.cyl, 0xb9a988, x, y + 0.12, z, 0, 0, 0, 0.006, 0.18, 0.006);
    },
  },
];
// (5.1.0) Un nivel más: cuatro rondas, la última de seis
const PINCHO_ROUNDS = [3, 4, 5, 6];

export class PinchoGame {
  private root = new THREE.Group();
  readonly waiter: Person;
  private items: { obj: THREE.Mesh; at: THREE.Vector3; btn: HTMLButtonElement; k: number }[] = [];
  private t = 0;
  private round = 0;
  private seq: number[] = [];
  private i = 0;
  private asking = false;
  private timers: number[] = [];
  private box: HTMLElement;
  private info: HTMLElement;
  private done = false;
  errors = 0;
  /** Fallos en la ronda de ahora (al cuarto, otra vez desde la primera ronda). */
  private roundFails = 0;

  constructor(sc: THREE.Scene, z: number, private onDone: () => void, defer = false) {
    // Una caseta de las fiestas de San Mateo en plena calle: barra de madera, el camarero detrás, la trasera con
    // estantes de botellas y jamones, el toldo de rayas, el rótulo y una tira de bombillas. Los pinchos, en fila.
    const m = new Merger();
    const y = 1.08;
    const bz = z - 1.3; // la trasera
    for (const sx of [-1.45, 1.45]) {
      m.add(G.box, 0x5a3a22, sx, 1.4, bz, 0, 0, 0, 0.1, 2.8, 0.1); // postes
      m.add(G.box, 0x5a3a22, sx, 1.3, z + 0.32, 0, 0, 0, 0.08, 2.6, 0.08);
      m.add(G.box, 0x6b4a2e, sx, 1.4, (bz + z) / 2, 0, 0, 0, 0.04, 2.6, 1.6); // costados de tablas
    }
    m.add(G.box, 0x6b4a2e, 0, 1.4, bz - 0.04, 0, 0, 0, 2.9, 2.8, 0.05); // trasera de tablas
    for (const sy of [1.25, 1.75, 2.25]) {
      m.add(G.box, 0x4a2c1a, 0, sy, bz + 0.12, 0, 0, 0, 2.6, 0.04, 0.22); // estantes
      for (let b = 0; b < 16; b++) {
        if ((b * 5 + Math.round(sy * 4)) % 7 === 0) continue;
        const hb = 0.24 + ((b * 3) % 3) * 0.03;
        m.add(G.cyl, [0x2f5a3a, 0x6b2a2a, 0x3a2a18, 0x8a6a2a][(b + Math.round(sy * 2)) % 4], -1.2 + b * 0.16, sy + 0.02 + hb / 2, bz + 0.12, 0, 0, 0, 0.065, hb, 0.065);
      }
    }
    for (const jx of [-0.9, -0.5]) m.add(G.capsule, 0x7a3a22, jx, 2.6, bz + 0.25, 0.25, 0, 0, 0.14, 0.2, 0.12); // jamones
    // Toldo de rayas rojas y blancas, inclinado hacia la calle, con su faldón
    for (let k = 0; k < 9; k++) m.add(G.box, k % 2 ? 0xf4efe4 : 0xb4283a, -1.55 + k * 0.3875 + 0.19, 2.72, (bz + z + 0.6) / 2, -0.22, 0, 0, 0.39, 0.03, 2.05);
    for (let k = 0; k < 9; k++) m.add(G.box, k % 2 ? 0xf4efe4 : 0xb4283a, -1.55 + k * 0.3875 + 0.19, 2.42, z + 0.62, 0, 0, 0, 0.39, 0.26, 0.02);
    for (let i = 0; i < 5; i++) {
      m.add(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), [0x2f5a3a, 0x6b2a2a, 0x3a2a18][i % 3], -1.15 + i * 0.09, y + 0.12, z - 0.27);
    }
    // El rótulo, colgado del toldo
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.36),
      new THREE.MeshBasicMaterial({
        map: canvasTex((g, w, h) => {
          g.fillStyle = '#2a1a10';
          g.fillRect(0, 0, w, h);
          g.strokeStyle = '#e8c27a';
          g.lineWidth = 6;
          g.strokeRect(8, 8, w - 16, h - 16);
          g.fillStyle = '#f4e3bf';
          g.font = 'bold 66px Georgia, serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('PINCHOS · VINO', w / 2, h / 2 + 3);
        }, 512, 124),
      }),
    );
    sign.position.set(0, 2.82, z + 0.66);
    sign.rotation.y = Math.PI;
    this.root.add(sign);
    // La tira de bombillas a lo largo del faldón
    const bulb = new THREE.SpriteMaterial({ map: comicBulbTexture(), color: 0xffd38a, alphaTest: 0.5 });
    bulb.userData.comicGlow = true;
    for (let k = 0; k < 11; k++) {
      const b = new THREE.Sprite(bulb);
      b.scale.setScalar(0.05);
      b.position.set(-1.5 + k * 0.3, 2.3 - Math.sin((k / 10) * Math.PI) * 0.06, z + 0.64);
      this.root.add(b);
    }
    m.add(G.box, 0x4a2c1a, 0, 0.53, z, 0, 0, 0, 2.5, 1.06, 0.62);
    m.add(G.box, 0xc9a06a, 0, y - 0.02, z, 0, 0, 0, 2.66, 0.05, 0.76);
    for (const dx of [-1, -0.5, 0, 0.5, 1]) m.add(G.box, 0x38210f, dx, 0.53, z + 0.315, 0, 0, 0, 0.03, 1, 0.01);
    for (let i = 0; i < 2; i++) m.add(new THREE.CylinderGeometry(0.11, 0.09, 0.01, 18), 0xf4f0e6, -1.2 + i * 2.4, y + 0.01, z + 0.18);
    for (let i = 0; i < 5; i++) {
      m.add(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), [0x2f5a3a, 0x6b2a2a, 0x3a2a18][i % 3], -1.15 + i * 0.09, y + 0.12, z - 0.27);
    }
    this.root.add(m.mesh());
    const plate = new THREE.CylinderGeometry(0.135, 0.11, 0.018, 20);
    PINCHOS.forEach((pz, i) => {
      const x = -0.84 + i * 0.42;
      const g = new Merger(false);
      g.add(plate, 0xf7f3ea, 0, 0.01, 0);
      pz.build(g, 0, 0.018, 0);
      const obj = g.mesh();
      obj.position.set(x, y, z + 0.08);
      // (más grandes que de verdad: se reconocen desde detrás de ellos)
      obj.scale.setScalar(1.45);
      this.root.add(obj);
      // Se toca el pincho mismo: el botón es una zona invisible sobre él con su nombre en una etiqueta de papel
      const btn = el('button', 'side-spot pincho-tag') as HTMLButtonElement;
      btn.append(el('span', '', pz.name));
      btn.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.press(i);
      };
      uiRoot().append(btn);
      this.items.push({ obj, at: new THREE.Vector3(x, y + 0.08, z + 0.08), btn, k: 0 });
    });
    sc.add(this.root);
    this.waiter = makePerson(castLook({ skin: 0xe2b08c, shirt: 0xf6f6f2, pants: 0x1a1a1a, hair: 0x2b1d14, hairStyle: 'short', male: true, beard: true }, 'camarero_laurel'));
    this.waiter.root.position.set(0.25, 0, z - 0.72);
    sc.add(this.waiter.root);
    this.box = el('div', 'side-panel');
    this.info = el('div', 'side-info');
    this.box.append(this.info);
    uiRoot().append(this.box);
    this.showButtons(false);
    // (defer: la barra y el camarero ya están, pero la ronda empieza cuando acaba la presentación)
    if (defer) this.box.hidden = true;
    else this.startRound();
  }

  /** Empieza la primera ronda (si se creó con `defer`). */
  begin() {
    this.box.hidden = false;
    this.startRound();
  }

  private showButtons(on: boolean) {
    this.asking = on;
    for (const it of this.items) it.btn.classList.toggle('off', !on);
  }

  private wait(ms: number, f: () => void) {
    this.timers.push(later(f, ms));
  }

  private startRound() {
    const n = PINCHO_ROUNDS[this.round];
    this.seq = [];
    for (let i = 0; i < n; i++) {
      let c = Math.floor(Math.random() * PINCHOS.length);
      if (i && c === this.seq[i - 1]) c = (c + 1) % PINCHOS.length;
      this.seq.push(c);
    }
    this.i = 0;
    this.showButtons(false);
    this.info.textContent = SIDE.pinchos.listen(this.round + 1, PINCHO_ROUNDS.length);
    this.seq.forEach((c, k) => {
      this.wait(700 + k * 1050, () => {
        this.items[c].k = 1;
        audio.chime(c);
        bark('Camarero', PINCHOS[c].name + '!');
      });
    });
    this.wait(700 + n * 1050 + 200, () => {
      document.querySelectorAll('.bark').forEach((b) => b.remove());
      this.info.textContent = SIDE.pinchos.yourTurn(0, n);
      this.showButtons(true);
    });
  }

  private press(c: number) {
    if (!this.asking || this.done) return;
    this.items[c].k = 1;
    if (c !== this.seq[this.i]) {
      this.errors++;
      this.roundFails++;
      this.showButtons(false);
      audio.boo();
      vibrate(40);
      this.info.textContent = '';
      // Más de tres fallos en la misma ronda: se vuelve a empezar desde la primera
      if (this.roundFails > 3) {
        this.round = 0;
        this.roundFails = 0;
        bark('Camarero', SIDE.pinchos.restart);
        this.wait(2400, () => this.startRound());
        return;
      }
      bark('Camarero', SIDE.pinchos.wrong[this.errors % SIDE.pinchos.wrong.length]);
      this.wait(1900, () => this.startRound());
      return;
    }
    audio.pickup();
    vibrate(15);
    this.i++;
    this.info.textContent = SIDE.pinchos.yourTurn(this.i, this.seq.length);
    if (this.i >= this.seq.length) {
      this.showButtons(false);
      this.round++;
      this.roundFails = 0;
      audio.perfect();
      if (this.round >= PINCHO_ROUNDS.length) {
        this.done = true;
        this.info.textContent = SIDE.pinchos.won;
        this.wait(1500, () => {
          this.close();
          dialogue(SIDE.pinchos.end, this.onDone);
        });
      } else {
        this.info.textContent = '';
        comicWord(SIDE.pinchos.good, 'perfect');
        this.wait(1300, () => this.startRound());
      }
    }
  }

  update(dt: number, camera: THREE.Camera) {
    this.t += dt;
    animatePerson(this.waiter, dt, 'talk');
    const W = window.innerWidth, H = window.innerHeight;
    const v = new THREE.Vector3();
    for (const it of this.items) {
      it.k = Math.max(0, it.k - dt * 1.7);
      it.obj.position.y = 1.08 + it.k * 0.16;
      it.obj.scale.setScalar(1.45 * (1 + it.k * 0.28));
      v.copy(it.at).project(camera);
      it.btn.style.left = `${((v.x + 1) / 2) * W}px`;
      it.btn.style.top = `${((1 - v.y) / 2) * H - 8}px`;
    }
  }

  private close() {
    this.timers.forEach((t) => clearTimeout(t));
    for (const it of this.items) it.btn.remove();
    this.box.remove();
    document.querySelectorAll('.bark').forEach((b) => b.remove());
  }

  dispose() {
    this.close();
    this.root.removeFromParent();
    this.waiter.root.removeFromParent();
  }
}

// ---------------- Capítulo 4: las cervezas sin derramar ----------------

export const BEERS_NEED = 2;

export class BeerRun {
  /** done: ya se las ha dado (a partir de ahí, chocar con alguien no tira nada). */
  stage: 'toBar' | 'carry' | 'done' = 'toBar';
  private tray = new THREE.Group();
  private cups: THREE.Object3D[] = [];
  cupsLeft = 3;
  private level = 0;
  private pvx = 0;
  private pvz = 0;
  private post: (() => void) | null = null;
  private meter: HTMLElement;
  private fill: HTMLElement;
  private cross: { p: Person; z: number; x0: number; x1: number; u: number; v: number; hit: number }[] = [];
  private tilt = new THREE.Vector2();
  rounds = 0;
  /** Quien se acaba de chocar con Gas (para que su bocadillo salga de él: Level3.speakerPoint). */
  lastBump: Person | null = null;

  /** Las cervezas son para Azul (estaban los dos solos): se las lleva hasta su sitio del pasillo. */
  constructor(sc: THREE.Scene, private gas: Person, private walker: Walker, private fx: Particles, readonly friendAt: THREE.Vector3, aisleX: number, zs: number[], private onChange: () => void) {
    // (sin bandeja, que no es camarero: una en la mano izquierda y dos juntas en la derecha, delante del pecho)
    const cup = new Merger(false)
      .add(new THREE.CylinderGeometry(0.04, 0.032, 0.13, 12), 0xe9b53a, 0, 0, 0)
      .add(new THREE.CylinderGeometry(0.041, 0.041, 0.022, 12), 0xfffaf0, 0, 0.07, 0)
      .mesh();
    for (const x of [-0.115, 0.17, -0.215]) {
      const c = cup.clone();
      c.position.set(x, 0, 0.02);
      this.tray.add(c);
      this.cups.push(c);
    }
    this.tray.visible = false;
    sc.add(this.tray);
    // Gente que cruza el pasillo: hay que esquivarla
    const looks: PersonLook[] = [
      { skin: 0xf0c8a6, shirt: 0xb4364c, pants: 0x222222, hair: 0x6b3f22, hairStyle: 'straight' },
      { skin: 0xd9a27c, shirt: 0x3a6a5a, pants: 0x2a2a2a, hair: 0x1f1610, hairStyle: 'short', male: true },
      { skin: 0xf3d2b6, shirt: 0x5a4a78, pants: 0x3b4a6b, hair: 0x9a6a3a, hairStyle: 'pony' },
      { skin: 0xe2b08c, shirt: 0xd8cfc0, pants: 0x222222, hair: 0x3a2414, hairStyle: 'short', male: true },
    ];
    zs.forEach((z, i) => {
      const p = makePerson(looks[i % looks.length]);
      const x0 = aisleX - 2.6, x1 = aisleX + 2.6;
      p.root.position.set(x0, 0, z);
      sc.add(p.root);
      this.cross.push({ p, z, x0, x1, u: i * 0.31, v: 0.26 + (i % 3) * 0.05, hit: 0 });
    });
    this.meter = el('div', 'tray-meter');
    this.fill = el('div', 'tray-fill');
    this.meter.append(this.fill);
    this.meter.hidden = true;
    uiRoot().append(this.meter);
  }

  /** En la barra: tres cervezas, en las manos. */
  pick() {
    this.stage = 'carry';
    this.rounds++;
    this.cupsLeft = 3;
    this.level = 0;
    this.pvx = this.pvz = 0;
    this.cups.forEach((c) => (c.visible = true));
    this.tray.visible = true;
    this.meter.hidden = false;
    this.walker.speed = 3.5;
    audio.pickup();
    if (this.gas.rig && !this.post) {
      const t = new THREE.Vector3(), pole = new THREE.Vector3();
      const r = this.gas.rig;
      this.post = () => {
        if (!this.tray.visible) return;
        this.tray.updateWorldMatrix(true, false);
        for (const [side, sx] of [['Left', 1], ['Right', -1]] as const) {
          // (la mano agarra el vaso por detrás: la izquierda, el suyo; la derecha, entre los dos)
          t.set(sx > 0 ? 0.17 : -0.165, -0.01, -0.035).applyMatrix4(this.tray.matrixWorld);
          r.bones.get(side + 'Arm')!.getWorldPosition(pole);
          pole.y -= 0.5;
          twoBone(r.bones.get(side + 'Arm')!, r.bones.get(side + 'ForeArm')!, r.bones.get(side + 'Hand')!, t, pole, 1);
        }
      };
      rigPost.add(this.post);
    }
  }

  /** Vuelve a la barra (no han llegado suficientes). */
  reset() {
    this.stage = 'toBar';
    this.tray.visible = false;
    this.meter.hidden = true;
    this.walker.speed = WALK_SPEED; // la velocidad normal del jugador (core/walker.ts)
  }

  private spill() {
    this.cupsLeft--;
    this.level = 0.42;
    // (primero la que va suelta en la derecha, luego la de la izquierda)
    const c = [this.cups[2], this.cups[1], this.cups[0]].find((x) => x.visible);
    if (c) c.visible = false;
    // (salpicadura dibujada con su tinta: el emoji de la cerveza era el del sistema)
    this.fx.burst(this.tray.position.clone(), '💥', 5, 1.6, 0.6);
    comicWord('¡CHOF!', 'splash');
    audio.hit();
    vibrate(60);
    this.walker.shake(0.2);
    this.onChange();
    // (los avisos los dice Gas: los letreros sueltos no se ven en el tebeo)
    if (this.cupsLeft <= 0) {
      bark('Gas', SIDE.beers.empty);
      this.reset();
      this.onChange();
    } else bark('Gas', SIDE.beers.spilled[Math.min(this.cupsLeft - 1, 1)]);
  }

  update(dt: number, busy: boolean) {
    const pp = this.gas.root.position;
    for (const c of this.cross) {
      const live = !busy;
      c.hit -= dt;
      if (live) c.u += dt * c.v;
      const k = (Math.sin(c.u * 2.2) + 1) / 2;
      const x = c.x0 + (c.x1 - c.x0) * k;
      const dx = x - c.p.root.position.x;
      c.p.root.position.x = x;
      // (se da la vuelta girando, no de golpe)
      if (Math.abs(dx) > 1e-4) c.p.root.rotation.y += wrap((dx > 0 ? Math.PI / 2 : -Math.PI / 2) - c.p.root.rotation.y) * Math.min(1, dt * 7);
      animatePerson(c.p, dt, 'walk', 0.6);
      if (this.stage === 'carry' && c.hit <= 0 && Math.hypot(pp.x - x, pp.z - c.z) < 0.85) {
        c.hit = 1.4;
        this.level += 0.62;
        this.lastBump = c.p;
        bark('Uno que pasa', SIDE.beers.bump);
        audio.knock(0.4, 240, 0.08);
      }
    }
    if (this.stage !== 'carry') return;
    // Cuanto más brusco el cambio de velocidad y cuanto más contra la gente, más se mueve el líquido
    const vx = this.walker.vx, vz = this.walker.vz;
    const ax = dt > 0 ? (vx - this.pvx) / dt : 0, az = dt > 0 ? (vz - this.pvz) / dt : 0;
    this.pvx = vx;
    this.pvz = vz;
    const acc = Math.hypot(ax, az);
    if (!busy) {
      this.level += Math.max(0, acc - 13) * dt * 0.07;
      if (this.walker.bump) this.level += Math.min(0.3, this.walker.bump * 0.09);
      this.level = Math.max(0, this.level - dt * 0.26);
      if (this.level >= 1) this.spill();
    }
    this.fill.style.width = `${Math.min(100, this.level * 100)}%`;
    this.fill.style.background = this.level > 0.7 ? '#e2543a' : this.level > 0.4 ? '#f4c95d' : '#5fcf80';
    // Los vasos: delante del pecho, en las manos, y se inclinan según frenas y giras
    const f = this.walker.facing;
    const lean = Math.min(1, this.level);
    this.tilt.x += (THREE.MathUtils.clamp(az * 0.012, -0.14, 0.14) + Math.sin(performance.now() * 0.019) * lean * 0.08 - this.tilt.x) * Math.min(1, dt * 8);
    this.tilt.y += (THREE.MathUtils.clamp(-ax * 0.012, -0.14, 0.14) + Math.cos(performance.now() * 0.023) * lean * 0.08 - this.tilt.y) * Math.min(1, dt * 8);
    this.tray.position.set(pp.x + Math.sin(f) * 0.36, 1.12, pp.z + Math.cos(f) * 0.36);
    this.tray.rotation.set(this.tilt.x, f, this.tilt.y);
  }

  dispose() {
    if (this.post) rigPost.delete(this.post);
    this.tray.removeFromParent();
    this.meter.remove();
    for (const c of this.cross) c.p.root.removeFromParent();
    this.cross.length = 0;
  }

  /** Entregadas: los que cruzan y la bandeja se van, y ya no se puede derramar nada. */
  finish() {
    this.stage = 'done';
    this.tray.visible = false;
    this.meter.remove();
    if (this.post) rigPost.delete(this.post);
    this.post = null;
    for (const c of this.cross) c.p.root.removeFromParent();
    this.cross.length = 0;
    this.walker.speed = WALK_SPEED; // la velocidad normal del jugador (core/walker.ts)
  }
}

// ---------------- Capítulo 5: hacer la rana con piedras ----------------

export const GAS_SKIPS = 5;

export class StoneSkip {
  scene = new THREE.Scene();
  private sky: Sky;
  private sun: Sun;
  private azul: Person;
  private gas: Person;
  private stone: THREE.Mesh;
  private rings: { m: THREE.Mesh; t: number }[] = [];
  private flight: { hops: { x: number; z: number; x2: number; z2: number; dur: number; h: number }[]; i: number; t: number; onEnd: () => void } | null = null;
  private t = 0;
  private throwT = 0;
  private thrower: Person;
  private chip: HTMLElement;
  private count = 0;
  private tries = 0;
  private finished = false;
  private camLook = new THREE.Vector3(0, 0.8, 30);
  /** El primer fotograma pone la cámara en su sitio (venía de la carretera: cruzaba el mapa y salían líneas de velocidad). */
  private first = true;

  /**
   * Antes de tirar, buscar piedras planas por la losa (paso nuevo, [inventado]): andando, con el botón al lado de
   * cada una; las redondas no valen. hunt: los mandos del nivel (sin ellos, se tira directamente).
   */
  private hunt: { input: Input; hud: Hud } | null;
  private hunting = false;
  private walker: Walker | null = null;
  private rockCircles: Circle[] = [];
  private pebbles: { m: THREE.Mesh; flat: boolean; got: boolean }[] = [];
  private found = 0;
  private huntT = 0;
  private lost = new Lost();
  private groundAt: (x: number, z: number) => number = () => 0.55;

  /** looks: la ropa del día (en el cap. 5, el conjunto de moto). */
  constructor(private onDone: () => void, looks: { azul?: PersonLook; gas?: PersonLook } = {}, hunt: { input: Input; hud: Hud } | null = null) {
    this.hunt = hunt;
    const sc = this.scene;
    // La misma tarde que en la carretera (antes, hora dorada en la carretera y mediodía aquí): sol alto a la espalda
    // y el reparto de la luz de ambiente del cap. 1
    sc.userData.hemiScale = 0.35;
    const sunDir = new THREE.Vector3(0.45, 0.75, -0.48).normalize();
    sc.fog = new THREE.Fog(0xcfe2ee, 110, 520);
    this.sky = new Sky({ top: 0x2a6fd0, mid: 0x7fbdf2, bottom: 0xdcebf4, clouds: { count: 4, tint: 0xffffff }, avoid: sunDir });
    sc.add(this.sky.group);
    sc.add(new THREE.HemisphereLight(0xcfe6ff, 0x5a5048, 1.0));
    this.sun = new Sun(sc, 0xfff0d6, 2.1, sunDir, 22);
    const sea = makeSea([900, 900], 0x12577f, sunDir, {});
    sea.position.y = 0;
    sc.add(sea);
    // Cap de Creus: pizarra oscura y roca retorcida, con matas de sal
    const m = new Merger();
    const SLATE = [0x7a7468, 0x8c8578, 0x696459, 0x9a9284];
    m.add(G.rock2, SLATE[0], 0, -0.45, -4.2, 0, 0.3, 0, 13, 2.4, 11);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.399, r = 2 + (i % 9) * 1.1;
      const x = Math.cos(a) * r, z = -5 + Math.sin(a) * r * 0.7;
      const s = 0.5 + (i % 5) * 0.34;
      if (z > -1.1) continue;
      m.add(i % 2 ? G.rock : G.crag, SLATE[i % 4], x, 0.02 + (i % 3) * 0.18, z, i * 0.3, i, 0, s * 1.5, s * 0.7, s);
      this.rockCircles.push({ x, z, r: s * 0.62 + 0.15 });
    }
    // Los dos brazos de la cala y el cabo del fondo
    for (let i = 0; i < 34; i++) {
      const side = i % 2 ? 1 : -1;
      const z = -2 + i * 3.6;
      const x = side * (11 + Math.sin(i * 1.4) * 2.4 + i * 0.55);
      const s = 3.4 + (i % 4) * 1.8;
      m.add(i % 3 ? G.rock2 : G.rock, SLATE[i % 4], x, s * 0.2, z, 0, i, 0, s * 1.5, s * (0.9 + (i % 3) * 0.3), s * 1.4);
      // (la mata, hundida en lo alto de la roca: más arriba o hacia el borde quedaba flotando)
      if (i % 3 === 0) m.add(G.bush, 0x5d6b3a, x, s * 0.52, z, 0, i, 0, 1.6, 0.65, 1.6);
    }
    for (let i = 0; i < 18; i++) m.add(G.rock2, SLATE[i % 4], -80 + i * 11, 3 + (i % 3) * 3, 210 + Math.sin(i) * 16, 0, i, 0, 22, 12 + (i % 4) * 5, 22);
    for (let i = 0; i < 16; i++) {
      const x = -5 + i * 0.7, z = -0.7 + Math.sin(i * 2.1) * 0.25;
      m.add(G.crag, SLATE[i % 4], x, 0.05, z, 0, i, 0, 0.7, 0.28, 0.5);
    }
    const rocks = m.mesh();
    sc.add(rocks);
    this.azul = makePerson(looks.azul ?? MARGAUX_LOOK);
    this.gas = makePerson(looks.gas ?? MARC_LOOK);
    // De pie sobre la losa, medida: los pies donde está la roca de verdad (antes, a 0,55 a ojo)
    rocks.updateMatrixWorld(true);
    const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 10);
    const groundAt = (x: number, z: number) => {
      down.ray.origin.set(x, 5, z);
      // (acotado: si el rayo diera en el canto de una roca suelta, que no los suba encima)
      return THREE.MathUtils.clamp(down.intersectObject(rocks, false)[0]?.point.y ?? 0.55, 0.4, 0.8);
    };
    this.groundAt = groundAt;
    this.azul.root.position.set(-0.5, groundAt(-0.5, -1.9), -1.9);
    this.gas.root.position.set(0.55, groundAt(0.55, -1.9), -1.9);
    sc.add(this.azul.root, this.gas.root);
    this.thrower = this.gas;
    this.stone = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 7).scale(1, 0.4, 1), new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.75 }));
    this.stone.visible = false;
    sc.add(this.stone);
    applyShadows(sc);
    settleAmbient(sc);
    this.chip = el('div', 'side-count');
    this.chip.hidden = true;
    uiRoot().append(this.chip);
    cinema.stop();
    if (this.hunt) this.buildPebbles();
    later(() => dialogue(SIDE.stones.start, () => (this.hunt ? this.startHunt() : this.gasThrow())), 700);
  }

  /** Tres piedras planas y dos redondas, por los huecos de la losa entre las rocas. */
  private buildPebbles() {
    const spots: [number, number, boolean][] = [];
    const free = (x: number, z: number) => this.rockCircles.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + 0.35) && spots.every(([a, b]) => Math.hypot(x - a, z - b) > 2.2);
    // Puntos candidatos de la losa (determinista: siempre los mismos), unas planas lejos de donde empieza ella
    const cand: [number, number][] = [];
    for (let i = 0; i < 160; i++) {
      const a = i * 2.17 + 0.6, r = 1.6 + (i % 13) * 0.42;
      const x = Math.cos(a) * r * 1.1, z = -4.6 + Math.sin(a) * r * 0.62;
      if (z > -1.4 || z < -9 || Math.abs(x) > 6.2) continue;
      cand.push([x, z]);
    }
    for (const [x, z] of cand) {
      if (spots.length >= 5) break;
      if (!free(x, z)) continue;
      // (las planas, mejor no pegadas a donde empieza: que haya que buscarlas)
      const flat = spots.filter((p) => p[2]).length < 3 ? Math.hypot(x + 0.5, z + 1.9) > 2.4 : false;
      if (!flat && spots.filter((p) => !p[2]).length >= 2) continue;
      spots.push([x, z, flat]);
    }
    for (const [x, z, flat] of spots) {
      const g = flat ? new THREE.CylinderGeometry(0.13, 0.15, 0.045, 14) : new THREE.SphereGeometry(0.12, 12, 9).scale(1, 0.82, 0.92);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: flat ? 0xb3ab9c : 0x8f887c, roughness: 0.8 }));
      m.position.set(x, this.groundAt(x, z) + (flat ? 0.03 : 0.08), z);
      m.rotation.set(flat ? 0.08 : 0, x * 3, flat ? -0.05 : 0);
      m.castShadow = true;
      this.scene.add(m);
      this.pebbles.push({ m, flat, got: false });
    }
  }

  /** Ella se da la vuelta y busca por la losa; él espera en la orilla. */
  private startHunt() {
    this.hunting = true;
    this.found = 0;
    this.huntT = 0;
    this.lost.reset();
    this.walker = new Walker(this.azul.root.position);
    this.walker.yaw = this.walker.facing = Math.PI;
    this.walker.canJump = false;
    this.walker.speed = 3;
    this.chip.hidden = false;
    this.chip.textContent = `🪨 0/3`;
    this.hunt!.input.reset();
  }

  private pick(p: { m: THREE.Mesh; flat: boolean; got: boolean }) {
    p.got = true;
    p.m.visible = false;
    this.huntT = 0;
    if (!p.flat) {
      audio.boo();
      bark('Gas', SIDE.stones.round);
      return;
    }
    this.found++;
    audio.pickup();
    vibrate(20);
    this.chip.textContent = `🪨 ${this.found}/3`;
    bark('Margaux', SIDE.stones.flat[Math.min(this.found - 1, 2)]);
    if (this.found < 3) return;
    // Las tres: de vuelta a la orilla, a tirar
    this.hunting = false;
    this.hunt!.hud.setAction(null);
    this.hunt!.hud.setArrow(null);
    later(() => {
      this.walker = null;
      this.azul.root.position.set(-0.5, this.groundAt(-0.5, -1.9), -1.9);
      this.azul.root.rotation.y = 0;
      this.first = true;
      this.gasThrow();
    }, 1300);
  }

  private updateHunt(dt: number, camera: THREE.Camera) {
    const w = this.walker!;
    const { input, hud } = this.hunt!;
    const pp = this.azul.root.position;
    w.turn(input.consumeCam());
    const mag = this.hunting ? w.move(dt, input.axes(), [], { minX: -6.6, maxX: 6.6, minZ: -9.6, maxZ: -1.3 }, this.rockCircles) : 0;
    pp.y = this.groundAt(pp.x, pp.z);
    this.azul.root.rotation.y = w.facing;
    animatePerson(this.azul, dt, mag > 0.03 ? 'walk' : 'idle', mag, w.walk, w);
    // La piedra que tienes a los pies, con su botón
    let near: (typeof this.pebbles)[number] | null = null;
    let bd = 0.95;
    for (const p of this.pebbles) {
      if (p.got) continue;
      const d = Math.hypot(pp.x - p.m.position.x, pp.z - p.m.position.z);
      if (d < bd) {
        bd = d;
        near = p;
      }
    }
    if (this.hunting) {
      hud.setAction(near ? '🪨' : null, !!near);
      if (near && input.consumeAction()) this.pick(near);
      // Si tarda, Gas le da una pista; a los 40 s sin encontrar nada, la flecha a la piedra plana más cercana
      if ((this.huntT += dt) > 24) {
        this.huntT = 0;
        bark('Gas', SIDE.stones.hint);
      }
      const goal = this.pebbles.filter((p) => p.flat && !p.got).sort((a, b) => pp.distanceTo(a.m.position) - pp.distanceTo(b.m.position))[0];
      if (this.lost.tick(`stones${this.found}`, dt, false) && goal && pp.distanceTo(goal.m.position) > 1.6) {
        const ang = Math.atan2(goal.m.position.x - pp.x, goal.m.position.z - pp.z);
        hud.setArrow(-Math.atan2(Math.sin(ang - w.yaw), Math.cos(ang - w.yaw)));
      } else hud.setArrow(null);
    }
    w.camera(camera, dt, [], 4.2, 2.4);
  }

  private path(x0: number, skips: number) {
    const hops: { x: number; z: number; x2: number; z2: number; dur: number; h: number }[] = [];
    let z = -1.2, x = x0, len = 7.5;
    const drift = (Math.random() - 0.5) * 0.14;
    // El primer tramo cae de la mano; luego, botes cada vez más cortos
    for (let i = 0; i <= skips; i++) {
      const z2 = z + len, x2 = x + drift * len;
      hops.push({ x, z, x2, z2, dur: 0.18 + len * 0.045, h: i === 0 ? 0.55 : Math.max(0.06, 0.1 * len * 0.55) });
      x = x2;
      z = z2;
      len *= 0.78;
    }
    return hops;
  }

  private launch(p: Person, skips: number, onEnd: () => void) {
    this.thrower = p;
    this.throwT = 0.55;
    this.count = 0;
    this.chip.hidden = false;
    this.chip.textContent = '🪨 0';
    audio.whoosh();
    later(() => {
      this.stone.visible = true;
      this.flight = { hops: this.path(p.root.position.x, skips), i: 0, t: 0, onEnd };
    }, 220);
  }

  private gasThrow() {
    this.launch(this.gas, GAS_SKIPS, () => {
      dialogue(SIDE.stones.gasDone, () => this.playerThrow());
    });
  }

  private playerThrow() {
    const slow = 1 + this.tries * 0.12;
    timingGauge(
      {
        title: SIDE.stones.angle,
        duration: 1.25 * slow,
        button: '🪨 Agacharse',
        zones: [
          { to: 0.3, label: 'Muy alto', color: '#c76a4a' },
          { to: 0.62, label: 'Rasante', color: '#5fcf80', good: true },
          { to: 1, label: 'Al agua', color: '#c76a4a' },
        ],
      },
      (qa) => {
        timingGauge(
          {
            title: SIDE.stones.power,
            duration: 1 * slow,
            button: '💪 ¡Lanzar!',
            zones: [
              { to: 0.5, label: 'Flojo', color: '#c76a4a' },
              { to: 0.82, label: 'Fuerte', color: '#5fcf80', good: true },
              { to: 1, label: 'Demasiado', color: '#c76a4a' },
            ],
          },
          (qf) => {
            const skips = Math.max(1, Math.round(1.6 + qa * 3 + qf * 3));
            this.tries++;
            this.launch(this.azul, skips, () => this.judge(skips));
          },
        );
      },
    );
  }

  private judge(skips: number) {
    if (skips > GAS_SKIPS) {
      this.finished = true;
      audio.fanfare();
      this.fxWin();
      dialogue(SIDE.stones.win(skips), () => {
        this.onDone();
      });
    } else {
      audio.boo();
      dialogue(SIDE.stones.lose(skips, this.tries), () => this.playerThrow());
    }
  }

  private fxWin() {
    this.chip.textContent = '🏆 ' + this.chip.textContent;
  }

  /** Onda del bote: aro blanco plano con su raya de tinta por fuera, como las ondas dibujadas del tebeo. */
  private splash(x: number, z: number) {
    const g = new THREE.RingGeometry(0.1, 0.18, 24).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, 0.05, z);
    m.userData.noCast = true;
    const ink = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.205, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x2b2233, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    );
    ink.position.y = 0.002;
    m.add(ink);
    this.scene.add(m);
    this.rings.push({ m, t: 0 });
  }

  update(dt: number, camera: THREE.Camera) {
    this.t += dt;
    if (this.walker && this.hunt) {
      this.updateHunt(dt, camera);
      animatePerson(this.gas, dt, 'idle');
      this.sun.follow(new THREE.Vector3(0, 0, 8));
      this.sky.update(camera, dt);
      return;
    }
    const f = this.flight;
    if (f) {
      const h = f.hops[f.i];
      f.t += dt;
      const k = Math.min(1, f.t / h.dur);
      this.stone.position.set(THREE.MathUtils.lerp(h.x, h.x2, k), 0.04 + (f.i === 0 ? THREE.MathUtils.lerp(1.2, 0, k) : 0) + Math.sin(k * Math.PI) * h.h, THREE.MathUtils.lerp(h.z, h.z2, k));
      this.stone.rotation.y += dt * 24;
      if (k >= 1) {
        this.splash(h.x2, h.z2);
        f.i++;
        f.t = 0;
        if (f.i < f.hops.length) {
          this.count++;
          this.chip.textContent = `🪨 ${this.count}`;
          audio.knock(0.35, 900 + this.count * 90, 0.05);
        } else {
          // Se hunde
          audio.pop();
          this.stone.visible = false;
          this.flight = null;
          const end = f.onEnd;
          later(end, 900);
        }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      r.m.scale.setScalar(1 + r.t * 7);
      (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - r.t * 0.7);
      const ink = r.m.children[0] as THREE.Mesh | undefined;
      if (ink) (ink.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 - r.t * 0.5);
      if (r.t > 1.25) {
        r.m.removeFromParent();
        r.m.geometry.dispose();
        (r.m.material as THREE.Material).dispose();
        if (ink) {
          ink.geometry.dispose();
          (ink.material as THREE.Material).dispose();
        }
        this.rings.splice(i, 1);
      }
    }
    this.throwT -= dt;
    for (const [p, o] of [[this.gas, this.azul], [this.azul, this.gas]] as const) {
      const me = p === this.thrower && this.throwT > 0;
      animatePerson(p, dt, this.finished ? (p === this.azul ? 'cheer' : 'idle') : 'idle');
      if (me) {
        // Lanzamiento de costado: atrás y barrido hacia delante
        const k = 1 - this.throwT / 0.55;
        const swing = k < 0.45 ? THREE.MathUtils.lerp(0, 1.4, k / 0.45) : THREE.MathUtils.lerp(1.4, -1.5, (k - 0.45) / 0.55);
        p.armR.rotation.x = swing * 0.9 - 0.5;
        p.armR.rotation.z = -0.9;
        p.body.rotation.x = 0.2;
      }
      void o;
    }
    // La cámara, detrás de los dos, siguiendo un poco la piedra
    const cam = camera as THREE.PerspectiveCamera;
    if (this.first) {
      this.first = false;
      cam.position.set(0.7, 2.5, -7);
      this.camLook.set(0, 0.6, 28);
    }
    const z = this.flight ? this.stone.position.z : 22;
    this.camLook.lerp(new THREE.Vector3(this.flight ? this.stone.position.x : 0, 0.6, Math.min(40, z + 6)), 1 - Math.exp(-dt * 2.4));
    cam.position.lerp(new THREE.Vector3(0.7, 2.5, -7), 1 - Math.exp(-dt * 4));
    cam.lookAt(this.camLook);
    this.sun.follow(new THREE.Vector3(0, 0, 8));
    this.sky.update(camera, dt);
  }

  /** Dónde habla cada uno (para que su bocadillo salga de su cabeza y no de la de la moto, que está en otra escena). */
  speakerPoint(who: string) {
    const p = /^(Gas|Marc)$/.test(who) ? this.gas : /^(Azul|Margaux)$/.test(who) ? this.azul : null;
    if (!p) return null;
    const head = p.rig?.bones.get('Head') ?? p.head;
    const out = head.getWorldPosition(new THREE.Vector3());
    out.y += 0.32;
    return out;
  }

  /** En pantalla (la cámara mira al mar, hacia +z), Gas queda a la izquierda y ella a la derecha: cada globo, a su lado. */
  speakerSide(who: string): 'l' | 'r' | undefined {
    return /^(Gas|Marc)$/.test(who) ? 'l' : /^(Azul|Margaux)$/.test(who) ? 'r' : undefined;
  }

  dispose() {
    this.chip.remove();
    document.querySelectorAll('.gauge').forEach((g) => g.remove());
    disposeScene(this.scene);
    // (fuera de la escena: si no, el esqueleto de los dos se seguía animando cada fotograma hasta salir del capítulo)
    this.azul.root.removeFromParent();
    this.gas.root.removeFromParent();
  }
}

// ---------------- Capítulo 6: lanzar avellanes ----------------

export const NUTS_NEED = 6;
let targetTex: THREE.Texture | null = null;
function targetTexture() {
  if (targetTex) return targetTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  // Diana de tebeo: aros de color plano y su contorno de tinta (era un degradado de aros sin borde)
  for (const [r, col] of [[56, '#ffffff'], [44, '#d9352b'], [31, '#ffffff'], [18, '#d9352b']] as const) {
    x.fillStyle = col;
    x.beginPath();
    x.arc(64, 64, r, 0, 7);
    x.fill();
  }
  x.strokeStyle = '#2a1a2e';
  x.lineWidth = 7;
  x.beginPath();
  x.arc(64, 64, 57, 0, 7);
  x.stroke();
  x.lineWidth = 3;
  for (const r of [44, 31, 18]) {
    x.beginPath();
    x.arc(64, 64, r, 0, 7);
    x.stroke();
  }
  targetTex = new THREE.CanvasTexture(c);
  targetTex.colorSpace = THREE.SRGBColorSpace;
  return targetTex;
}
const BAL: PersonLook[] = [
  { skin: 0xf0c8a6, shirt: 0xf6f6f2, pants: 0x25304a, hair: 0x4a2c18, hairStyle: 'long', shorts: true },
  { skin: 0xdcae88, shirt: 0xf6f6f2, pants: 0x25304a, hair: 0x1c1410, hairStyle: 'short', male: true },
  { skin: 0xf3d2b6, shirt: 0xf6f6f2, pants: 0x3b4a6b, hair: 0xa8743c, hairStyle: 'pony' },
  { skin: 0xe2b08c, shirt: 0xf6f6f2, pants: 0x25304a, hair: 0x2b1d14, hairStyle: 'short', male: true, beard: true },
];

export class NutThrow {
  private folk: { p: Person; x: number; goal: number; goalZ: number; stop: number; fire: number; hit: number; warn: number; mark: THREE.Sprite }[] = [];
  /** En la calle (Sant Joan): la gente anda por una zona del suelo, no por un balcón. */
  private street: { box: { minX: number; maxX: number; minZ: number; maxZ: number }; ground: (x: number, z: number) => number } | null = null;
  private nuts: { m: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; onLand: () => void; h: number }[] = [];
  private pool: THREE.Mesh[] = [];
  private rings: { m: THREE.Mesh; t: number; dur: number }[] = [];
  private rail: THREE.Mesh | null = null;
  private cool = 0;
  private armT = 0;
  private z: number;
  private y = 5.29;
  private nutGeo = new THREE.SphereGeometry(0.055, 8, 6);
  private nutMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2c, roughness: 0.55 });
  private ringGeo = new THREE.RingGeometry(0.42, 0.54, 24).rotateX(-Math.PI / 2);
  hits = 0;
  pelted = 0;
  finished = false;

  /**
   * opts.rail: false si el balcón ya tiene su barandilla. opts.street: en vez de un balcón, gente de la calle que
   * anda por esa zona del suelo (Sant Joan: las avellanes se tiran entre la gente, por el Born).
   */
  constructor(private sc: THREE.Scene, private player: Person, private walker: Walker, private fx: Particles, private x0: number, private x1: number, wallZ: number, private onChange: () => void, private onDone: () => void, opts: { rail?: boolean; street?: { box: { minX: number; maxX: number; minZ: number; maxZ: number }; ground: (x: number, z: number) => number } } = {}) {
    this.z = wallZ + 0.84;
    this.street = opts.street ?? null;
    if (opts.rail !== false && !this.street) {
      const m = new Merger();
      const rz = wallZ + 1.08;
      const IRON = 0x1e1e1e;
      m.add(G.box, IRON, (x0 + x1) / 2, this.y + 0.95, rz, 0, 0, 0, x1 - x0 + 0.8, 0.06, 0.07);
      m.add(G.box, IRON, (x0 + x1) / 2, this.y + 0.08, rz, 0, 0, 0, x1 - x0 + 0.8, 0.05, 0.05);
      // (barrotes de 3,5 cm: con 1,8 la tinta temblaba)
      for (let x = x0 - 0.4; x <= x1 + 0.4; x += 0.17) m.add(G.box, IRON, x, this.y + 0.5, rz, 0, 0, 0, 0.035, 0.86, 0.035);
      this.rail = m.mesh();
      sc.add(this.rail);
    }
    BAL.forEach((l, i) => {
      const p = makePerson(l, 1.12);
      const x = x0 + ((i + 0.5) / BAL.length) * (x1 - x0);
      p.root.position.set(x, this.y, this.z);
      if (this.street) {
        const b = this.street.box;
        const zx = b.minZ + ((i % 2) + 0.5) * ((b.maxZ - b.minZ) / 2);
        p.root.position.set(b.minX + ((i + 0.5) / BAL.length) * (b.maxX - b.minX), 0, zx);
        p.root.position.y = this.street.ground(p.root.position.x, zx);
      }
      sc.add(p.root);
      // Una diana encima de cada uno: brilla cuando está parado, que es cuando hay que tirar
      const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: targetTexture(), transparent: true, depthTest: false, fog: false }));
      mark.scale.setScalar(0.85);
      mark.position.set(p.root.position.x, p.root.position.y + 2.55, p.root.position.z);
      mark.userData.noCast = true;
      sc.add(mark);
      this.folk.push({ p, x, goal: p.root.position.x, goalZ: p.root.position.z, stop: 0.8 + i * 0.5, fire: 1.8 + i * 1.3, hit: 0, warn: 0, mark });
    });
  }

  /** Hacia dónde mirar: el más cercano. */
  nearest() {
    const pp = this.player.root.position;
    let best: THREE.Vector3 | null = null, bd = 1e9;
    for (const f of this.folk) {
      const d = Math.hypot(f.p.root.position.x - pp.x, f.p.root.position.z - pp.z);
      if (d < bd) {
        bd = d;
        best = f.p.root.position;
      }
    }
    return { at: best, dist: bd };
  }

  private spawn(from: THREE.Vector3, to: THREE.Vector3, dur: number, h: number, onLand: () => void) {
    const m = this.pool.pop() ?? new THREE.Mesh(this.nutGeo, this.nutMat);
    m.position.copy(from);
    m.userData.noCast = true;
    this.sc.add(m);
    this.nuts.push({ m, from: from.clone(), to: to.clone(), t: 0, dur, onLand, h });
  }

  throw() {
    if (this.cool > 0 || this.finished) return;
    const pp = this.player.root.position;
    let t: (typeof this.folk)[number] | null = null;
    let score = 1e9;
    for (const f of this.folk) {
      const q = f.p.root.position;
      const d = Math.hypot(q.x - pp.x, q.z - pp.z);
      const ang = Math.abs(wrap(Math.atan2(q.x - pp.x, q.z - pp.z) - this.walker.yaw));
      if (d > 17) continue;
      const s = ang * 6 + d * 0.12 + (f.hit > 0 ? 4 : 0);
      if (s < score) {
        score = s;
        t = f;
      }
    }
    if (!t) {
      // (lo dice Gas, como en la vida real: nada de avisos de «acércate»)
      bark('Gas', SIDE.nuts.far);
      this.cool = 0.8;
      return;
    }
    this.cool = 0.6;
    this.armT = 0.42;
    const tq = t.p.root.position;
    this.walker.facing = Math.atan2(tq.x - pp.x, tq.z - pp.z);
    audio.whoosh();
    const from = pp.clone().setY(1.65);
    const to = tq.clone().setY(tq.y + 1.2);
    const who = t;
    this.spawn(from, to, 0.62, 1.2, () => {
      // A donde estaba cuando la lanzaste: si se ha movido, falla
      const miss = Math.hypot(who.p.root.position.x - to.x, who.p.root.position.z - to.z);
      if (miss > 0.62) {
        audio.knock(0.25, 1200, 0.05);
        bark('Gas', SIDE.nuts.miss);
        return;
      }
      this.hits++;
      who.hit = 1.5;
      this.fx.burst(to, '🌰', 6, 2, 0.8);
      audio.perfect();
      vibrate(22);
      this.onChange();
      if (this.hits >= NUTS_NEED) {
        this.finished = true;
        audio.cheer(0.7);
        dialogue(SIDE.nuts.end, this.onDone);
      }
    });
  }

  update(dt: number, busy: boolean) {
    this.cool -= dt;
    const pp = this.player.root.position;
    for (let i = this.nuts.length - 1; i >= 0; i--) {
      const n = this.nuts[i];
      n.t += dt;
      const k = Math.min(1, n.t / n.dur);
      n.m.position.lerpVectors(n.from, n.to, k);
      n.m.position.y += Math.sin(k * Math.PI) * n.h;
      n.m.rotation.x += dt * 12;
      if (k >= 1) {
        n.m.removeFromParent();
        this.pool.push(n.m);
        this.nuts.splice(i, 1);
        n.onLand();
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(r.t * 18) * 0.25 + (r.t / r.dur) * 0.4;
      if (r.t >= r.dur) {
        r.m.removeFromParent();
        this.rings.splice(i, 1);
      }
    }
    for (const f of this.folk) {
      const r = f.p.root;
      f.hit -= dt;
      if (!this.street) r.rotation.y = 0;
      f.mark.position.set(r.position.x, r.position.y + 2.55, r.position.z);
      const ready = !this.finished && f.hit <= 0 && f.warn <= 0 && f.stop > 0;
      const mm = f.mark.material as THREE.SpriteMaterial;
      mm.opacity += ((ready ? 1 : 0.22) - mm.opacity) * Math.min(1, dt * 10);
      f.mark.scale.setScalar(ready ? 0.85 + Math.sin(performance.now() * 0.009) * 0.07 : 0.62);
      if (this.finished || busy) {
        animatePerson(f.p, dt, this.finished ? 'cheer' : 'idle');
        continue;
      }
      if (f.hit > 0) {
        animatePerson(f.p, dt, 'cheer');
        continue;
      }
      if (f.warn > 0) {
        // A punto de tirar: brazo atrás, se ve venir
        f.warn -= dt;
        animatePerson(f.p, dt, 'idle');
        f.p.armR.rotation.x = -2.4;
        r.rotation.y = Math.atan2(pp.x - r.position.x, pp.z - r.position.z);
        if (f.warn <= 0) {
          const land = pp.clone().setY(0.05);
          // Anillo en el suelo: ahí va a caer
          const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
          m.position.copy(land).setY(0.07);
          m.userData.noCast = true;
          this.sc.add(m);
          const dur = 0.85;
          this.rings.push({ m, t: 0, dur });
          this.spawn(r.position.clone().setY(r.position.y + 1.5), land.clone().setY(1), dur, this.street ? 1.6 : 0.9, () => {
            this.fx.burst(land.clone().setY(0.2), '🌰', 3, 1.2, 0.5);
            audio.knock(0.25, 1500, 0.04);
            if (Math.hypot(pp.x - land.x, pp.z - land.z) < 1) {
              this.pelted++;
              this.onChange();
              audio.hit();
              this.walker.shake(0.2);
              vibrate(35);
              const l = SIDE.nuts.pelted[this.pelted % SIDE.nuts.pelted.length];
              bark(l.who, l.text);
            }
          });
          f.fire = 2.8 + Math.random() * 2.6;
        }
        continue;
      }
      f.fire -= dt;
      if (f.fire <= 0) {
        f.warn = 0.55;
        continue;
      }
      // Andan por el balcón a tramos, y se paran: ese es el momento de tirar
      f.stop -= dt;
      if (f.stop > 0) {
        animatePerson(f.p, dt, 'talk');
        continue;
      }
      if (this.street) {
        // En la calle: andan de un sitio a otro de la zona, entre la gente, y se paran
        const b = this.street.box;
        const dx = f.goal - r.position.x, dz = f.goalZ - r.position.z, d = Math.hypot(dx, dz);
        if (d < 0.08) {
          f.stop = 0.9 + Math.random() * 1.2;
          f.goal = b.minX + Math.random() * (b.maxX - b.minX);
          f.goalZ = b.minZ + Math.random() * (b.maxZ - b.minZ);
          continue;
        }
        const st = Math.min(d, 1.3 * dt);
        r.position.x += (dx / d) * st;
        r.position.z += (dz / d) * st;
        r.position.y = this.street.ground(r.position.x, r.position.z);
        r.rotation.y = Math.atan2(dx, dz);
        animatePerson(f.p, dt, 'walk', 0.55);
        continue;
      }
      if (Math.abs(f.goal - r.position.x) < 0.05) {
        f.stop = 0.8 + Math.random() * 1.1;
        const seg = (this.x1 - this.x0) / BAL.length;
        const idx = this.folk.indexOf(f);
        const base = this.x0 + (idx + 0.5) * seg;
        f.goal = base + (Math.random() - 0.5) * seg * 0.85;
        continue;
      }
      const dir = Math.sign(f.goal - r.position.x);
      r.position.x += dir * Math.min(Math.abs(f.goal - r.position.x), 1.45 * dt);
      r.rotation.y = (dir * Math.PI) / 2;
      animatePerson(f.p, dt, 'walk', 0.6);
    }
  }

  pose(dt: number) {
    this.armT -= dt;
    if (this.armT > 0) {
      const k = this.armT / 0.42;
      this.player.armR.rotation.x = THREE.MathUtils.lerp(-1.3, -2.8, k);
    }
  }

  dispose() {
    for (const n of this.nuts) n.m.removeFromParent();
    for (const r of this.rings) r.m.removeFromParent();
    this.rail?.removeFromParent();
    for (const f of this.folk) {
      f.p.root.removeFromParent();
      f.mark.removeFromParent();
    }
    this.folk.length = 0;
  }
}

// ---------------- Capítulo 7: dejar la mesa como estaba ----------------

const TABLE_ITEMS: { name: string; icon: string; build: (m: Merger) => void }[] = [
  {
    name: 'Flores', icon: '💐',
    build: (m) => {
      m.add(new THREE.CylinderGeometry(0.05, 0.035, 0.16, 14), 0x2f6b8a, 0, 0.08, 0);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05;
        // (tallos de 1,6 cm: con 8 mm la tinta los hacía parpadear)
        m.add(G.cyl, 0x3a6a30, Math.cos(a) * 0.02, 0.2, Math.sin(a) * 0.02, Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2, 0.016, 0.12, 0.016);
        m.add(G.sphere, [0xe2547a, 0xf4c95d, 0xf6f6f2][i % 3], Math.cos(a) * 0.05, 0.27, Math.sin(a) * 0.05, 0, 0, 0, 0.055, 0.055, 0.055);
      }
    },
  },
  {
    name: 'Frutero', icon: '🍋',
    build: (m) => {
      m.add(new THREE.CylinderGeometry(0.13, 0.07, 0.06, 18), 0xcbb48a, 0, 0.03, 0);
      for (const [x, z, c] of [[-0.05, 0, 0xf4d23a], [0.05, 0.02, 0xf4a23a], [0, -0.05, 0xd14a3a], [0.01, 0.05, 0xf4d23a]] as const) m.add(G.sphere, c, x, 0.085, z, 0, 0, 0, 0.075, 0.075, 0.075);
    },
  },
  {
    name: 'Vela', icon: '🕯️',
    build: (m) => {
      m.add(new THREE.CylinderGeometry(0.05, 0.06, 0.02, 14), 0xb5a06a, 0, 0.01, 0);
      m.add(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10), 0xf5efe0, 0, 0.11, 0);
      // La llama, de un color que brilla por sí solo (Surf.Glow): de noche, plana y sin sombra (no alumbra nada)
      m.add(G.sphere, 0xffc680, 0, 0.222, 0, 0, 0, 0, 0.026, 0.05, 0.026);
    },
  },
  {
    name: 'Jarra', icon: '🫗',
    build: (m) => {
      m.add(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 14), 0xdfe9ee, 0, 0.09, 0);
      m.add(new THREE.CylinderGeometry(0.052, 0.058, 0.12, 14), 0x9cc8dc, 0, 0.065, 0);
      m.add(new THREE.TorusGeometry(0.04, 0.008, 6, 12), 0xdfe9ee, 0.065, 0.1, 0);
    },
  },
  {
    name: 'Sal', icon: '🧂',
    build: (m) => {
      m.add(new THREE.CylinderGeometry(0.022, 0.03, 0.08, 10), 0xf0ece0, -0.03, 0.04, 0);
      m.add(new THREE.CylinderGeometry(0.022, 0.03, 0.08, 10), 0x4a3a2a, 0.03, 0.04, 0);
      m.add(G.dome, 0xb9bdc2, -0.03, 0.08, 0, 0, 0, 0, 0.04, 0.03, 0.04);
      m.add(G.dome, 0xb9bdc2, 0.03, 0.08, 0, 0, 0, 0, 0.04, 0.03, 0.04);
    },
  },
];
const TABLE_SLOTS: [number, number][] = [[-0.19, -0.33], [0.19, -0.33], [0, 0], [-0.19, 0.33], [0.19, 0.33]];

/** Cómo estaba la mesa en la foto: qué objeto hay en cada sitio (al azar en cada partida). */
export function tableLayout() {
  return [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5);
}

/** Otro orden con todo cambiado de sitio (la mesa durante la cena: se movieron las cosas para los platos). */
export function shuffledLayout(from: readonly number[]) {
  // Rotar dos posiciones: ningún objeto se queda donde estaba
  return from.map((_, i) => from[(i + 2) % from.length]);
}

/**
 * Los cinco objetos de la mesa de la terraza, fuera del minijuego: así la mesa está puesta como en la foto desde
 * el principio del capítulo, se ve movida durante la cena y queda otra vez como estaba al acabar.
 */
export class TableDecor {
  readonly root = new THREE.Group();
  private items: THREE.Object3D[] = [];

  constructor(sc: THREE.Scene, private center: THREE.Vector3, private y: number) {
    TABLE_ITEMS.forEach((d) => {
      const m = new Merger(false);
      d.build(m);
      const o = m.mesh();
      o.visible = false;
      this.root.add(o);
      this.items.push(o);
    });
    // (encima de una mesa que no se dobla: los objetos no se descolocan)
    this.root.userData.comicBent = true;
    sc.add(this.root);
  }

  /** layout[sitio] = objeto; null: la mesa vacía (mientras se juega el minijuego). */
  show(layout: readonly number[] | null) {
    this.items.forEach((o) => (o.visible = false));
    if (!layout) return;
    layout.forEach((it, slot) => {
      const [dx, dz] = TABLE_SLOTS[slot];
      const o = this.items[it];
      o.visible = true;
      o.position.set(this.center.x + dx, this.y, this.center.z + dz);
    });
  }
}

export class TableMemory {
  private root = new THREE.Group();
  private items: THREE.Object3D[] = [];
  private answer: number[] = [];
  /** Qué objeto hay en cada sitio (o -1). */
  private placed: number[] = [];
  private selected = -1;
  private shelf: HTMLElement;
  private spots: HTMLButtonElement[] = [];
  private frame: HTMLElement;
  private info: HTMLElement;
  private shelfBtns: HTMLButtonElement[] = [];
  private y: number;
  private locked = true;
  private timers: number[] = [];
  private v = new THREE.Vector3();
  tries = 0;

  /** answer: la foto (el orden de la mesa antes de que llegara Gas, el que ya se ha visto en el capítulo). */
  constructor(sc: THREE.Scene, private center: THREE.Vector3, topY: number, private onDone: () => void, answer: readonly number[] = tableLayout()) {
    this.y = topY;
    this.root.userData.comicBent = true;
    TABLE_ITEMS.forEach((d) => {
      const m = new Merger(false);
      d.build(m);
      const o = m.mesh();
      o.visible = false;
      this.root.add(o);
      this.items.push(o);
    });
    sc.add(this.root);
    this.frame = el('div', 'table-photo');
    this.frame.innerHTML = `<span>${SIDE.table.caption}</span>`;
    uiRoot().append(this.frame);
    this.info = el('div', 'side-info');
    const p = el('div', 'side-panel');
    p.append(this.info);
    uiRoot().append(p);
    this.shelf = el('div', 'table-shelf');
    TABLE_ITEMS.forEach((d, i) => {
      const b = el('button', 'table-item', `${d.icon}`) as HTMLButtonElement;
      b.append(el('small', '', d.name));
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.pick(i);
      };
      this.shelf.append(b);
      this.shelfBtns.push(b);
    });
    uiRoot().append(this.shelf);
    TABLE_SLOTS.forEach((_, i) => {
      const b = el('button', 'side-spot slot') as HTMLButtonElement;
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.drop(i);
      };
      uiRoot().append(b);
      this.spots.push(b);
    });
    this.answer = [...answer];
    this.showPhoto(4600);
  }

  private wait(ms: number, f: () => void) {
    this.timers.push(later(f, ms));
  }

  /** La foto que hizo antes de que llegara Gas: cada cosa en su sitio. */
  private showPhoto(ms: number) {
    this.locked = true;
    this.selected = -1;
    this.placed = TABLE_SLOTS.map(() => -1);
    this.frame.classList.add('on');
    this.shelf.classList.add('off');
    this.spots.forEach((s) => s.classList.add('off'));
    this.answer.forEach((it, slot) => this.put(it, slot));
    this.info.textContent = SIDE.table.memorize;
    audio.chime(2);
    this.wait(ms, () => {
      this.frame.classList.remove('on');
      this.items.forEach((o) => (o.visible = false));
      this.locked = false;
      this.shelf.classList.remove('off');
      this.spots.forEach((s) => s.classList.remove('off'));
      this.info.textContent = SIDE.table.place;
      this.refresh();
      audio.whoosh();
    });
  }

  private put(it: number, slot: number) {
    const [dx, dz] = TABLE_SLOTS[slot];
    const o = this.items[it];
    o.visible = true;
    o.position.set(this.center.x + dx, this.y, this.center.z + dz);
  }

  private refresh() {
    this.shelfBtns.forEach((b, i) => {
      b.classList.toggle('sel', this.selected === i);
      b.classList.toggle('used', this.placed.includes(i));
    });
  }

  private pick(i: number) {
    if (this.locked) return;
    this.selected = this.selected === i ? -1 : i;
    audio.knock(0.2, 900, 0.03);
    this.refresh();
  }

  private drop(slot: number) {
    if (this.locked) return;
    if (this.selected < 0) {
      // Tocar lo que hay: se recoge
      const was = this.placed[slot];
      if (was >= 0) {
        this.placed[slot] = -1;
        this.items[was].visible = false;
        this.selected = was;
        this.refresh();
      }
      return;
    }
    const it = this.selected;
    const old = this.placed.indexOf(it);
    if (old >= 0) this.placed[old] = -1;
    const was = this.placed[slot];
    if (was >= 0) this.items[was].visible = false;
    this.placed[slot] = it;
    this.put(it, slot);
    this.selected = -1;
    audio.pickup();
    vibrate(15);
    this.refresh();
    if (this.placed.every((p) => p >= 0)) this.check();
  }

  private check() {
    this.locked = true;
    this.tries++;
    const right = this.placed.filter((p, i) => p === this.answer[i]).length;
    if (right === TABLE_SLOTS.length) {
      audio.fanfare();
      this.info.textContent = SIDE.table.good;
      this.wait(1200, () => {
        this.close();
        dialogue(SIDE.table.end, this.onDone);
      });
      return;
    }
    audio.boo();
    vibrate(40);
    this.info.textContent = SIDE.table.wrong(right);
    this.wait(1700, () => {
      // Se quita lo que está mal y se vuelve a mirar la foto (más corto cada vez)
      this.showPhoto(Math.max(2200, 3600 - this.tries * 300));
    });
  }

  update(camera: THREE.Camera) {
    const W = window.innerWidth, H = window.innerHeight;
    TABLE_SLOTS.forEach(([dx, dz], i) => {
      this.v.set(this.center.x + dx, this.y + 0.03, this.center.z + dz).project(camera);
      const s = this.spots[i].style;
      s.left = `${((this.v.x + 1) / 2) * W}px`;
      s.top = `${((1 - this.v.y) / 2) * H}px`;
      this.spots[i].classList.toggle('full', this.placed[i] >= 0);
    });
  }

  private close() {
    this.timers.forEach((t) => clearTimeout(t));
    this.frame.remove();
    this.shelf.remove();
    this.info.parentElement?.remove();
    this.spots.forEach((s) => s.remove());
  }

  dispose() {
    this.close();
    this.root.removeFromParent();
  }
}

// ---------------- Capítulo 8: de roca en roca ----------------

const HOP_ROCKS: { x: number; z: number; safe: boolean }[] = [
  { x: -21.5, z: 2.4, safe: true },
  { x: -19.6, z: 1.9, safe: false },
  { x: -17.8, z: 2.4, safe: false },
  { x: -15.9, z: 1.7, safe: false }, // (21 nov: una roca alta menos, más difícil)
  { x: -14.1, z: 2.1, safe: false },
  { x: -12.3, z: 1.4, safe: false },
  { x: -10.5, z: 1.7, safe: true },
  { x: -8.7, z: 1, safe: false },
  { x: -6.8, z: 1.3, safe: true },
];
const SAFE_Y = -0.75;
const LOW_Y = -1.32;
/** Cada cuánto llega una ola (con algo de azar) y lo rápido que corre (21 nov: más seguidas y más rápidas). */
const SWELL_EVERY = 2.7;
const SWELL_SPEED = 9.5;

/**
 * Ola de tebeo para RockHop: una cresta de espuma blanca plana con el borde festoneado y su tinta, y debajo una banda
 * de agua más clara (antes, el brillo borroso de las farolas estirado en un plano).
 */
function hopFoamTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(170,220,235,0.75)';
  g.fillRect(34, 0, 60, 256);
  g.beginPath();
  g.moveTo(52, 0);
  for (let y = 0; y <= 256; y += 16) g.quadraticCurveTo(30 + ((y / 16) % 2) * 8, y + 8, 46, y + 16);
  g.lineTo(84, 256);
  for (let y = 256; y >= 0; y -= 16) g.quadraticCurveTo(100 - ((y / 16) % 2) * 8, y - 8, 82, y - 16);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.strokeStyle = '#2b2233';
  g.lineWidth = 4;
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RockHop {
  private root = new THREE.Group();
  private azul: Person;
  private gas: Person;
  private idx = 0;
  private hop: { from: number; to: number; t: number } | null = null;
  private clock = 1.6;
  private swellX: number | null = null;
  private foam: THREE.Mesh;
  private splashT = 0;
  private lastWarn = false;
  private over = false;
  falls = 0;

  constructor(sc: THREE.Scene, private fx: Particles, private seaY: number, private onDone: () => void) {
    const m = new Merger();
    HOP_ROCKS.forEach((r, i) => {
      const h = r.safe ? SAFE_Y : LOW_Y;
      const s = r.safe ? 1.5 : 1.15;
      m.add(i % 2 ? G.rock : G.crag, r.safe ? 0xb8925c : 0x8e7350, r.x, h - 0.5, r.z, 0, i * 1.7, 0, s * 1.2, 1.05, s);
      // Cara plana, para apoyar los pies
      m.add(new THREE.CylinderGeometry(s * 0.46, s * 0.56, 0.1, 12), r.safe ? 0xc9a36b : 0x9c8058, r.x, h - 0.03, r.z, 0, i, 0);
    });
    this.root.add(m.mesh());
    // Un collar de espuma donde cada roca toca el agua: sin él parecían flotar encima del mar
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
    HOP_ROCKS.forEach((r, i) => {
      const s = r.safe ? 1.5 : 1.15;
      const ring = new THREE.Mesh(new THREE.RingGeometry(s * 0.66, s * 0.8, 20, 1).rotateX(-Math.PI / 2), ringMat);
      ring.position.set(r.x, seaY + 0.03, r.z);
      ring.scale.set(1.15, 1, 1);
      ring.rotation.y = i * 1.3;
      ring.userData.noCast = true;
      this.root.add(ring);
    });
    const fg = new THREE.PlaneGeometry(2.6, 7).rotateX(-Math.PI / 2);
    this.foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: hopFoamTexture(), color: 0xffffff, transparent: true, alphaTest: 0.05, depthWrite: false }));
    // (se mueve: que no se doble a mano alzada donde nace)
    this.foam.userData.comicBent = true;
    this.foam.visible = false;
    this.foam.userData.noCast = true;
    this.root.add(this.foam);
    sc.add(this.root);
    this.azul = makePerson(AZUL_DIARIO);
    this.gas = makePerson(GAS_DIARIO);
    this.place(this.azul, 0);
    const end = HOP_ROCKS[HOP_ROCKS.length - 1];
    this.gas.root.position.set(end.x + 0.3, SAFE_Y + 0.02, end.z - 0.2);
    this.gas.root.rotation.y = -Math.PI / 2;
    sc.add(this.azul.root, this.gas.root);
  }

  /** De dónde sale el bocadillo de cada uno (el nivel lo usa en su speakerPoint). */
  head(who: 'azul' | 'gas') {
    const p = who === 'azul' ? this.azul : this.gas;
    const h = (p.rig?.bones.get('Head') ?? p.head).getWorldPosition(new THREE.Vector3());
    return h.setY(h.y + 0.32);
  }

  private y(i: number) {
    return HOP_ROCKS[i].safe ? SAFE_Y : LOW_Y;
  }

  private place(p: Person, i: number) {
    const r = HOP_ROCKS[i];
    p.root.position.set(r.x, this.y(i) + 0.02, r.z);
  }

  /** Salto a la siguiente. */
  jump() {
    if (this.hop || this.over || this.idx >= HOP_ROCKS.length - 1) return;
    this.hop = { from: this.idx, to: this.idx + 1, t: 0 };
    audio.pop();
  }

  get canJump() {
    return !this.hop && !this.over;
  }

  /** La ola te ha pillado en una roca baja: al agua y otra vez desde la primera roca (21 nov). */
  private wash() {
    this.falls++;
    this.hop = null;
    const back = 0;
    this.idx = back;
    this.splashT = 0.7;
    const p = this.azul.root.position;
    this.fx.burst(p.clone().setY(this.seaY + 0.6), 'spray', 16, 2.6, 1.4);
    audio.hit();
    vibrate([50, 30, 50]);
    // (los letreros no se ven en el tebeo: el golpe, con su onomatopeya, y lo demás lo dice Gas)
    comicWord('¡CHOF!', 'splash');
    bark('Gas', SIDE.hop.fall[this.falls % SIDE.hop.fall.length]);
    this.place(this.azul, back);
  }

  update(dt: number, camera: THREE.Camera, busy: boolean) {
    const az = this.azul;
    const cur = az.root.position;
    if (!busy && !this.over) {
      this.clock -= dt;
      if (this.clock < 1 && !this.lastWarn && this.swellX === null) {
        this.lastWarn = true;
        audio.whoosh();
      }
      if (this.clock <= 0 && this.swellX === null) {
        this.swellX = -3;
        this.foam.visible = true;
        this.clock = SWELL_EVERY + Math.random() * 1.1;
        this.lastWarn = false;
      }
      if (this.swellX !== null) {
        this.swellX -= SWELL_SPEED * dt;
        const seaBob = 0.55;
        this.foam.position.set(this.swellX, this.seaY + seaBob * 0.7, 1.7);
        if (this.swellX < -26) {
          this.swellX = null;
          this.foam.visible = false;
        } else if (Math.abs(cur.x - this.swellX) < 1.1) {
          // (también a medio salto, si sale o cae en una roca baja y aún va bajo)
          const low = this.hop ? !HOP_ROCKS[this.hop.t < 0.5 ? this.hop.from : this.hop.to].safe && Math.sin(Math.min(1, this.hop.t) * Math.PI) < 0.5 : !HOP_ROCKS[this.idx].safe;
          if (low) this.wash();
        }
      }
    }
    if (this.hop) {
      const h = this.hop;
      h.t += dt / 0.46;
      const k = Math.min(1, h.t);
      const a = HOP_ROCKS[h.from], b = HOP_ROCKS[h.to];
      const ya = this.y(h.from) + 0.02, yb = this.y(h.to) + 0.02;
      cur.set(THREE.MathUtils.lerp(a.x, b.x, k), THREE.MathUtils.lerp(ya, yb, k) + Math.sin(k * Math.PI) * 0.85, THREE.MathUtils.lerp(a.z, b.z, k));
      az.root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      if (k >= 1) {
        this.idx = h.to;
        this.hop = null;
        audio.knock(0.3, 420, 0.06);
        if (this.idx >= HOP_ROCKS.length - 1) {
          this.over = true;
          audio.fanfare();
          dialogue(SIDE.hop.end, this.onDone);
        }
      }
    }
    if (this.splashT > 0) this.splashT -= dt;
    animatePerson(az, dt, this.hop ? 'walk' : 'idle', 0.9);
    if (this.hop) {
      az.armL.rotation.x = az.armR.rotation.x = -1.1;
    }
    // Gas la espera quieto, mirándola (sin saludar con el brazo); al llegar ella, lo celebra
    animatePerson(this.gas, dt, this.over ? 'cheer' : 'idle');
    this.gas.root.rotation.y = Math.atan2(cur.x - this.gas.root.position.x, cur.z - this.gas.root.position.z);
    // La cámara, de lado, un poco por delante de ella
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.lerp(new THREE.Vector3(cur.x + 1.2, 1.15, cur.z + 6.4), 1 - Math.exp(-dt * 3.2));
    cam.lookAt(cur.x + 1.6, cur.y + 0.8, cur.z - 0.2);
  }

  dispose() {
    this.root.removeFromParent();
    this.azul.root.removeFromParent();
    this.gas.root.removeFromParent();
  }
}

// ---------------- Capítulo 4: apuntar en el urinario ----------------

/**
 * Primera persona en el urinario del estadio: el chorro va donde apunta el dedo, pero se desvía solo (las
 * cervezas) y al final pierde fuerza y cae más cerca. Dentro de la taza cuenta; en la mosca, más. Siempre se
 * acaba (cuando se vacía la vejiga): lo que cambia es el comentario.
 */
export class PeeAim {
  private wrap = el('div', 'pee-game');
  private cv = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private bg = document.createElement('canvas');
  private W = 0;
  private H = 0;
  private S = 0;
  private bowl = { x: 0, y: 0, rx: 0, ry: 0 };
  private fly = { x: 0, y: 0, r: 0 };
  private floorY = 0;
  private aim = { x: 0, y: 0 };
  private drift = { x: 0, y: 0 };
  private hit = { x: 0, y: 0 };
  private t = 0;
  private tank = 1;
  private inside = 0;
  private total = 0;
  private onFly = 0;
  private drops: { x: number; y: number; vx: number; vy: number; life: number; out: boolean }[] = [];
  private puddles: { x: number; y: number; r: number }[] = [];
  private raf = 0;
  private last = 0;
  private drag: { id: number; x: number; y: number } | null = null;
  private fill: HTMLElement;
  private done = false;

  /** hard: 0 la primera vez, 1 la siguiente (se desvía más). */
  constructor(private hard: number, private onDone: (q: number) => void) {
    this.ctx = this.cv.getContext('2d')!;
    const head = el('div', 'pee-head');
    head.append(el('div', 'pee-title', SIDE.pee.title));
    const bar = el('div', 'pee-tank');
    bar.append(el('span', '', SIDE.pee.tank));
    const track = el('div', 'pee-track');
    this.fill = el('div', 'pee-fill');
    track.append(this.fill);
    bar.append(track);
    head.append(bar);
    this.wrap.append(this.cv, head, el('div', 'pee-hint', SIDE.pee.hint));
    uiRoot().append(this.wrap);
    this.layout();
    this.aim.x = this.bowl.x;
    this.aim.y = this.bowl.y;
    this.hit.x = this.aim.x;
    this.hit.y = this.aim.y;
    this.cv.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    window.addEventListener('resize', this.layout);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private down = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  private move = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.aim.x += (e.clientX - this.drag.x) * 1.1;
    this.aim.y += (e.clientY - this.drag.y) * 1.1;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
  };
  private up = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.id) this.drag = null;
  };

  /**
   * Dibuja el fondo una vez a la medida de la pantalla: el interior de una cabina portátil como las del estadio
   * (paredes de plástico azul con nervios, suelo de plástico, el urinario de plástico de la pared con su
   * pegatina de la mosca y la rejilla de ventilación), en tebeo: colores planos y contorno de tinta.
   */
  private layout = () => {
    const W = (this.W = window.innerWidth), H = (this.H = window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.cv, this.bg]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    this.cv.style.width = `${W}px`;
    this.cv.style.height = `${H}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const S = (this.S = Math.min(W * 0.95, H * 0.62));
    const cx = W / 2;
    const top = H * 0.2;
    const uw = S * 0.62, uh = S * 0.92;
    this.bowl = { x: cx, y: top + uh * 0.56, rx: uw * 0.34, ry: uh * 0.26 };
    this.fly = { x: cx + uw * 0.06, y: this.bowl.y + this.bowl.ry * 0.38, r: S * 0.028 };
    this.floorY = Math.min(H * 0.86, top + uh + S * 0.12);
    const g = this.bg.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineJoin = g.lineCap = 'round';
    const INK = '#141018';
    // Pared de plástico azul con sus nervios verticales (luz a un lado, sombra al otro, raya de tinta)
    g.fillStyle = '#86acd6';
    g.fillRect(0, 0, W, this.floorY);
    const rib = Math.max(34, S * 0.14);
    for (let x = (cx % rib) - rib; x < W; x += rib) {
      g.fillStyle = '#a3c3e4';
      g.fillRect(x, 0, rib * 0.18, this.floorY);
      g.fillStyle = '#6d93be';
      g.fillRect(x + rib * 0.78, 0, rib * 0.22, this.floorY);
      g.fillStyle = 'rgba(20,16,24,.55)';
      g.fillRect(x + rib * 0.78, 0, 1.5, this.floorY);
    }
    // Rejilla de ventilación arriba
    g.fillStyle = '#5d7fa8';
    g.fillRect(cx - S * 0.2, S * 0.04, S * 0.4, S * 0.08);
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.strokeRect(cx - S * 0.2, S * 0.04, S * 0.4, S * 0.08);
    g.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      g.beginPath();
      g.moveTo(cx - S * 0.2 + (i * S * 0.4) / 6, S * 0.05);
      g.lineTo(cx - S * 0.2 + (i * S * 0.4) / 6, S * 0.11);
      g.stroke();
    }
    // Suelo de plástico oscuro con nervios en perspectiva
    g.fillStyle = '#4c535c';
    g.fillRect(0, this.floorY, W, H - this.floorY);
    g.strokeStyle = 'rgba(20,16,24,.6)';
    g.lineWidth = 2;
    for (let i = -8; i <= 8; i++) {
      g.beginPath();
      g.moveTo(cx + i * rib * 0.5, this.floorY);
      g.lineTo(cx + i * rib * 2, H);
      g.stroke();
    }
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, this.floorY);
    g.lineTo(W, this.floorY);
    g.stroke();
    // El rollo de papel, a un lado
    const rx = cx + uw * 0.78, ry = top + uh * 0.42, rr = S * 0.07;
    g.fillStyle = '#f6f2e8';
    g.beginPath();
    g.ellipse(rx, ry, rr, rr * 1.15, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#9aa4ad';
    g.beginPath();
    g.ellipse(rx, ry, rr * 0.35, rr * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // El urinario de plástico: cuerpo plano, una franja de sombra en un lado y contorno de tinta gordo
    const body = () => {
      g.beginPath();
      g.moveTo(cx - uw * 0.42, top);
      g.quadraticCurveTo(cx, top - uh * 0.08, cx + uw * 0.42, top);
      g.bezierCurveTo(cx + uw * 0.56, top + uh * 0.35, cx + uw * 0.55, top + uh * 0.8, cx + uw * 0.3, top + uh);
      g.quadraticCurveTo(cx, top + uh * 1.07, cx - uw * 0.3, top + uh);
      g.bezierCurveTo(cx - uw * 0.55, top + uh * 0.8, cx - uw * 0.56, top + uh * 0.35, cx - uw * 0.42, top);
    };
    body();
    g.fillStyle = '#eef1f2';
    g.fill();
    g.save();
    body();
    g.clip();
    g.fillStyle = '#cdd5da';
    g.fillRect(cx + uw * 0.22, 0, uw, H);
    g.restore();
    body();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.stroke();
    // La taza: hueco plano en un tono más oscuro
    const b = this.bowl;
    g.fillStyle = '#d3dbe0';
    g.beginPath();
    g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#bfc9cf';
    g.beginPath();
    g.ellipse(b.x, b.y + b.ry * 0.25, b.rx * 0.8, b.ry * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI * 2);
    g.stroke();
    // Rejilla del desagüe
    g.fillStyle = '#7d878e';
    g.beginPath();
    g.ellipse(b.x, b.y + b.ry * 0.62, b.rx * 0.22, b.ry * 0.12, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 2;
    g.stroke();
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(b.x + i * b.rx * 0.07, b.y + b.ry * 0.53);
      g.lineTo(b.x + i * b.rx * 0.07, b.y + b.ry * 0.71);
      g.stroke();
    }
    // La pegatina de la mosca
    const f = this.fly;
    g.fillStyle = '#bcd8ea';
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(f.x + s * f.r * 0.6, f.y - f.r * 0.3, f.r * 0.8, f.r * 0.45, s * 0.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(f.x, f.y, f.r * 0.42, f.r * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(f.x, f.y - f.r * 0.75, f.r * 0.3, 0, Math.PI * 2);
    g.fill();
  };

  private frame = (now: number) => {
    if (this.done) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    this.t += dt;
    // Se desvía solo: un vaivén y una deriva que cambia de rumbo (más la segunda vez)
    const k = 1 + this.hard * 0.8;
    this.drift.x += ((Math.random() - 0.5) * 900 * k - this.drift.x * 1.6) * dt;
    this.drift.y += ((Math.random() - 0.5) * 520 * k - this.drift.y * 1.6) * dt;
    this.aim.x += (this.drift.x + Math.sin(this.t * 1.7) * 26 * k) * dt;
    this.aim.y += (this.drift.y + Math.cos(this.t * 1.3) * 16 * k) * dt;
    this.aim.x = Math.max(10, Math.min(this.W - 10, this.aim.x));
    this.aim.y = Math.max(this.H * 0.08, Math.min(this.H - 10, this.aim.y));
    // Fuerza: al vaciarse cae más cerca (más abajo en pantalla)
    this.tank = Math.max(0, this.tank - dt / 8.5);
    const press = Math.min(1, 0.45 + this.tank * 2.2);
    const ox = this.W / 2 + Math.sin(this.t * 2.1) * 4, oy = this.H + 12;
    this.hit.x = ox + (this.aim.x - ox) * press;
    this.hit.y = oy + (this.aim.y - oy) * press;
    const b = this.bowl;
    const inBowl = ((this.hit.x - b.x) / b.rx) ** 2 + ((this.hit.y - b.y) / b.ry) ** 2 < 1;
    const onFly = Math.hypot(this.hit.x - this.fly.x, this.hit.y - this.fly.y) < this.fly.r * 2.2;
    this.total += dt;
    if (inBowl) this.inside += dt;
    if (onFly) this.onFly += dt;
    // Salpicaduras: en la taza, gotitas que rebotan; fuera, gotas que caen al suelo y hacen charco
    for (let i = 0; i < 3; i++)
      this.drops.push({ x: this.hit.x, y: this.hit.y, vx: (Math.random() - 0.5) * 140, vy: -40 - Math.random() * 90, life: 0.35 + Math.random() * 0.25, out: !inBowl });
    for (const d of this.drops) {
      d.life -= dt;
      d.vy += 900 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.out && d.y > this.floorY + 8 && d.life > 0) {
        d.life = 0;
        if (this.puddles.length < 60 && Math.random() < 0.25) this.puddles.push({ x: d.x, y: this.floorY + 10 + Math.random() * (this.H - this.floorY) * 0.4, r: 4 + Math.random() * 10 });
      }
    }
    this.drops = this.drops.filter((d) => d.life > 0);
    if (!inBowl && Math.random() < dt * 3) vibrate(8);
    this.draw(ox, oy, press, inBowl);
    this.fill.style.transform = `scaleX(${this.tank})`;
    if (this.tank <= 0) this.finish();
  };

  private draw(ox: number, oy: number, press: number, inBowl: boolean) {
    const g = this.ctx;
    const INK = '#141018';
    g.clearRect(0, 0, this.W, this.H);
    g.drawImage(this.bg, 0, 0, this.W, this.H);
    // Charcos: manchas planas
    g.fillStyle = 'rgba(226,196,70,.42)';
    for (const p of this.puddles) {
      g.beginPath();
      g.ellipse(p.x, p.y, p.r * 1.6, p.r * 0.5, 0, 0, Math.PI * 2);
      g.fill();
    }
    // El chorro: un arco que sale de abajo, más fino cuanto menos fuerza; en tebeo, trazo de tinta y color plano
    const mx = (ox + this.hit.x) / 2, my = Math.min(oy, this.hit.y) - this.S * 0.1 * press;
    const wide = 2 + press * 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(ox, oy);
    g.quadraticCurveTo(mx, my, this.hit.x, this.hit.y);
    g.strokeStyle = INK;
    g.lineWidth = wide + 5;
    g.stroke();
    g.strokeStyle = '#f2cf3a';
    g.lineWidth = wide + 1;
    g.stroke();
    g.strokeStyle = '#fff3b0';
    g.lineWidth = Math.max(1, wide * 0.35);
    g.stroke();
    // Gotas, con su contorno
    g.lineWidth = 1.5;
    g.strokeStyle = INK;
    for (const d of this.drops) {
      g.fillStyle = d.out ? '#e8c43a' : '#fff6cc';
      g.beginPath();
      g.arc(d.x, d.y, 2.6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // La mira: dónde estás apuntando (y si cae dentro)
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(this.aim.x, this.aim.y, 13, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = inBowl ? '#5fcf80' : '#e2543a';
    g.lineWidth = 3;
    g.stroke();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    cancelAnimationFrame(this.raf);
    const q = this.total > 0 ? this.inside / this.total : 0;
    // (el resultado, en el propio panel y con su onomatopeya: los avisos sueltos no se ven en el tebeo)
    const say = (q > 0.85 ? SIDE.pee.great : q > 0.6 ? SIDE.pee.ok : SIDE.pee.bad) + (this.onFly > 1.4 ? SIDE.pee.fly : '');
    const title = this.wrap.querySelector('.pee-title');
    if (title) title.textContent = say;
    comicWord(q > 0.85 ? '¡PERFECTO!' : q > 0.6 ? '¡UF!' : '¡UPS!', q > 0.85 ? 'perfect' : 'hit');
    audio.knock(0.3, 300, 0.2); // la tapa de la cabina
    later(() => {
      this.dispose();
      this.onDone(q);
    }, 1700);
  }

  dispose() {
    this.done = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    window.removeEventListener('resize', this.layout);
    this.wrap.remove();
  }
}

// ---------------- Capítulo 4: las gafas de sol en el baño ----------------

/**
 * La fila de cabinas portátiles del estadio, la misma que se ve en 3D (cuántas, cuáles averiadas y cuáles ocupadas
 * las dice el nivel): se abren tocándolas; las averiadas no se abren, en las ocupadas contestan desde dentro y en
 * una, en la repisa, las gafas.
 */
export class GlassesHunt {
  private wrap = el('div', 'gh-game');
  private say: HTMLElement;
  private tries = 0;
  private done = false;
  private timers: number[] = [];

  constructor(private onDone: () => void, opts: { n?: number; broken?: number[]; occupied?: number[] } = {}) {
    const N = opts.n ?? 5;
    const broken = opts.broken ?? [1, 3];
    // (como mucho una ocupada: si no, podía no quedar ninguna libre donde mirar)
    const occupied = (opts.occupied ?? []).filter((i) => !broken.includes(i) && i < N).slice(0, 1);
    const free = Array.from({ length: N }, (_, i) => i).filter((i) => !broken.includes(i) && !occupied.includes(i));
    // Nunca en la primera que se mira: se decide al tocar la segunda libre (o en la única que haya)
    let opened = 0;
    this.wrap.append(el('div', 'gh-title', SIDE.glasses.title), el('div', 'gh-hint', SIDE.glasses.hint));
    const row = el('div', 'gh-row');
    for (let i = 0; i < N; i++) {
      const d = el('button', 'gh-door' + (broken.includes(i) ? ' broken' : ''));
      const inside = el('div', 'gh-inside');
      inside.append(el('i', 'gh-cistern'), el('span', 'gh-wc', '🚽'));
      const panel = el('div', 'gh-panel');
      const busy = occupied.includes(i);
      const sign = el('span', 'gh-sign', broken.includes(i) ? 'AVERIADO' : busy ? 'OCUPADO' : 'LIBRE');
      // (el indicador de la puerta, como el de las cabinas de verdad: rojo ocupado, verde libre)
      if (!broken.includes(i)) sign.style.background = busy ? '#c0392b' : '#2e9e5b';
      panel.append(sign, el('i', 'gh-handle'));
      d.append(inside, panel);
      d.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (this.done || d.classList.contains('open')) return;
        if (broken.includes(i) || busy) {
          d.classList.remove('shake');
          void d.offsetWidth;
          d.classList.add('shake');
          this.line(busy ? SIDE.glasses.occupied : SIDE.glasses.broken);
          audio.knock(0.4, busy ? 240 : 160, 0.08);
          return;
        }
        d.classList.add('open');
        audio.knock(0.25, 420, 0.06);
        opened++;
        const isIt = opened >= 2 || free.length === 1;
        if (isIt) {
          inside.append(el('span', 'gh-glasses', '🕶️'));
          this.found();
        } else this.line(SIDE.glasses.empty[this.tries++ % SIDE.glasses.empty.length]);
      };
      row.append(d);
    }
    this.say = el('div', 'gh-say');
    this.wrap.append(row, this.say);
    uiRoot().append(this.wrap);
  }

  private line(t: string) {
    this.say.textContent = t;
    this.say.classList.remove('pop');
    void this.say.offsetWidth;
    this.say.classList.add('pop');
  }

  private found() {
    this.done = true;
    this.line(SIDE.glasses.found);
    audio.luck();
    vibrate([20, 30, 20]);
    this.timers.push(later(() => {
      this.dispose();
      this.onDone();
    }, 1900));
  }

  dispose() {
    this.timers.forEach((t) => clearTimeout(t));
    this.wrap.remove();
  }
}

// ---------------- Capítulo 4: dentro de la cabina portátil, en 3D ----------------

/** Medidas de la cabina por dentro (el suelo en y = 0; la pared del urinario, en +z; la puerta, en -z). */
const CAB = { w: 1.12, d: 1.22, h: 2.2 };
/** El urinario: centro de la taza en la pared del fondo, y sus semiejes (en la pared: u a lo ancho, v a lo alto). */
/**
 * El váter de la cabina, contra el fondo: centro de la taza (en planta), altura de la tapa y del líquido azul, y la
 * elipse del agujero (u a lo ancho, w hacia el fondo): lo que cae dentro de ella cae dentro del váter.
 */
const BOWL = { x: 0, z: 0.16, rim: 0.43, liquid: 0.25, ru: 0.15, rw: 0.19, outU: 0.23, outW: 0.28 };
/** La mosca, pintada dentro de la taza, en la pendiente del fondo, justo encima del líquido. */
const FLY = { u: 0, w: 0.085 };

function flyTexture() {
  return canvasTex((g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineWidth = 3;
    g.strokeStyle = '#141018';
    g.fillStyle = '#bcd8ea';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(w / 2 + s * 15, h / 2 - 8, 17, 9, s * 0.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.fillStyle = '#141018';
    g.beginPath();
    g.ellipse(w / 2, h / 2 + 4, 9, 15, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(w / 2, h / 2 - 14, 6, 0, Math.PI * 2);
    g.fill();
  }, 64, 64);
}

/** La loza del váter (por fuera, o la misma vista desde dentro). */
function toonBowl(side: THREE.Side) {
  return new THREE.MeshToonMaterial({ color: side === THREE.BackSide ? 0xd9e0e4 : 0xeef1f2, side });
}

/**
 * El interior de una cabina portátil como las del estadio, de verdad, en 3D: paredes de plástico azul con sus
 * nervios, suelo de plástico, rejilla de ventilación arriba, el urinario de pared con la pegatina de la mosca, el
 * váter con su tapa, el rollo de papel y la repisa (donde pueden estar unas gafas de sol). Se pone lejos de todo
 * (bajo el estadio) y la cámara se mete dentro cuando toca.
 */
export class Cabin3D {
  readonly group = new THREE.Group();
  readonly glasses: THREE.Object3D;
  readonly shoes: THREE.Object3D;
  /** La repisa (lo que se mira al buscar las gafas). */
  readonly shelf = new THREE.Vector3(-CAB.w / 2 + 0.1, 1.42, -0.02);

  constructor(at: THREE.Vector3) {
    const g = this.group;
    g.position.copy(at);
    g.visible = false;
    const m = new Merger();
    const BLUE = 0x2a63c4, RIB = 0x2457b3, LIGHT = 0xe9eef5;
    // Suelo, techo blanco translúcido y las cuatro paredes con nervios verticales
    m.add(G.box, 0x4c535c, 0, -0.03, 0, 0, 0, 0, CAB.w + 0.1, 0.06, CAB.d + 0.1);
    m.add(G.box, LIGHT, 0, CAB.h + 0.03, 0, 0, 0, 0, CAB.w + 0.1, 0.06, CAB.d + 0.1);
    for (const s of [-1, 1]) {
      m.add(G.box, BLUE, s * (CAB.w / 2 + 0.03), CAB.h / 2, 0, 0, 0, 0, 0.06, CAB.h, CAB.d + 0.1);
      m.add(G.box, BLUE, 0, CAB.h / 2, s * (CAB.d / 2 + 0.03), 0, 0, 0, CAB.w + 0.1, CAB.h, 0.06);
      for (let k = -2; k <= 2; k++) {
        m.add(G.box, RIB, s * (CAB.w / 2 - 0.005), CAB.h / 2, k * 0.24, 0, 0, 0, 0.03, CAB.h - 0.1, 0.05);
        m.add(G.box, RIB, k * 0.22, CAB.h / 2, s * (CAB.d / 2 - 0.005), 0, 0, 0, 0.05, CAB.h - 0.1, 0.03);
      }
    }
    // Rejilla de ventilación arriba, en la pared del fondo
    m.add(G.box, 0x5d7fa8, 0, CAB.h - 0.2, CAB.d / 2 - 0.02, 0, 0, 0, 0.45, 0.12, 0.03);
    for (let i = 0; i < 6; i++) m.add(G.box, 0x1b3f80, -0.19 + i * 0.076, CAB.h - 0.2, CAB.d / 2 - 0.04, 0, 0, 0, 0.012, 0.1, 0.01);
    // Contra el fondo, el váter: depósito, tapa levantada contra él, la taza (abierta: por dentro se ve el líquido
    // azul de los portátiles), el asiento negro y su pie; a la derecha, el pedal de la descarga
    const W = CAB.d / 2;
    m.add(G.rbox, LIGHT, 0, 0.62, W - 0.11, 0, 0, 0, 0.46, 0.5, 0.2);
    m.add(G.rbox, 0x2a2d33, 0, 0.75, W - 0.24, -0.12, 0, 0, 0.36, 0.48, 0.035); // tapa
    m.add(G.rbox, LIGHT, 0, 0.08, BOWL.z + 0.04, 0, 0, 0, 0.26, 0.16, 0.34); // pie (por debajo del líquido)
    m.add(G.box, 0x4a525c, 0.3, 0.025, BOWL.z - 0.1, 0, 0, 0, 0.1, 0.05, 0.16); // pedal
    // (la taza, una pieza aparte: cilindro abierto por fuera y, por dentro, la misma cara vista del revés)
    const bowlGeo = new THREE.CylinderGeometry(0.5, 0.38, 1, 28, 1, true);
    const outer = new THREE.Mesh(bowlGeo, toonBowl(THREE.FrontSide));
    const inner = new THREE.Mesh(bowlGeo, toonBowl(THREE.BackSide));
    for (const o of [outer, inner]) {
      o.position.set(BOWL.x, BOWL.rim / 2, BOWL.z);
      o.scale.set(BOWL.outU * 2, BOWL.rim, BOWL.outW * 2);
      o.userData.comicBent = true;
      o.userData.noCast = true;
      g.add(o);
    }
    inner.scale.multiplyScalar(0.97);
    const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f6fd6 }));
    liquid.position.set(BOWL.x, BOWL.liquid, BOWL.z);
    // (de pared a pared de la taza a esa altura: no se ve el fondo abierto)
    liquid.scale.set(0.4, 1, 0.47);
    g.add(liquid);
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.075, 8, 32).rotateX(Math.PI / 2), new THREE.MeshToonMaterial({ color: 0x2a2d33 }));
    seat.position.set(BOWL.x, BOWL.rim + 0.01, BOWL.z);
    seat.scale.set(BOWL.outU * 1.85, 1, BOWL.outW * 1.85);
    seat.userData.comicBent = true;
    g.add(seat);
    // El rollo de papel (con su soporte), en la pared de la izquierda, y papel por el suelo
    m.add(G.box, 0x9aa4ad, CAB.w / 2 - 0.03, 0.95, 0.05, 0, 0, 0, 0.04, 0.12, 0.22);
    m.add(G.cyl, 0xf6f2e8, CAB.w / 2 - 0.09, 0.92, 0.05, Math.PI / 2, 0, 0, 0.12, 0.12, 0.12);
    m.add(G.box, 0xf6f2e8, -0.32, 0.005, -0.05, 0, 0.6, 0, 0.1, 0.004, 0.2);
    // La repisa, en la pared de la derecha
    m.add(G.box, LIGHT, this.shelf.x, this.shelf.y - 0.03, this.shelf.z, 0, 0, 0, 0.2, 0.035, 0.42);
    m.add(G.box, LIGHT, this.shelf.x - 0.05, this.shelf.y - 0.11, this.shelf.z, 0, 0, 0, 0.1, 0.14, 0.04);
    // Pintadas de rotulador en las paredes (del concierto)
    for (const [x, y, z, ry, txt] of [[CAB.w / 2 - 0.005, 1.55, -0.15, -Math.PI / 2, 'FITO ♥'], [-CAB.w / 2 + 0.005, 1.0, -0.2, Math.PI / 2, 'TELDE 2026'], [0.3, 1.6, W - 0.005, Math.PI, 'J + M']] as const) {
      const t = canvasTex((c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.font = "bold 46px 'Comic Sans MS', 'Marker Felt', cursive";
        c.fillStyle = '#141018';
        c.textAlign = 'center';
        c.fillText(txt, w / 2, h * 0.65);
      }, 256, 96);
      const gr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      gr.position.set(x, y, z);
      gr.rotation.y = ry;
      g.add(gr);
    }
    // Las zapatillas de Gas (se ven al mirar abajo, mientras mea)
    const shoes = new Merger(false);
    for (const sx of [-1, 1]) {
      shoes.add(G.rbox, 0xf4f4f4, sx * 0.11, 0.045, -0.3, 0, sx * 0.1, 0, 0.11, 0.09, 0.28);
      shoes.add(G.box, 0x1c1d20, sx * 0.11, 0.008, -0.3, 0, sx * 0.1, 0, 0.115, 0.016, 0.285);
    }
    this.shoes = shoes.mesh();
    this.shoes.visible = false;
    g.add(this.shoes);
    // El cerrojo y el indicador por dentro de la puerta
    m.add(G.box, 0xc0c4cc, 0.42, 1.05, -CAB.d / 2 + 0.01, 0, 0, 0, 0.14, 0.05, 0.03);
    const mesh = m.mesh();
    mesh.userData.comicBent = true;
    mesh.userData.noCast = true;
    g.add(mesh);
    // La pegatina de la mosca, dentro de la taza: en la pendiente del fondo, justo encima del líquido
    const fly = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshBasicMaterial({ map: flyTexture(), transparent: true, alphaTest: 0.4 }));
    fly.position.set(BOWL.x + FLY.u, BOWL.liquid + 0.02, BOWL.z + FLY.w);
    fly.rotation.x = -Math.PI / 2 + 0.55;
    g.add(fly);
    // Las gafas de sol de Gas (en la repisa, si están)
    const gm = new Merger(false);
    for (const s of [-1, 1]) {
      gm.add(G.sphere, 0x101014, s * 0.04, 0.02, 0, 0, 0, 0, 0.065, 0.045, 0.012);
      gm.add(G.box, 0x101014, s * 0.085, 0.02, 0.06, 0, 0, 0, 0.006, 0.006, 0.12);
    }
    gm.add(G.box, 0x101014, 0, 0.03, 0, 0, 0, 0, 0.03, 0.006, 0.006);
    this.glasses = gm.mesh();
    this.glasses.position.set(this.shelf.x + 0.01, this.shelf.y, this.shelf.z + 0.04);
    this.glasses.rotation.y = 0.4;
    this.glasses.visible = false;
    g.add(this.glasses);
  }

  /** Punto de la cabina (coordenadas de dentro) en el mundo. */
  world(x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).add(this.group.position);
  }
}

/**
 * El urinario, de verdad: la cámara son los ojos de Gas dentro de la cabina, mirando a la taza. Arrastrar apunta
 * (la mira, en la pared); el chorro sale de abajo en un arco, se desvía solo y, al vaciarse, pierde fuerza y cae
 * más abajo. Lo que cae fuera salpica y hace charco. Cuenta el tiempo dentro de la taza (y en la mosca).
 */
export class PeeAim3D {
  private wrap = el('div', 'pee-game pee-3d');
  private fill: HTMLElement;
  private aim = new THREE.Vector2(0, 0);
  private drift = new THREE.Vector2();
  private hit = new THREE.Vector3();
  private t = 0;
  private tank = 1;
  private inside = 0;
  private total = 0;
  private onFly = 0;
  private done = false;
  private drag: { id: number; x: number; y: number } | null = null;
  private stream: THREE.Mesh;
  private streamMat = new THREE.MeshBasicMaterial({ color: 0xf2cf3a });
  private reticle: THREE.Mesh;
  private reticleMat = new THREE.MeshBasicMaterial({ color: 0x5fcf80, side: THREE.DoubleSide, depthTest: false });
  private drops: THREE.InstancedMesh;
  private dropState: { p: THREE.Vector3; v: THREE.Vector3; life: number; out: boolean }[] = [];
  private puddles: THREE.Mesh[] = [];
  private puddleMat = new THREE.MeshBasicMaterial({ color: 0xd9c25a, transparent: true, opacity: 0.32, depthWrite: false });
  private dummy = new THREE.Object3D();
  private origin = new THREE.Vector3();
  private ctrl = new THREE.Vector3();
  private fov0: number;
  /** De píxeles de arrastre a metros en la pared (la misma medida que tenía el de pantalla). */
  private k = 0.0018;

  /** hard: 0 la primera vez, 1 la siguiente (se desvía más). */
  constructor(private cab: Cabin3D, private camera: THREE.PerspectiveCamera, private hard: number, private onDone: (q: number) => void) {
    const head = el('div', 'pee-head');
    head.append(el('div', 'pee-title', SIDE.pee.title));
    const bar = el('div', 'pee-tank');
    bar.append(el('span', '', SIDE.pee.tank));
    const track = el('div', 'pee-track');
    this.fill = el('div', 'pee-fill');
    track.append(this.fill);
    bar.append(track);
    head.append(bar);
    this.wrap.append(head, el('div', 'pee-hint', SIDE.pee.hint));
    uiRoot().append(this.wrap);
    this.wrap.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    const g = cab.group;
    g.visible = true;
    cab.glasses.visible = false;
    this.stream = new THREE.Mesh(new THREE.BufferGeometry(), this.streamMat);
    this.stream.frustumCulled = false;
    g.add(this.stream);
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.022, 0.034, 20).rotateX(-Math.PI / 2), this.reticleMat);
    this.reticle.renderOrder = 5;
    g.add(this.reticle);
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 6, 4), new THREE.MeshBasicMaterial({ color: 0xf6dd6a }), 90);
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    g.add(this.drops);
    this.fov0 = camera.fov;
    this.aim.set(0, 0.02);
  }

  private down = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  private move = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    // (mirando al váter desde delante: a la derecha de la pantalla es -u; arriba, hacia el fondo, +w)
    this.aim.x -= (e.clientX - this.drag.x) * this.k * 1.1;
    this.aim.y -= (e.clientY - this.drag.y) * this.k * 1.1;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
  };
  private up = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.id) this.drag = null;
  };

  update(dt: number) {
    const cam = this.camera;
    // Los ojos de Gas, de pie delante del váter, mirando hacia abajo (con el leve vaivén de estar de pie)
    this.cab.world(BOWL.x + Math.sin(this.t * 0.9) * 0.01, 1.64, -0.4, cam.position);
    cam.lookAt(this.cab.world(BOWL.x, 0.28, BOWL.z - 0.02, this.ctrl));
    cam.fov += ((cam.aspect < 1 ? 74 : 58) - cam.fov) * Math.min(1, dt * 6);
    cam.updateProjectionMatrix();
    if (this.done) return;
    this.t += dt;
    // Se desvía solo: un vaivén y una deriva que cambia de rumbo (más la segunda vez)
    const k = (1 + this.hard * 0.8) * this.k;
    this.drift.x += ((Math.random() - 0.5) * 900 * k - this.drift.x * 1.6) * dt;
    this.drift.y += ((Math.random() - 0.5) * 520 * k - this.drift.y * 1.6) * dt;
    this.aim.x += (this.drift.x + Math.sin(this.t * 1.7) * 26 * k) * dt;
    this.aim.y += (this.drift.y + Math.cos(this.t * 1.3) * 16 * k) * dt;
    this.aim.x = THREE.MathUtils.clamp(this.aim.x, -0.45, 0.45);
    this.aim.y = THREE.MathUtils.clamp(this.aim.y, -0.45, 0.4);
    // Fuerza: al vaciarse no llega tan lejos (cae más cerca de los pies: hay que apuntar más al fondo)
    this.tank = Math.max(0, this.tank - dt / 8.5);
    const press = Math.min(1, 0.45 + this.tank * 2.2);
    const u = this.aim.x;
    const w = this.aim.y * press + -0.34 * (1 - press);
    const inBowl = (u / BOWL.ru) ** 2 + (w / BOWL.rw) ** 2 < 1;
    const onRim = !inBowl && (u / BOWL.outU) ** 2 + (w / BOWL.outW) ** 2 < 1;
    const onFly = Math.hypot(u - FLY.u, w - FLY.w) < 0.04;
    this.total += dt;
    if (inBowl) this.inside += dt;
    if (onFly) this.onFly += dt;
    // Dónde da: dentro (en el líquido o en la loza de dentro), en el asiento, en el depósito o en el suelo
    if (inBowl) this.hit.set(BOWL.x + u, BOWL.liquid + Math.max(0, w) * 0.4, BOWL.z + w * 0.8);
    else if (onRim) this.hit.set(BOWL.x + u, BOWL.rim + 0.03, BOWL.z + w);
    else if (w > BOWL.outW && Math.abs(u) < 0.23) this.hit.set(BOWL.x + u, 0.5, CAB.d / 2 - 0.22);
    else this.hit.set(BOWL.x + u, 0.005, BOWL.z + w);
    // El chorro: un arco que sale de Gas, más fino cuanto menos fuerza
    this.origin.set(BOWL.x + Math.sin(this.t * 2.1) * 0.004, 0.92, -0.24);
    this.ctrl.set((this.origin.x + this.hit.x) / 2, Math.max(this.origin.y, this.hit.y) + 0.08 * press, (this.origin.z + this.hit.z) / 2);
    const curve = new THREE.QuadraticBezierCurve3(this.origin, this.ctrl, this.hit);
    this.stream.geometry.dispose();
    this.stream.geometry = new THREE.TubeGeometry(curve, 18, 0.0035 + press * 0.0035, 5, false);
    // La mira, a la altura del asiento (verde si cae dentro)
    this.reticle.position.set(BOWL.x + this.aim.x, BOWL.rim + 0.02, BOWL.z + this.aim.y);
    this.reticleMat.color.setHex(inBowl ? 0x5fcf80 : 0xe2543a);
    // Salpicaduras: en la taza rebotan poco; fuera caen al suelo y hacen charco
    for (let i = 0; i < 2; i++) {
      const d = this.dropState.length < 90 ? { p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, out: false } : this.dropState.find((x) => x.life <= 0);
      if (!d) break;
      if (!this.dropState.includes(d)) this.dropState.push(d);
      d.p.copy(this.hit);
      d.v.set((Math.random() - 0.5) * 0.6, (inBowl ? 0.15 : 0.3) + Math.random() * 0.4, (Math.random() - 0.6) * 0.5);
      d.life = 0.35 + Math.random() * 0.25;
      d.out = !inBowl;
    }
    let n = 0;
    for (const d of this.dropState) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.v.y -= 9 * dt;
      d.p.addScaledVector(d.v, dt);
      // (dentro de la taza, las gotas se quedan en el líquido)
      if (!d.out && d.p.y < BOWL.liquid) {
        d.life = 0;
        continue;
      }
      if (d.p.y < 0.004) {
        d.life = 0;
        if (d.out && this.puddles.length < 40 && Math.random() < 0.35) {
          const pm = new THREE.Mesh(new THREE.CircleGeometry(0.015 + Math.random() * 0.03, 14).rotateX(-Math.PI / 2), this.puddleMat);
          pm.position.set(d.p.x, 0.003 + this.puddles.length * 0.0001, d.p.z);
          pm.scale.set(1.5, 1, 0.8);
          this.cab.group.add(pm);
          this.puddles.push(pm);
        }
        continue;
      }
      this.dummy.position.copy(d.p);
      this.dummy.updateMatrix();
      this.drops.setMatrixAt(n++, this.dummy.matrix);
    }
    this.drops.count = n;
    this.drops.instanceMatrix.needsUpdate = true;
    if (!inBowl && Math.random() < dt * 3) vibrate(8);
    if (Math.random() < dt * 6) audio.knock(inBowl ? 0.05 : 0.08, inBowl ? 1200 : 700, 0.03);
    this.fill.style.transform = `scaleX(${this.tank})`;
    if (this.tank <= 0) this.finish();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    this.stream.visible = false;
    this.reticle.visible = false;
    const q = this.total > 0 ? this.inside / this.total : 0;
    const say = (q > 0.85 ? SIDE.pee.great : q > 0.6 ? SIDE.pee.ok : SIDE.pee.bad) + (this.onFly > 1.4 ? SIDE.pee.fly : '');
    const title = this.wrap.querySelector('.pee-title');
    if (title) title.textContent = say;
    comicWord(q > 0.85 ? '¡PERFECTO!' : q > 0.6 ? '¡UF!' : '¡UPS!', q > 0.85 ? 'perfect' : 'hit');
    // Y la descarga, con el pedal
    later(() => {
      audio.whoosh();
      comicWord('¡FSSSH!', 'splash');
    }, 900);
    later(() => {
      this.dispose();
      this.onDone(q);
    }, 1700);
  }

  dispose() {
    this.done = true;
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    this.wrap.remove();
    for (const o of [this.stream, this.reticle, this.drops, ...this.puddles]) {
      o.removeFromParent();
      o.geometry.dispose();
    }
    this.puddles.length = 0;
    this.cab.shoes.visible = false;
    this.cab.group.visible = false;
    this.camera.fov = this.fov0;
    this.camera.updateProjectionMatrix();
  }
}

// ---------------- Capítulo 5: fotos en el campo de rosas ----------------

type RosePose = 'arriba' | 'cadera' | 'beso' | 'rosa' | 'saludo';
const ROSE_POSES: RosePose[] = ['arriba', 'cadera', 'beso', 'rosa', 'saludo'];
const ROSE_NEED = 3;

/**
 * De vuelta, la planicie llena de rosas de colores: Gas para la moto y Azul se mete entre las rosas a posar. Juegas
 * con Gas, con el móvil: Azul va de un sitio a otro y, en cada sitio, posa un momento (sale «¡Ahora!»); hay que
 * tenerla dentro del recuadro (arrastrar o el joystick para apuntar) y disparar mientras posa. Tres buenas y listo.
 */
export class RoseShoot {
  scene = new THREE.Scene();
  private sky: Sky;
  private sun: Sun;
  private azul: Person;
  /** Gas, con el móvil: se le ve en el plano de antes de empezar (habla él); luego la cámara es su móvil. */
  private gas: Person;
  private t = 0;
  private yaw = 0;
  private pitch = -0.02;
  private state: 'move' | 'pose' | 'relax' | 'done' = 'move';
  private stT = 0;
  private pose: RosePose = 'arriba';
  private poseI = 0;
  private target = new THREE.Vector3();
  private st: SteerState & { walk: number } = { walk: 0 };
  private good = 0;
  private shots = 0;
  private ui: HTMLDivElement;
  private cue: HTMLElement;
  private count: HTMLElement;
  private box: HTMLElement;
  private rose: THREE.Object3D;
  private first = true;
  private started = false;
  private finished = false;
  private tmp = new THREE.Vector3();
  private readonly eye = new THREE.Vector3(0, 1.6, -7.5);

  constructor(private onDone: () => void, looks: { azul?: PersonLook; gas?: PersonLook }, private ctl: { input: Input; hud: Hud }) {
    const sc = this.scene;
    sc.userData.hemiScale = 0.35;
    const sunDir = new THREE.Vector3(-0.4, 0.7, -0.55).normalize();
    sc.fog = new THREE.Fog(0xd6e6f0, 70, 340);
    this.sky = new Sky({ top: 0x2a6fd0, mid: 0x7fbdf2, bottom: 0xdcebf4, clouds: { count: 5, tint: 0xffffff }, avoid: sunDir });
    sc.add(this.sky.group);
    sc.add(new THREE.HemisphereLight(0xcfe6ff, 0x5a6a3a, 1.0));
    this.sun = new Sun(sc, 0xfff0d6, 2.1, sunDir, 22);
    // La planicie: hierba, y al fondo las lomas del Cap de Creus y una franja de mar
    const m = new Merger();
    m.add(G.box, 0x6f8a45, 0, -0.05, 20, 0, 0, 0, 160, 0.1, 140);
    for (let i = 0; i < 12; i++) m.add(G.rock2, i % 2 ? 0x7d8a5a : 0x6f7d4a, -90 + i * 16, -6, 95 + Math.sin(i * 1.7) * 10, 0, i, 0, 40, 22 + (i % 4) * 6, 30);
    for (let i = 0; i < 8; i++) m.add(G.bush, 0x4d6e3a, -40 + i * 11, 0.8, 52 + Math.sin(i) * 5, 0, i, 0, 6, 3, 5);
    // La carretera por detrás y la moto aparcada en el arcén
    m.add(G.box, 0x4a4a50, 0, 0.0, -12, 0, 0, 0, 160, 0.06, 7);
    const ground = m.mesh();
    sc.add(ground);
    const sea = makeSea([600, 300], 0x12577f, sunDir, {});
    sea.position.set(120, -0.2, 40);
    sc.add(sea);
    // Las rosas: miles de flores de colores (una sola malla para las flores y otra para las matas)
    // (21 nov: todas rojas, como el campo de verdad; solo cambia un poco el tono)
    const COLS = [0xd7263d, 0xc21830, 0xe0303f, 0xb3122b, 0xcf1f36, 0xe8414c];
    // Rosales: matas redondeadas y, en cada una, unas cuantas rosas asomando por arriba (metidas en la mata, no
    // encima: si no, parecían vasitos flotando)
    const NB = 1400, PER = 7;
    const bloom = new THREE.DodecahedronGeometry(0.085, 0).scale(1, 0.75, 1);
    const heads = new THREE.InstancedMesh(bloom, new THREE.MeshToonMaterial({ color: 0xffffff }), NB * PER);
    const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshToonMaterial({ color: 0x35602c }), NB);
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let h = 0;
    for (let i = 0; i < NB; i++) {
      const x = (rnd() - 0.5) * 34, z = -2 + rnd() * 30;
      const sy = 0.9 + rnd() * 0.35, sxz = 1.05 + rnd() * 0.3;
      d.position.set(x, 0.2 * sy * 0.8, z);
      d.rotation.set(0, rnd() * 3, 0);
      d.scale.set(sxz, sy, sxz);
      d.updateMatrix();
      bushes.setMatrixAt(i, d.matrix);
      const c = COLS[Math.floor(rnd() * COLS.length)];
      for (let k = 0; k < PER; k++) {
        const a = rnd() * Math.PI * 2, th = rnd() * 1.2;
        const dir = new THREE.Vector3(Math.cos(a) * Math.sin(th), Math.cos(th), Math.sin(a) * Math.sin(th));
        d.position.set(x + dir.x * 0.2 * sxz * 0.92, 0.2 * sy * 0.8 + dir.y * 0.2 * sy * 0.92, z + dir.z * 0.2 * sxz * 0.92);
        d.lookAt(d.position.x + dir.x, d.position.y + dir.y, d.position.z + dir.z);
        d.rotateX(Math.PI / 2);
        d.scale.setScalar(0.85 + rnd() * 0.4);
        d.updateMatrix();
        heads.setMatrixAt(h, d.matrix);
        col.setHex(rnd() < 0.8 ? c : COLS[Math.floor(rnd() * COLS.length)]);
        heads.setColorAt(h++, col);
      }
    }
    sc.add(heads, bushes);
    this.azul = makePerson(looks.azul ?? MARGAUX_LOOK);
    this.azul.root.position.set(0, 0, 4);
    this.azul.root.rotation.y = Math.PI;
    sc.add(this.azul.root);
    this.gas = makePerson(looks.gas ?? MARC_LOOK);
    // (antes de empezar, a unos pasos de ella entre las rosas, con el móvil; luego, la cámara es su móvil)
    this.gas.root.position.set(0.8, 0, 0.5);
    this.gas.root.rotation.y = Math.atan2(-this.gas.root.position.x, 4 - this.gas.root.position.z);
    sc.add(this.gas.root);
    // La rosa que coge para una pose (en la mano derecha)
    const rm = new Merger(false).add(new THREE.IcosahedronGeometry(0.06, 1), 0xd7263d, 0, 0.18, 0).add(G.cyl, 0x2f6b2a, 0, 0.06, 0, 0, 0, 0, 0.012, 0.22, 0.012);
    this.rose = rm.mesh();
    this.rose.visible = false;
    const hand = this.azul.rig?.bones.get('RightHand') ?? this.azul.handR;
    hand.add(this.rose);
    applyShadows(sc);
    settleAmbient(sc);
    // El móvil de Gas: marco, recuadro, contador y el aviso de «¡Ahora!»
    const ui = document.createElement('div');
    ui.className = 'rose-phone';
    ui.innerHTML = '<div class="rp-box"></div><div class="rp-count">📸 0/3</div><div class="rp-cue">✨ ¡Ahora!</div><div class="rp-hint"></div>';
    uiRoot().append(ui);
    this.ui = ui;
    this.box = ui.querySelector('.rp-box')!;
    this.count = ui.querySelector('.rp-count')!;
    this.cue = ui.querySelector('.rp-cue')!;
    (ui.querySelector('.rp-hint') as HTMLElement).textContent = SIDE.roses.hint;
    ui.hidden = true;
    cinema.stop();
    later(() =>
      dialogue(SIDE.roses.start, () => {
        this.started = true;
        ui.hidden = false;
        this.nextSpot();
      }),
    600);
  }

  /** Se va a otro sitio entre las rosas (cerca, para que haya que reencuadrar). */
  private nextSpot() {
    const a = Math.random() * Math.PI * 2;
    const r = 1 + Math.random() * 2.2;
    this.target.set(THREE.MathUtils.clamp(this.azul.root.position.x + Math.cos(a) * r, -4, 4), 0, THREE.MathUtils.clamp(this.azul.root.position.z + Math.sin(a) * r, 2.5, 7));
    this.state = 'move';
    this.stT = 0;
  }

  private shoot() {
    if (!this.started || this.state === 'done') return;
    this.shots++;
    audio.pop();
    vibrate(25);
    comicFlash(0xffffff, 0.45);
    // ¿Dentro del recuadro? (de la cabeza a la cadera)
    const cam = this.lastCam;
    // (el recuadro de verdad, el que se ve: 21 nov, mucho más pequeño)
    const r = this.box.getBoundingClientRect();
    const inBox = (v: THREE.Vector3) => {
      v.project(cam);
      const x = ((v.x + 1) / 2) * window.innerWidth, y = ((1 - v.y) / 2) * window.innerHeight;
      return v.z < 1 && x > r.left && x < r.right && y > r.top && y < r.bottom;
    };
    const head = (this.azul.rig?.bones.get('Head') ?? this.azul.head).getWorldPosition(this.tmp.clone());
    const hips = this.azul.root.position.clone().setY(0.9);
    const framed = inBox(head) && inBox(hips);
    if (!framed) {
      comicWord('¡CLIC!', 'hit');
      bark('Margaux', SIDE.roses.cut);
      return;
    }
    if (this.state !== 'pose' || this.stT < 0.55) {
      comicWord('¡CLIC!', 'hit');
      bark('Margaux', SIDE.roses.blur);
      return;
    }
    this.good++;
    comicWord('¡CLIC!', 'perfect');
    audio.luck();
    bark('Margaux', SIDE.roses.ok[(this.good - 1) % SIDE.roses.ok.length]);
    this.count.textContent = `📸 ${this.good}/${ROSE_NEED}`;
    // La foto, que se queda un momento en la esquina (una polaroid)
    const pol = el('div', 'rp-polaroid', SIDE.roses.poseName[this.pose]);
    this.ui.append(pol);
    later(() => pol.remove(), 2200);
    this.state = 'relax';
    this.stT = 0;
    if (this.good >= ROSE_NEED) {
      this.state = 'done';
      later(() => {
        this.ui.hidden = true;
        this.ctl.hud.setAction(null);
        dialogue(SIDE.roses.end, () => {
          if (this.finished) return;
          this.finished = true;
          this.onDone();
        });
      }, 1600);
    }
  }

  private lastCam!: THREE.PerspectiveCamera;

  update(dt: number, camera: THREE.Camera) {
    const cam = camera as THREE.PerspectiveCamera;
    this.lastCam = cam;
    this.t += dt;
    const input = this.ctl.input;
    // El móvil: arrastrar o el joystick apuntan (y zoom de móvil, para que salga grande)
    if (this.started && this.state !== 'done') {
      const ax = input.axes();
      this.yaw = THREE.MathUtils.clamp(this.yaw - ax.x * 1.1 * dt - input.consumeCam() * 0.5, -0.6, 0.6);
      this.pitch = THREE.MathUtils.clamp(this.pitch + ax.y * 0.6 * dt, -0.25, 0.25);
    } else input.consumeCam();
    const sway = Math.sin(this.t * 1.3) * 0.006 + Math.sin(this.t * 2.9) * 0.004;
    // Antes de empezar, un plano por detrás de Gas: se ven los dos (los globos salen pegados a cada uno)
    this.gas.root.visible = !this.started;
    if (!this.started) {
      animatePerson(this.gas, dt, 'idle');
      cam.position.set(6.5, 1.7, -3.0);
      cam.fov += ((cam.aspect < 1 ? 62 : 44) - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      cam.lookAt(1.86, 1.25, 0.81);
      cam.updateMatrixWorld();
    }
    if (!this.started) {
      // (Azul mira al móvil y espera)
      const az0 = this.azul;
      faceTo(az0.root, Math.atan2(this.eye.x - az0.root.position.x, this.eye.z - az0.root.position.z), dt, 3);
      animatePerson(az0, dt, 'idle');
      this.ctl.hud.setAction(null);
      input.consumeAction();
      this.sun.follow(az0.root.position);
      this.sky.update(cam, dt);
      return;
    }
    cam.position.copy(this.eye);
    if (this.first) {
      this.first = false;
      cam.fov = cam.fov || 50;
    }
    cam.fov += ((this.started ? (cam.aspect < 1 ? 34 : 26) : 50) - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    this.tmp.set(this.eye.x + Math.sin(this.yaw + sway) * 10, this.eye.y + Math.tan(this.pitch + sway) * 10 - 0.3, this.eye.z + Math.cos(this.yaw + sway) * 10);
    cam.lookAt(this.tmp);
    cam.updateMatrixWorld();
    // Azul: va a otro sitio, se gira hacia el móvil, posa un momento y se relaja
    const az = this.azul;
    this.stT += dt;
    const toCam = Math.atan2(this.eye.x - az.root.position.x, this.eye.z - az.root.position.z);
    this.rose.visible = false;
    leanTorso(az, 0, 0, 0);
    if (!this.started || this.state === 'done') {
      faceTo(az.root, toCam, dt, 3);
      animatePerson(az, dt, this.state === 'done' ? 'wave' : 'idle');
    } else if (this.state === 'move') {
      const left = steerTo(az.root, this.st, this.target.x, this.target.z, 1.1, dt, [], 2, 0.3);
      animatePerson(az, dt, steerSpeed(this.st) > 0.08 ? 'walk' : 'idle');
      if (left < 0.15 || this.stT > 4) {
        this.state = 'pose';
        this.stT = 0;
        this.pose = ROSE_POSES[this.poseI++ % ROSE_POSES.length];
      }
    } else if (this.state === 'pose') {
      faceTo(az.root, toCam, dt, 8);
      // (primero se gira y se coloca; la pose dura lo justo)
      const p = this.pose;
      animatePerson(az, dt, p === 'saludo' ? 'wave' : 'idle');
      if (p === 'arriba') {
        az.armL.rotation.set(-2.9, 0, 0.15);
        az.armR.rotation.set(-2.9, 0, -0.15);
      } else if (p === 'cadera') {
        az.armL.rotation.set(0.15, 0, 0.75);
        az.armR.rotation.set(0.15, 0, -0.75);
        az.elbowL.rotation.x = az.elbowR.rotation.x = -1.5;
      } else if (p === 'beso') {
        az.armR.rotation.set(-1.45, 0, -0.25);
        az.elbowR.rotation.x = -2.1;
      } else if (p === 'rosa') {
        this.rose.visible = true;
        az.armR.rotation.set(-1.7, 0, -0.1);
        az.elbowR.rotation.x = -1.2;
        leanTorso(az, 0.12, 0, 0.1);
      }
      if (this.stT > 2.4) {
        this.state = 'relax';
        this.stT = 0;
      }
    } else if (this.state === 'relax') {
      animatePerson(az, dt, 'idle');
      if (this.stT > 0.6) this.nextSpot();
    }
    const posing = this.state === 'pose' && this.stT > 0.55;
    this.cue.classList.toggle('on', posing);
    // ¿Está en el recuadro? (el borde, verde)
    if (this.started) {
      const v = (az.rig?.bones.get('Head') ?? az.head).getWorldPosition(this.tmp).project(cam);
      const r = this.box.getBoundingClientRect();
      const x = ((v.x + 1) / 2) * window.innerWidth, y = ((1 - v.y) / 2) * window.innerHeight;
      this.box.classList.toggle('in', v.z < 1 && x > r.left && x < r.right && y > r.top && y < r.bottom);
    }
    // El botón de disparar (fijo: 📸)
    this.ctl.hud.setIcon('📸');
    const can = this.started && this.state !== 'done';
    this.ctl.hud.setAction(can ? SIDE.roses.btn : null, can);
    if (input.consumeAction() && can) this.shoot();
    this.sun.follow(az.root.position);
    this.sky.update(cam, dt);
  }

  speakerPoint(who: string) {
    if (!/^(Azul|Margaux)$/.test(who)) return null;
    const head = this.azul.rig?.bones.get('Head') ?? this.azul.head;
    const out = head.getWorldPosition(new THREE.Vector3());
    out.y += 0.38;
    return out;
  }

  speakerSide(who: string): 'l' | 'r' | undefined {
    return /^(Azul|Margaux)$/.test(who) ? 'r' : undefined;
  }

  dispose() {
    this.ui.remove();
    this.ctl.hud.setIcon(null);
    this.ctl.hud.setAction(null);
    disposeScene(this.scene);
  }
}
