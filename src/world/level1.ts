import { WaterFight } from './sideGames';
import { SIDE, FAIL, type Line } from '../data/story';
import * as THREE from 'three';
import { camWorld } from '../core/camWorld';
import { steerTo, type SteerState } from '../core/steer';
import { Input } from '../core/input';
import { audio } from '../core/audio';
import { Walker, type Circle } from '../core/walker';
import { Confetti, Fireworks, Glitter, toon, vibrate } from '../core/gfx';
import { FERRERIES, FERRERIES_MEET, FERRERIES_CHATTER, FERRERIES_BYE } from '../data/story';
import { buildFerreries, animateCrowd, FerreriesWorld, PINES, SAND, type TownDressing } from './ferreries';
import { boneAnchor, rigPost, carryHand } from '../entities/rig';
import { makePerson, makeDonkey, animatePerson, Person, Donkey, Merger, G, type PersonLook } from '../entities/models';
import { Particles } from '../entities/fx';
import { PhysicsWorld, Body, type Mover } from '../core/physics';
import { MARGAUX_LOOK, MARC_LOOK, AZUL_VRM, castLook } from '../data/characters';
import { livesChip, hud, dialogue, phoneChat, Hud, DebugItem, later, bark, comicWord, failCard } from '../ui/ui';
import { embrace, hugFor, twoBone, type Embrace } from '../entities/embrace';
import { CHATS, type ChatFrag } from '../data/chats';
import { clock, type Level, type LevelDone, disposeScene } from './level';
import { cinema, headOf, rel } from '../core/cinema';
import { beacon } from '../core/beacon';
import { Lost } from '../core/lost';

// Nivel 1 · Jaleo d'ases (Ferreries), con todos los textos en menorquín.
// Bucle: hablar con Tòfol → 3 pomadas + 3 caricias a los ases esquivando sus empujones → volver a Tòfol →
// ir al bar a bailar con Carme → Marc viene a hablar con Carme y se presenta → bailar → el chat de esa tarde.
// Los ases no saltan: se paran un momento (avisan con un "!") y entonces se les puede hacer una caricia.

/** El mismo jaleo sirve para Ferreries (Sant Bartomeu) y para Ciutadella (Sant Joan). */
/** Nombres de la gente del pueblo (menorquines; ninguno de los personajes). */
const FOLK_F = ['Xisca', 'Aina', 'Joana', 'Marta', 'Neus', 'Bel', 'Laia', 'Margalida', 'Catalina', 'Francesca', 'Antònia', 'Maria', 'Elena', 'Clara', 'Paula', 'Júlia', 'Núria', 'Mònica', 'Rosa', 'Teresa', 'Àngela', 'Irene', 'Sílvia', 'Cristina', 'Lucía', 'Andrea', 'Esther', 'Roser', 'Bàrbara', 'Llucia'];
const FOLK_M = ['Biel', 'Toni', 'Pere', 'Llorenç', 'Joan', 'Xavi', 'Miquel', 'Jaume', 'Sebastià', 'Bernat', 'Guillem', 'Rafel', 'Pau', 'Jordi', 'Josep', 'Nofre', 'Tomeu', 'Andreu', 'Damià', 'Lluís', 'Martí', 'Vicenç', 'Ramon', 'Albert', 'Gaspar', 'Arnau', 'Pol', 'Quim', 'Nando', 'Sergi'];
const shuffle = <T,>(a: readonly T[]) => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

export interface JaleoVariant {
  text: typeof FERRERIES & { gasMoves?: string[] };
  town?: TownDressing;
  guide: string;
  item: string;
  hud: { talk: string; collectItems: string; collectLuck: string; collect: string; back: string; find: string; give: string };
  bumped: string;
  statHits: string;
  horses?: boolean;
  /** Chats reales que salen después de la intro y al final (por defecto, los de aquella tarde). */
  introChats?: ChatFrag[];
  endChats?: ChatFrag[];
  /** Capítulo del año siguiente: Azul ya no va con el mono negro. */
  outfit?: Partial<PersonLook>;
  /**
   * Un año después: primero se busca a Gas por las ubicaciones que manda al móvil (son la pista: un 📍 sobre el
   * sitio, nada de flecha) y luego se hace el jaleo con él al lado. Cada trozo es del chat real de esa tarde.
   */
  findFirst?: {
    /** Primera ubicación que manda: cuando llegas, ya no está allí. */
    first: THREE.Vector3;
    /** El trozo del chat que llega allí (y trae la ubicación buena). */
    atFirst: ChatFrag;
    /** El trozo del chat de cuando por fin le ves. */
    found: ChatFrag[];
    /** Lo que dicen Gas y Carme (inventado, ver ANIVERSARIO_GAS en story.ts). */
    lines: { again: string; notHere: string; allLuck: string; stampede: string; toFont: string; carmeAfter: Line[] };
  };
  /** Algo que pasa al final del capítulo, antes de cerrarlo (p. ej. un minijuego). */
  afterEnd?: (next: () => void) => void;
  /** Ferreries: la mirada a cámara lenta, el baile juntos, el beso y el número. */
  meetScene?: typeof FERRERIES_MEET;
}

export const FERRERIES_VARIANT: JaleoVariant = {
  text: FERRERIES,
  guide: 'Tòfol',
  item: '🍋',
  // (objetivos mínimos: un emoji o dos palabras; lo que hay que hacer lo cuenta la gente)
  hud: {
    talk: '🍻 Tòfol',
    collectItems: '🍋',
    collectLuck: '🫏',
    collect: '🍋 🫏',
    back: '🍋 → Tòfol',
    find: '💃 Sa Font',
    give: '💃 Bailar',
  },
  bumped: '¡Uiii!',
  statHits: 'Empujones de burro',
  meetScene: FERRERIES_MEET,
};

// toFont: capítulo 9, después del jaleo, a bailar juntos a Sa Font (donde se conocieron) antes del beso
/** Lo que dura la caricia al burro (s). */
const PET = 0.9;

/** (4.4.13) El puesto de juguetes y pistolas de agua, al final de la calle (lado este, contra las casas del sur). */
const STALL = new THREE.Vector3(39.5, 0, -3.3);

/** Una pistola de agua de plástico (cuerpo, empuñadura, depósito y cañón). */
function waterGun(col: number) {
  const plastic = new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: 0.35 });
  const gun = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.24), plastic);
  body.position.z = 0.06;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.05), plastic);
  grip.position.set(0, -0.07, -0.01);
  grip.rotation.x = -0.25;
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color(0xa9dcf5), roughness: 0.1 }));
  tank.rotation.x = Math.PI / 2;
  tank.position.set(0, 0.07, 0.04);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 10), new THREE.MeshStandardMaterial({ color: new THREE.Color(0xffffff), roughness: 0.4 }));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.22;
  gun.add(body, grip, tank, barrel);
  // (en la mano: rampa de persona y sin tinta por dentro; el depósito, opaco, que transparente no tenía tinta)
  gun.traverse((o) => {
    o.castShadow = true;
    o.userData.person = true;
  });
  return gun;
}

type Stage = 'intro' | 'water' | 'talkTofol' | 'collect' | 'returnTofol' | 'findMarc' | 'toFont' | 'barDance' | 'meet' | 'eyes' | 'pairDance' | 'kiss' | 'kissing' | 'ending' | 'done';

const WARN = 0.8;
const REAR = 1.8;
const TOUCH_R = 1.9; // (sin deslizarse hacia él: hay que estar a su lado)

interface DonkeyState {
  d: Donkey;
  mode: 'circle' | 'street';
  angle: number; // para el círculo
  dir: number; // para la calle
  warnT: number; // aviso antes de encabritarse
  rearT: number; // tiempo restante encabritado
  nextRear: number;
  /** Desbocado (3-4 s, de vez en cuando durante todo el capítulo): corre y embiste. */
  wildT: number;
  nextWild: number;
  touched: boolean;
  walkPhase: number;
  /** Lo que lleva esperando a que se aparte el que tiene delante (s). */
  waitT?: number;
  alert: THREE.Sprite;
  ring: THREE.Mesh;
}

interface Pomada {
  mesh: THREE.Object3D;
  home: THREE.Vector3;
  taken: boolean;
}

let pinTex: THREE.Texture | null = null;
/** El 📍 de la ubicación que manda Gas, de tebeo: gota roja con su punto blanco y su contorno de tinta. */
function pinTexture() {
  if (pinTex) return pinTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(64, 48, 34, Math.PI * 0.82, Math.PI * 0.18);
  g.lineTo(64, 120);
  g.closePath();
  g.fillStyle = '#e0303e';
  g.fill();
  g.strokeStyle = '#2a1a2e';
  g.lineWidth = 8;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 48, 13, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  pinTex = new THREE.CanvasTexture(c);
  pinTex.colorSpace = THREE.SRGBColorSpace;
  return pinTex;
}

let alertTex: THREE.Texture | null = null;
function alertTexture() {
  if (alertTex) return alertTex;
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
  alertTex = new THREE.CanvasTexture(c);
  alertTex.colorSpace = THREE.SRGBColorSpace;
  return alertTex;
}

export class Level1 implements Level {
  private scene = new THREE.Scene();
  private world: FerreriesWorld;
  private player: Person;
  private walker: Walker;
  private tofol: Person;
  private marc: Person;
  private carme: Person;
  private marcTo: THREE.Vector3 | null = null;
  private barT = 0;
  private eyesT = 0;
  private eyesFrom = 0;
  private eyesTo = 0;
  private pairT = 0;
  private kissT = 0;
  /** De qué lado del perfil va la cámara antes del beso (0: sin decidir). */
  private kissSide = 0;
  private kiss: Embrace | null = null;
  private clearR = 0;
  private carmeTo: THREE.Vector3 | null = null;
  private carmeSteer: SteerState = {};
  private marcSteer: SteerState = {};
  private readonly clear = { x: 0, z: 0, r: 0 };
  /** La gente se aparta un poco al paso de la jugadora. */
  /** Lo que esquiva el público: Azul, la cámara y el punto medio entre las dos (que nadie se pare delante del plano). */
  /** Quien quede a menos de un metro de la cámara se esconde (si no, un brazo o una cabeza tapaban el plano). */
  private readonly camHide = { x: 0, z: 0, r: 0.9 };
  private readonly near = [{ x: 0, z: 0, r: 0.95 }, { x: 0, z: 0, r: 1.3 }, { x: 0, z: 0, r: 0.9 }];
  private donkeys: DonkeyState[] = [];
  // Vasos de plástico de pomada por el suelo: se patean, se vuelcan, ruedan y los ases los arrollan
  private phys = new PhysicsWorld();
  private movers: Mover[] = [];
  private moverPrev: THREE.Vector3[] = [];
  private pomadas: Pomada[] = [];
  /** Las pomadas que lleva encima: una en cada mano y la tercera junto a la primera. */
  private inHand: THREE.Object3D[] = [];
  /** Ya se las ha dado a Tòfol: no se pasean más. */
  private cupsGiven = false;
  private cupAt: [THREE.Object3D, number, number][] = [];
  private cupPost: (() => void) | null = null;
  private tofolCup: THREE.Mesh | null = null;
  /** Antes de nada, los críos de las pistolas de agua (no en el último capítulo). */
  private water: WaterFight | null = null;
  private spilled = 0;
  private fx: Particles;
  private confetti = new Confetti(180, 12, 10);
  private marker: THREE.Group;
  private hud: Hud;
  private stage: Stage = 'intro';
  /** La luz cálida del beso: está desde el principio, apagada (añadir una luz a mitad obliga a recompilar todos los
   * materiales, y en el iPhone eso eran ~5 s de pantalla congelada justo al darle al beso). */
  private kissLight = new THREE.PointLight(0xffe0c0, 0, 3.2, 1.4);
  private pomadaCount = 0;
  private luckCount = 0;
  /** Caricia al burro en curso: se gira hacia él y le da unas palmaditas en el cuello; él cabecea contento. */
  /** La caricia: a qué burro, cuánto le queda y de qué lado está ella (1: a su izquierda; -1: a su derecha). */
  private pet: { s: DonkeyState; t: number; side: number } | null = null;
  private petPost: (() => void) | null = null;
  /** Sentada en una silla de terraza (se levanta al moverse). */
  private sit: { x: number; z: number; ry: number; fx: number; fz: number } | null = null;
  /** Gente con la que ya ha hablado (para no repetir siempre lo mismo). */
  private chats = 0;
  private perfects = 0;
  private hits = 0;
  /** La gente con la que ya has hablado: su nombre, si sabe lo que toca y qué te ha contado. */
  private folk = new Map<object, { name: string; hint: boolean; talk: number; times: number }>();
  /** Con quién de la fiesta está hablando (su globo sale de su cabeza: ver speakerPoint). */
  private talkTo: { x: number; z: number } | null = null;
  private folkNext = 0;
  private playTime = 0;
  private invuln = 0;
  /** parpadeo tras un golpe (la caricia da invulnerabilidad sin parpadear) */
  private blinkT = 0;
  private t = 0;
  private busy = false; // diálogo abierto
  private endingT = 0;
  private pendingAction: (() => void) | null = null;
  private fabiolera: Person;
  private fireworks = new Fireworks();
  // Es jaleo: confeti en el aire, purpurina y pistolas de agua entre la gente
  private glitter = new Glitter(130);
  private shooters: { p: Person; gun: THREE.Group; yaw: number; aim: number; fireT: number; turnT: number }[] = [];
  /**
   * (4.4.13, solo cap. 1) El encargo de Carme antes de bailar: 0, aún no se lo ha pedido; 1, a comprarla; 2, con la
   * pistola en la mano; 3, ya se la ha dado.
   */
  private gunQuest = 0;
  /** El puesto de juguetes y pistolas de agua del final de la calle, su vendedor y la pistola que se compra. */
  private vendor: Person | null = null;
  private boughtGun: THREE.Group | null = null;
  /** (4.4.13, solo cap. 1) Embestidas de ase desde el último punto de control: a la tercera, otra vez. */
  private asHits = 0;
  private namesF: string[] = [];
  /** Ya le ha presentado el regalo (la primera mitad de su charla). */
  private helloDone = false;
  private namesM: string[] = [];
  /** Empujones al empezar la parte en curso: si sale mal y se repite, los del intento fallido no cuentan. */
  private hitsMark = 0;
  private markKey = '';
  private noteT = 0;
  private partyColors: Float32Array;
  private hue = 0;
  private tmpC = new THREE.Color();
  private solids: Circle[] = [];
  private T: JaleoVariant['text'];
  /** Sant Joan: Gas se cambia de sitio cuando te acercas (no encuentra la ubicación). */
  private gasMovesLeft = 0;
  private marcBox: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  /** Gas va al lado de Azul (capítulo 9, después de encontrarle). */
  private together = false;
  /** Capítulo 9: 0, camino de la primera ubicación; 1, camino de la buena (donde está); 2, encontrado. */
  private gasStep = 0;
  /** Capítulo 9: dónde se queda Gas comiéndose el bocata, y el bocata. */
  private gasHome = new THREE.Vector3();
  private bocata: THREE.Object3D | null = null;
  /** El 📍 de la última ubicación (capítulo 9). */
  private pin: THREE.Sprite;
  /** Segundos que queda a la vista la ubicación reenviada (solo sale si se ha perdido). */
  private pinOn = 0;
  /** Pistas (flecha, marcador, columna) solo a los 40 s sin avanzar. */
  private lost = new Lost();

  // temporales reutilizables
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private camMid = new THREE.Vector3();

  constructor(
    private camera: THREE.PerspectiveCamera,
    private input: Input,
    private onComplete: LevelDone,
    onMenu: () => void,
    private V: JaleoVariant = FERRERIES_VARIANT,
  ) {
    this.T = V.text;
    this.world = buildFerreries(this.scene, V.town);
    this.fx = new Particles(this.scene, 120);
    this.buildCups();

    // Esa noche, Margaux y Carme van con un mono negro de una pieza, ajustado
    const MONO = { shirt: 0x141418, pants: 0x141418, shoes: 0x111111, skirt: false, jumpsuit: true };
    // Con el mono, su modelo de VRoid (si otra variante le cambia la ropa, el de antes)
    this.player = makePerson(V.outfit ? castLook({ ...MARGAUX_LOOK, ...V.outfit }, 'azul_aniversario') : { ...MARGAUX_LOOK, ...MONO, vrm: AZUL_VRM.ferreries });
    this.player.root.position.copy(this.world.spawn);
    this.scene.add(this.player.root);
    this.walker = new Walker(this.player.root.position);
    this.walker.facing = this.walker.yaw = Math.PI / 2;
    this.buildShooters();
    if (!V.findFirst) this.buildStall();
    this.solids.push(...this.world.people);

    this.tofol = V.horses
      ? makePerson({ skin: 0xf0c8a6, shirt: 0xffffff, pants: 0x1f3a6b, hair: 0x6b3f22, hairStyle: 'long', skirt: true, eyes: 0x5a3a22 })
      : makePerson(castLook({ skin: 0xd9a27c, shirt: 0xffffff, pants: 0x3b4a6b, hair: 0x9a9a9a, hairStyle: 'short', beard: true, shorts: true }, 'tofol'));
    this.tofol.root.position.copy(this.world.tofolPos);
    this.tofol.root.rotation.y = -Math.PI / 2; // detrás de la barra, mirando a la plaza
    // Delantal de Tòfol
    if (!V.horses && this.tofol.rig) {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.012), new THREE.MeshStandardMaterial({ color: new THREE.Color(0x2a7a50), roughness: 0.85 }));
      apron.position.set(0, -0.14, 0.135);
      apron.castShadow = true;
      // (va con la persona: rampa de persona y sin tinta por dentro, ver D6b)
      apron.userData.person = true;
      boneAnchor(this.tofol, 'Hips').add(apron);
    } else if (!V.horses) this.tofol.body.add(new Merger().add(G.box, 0x2a7a50, 0, 0.92, 0.17, 0, 0, 0, 0.42, 0.5, 0.04).mesh());
    this.scene.add(this.tofol.root);

    // En Sant Joan, Gas lleva la camiseta azul de Azul
    this.marc = makePerson(V.horses ? { ...MARC_LOOK, shirt: 0x5aa9e6 } : castLook({ ...MARC_LOOK, shirt: 0x1d4f9c, stripes: [0x0a3d8f, 0xa50044], shorts: true }, 'gas_ferreries')); // aquel día, con la del Barça
    // (5.2.0, cap. 9) Pasea con ella: no se esconde al cruzarse entre la cámara y ella
    if (V.findFirst) this.marc.root.userData.companion = true;
    this.gasMovesLeft = this.T.gasMoves?.length ?? 0;
    // En el bar: Carme (rubia, pelo corto) bailando; Marc, un poco más allá, bailando fatal
    this.carme = makePerson(castLook({ skin: 0xf3d2b6, hair: 0xf3dc8f, hairStyle: 'short', eyes: 0x3a6ea8, ...MONO }, 'carme'));
    this.carme.root.position.copy(this.world.marcPos);
    this.carme.root.rotation.y = Math.atan2(-this.world.marcPos.x, 14 - this.world.marcPos.z);
    this.scene.add(this.carme.root);
    // (a un paso de los escalones de la iglesia, no encima: bailando se le metían las piernas en ellos)
    this.marc.root.position.copy(this.world.marcPos).add(new THREE.Vector3(3.2, 0, 1.4));
    this.marc.root.rotation.y = Math.atan2(-this.world.marcPos.x, 14 - this.world.marcPos.z);
    this.scene.add(this.marc.root);
    this.gasHome.copy(this.marc.root.position);
    if (V.findFirst) {
      // Un año después, cuando le encuentra está con su bocata («Tengo bocata. Y patatas»): un trozo de barra con
      // su relleno, en la mano, de pie junto a Sa Font
      this.bocata = new Merger()
        .add(G.cyl, 0xd9a35a, 0, 0, 0, 0, 0, Math.PI / 2, 0.075, 0.22, 0.075)
        .add(G.box, 0xb0452a, 0, 0.018, 0, 0, 0, 0, 0.2, 0.02, 0.05)
        .mesh();
      this.bocata.userData.comicBent = true;
      this.scene.add(this.bocata);
    }

    // La fabiolera: toca el fabiol y el tamborí delante de la iglesia
    this.fabiolera = makePerson(castLook({ skin: 0xf0c8a6, shirt: 0x1b1b22, pants: 0xf3f0ea, hair: 0x5a3a22, hairStyle: 'bun', shoes: 0x111111 }, 'fabiolera'));
    this.fabiolera.root.position.copy(this.world.fabioleraPos);
    this.fabiolera.root.rotation.y = Math.PI;
    if (this.fabiolera.rig) {
      // Personaje glTF: el bombín va en la cabeza y el tamborí en la cadera, siguiendo al cuerpo
      const mat = (c: number, r = 0.6) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: r });
      const hat = new THREE.Group();
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x111111, 0.55));
      crown.scale.y = 1.3;
      // (la coronilla queda a ~0,19 m del hueso de la cabeza: el ala, algo por debajo, encajada; a 0,235 flotaba)
      crown.position.y = 0.15;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 24), mat(0x111111, 0.55));
      brim.position.y = 0.15;
      hat.add(crown, brim);
      boneAnchor(this.fabiolera, 'Head').add(hat);
      // El fabiol sale de la boca hacia abajo y adelante
      const fabiol = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.38, 10), mat(0x6b4428, 0.45));
      fabiol.rotation.x = -0.65;
      fabiol.position.set(0, 0.07 - 0.19 * Math.cos(0.65), 0.1 + 0.19 * Math.sin(0.65));
      fabiol.castShadow = true;
      hat.parent!.add(fabiol);
      const drum = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.17, 24), mat(0xd9c7a5, 0.7));
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.03, 24), mat(0x9b2335, 0.6));
      drum.add(shell, hoop);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(-0.2, -0.02, 0.1);
      boneAnchor(this.fabiolera, 'Hips').add(drum);
      for (const o of [crown, brim, shell, hoop, fabiol]) {
        o.castShadow = true;
        o.userData.person = true;
      }
    } else this.fabiolera.body.add(
      new Merger()
        .add(G.cyl, 0x111111, 0, 2.08, 0, 0, 0, 0, 0.62, 0.18, 0.62) // bombín
        .add(G.cyl, 0x111111, 0, 1.99, 0, 0, 0, 0, 0.82, 0.03, 0.82)
        .add(G.cyl, 0xd9c7a5, 0.24, 0.95, 0.12, 0, 0, Math.PI / 2, 0.36, 0.22, 0.36) // tamborí
        .add(G.cyl, 0x9b2335, 0.24, 0.95, 0.12, 0, 0, Math.PI / 2, 0.37, 0.05, 0.37)
        .mesh(),
    );
    if (!this.fabiolera.rig) this.fabiolera.handR.add(new Merger().add(G.cyl, 0x6b4428, 0, 0.1, 0.05, 0.4, 0, 0, 0.04, 0.4, 0.04).mesh()); // fabiol
    this.scene.add(this.fabiolera.root);
    this.world.colliders.push({ minX: this.world.fabioleraPos.x - 0.4, maxX: this.world.fabioleraPos.x + 0.4, minZ: this.world.fabioleraPos.z - 0.4, maxZ: this.world.fabioleraPos.z + 0.4 });
    this.scene.add(this.fireworks.points);
    this.scene.add(this.kissLight);
    // (sin confeti cayendo: Marc lo pidió fuera; queda la purpurina)
    this.scene.add(this.glitter.points);
    this.partyColors = this.world.partyLights.geometry.attributes.color.array as Float32Array;
    for (const p of [this.world.tofolPos, this.world.marcPos]) {
      this.world.colliders.push({ minX: p.x - 0.35, maxX: p.x + 0.35, minZ: p.z - 0.35, maxZ: p.z + 0.35 });
    }
    this.marcBox = this.world.colliders[this.world.colliders.length - 1];

    // Ases: 3 dando vueltas en la plaza y 1 paseando por la calle
    // En Sant Joan son caballos negros, más grandes que los ases
    const coats = V.horses ? [0x15110f, 0x1c1714, 0x120e0c, 0x241c17] : [0x8c8a87, 0x77756f, 0x9b9893, 0x6c6a66] /* burros grises */;
    const ringGeo = new THREE.RingGeometry(TOUCH_R - 0.25, TOUCH_R, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const d = makeDonkey(coats[i]);
      if (V.horses) d.root.scale.set(1.15, 1.3, 1.25);
      this.scene.add(d.root);
      const alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTexture(), depthTest: false, transparent: true }));
      alert.position.y = 3.6;
      alert.scale.setScalar(0.9);
      alert.visible = false;
      alert.renderOrder = 5;
      d.root.add(alert);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x5cff8a, transparent: true, opacity: 0.7, depthWrite: false }));
      ring.position.y = 0.04;
      ring.visible = false;
      d.root.add(ring);
      this.donkeys.push({
        d,
        mode: i < 3 ? 'circle' : 'street',
        angle: (i / 3) * Math.PI * 2,
        dir: 1,
        warnT: 0,
        rearT: 0,
        nextRear: 2 + i * 1.7,
        wildT: 0,
        nextWild: 6 + i * 3.5 + Math.random() * 4,
        touched: false,
        walkPhase: i,
        alert,
        ring,
      });
      if (i === 3) d.root.position.set(-20, 0, 0);
    }

    // Pomadas: vaso con limonada y rodaja de limón
    const glassGeo = V.horses
      ? // Bolsita de avellanes: papel de estraza abierto con avellanes asomando
        new Merger()
          .add(new THREE.CylinderGeometry(0.17, 0.14, 0.34, 10), 0xc9a26b, 0, 0.17, 0)
          .add(G.sphere, 0x8a5a2b, 0.06, 0.36, 0.03, 0, 0, 0, 0.12, 0.11, 0.12)
          .add(G.sphere, 0x7a4b22, -0.07, 0.37, -0.02, 0, 0, 0, 0.12, 0.11, 0.12)
          .add(G.sphere, 0x95632f, 0.0, 0.4, -0.07, 0, 0, 0, 0.11, 0.1, 0.11)
          .build()
      : new Merger()
          .add(new THREE.CylinderGeometry(0.16, 0.12, 0.38, 12), 0xfff4b0, 0, 0.19, 0)
          .add(G.cyl, 0xf9e04b, 0.1, 0.4, 0, 0, 0, Math.PI / 2, 0.18, 0.03, 0.18)
          .add(G.cyl, 0x7fd36b, -0.05, 0.42, 0, 0.3, 0, 0.2, 0.03, 0.35, 0.03)
          .build();
    const glassMat = toon({ vertexColors: true, emissive: 0x4a3a00 });
    for (const home of this.world.pomadaSpots) {
      const g = new THREE.Group();
      const cup = new THREE.Mesh(glassGeo, glassMat);
      cup.scale.setScalar(0.62); // (algo más grande que de verdad, para verlo entre la gente)
      g.add(cup);
      // (sin haz de luz ni aro: el objetivo lo marca solo la flecha)
      g.position.copy(home);
      g.visible = false;
      this.scene.add(g);
      this.pomadas.push({ mesh: g, home: home.clone(), taken: false });
    }
    // La pomada que lleva en la mano
    // (un vaso de verdad, de doce o trece centímetros; siempre derecho aunque el brazo se mueva, para no derramarlo)
    const left = this.player.rig ? boneAnchor(this.player, 'LeftHand') : this.player.handR;
    this.cupAt = [[this.player.handR, 0.03, -0.06], [left, 0, -0.06], [this.player.handR, -0.05, -0.06]];
    for (let i = 0; i < 3; i++) {
      const cup = new THREE.Mesh(glassGeo, glassMat);
      cup.scale.setScalar(0.34);
      cup.visible = false;
      this.scene.add(cup);
      this.inHand.push(cup);
    }
    this.cupPost = () => {
      for (let i = 0; i < 3; i++) {
        if (!this.inHand[i].visible) continue;
        const [hand, ox, oy] = this.cupAt[i];
        hand.getWorldPosition(this.inHand[i].position);
        this.inHand[i].position.x += ox;
        this.inHand[i].position.y += oy;
      }
      if (this.boughtGun?.visible) {
        const who = this.gunQuest >= 3 ? this.carme : this.player;
        who.handR.getWorldPosition(this.boughtGun.position);
        this.boughtGun.position.y -= 0.02;
        this.boughtGun.rotation.set(-0.15, who.root.rotation.y, 0, 'YXZ');
      }
      if (this.tofolCup) {
        this.tofol.handR.getWorldPosition(this.tofolCup.position);
        this.tofolCup.position.y -= 0.06;
      }
      if (this.bocata?.visible) {
        this.marc.handR.getWorldPosition(this.bocata.position);
        this.bocata.position.y -= 0.03;
        this.bocata.rotation.y = this.marc.root.rotation.y;
      }
    };
    rigPost.add(this.cupPost);

    // Marcador de objetivo: flecha dorada que flota
    this.marker = new THREE.Group();
    const arrowMat = toon({ color: 0xffd23f, emissive: 0x7a5200 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 16).rotateX(Math.PI), arrowMat);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 12).translate(0, 0.45, 0), arrowMat);
    this.marker.add(cone, stem);
    // pequeña: una pista, no un letrero
    this.marker.scale.setScalar(0.45);
    this.marker.visible = false;
    this.scene.add(this.marker);
    // La ubicación que manda Gas (cap. 9): un 📍 alto sobre el sitio, que se ve por encima de los tejados
    this.pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture(), depthTest: false, transparent: true }));
    this.pin.center.set(0.5, 0);
    this.pin.scale.setScalar(1.5);
    this.pin.renderOrder = 6;
    this.pin.visible = false;
    this.scene.add(this.pin);

    this.confetti.mesh.visible = false;
    this.confetti.active = false;
    this.scene.add(this.confetti.mesh);

    this.hud = hud(() => this.input.queueAction(), onMenu);
    this.updateHud();

    this.camera.position.set(-50, 9, 4);
    this.busy = true;
    later(() => {
      if (this.stage !== 'intro') return;
      const go = () => {
        // (si en el modo prueba se ha saltado a otra fase mientras duraban la intro o los chats, no volver atrás)
        if (this.stage !== 'intro') return;
        this.busy = false;
        this.stage = V.findFirst ? 'findMarc' : 'talkTofol';
        this.gasStep = 0;
        this.updateHud();
        if (!V.findFirst) this.startWater();
      };
      dialogue(this.T.intro, () => (V.introChats ? phoneChat(V.introChats, go) : go()));
    }, 2300);
  }

  get threeScene() {
    return this.scene;
  }

  /** Unos críos cortan el paso: hay que mojarlos a todos antes de seguir. */
  private startWater() {
    this.busy = true;
    this.input.reset();
    this.walker.stop();
    const pp = this.player.root.position;
    this.stage = 'water';
    this.water = new WaterFight(
      this.scene, this.player, this.walker, this.fx, this.world.colliders, this.world.people,
      { minX: pp.x + 4, maxX: pp.x + 21, minZ: -3.1, maxZ: 3.1 },
      () => this.updateHud(),
      () => {
        // (los críos no se van: se quedan correteando por la calle)
        if (this.stage !== 'water') return;
        this.busy = false;
        this.stage = 'talkTofol';
        this.updateHud();
      },
    );
    this.updateHud();
    dialogue(SIDE.water.intro, () => (this.busy = false));
  }

  private updateHud() {
    // (objetivos mínimos, un emoji o dos palabras: lo que hay que hacer se descubre hablando con la gente)
    const h = this.hud;
    const lives = this.V.findFirst ? '' : livesChip('🫏', FAIL.donkeyMax - this.asHits, FAIL.donkeyMax);
    const counters = `<span class="chip">${this.V.item} ${this.pomadaCount}/3</span><span class="chip">🍀 ${this.luckCount}/3</span>${lives}`;
    switch (this.stage) {
      case 'water':
        h.setObjective(SIDE.water.hint);
        h.setCounters(`<span class="chip">💦 ${this.water?.out ?? 0}/5</span>${livesChip('💧', FAIL.soakMax - (this.water?.soaked ?? 0), FAIL.soakMax)}`);
        break;
      case 'intro':
        h.setObjective('');
        h.setCounters('');
        break;
      case 'talkTofol':
        h.setObjective(this.V.hud.talk);
        h.setCounters('');
        break;
      case 'collect':
        if (this.luckCount >= 3) h.setObjective(this.V.hud.collectItems);
        else if (this.pomadaCount >= 3) h.setObjective(this.V.hud.collectLuck);
        else h.setObjective(this.V.hud.collect);
        h.setCounters(counters);
        break;
      case 'returnTofol':
        h.setObjective(this.V.hud.back);
        h.setCounters(counters);
        break;
      case 'findMarc':
        h.setObjective(this.gunQuest === 1 ? '🔫 Pistola' : this.gunQuest === 2 ? '🔫 Carme' : this.V.hud.find);
        h.setCounters(lives);
        break;
      case 'toFont':
        h.setObjective('💃 Sa Font');
        h.setCounters('');
        break;
      case 'kiss':
      case 'kissing':
        h.setObjective('💋');
        h.setCounters('');
        break;
      case 'pairDance':
        h.setObjective('💃🕺');
        h.setCounters('');
        break;
      case 'barDance':
      case 'meet':
      case 'eyes':
        h.setObjective('');
        h.setCounters('');
        break;
      default:
        h.setObjective(this.V.findFirst ? '❤ Feliz cumpleaños ❤' : '❤'); // solo el último capítulo, el de su día
        h.setCounters('');
    }
  }

  private target(): THREE.Vector3 | null {
    switch (this.stage) {
      case 'water':
        return this.water?.nearest() ?? null;
      case 'talkTofol':
      case 'returnTofol':
        return this.world.tofolPos;
      case 'findMarc':
        if (this.V.findFirst) return this.gasStep === 0 ? this.V.findFirst.first : this.marc.root.position;
        return this.world.marcPos;
      case 'toFont':
        return this.world.marcPos;
      case 'collect': {
        if (this.pomadaCount < 3) {
          let best: Pomada | null = null;
          let bd = Infinity;
          for (const p of this.pomadas) {
            if (p.taken) continue;
            const d = p.home.distanceToSquared(this.player.root.position);
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          if (best && (this.luckCount >= 3 || bd < 30 * 30)) return best.home;
        }
        return this.world.plazaCenter;
      }
      default:
        return null;
    }
  }

  private updateDonkeys(dt: number) {
    const pp = this.player.root.position;
    let rearingNear: DonkeyState | null = null;
    let nearest = Infinity;
    for (const s of this.donkeys) {
      const r = s.d.root;
      const dist = r.position.distanceTo(pp);
      if (s.rearT > 0) {
        const before = s.rearT;
        s.rearT -= dt;
        const prog = Math.min(1, 1 - s.rearT / REAR);
        const k = Math.sin(prog * Math.PI);
        // Parado, con las cuatro patas en el suelo: baja la cabeza y mueve la cola, tranquilo
        s.d.pivot.rotation.x = 0;
        for (const l of s.d.legs) l.rotation.x *= 0.8;
        s.d.head.rotation.x = k * 0.35 + Math.sin(this.t * 3) * 0.05;
        if (before > 0.3 && s.rearT <= 0.3 && dist < 6) audio.knock(0.2, 300, 0.1);
        const touchable = !s.touched && this.luckCount < 3 && s.rearT > 0.2 && this.stage === 'collect';
        s.ring.visible = touchable;
        if (touchable) {
          const perfect = k > 0.85;
          (s.ring.material as THREE.MeshBasicMaterial).color.set(perfect ? 0xffd23f : 0x5cff8a);
          s.ring.scale.setScalar(perfect ? 1 + Math.sin(this.t * 20) * 0.03 : 1);
        }
        if (s.rearT <= 0) {
          s.d.pivot.rotation.x = 0;
          s.ring.visible = false;
          s.nextRear = 3 + Math.random() * 4;
        }
      } else if (s.warnT > 0) {
        // Aviso: se para, sacude la cabeza y aparece el "!"
        s.warnT -= dt;
        s.alert.visible = true;
        s.alert.scale.setScalar(0.9 + Math.abs(Math.sin(this.t * 12)) * 0.25);
        s.d.head.rotation.y = Math.sin(this.t * 10) * 0.15;
        if (s.warnT <= 0) {
          s.alert.visible = false;
          s.d.head.rotation.y = 0;
          s.rearT = REAR;
        }
      } else {
        // De vez en cuando (todo el capítulo) uno se desboca 3-4 s: «!» encima, corre y se te echa encima
        const roam = ['talkTofol', 'collect', 'returnTofol', 'findMarc', 'toFont'].includes(this.stage) && !this.busy;
        if (s.wildT > 0) {
          s.wildT -= dt;
          s.alert.visible = s.wildT > 0;
          s.alert.scale.setScalar(1 + Math.abs(Math.sin(this.t * 14)) * 0.3);
          if (s.wildT <= 0) s.nextWild = 7 + Math.random() * 8;
        } else if (roam && (s.nextWild -= dt) <= 0 && !this.pet) {
          s.wildT = 3 + Math.random();
          if (dist < 22) {
            audio.warn();
            if (dist < 12) comicWord(FERRERIES.hints.stampedeWord, 'hit');
          }
        }
        const wild = s.wildT > 0;
        const spd = s.mode === 'circle' ? (wild ? 0.95 : 0.36) : wild ? 5 : 1.75; // al paso, pero a paso de burro de verdad (1,8 m/s)
        // Ningún ase atraviesa a otro: si tiene uno delante, pegado, espera (y si es en la calle y se eterniza, da
        // media vuelta)
        const hx = Math.sin(r.rotation.y), hz = Math.cos(r.rotation.y);
        const blocked = this.donkeys.some((o) => {
          if (o === s) return false;
          const op = o.d.root.position;
          const dx = op.x - r.position.x, dz = op.z - r.position.z;
          return dx * dx + dz * dz < 2.3 * 2.3 && dx * hx + dz * hz > 0.3;
        });
        s.waitT = blocked ? (s.waitT ?? 0) + dt : 0;
        if (blocked && s.mode === 'street' && s.waitT > 1.2) {
          s.dir *= -1;
          s.waitT = 0;
          r.rotation.y = (s.dir * Math.PI) / 2;
        }
        if (blocked) {
          // (quieto, sin mover las patas)
          for (const l of s.d.legs) l.rotation.x *= 0.85;
        } else if (s.mode === 'circle') {
          s.angle += dt * spd;
          const c = this.world.plazaCenter;
          r.position.set(c.x + Math.cos(s.angle) * 5.2, 0, c.z + Math.sin(s.angle) * 4.4);
          r.rotation.y = -s.angle; // tangente al círculo
        } else {
          r.position.x += s.dir * spd * dt;
          if (Math.abs(r.position.x) > 40) s.dir *= -1;
          // Desbocados, se le echan encima a quien va por su calle
          const zt = wild && Math.abs(pp.x - r.position.x) < 16 ? THREE.MathUtils.clamp(pp.z, -3.4, 3.4) : 0;
          r.position.z += THREE.MathUtils.clamp(zt - r.position.z, -dt * 1.8, dt * 1.8);
          r.rotation.y = (s.dir * Math.PI) / 2;
        }
        if (!blocked) s.walkPhase += dt * (wild ? 19 : 9.5);
        const w = Math.sin(s.walkPhase) * 0.5;
        s.d.legs[0].rotation.x = w;
        s.d.legs[3].rotation.x = w;
        s.d.legs[1].rotation.x = -w;
        s.d.legs[2].rotation.x = -w;
        s.d.head.rotation.x = Math.sin(s.walkPhase * 0.5) * 0.08;
        s.d.pivot.rotation.x = Math.sin(s.walkPhase * 2) * 0.015;
        s.nextRear -= dt;
        // En la calle solo se encabrita si estás cerca; en la plaza, siempre
        if (s.nextRear <= 0 && (s.mode === 'circle' || dist < 7) && !wild) {
          s.warnT = WARN;
          if (dist < 12) audio.warn();
        }
      }

      if (!s.touched && this.luckCount < 3 && s.rearT > 0.2 && dist < TOUCH_R && dist < nearest) {
        rearingNear = s;
        nearest = dist;
      }

      // Choque: el ase solo empuja si va deprisa (desbocado) o si va andando y te pilla de frente. De lado, parado o
      // de manos no empuja: es un bulto y ya está (no se le atraviesa: es un sólido)
      const loc = r.worldToLocal(this.v1.copy(pp));
      const ahead = loc.z > 0.35 && loc.z < 1.65 && Math.abs(loc.x) < 0.7;
      const walking = s.rearT <= 0 && s.warnT <= 0 && (s.waitT ?? 0) === 0;
      const fast = s.wildT > 0;
      if (walking && (ahead || (fast && dist < 1.35)) && this.invuln <= 0 && !this.busy && this.stage !== 'ending') {
        this.v1.subVectors(pp, r.position).setY(0).normalize().multiplyScalar(10);
        this.walker.knock.copy(this.v1);
        this.walker.shake(0.4);
        this.invuln = 1.5;
        this.blinkT = 1.5;
        this.hits++;
        audio.hit();
        // (cap. 1: tres embestidas y se repite esa parte)
        if (!this.V.findFirst && (this.stage === 'collect' || this.stage === 'returnTofol' || this.stage === 'findMarc')) {
          this.asHits++;
          this.updateHud();
          if (this.asHits >= FAIL.donkeyMax) this.fail(FAIL.donkeys, this.stage === 'collect' ? '2 ·' : this.stage === 'returnTofol' ? '3 ·' : this.gunQuest >= 1 ? '4b' : '4 ·');
        }
        vibrate(90);
        this.fx.burst(this.v2.copy(pp).setY(0.1), 'dust', 5, 1.5, 0.3);
        if (fast && (this.stage === 'collect' || this.stage === 'returnTofol') && this.pomadaCount > 0) {
          // Un ase desbocado te embiste antes de llegar a Tòfol: se caen todas y a por ellas otra vez a las mesas
          this.pomadaCount = 0;
          for (const p of this.pomadas) {
            p.taken = false;
            p.mesh.visible = true;
          }
          if (this.stage === 'returnTofol') this.stage = 'collect';
          // (los toast no se ven en el cómic: lo dice ella; el «¡PAF!» ya lo pone el golpe)
          bark('Margaux', FERRERIES.hints.droppedAll);
          this.fx.burst(this.v1.copy(pp).setY(1.5), '🍋', 9);
          this.updateHud();
        } else if (this.hits === 1) {
          bark('Margaux', this.V.bumped);
        }
      }
    }
    return rearingNear;
  }

  /** La persona del público más cercana (a menos de 1,6 m), si hay. */
  private nearestLocal(pp: THREE.Vector3) {
    let best: { b: { x: number; z: number; ry: number; ox?: number; oz?: number; walk?: unknown }; female: boolean } | null = null;
    let bd = 1.6;
    for (const c of this.world.crowds) {
      if (c.dance) continue;
      for (const b of c.base as { x: number; z: number; ry: number; ox?: number; oz?: number; walk?: unknown }[]) {
        const d = Math.hypot(b.x + (b.ox ?? 0) - pp.x, b.z + (b.oz ?? 0) - pp.z);
        if (d < bd) { bd = d; best = { b, female: !!c.female }; }
      }
    }
    return best;
  }

  /** Una prueba que no ha salido: tarjeta y, al darle a «Otra vez», esa parte desde su principio (la fase de prueba). */
  private failing = false;
  private fail(f: { title: string; text: string }, phase: string) {
    if (this.failing) return;
    this.failing = true;
    this.busy = true;
    this.walker.stop();
    this.input.reset();
    this.hits = this.hitsMark;
    later(() => failCard(f.title, f.text, () => {
      this.failing = false;
      this.busy = false;
      this.debug().find((d) => d.label.startsWith(phase))?.run();
    }), 500);
  }

  /** Charla con alguien del público: se gira hacia ella y dice algo (a veces, lo que toca hacer). */
  private chatWith(w: { b: { x: number; z: number; ry: number; walk?: unknown }; female: boolean }) {
    const pp = this.player.root.position;
    if (!w.b.walk) w.b.ry = Math.atan2(pp.x - w.b.x, pp.z - w.b.z);
    // Cada persona tiene su nombre y su papel (fijos): una de cada tres sabe lo que toca y te lo dice; las demás
    // hablan de la fiesta (sueltas o con una mini conversación) y, si les vuelves a hablar, se despiden
    let who = this.folk.get(w.b);
    if (!who) {
      // (sin repetir: cada nombre sale una vez, en orden aleatorio; si se acaban, vuelta a empezar)
      const pool = w.female ? this.namesF : this.namesM;
      if (!pool.length) pool.push(...shuffle(w.female ? FOLK_F : FOLK_M));
      who = { name: pool.pop()!, hint: this.folk.size % 3 === 1, talk: this.folkNext++ % FERRERIES_CHATTER.length, times: 0 };
      this.folk.set(w.b, who);
    }
    const name = who.name;
    const g = this.V.guide;
    const hint: Record<string, string[]> = {
      talkTofol: [`¿Buscas a ${g}? Siempre está detrás de la barra del Bar Es Pla, en la plaza.`, `${g} andaba preguntando por ti. Está en el Es Pla, el de la plaza de la iglesia.`],
      collect: ['Dicen que si acaricias a un ase justo cuando se para, da suerte todo el año.', 'Las pomadas están en las mesas de las terrazas de los bares.', 'Cuidado con los burros, que cuando se encabritan empujan. Espera a que se paren.'],
      returnTofol: [`${g} estaba esperando sus pomadas, ¿no?`],
      findMarc: this.V.findFirst
        ? // (le busca por sus ubicaciones; la del Barça, como siempre, ayuda a que la gente se acuerde)
          this.gasStep === 0
            ? ['¿Uno con la del Barça? Hace nada estaba delante del Feymar, en la otra punta de la calle mayor.', '¿El de la ubicación? Eso es la calle mayor, hacia el final, donde el Feymar.']
            : ['El de la del Barça se ha ido a por un bocata, al lado del Sa Font. Con patatas, eh.', 'Lo he visto con un bocata en la mano, al lado del Sa Font.']
        : this.gunQuest === 1
          ? // (con el encargo de la pistola: el puesto, no Sa Font)
            ['¿Pistolas? Al final de la calle, el de los cubos rosas.', 'El de las pistolas de agua está al final de la calle mayor, con el toldo de rayas.']
          : ['He visto a un chico con la camiseta del Barça. Iba hacia el Bar Sa Font.', 'Tu amigo está por el Sa Font, al fondo de la plaza, al lado de la iglesia.'],
      toFont: ['¿A Sa Font? Al fondo de la plaza, al lado de la iglesia.'],
    };
    const pool = hint[this.stage];
    let lines: Line[];
    if (who.hint && pool) lines = [{ who: name, text: pool[who.times % pool.length] }];
    else if (who.times > 0) lines = [{ who: name, text: FERRERIES_BYE[(who.talk + who.times) % FERRERIES_BYE.length] }];
    else lines = FERRERIES_CHATTER[who.talk].map((l) => ({ who: l.who === '*' ? name : l.who, text: l.text }));
    who.times++;
    this.chats++;
    this.busy = true;
    // Se gira hacia quien le habla y la cámara mira por encima de su hombro: así se le ve (y su globo, encima)
    this.talkTo = w.b;
    const yaw = Math.atan2(w.b.x - pp.x, w.b.z - pp.z);
    this.walker.facing = yaw;
    this.player.root.rotation.y = yaw;
    this.walker.yaw = yaw - 0.4;
    dialogue(lines, () => {
      this.busy = false;
      this.talkTo = null;
    });
  }

  /** De dónde sale el globo de quien no es de los principales: de la persona de la fiesta con la que habla. */
  speakerPoint(who: string) {
    if (this.talkTo && !/^(Margaux|Azul|Gas|Marc|Carme|Tòfol|Narrador)$/.test(who)) return this.v3s.set(this.talkTo.x, 2.05, this.talkTo.z);
    return null;
  }
  private v3s = new THREE.Vector3();

  /**
   * Las manos en el burro, cada fotograma después de la animación: la del lado de la cabeza le acaricia el cuello
   * de arriba abajo; la otra, apoyada en la cruz.
   */
  private startPetIK() {
    if (this.petPost) rigPost.delete(this.petPost);
    const r = this.player.rig;
    if (!r) return;
    const t = new THREE.Vector3(), pole = new THREE.Vector3(), sh = new THREE.Vector3();
    this.petPost = () => {
      const P = this.pet;
      if (!P) return;
      const e = PET - P.t;
      const w = THREE.MathUtils.smoothstep(e, 0.05, 0.35) * THREE.MathUtils.smoothstep(P.t, 0, 0.3);
      const stroke = 0.5 - 0.5 * Math.cos(e * 5.5); // de 0 a 1 y vuelta: cuello abajo y arriba
      // Mirando al burro de lado: si está a su izquierda (side 1), la mano izquierda queda hacia la cabeza
      const headHand = P.side > 0 ? 'Left' : 'Right';
      const backHand = P.side > 0 ? 'Right' : 'Left';
      const piv = P.s.d.pivot;
      piv.updateWorldMatrix(true, false);
      for (const [hand, local] of [
        [headHand, new THREE.Vector3(P.side * 0.15, 1.42 - stroke * 0.14, 1.5 - stroke * 0.22)],
        [backHand, new THREE.Vector3(P.side * 0.19, 1.16, 1.05)],
      ] as const) {
        // (las coordenadas del pivote: su eje está en las patas de atrás, 0,75 m detrás del centro)
        piv.localToWorld(t.copy(local));
        const shoulder = r.bones.get(hand + 'Arm')!.getWorldPosition(sh);
        pole.set(shoulder.x, shoulder.y - 0.7, shoulder.z);
        twoBone(r.bones.get(hand + 'Arm')!, r.bones.get(hand + 'ForeArm')!, r.bones.get(hand + 'Hand')!, t, pole, w);
      }
    };
    rigPost.add(this.petPost);
  }

  private touchDonkey(s: DonkeyState) {
    const k = Math.sin(Math.min(1, 1 - s.rearT / REAR) * Math.PI);
    const perfect = k > 0.85;
    // A destiempo no cuenta: el ase se aparta y hay que esperar a que se vuelva a poner de manos
    if (k < 0.45) {
      audio.knock(0.3, 220, 0.1);
      bark('Margaux', FAIL.lateAse);
      s.rearT = 0;
      this.invuln = Math.max(this.invuln, 0.8);
      return;
    }
    s.touched = true;
    s.ring.visible = false;
    this.luckCount++;
    // De qué lado del burro está ella (en el espacio del burro, que mira a +z)
    const loc = s.d.root.worldToLocal(this.v1.copy(this.player.root.position));
    this.pet = { s, t: PET, side: loc.x >= 0 ? 1 : -1 };
    // El ase se queda quieto hasta que ella acaba (antes echaba a andar a media caricia y la empujaba al final)
    // (y al acabar, un respiro: se queda un poco más quieto y, si echa a andar con ella al lado, no la empuja)
    s.rearT = Math.max(s.rearT, PET + 0.9);
    this.invuln = Math.max(this.invuln, PET + 2.2);
    this.startPetIK();
    // (corazón dibujado, no el emoji 💕 del sistema)
    later(() => this.fx.burst(this.v1.copy(s.d.root.position).setY(2.1), '❤️', 4, 1.6, 0.9), 350);
    const at = this.v1.copy(s.d.root.position).setY(2.4);
    // (los toast no se ven en el cómic: onomatopeyas)
    if (perfect) {
      this.perfects++;
      audio.perfect();
      comicWord(this.T.hints.perfect, 'perfect');
      this.fx.burst(at, '✨', 10, 3.5, 1.4);
      vibrate([20, 30, 20]);
    } else {
      audio.luck();
      comicWord(k < 0.4 ? this.T.hints.late : this.T.hints.luck, 'luck');
      vibrate(25);
    }
    this.fx.burst(at, '🍀', perfect ? 12 : 8);
    if (this.luckCount === 3)
      later(() => {
        // (si con esta ya lo tenía todo, manda la estampida: que no se pisen los bocadillos)
        if (this.stage !== 'collect') return;
        if (this.together && this.V.findFirst) bark('Gas', this.V.findFirst.lines.allLuck);
        else {
          audio.cheer(0.5);
          comicWord(this.T.hints.allLuck, 'cheer');
        }
      }, 1200);
    this.checkCollectDone();
  }

  private buildCups() {
    const ph = this.phys;
    const W = this.world;
    ph.walls = W.colliders.filter((c) => c.maxX - c.minX < 60 && c.maxZ - c.minZ < 60);
    ph.bounds = W.bounds;
    const geo = new THREE.CylinderGeometry(0.07, 0.05, 0.17, 14);
    // Vasos de plástico de pomada (gin con limonada): alguno con un culo de limonada
    // (opacos, de un blanco algo azulado: transparentes no escribían profundidad, se quedaban sin tinta y casi no se
    // veían; es uno de los defectos del cap. 1)
    const mats = [toon({ color: 0xe6eef0, roughness: 0.15 }), toon({ color: 0xefe3a0, roughness: 0.2 })];
    const B = W.bounds;
    let n = 0;
    for (let i = 0; i < 600 && n < 36; i++) {
      const x = B.minX + 1 + Math.random() * (B.maxX - B.minX - 2);
      const z = B.minZ + 1 + Math.random() * (B.maxZ - B.minZ - 2);
      if (W.colliders.some((c) => x > c.minX - 0.4 && x < c.maxX + 0.4 && z > c.minZ - 0.4 && z < c.maxZ + 0.4)) continue;
      const mesh = new THREE.Mesh(geo, mats[n % mats.length]);
      mesh.castShadow = true;
      this.scene.add(mesh);
      const b = new Body(mesh, { kind: 'cup', r: 0.07, h: 0.17, mass: 0.03, bounce: 0.25, drag: 0.6 });
      b.pos.set(x, 0, z);
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        b.tilt = Math.PI / 2;
        b.tiltAxis.set(Math.cos(a), 0, Math.sin(a));
        b.rollAngle = Math.random() * 6;
      }
      ph.add(b);
      b.asleep = true;
      n++;
    }
    this.movers.push({ x: 0, z: 0, vx: 0, vz: 0, r: 0.35, height: 1.8 });
  }

  private stepCups(dt: number) {
    const pp = this.player.root.position;
    const m0 = this.movers[0];
    m0.x = pp.x;
    m0.z = pp.z;
    m0.vx = this.walker.vx;
    m0.vz = this.walker.vz;
    // Los ases (burros y caballos de la fiesta) también los arrollan
    this.donkeys.forEach((s, i) => {
      const r = s.d.root.position;
      const m = (this.movers[i + 1] ??= { x: 0, z: 0, vx: 0, vz: 0, r: 0.55, height: 1.6 });
      const prev = (this.moverPrev[i] ??= r.clone());
      m.vx = dt > 0 ? (r.x - prev.x) / dt : 0;
      m.vz = dt > 0 ? (r.z - prev.z) / dt : 0;
      m.x = r.x;
      m.z = r.z;
      prev.copy(r);
    });
    this.phys.step(dt, this.movers);
    for (const im of this.phys.impacts) {
      const d = im.at.distanceTo(pp);
      if (d < 12) audio.knock(Math.min(1, im.strength * 6) / (1 + d * 0.3), 2300);
    }
  }

  update(dt: number) {
    // La primera mirada: la cámara y la cámara lenta las lleva la escena de cine (ver meetMarc).
    // Ella, que bailaba con Carme, se gira hacia él
    if (this.stage === 'eyes') {
      this.eyesT += dt;
      const d = this.eyesTo - this.eyesFrom;
      this.walker.facing = this.eyesFrom + Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, this.eyesT / 0.7);
    }
    this.t += dt;
    const mk = `${this.stage}|${this.gunQuest}`;
    if (mk !== this.markKey) {
      this.markKey = mk;
      this.hitsMark = this.hits;
    }
    const ending = this.stage === 'ending' || this.stage === 'done';
    const close0 = this.stage === 'meet' || this.stage === 'eyes' || this.stage === 'pairDance' || this.stage === 'kiss' || this.stage === 'kissing';
    // (en la primera mirada y el beso, quietos de verdad: nada de asentir)
    for (const p of [this.player, this.marc]) if (p.rig) p.rig.noFidget = close0 || !!this.kiss;
    this.clearR += ((close0 ? 4.2 : 0) - this.clearR) * Math.min(1, dt * 1.5);
    const cm = this.v1.copy(this.player.root.position).lerp(this.marc.root.position, 0.5);
    Object.assign(this.clear, { x: cm.x, z: cm.z, r: this.clearR });
    const pp0 = this.player.root.position;
    this.near[0].x = pp0.x;
    this.near[0].z = pp0.z;
    const cp = this.camera.position;
    this.near[1].x = cp.x;
    this.near[1].z = cp.z;
    this.near[2].x = (cp.x + pp0.x) / 2;
    this.near[2].z = (cp.z + pp0.z) / 2;
    Object.assign(this.camHide, { x: cp.x, z: cp.z });
    animateCrowd(this.world.crowds, this.t, ending ? 1.7 : 1, this.clear, dt, this.near, this.camHide);
    this.updateShooters(dt);
    this.jaleoFx(dt);
    this.fx.update(dt);
    (this.world.lights.material as THREE.PointsMaterial).size = 0.9 + Math.sin(this.t * 3) * 0.08;
    // Guirnaldas de los bares que cambian de color con la música
    this.hue += dt * 0.35;
    for (let i = 0; i < this.partyColors.length / 3; i++) {
      this.tmpC.setHSL((this.hue + i * 0.13) % 1, 0.95, 0.55 + 0.15 * Math.sin(this.t * 8 + i));
      this.partyColors[i * 3] = this.tmpC.r;
      this.partyColors[i * 3 + 1] = this.tmpC.g;
      this.partyColors[i * 3 + 2] = this.tmpC.b;
    }
    this.world.partyLights.geometry.attributes.color.needsUpdate = true;
    // Notas musicales saliendo de los bares cercanos
    this.noteT -= dt;
    if (this.noteT <= 0) {
      this.noteT = 0.9;
      for (const b of this.world.bars) {
        if (b.distanceTo(this.player.root.position) < 22) this.fx.burst(this.v1.copy(b).setY(2.8).setX(b.x + (Math.random() - 0.5) * 4), Math.random() < 0.5 ? '🎵' : '🎶', 1, 0.6, 0.3);
      }
    }
    this.fireworks.update(dt);
    if (this.stage === 'collect' || this.stage === 'returnTofol' || this.stage === 'findMarc') this.playTime += dt;

    const pp = this.player.root.position;
    this.walker.turn(this.input.consumeCam());
    const locked = this.busy || ending || close0 || this.stage === 'barDance';
    let ax = locked ? { x: 0, y: 0 } : this.input.axes();
    if (this.sit) {
      // sentada: al empujar el joystick se levanta; mientras, quieta en la silla
      if (Math.hypot(ax.x, ax.y) > 0.35) {
        // se levanta donde estaba antes de sentarse (la silla queda dentro del hueco de la mesa)
        this.player.root.position.set(this.sit.fx, 0, this.sit.fz);
        this.sit = null;
      }
      else ax = { x: 0, y: 0 };
    }
    this.walker.canJump = !locked;
    // Obstáculos redondos: el público y los ases (dos círculos a lo largo del cuerpo)
    this.solids.length = this.world.people.length;
    let k = this.solids.length;
    for (const s of this.donkeys) {
      const r = s.d.root;
      const fx = Math.sin(r.rotation.y);
      const fz = Math.cos(r.rotation.y);
      for (const o of [0.55, -0.5]) this.solids[k++] = { x: r.position.x + fx * o, z: r.position.z + fz * o, r: 0.5 };
    }
    // Los críos de las pistolas tampoco se atraviesan
    this.solids.length = k;
    this.water?.circles(this.solids);
    const move = this.walker.move(dt, ax, this.world.colliders, this.world.bounds, this.solids);
    if (this.walker.bump) audio.knock(Math.min(0.45, this.walker.bump * 0.07), 200, 0.07); // choque sordo contra alguien
    this.stepCups(dt);
    this.invuln -= dt;
    this.blinkT = Math.max(0, this.blinkT - dt);
    this.player.root.rotation.y = this.walker.facing;
    this.player.root.visible = this.blinkT <= 0 || Math.floor(this.blinkT * 10) % 2 === 0;

    if (ending || this.stage === 'barDance' || this.stage === 'pairDance') animatePerson(this.player, dt, 'dance', 0, this.t * 8);
    else if (this.stage === 'meet' || this.stage === 'eyes' || this.stage === 'kiss' || this.stage === 'kissing') animatePerson(this.player, dt, 'idle');
    else animatePerson(this.player, dt, move > 0.03 ? 'walk' : 'idle', move, this.walker.walk, this.walker);
    if (this.sit) {
      // en la silla, de cara a la mesa: muslos hacia delante, rodillas dobladas y la cadera a la altura del asiento
      const P = this.player;
      P.root.position.set(this.sit.x, 0, this.sit.z);
      P.root.rotation.y = this.walker.facing = this.sit.ry;
      P.legL.rotation.x = P.legR.rotation.x = -1.45;
      P.kneeL.rotation.x = P.kneeR.rotation.x = 1.45;
      P.footL.rotation.x = P.footR.rotation.x = 0;
      P.body.position.y = -0.4;
      P.armL.rotation.x = P.armR.rotation.x = -0.35;
      P.elbowL.rotation.x = P.elbowR.rotation.x = -0.6;
    } else this.player.body.position.y = 0;
    // Las pomadas se llevan a Tòfol: con una, un brazo adelantado; con dos o tres, los dos. Entregadas, las manos libres
    const held = !this.cupsGiven && (this.stage === 'collect' || this.stage === 'returnTofol') ? this.pomadaCount - this.spilled : 0;
    this.inHand.forEach((c, i) => (c.visible = i < held));
    // (con esqueleto, la mano va delante con IK y el brazo sigue balanceándose; el muñeco, adelantando el brazo)
    if (held > 0 && !this.pet) {
      if (this.player.rig) carryHand(this.player, 'R');
      else this.player.armR.rotation.x = -0.7 + this.player.armR.rotation.x * 0.3;
    }
    // Caricia: se arrima al cuello del burro, de lado, y le acaricia (las manos las pone el IK, ver startPetIK)
    if (this.pet) {
      const P = this.pet;
      P.t -= dt;
      const d = P.s.d;
      const w = Math.min(1, (PET - P.t) / 0.3, P.t / 0.3);
      // Se queda donde está (no se desliza hacia él) y se gira hacia su cuello
      const pp = this.player.root.position;
      const neck = d.root.localToWorld(this.v2.set(0, 0, 0.55));
      const want = Math.atan2(neck.x - pp.x, neck.z - pp.z);
      // (girándose poco a poco, no de golpe)
      const f0 = this.walker.facing;
      const yaw = f0 + Math.atan2(Math.sin(want - f0), Math.cos(want - f0)) * Math.min(1, dt * 10);
      this.player.root.rotation.y = yaw;
      this.walker.facing = yaw;
      if (!this.player.rig) {
        this.player.armR.rotation.x = THREE.MathUtils.lerp(this.player.armR.rotation.x, -1.2 + Math.sin(P.t * 6) * 0.12, w);
        this.player.elbowR.rotation.x = THREE.MathUtils.lerp(this.player.elbowR.rotation.x, -0.4, w);
      }
      if (P.t <= 0) {
        d.head.rotation.z = 0;
        this.pet = null;
        if (this.petPost) rigPost.delete(this.petPost);
        this.petPost = null;
      }
    }
    if (held > 1) {
      if (this.player.rig) carryHand(this.player, 'L');
      else this.player.armL.rotation.x = -0.7 + this.player.armL.rotation.x * 0.3;
    }
    if (this.water) {
      this.water.update(dt, this.busy);
      this.water?.pose(dt);
    }

    const dT = pp.distanceTo(this.world.tofolPos);
    if (this.stage === 'findMarc' && this.gasMovesLeft > 0 && !this.busy && pp.distanceTo(this.world.marcPos) < 6) this.moveGas();
    const F = this.V.findFirst;
    // (21 nov) Capítulo 9: Gas, con la del Barça, no está en el pueblo hasta que toca encontrarle (después de la
    // primera ubicación, cuando manda la buena); antes se le podía ver por ahí sin haber seguido los pasos
    if (F) {
      const hide = (this.stage === 'intro' || this.stage === 'findMarc') && this.gasStep === 0;
      this.marc.root.visible = !hide;
      if (this.bocata && hide) this.bocata.visible = false;
    }
    // Capítulo 9: llega a la primera ubicación que le mandó y ya no está
    if (F && this.stage === 'findMarc' && !this.busy && this.gasStep === 0 && Math.hypot(pp.x - F.first.x, pp.z - F.first.z) < 4) this.atFirstSpot();
    const dM = pp.distanceTo(this.world.marcPos);
    const dG = pp.distanceTo(this.marc.root.position);
    // (Tòfol ya no saluda con el brazo: espera quieto detrás de la barra y se gira hacia ella)
    animatePerson(this.tofol, dt, 'idle');
    if (this.tofolCup) {
      // Con su pomada en la mano, y de vez en cuando un trago
      const sip = Math.max(0, Math.sin(this.t * 0.55) - 0.82) / 0.18;
      this.tofol.armR.rotation.x = -0.75 - sip * 1.15;
      this.tofol.elbowR.rotation.x = -0.9 - sip * 0.7;
    }
    if (dT < 8) this.tofol.root.rotation.y = Math.atan2(pp.x - this.world.tofolPos.x, pp.z - this.world.tofolPos.z);
    // Marc baila hasta que va a hablar con Carme; luego, en el final, bailáis los tres
    if (this.marcTo) {
      const d = this.v1.subVectors(this.marcTo, this.marc.root.position).setY(0);
      const len = d.length();
      if (len > 0.08) {
        steerTo(this.marc.root, this.marcSteer, this.marcTo.x, this.marcTo.z, 2.2, dt);
        animatePerson(this.marc, dt, 'walk');
      } else {
        this.marcSteer.vx = this.marcSteer.vz = 0;
        this.marcTo = null;
        this.meetMarc();
      }
    } else if (this.stage === 'meet') animatePerson(this.marc, dt, 'talk');
    else if (this.stage === 'eyes' || this.stage === 'kiss' || this.stage === 'kissing') animatePerson(this.marc, dt, 'idle');
    else if (F && (this.stage === 'intro' || this.stage === 'findMarc')) this.gasEats(dt, pp);
    else animatePerson(this.marc, dt, 'dance', 0, this.t * 8 + 1);
    if (this.carmeTo) {
      const cp = this.carme.root.position, d = this.v2.subVectors(this.carmeTo, cp).setY(0), l = d.length();
      if (l > 0.05) {
        steerTo(this.carme.root, this.carmeSteer, this.carmeTo.x, this.carmeTo.z, 1.4, dt);
        animatePerson(this.carme, dt, 'walk');
      } else {
        const m = this.v2.copy(this.player.root.position).lerp(this.marc.root.position, 0.5);
        this.carme.root.rotation.y = Math.atan2(m.x - cp.x, m.z - cp.z);
        animatePerson(this.carme, dt, this.stage === 'ending' ? 'dance' : 'idle', 0, this.t * 7);
      }
    } else animatePerson(this.carme, dt, this.stage === 'meet' ? 'talk' : 'dance', 0, this.t * 7);
    // (4.4.16) Paseando, si la cámara queda pegada a Carme (al llegar a Sa Font por detrás), se esconde como la
    // gente: tapaba todo el plano. En las escenas y en el cine, siempre a la vista.
    {
      const roam = !cinema.active && !close0 && !ending && this.stage !== 'barDance';
      const cc = this.camera.position, cr = this.carme.root.position;
      this.carme.root.visible = !(roam && Math.hypot(cc.x - cr.x, cc.z - cr.z) < 0.9);
    }
    if (this.together && !this.marcTo && (this.stage === 'talkTofol' || this.stage === 'collect' || this.stage === 'returnTofol' || this.stage === 'toFont')) {
      // Gas va a su lado (a la izquierda y un poco por detrás), no en fila: detrás de ella la tapaba en cámara
      if (this.V.findFirst) this.followSmooth(dt, pp);
      else {
      const mp = this.marc.root.position;
      const ry = this.player.root.rotation.y;
      const tx = pp.x + Math.cos(ry) * 0.85 - Math.sin(ry) * 0.35, tz = pp.z - Math.sin(ry) * 0.85 - Math.cos(ry) * 0.35;
      const dx = tx - mp.x, dz = tz - mp.z, d = Math.hypot(dx, dz);
      const moving = d > 0.25;
      if (moving) {
        // (5.0.0) En el cap. 9, más rápido: rezagado, quedaba entre la cámara y ella (el cap. 1, como lo jugó)
        const step = Math.min(d, dt * (this.V.findFirst ? (d > 2 ? 8 : 6) : d > 2 ? 6 : 4.2));
        mp.x += (dx / d) * step;
        mp.z += (dz / d) * step;
      }
      const want = moving && d > 0.6 ? Math.atan2(dx, dz) : ry;
      const r = this.marc.root.rotation;
      r.y += Math.atan2(Math.sin(want - r.y), Math.cos(want - r.y)) * Math.min(1, dt * 8);
      animatePerson(this.marc, dt, moving ? 'walk' : 'idle', moving ? 0.9 : 0);
      }
      if (this.marcBox) Object.assign(this.marcBox, { minX: -999, maxX: -998, minZ: -999, maxZ: -998 });
    }
    if (this.stage === 'kissing') this.updateKiss(dt);
    // Bailan juntos un rato, cara a cara, y luego llega el beso
    if (this.stage === 'pairDance') {
      this.pairT += dt;
      if (this.pairT > 6.5) {
        this.faceToFace();
        this.stage = 'kiss';
        this.kissSide = 0;
        this.updateHud();
      }
    }
    if (this.stage === 'barDance') {
      this.barT += dt;
      animatePerson(this.player, dt, 'dance', 0, this.t * 8);
      if (this.barT > 2.6 && !this.marcTo && this.barT - dt <= 2.6) {
        // Marc se acerca a saludar a Carme
        const c = this.world.marcPos;
        this.marcTo = this.v2.subVectors(this.player.root.position, c).setY(0).normalize().multiplyScalar(-0.2).add(c).add(new THREE.Vector3(0.9, 0, 0.7)).clone();
      }
    }
    animatePerson(this.fabiolera, dt, 'talk');
    if (this.fabiolera.rig) {
      // Brazos de verdad (más largos que los del muñeco): codo doblado para llevar el fabiol a la boca
      this.fabiolera.armR.rotation.set(-0.55, 0, -0.35);
      this.fabiolera.elbowR.rotation.set(-1.6, 0, 0.5);
      this.fabiolera.armL.rotation.set(-0.35, 0, -0.15);
      this.fabiolera.elbowL.rotation.set(-0.9 - Math.abs(Math.sin(this.t * 9)) * 0.45, 0, 0);
    } else {
      this.fabiolera.armR.rotation.set(-1.9, 0, 0.5); // fabiol a la boca
      this.fabiolera.armL.rotation.set(-0.6 + Math.abs(Math.sin(this.t * 9)) * 0.5, 0, -0.2); // baqueta
    }

    const rearingNear = this.updateDonkeys(dt);
    // (en las escenas de la pareja, un ase que cruza entre la cámara y ellos se esconde: antes los tapaba entera)
    {
      const scene = this.stage === 'barDance' || close0 || this.stage === 'pairDance' || ending;
      const a = this.camera.position, b = this.player.root.position;
      const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz || 1;
      for (const s of this.donkeys) {
        const q = s.d.root.position;
        const t = Math.max(0, Math.min(1, ((q.x - a.x) * abx + (q.z - a.z) * abz) / L2));
        const d = Math.hypot(a.x + abx * t - q.x, a.z + abz * t - q.z);
        // Paseando, también: el que pasa pegado a la cámara por delante de Azul (en la primera mitad del camino
        // cámara–Azul) se esconde; los que están cerca de ella se siguen viendo, que son los que embisten
        const dc = Math.hypot(q.x - a.x, q.z - a.z);
        // (y el que está pegado a la cámara, aunque no tape a Azul: de cerca, su cuerpo era media pantalla color arena)
        const nearCam = (t < 0.6 && dc < 3 && d < 1.2) || dc < 2.2;
        // (5.0.0) El cap. 1 ya está jugado: allí, como en la versión que jugó
        if (!this.V.findFirst) s.d.root.visible = !(scene && d < 1.6);
        else s.d.root.visible = !(scene ? d < 1.6 || dc < 2.8 : nearCam);
        // El «!» se dibuja por encima de todo: pegado a la cámara ocupaba un cuarto de la pantalla. Cerca, más
        // pequeño; muy cerca, nada
        if (s.alert.visible && this.V.findFirst) {
          const da = Math.hypot(q.x - a.x, q.y + 3.6 - a.y, q.z - a.z);
          if (da < 2.5) s.alert.visible = false;
          else if (da < 5) s.alert.scale.multiplyScalar(da / 5);
        }
      }
    }
    if (this.pet) {
      // (después de mover a los burros: si no, su paso le borraba el cabeceo)
      // Él, a gusto: baja la cabeza y la inclina hacia ella, despacio
      const w = Math.min(1, (PET - this.pet.t) / 0.4, this.pet.t / 0.3);
      this.pet.s.d.head.rotation.x += (0.25 + Math.sin(this.pet.t * 3) * 0.06) * w;
      this.pet.s.d.head.rotation.z = this.pet.side * 0.18 * w;
    }

    // Pomadas
    if (this.stage === 'collect') {
      for (const p of this.pomadas) {
        if (p.taken) continue;
        p.mesh.visible = true;
        p.mesh.rotation.y += dt * 2;
        p.mesh.position.y = p.home.y + Math.sin(this.t * 3) * 0.08;
        this.v1.copy(p.home).setY(0);
        if (this.v1.distanceTo(this.v2.copy(pp).setY(0)) < 1.9) {
          p.taken = true;
          p.mesh.visible = false;
          this.pomadaCount++;
          audio.pickup();
          vibrate(20);
          comicWord(this.T.hints.pomada, 'luck');
          this.fx.burst(this.v1.copy(p.home), '✨', 8);
          this.checkCollectDone();
        }
      }
    }

    // Acción contextual
    this.pendingAction = null;
    let label: string | null = null;
    let pulse = false;
    if (!this.busy && !ending && this.stage === 'water') {
      label = SIDE.water.btn;
      pulse = true;
      this.pendingAction = () => this.water?.shoot();
    } else if (!this.busy && !ending) {
      if (this.stage === 'collect' && rearingNear) {
        label = this.T.hints.rear;
        pulse = true;
        const s = rearingNear;
        this.pendingAction = () => this.touchDonkey(s);
      } else if (this.stage === 'kiss') {
        label = '💋 Darle un beso';
        pulse = true;
        this.pendingAction = () => this.startKiss();
      } else if (dT < 3.5) {
        label = 'Hablar';
        this.pendingAction = () => this.talkTofol();
      } else if (F && this.stage === 'findMarc' && this.gasMovesLeft <= 0 && this.gasStep === 1 && dG < 3.2) {
        label = '📍 Aquí!';
        pulse = true;
        this.pendingAction = () => this.foundGas();
      } else if (this.stage === 'toFont' && dM < 4) {
        label = this.V.hud.give;
        pulse = true;
        this.pendingAction = () => this.startPairDance();
      } else if (this.stage === 'findMarc' && !this.V.findFirst && this.gunQuest === 1 && this.vendor && Math.hypot(pp.x - STALL.x, pp.z - (STALL.z + 1.4)) < 2.2) {
        label = '🛒 Comprar';
        this.pendingAction = () => this.buyGun();
      } else if (!F && dG < 1.8 && dG < dM && (this.stage === 'talkTofol' || this.stage === 'collect' || this.stage === 'returnTofol' || this.stage === 'findMarc')) {
        // (junto a Gas, antes de conoceros: no contesta un desconocido; ella lo piensa para sí)
        label = 'Hablar';
        this.pendingAction = () => bark('Margaux', this.T.gasPeek ?? '(¿Y ese de la del Barça?)');
      } else if (dM < 3.5 && this.stage === 'findMarc' && !this.V.findFirst) {
        // (4.4.13) Antes de bailar, Carme le pide una pistola de agua; con ella en la mano, se la da y a bailar
        if (this.gunQuest === 0) {
          label = '💬 Hablar';
          this.pendingAction = () => this.askGun();
        } else if (this.gunQuest === 1) {
          label = '💬 Hablar';
          this.pendingAction = () => {
            this.busy = true;
            dialogue(FERRERIES.gunWait, () => (this.busy = false));
          };
        } else {
          label = '🔫 Dársela';
          this.pendingAction = () => this.giveGun();
        }
      } else if (dM < 3.5 && this.stage !== 'barDance' && this.stage !== 'meet' && this.stage !== 'eyes' && this.stage !== 'pairDance' && this.stage !== 'kissing') {
        label = 'Hablar';
        this.pendingAction = () => {
          this.busy = true;
          // (antes de tiempo no invita a bailar: primero Tòfol, luego las pomadas)
          const early = this.stage === 'talkTofol' ? this.T.carmeEarly : this.stage === 'collect' || this.stage === 'returnTofol' ? this.T.carmePomadas : null;
          dialogue(F && this.together ? F.lines.carmeAfter : early ?? this.T.carme, () => (this.busy = false));
        };
      } else if (this.stage !== 'water' && !this.sit) {
        // Con cualquiera de la gente: una charla corta (y, a veces, una pista de lo que toca)
        // (4.4.13: sin «Sentarse» en las sillas)
        const who = this.nearestLocal(pp);
        if (who) {
          label = 'Hablar';
          this.pendingAction = () => this.chatWith(who);
        }
      }
    }
    // (4.4.12) Según el contexto (💬 la gente, 🪑 las sillas…); en la pistola de agua, 💦 fijo
    this.hud.setIcon(this.stage === 'water' ? '💦' : null);
    this.hud.setAction(label, pulse);
    if (this.input.consumeAction() && this.pendingAction) this.pendingAction();

    // Las pistolas: si te empapan seis veces, los críos ganan y vuelta a empezar
    if (this.stage === 'water' && this.water && this.water.soaked >= FAIL.soakMax) this.fail(FAIL.water, '0 ·');

    // Capítulo 9: hay que encontrarle por lo que dice el chat (y preguntando). Solo si se pierde, Gas reenvía la
    // ubicación y un 📍 sale un rato sobre el sitio (nada de flecha)
    const searching = !!F && this.stage === 'findMarc' && this.gasStep < 2;
    this.pinOn = Math.max(0, this.pinOn - dt);
    this.pin.visible = searching && !this.busy && this.pinOn > 0;
    if (searching) {
      const at = this.gasStep === 0 ? F!.first : this.marc.root.position;
      this.pin.position.set(at.x, 3.4 + Math.abs(Math.sin(this.t * 2.2)) * 0.35, at.z);
      // (más grande cuanto más lejos, para que se lea desde la otra punta de la calle)
      this.pin.scale.setScalar(Math.max(1.5, Math.hypot(at.x - pp.x, at.z - pp.z) * 0.045));
    }
    // Pistas, solo si se ha perdido: el marcador, la flecha del HUD y la columna de luz salen a los 40 s sin avanzar
    // (hablar con la gente cuenta como avanzar: es como se entera de lo que toca)
    const key = `${this.stage}|${this.pomadaCount}|${this.luckCount}|${this.water?.out ?? 0}|${this.gasStep}|${this.chats}`;
    const lostNow = this.lost.tick(key, dt, this.busy || ending || close0 || !!this.sit);
    let tgt: THREE.Vector3 | null = null;
    if (lostNow && searching) {
      // (perdida buscándole: Gas le vuelve a mandar la ubicación)
      bark('Gas', F!.lines.again);
      audio.pop();
      this.pinOn = 15;
      this.lost.reset();
    } else if (lostNow) tgt = this.target();
    this.marker.visible = false; // (21 nov: sin flechas que señalen; lo va descubriendo ella)
    if (tgt) {
      this.marker.position.set(tgt.x, (tgt.y > 0.5 ? tgt.y + 0.7 : 2.6) + Math.sin(this.t * 3) * 0.1, tgt.z);
      this.marker.rotation.y += dt * 2;
      const ang = Math.atan2(tgt.x - pp.x, tgt.z - pp.z);
      const rel = Math.atan2(Math.sin(ang - this.walker.yaw), Math.cos(ang - this.walker.yaw));
      const near = Math.hypot(tgt.x - pp.x, tgt.z - pp.z) < 2;
      this.hud.setArrow(near ? null : -rel);
      beacon.at(near ? null : tgt);
    } else {
      this.hud.setArrow(null);
      beacon.at(null);
    }

    // Final: la pareja baila, confeti y la cámara gira alrededor
    if (this.stage === 'ending') {
      this.endingT += dt;
      // Se sueltan poco a poco y se ponen a bailar
      if (this.kiss) {
        this.kiss.k = Math.max(0, 1 - this.endingT / 0.7);
        if (this.kiss.k === 0) {
          this.kiss.stop();
          this.kiss = null;
        }
      }
      this.walker.yaw += dt * 0.5;
      if (Math.random() < dt * 6) this.fx.burst(this.v1.copy(pp).lerp(this.world.marcPos, 0.5).setY(2.4), '❤️', 2, 1.5);
      if (Math.random() < dt * 1.8) this.fireworks.burst(this.v2.set(-14 + Math.random() * 28, 20 + Math.random() * 8, 34 + Math.random() * 10));
      if (this.endingT > 8) {
        this.stage = 'done';
        this.confetti.active = false;
        audio.ambience(0);
        const stars = 1 + (this.hits <= 2 ? 1 : 0) + (this.perfects >= 2 ? 1 : 0);
        // Esa misma tarde, a las 19:46, le escribe ella
        const insta = this.V.meetScene?.insta;
        // (5.2.0: sin chats al final si la variante no lleva ninguno, como el cap. 9)
        const endChats = this.V.endChats ?? [CHATS.ferreriesTarde];
        const after = (f: () => void) => (this.V.afterEnd ? this.V.afterEnd(f) : f());
        const chats = (f: () => void) => (endChats.length ? phoneChat(endChats, () => after(f)) : after(f));
        const finish = (f: () => void) => (insta ? dialogue(insta, () => chats(f)) : chats(f));
        finish(() =>
          this.onComplete({
            stars,
            stats: [
              ['Caricias perfectas', `${this.perfects}/3`],
              [this.V.statHits, `${this.hits}`],
              ['Tiempo', clock(this.playTime)],
            ],
          }),
        );
      }
    }
    if (this.confetti.mesh.visible) this.confetti.update(dt, this.world.marcPos, this.t);

    const intro = this.stage === 'intro';
    const close = this.stage === 'meet' || this.stage === 'pairDance' || this.stage === 'kiss' || this.stage === 'kissing';
    if (this.stage === 'pairDance') this.walker.yaw += dt * 0.35; // la cámara les da la vuelta mientras bailan
    if (this.stage === 'eyes') {
      // (la mueve eyesCamera al principio del fotograma)
    } else if (this.stage === 'kiss' || this.stage === 'kissing') this.kissCamera(dt);
    else {
      // De cerca, centrada entre los dos (en vertical, centrada en ella dejaba a Marc fuera del plano) y algo más lejos
      const portrait = (this.camera as THREE.PerspectiveCamera).aspect < 1;
      this.walker.camPivot = close ? this.camMid.copy(pp).lerp(this.marc.root.position, 0.5) : null;
      // (5.1.0) En el final del cap. 9, la cámara más cerca: más lejos, las sillas y mesas de Sa Font tapaban a la pareja
      this.walker.camera(this.camera, intro ? dt * 0.35 : dt, this.world.colliders, close ? (portrait ? 5.4 : 3.6) : ending ? (this.V.findFirst ? 4.5 : 6.5) : intro ? 11 : 5.4, close ? 2.3 : ending ? (this.V.findFirst ? 3.2 : 4.2) : intro ? 6 : 2.9);
    }
    this.world.sun.follow(pp);
    this.world.sky.update(this.camera, dt);
  }

  /** Sant Joan: Gas no encuentra la ubicación y se va a otro rincón de la plaza. */
  private moveGas() {
    const moves = this.T.gasMoves ?? [];
    const i = moves.length - this.gasMovesLeft;
    this.gasMovesLeft--;
    bark('Gas', `(WhatsApp) ${moves[i]}`);
    audio.whoosh();
    const c = this.world.plazaCenter;
    const spots = [new THREE.Vector3(c.x - 9, 0, c.z - 6), new THREE.Vector3(c.x + 9, 0, c.z + 2)];
    const mp = this.world.marcPos;
    this.fx.burst(this.v1.copy(mp).setY(2.2), '📍', 4, 1.5, 0.6);
    mp.copy(spots[i % spots.length]);
    this.marc.root.position.copy(mp);
    this.marc.root.rotation.y = Math.atan2(c.x - mp.x, c.z - mp.z);
    if (this.marcBox) Object.assign(this.marcBox, { minX: mp.x - 0.35, maxX: mp.x + 0.35, minZ: mp.z - 0.35, maxZ: mp.z + 0.35 });
  }

  private checkCollectDone() {
    if (this.pomadaCount >= 3 && this.luckCount >= 3) {
      this.stage = 'returnTofol';
      this.pomadas.forEach((p) => (p.mesh.visible = false));
      this.donkeys.forEach((d) => {
        d.ring.visible = false;
        d.alert.visible = false;
        d.warnT = d.rearT = 0;
      });
      this.spilled = 0;
      later(() => {
        if (this.stage !== 'returnTofol') return;
        if (this.together && this.V.findFirst) bark('Gas', this.V.findFirst.lines.stampede);
        else bark('Margaux', FERRERIES.hints.stampede);
      }, 500);
      audio.cheer(0.5);
    }
    this.updateHud();
  }

  private talkTofol() {
    this.busy = true;
    this.input.reset();
    const done = (next?: Stage) => () => {
      this.busy = false;
      if (next) this.stage = next;
      this.updateHud();
    };
    if (this.stage === 'talkTofol' && !this.helloDone && this.T.tofolHello.length)
      dialogue(this.T.tofolHello, () => {
        this.helloDone = true;
        done()();
      });
    else if (this.stage === 'talkTofol') dialogue(this.T.tofolQuest, done('collect'));
    else if (this.stage === 'collect') dialogue(this.T.tofolNotYet, done());
    else if (this.stage === 'returnTofol') {
      this.giveCups();
      // Si se han derramado, Tòfol lo nota
      const lines = this.spilled ? [...FERRERIES.hints.arrived(3 - this.spilled), ...this.T.tofolDone.slice(2)] : this.T.tofolDone;
      // (capítulo 9: antes del beso, a bailar juntos a Sa Font, donde se conocieron; antes el beso era ahí mismo)
      dialogue(lines, this.V.findFirst ? () => this.goToFont() : done('findMarc'));
    } else dialogue(this.gunQuest === 1 && this.T.tofolGun ? this.T.tofolGun : this.T.tofolAgain, done());
  }

  /** Le da las tres a Tòfol: ella se queda con las manos libres y él, con el vaso en la mano. */
  private giveCups() {
    if (this.cupsGiven) return;
    this.cupsGiven = true;
    audio.pickup();
    const cup = new THREE.Mesh((this.inHand[0] as THREE.Mesh).geometry, (this.inHand[0] as THREE.Mesh).material);
    cup.scale.setScalar(0.34);
    this.scene.add(cup);
    this.tofolCup = cup;
  }

  /** En el bar: bailas con Carme hasta que Marc se acerca a saludarla. */
  private startBarDance() {
    this.busy = true;
    this.input.reset();
    this.walker.stop();
    this.stage = 'barDance';
    this.barT = 0;
    const pp = this.player.root.position;
    const c = this.world.marcPos;
    this.walker.facing = Math.atan2(c.x - pp.x, c.z - pp.z);
    this.carme.root.rotation.y = Math.atan2(pp.x - c.x, pp.z - c.z);
    // La cámara, por detrás de ella pero sin estar encima de la arena de la plaza ni junto al pino: si no, media
    // pantalla era una mancha lisa color arena (el suelo de los ases o el banco de piedra del pino)
    let best = this.walker.facing, bestS = -Infinity;
    for (const da of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5]) {
      const y = this.walker.facing + da;
      const cx = pp.x - Math.sin(y) * 3.8, cz = pp.z - Math.cos(y) * 3.8;
      const sand = Math.hypot((cx - SAND.x) / SAND.rx, (cz - SAND.z) / SAND.rz);
      const pine = Math.min(...PINES.map(([px, pz]) => Math.hypot(cx - px, cz - pz)));
      const ok = sand > 1.08 && pine > 3;
      const sc = (ok ? 10 : 0) + Math.min(sand, 1.3) + Math.min(pine, 3) * 0.3 - Math.abs(da) * 0.5;
      if (sc > bestS) { bestS = sc; best = y; }
    }
    if (this.V.findFirst) this.walker.yaw = best; // (en el cap. 1, como lo jugó)
    this.updateHud();
  }

  /** Marc habla con Carme y aprovecha para presentarse. */
  private meetMarc() {
    this.stage = 'meet';
    const pp = this.player.root.position;
    const mp = this.marc.root.position;
    this.marc.root.rotation.y = Math.atan2(pp.x - mp.x, pp.z - mp.z);
    this.walker.facing = Math.atan2(mp.x - pp.x, mp.z - pp.z);
    // De perfil en horizontal; en vertical no caben de lado (están a un par de metros): por encima del hombro de ella
    this.walker.yaw = this.walker.facing - ((this.camera as THREE.PerspectiveCamera).aspect < 1 ? 0.5 : Math.PI / 2);
    this.updateHud();
    const M = this.V.meetScene;
    const toDance = () => {
      this.busy = false;
      this.faceToFace();
      // Carme se aparta discretamente al otro lado para no tapar la escena
      const dir = this.v1.subVectors(pp, mp).setY(0).normalize();
      const mid = this.v2.copy(pp).lerp(mp, 0.5);
      this.carmeTo = new THREE.Vector3(mid.x - dir.z * 2.2 + dir.x * 0.6, 0, mid.z + dir.x * 2.2 + dir.z * 0.6);
      this.stage = M ? 'pairDance' : 'kiss';
      this.kissSide = 0;
      this.pairT = 0;
      this.updateHud();
    };
    if (!M) {
      dialogue([...this.T.marcMeet, ...this.T.smallTalk], toDance);
      return;
    }
    // Se presenta; ella se gira, él le ve los ojos y todo va a cámara lenta; luego, la charla
    dialogue(this.T.marcMeet, () => {
      this.stage = 'eyes';
      this.eyesT = 0;
      this.eyesTo = this.walker.facing;
      this.eyesFrom = this.walker.facing + 1.3;
      this.updateHud();
      const az = () => headOf(this.player);
      const mc = () => headOf(this.marc);
      cinema.play([
        // Por encima del hombro de Marc: ella se gira y todo va a cámara lenta
        { dur: 2.4, slow: 0.3, pos: () => rel(mc(), az(), 0.85, 0.32, 0.08), pos2: () => rel(mc(), az(), 0.6, 0.28, 0.05), look: az, focus: az, at: () => audio.whoosh() },
        // Sus ojos, cada vez más cerca
        { dur: 3, slow: 0.12, pos: () => rel(az(), mc(), -1.1, 0.12, 0.02), pos2: () => rel(az(), mc(), -0.5, 0.06, 0), look: az, fov: 45, fov2: 32, focus: az, at: () => audio.chime(2) },
        // Contraplano: la cara de él, hasta que pasa su frase
        { dur: Infinity, slow: 0.2, move: 3, pos: () => rel(mc(), az(), -0.9, -0.2, 0.02), pos2: () => rel(mc(), az(), -0.7, -0.18, 0.02), look: mc, fov: 40, focus: mc },
      ]);
      later(() => this.stage === 'eyes' && dialogue(M.eyes, () => {
        cinema.stop();
        this.stage = 'meet';
        this.updateHud();
        dialogue([...M.name, ...this.T.smallTalk, ...M.dance], toDance);
      }), 5400);
    });
  }

  /** Se acercan: cara a cara, a un palmo, y la cámara de lado. */
  private faceToFace() {
    const pp = this.player.root.position;
    const mp = this.marc.root.position;
    const dir = this.v1.subVectors(pp, mp).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    pp.copy(mp).addScaledVector(dir, 0.95);
    this.walker.knock.set(0, 0, 0);
    this.walker.facing = Math.atan2(-dir.x, -dir.z);
    this.walker.yaw = this.walker.facing - Math.PI / 2;
    this.marc.root.rotation.y = Math.atan2(dir.x, dir.z);
  }

  /** Capítulo 9: llega a la primera ubicación y ya no está; le escribe y él contesta (con la buena). */
  private atFirstSpot() {
    const F = this.V.findFirst!;
    this.busy = true;
    this.walker.stop();
    this.input.reset();
    this.hud.setAction(null);
    bark('Margaux', F.lines.notHere);
    later(() => {
      if (this.stage !== 'findMarc' || this.gasStep !== 0) return;
      phoneChat(F.atFirst, () => {
        if (this.stage !== 'findMarc' || this.gasStep !== 0) return;
        this.busy = false;
        this.gasStep = 1;
        this.lost.reset();
        this.updateHud();
      });
    }, 1700);
  }

  /** Capítulo 9: Gas, de pie junto a Sa Font, con su bocata (de vez en cuando, un mordisco); si ella se acerca, la mira. */
  /**
   * (5.2.0, solo cap. 9) Gas paseando a su lado, fluido: el sitio a su izquierda sigue la dirección de ella suavizada
   * (antes saltaba de un lado a otro a cada toque del joystick y él corría a trompicones), y anda a la velocidad que
   * le hace falta (más rápido cuanto más lejos, sin pasarse ni parar en seco), con el paso y el giro suaves.
   */
  private followSmooth(dt: number, pp: THREE.Vector3) {
    const mp = this.marc.root.position;
    const ry = this.player.root.rotation.y;
    if (!this.gasFollowOn) {
      this.gasFollowOn = true;
      this.gasFace = ry;
      this.gasVel.set(0, 0, 0);
    }
    this.gasFace += Math.atan2(Math.sin(ry - this.gasFace), Math.cos(ry - this.gasFace)) * Math.min(1, dt * 2.2);
    const f = this.gasFace;
    const tx = pp.x + Math.cos(f) * 0.85 - Math.sin(f) * 0.35, tz = pp.z - Math.sin(f) * 0.85 - Math.cos(f) * 0.35;
    const dx = tx - mp.x, dz = tz - mp.z, d = Math.hypot(dx, dz);
    // La velocidad que quiere (proporcional a lo que le falta, hasta correr si se queda muy atrás) y la que lleva,
    // que se acerca a esa poco a poco: arranca y frena como una persona
    const want = d < 0.08 ? 0 : Math.min(d > 3 ? 7.5 : 5.2, d * 3.2);
    const wx = d > 1e-4 ? (dx / d) * want : 0, wz = d > 1e-4 ? (dz / d) * want : 0;
    const k = Math.min(1, dt * 7);
    this.gasVel.x += (wx - this.gasVel.x) * k;
    this.gasVel.z += (wz - this.gasVel.z) * k;
    const sp = Math.hypot(this.gasVel.x, this.gasVel.z);
    mp.x += this.gasVel.x * dt;
    mp.z += this.gasVel.z * dt;
    // Mira hacia donde anda; parado (o casi), hacia donde mira ella
    const face = sp > 0.5 ? Math.atan2(this.gasVel.x, this.gasVel.z) : ry;
    const r = this.marc.root.rotation;
    r.y += Math.atan2(Math.sin(face - r.y), Math.cos(face - r.y)) * Math.min(1, dt * 6);
    animatePerson(this.marc, dt, sp > 0.35 ? 'walk' : 'idle', sp > 0.35 ? Math.min(1, sp / 4) : 0);
  }
  private gasFollowOn = false;
  private gasFace = 0;
  private gasVel = new THREE.Vector3();

  private gasEats(dt: number, pp: THREE.Vector3) {
    const mp = this.marc.root.position;
    animatePerson(this.marc, dt, 'idle');
    if (Math.hypot(pp.x - mp.x, pp.z - mp.z) < 9) {
      const want = Math.atan2(pp.x - mp.x, pp.z - mp.z);
      const r = this.marc.root.rotation;
      r.y += Math.atan2(Math.sin(want - r.y), Math.cos(want - r.y)) * Math.min(1, dt * 3);
    }
    if (this.bocata?.visible && this.gasStep < 2) {
      // (el mismo gesto que Tòfol con su pomada: el vaso, aquí el bocata, a la boca)
      const bite = Math.max(0, Math.sin(this.t * 0.7) - 0.8) / 0.2;
      this.marc.armR.rotation.x = -0.75 - bite * 1.15;
      this.marc.elbowR.rotation.x = -0.9 - bite * 0.7;
    }
  }

  /** Capítulo 9: por fin le ve. Primero el «Estoy» del chat; luego el abrazo, la charla y a partir de aquí va con ella. */
  private foundGas() {
    const F = this.V.findFirst!;
    this.busy = true;
    this.input.reset();
    this.walker.stop();
    this.hud.setAction(null);
    this.gasStep = 2;
    this.lost.reset();
    const pp = this.player.root.position;
    const mp = this.marc.root.position;
    this.marc.root.rotation.y = Math.atan2(pp.x - mp.x, pp.z - mp.z);
    this.walker.facing = Math.atan2(mp.x - pp.x, mp.z - pp.z);
    phoneChat(F.found, () => {
      if (this.stage !== 'findMarc') return;
      if (this.bocata) this.bocata.visible = false;
      hugFor(this.player, this.marc, 3);
      dialogue([...this.T.marcMeet, ...this.T.smallTalk], () => {
        if (this.stage !== 'findMarc') return;
        this.together = true;
        this.busy = false;
        this.stage = 'talkTofol';
        this.updateHud();
      });
    });
  }

  /** Capítulo 9: Tòfol les manda a Sa Font, donde se conocieron; Gas va a su lado. */
  private goToFont() {
    if (this.stage !== 'returnTofol') return;
    this.busy = false;
    this.stage = 'toFont';
    // (5.0.0) La cámara, mirando ya hacia Sa Font: se quedaba contra la pared del Es Pla, con el altavoz delante
    const pp = this.player.root.position, fp = this.world.marcPos;
    this.walker.yaw = Math.atan2(fp.x - pp.x, fp.z - pp.z);
    this.updateHud();
    later(() => this.stage === 'toFont' && bark('Gas', this.V.findFirst!.lines.toFont), 600);
  }

  /** Capítulo 9: en Sa Font bailan juntos un rato, como el año pasado, y luego llega el beso. */
  private startPairDance() {
    this.input.reset();
    this.walker.stop();
    this.hud.setAction(null);
    this.faceToFace();
    // Carme se aparta a un lado para dejarles sitio
    const pp = this.player.root.position, mp = this.marc.root.position;
    const dir = this.v1.subVectors(pp, mp).setY(0).normalize();
    const mid = this.v2.copy(pp).lerp(mp, 0.5);
    this.carmeTo = new THREE.Vector3(mid.x - dir.z * 2.2 + dir.x * 0.6, 0, mid.z + dir.x * 2.2 + dir.z * 0.6);
    this.stage = 'pairDance';
    this.pairT = 0;
    this.updateHud();
  }

  /** La primera mirada: desde detrás del hombro de Marc, la cámara se acerca despacio a los ojos de ella. */
  /** Gente con pistolas de agua de colores, en el corro de la plaça y por la calle. */
  private buildShooters() {
    const c = this.world.plazaCenter;
    const spots: [number, number][] = [
      [c.x + Math.cos(0.4) * 7.6, c.z + Math.sin(0.4) * 6.6],
      [c.x + Math.cos(2.3) * 7.6, c.z + Math.sin(2.3) * 6.6],
      [c.x + Math.cos(3.6) * 7.6, c.z + Math.sin(3.6) * 6.6],
      [c.x + Math.cos(5.3) * 7.6, c.z + Math.sin(5.3) * 6.6],
      [-30, 1.6],
      [-15, -2.4],
      [20, 2.2],
    ];
    const looks: PersonLook[] = [
      { skin: 0xf0c8a6, shirt: 0xffffff, pants: 0x3b4a6b, hair: 0x5a3a22, hairStyle: 'long', shorts: true },
      { skin: 0xd9a27c, shirt: 0x1b998b, pants: 0x222222, hair: 0x2b1d14, hairStyle: 'short', male: true, shorts: true },
      { skin: 0xe8b894, shirt: 0xf4d35e, pants: 0x6b4a2b, hair: 0x111111, hairStyle: 'pony', shorts: true },
      { skin: 0xf0c8a6, shirt: 0xd7263d, pants: 0x3b4a6b, hair: 0x8a5a2a, hairStyle: 'short', male: true, shorts: true },
    ];
    const gunCols = [0xff7a1a, 0x2bc4ff, 0x7ed321, 0xff3fa4, 0xffd21a];
    // (los cuatro primeros, con su VRM si ya está hecho: extra_m1, extra_h1, extra_m2, extra_h2)
    const castNames = ['extra_m1', 'extra_h1', 'extra_m2', 'extra_h2'];
    spots.forEach(([x, z], i) => {
      const p = makePerson(i < castNames.length ? castLook(looks[i % looks.length], castNames[i]) : looks[i % looks.length]);
      p.root.position.set(x, 0, z);
      const yaw = Math.atan2(c.x - x, c.z - z);
      p.root.rotation.y = yaw;
      this.scene.add(p.root);
      const gun = waterGun(gunCols[i % gunCols.length]);
      this.scene.add(gun);
      this.shooters.push({ p, gun, yaw, aim: yaw, fireT: 0.5 + i * 0.6, turnT: 1 + Math.random() * 2 });
      this.world.people.push({ x, z, r: 0.35 });
    });
  }

  /**
   * (4.4.13) El puesto del final de la calle, como los de feria: carrito con faldón y toldo a rayas azules y blancas,
   * cubos rosas colgando, juguetes y pistolas de agua en el mostrador, y el vendedor de pie al lado.
   */
  private buildStall() {
    const S = STALL;
    const m = new Merger();
    const BLUE = 0x2f5fb3, WHITE = 0xf4f2ec;
    // Carrito: faldón a rayas verticales, mostrador blanco y ruedas
    for (let i = 0; i < 12; i++) m.add(G.box, i % 2 ? WHITE : BLUE, S.x - 1.1 + i * 0.2 + 0.1, 0.5, S.z + 0.5, 0, 0, 0, 0.2, 0.72, 0.03);
    m.add(G.box, WHITE, S.x, 0.5, S.z, 0, 0, 0, 2.4, 0.72, 0.98);
    m.add(G.box, 0xffffff, S.x, 0.9, S.z, 0, 0, 0, 2.55, 0.08, 1.1);
    for (const sx of [-1, 1]) m.add(G.cyl, 0x9aa0a8, S.x + sx * 0.9, 0.18, S.z - 0.52, Math.PI / 2, 0, 0, 0.34, 0.05, 0.34);
    // Postes y toldo a rayas (a lo largo de la calle), con su faldón delante
    for (const [px, pz] of [[-1.2, -0.45], [1.2, -0.45], [-1.2, 0.45], [1.2, 0.45]]) m.add(G.cyl, 0xd8d8d8, S.x + px, 1.55, S.z + pz, 0, 0, 0, 0.05, 1.3, 0.05);
    for (let i = 0; i < 9; i++) m.add(G.box, i % 2 ? WHITE : BLUE, S.x - 1.4 + i * 0.35 + 0.175, 2.24, S.z, -0.12, 0, 0, 0.35, 0.04, 1.35);
    for (let i = 0; i < 14; i++) m.add(G.box, i % 2 ? WHITE : BLUE, S.x - 1.4 + i * 0.2 + 0.1, 2.08, S.z + 0.7, 0, 0, 0, 0.2, 0.22, 0.03);
    // Cubos rosas colgando del toldo, por delante y por los lados
    const PINK = [0xff8fb8, 0xff6fa3, 0xffb3cf];
    for (let i = 0; i < 9; i++) {
      const x = S.x - 1.2 + i * 0.3, y = 1.8 - (i % 2) * 0.12;
      m.add(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 12), PINK[i % 3], x, y, S.z + 0.62);
      m.add(G.box, 0x777777, x, y + 0.14, S.z + 0.62, 0, 0, 0, 0.01, 0.12, 0.01);
    }
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) m.add(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 12), PINK[k], S.x + sx * 1.3, 1.25 + k * 0.28, S.z - 0.2 + k * 0.2);
    // Detrás, un panel con juguetes colgados (pelotas, flotadores, molinillos)
    m.add(G.box, 0xf0e8d8, S.x, 1.45, S.z - 0.45, 0, 0, 0, 2.3, 1.0, 0.04);
    const TOYS = [0xff3b3b, 0xffd21a, 0x2bc4ff, 0x7ed321, 0xff7a1a, 0xff3fa4, 0x9b59ff];
    for (let i = 0; i < 14; i++) m.add(G.sphere, TOYS[i % TOYS.length], S.x - 1.0 + (i % 7) * 0.33, 1.25 + Math.floor(i / 7) * 0.38, S.z - 0.4, 0, 0, 0, 0.2, 0.2, 0.12);
    // En el mostrador: cajitas de colores y paquetes
    for (let i = 0; i < 8; i++) m.add(G.box, TOYS[(i + 2) % TOYS.length], S.x - 1.05 + i * 0.3, 1.0, S.z - 0.2 + (i % 2) * 0.1, 0, i * 0.3, 0, 0.18, 0.12, 0.14);
    const mesh = m.mesh();
    mesh.userData.comicBent = true;
    this.scene.add(mesh);
    // Las pistolas de agua, en fila en la parte de delante del mostrador
    [0xff7a1a, 0x2bc4ff, 0x7ed321, 0xff3fa4, 0xffd21a].forEach((c, i) => {
      const g = waterGun(c);
      g.scale.setScalar(1.4);
      g.position.set(S.x - 0.8 + i * 0.4, 0.99, S.z + 0.3);
      g.rotation.set(0, Math.PI / 2 + 0.2, Math.PI / 2);
      this.scene.add(g);
    });
    this.world.colliders.push({ minX: S.x - 1.45, maxX: S.x + 1.45, minZ: S.z - 0.7, maxZ: S.z + 0.75 });
    // El vendedor, de pie a un lado del carrito, mirando a la calle
    this.vendor = makePerson(castLook({ skin: 0xd9a27c, shirt: 0xffffff, pants: 0x2a2a2e, hair: 0x2b1d14, hairStyle: 'short', male: true }, 'extra_h2'));
    this.vendor.root.position.set(S.x + 1.85, 0, S.z + 0.2);
    this.vendor.root.rotation.y = -0.6;
    this.scene.add(this.vendor.root);
    this.world.people.push({ x: S.x + 1.85, z: S.z + 0.2, r: 0.35 });
    // La que compra: la más grande, azul (en la mano de Azul y luego en la de Carme)
    this.boughtGun = waterGun(0x2bc4ff);
    this.boughtGun.scale.setScalar(1.25);
    this.boughtGun.visible = false;
    this.scene.add(this.boughtGun);
  }

  /** Carme le pide la pistola. */
  private askGun() {
    this.busy = true;
    this.walker.stop();
    this.input.reset();
    const pp = this.player.root.position, c = this.carme.root.position;
    this.walker.facing = Math.atan2(c.x - pp.x, c.z - pp.z);
    this.carme.root.rotation.y = Math.atan2(pp.x - c.x, pp.z - c.z);
    dialogue(FERRERIES.gunAsk, () => {
      this.busy = false;
      this.gunQuest = 1;
      this.updateHud();
    });
  }

  /** Se la compra al vendedor del final de la calle. */
  private buyGun() {
    this.busy = true;
    this.walker.stop();
    this.input.reset();
    const pp = this.player.root.position, v = this.vendor!.root.position;
    this.walker.facing = Math.atan2(v.x - pp.x, v.z - pp.z);
    this.vendor!.root.rotation.y = Math.atan2(pp.x - v.x, pp.z - v.z);
    dialogue(FERRERIES.gunBuy, () => {
      this.busy = false;
      this.gunQuest = 2;
      this.boughtGun!.visible = true;
      audio.pickup();
      vibrate(20);
      this.updateHud();
    });
  }

  /** Se la da a Carme y, ahora sí, a bailar. */
  private giveGun() {
    this.busy = true;
    this.walker.stop();
    this.input.reset();
    const pp = this.player.root.position, c = this.carme.root.position;
    this.walker.facing = Math.atan2(c.x - pp.x, c.z - pp.z);
    this.carme.root.rotation.y = Math.atan2(pp.x - c.x, pp.z - c.z);
    this.gunQuest = 3;
    audio.pickup();
    dialogue(FERRERIES.gunGive, () => {
      this.busy = false;
      this.startBarDance();
    });
  }

  private updateShooters(dt: number) {
    const fire = this.stage !== 'eyes' && this.stage !== 'ending' && this.stage !== 'done';
    const pp = this.player.root.position;
    for (const s of this.shooters) {
      const r = s.p.root;
      // Van girándose: apuntan a otro lado del corro de vez en cuando
      if ((s.turnT -= dt) < 0) {
        s.turnT = 2 + Math.random() * 3;
        s.aim = s.yaw + (Math.random() - 0.5) * 2.2;
      }
      r.rotation.y += (s.aim - r.rotation.y) * Math.min(1, dt * 2);
      animatePerson(s.p, dt, 'idle');
      if (s.p.rig) s.p.rig.force = { armR: 1 };
      s.p.armR.rotation.set(-1.35, 0, 0.12);
      s.p.elbowR.rotation.x = -0.15;
      // La pistola va en la mano, apuntando hacia donde mira (y un poco arriba)
      const hand = s.p.rig?.bones.get('LeftHand'); // el brazo «R» del muñeco es la mano izquierda del modelo
      if (hand) hand.getWorldPosition(this.v1);
      else this.v1.set(r.position.x, 1.35, r.position.z);
      const pitch = 0.22;
      s.gun.position.copy(this.v1);
      s.gun.rotation.set(-pitch, r.rotation.y, 0, 'YXZ');
      if (!fire || Math.hypot(r.position.x - pp.x, r.position.z - pp.z) > 22) continue;
      if ((s.fireT -= dt) < 0) {
        s.fireT = 1.6 + Math.random() * 2.4;
        const dir = this.v2.set(Math.sin(r.rotation.y) * Math.cos(pitch), Math.sin(pitch), Math.cos(r.rotation.y) * Math.cos(pitch));
        const muzzle = this.v1.addScaledVector(dir, 0.28);
        this.fx.jet(muzzle, dir, 16, 7);
        if (Math.random() < 0.5) {
          const d2 = dir.clone();
          later(() => this.fx.jet(s.gun.position.clone().addScaledVector(d2, 0.28), d2, 12, 7), 250);
        }
      }
    }
  }

  /** Ambiente del jaleo: purpurina alrededor (el confeti que caía, fuera). */
  private jaleoFx(dt: number) {
    const pp = this.player.root.position;
    this.glitter.update(dt, pp, this.t);
    if (this.stage === 'eyes' || this.stage === 'ending' || this.stage === 'done') return;
  }

  /** Plano de perfil de la pareja, que se acerca poco a poco durante el beso. */
  private kissCamera(dt: number) {
    const pp = this.player.root.position, mp = this.marc.root.position;
    const mid = this.v1.copy(pp).lerp(mp, 0.5);
    const dx = mp.x - pp.x, dz = mp.z - pp.z, l = Math.hypot(dx, dz) || 1;
    const dist = this.stage === 'kissing' ? 3.4 - Math.min(1, this.kissT / 2) * 0.9 : 3.4;
    // De los dos lados del perfil, el que tenga sitio (antes, siempre el mismo: a veces pegado al poste del toldo
    // y al altavoz de Sa Font, que tapaban medio plano). Se decide una vez y se mantiene.
    if (!this.kissSide) {
      // Holgura de la línea cámara–pareja a lo que haya en el suelo (barras, altavoces, postes, paredes)
      const clear = (sg: number) => {
        let best = 9;
        for (let k = 0.25; k <= 1.0001; k += 0.15) {
          const x = mid.x - (dz / l) * 3.4 * sg * k, z = mid.z + (dx / l) * 3.4 * sg * k;
          for (const c of this.world.colliders) best = Math.min(best, Math.hypot(Math.max(c.minX - x, 0, x - c.maxX), Math.max(c.minZ - z, 0, z - c.maxZ)));
        }
        return Math.min(best, camWorld.cast(mid.x, 1.6, mid.z, (-dz / l) * sg, 0.04, (dx / l) * sg, 3.6, this.world.colliders));
      };
      this.kissSide = clear(1) >= clear(-1) ? 1 : -1;
    }
    const sg = this.kissSide;
    const target = this.v2.set(mid.x - (dz / l) * dist * sg, 1.75, mid.z + (dx / l) * dist * sg);
    this.camera.position.lerp(target, Math.min(1, dt * 3));
    this.camera.lookAt(mid.x, 1.45, mid.z);
  }

  /** El beso, como la mirada: el mundo casi se para, se acercan de perfil, se tocan y estalla todo. */
  private startKiss() {
    this.stage = 'kissing';
    this.kissT = 0;
    this.busy = true;
    this.input.reset();
    this.hud.setAction(null);
    audio.stopMusic();
    const az = () => headOf(this.player);
    const mc = () => headOf(this.marc);
    const mid = () => az().lerp(mc(), 0.5);
    const sky = () => mid().add(this.v2.set(0, 0.9, 0));
    // El eje de los dos, fijado al empezar: con las cabezas juntándose, el que une las cabezas giraba
    // y la cámara acababa detrás de su pelo justo en el momento del beso
    const axis = this.player.root.position.clone().sub(this.marc.root.position).setY(0).normalize();
    const azSide = () => mid().add(axis);
    // De los dos lados, el que tenga sitio: sin una pared detrás de la cámara ni alguien de la multitud delante
    const room = (sg: number) => {
      const m0 = mid();
      const to = rel(m0, azSide(), 0, 2 * sg, 0).sub(m0).normalize();
      if (camWorld.cast(m0.x, m0.y, m0.z, to.x, to.y, to.z, 2.1, this.world.colliders) < 2.1) return 0;
      let best = 9;
      for (const d of [1.9, 1.4, 1]) {
        const q = rel(m0, azSide(), 0, d * sg, 0);
        for (const c of this.solids) best = Math.min(best, Math.hypot(c.x - q.x, c.z - q.z));
      }
      return best;
    };
    const sd = room(1) >= room(-1) ? 1 : -1;
    // Una luz cálida de cara, del lado de la cámara: si no, en contraluz su piel se quedaba gris
    const m1 = mid();
    this.kissLight.intensity = 2.6;
    this.kissLight.position.copy(rel(m1, azSide(), 0, 0.85 * sd, 0.2));
    cinema.play([
      // De perfil, de lejos a cerca: se acercan a cámara lenta
      { dur: 2.8, slow: 0.42, pos: () => rel(mid(), azSide(), 0, 1.9 * sd, -0.2), pos2: () => rel(mid(), azSide(), 0, 1.15 * sd, -0.06), look: mid, fov: 42, focus: mid, at: () => audio.whoosh() },
      // Las dos caras: el momento en que se tocan, con el tiempo casi parado
      { dur: 3.6, slow: 0.14, pos: () => rel(mid(), azSide(), 0.14, 0.98 * sd, -0.03), pos2: () => rel(mid(), azSide(), -0.08, 0.8 * sd, 0), look: mid, fov: 34, fov2: 30, focus: mid, at: () => audio.chime(2) },
      // Y se abre el plano por el otro lado, con la plaza y los fuegos detrás
      {
        dur: 3.4, slow: 0.55, pos: () => rel(mid(), azSide(), 0, -1.5 * sd, -0.5), pos2: () => rel(mid(), azSide(), 0, -5.2 * sd, 0.9), look: mid, look2: sky, fov: 46, fov2: 58,
        at: () => {
          audio.fanfare();
          vibrate([60, 40, 120]);
          for (let i = 0; i < 4; i++) this.fireworks.burst(this.v2.set(-14 + i * 9, 22 + Math.random() * 5, 38));
        },
      },
    ]);
  }

  /** El beso: se acercan, ella le rodea el cuello, él la coge de la cintura; corazones y fuegos artificiales. */
  private updateKiss(dt: number) {
    this.kissT += dt;
    this.kiss ??= embrace(this.player, this.marc, 'kiss');
    this.kiss.k = Math.min(1, this.kissT / 1.35);
    for (const p of [this.player, this.marc]) p.eyes.scale.y = this.kissT > 1 ? 0.15 : 1; // ojos cerrados
    if (!cinema.active || this.kissT > 4.2) {
      cinema.stop();
      this.kissLight.intensity = 0;
      for (const p of [this.player, this.marc]) p.eyes.scale.y = 1;
      this.busy = false;
      this.stage = 'ending';
      this.endingT = 0;
      this.updateHud();
    }
  }

  debug(): DebugItem[] {
    const F = this.V.findFirst;
    const tp = (x: number, z: number) => {
      this.player.root.position.set(x, 0, z);
      this.walker.knock.set(0, 0, 0);
    };
    /** Deja todo como al empezar una fase: sin escenas a medias, sin minijuegos, sin vasos en la mano… */
    const reset = () => {
      cinema.stop();
      this.kissLight.intensity = 0;
      this.kiss?.stop();
      this.kiss = null;
      for (const p of [this.player, this.marc]) p.eyes.scale.y = 1;
      if (this.water) {
        this.water.dispose();
        this.water = null;
      }
      this.marcTo = this.carmeTo = null;
      this.marcSteer = {};
      this.carmeSteer = {};
      this.pet = null;
      if (this.petPost) rigPost.delete(this.petPost);
      this.petPost = null;
      this.sit = null;
      this.asHits = 0;
      this.gunQuest = 0;
      if (this.boughtGun) this.boughtGun.visible = false;
      this.player.body.position.y = 0;
      this.spilled = 0;
      this.invuln = 0;
      this.endingT = this.pairT = this.barT = this.kissT = 0;
      this.confetti.active = false;
      this.donkeys.forEach((d, i) => {
        d.ring.visible = d.alert.visible = false;
        d.warnT = d.rearT = 0;
        // (y la estampida de cada uno, otra vez desde el principio)
        d.wildT = 0;
        d.nextWild = 6 + i * 3.5 + Math.random() * 4;
      });
      this.walker.stop();
      this.lost.reset();
      // (Carme y, en el cap. 1, Marc, en su sitio de Sa Font: la escena del bar los mueve)
      this.carme.root.position.copy(this.world.marcPos);
      if (!F) this.marc.root.position.copy(this.gasHome);
    };
    /** Las pomadas: dadas a Tòfol (él con su vaso) o todavía no. */
    const cups = (given: boolean) => {
      if (given) this.giveCups();
      else {
        this.cupsGiven = false;
        if (this.tofolCup) this.scene.remove(this.tofolCup);
        this.tofolCup = null;
      }
    };
    /** Capítulo 9: Gas, todavía en su sitio con el bocata, o ya con ella. */
    const gas = (withHer: boolean, step = withHer ? 2 : 0) => {
      if (!F) return;
      this.gasStep = step;
      this.together = withHer;
      if (this.bocata) this.bocata.visible = !withHer;
      const mp = this.world.marcPos;
      if (this.marcBox) Object.assign(this.marcBox, { minX: mp.x - 0.35, maxX: mp.x + 0.35, minZ: mp.z - 0.35, maxZ: mp.z + 0.35 });
      if (withHer) {
        const pp = this.player.root.position;
        this.marc.root.position.set(pp.x - 1.3, 0, pp.z);
      } else this.marc.root.position.copy(this.gasHome);
    };
    const go = (stage: Stage, setup?: () => void) => () => {
      reset();
      this.busy = false;
      this.input.reset();
      setup?.();
      this.stage = stage;
      if (stage !== 'collect') this.pomadas.forEach((p) => (p.mesh.visible = false));
      this.updateHud();
    };
    const collect = (done: boolean) => {
      this.pomadaCount = this.luckCount = done ? 3 : 0;
      if (!done) this.perfects = this.hits = 0;
      this.pomadas.forEach((p) => {
        p.taken = done;
        p.mesh.visible = false;
      });
      this.donkeys.forEach((d) => (d.touched = done));
    };
    const tofolSpot = () => tp(8.2, 9);
    const fontSpot = () => tp(this.world.marcPos.x + 2.2, this.world.marcPos.z - 1.4);
    const items: DebugItem[] = [];
    if (F) {
      items.push(
        { label: 'A · Buscar a Gas (1.ª ubicación)', run: go('findMarc', () => { cups(false); collect(false); gas(false, 0); tp(this.world.spawn.x, this.world.spawn.z); }) },
        { label: 'B · 2.ª ubicación (está en Sa Font)', run: go('findMarc', () => { cups(false); collect(false); gas(false, 1); tp(F.first.x - 2, F.first.z); }) },
      );
    } else {
      items.push({
        label: '0 · Pistolas de agua',
        run: () => {
          go('intro', () => { cups(false); collect(false); tp(this.world.spawn.x, this.world.spawn.z); })();
          this.startWater();
        },
      });
    }
    items.push(
      { label: `1 · Hablar con ${this.V.guide}`, run: go('talkTofol', () => { this.helloDone = false; cups(false); collect(false); tofolSpot(); gas(true); }) },
      { label: '2 · Pomadas y ases', run: go('collect', () => { cups(false); collect(false); tp(0, 6); gas(true); }) },
      {
        label: `3 · Volver a ${this.V.guide}`,
        run: go('returnTofol', () => {
          cups(false);
          collect(true);
          tp(-6, 2);
          gas(true);
          this.invuln = 1.5;
        }),
      },
    );
    if (F) {
      items.push(
        { label: 'C · A Sa Font', run: go('toFont', () => { cups(true); collect(true); tofolSpot(); gas(true); }) },
        {
          label: 'D · Bailar juntos y beso',
          run: () => {
            go('toFont', () => { cups(true); collect(true); fontSpot(); gas(true); })();
            this.startPairDance();
          },
        },
      );
    } else {
      items.push(
        { label: '4 · Ir al bar', run: go('findMarc', () => { cups(true); collect(true); this.marc.root.position.copy(this.gasHome); fontSpot(); }) },
        {
          label: '4b · La pistola de Carme',
          run: go('findMarc', () => {
            cups(true);
            collect(true);
            this.marc.root.position.copy(this.gasHome);
            this.gunQuest = 1;
            tp(STALL.x - 3, STALL.z + 3);
          }),
        },
        {
          label: '5 · Ver el final',
          run: () => {
            go('findMarc', () => { cups(true); collect(true); this.marc.root.position.copy(this.gasHome); fontSpot(); })();
            this.gunQuest = 3;
            this.startBarDance();
          },
        },
      );
    }
    items.push(
      {
        label: '6 · El beso',
        run: go('kiss', () => {
          cups(true);
          collect(true);
          if (F) {
            fontSpot();
            gas(true);
          } else {
            this.marc.root.position.copy(this.gasHome);
            fontSpot();
          }
          this.faceToFace();
        }),
      },
      {
        label: '✓ Completar capítulo',
        run: () => {
          reset();
          this.stage = 'done';
          this.onComplete({ stars: 3, stats: [['Modo prueba', '✓']] });
        },
      },
    );
    return items;
  }

  dispose() {
    if (this.petPost) rigPost.delete(this.petPost);
    this.hud.remove();
    audio.stopMusic();
    audio.ambience(0);
    disposeScene(this.scene);
  }
}
