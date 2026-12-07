// Idioma de la app (ESP / ENG). tr('texto en español', 'English text') devuelve el del idioma actual.
// Los nombres de mapa llegan en inglés desde la API; en español se traducen con esta tabla.
let LANG = 'es';
export const setLang = l => { LANG = l === 'en' ? 'en' : 'es'; };
export const getLang = () => LANG;
export const tr = (es, en) => (LANG === 'en' ? en : es);
export const loc = () => (LANG === 'en' ? 'en-GB' : 'es-ES');
export const fmt = n => Math.round(n || 0).toLocaleString(loc());

const MAP_ES = {
  'ancient treasure': 'Tesoro ancestral', 'ball hog': 'Chupón del balón', 'beach ball': 'Balón playero', "belle's rock": 'La roca de Belle',
  'bridge too far': 'Un puente lejano', 'case of the mondays': 'Lunes de bajón', 'center stage': 'Centro del escenario', 'crystal arcade': 'Arcade de cristal',
  'deathcap trap': 'Trampa de setas', 'double swoosh': 'Doble chasquido', 'dry season': 'Temporada seca', 'dueling beetles': 'Escarabajos en duelo',
  'excellent excavations': 'Excavaciones excelentes', 'flaring phoenix': 'Fénix en llamas', 'gem fort': 'Fuerte de gemas', 'goldarm gulch': 'Barranco Brazo de Oro',
  'hard rock mine': 'Mina rocosa', 'hidden in plain sight': 'A plena vista', 'hideout': 'Escondite', 'hot potato': 'Patata caliente',
  'jump to conclusions': 'Salto a conclusiones', 'kaboom canyon': 'Cañón Kabum', 'layer cake': 'Tarta de capas', 'new horizons': 'Nuevos horizontes',
  'open business': 'Negocio abierto', 'out in the open': 'A campo abierto', 'parallel plays': 'Jugadas paralelas', 'pinball dreams': 'Sueños de pinball',
  'pinhole punt': 'Chut al agujero', 'pit stop': 'Parada en boxes', 'ring of fire': 'Anillo de fuego', 'safe zone': 'Zona segura',
  'shooting star': 'Estrella fugaz', 'slippery slap': 'Bofetada resbaladiza', 'sneaky fields': 'Campos furtivos', 'starr garden': 'Jardín Starr',
  'super beach': 'Superplaya', 'super center': 'Supercentro', 'thin walls': 'Muros finos', 'triple double': 'Triple doble',
  'triple dribble': 'Triple regate', 'undermine': 'Socavón', 'snake prairie': 'Pradera serpenteante', 'shrouding serpent': 'Serpiente sombría',
  'canal grande': 'Gran canal', 'sunny soccer': 'Fútbol soleado', 'backyard bowl': 'Cuenco del jardín',
  'between the rivers': 'Entre ríos', 'cavern churn': 'Caverna revuelta', 'island invasion': 'Invasión isleña', 'last stop': 'Última parada',
  'open zone': 'Zona abierta', 'four levels': 'Cuatro niveles',
};
// Nombre del mapa en el idioma actual (el original en inglés se guarda para los datos)
// Los mapas siempre con su nombre oficial en inglés (como en la escena competitiva). MAP_ES queda para la app casual.
export const mapName = n => n || '';
