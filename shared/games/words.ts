/**
 * Mazos de los juegos sin señal. Para sumar o sacar palabras, se edita la lista.
 */
export interface WordDeck {
  id: string
  label: string
  emoji: string
  words: string[]
}

const list = (text: string) => text.split(',').map(w => w.trim()).filter(Boolean)

/** Las usan Heads Up y Mímica (cada juego recuerda por su cuenta cuáles ya salieron). */
const PELICULAS: WordDeck = {
  id: 'peliculas', label: 'Películas', emoji: '🎬',
  words: list(`Titanic, Barbie, El rey león, Harry Potter, Volver al futuro, Relatos salvajes, Shrek, Buscando a Nemo,
    Chicas pesadas, Legalmente rubia, Mamma Mia, Avatar, Jurassic Park, Frozen, La La Land, El diablo viste a la moda,
    Toy Story, Crepúsculo, Los juegos del hambre, El secreto de sus ojos, Matrix, Forrest Gump, Diario de una pasión,
    Intensamente, Esperando la carroza, Mi pobre angelito, ET, Tiburón, Moana, Grease, Dirty Dancing, Coco, Ratatouille,
    La bella y la bestia, Piratas del Caribe, Rápido y furioso, Oppenheimer, Parásitos, El señor de los anillos, Up,
    Monsters Inc, La sirenita, Star Wars, Spider-Man, El exorcista, Ghost, Cenicienta, Los increíbles`),
}

/** Heads Up: cosas que se puedan describir hablando. */
export const HEADSUP: WordDeck[] = [
  {
    id: 'famosos', label: 'Famosos', emoji: '🌟',
    words: list(`Lionel Messi, Taylor Swift, Susana Giménez, Bad Bunny, Shakira, Mirtha Legrand, Ricardo Darín, Lady Gaga,
      Leonardo DiCaprio, Moria Casán, Rosalía, Harry Styles, Beyoncé, Diego Maradona, Wanda Nara, Brad Pitt, Adele,
      Marcelo Tinelli, Emma Watson, Rihanna, Guillermo Francella, Zendaya, Duki, Tini Stoessel, María Becerra, Kim Kardashian,
      Charly García, Lali Espósito, Ariana Grande, Timothée Chalamet, Roger Federer, Dua Lipa, Freddie Mercury, Madonna,
      Natalia Oreiro, Michael Jackson, Karol G, Selena Gomez, Margot Robbie, Dibu Martínez, Frida Kahlo, Albert Einstein,
      La reina Isabel, Cristiano Ronaldo, Justin Bieber, Pampita, Billie Eilish, Tom Cruise`),
  },
  PELICULAS,
  {
    id: 'argentinas', label: 'Cosas argentinas', emoji: '🧉',
    words: list(`Mate, Dulce de leche, Fernet con coca, Asado, El Obelisco, Colectivo, Alfajor, Sánguche de miga, Choripán,
      Truco, Tango, El SUBE, Bidet, Milanesa napolitana, Facturas, La Bombonera, Cataratas del Iguazú, Mafalda, Gauchito Gil,
      Kiosco, Chamuyo, Boliche, Gran Hermano, Mar del Plata, Vino con soda, La previa, Trapito, Piquete, Asado del domingo,
      Empanada, Chimichurri, Mantecol, Patio de comidas, Fulbito con amigos, Cuarteto, Viaje de egresados a Bariloche, Chocotorta,
      La costa en enero, Peña, Ñoquis del 29, Medialuna, Birome, Dólar blue, Panchería, Remís, Sifón de soda, Quincho, Pileta Pelopincho`),
  },
  {
    id: 'personajes', label: 'Personajes', emoji: '🦸',
    words: list(`Batman, Homero Simpson, Cenicienta, Bob Esponja, Hermione Granger, Dora la exploradora, Mickey Mouse, Elsa,
      Darth Vader, El Grinch, Pikachu, Mario Bros, La Mujer Maravilla, Papá Noel, Drácula, Pinocho, Peter Pan, Blancanieves,
      Sherlock Holmes, Rachel Green, Phoebe Buffay, Blair Waldorf, El Chavo del 8, Patricio Estrella, Scooby-Doo, Bart Simpson,
      El ratón Pérez, Hannah Montana, Merlina Addams, Hulk, La Pantera Rosa, Garfield, Buzz Lightyear, Mary Poppins, Tarzán,
      Voldemort, Hello Kitty, Minion, Floricienta, Barbie, Frankenstein, King Kong, Winnie Pooh, Caperucita Roja, Snoopy, James Bond`),
  },
  {
    id: 'viaje', label: 'Cosas de viaje', emoji: '🧳',
    words: list(`Pasaporte, Valija, Azafata, Turbulencia, Jet lag, Hostel, Candado, Mochila, Selfie, Tarjeta de embarque, Escala,
      Adaptador de enchufe, Souvenir, Free shop, Cinta de equipaje, Perder el avión, Almohada de cuello, Google Maps, Ronquidos,
      Protector solar, Propina, Guía turística, Cambio de moneda, Asiento del medio, Ampollas en los pies, Migraciones, Roaming,
      Resaca, Desayuno incluido, Cama de arriba, Imán de heladera, Sobrepeso de equipaje, Mercado, Museo, Playa, Micro nocturno,
      Cartel en otro idioma, Wifi gratis, Foto movida, Cargador portátil, Botella de agua, Alarma a las cuatro, Salida de emergencia,
      Aterrizaje, Colarse en la fila, Nieve`),
  },
]

/** El impostor: una palabra que todas conocen, menos una. */
export const IMPOSTOR: WordDeck[] = [
  {
    id: 'comidas', label: 'Comidas', emoji: '🍕',
    words: list(`Pizza, Sushi, Helado, Empanada, Hamburguesa, Ensalada, Milanesa, Paella, Falafel, Churros, Croissant, Tarta de manzana,
      Tiramisú, Sopa, Papas fritas, Ravioles, Panqueques, Huevo frito, Tostado, Pochoclo, Guacamole, Arroz con leche, Pancho, Ceviche`),
  },
  {
    id: 'lugares', label: 'Lugares', emoji: '📍',
    words: list(`Aeropuerto, Playa, Supermercado, Museo, Hospital, Boliche, Gimnasio, Biblioteca, Cine, Peluquería, Iglesia, Estadio,
      Ascensor, Farmacia, Zoológico, Cementerio, Escuela, Hostel, Baño público, Mercado, Casino, Terraza, Subte, Parque de diversiones`),
  },
  {
    id: 'objetos', label: 'Objetos', emoji: '🔑',
    words: list(`Paraguas, Almohada, Espejo, Cepillo de dientes, Reloj, Llave, Anteojos, Secador de pelo, Tijera, Vela, Guitarra, Escalera,
      Control remoto, Heladera, Bicicleta, Mochila, Perfume, Toalla, Ventilador, Sacacorchos, Termo, Auriculares, Inodoro, Cámara de fotos`),
  },
  {
    id: 'animales', label: 'Animales', emoji: '🐧',
    words: list(`Pingüino, Jirafa, Gato, Tiburón, Paloma, Elefante, Cocodrilo, Mosquito, Canguro, Perezoso, Delfín, Murciélago, Loro, Carpincho,
      Caballo, Pulpo, Hámster, Camello, Flamenco, Tortuga, Koala, Vaca, Cucaracha, Oso polar`),
  },
  {
    id: 'situaciones', label: 'Situaciones', emoji: '😳',
    words: list(`Una primera cita, Un casamiento, Una mudanza, Un examen final, Una entrevista de trabajo, Perder el vuelo, Un cumpleaños sorpresa,
      Una resaca, Ir al dentista, Una cena con los suegros, Un corte de luz, Año Nuevo, Hacer la valija, Aprender a manejar, Un velorio,
      Quedarse sin batería, Una pijamada, Depilarse, Un recital, Una clase de yoga, Cortarse el pelo, Un velero en el mar, Una ruptura, Un karaoke`),
  },
]

/** Mímica: cosas que se puedan actuar sin hablar. */
export const MIMICA: WordDeck[] = [
  {
    id: 'acciones', label: 'Acciones', emoji: '🏃',
    words: list(`Hacer la valija a último momento, Dormir en un avión, Correr el colectivo, Cocinar un huevo frito, Cambiar un pañal, Pasear un perro
      que tira, Depilarse, Sacar una selfie, Nadar crol, Andar a caballo, Estacionar en un lugar chico, Planchar una camisa, Hacer yoga,
      Comer fideos con palitos, Cebar mate, Matar un mosquito, Perder un lente de contacto, Subir a un camello, Bailar flamenco, Hacer un asado,
      Pintarse las uñas, Surfear, Armar una carpa, Estornudar sin parar, Buscar señal, Desinflar un colchón, Tirarse en paracaídas, Remar,
      Escalar una montaña, Abrir un frasco imposible`),
  },
  {
    id: 'situaciones', label: 'Situaciones', emoji: '🎪',
    words: list(`Te olvidaste el pasaporte, Se cortó el agua en la ducha, Te picó una abeja, Viste a tu ex, Te quedaste encerrada en el ascensor,
      Se te cayó el celular al inodoro, Te sirvieron algo que odiás, Te está por dar un ataque de risa en un velorio, Turbulencia fuerte,
      Pisaste algo raro descalza, Tu compañera de cuarto ronca, No entendés el menú, Se te rompió la valija, Perdiste a tus amigas en el mercado,
      Te quemaste con el sol, Hace muchísimo frío, Te están cantando el feliz cumpleaños, Te confundieron con una famosa, El taxi maneja pésimo,
      Se te volcó el café, Ganaste la lotería, No encontrás el baño, Te pusieron una multa, Llegás tarde a tu propio casamiento`),
  },
  {
    id: 'personajes', label: 'Personas y bichos', emoji: '🦩',
    words: list(`Azafata, Guardavidas, Mozo apurado, Guía turística, DJ, Dentista, Director de orquesta, Torero, Estatua viviente, Bebé, Abuela en la playa,
      Policía de tránsito, Profesora de zumba, Astronauta, Pizzero, Mimo, Modelo de pasarela, Árbitro de fútbol, Vampiro, Zombi, Pingüino, Flamenco,
      Gorila, Gato que no quiere que lo toquen, Cangrejo, Canguro, Pulpo, Tiranosaurio, Paloma, Perezoso`),
  },
  PELICULAS,
]
