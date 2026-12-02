import * as THREE from 'three';
import { audio } from '../../core/audio';
import { Sky, Sun, toon, makeSea, vibrate } from '../../core/gfx';
import { Surf } from '../../core/surfaces';
import { stage, type Mission, type MissionCtx, missionFov } from '../../core/stage';
import { MARGAUX_LOOK, MARC_LOOK, castLook } from '../../data/characters';
import { G, Merger, makePerson, animatePerson, type Person } from '../../entities/models';
import { Particles } from '../../entities/fx';
import { hud, livesChip, type Hud } from '../../ui/ui';
import { disposeScene } from '../level';
import { Show } from './show';

/** (5.2.1) El plano en vertical (core/stage.ts, missionFov). */
const PORTRAIT_FOV = 90;

// Lo que nos gusta · y lo que viene: surf (rehecho: el de antes no se podía jugar en el móvil). Azul y Gas, tumbados
// en sus tablas mar adentro.
// 1) Llega una ola: tocar 🏄 seguido para remar hasta llenar la barra (llena, la coge sola y se pone de pie; si no,
//    la ola pasa por debajo y viene otra, sin castigo, y la siguiente cuesta menos).
// 2) De pie, la cámara va detrás de ella, mirando a lo largo de la ola: se ve todo lo que viene. Con el joystick sube
//    y baja por la pared (arriba o izquierda, sube; abajo o derecha, baja), esquiva a los del bodyboard y coge
//    estrellas. 🏄 salta (por encima de quien sea); arriba del todo, junto al labio, es un aéreo. Gas surfea la misma
//    ola a su lado, abajo.
// 3) Tres golpes en una ola, revolcón: esa ola no cuenta, pero las buenas no se pierden (y la siguiente viene más
//    tranquila). Tres olas buenas y ya. Retransmitido: Gas lo comenta en su bocadillo.

const NEED = 3;
const HEARTS = 3;
const WAVE_H = 3.0;
/** Lo rápido que va de pie a lo largo de la ola (m/s). */
const V = 9.5;
/** Lo que dura de pie cada ola (s): la primera, más corta y tranquila. */
const RIDE_S = [24, 28, 32];
/** El joystick a fondo: de abajo arriba de la pared en algo menos de un segundo. */
const U_SPEED = 1.25;
const U_MIN = 0.06;
const U_MAX = 0.9;
/** Desde aquí (arriba, junto al labio) el salto es un aéreo. */
const U_AIR = 0.64;
/** Las tres alturas de la pared donde se ponen los del bodyboard y las estrellas. */
const LANES = [0.16, 0.47, 0.78];
/** Remar: lo que llena la barra cada toque y lo que tarda en llegar la ola. */
const STROKE = 0.15;
const PADDLE_T = 5.2;
/** La espuma, unos metros detrás de ella (el bolsillo de la ola). */
const CURL_GAP = 5.5;

/** La malla de la ola: columnas fijas en el mundo (cada DX m) y puntos de su perfil. */
const NX = 140;
const NP = 26;
const DX = 0.8;
const UP = new THREE.Vector3(0, 1, 0);
const C_DEEP = new THREE.Color(0x0f5486);
const C_MID = new THREE.Color(0x2386c2);
const C_TURQ = new THREE.Color(0x4fd0cf);
const C_SEA = new THREE.Color(0x1f7fb8);
const C_WHITE = new THREE.Color(0xf4fbff);
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _m = new THREE.Vector3();
const _n = new THREE.Vector3();
const _arc = new Float32Array(17);
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;

type State = 'intro' | 'paddle' | 'catch' | 'ride' | 'out' | 'down';
type Kind = 'bb' | 'star';
interface Item {
  kind: Kind;
  x: number;
  u: number;
  /** (los del bodyboard que van subiendo y bajando por la pared: cuánto) */
  drift?: number;
}
interface Live extends Item {
  base: number;
  mesh: THREE.Object3D;
  alive: boolean;
  ph: number;
}

class SurfMission implements Mission {
  readonly scene = new THREE.Scene();
  private hud: Hud;
  private show = new Show('Lo que nos gusta · y lo que viene');
  private me: Person;
  private gas: Person;
  private board: THREE.Mesh;
  private gasBoard: THREE.Mesh;
  private wave: THREE.Mesh;
  private wpos: Float32Array;
  private wcol: Float32Array;
  private sea: THREE.Mesh;
  private fx: Particles;
  private sky: Sky;
  private sun: Sun;
  /** Los del bodyboard y las estrellas (se reciclan) y lo que hay ahora en la ola. */
  private poolBB: THREE.Object3D[] = [];
  private poolStar: THREE.Object3D[] = [];
  private live: Live[] = [];
  private plan: Item[] = [];
  private planI = 0;
  /** La barra de remar (en pantalla, encima del botón). */
  private meter: HTMLDivElement;
  private meterFill: HTMLElement;
  private meterText: HTMLElement;

  private state: State = 'intro';
  private stT = 0;
  private t = 0;
  private slow = 1;
  private good = 0;
  /** Olas intentadas (para la dificultad: si se cae, la siguiente es algo más fácil). */
  private fails = 0;
  private hearts = HEARTS;
  private maxHearts = HEARTS;
  private hits = 0;
  private stars = 0;
  private waveStars = 0;
  private airs = 0;
  private result: 'good' | 'wipe' | 'miss' = 'good';
  // La ola
  private waveZ = -46;
  private waveH = 0;
  private broken = false;
  private curlX = -40;
  // Remando
  private power = 0;
  private ready = false;
  /** Olas que se le han escapado seguidas (remando poco). */
  private missed = 0;
  private bz = 0;
  // De pie
  private x = 0;
  private u = 0.45;
  private uv = 0;
  private rideT = 0;
  private rideLen = RIDE_S[0];
  private air = 0;
  private airDur = 1;
  private airH = 1;
  private spin = false;
  private inv = 0;
  private wob = 0;
  private arcLen = 6;
  /** Hacia dónde queda «arriba de la pared» en la pantalla (para el joystick). */
  private scr = new THREE.Vector2(-0.7, 0.7);
  // Gas, en la misma ola
  private gx = 0;
  private gu = 0.14;
  private goff = -0.7;
  private gair = 0;
  private airCallAt = -9;
  private prevX = 0;
  // Cámara
  private camAt = new THREE.Vector3();
  private look = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  private _q = new THREE.Quaternion();
  private _q2 = new THREE.Quaternion();
  private _q3 = new THREE.Quaternion();
  private _p = new THREE.Vector3();
  private _gp = new THREE.Vector3();
  private _gn = new THREE.Vector3();
  private paintKey = '';
  /** (al cogerla: de dónde salen las tablas, para que no salten; después de la ola: dónde se quedan) */
  private fromMe = new THREE.Vector3();
  private fromGas = new THREE.Vector3();
  private rest = new THREE.Vector3();

  /** (para que los bocadillos de Azul salgan de su cabeza) */
  get azul() {
    return this.me;
  }
  private onTap = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, .pause, .ap-sheet')) return;
    // Remando, toda la pantalla rema; de pie, la izquierda es del joystick y el resto salta
    if (this.state === 'paddle') return this.press();
    if (this.state === 'ride' && e.clientX >= window.innerWidth * 0.45) this.press();
  };

  constructor(private ctx: MissionCtx, private onDone: () => void) {
    const sc = this.scene;
    const sunDir = new THREE.Vector3(0.4, 0.55, 0.7).normalize();
    sc.fog = new THREE.Fog(0xcfe4f2, 60, 240);
    this.sky = new Sky({ top: 0x2a6fd0, mid: 0x86c6f2, bottom: 0xf6e8cf, sun: { color: 0xfff1d6, dir: sunDir, size: 80 }, clouds: { count: 7, tint: 0xffffff } });
    sc.add(this.sky.group);
    sc.userData.hemiScale = 0.35;
    sc.add(new THREE.HemisphereLight(0xeaf2ff, 0x3a6a8a, 1.0));
    this.sun = new Sun(sc, 0xfff1dc, 3.2, sunDir, 26);
    // (el mar va con la cámara: su dibujo es del mundo, así que se ve correr igual)
    this.sea = makeSea([600, 600], 0x1f7fb8, sunDir);
    this.sea.position.set(0, -0.05, 60);
    sc.add(this.sea);
    // La playa al fondo (hacia donde van las olas), con sus casitas blancas y unas lomas, a lo largo de todo el paseo
    const m = new Merger();
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(1400, 60).rotateX(-Math.PI / 2), toon({ color: 0xe6cf9c, surf: Surf.Sand }));
    sand.position.set(150, 0.25, 110);
    sand.userData.noCast = true;
    sc.add(sand);
    for (let i = 0; i < 64; i++) {
      const x = -150 + i * 9.5 + Math.sin(i * 2.3) * 3;
      m.add(G.box, 0xf6f1e4, x, 2.2, 132 + (i % 3) * 3, 0, 0, 0, 5 + (i % 2) * 2, 4 + (i % 4), 5);
      m.add(G.box, i % 3 ? 0xd9a35a : 0x2f7fc4, x, 4.5 + (i % 4) * 0.5, 132 + (i % 3) * 3, 0, 0, 0, 5.4 + (i % 2) * 2, 0.4, 5.4);
    }
    for (let i = 0; i < 15; i++) m.add(G.bush, 0x5f8a46, -180 + i * 45, 6, 160, 0, i, 0, 40, 16, 20);
    sc.add(m.mesh());
    // La ola: una malla viva, columna a columna a lo largo de la ola. Cada columna es su perfil: la espalda, la
    // cresta, el labio (que justo en la espuma se tira hacia delante: el tubo) y la pared cóncava hasta el seno.
    // Detrás de ella, ya rota, es espuma blanca. Las columnas están fijas en el mundo: los trazos claros de la pared
    // pasan a su lado y se nota la velocidad.
    const wg = new THREE.BufferGeometry();
    this.wpos = new Float32Array(NX * NP * 3);
    this.wcol = new Float32Array(NX * NP * 3);
    wg.setAttribute('position', new THREE.BufferAttribute(this.wpos, 3).setUsage(THREE.DynamicDrawUsage));
    wg.setAttribute('color', new THREE.BufferAttribute(this.wcol, 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < NX - 1; i++)
      for (let k = 0; k < NP - 1; k++) {
        const a = i * NP + k, b2 = (i + 1) * NP + k;
        idx.push(a, b2, a + 1, b2, b2 + 1, a + 1);
      }
    wg.setIndex(idx);
    this.wave = new THREE.Mesh(wg, toon({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 }));
    this.wave.frustumCulled = false;
    this.wave.userData.noCast = true;
    sc.add(this.wave);
    // Los del bodyboard (tumbados en su tabla, cogiendo la misma ola): de colores vivos, para verlos de lejos
    const cols: [number, number][] = [[0xe0533a, 0x222222], [0xff3d8b, 0x1f4fa8], [0xffa62b, 0x2b2b2b], [0x3fc27a, 0xd7263d]];
    for (let i = 0; i < 10; i++) {
      const [bc, wc] = cols[i % cols.length];
      const g = new Merger(false);
      g.add(G.box, bc, 0.05, 0.06, 0, 0, 0, 0, 1.3, 0.1, 0.62);
      g.add(G.box, wc, -0.12, 0.24, 0, 0, 0, 0, 0.78, 0.26, 0.38);
      g.add(G.sphere, 0x2b1d14, 0.42, 0.36, 0, 0, 0, 0, 0.3, 0.3, 0.3);
      g.add(G.box, wc, -0.74, 0.18, 0.1, 0, 0, 0.25, 0.55, 0.13, 0.13);
      g.add(G.box, wc, -0.74, 0.2, -0.1, 0, 0, -0.15, 0.55, 0.13, 0.13);
      g.add(G.box, 0xf6c7a0, 0.5, 0.16, 0.26, 0, 0.5, 0, 0.42, 0.09, 0.1);
      g.add(G.box, 0xf6c7a0, 0.5, 0.16, -0.26, 0, -0.5, 0, 0.42, 0.09, 0.1);
      const mesh = g.mesh();
      mesh.visible = false;
      sc.add(mesh);
      this.poolBB.push(mesh);
    }
    // Las estrellas: doradas, girando, flotando sobre la pared
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.17 : 0.42, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.05);
    const starMat = toon({ color: 0xffd23f, emissive: 0x7a5a00, roughness: 0.4 });
    for (let i = 0; i < 28; i++) {
      const s = new THREE.Mesh(starGeo, starMat);
      s.visible = false;
      s.userData.noCast = true;
      sc.add(s);
      this.poolStar.push(s);
    }
    // Las tablas y ellos dos (con el bañador del capítulo de la playa)
    const boardGeo = new THREE.CapsuleGeometry(0.25, 1.45, 6, 14).rotateX(Math.PI / 2);
    boardGeo.scale(1, 0.16, 1);
    this.board = new THREE.Mesh(boardGeo, toon({ color: 0xf2c94c }));
    this.gasBoard = new THREE.Mesh(boardGeo, toon({ color: 0xe0533a }));
    sc.add(this.board, this.gasBoard);
    this.me = makePerson(castLook({ ...MARGAUX_LOOK, shorts: true }, 'azul_playa'));
    this.gas = makePerson(castLook({ ...MARC_LOOK, shorts: true }, 'gas_playa'));
    sc.add(this.me.root, this.gas.root);
    this.fx = new Particles(sc, 110);

    this.hud = hud(() => this.press(), () => {}, '', true);
    this.hud.setIcon('🏄');
    this.show.bind(this.hud);
    this.hud.setObjective(`🌊 ${NEED} olas buenas`);
    // La barra de remar: en medio, abajo, encima de ella; se llena tocando y, llena, se pone dorada
    this.meter = document.createElement('div');
    this.meter.style.cssText =
      'position:fixed;left:50%;bottom:calc(max(22px, env(safe-area-inset-bottom)) + 122px);transform:translateX(-50%);display:none;flex-direction:column;align-items:center;gap:7px;pointer-events:none;z-index:6';
    this.meterText = document.createElement('div');
    this.meterText.style.cssText = 'font-weight:900;font-size:17px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7),0 0 10px rgba(0,0,0,.35);white-space:nowrap';
    const bar = document.createElement('div');
    bar.style.cssText = 'position:relative;width:min(220px,56vw);height:18px;border-radius:999px;background:rgba(18,40,66,.6);border:3px solid #fff;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.3)';
    this.meterFill = document.createElement('i');
    this.meterFill.style.cssText = 'position:absolute;left:0;top:0;bottom:0;width:0;border-radius:999px;background:linear-gradient(90deg,#4fd0cf,#7fe3ff);transition:width .08s linear';
    bar.append(this.meterFill);
    this.meter.append(this.meterText, bar);
    document.getElementById('ui')?.append(this.meter);
    window.addEventListener('pointerdown', this.onTap);
    this.paint();
    this.placeBoards(0);
    this.camPaddle(this.camAt, this.lookAt);
    ctx.camera.position.copy(this.camAt);
    this.look.copy(this.lookAt);
    ctx.camera.lookAt(this.look);
    this.show.intro('Surf', 'Azul & Gas · mar adentro', 'Toca 🏄 seguido para remar. De pie, joystick arriba y abajo por la ola: esquiva a los del bodyboard y coge estrellas. 🏄 salta. Tres olas buenas.', 4.2);
  }

  // ---------------------------------------------------------------- La ola

  /** La altura de la ola en x: igual a lo largo; donde ya ha roto (detrás de ella), espuma; muy por delante, el hombro. */
  private hAt(x: number) {
    if (!this.broken) return this.waveH * (0.92 + 0.08 * Math.cos(x * 0.05));
    const d = x - this.curlX;
    return this.waveH * (d < 0 ? 0.42 + 0.58 * Math.exp(d / 2.5) : 1 - 0.3 * smooth(d, 45, 100));
  }
  /** Cuánto se tira el labio (1: el tubo, justo donde rompe). */
  private pitchAt(x: number) {
    if (!this.broken) return 0;
    const d = x - this.curlX;
    return d < 0 ? clamp(1 + d / 3, 0, 1) : Math.exp(-((d / 2.4) ** 2));
  }
  /** La pared: z (desde la cresta) a la altura y; cóncava, vertical arriba y tendida abajo. */
  private zFace(y: number, H: number) {
    const zt = 0.4 + 1.5 * H;
    const f = H > 0.01 ? 1 - clamp(y / H, 0, 1) : 1;
    return 0.25 + (zt - 0.25) * f ** 1.8;
  }
  /** La normal de la pared a la altura y (hacia fuera: la playa y arriba). */
  private faceNormal(y: number, H: number, out: THREE.Vector3) {
    const dy = Math.max(0.02, 0.06 * H);
    const z1 = this.zFace(y, H), z2 = this.zFace(Math.max(0, y - dy), H);
    return out.set(0, Math.max(0.001, z2 - z1), dy).normalize();
  }
  /** La altura en la pared a una fracción u del camino de abajo (0) arriba (1), medido a lo largo de la pared. */
  private faceY(u: number, H: number) {
    const N = 16;
    _arc[0] = 0;
    let py = 0, pz = this.zFace(0, H);
    for (let i = 1; i <= N; i++) {
      const y = (H * i) / N, z = this.zFace(y, H);
      _arc[i] = _arc[i - 1] + Math.hypot(y - py, z - pz);
      py = y;
      pz = z;
    }
    this.arcLen = _arc[N];
    const want = clamp(u, 0, 1) * _arc[N];
    for (let i = 1; i <= N; i++)
      if (_arc[i] >= want) return (H * (i - 1 + (want - _arc[i - 1]) / Math.max(1e-6, _arc[i] - _arc[i - 1]))) / N;
    return H;
  }
  /** Un punto de la pared (x a lo largo de la ola, u de abajo arriba) y, si se pide, su normal. */
  private onFace(x: number, u: number, out: THREE.Vector3, n?: THREE.Vector3) {
    const H = Math.max(0.05, this.hAt(x));
    const y = this.faceY(u, H);
    out.set(x, y, this.waveZ + this.zFace(y, H));
    if (n) this.faceNormal(y, H, n);
    return out;
  }

  /** Rehace la ola de x0 a x0 + NX·DX (columnas fijas en el mundo, con los bordes hundidos en el mar). */
  private buildWave(from: number) {
    const pos = this.wpos, col = this.wcol;
    const x0 = Math.floor(from / DX) * DX;
    // (la ola que se muere se queda del color del mar: si no, quedaba una franja oscura hasta el horizonte)
    this.wave.visible = this.waveH > 0.04;
    const fade = clamp(1 - this.waveH / 1.4, 0, 1) ** 1.5;
    let v = 0;
    const put = (x: number, y: number, z: number, c: THREE.Color) => {
      if (fade > 0) c = _c2.copy(c).lerp(C_SEA, fade);
      pos[v] = x;
      pos[v + 1] = y;
      pos[v + 2] = z;
      col[v] = c.r;
      col[v + 1] = c.g;
      col[v + 2] = c.b;
      v += 3;
    };
    for (let i = 0; i < NX; i++) {
      const x = x0 + i * DX;
      const H = this.hAt(x) * smooth(i, 0, 6) * smooth(NX - 1 - i, 0, 16);
      const p = this.pitchAt(x);
      const d = x - this.curlX;
      // (la espuma de lo ya roto, con su grumo; y el blanco de la cresta que se tira)
      const ww = this.broken ? clamp(0.25 - d / 1.4, 0, 1) : 0;
      const grain = 0.9 + 0.1 * Math.sin(x * 3.3 + this.t * 6) * Math.sin(x * 1.7 - this.t * 3);
      const zt = 0.4 + 1.5 * H;
      for (let k = 0; k < 8; k++) {
        const s = k / 7;
        _c.copy(C_DEEP).lerp(C_MID, s).lerp(C_WHITE, ww * grain);
        put(x, H * s * s * (3 - 2 * s), -7 + 7 * s, _c);
      }
      for (let k = 0; k < 4; k++) {
        const t = (k + 1) / 4;
        _c.copy(C_TURQ).lerp(C_WHITE, Math.min(1, 0.4 + 0.6 * p + ww) * grain);
        put(x, H + Math.sin(t * Math.PI) * 0.1 * H - p * t * t * 0.62 * H, 0.15 * t + p * t * 0.95 * H, _c);
      }
      for (let k = 0; k < 12; k++) {
        const s = k / 11;
        const y = H * (1 - s);
        // (trazos claros de agua en la pared, quietos en el mundo: pasan a su lado al surfear)
        const streak = k > 2 && k < 10 && hash(Math.floor((x + k * 1.3) / 2.4), k) > 0.86 ? 0.2 : 0;
        const sheen = 0.06 * Math.sin(x * 0.7 + k * 0.6);
        _c.copy(C_TURQ).lerp(C_DEEP, clamp(s ** 0.6 + sheen, 0, 1)).lerp(C_WHITE, Math.max(ww * grain, k === 0 ? 0.35 : 0, streak));
        put(x, y, this.zFace(y, H), _c);
      }
      _c.copy(C_DEEP).lerp(C_SEA, 0.5).lerp(C_WHITE, ww * 0.6 * grain);
      put(x, 0, zt + 3, _c);
      put(x, -0.02, zt + 10, C_SEA);
    }
    const g = this.wave.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.computeVertexNormals();
  }

  // ---------------------------------------------------------------- Marcador

  private paint() {
    const ride = this.state === 'ride' || this.state === 'catch';
    const prog = ride ? Math.round(clamp(this.rideT / this.rideLen, 0, 1) * 25) * 4 : -1;
    const key = `${this.good}|${this.hearts}|${this.stars}|${prog}`;
    if (key === this.paintKey) return;
    this.paintKey = key;
    // (de pie, lo que queda de ola: una barrita en el mismo chip)
    const bar =
      prog >= 0
        ? ` <i style="display:inline-block;vertical-align:middle;width:54px;height:7px;border-radius:9px;background:rgba(255,255,255,.3);overflow:hidden"><i style="display:block;height:100%;width:${prog}%;background:#ffd23f;border-radius:9px"></i></i>`
        : '';
    this.show.score(`<span class="chip">🌊 ${this.good}/${NEED}${bar}</span>${livesChip('🏄', this.hearts, this.maxHearts)}<span class="chip">⭐ ${this.stars}</span>`);
  }

  private setMeter(on: boolean) {
    const want = on ? 'flex' : 'none';
    if (this.meter.style.display !== want) this.meter.style.display = want;
    if (!on) return;
    this.meterFill.style.width = `${Math.round(this.power * 100)}%`;
    const txt = this.ready ? '¡Lista! Ya la coges' : '¡Rema! Toca 🏄 seguido';
    if (this.meterText.textContent !== txt) {
      this.meterText.textContent = txt;
      this.meterFill.style.background = this.ready ? 'linear-gradient(90deg,#ffd23f,#ffb000)' : 'linear-gradient(90deg,#4fd0cf,#7fe3ff)';
    }
  }

  // ---------------------------------------------------------------- Lo que pasa

  /** El botón 🏄: remar (mientras viene la ola) o saltar (de pie; arriba del todo, un aéreo). */
  private press() {
    if (this.state === 'paddle') {
      if (this.ready) return;
      // (si se le han escapado olas seguidas, cada palada cuenta más: nunca se queda atascada aquí)
      this.power = Math.min(1, this.power + STROKE * (1 + 0.4 * Math.min(3, this.missed)));
      audio.knock(0.18, 500, 0.05);
      this.fx.burst(_a.set(this.board.position.x + (Math.random() < 0.5 ? -0.4 : 0.4), 0.1, this.bz + 0.3), 'spray', 3, 0.6, 0.35);
      if (this.power >= 1) {
        this.ready = true;
        audio.chime(2);
        vibrate(15);
      }
    } else if (this.state === 'ride' && this.air <= 0) {
      const high = this.u >= U_AIR;
      this.spin = high;
      this.airDur = high ? 1.05 : 0.7;
      this.airH = high ? 2.0 : 1.0;
      this.air = this.airDur;
      audio.whoosh();
      vibrate(15);
      this.fx.burst(this.board.position.clone(), 'spray', high ? 12 : 6, 1.2, high ? 1.3 : 0.8);
      if (high) {
        this.airs++;
        this.stars += 3;
        this.waveStars += 3;
        this.slow = 0.55;
        if (this.t - this.airCallAt > 4) {
          this.airCallAt = this.t;
          this.show.call(this.airs === 1 ? '¡Aéreo! Tres estrellas' : ['¡Otro aéreo!', '¡Qué vuelo!', '¡Volando!'][this.airs % 3], true);
        }
        this.paint();
      }
    }
  }

  /** Empieza la ola siguiente: los dos tumbados en sus tablas y una ola que se levanta a lo lejos. */
  private nextWave() {
    if (this.good >= NEED) return this.win();
    this.state = 'paddle';
    this.stT = 0;
    this.waveZ = -46;
    this.waveH = 0.3;
    this.broken = false;
    this.curlX = -40;
    this.power = 0;
    this.ready = false;
    this.bz = 0;
    this.x = 0;
    this.u = 0.12;
    this.uv = 0;
    this.air = this.inv = this.wob = 0;
    // (y, tras dos revolcones seguidos, un golpe más de margen)
    this.maxHearts = HEARTS + (this.fails >= 2 ? 1 : 0);
    this.hearts = this.maxHearts;
    this.hits = this.waveStars = 0;
    this.clearItems();
    this.paint();
    // (cámara de remar, de golpe: se viene de otra ola)
    this.camPaddle(this.camAt, this.lookAt);
    this.ctx.camera.position.copy(this.camAt);
    this.look.copy(this.lookAt);
    // (después de un revolcón ya lo ha dicho: «que viene otra»)
    const first = this.good === 0 && this.fails === 0 && this.result !== 'miss';
    if (this.result !== 'wipe') this.show.call(first ? '¡Ahí viene una!' : this.good === NEED - 1 ? '¡La última, que viene!' : '¡Otra! Esta es buena', true);
  }

  /** La coge: la ola la levanta, se pone de pie y gira a lo largo de la ola. */
  private catchIt() {
    this.missed = 0;
    this.state = 'catch';
    this.stT = 0;
    this.broken = true;
    this.x = 0;
    this.u = 0.12;
    this.goff = -1.6;
    this.gx = -1.6;
    this.gu = 0.1;
    this.gair = 0;
    const lvl = Math.min(this.good, RIDE_S.length - 1);
    this.rideLen = RIDE_S[lvl];
    this.rideT = 0;
    this.makePlan(lvl);
    this.fromMe.copy(this.board.position);
    this.fromGas.copy(this.gasBoard.position);
    audio.whoosh();
    vibrate(25);
    this.show.call('¡De pie!', true);
    this.setMeter(false);
  }

  /** Los del bodyboard y las estrellas de esta ola. Filas a distancias fijas: siempre queda un hueco (y da tiempo a llegar). */
  private makePlan(lvl: number) {
    // (después de cada revolcón, la siguiente ola viene más tranquila: filas más separadas y menos dobles)
    const ease = 1 + Math.min(4, this.fails) * 0.18;
    const len = this.rideLen * V;
    const items: Item[] = [];
    const gap = [22, 17, 15][lvl] * ease;
    const dbl = ([0.12, 0.4, 0.55][lvl] / ease) * (this.fails > 2 ? 0.5 : 1);
    const drift = [0, 0.2, 0.35][lvl] / ease;
    let x = 36;
    let row = 0;
    while (x < len - 14) {
      const free = Math.floor(Math.random() * 3);
      const taken = [0, 1, 2].filter((l) => l !== free);
      // (una sola fila de dos: la mitad de las veces se deja libre una de las otras dos)
      const two = Math.random() < dbl;
      const block = two ? taken : [taken[Math.floor(Math.random() * 2)]];
      for (const l of block) items.push({ kind: 'bb', x, u: LANES[l] + (Math.random() - 0.5) * 0.06, drift: !two && l !== 1 && Math.random() < drift ? 0.13 : 0 });
      // Estrellas antes de la fila, en el hueco que queda libre (llevan a donde no hay nadie); si el libre es el de
      // arriba, a veces una escalera hasta el labio, para el aéreo
      const n = 3 + Math.floor(Math.random() * 2);
      if (row % 3 === 2 && free === 2) {
        for (let i = 0; i < 4; i++) items.push({ kind: 'star', x: x - gap * 0.62 + i * 2.6, u: THREE.MathUtils.lerp(LANES[1], 0.86, i / 3) });
      } else for (let i = 0; i < n; i++) items.push({ kind: 'star', x: x - 4 - (n - 1 - i) * 2.6, u: LANES[free] });
      x += gap + Math.random() * 6;
      row++;
    }
    // (y al final, la última fila de estrellas, por en medio)
    for (let i = 0; i < 4; i++) items.push({ kind: 'star', x: len - 8 + i * 2.6, u: LANES[1] });
    items.sort((a, b) => a.x - b.x);
    this.plan = items;
    this.planI = 0;
  }

  private clearItems() {
    for (const o of this.live) o.mesh.visible = false;
    this.live.length = 0;
    this.plan = [];
    this.planI = 0;
    for (const m of [...this.poolBB, ...this.poolStar]) m.visible = false;
  }

  /** Lo que ya está cerca sale a la ola; lo que queda atrás se recoge. */
  private spawn() {
    while (this.planI < this.plan.length && this.plan[this.planI].x < this.x + 64) {
      const it = this.plan[this.planI++];
      const pool = it.kind === 'bb' ? this.poolBB : this.poolStar;
      const mesh = pool.find((m) => !m.visible && !this.live.some((o) => o.mesh === m));
      if (!mesh) continue;
      mesh.visible = true;
      this.live.push({ ...it, base: it.u, mesh, alive: true, ph: 0 });
    }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const o = this.live[i];
      if (o.x < this.x - 9 || (!o.alive && o.kind === 'star')) {
        o.mesh.visible = false;
        this.live.splice(i, 1);
      }
    }
  }

  /** Choques con los del bodyboard (si no va por el aire ni acaba de chocar) y estrellas cogidas. */
  private collide() {
    for (const o of this.live) {
      if (!o.alive) continue;
      const dx = Math.abs(o.x - this.x);
      if (dx > 1.0) continue;
      const side = Math.abs(o.u - this.u) * this.arcLen;
      if (o.kind === 'star') {
        if (side < 0.85 && (this.air <= 0 || this.airH * 4 * this.airK() * (1 - this.airK()) < 1.4)) {
          o.alive = false;
          this.stars++;
          this.waveStars++;
          audio.chime(Math.min(6, this.waveStars % 7));
          this.fx.burst(o.mesh.position.clone(), '✨', 3, 1.0, 0.6);
          this.paint();
        }
      } else if (side < 0.72 && dx < 0.9 && this.air <= 0 && this.inv <= 0) {
        o.alive = false;
        this.crash(o);
        if (this.state !== 'ride') return;
      }
    }
  }

  private airK() {
    return clamp(1 - this.air / this.airDur, 0, 1);
  }

  private crash(o: Live) {
    // (el del bodyboard sale despedido: se le deja de ver entre la espuma)
    o.mesh.visible = false;
    this.hearts--;
    this.hits++;
    this.inv = 1.6;
    this.wob = 0.7;
    this.slow = 0.5;
    audio.hit();
    vibrate([40, 30, 60]);
    this.fx.burst(o.mesh.position.clone(), 'spray', 18, 1.8, 1.3);
    this.paint();
    if (this.hearts <= 0) return this.wipe();
    this.show.call(this.hearts === 1 ? '¡Cuidado, que es la última!' : ['¡Uy, ese no!', '¡Esquívalos!'][this.hits % 2], false);
  }

  /** Revolcón: esta ola no cuenta (las buenas siguen ahí) y viene otra. */
  private wipe() {
    this.state = 'down';
    this.stT = 0;
    this.result = 'wipe';
    this.fails++;
    audio.boo();
    audio.splash();
    vibrate([40, 30, 80]);
    this.fx.burst(this.board.position.clone().setY(this.board.position.y + 0.5), 'spray', 26, 2.2, 1.6);
    this.show.call('¡Menudo revolcón!', false);
    this.paint();
  }

  /** Ola entera: se acaba (se va deshaciendo bajo sus pies) y cuenta. */
  private kickOut() {
    this.state = 'out';
    this.stT = 0;
    this.result = 'good';
    this.good++;
    this.fails = 0;
    audio.chime(3);
    audio.cheer(0.4);
    vibrate([20, 30, 20]);
    this.show.call(this.hits === 0 ? '¡Olaza! Sin un golpe' : this.waveStars >= 12 ? '¡Ola buena y llena de estrellas!' : '¡Ola buena!', true);
    this.paint();
  }

  // ---------------------------------------------------------------- Cada fotograma

  update(dtRaw: number) {
    missionFov(this.ctx.camera, PORTRAIT_FOV);
    this.slow += (1 - this.slow) * Math.min(1, dtRaw * 2.2);
    const dt = dtRaw * this.slow;
    this.t += dt;
    this.stT += dt;
    this.fx.update(dt);
    const input = this.ctx.input;
    if (input.consumeAction()) this.press();
    const ax = input.axes();
    const cam = this.ctx.camera;
    this.prevX = this.x;
    switch (this.state) {
      case 'intro':
        if (this.stT > 3.4) this.nextWave();
        break;
      case 'paddle': {
        // La ola: aparece a lo lejos, crece y llega en PADDLE_T s
        this.waveZ = -46 + (43.2 * this.stT) / PADDLE_T;
        this.waveH = THREE.MathUtils.lerp(0.3, WAVE_H, smooth(this.stT, 0, PADDLE_T * 0.9));
        if (this.stT > 0.9 && this.stT - dt <= 0.9) this.show.call('¡Rema, rema!', true);
        if (!this.ready) this.power = Math.max(0, this.power - dt * 0.03);
        this.bz += (0.35 + this.power) * 0.5 * dt;
        this.setMeter(this.stT > 0.6);
        // Llega: si la barra está llena, la coge; si no, le pasa por debajo (y viene otra)
        if (this.waveZ + 2.6 >= this.bz) {
          if (this.ready) this.catchIt();
          else {
            this.state = 'down';
            this.stT = 0;
            this.result = 'miss';
            this.missed++;
            this.setMeter(false);
            audio.boo();
            this.show.call('¡Se escapa! Rema más rápido', false);
          }
        }
        break;
      }
      case 'catch': {
        // (la ola la levanta y la lleva: se pone de pie y gira a lo largo de la ola; la espuma llega por detrás)
        const k = smooth(this.stT, 0, 1.2);
        this.waveZ += dt * 1.2;
        this.x += V * k * dt;
        this.u = THREE.MathUtils.lerp(0.12, 0.45, k);
        this.curlX = THREE.MathUtils.lerp(this.x - 40, this.x - CURL_GAP, k);
        this.rideGas(dt);
        if (this.stT >= 1.2) {
          this.state = 'ride';
          this.stT = 0;
        }
        break;
      }
      case 'ride': {
        this.rideT += dt;
        this.waveZ += dt * 1.2;
        this.x += V * dt * (this.wob > 0 ? 0.75 : 1);
        this.curlX = this.x - CURL_GAP;
        // Joystick: hacia donde queda «arriba de la pared» en la pantalla, sube; al revés, baja (en el aire, poco).
        // La pared sube hacia arriba a la izquierda: tanto arriba como izquierda suben, cada uno a fondo
        const wx = Math.sign(this.scr.x) * smooth(Math.abs(this.scr.x), 0.1, 0.35);
        const wy = Math.sign(this.scr.y) * smooth(Math.abs(this.scr.y), 0.1, 0.35);
        const want = clamp(ax.x * wx + ax.y * wy, -1, 1) * U_SPEED * (this.air > 0 ? 0.35 : 1);
        this.uv += (want - this.uv) * Math.min(1, dt * 12);
        this.u = clamp(this.u + this.uv * dt, U_MIN, U_MAX);
        if (this.air > 0) {
          this.air -= dt;
          if (this.air <= 0) {
            this.air = 0;
            audio.knock(0.25, 420, 0.06);
            this.fx.burst(this.board.position.clone(), 'spray', 8, 1.0, 0.7);
          }
        }
        this.inv -= dt;
        this.wob -= dt;
        this.spawn();
        this.collide();
        this.rideGas(dt);
        if (this.state === 'ride' && this.rideT >= this.rideLen) this.kickOut();
        this.paint();
        break;
      }
      case 'out':
        // (el final de la ola: se va deshaciendo y ella frena hasta pararse encima)
        this.waveZ += dt * 1.2;
        this.waveH = Math.max(0.45, this.waveH - dt * 1.9);
        this.x += V * dt * (1 - smooth(this.stT, 0.1, 1.4));
        this.curlX = this.x - CURL_GAP - this.stT * 4;
        if (this.air > 0) this.air = Math.max(0, this.air - dt);
        this.rideGas(dt);
        if (this.stT > 1.4) {
          this.state = 'down';
          this.stT = 0;
          this.rest.copy(this.board.position).setY(0);
          // (corte: de frente a los dos, sentados en sus tablas; la cámara se acerca despacio)
          const tall = cam.aspect < 1;
          cam.position.set(this.rest.x + 3.4, 2.7, this.rest.z + (tall ? 8.2 : 7));
          this.look.set(this.rest.x - 1.1, 0.8, this.rest.z - 0.5);
        }
        break;
      case 'down':
        // La ola se va hacia la playa (y se deshace); los dos se quedan detrás, sentados en sus tablas
        this.waveZ += dt * (this.result === 'miss' ? 9 : 1.2);
        this.waveH = Math.max(0, this.waveH - dt * (this.result === 'miss' ? 2.2 : this.result === 'wipe' ? 1.1 : 0.9));
        if (this.result === 'wipe' && this.stT > 1.3 && this.stT - dt <= 1.3) this.show.call('Tranquila, que viene otra', true);
        if (this.stT > (this.result === 'miss' ? 1.6 : 2.6)) this.nextWave();
        break;
    }
    if (this.state !== 'paddle') this.setMeter(false);
    const surfing = this.state === 'catch' || this.state === 'ride' || this.state === 'out';
    // Las tablas, ellos y lo que hay en la ola
    this.placeBoards(dt);
    this.placeItems(dt);
    // La ola alrededor de lo que se ve (de pie, sobre todo por delante) y la espuma que salta donde rompe
    const along = surfing || (this.state === 'down' && this.result !== 'miss');
    this.buildWave(along ? this.x - 18 : this.board.position.x - (NX * DX) / 2);
    this.wave.position.set(0, 0, this.waveZ);
    if (this.broken && this.waveH > 0.5 && Math.random() < dt * 18) {
      const H = this.hAt(this.curlX);
      this.fx.burst(_a.set(this.curlX + Math.random() * 1.5, H * 0.85, this.waveZ + this.zFace(H * 0.5, H)), 'spray', 2, 1.4, 1.6);
    }
    // Cámara: remando, de frente a ellos con la ola detrás; de pie, detrás de ella a lo largo de la ola
    if (this.state === 'paddle' || (this.state === 'down' && this.result === 'miss')) {
      this.camPaddle(this.camAt, this.lookAt);
      cam.position.lerp(this.camAt, Math.min(1, dtRaw * 3));
      this.look.lerp(this.lookAt, Math.min(1, dtRaw * 3));
    } else if (this.state === 'catch') {
      this.camPaddle(_a, _b);
      this.camRide(this.camAt, this.lookAt);
      const k = smooth(this.stT, 0.1, 1.2);
      this.camAt.lerpVectors(_a, this.camAt, k);
      this.lookAt.lerpVectors(_b, this.lookAt, k);
      cam.position.lerp(this.camAt, Math.min(1, dtRaw * 6));
      this.look.lerp(this.lookAt, Math.min(1, dtRaw * 6));
    } else if (this.state === 'down') {
      if (this.result === 'good') {
        // (después de una ola buena: de frente a los dos, sentados en sus tablas, con el mar tranquilo detrás)
        this.camAt.set(this.rest.x + 2.4, 2.2, this.rest.z + (cam.aspect < 1 ? 6.6 : 5.6));
        this.lookAt.set(this.rest.x - 1.1, 0.8, this.rest.z - 0.5);
        cam.position.lerp(this.camAt, Math.min(1, dtRaw * 0.8));
      } else this.lookAt.copy(this.me.root.position).add(_a.set(1.5, 0.6, 0.6));
      this.look.lerp(this.lookAt, Math.min(1, dtRaw * 2));
    } else if (this.state === 'out') {
      // (la ola se deshace: la cámara no baja con ella, solo sigue a lo largo, cada vez más despacio)
      const dx = this.x - this.prevX;
      cam.position.x += dx;
      this.look.x += dx;
    } else if (this.state !== 'intro') {
      this.camRide(this.camAt, this.lookAt);
      // (a lo largo de la ola, al paso de ella; lo demás, suave)
      const r = Math.min(1, dtRaw * (this.state === 'ride' ? 5 : 2.5));
      cam.position.x = this.camAt.x;
      cam.position.y += (this.camAt.y - cam.position.y) * r;
      cam.position.z += (this.camAt.z - cam.position.z) * r;
      this.look.x = this.lookAt.x;
      this.look.y += (this.lookAt.y - this.look.y) * r;
      this.look.z += (this.lookAt.z - this.look.z) * r;
    }
    cam.lookAt(this.look);
    cam.updateMatrixWorld();
    // Hacia dónde queda «arriba de la pared» en la pantalla, para que el joystick vaya adonde se empuja
    if (surfing) {
      this.onFace(this.x, Math.max(0, this.u - 0.05), _a).project(cam);
      this.onFace(this.x, Math.min(1, this.u + 0.05), _b).project(cam);
      const sx = (_b.x - _a.x) * cam.aspect, sy = _b.y - _a.y, l = Math.hypot(sx, sy);
      if (l > 1e-4) this.scr.set(sx / l, sy / l);
    }
    this.sea.position.x = cam.position.x;
    this.hud.setAction(this.state === 'paddle' ? '🏄 Remar' : this.state === 'ride' ? (this.u >= U_AIR ? '🏄 Aéreo' : '🏄 Saltar') : null);
    this.sky.update(cam, dtRaw);
    this.sun.follow(this.board.position);
  }

  /** Gas surfea la misma ola, a su lado y abajo del todo (a los del bodyboard, los salta). */
  private rideGas(dt: number) {
    // Abajo del todo, a su lado (un pelín por detrás); si ella baja hasta abajo, él se adelanta y le deja sitio
    const off = this.u < 0.36 ? 3.8 : -0.7;
    this.goff += (off - this.goff) * Math.min(1, dt * 2.2);
    this.gx = this.x + this.goff;
    this.gu += (0.07 - this.gu) * Math.min(1, dt * 3);
    // (a los del bodyboard que se le ponen delante, los salta)
    if (this.gair > 0) this.gair = Math.max(0, this.gair - dt);
    else
      for (const o of this.live)
        if (o.kind === 'bb' && o.alive && o.x - this.gx > 0.4 && o.x - this.gx < 2.4 && Math.abs(o.u - this.gu) * this.arcLen < 0.9) {
          this.gair = 0.7;
          break;
        }
  }

  /** Cámara de remar: delante de ellos, algo alta, con la ola que llega detrás. */
  private camPaddle(pos: THREE.Vector3, look: THREE.Vector3) {
    const tall = this.ctx.camera.aspect < 1;
    pos.set(0.3, tall ? 2.5 : 2.2, this.bz + (tall ? 7.0 : 6.2));
    look.set(-0.9, 1.5, this.bz - 7);
  }

  /** Cámara de pie: detrás de ella y del lado de la playa, por encima del labio, mirando a lo largo de la ola. */
  private camRide(pos: THREE.Vector3, look: THREE.Vector3) {
    const tall = this.ctx.camera.aspect < 1;
    this.onFace(this.x, 0.45, _m);
    this.onFace(this.x, this.u, this._p);
    // (la sigue de lado a medias: ella se mueve en la pantalla, pero no se sale)
    const fy = 0.55 * (this._p.y - _m.y), fz = 0.55 * (this._p.z - _m.z);
    pos.set(this.x - (tall ? 7.0 : 8.0), _m.y + (tall ? 3.1 : 2.7) + fy, _m.z + (tall ? 2.5 : 3.6) + fz);
    look.set(this.x + 9, _m.y - 0.3 + fy, _m.z - 0.2 + fz);
  }

  /** Las tablas y ellos dos: tumbados remando, de pie en la ola o sentados esperando. */
  private placeBoards(dt: number) {
    const me = this.me, gas = this.gas, b = this.board, gb = this.gasBoard;
    const st = this.state;
    // (solo parpadea ella, de pie, justo después de un golpe)
    me.root.visible = gas.root.visible = b.visible = gb.visible = true;
    const bob = Math.sin(this.t * 1.5) * 0.06;
    if (st === 'intro' || st === 'paddle' || (st === 'down' && this.result === 'miss')) {
      // Tumbados en sus tablas, mirando a la playa; la ola, detrás (si les pasa por debajo, los levanta)
      const lift = st === 'down' ? Math.max(0, Math.sin(Math.min(1, this.stT / 1.3) * Math.PI)) * this.waveH * 0.45 : 0;
      b.position.set(0, 0.06 + bob + lift, this.bz);
      b.quaternion.setFromEuler(new THREE.Euler(Math.sin(this.t * 1.2) * 0.04 - lift * 0.15, 0, 0));
      gb.position.set(-1.6, 0.06 + Math.sin(this.t * 1.5 + 1) * 0.06 + lift, this.bz + 0.8);
      gb.quaternion.setFromEuler(new THREE.Euler(Math.sin(this.t * 1.1) * 0.04, 0.12, 0));
      const pv = st === 'paddle' ? 0.4 + this.power : 0.15;
      this.lie(me, b, dt, pv, 0);
      this.lie(gas, gb, dt, st === 'paddle' ? 0.9 : 0.15, 1.3);
      return;
    }
    if (st === 'down' && this.result === 'wipe') {
      // Revolcón: ella, boca arriba en la espuma, delante de la ola (que se deshace); la tabla, dada la vuelta
      const k = smooth(this.stT, 0, 0.5);
      this.onFace(this.x, 0, this._p);
      b.position.set(this.x + 1.4, 0.1 + bob, this._p.z + 1.6 + this.stT * 0.6);
      b.quaternion.setFromEuler(new THREE.Euler(0, Math.PI / 2 + this.stT * 0.6, Math.PI * k));
      me.root.position.set(this.x, 0.05 + bob, this._p.z + 1.1 + this.stT * 0.6);
      me.root.rotation.set((-Math.PI / 2 + 0.35) * k, 0.5, 0);
      animatePerson(me, dt, 'idle');
      me.armL.rotation.set(-0.3, 0, 1.4 + Math.sin(this.t * 5) * 0.3);
      me.armR.rotation.set(-0.3, 0, -1.4 - Math.sin(this.t * 5) * 0.3);
      // (Gas para y la mira, sentado en su tabla)
      this.sit(gas, gb, dt, this.x - 2.5, this._p.z + 2.2 + this.stT * 0.6, 1);
      return;
    }
    if (st === 'down') {
      // Ola buena: sentados en sus tablas detrás de la ola, que se va hacia la playa
      this.sit(me, b, dt, this.rest.x, this.rest.z, 0);
      this.sit(gas, gb, dt, this.rest.x - 2.2, this.rest.z + 0.6, 1);
      return;
    }
    // De pie en la ola (también cogiéndola y saliendo por arriba)
    const catching = st === 'catch';
    const k = catching ? smooth(this.stT, 0, 1.0) : 1;
    this.onFace(this.x, this.u, this._p, _n);
    const ak = this.air > 0 ? this.airK() : 0;
    const up = this.air > 0 ? this.airH * 4 * ak * (1 - ak) : 0;
    const spin = this.air > 0 && this.spin ? ak * Math.PI * 2 : 0;
    b.position.copy(this._p).addScaledVector(_n, 0.1);
    b.position.y += up;
    if (catching) b.position.lerpVectors(this.fromMe, _a.copy(b.position), smooth(this.stT, 0, 0.7));

    // (pegada a la pared, a lo largo de la ola; girando un poco hacia donde va: arriba o abajo)
    this._q.setFromUnitVectors(UP, _n);
    this._q2.setFromAxisAngle(UP, Math.PI / 2 + spin - clamp(this.uv, -1.2, 1.2) * 0.35);
    this._q.multiply(this._q2);
    if (catching) {
      this._q3.setFromEuler(new THREE.Euler(-0.35, 0, 0));
      this._q.slerp(this._q3, 1 - k);
    }
    b.quaternion.copy(this._q);
    const blink = this.inv > 0 && this.state === 'ride' && Math.floor(this.inv * 10) % 2 === 0;
    me.root.visible = b.visible = !blink;
    if (catching && this.stT < 0.45) this.lie(me, b, dt, 0.4, 0);
    else this.stand(me, b, _n, dt, spin, this.wob > 0 ? Math.sin(this.t * 22) * 0.35 : 0);
    // Gas, detrás y abajo, en su tabla
    this.onFace(this.gx, this.gu, this._gp, this._gn);
    gb.position.copy(this._gp).addScaledVector(this._gn, 0.1);
    if (this.gair > 0) gb.position.y += 0.9 * 4 * (1 - this.gair / 0.7) * (this.gair / 0.7);
    if (catching) gb.position.lerpVectors(this.fromGas, _a.copy(gb.position), smooth(this.stT, 0, 0.8));
    this._q.setFromUnitVectors(UP, this._gn);
    this._q2.setFromAxisAngle(UP, Math.PI / 2);
    gb.quaternion.copy(this._q.multiply(this._q2));
    if (catching && this.stT < 0.55) this.lie(gas, gb, dt, 0.4, 1.3);
    else this.stand(gas, gb, this._gn, dt, 0, 0);
    if (st === 'ride' && this.rideT > 3 && this.hits === 0) gas.armR.rotation.set(-2.9 + Math.sin(this.t * 8) * 0.3, 0, -0.2);
  }

  /** Tumbado boca abajo en su tabla, remando con los brazos (más rápido cuanto más rema). */
  private lie(p: Person, b: THREE.Object3D, dt: number, pace: number, ph: number) {
    p.root.visible = true;
    p.root.position.set(b.position.x, b.position.y + 0.12, b.position.z - 0.2);
    p.root.rotation.set(Math.PI / 2 - 0.08, 0, 0);
    animatePerson(p, dt, 'idle');
    const a = this.t * (4 + pace * 7) + ph;
    p.armL.rotation.set(-2.4 + Math.sin(a) * 1.2 * pace, 0, 0.2);
    p.armR.rotation.set(-2.4 + Math.sin(a + Math.PI) * 1.2 * pace, 0, -0.2);
  }

  /** De pie, de lado sobre la tabla: rodillas dobladas, brazos abiertos, medio inclinada con la pared. */
  private stand(p: Person, b: THREE.Object3D, n: THREE.Vector3, dt: number, spin: number, wob: number) {
    p.root.position.copy(b.position).addScaledVector(n, 0.04);
    this._q.setFromUnitVectors(UP, n);
    this._q2.identity().slerp(this._q, 0.5);
    this._q3.setFromAxisAngle(UP, spin);
    p.root.quaternion.copy(this._q2).multiply(this._q3);
    animatePerson(p, dt, 'idle');
    // (agachada: cadera abajo, rodillas dobladas y los pies separados a lo largo de la tabla)
    p.body.position.y = -0.17;
    p.body.rotation.z = wob * 0.5;
    p.legL.rotation.set(-0.45, 0, 0.3);
    p.legR.rotation.set(-0.45, 0, -0.3);
    p.kneeL.rotation.x = p.kneeR.rotation.x = 0.95;
    p.footL.rotation.x = p.footR.rotation.x = -0.45;
    const sw = Math.sin(this.t * 3) * 0.1 + wob;
    p.armL.rotation.set(-0.25, 0, 1.25 + sw);
    p.armR.rotation.set(-0.25, 0, -1.25 + sw);
  }

  /** Sentado a horcajadas en su tabla, con las piernas en el agua, mirando a la playa (y, si ha ido bien, celebrándolo). */
  private sit(p: Person, b: THREE.Object3D, dt: number, x: number, z: number, ph: number) {
    const bob = Math.sin(this.t * 1.5 + ph) * 0.06;
    b.visible = true;
    b.position.set(x, 0.06 + bob, z);
    b.quaternion.setFromEuler(new THREE.Euler(0.1, 0, 0));
    p.root.visible = true;
    p.root.position.set(x, -0.52 + bob, z - 0.1);
    p.root.rotation.set(0, 0, 0);
    animatePerson(p, dt, 'idle');
    p.legL.rotation.set(-0.7, 0, 0.5);
    p.legR.rotation.set(-0.7, 0, -0.5);
    p.kneeL.rotation.x = p.kneeR.rotation.x = 1.0;
    // (después de una ola buena, los brazos arriba)
    if (this.result === 'good') {
      const w = Math.sin(this.t * 7 + ph * 2) * 0.25;
      p.armL.rotation.set(-2.8 + w, 0, 0.35);
      p.armR.rotation.set(-2.8 - w, 0, -0.35);
    }
  }

  /** Los del bodyboard (pegados a la pared, mirando a donde van) y las estrellas (flotando y girando). */
  private placeItems(dt: number) {
    for (const o of this.live) {
      if (!o.mesh.visible) continue;
      o.ph += dt;
      if (o.kind === 'bb') {
        if (o.drift) o.u = o.base + (o.base < 0.4 ? 1 : -1) * o.drift * (0.5 - 0.5 * Math.cos(o.ph * 1.6));
        this.onFace(o.x, o.u + Math.sin(o.ph * 0.9) * 0.015, o.mesh.position, _n);
        // (los que ya ha pasado se meten bajo el agua y se van: si no, pasaban enormes por delante de la cámara)
        o.mesh.position.addScaledVector(_n, 0.08 - Math.max(0, this.x - 1.5 - o.x) * 0.7);
        if (o.x < this.x - 3.2) o.mesh.visible = false;
        o.mesh.quaternion.setFromUnitVectors(UP, _n);
        if (Math.random() < dt * 3) this.fx.burst(_a.copy(o.mesh.position).setX(o.x - 1), 'spray', 1, 0.4, 0.3);
      } else {
        this.onFace(o.x, o.u, o.mesh.position, _n);
        o.mesh.position.addScaledVector(_n, 0.6);
        o.mesh.position.y += 0.15 + Math.sin(o.ph * 3) * 0.08;
        o.mesh.rotation.set(0, Math.PI / 2 + o.ph * 2.5, 0);
      }
    }
  }

  private win() {
    // (se queda la escena de después de la ola, con los dos celebrándolo)
    this.state = 'down';
    this.stT = -99;
    this.setMeter(false);
    this.show.win('¡SURFERA!');
    window.setTimeout(() => this.show.call(`¡Tres olas y ${this.stars} estrellas!`, true), 900);
    window.setTimeout(() => {
      const done = this.onDone;
      stage.end();
      done();
    }, 3600);
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onTap);
    this.meter.remove();
    this.show.dispose();
    this.hud.remove();
    disposeScene(this.scene);
  }
}

/** Surf con Gas (misión 3D). */
export function surfMission(onDone: () => void) {
  stage.start((ctx) => new SurfMission(ctx, onDone), true);
}
