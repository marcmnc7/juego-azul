// Los juegos cortos entre capítulo y capítulo, cada uno con su día (entre los de los dos capítulos que
// une). Todo lo que sale aquí está sacado de nuestro chat: las frases son literales (quién las escribió y cuándo,
// tal cual) y las palabras, las que más usamos o las que solo entendemos nosotros.

export type PuzzleKind = 'quien' | 'sopa' | 'orden' | 'crucigrama' | 'parejas' | 'completa' | 'ahorcado' | 'emojis' | 'voley' | 'agility' | 'hipica' | 'surf';

export interface PuzzleInfo {
  id: string;
  kind: PuzzleKind;
  /** Entre el capítulo `after` y el siguiente. */
  after: number;
  /** Día en que se abre (mes 0 = enero). */
  day: [number, number, number];
  icon: string;
  title: string;
  /** Una línea de qué va (sin pistas de más). */
  sub: string;
}

export const PUZZLES: PuzzleInfo[] = [
  { id: 'quien', kind: 'quien', after: 1, day: [2026, 10, 30], icon: '💬', title: '¿Quién lo dijo?', sub: 'Frases de nuestro chat: ¿la escribió Azul o Gas?' },
  { id: 'sopa', kind: 'sopa', after: 2, day: [2026, 11, 3], icon: '🔤', title: 'Sopa de letras', sub: 'Cómo nos damos las buenas noches' },
  { id: 'orden', kind: 'orden', after: 3, day: [2026, 11, 7], icon: '🗓️', title: 'En orden', sub: 'Ordena los eventos, del primero al último' },
  { id: 'crucigrama', kind: 'crucigrama', after: 4, day: [2026, 11, 10], icon: '✏️', title: 'El crucigrama de Gas', sub: 'Palabras de nuestro año' },
  { id: 'parejas', kind: 'parejas', after: 5, day: [2026, 11, 14], icon: '🃏', title: 'Parejas', sub: 'Nuestras fotos, de dos en dos' },
  { id: 'completa', kind: 'completa', after: 6, day: [2026, 11, 17], icon: '🧩', title: 'Completa la frase', sub: 'Nos las dijimos tal cual' },
  { id: 'ahorcado', kind: 'ahorcado', after: 7, day: [2026, 11, 20], icon: '🪢', title: 'El ahorcado', sub: 'Frases que solo entendemos nosotros' },
  { id: 'emojis', kind: 'emojis', after: 8, day: [2026, 11, 23], icon: '😍', title: 'En emojis', sub: 'Nuestros momentos y frases: ¿cuál es?' },
  // (4.4.5) Lo que nos gusta hacer juntos: tres bolitas, una detrás de otra, en el camino hasta «Continuará…» (se
  // abren al terminar el capítulo 9, y cada una con la anterior hecha). Al acabar la última (el surf), los créditos.
  { id: 'voley', kind: 'voley', after: 9, day: [2026, 11, 26], icon: '🏖️', title: 'Vóley playa', sub: 'Lo que nos gusta · 1 de 4' },
  { id: 'agility', kind: 'agility', after: 9, day: [2026, 11, 27], icon: '🐕', title: 'Agility con Joy', sub: 'Lo que nos gusta · 2 de 4' },
  { id: 'hipica', kind: 'hipica', after: 9, day: [2026, 11, 28], icon: '🐎', title: 'Salto a caballo', sub: 'Lo que nos gusta · 3 de 4' },
  { id: 'surf', kind: 'surf', after: 9, day: [2026, 11, 29], icon: '🏄', title: 'Surf', sub: 'Lo que nos gusta · 4 de 4' },
];

/**
 * ¿Quién lo dijo? Frases literales del chat (tal cual se escribieron) que no salen en ningún capítulo: quién y cuándo.
 * (Ninguna se repite en los otros juegos.)
 */
export const WHO_SAID: { text: string; who: 'Azul' | 'Gas'; when: string }[] = [
  // (literal del chat; las cuatro que le gustaron a Marc, y el resto escogidas de nuevo)
  { text: 'Pq amo el amor mierdaaaaaa', who: 'Azul', when: '18 de julio de 2026' },
  { text: 'Del haberse visto dos noches en agosto a pasar 4 dias juntos', who: 'Azul', when: '25 de octubre de 2025' },
  { text: 'Contigo en la llamada lo tengo todo', who: 'Gas', when: '2 de septiembre de 2026' },
  { text: 'Yo siempre te concedo lo que quieres', who: 'Gas', when: '2 de septiembre de 2026' },
  { text: 'Te echo de menos, mas que ayer y menos que mañana', who: 'Azul', when: '9 de mayo de 2026' },
  { text: 'Pocas cosas típicas hay contigo! Y es parte de tu magia', who: 'Gas', when: '16 de enero de 2026' },
  { text: 'Ojala te vieras como te veo yo', who: 'Azul', when: '22 de marzo de 2026' },
  { text: 'Si con alguien no me podre enfadar es contigo', who: 'Gas', when: '10 de mayo de 2026' },
  { text: 'Podemos ir probando gildas para siempre', who: 'Azul', when: '29 de julio de 2026' },
  { text: 'El abrazo a cambio que me das hace valerle la pena', who: 'Gas', when: '5 de abril de 2026' },
  { text: 'Me encanta como levantas el pantalon para enseñar el mocasin', who: 'Azul', when: '12 de septiembre de 2026' },
  { text: 'Me encanta ver ubicación no sé porque', who: 'Gas', when: '3 de enero de 2026' },
];

/** Sopa de letras: cómo nos damos las buenas noches (y lo que va detrás). Al encontrar cada una, de dónde sale. */
export const SOUP_WORDS = ['BONANIT', 'BUONANOTTE', 'NANIT', 'BACI', 'BESITOS', 'ABRAZOS', 'AMORE', 'TIERNO', 'MUA'];

/** En orden: momentos de entre capítulos (ninguno es un capítulo), con su fecha de verdad. */
export const TIMELINE: { emoji: string; text: string; when: string }[] = [
  { emoji: '🌊', text: '«Eso no puede considerarse mar»: Gas, sobre la playa de Barcelona', when: '1 sep 2025' },
  { emoji: '✉️', text: 'Tu carta por correo, con fotos', when: 'nov 2025' },
  { emoji: '🎂', text: '«Muchas felicidades mi Azul»: tu cumple', when: '28 nov 2025' },
  { emoji: '☀️', text: 'Gas va a pedir info a los rayos UVA', when: '8 ene 2026' },
  { emoji: '💌', text: '«Tú, Azul, eres para mí… una persona fantástica»', when: '15 ene 2026' },
  { emoji: '📞', text: 'El juego de las llamadas para el cumple de Carme', when: '11 abr 2026' },
];

/** Completa la frase: literal del chat, con un hueco y tres opciones (la buena, primero; se barajan). (5.2.0) Casi
 *  todas de Gas: de Azul, solo tres. */
export const FILL: { before: string; after: string; options: [string, string, string]; who: string }[] = [
  { before: 'Necesito agua, cafe, y', after: '', options: ['abrazos', 'dormir', 'vacaciones'], who: 'Azul, 23 de abril' },
  { before: 'Creo que me traje de vuelta un poco de', after: 'contigo', options: ['nostalgia', 'arena', 'sol'], who: 'Azul, 4 de mayo' },
  { before: 'Me encantas, ojala te quedes en mi vida', after: '', options: ['siempreeee', 'un rato', 'este verano'], who: 'Azul, 11 de abril' },
  { before: 'Si algo hay de mi ahi esta en las babas de', after: '', options: ['Joy', 'Eric', 'Carme'], who: 'Gas, 8 de junio' },
  { before: 'No se merecen !!! A ti por querer', after: '😘', options: ['verme', 'llamarme', 'esperarme'], who: 'Gas, 26 de agosto' },
  { before: 'Te lo juro el que mas! Pero ayer me conociste', after: 'no se vale', options: ['borracho', 'dormido', 'cansado'], who: 'Gas, 26 de agosto' },
  { before: 'Ha ido super no se puede estar', after: '!!!!', options: ['triste', 'cansado', 'enfadado'], who: 'Gas, 16 de marzo' },
  { before: 'Moto devuelta!!! Inexplicable la sensación de volver a coger mi', after: '', options: ['moto', 'cama', 'bici'], who: 'Gas, 4 de mayo' },
  { before: 'Muy dificil si….', after: '', options: ['Deslumbras', 'Enamoras', 'Brillas'], who: 'Gas, 25 de junio' },
  { before: 'Este perro seria increiblemente bueno en', after: '', options: ['agility', 'frisbee', 'natación'], who: 'Gas, 6 de octubre' },
  // (5.2.1) Seis más, de Gas, sacadas del chat de WhatsApp tal cual
  { before: 'Voy a intentar que TODO el mundo en mi entorno te llame', after: '', options: ['azul', 'guapa', 'reina'], who: 'Gas, 7 de mayo' },
  { before: 'Eres increíble; guapa,', after: '… y extremadamente fantastica y divertida.', options: ['inteligente', 'simpática', 'elegante'], who: 'Gas, 4 de mayo' },
  { before: 'Siempre que estés mal te', after: ', independientemente de cualquier cosa', options: ['llamaré', 'escribiré', 'abrazaré'], who: 'Gas, 15 de mayo' },
  { before: 'Huelga de', after: 'por no estar juntos?', options: ['hambre', 'sueño', 'besos'], who: 'Gas, 8 de abril' },
  { before: 'Brutal. Tonses ahi entre las facturas del gas aparecerá', after: '', options: ['Azul', 'Joy', 'una multa'], who: 'Gas, 6 de noviembre' },
  { before: 'Un', after: 'de esos como si estuviera ahi vale?', options: ['abrazo', 'beso', 'achuchón'], who: 'Gas, 20 de abril' },
];

/** El ahorcado: expresiones nuestras (tal cual, sin tildes) y una pista. (5.2.0) Las que más nos identifican. */
export const HANGMAN: { phrase: string; hint: string }[] = [
  { phrase: 'TENGO CAMINITOS', hint: 'Gas, cuando le dices que por autopista se llega antes' },
  { phrase: 'RESACA EMOCIONAL', hint: 'Lo que toca pasar después de un finde juntos' },
  { phrase: 'EL PLAN ES LO QUE MOLA', hint: 'Da igual la ciudad: lo que importa es…' },
  { phrase: 'MAS PEGAITOS CON EL AIRE EN LA CARA', hint: 'Por qué Gas quería ir en moto' },
  { phrase: 'ME ENAMORO CADA DIA DE TI', hint: 'Lo que quería decir aquel «Depende» del festival' },
];

/** En emojis: (5.2.0) momentos y frases que son muy nuestros, para reconocerlos al momento. */
export const EMOJI_ROUNDS: { emojis: string; answer: string }[] = [
  { emojis: '🫏🎉🍹', answer: 'Jaleo d’ases en Ferreries' },
  { emojis: '🏊‍♀️🌌✨', answer: 'La piscinita de noche' },
  { emojis: '🦪🥇🌊', answer: 'La mejor zamburiña del mundo' },
  { emojis: '🎸🎟️🏝️', answer: 'Fito en Gran Canaria' },
  { emojis: '🌧️🏍️➡️🚗', answer: '«Si da lluvia, coshe»' },
  { emojis: '🍝🤫🌙', answer: 'La carbonara a escondidas en Sa Farola' },
  { emojis: '🌑☀️🕶️', answer: 'El eclipse en Ciutadella' },
  { emojis: '🐕🏆🥇', answer: 'Joy, a campeonatos de agility' },
];
