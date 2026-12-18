import type { ThemeId } from './types.ts';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  description: string;
}

export const THEMES: ThemeMeta[] = [
  { id: 'general', label: 'General', description: 'Mezcla variada de objetos, animales, lugares y acciones' },
  { id: 'animales', label: 'Animales', description: 'Fauna terrestre, marina, aves y criaturas curiosas' },
  { id: 'comida', label: 'Comida', description: 'Platos, frutas, postres y bebidas de todo el mundo' },
  { id: 'objetos', label: 'Objetos', description: 'Herramientas, inventos y cosas del día a día' },
  { id: 'peliculas', label: 'Cine y Cultura', description: 'Fantasía, personajes, géneros y escenas icónicas' },
  { id: 'lugares', label: 'Lugares', description: 'Paisajes, monumentos, edificios y destinos' },
  { id: 'profesiones', label: 'Profesiones', description: 'Oficios clásicos, creativos y de aventura' },
  { id: 'deportes', label: 'Deportes', description: 'Disciplinas, equipos y equipamiento deportivo' },
];

export const THEME_LABELS: Record<ThemeId, string> = {
  general: 'General',
  animales: 'Animales',
  comida: 'Comida',
  objetos: 'Objetos',
  peliculas: 'Cine y Cultura',
  lugares: 'Lugares',
  profesiones: 'Profesiones',
  deportes: 'Deportes',
};

const WORD_LISTS: Record<Exclude<ThemeId, 'general'>, string[]> = {
  animales: [
    'elefante', 'pingüino', 'camaleón', 'pulpo', 'jirafa', 'canguro', 'flamenco',
    'erizo', 'tiburón', 'mariposa', 'cocodrilo', 'koala', 'delfín', 'pavo real',
    'murciélago', 'tortuga', 'medusa', 'hipopótamo', 'rinoceronte', 'búho',
    'zorro', 'perezoso', 'mapache', 'avestruz', 'ballena', 'escorpión',
    'caballito de mar', 'tucán', 'panda rojo', 'castor', 'nutria', 'armadillo',
    'serpiente', 'hormiga', 'araña', 'cangrejo', 'lobo', 'águila', 'cisne',
    'llama', 'foca', 'tigre', 'cebra', 'gorila', 'caracol', 'libélula',
  ],
  comida: [
    'pizza', 'hamburguesa', 'sushi', 'taco', 'paella', 'helado', 'croissant',
    'aguacate', 'sandía', 'piña', 'espagueti', 'empanada', 'churros', 'dona',
    'palomitas', 'panqueques', 'ramen', 'queso', 'pretzel', 'cupcake', 'cereza',
    'plátano', 'fresa', 'brócoli', 'zanahoria', 'huevo frito', 'sándwich',
    'café', 'limonada', 'galleta', 'chocolate', 'pastel', 'manzana', 'uva',
    'cebolla', 'champiñón', 'pimiento', 'patatas fritas', 'perrito caliente',
    'gofre', 'tortilla', 'coco', 'maíz', 'flan', 'miel',
  ],
  objetos: [
    'paraguas', 'guitarra', 'reloj de arena', 'telescopio', 'brújula', 'mochila',
    'lámpara', 'bicicleta', 'cámara', 'auriculares', 'llave', 'tijeras',
    'martillo', 'escalera', 'maleta', 'microscopio', 'vela', 'linterna',
    'candado', 'espejo', 'gafas', 'sombrero', 'teclado', 'micrófono',
    'ancla', 'corona', 'espada', 'escudo', 'regadera', 'carretilla',
    'globo aerostático', 'avión de papel', 'cometa', 'batería', 'imán',
    'termómetro', 'pincel', 'caballete', 'taza', 'tetera', 'sartén',
    'cohete', 'submarino', 'velero', 'tren', 'semáforo',
  ],
  peliculas: [
    'pirata', 'astronauta', 'dragón', 'unicornio', 'fantasma', 'vampiro',
    'robot', 'alienígena', 'superhéroe', 'mago', 'sirena', 'caballero',
    'ninja', 'vaquero', 'momia', 'dinosaurio', 'bruja', 'duende',
    'espada láser', 'alfombra mágica', 'castillo embrujado', 'tesoro',
    'máquina del tiempo', 'nave espacial', 'detective', 'monstruo', 'payaso',
    'marioneta', 'varita mágica', 'poción', 'claqueta', 'alfombra roja',
    'óscar', 'trono', 'corona real', 'mapa del tesoro', 'calabaza',
  ],
  lugares: [
    'volcán', 'faro', 'pirámide', 'iglu', 'castillo', 'puente', 'cascada',
    'desierto', 'isla', 'bosque', 'playa', 'montaña', 'cueva', 'rascacielos',
    'estadio', 'museo', 'biblioteca', 'hospital', 'aeropuerto', 'estación',
    'parque de atracciones', 'circo', 'granja', 'molino', 'invernadero',
    'observatorio', 'plaza', 'mercado', 'puerto', 'cementerio', 'glaciar',
    'selva', 'acantilado', 'oasis', 'campamento', 'teatro', 'piscina',
  ],
  profesiones: [
    'bombero', 'chef', 'médico', 'piloto', 'pintor', 'músico', 'carpintero',
    'jardinero', 'científico', 'fotógrafo', 'mecánico', 'peluquero', 'panadero',
    'veterinario', 'profesor', 'arquitecto', 'buzo', 'pescador', 'cartero',
    'policía', 'juez', 'bailarín', 'malabarista', 'escritor', 'programador',
    'electricista', 'fontanero', 'dentista', 'enfermera', 'astrónomo',
    'arqueólogo', 'socorrista', 'piloto de carreras', 'entrenador', 'mago',
  ],
  deportes: [
    'fútbol', 'baloncesto', 'tenis', 'natación', 'boxeo', 'ciclismo', 'surf',
    'esquí', 'patinaje', 'golf', 'béisbol', 'voleibol', 'ajedrez', 'esgrima',
    'tiro con arco', 'escalada', 'karate', 'gimnasia', 'bolos', 'billar',
    'ping pong', 'remo', 'vela', 'atletismo', 'salto de altura', 'halterofilia',
    'rugby', 'hockey', 'snowboard', 'skate', 'buceo', 'paracaidismo',
    'bádminton', 'dardos', 'maratón', 'trofeo', 'medalla',
  ],
};

export function getWordsForTheme(theme: ThemeId): string[] {
  if (theme === 'general') {
    return Object.values(WORD_LISTS).flat();
  }
  return WORD_LISTS[theme] ?? Object.values(WORD_LISTS).flat();
}

export function pickWordChoices(theme: ThemeId, usedWords: Set<string>, count = 3): string[] {
  const pool = getWordsForTheme(theme);
  const available = pool.filter((w) => !usedWords.has(w));
  const source = available.length >= count ? available : pool;
  const copy = [...source];
  const chosen: string[] = [];
  while (chosen.length < count && copy.length > 0) {
    const idx = Math.floor(Math.random() * copy.length);
    chosen.push(copy.splice(idx, 1)[0]);
  }
  return chosen;
}

export function normalizeSpanish(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, '')
    .replace(/\s+/g, ' ');
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function isCloseGuess(guess: string, target: string): boolean {
  const g = normalizeSpanish(guess);
  const t = normalizeSpanish(target);
  if (!g || g === t) return false;
  const dist = levenshtein(g, t);
  if (t.length <= 4) return dist === 1;
  if (t.length <= 8) return dist <= 2;
  return dist <= 2;
}
