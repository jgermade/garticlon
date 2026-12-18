use std::collections::HashSet;
use rand::seq::SliceRandom;
use unicode_normalization::UnicodeNormalization;

use crate::protocol::ThemeId;

const ANIMALES: &[&str] = &[
    "elefante", "pingüino", "camaleón", "pulpo", "jirafa", "canguro", "flamenco",
    "erizo", "tiburón", "mariposa", "cocodrilo", "koala", "delfín", "pavo real",
    "murciélago", "tortuga", "medusa", "hipopótamo", "rinoceronte", "búho",
    "zorro", "perezoso", "mapache", "avestruz", "ballena", "escorpión",
    "caballito de mar", "tucán", "panda rojo", "castor", "nutria", "armadillo",
    "serpiente", "hormiga", "araña", "cangrejo", "lobo", "águila", "cisne",
    "llama", "foca", "tigre", "cebra", "gorila", "caracol", "libélula",
];

const COMIDA: &[&str] = &[
    "pizza", "hamburguesa", "sushi", "taco", "paella", "helado", "croissant",
    "aguacate", "sandía", "piña", "espagueti", "empanada", "churros", "dona",
    "palomitas", "panqueques", "ramen", "queso", "pretzel", "cupcake", "cereza",
    "plátano", "fresa", "brócoli", "zanahoria", "huevo frito", "sándwich",
    "café", "limonada", "galleta", "chocolate", "pastel", "manzana", "uva",
    "cebolla", "champiñón", "pimiento", "patatas fritas", "perrito caliente",
    "gofre", "tortilla", "coco", "maíz", "flan", "miel",
];

const OBJETOS: &[&str] = &[
    "paraguas", "guitarra", "reloj de arena", "telescopio", "brújula", "mochila",
    "lámpara", "bicicleta", "cámara", "auriculares", "llave", "tijeras",
    "martillo", "escalera", "maleta", "microscopio", "vela", "linterna",
    "candado", "espejo", "gafas", "sombrero", "teclado", "micrófono",
    "ancla", "corona", "espada", "escudo", "regadera", "carretilla",
    "globo aerostático", "avión de papel", "cometa", "batería", "imán",
    "termómetro", "pincel", "caballete", "taza", "tetera", "sartén",
    "cohete", "submarino", "velero", "tren", "semáforo",
];

const PELICULAS: &[&str] = &[
    "pirata", "astronauta", "dragón", "unicornio", "fantasma", "vampiro",
    "robot", "alienígena", "superhéroe", "mago", "sirena", "caballero",
    "ninja", "vaquero", "momia", "dinosaurio", "bruja", "duende",
    "espada láser", "alfombra mágica", "castillo embrujado", "tesoro",
    "máquina del tiempo", "nave espacial", "detective", "monstruo", "payaso",
    "marioneta", "varita mágica", "poción", "claqueta", "alfombra roja",
    "óscar", "trono", "corona real", "mapa del tesoro", "calabaza",
];

const LUGARES: &[&str] = &[
    "volcán", "faro", "pirámide", "iglú", "castillo", "puente", "cascada",
    "desierto", "isla", "bosque", "playa", "montaña", "cueva", "rascacielos",
    "estadio", "museo", "biblioteca", "hospital", "aeropuerto", "estación",
    "parque de atracciones", "circo", "granja", "molino", "invernadero",
    "observatorio", "plaza", "mercado", "puerto", "cementerio", "glaciar",
    "selva", "acantilado", "oasis", "campamento", "teatro", "piscina",
];

const PROFESIONES: &[&str] = &[
    "bombero", "chef", "médico", "piloto", "pintor", "músico", "carpintero",
    "jardinero", "científico", "fotógrafo", "mecánico", "peluquero", "panadero",
    "veterinario", "profesor", "arquitecto", "buzo", "pescador", "cartero",
    "policía", "juez", "bailarín", "malabarista", "escritor", "programador",
    "electricista", "fontanero", "dentista", "enfermera", "astrónomo",
    "arqueólogo", "socorrista", "piloto de carreras", "entrenador", "mago",
];

const DEPORTES: &[&str] = &[
    "fútbol", "baloncesto", "tenis", "natación", "boxeo", "ciclismo", "surf",
    "esquí", "patinaje", "golf", "béisbol", "voleibol", "ajedrez", "esgrima",
    "tiro con arco", "escalada", "karate", "gimnasia", "bolos", "billar",
    "ping pong", "remo", "vela", "atletismo", "salto de altura", "halterofilia",
    "rugby", "hockey", "snowboard", "skate", "buceo", "paracaidismo",
    "bádminton", "dardos", "maratón", "trofeo", "medalla",
];

pub fn words_for_theme(theme: ThemeId) -> Vec<&'static str> {
    match theme {
        ThemeId::General => {
            let mut all = Vec::with_capacity(300);
            all.extend_from_slice(ANIMALES);
            all.extend_from_slice(COMIDA);
            all.extend_from_slice(OBJETOS);
            all.extend_from_slice(PELICULAS);
            all.extend_from_slice(LUGARES);
            all.extend_from_slice(PROFESIONES);
            all.extend_from_slice(DEPORTES);
            all
        }
        ThemeId::Animales => ANIMALES.to_vec(),
        ThemeId::Comida => COMIDA.to_vec(),
        ThemeId::Objetos => OBJETOS.to_vec(),
        ThemeId::Peliculas => PELICULAS.to_vec(),
        ThemeId::Lugares => LUGARES.to_vec(),
        ThemeId::Profesiones => PROFESIONES.to_vec(),
        ThemeId::Deportes => DEPORTES.to_vec(),
    }
}

pub fn pick_word_choices(theme: ThemeId, used: &HashSet<String>, count: usize) -> Vec<String> {
    let pool = words_for_theme(theme);
    let mut available: Vec<&str> = pool
        .iter()
        .copied()
        .filter(|w| !used.contains(*w))
        .collect();
    if available.len() < count {
        available = pool;
    }
    let mut rng = rand::rng();
    available.shuffle(&mut rng);
    available
        .into_iter()
        .take(count)
        .map(String::from)
        .collect()
}

pub fn normalize_spanish(input: &str) -> String {
    let mut out = String::new();
    let mut prev_space = true;
    for ch in input.trim().to_lowercase().nfd() {
        let code = ch as u32;
        // Skip combining diacritical marks (U+0300..=U+036F)
        if (0x0300..=0x036F).contains(&code) {
            continue;
        }
        if ch.is_ascii_alphanumeric() || ch == 'ñ' {
            out.push(ch);
            prev_space = false;
        } else if ch.is_whitespace() && !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim_end().to_string()
}

pub fn levenshtein(a: &str, b: &str) -> usize {
    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    let m = a_chars.len();
    let n = b_chars.len();
    if m == 0 {
        return n;
    }
    if n == 0 {
        return m;
    }
    let mut dp: Vec<usize> = (0..=n).collect();
    for i in 1..=m {
        let mut prev = dp[0];
        dp[0] = i;
        for j in 1..=n {
            let temp = dp[j];
            let cost = usize::from(a_chars[i - 1] != b_chars[j - 1]);
            dp[j] = (dp[j] + 1).min(dp[j - 1] + 1).min(prev + cost);
            prev = temp;
        }
    }
    dp[n]
}

pub fn is_close_guess(guess: &str, target: &str) -> bool {
    let g = normalize_spanish(guess);
    let t = normalize_spanish(target);
    if g.is_empty() || g == t {
        return false;
    }
    let dist = levenshtein(&g, &t);
    if t.chars().count() <= 4 {
        dist == 1
    } else {
        dist <= 2
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_accents_case_and_whitespace() {
        assert_eq!(normalize_spanish("  Árbol   Mágico! "), "arbol magico");
        assert_eq!(normalize_spanish("PINGÜINO"), "pinguino");
        assert_eq!(normalize_spanish("piña"), "pina");
    }

    #[test]
    fn detects_close_guesses_without_false_positives() {
        assert!(is_close_guess("elefant", "elefante"));
        assert!(is_close_guess("elefnte", "elefante"));
        assert!(!is_close_guess("elefante", "elefante"));
        assert!(!is_close_guess("gato", "elefante"));
    }

    #[test]
    fn picks_unique_words_from_theme() {
        let used = HashSet::new();
        let choices = pick_word_choices(ThemeId::Animales, &used, 3);
        assert_eq!(choices.len(), 3);
        let unique: HashSet<_> = choices.iter().collect();
        assert_eq!(unique.len(), 3);
    }
}

