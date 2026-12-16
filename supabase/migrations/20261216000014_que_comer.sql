-- Borrador de "Qué comer" para las cuatro ciudades. Todas sueltas (sin lugar puntual):
-- el lugar lo va cargando el grupo. Se engancha a cada etapa por el país de su ciudad.
insert into public.foods (trip_id, chapter_id, name, what, sort)
select c.trip_id, c.id, v.name, v.what, v.sort
from (values
  ('IL', 'Falafel en pita', $q$Bolitas fritas de garbanzo adentro de un pan pita, con ensalada, pickles y tahini. El clásico de la calle.$q$, 1),
  ('IL', 'Hummus', $q$Puré tibio de garbanzo con tahini, limón y aceite de oliva. Se come como plato principal, levantándolo con pan, no como entrada.$q$, 2),
  ('IL', 'Shakshuka', $q$Huevos cocinados en salsa de tomate, morrón y especias, en la misma sartén. Típico de desayuno.$q$, 3),
  ('IL', 'Sabich', $q$Pita con berenjena frita, huevo duro, papa, ensalada y amba (una salsa ácida de mango).$q$, 4),
  ('IL', 'Shawarma', $q$Carne cortada del asador que gira, en pita o en laffa (un pan más grande, para enrollar).$q$, 5),
  ('IL', 'Desayuno israelí', $q$Huevos, quesos, ensalada cortada chiquita, aceitunas, panes y dips. Para compartir y saltearse el almuerzo.$q$, 6),
  ('IL', 'Bourekas', $q$Masa hojaldrada rellena de queso, papa o espinaca. De panadería, para comer caminando.$q$, 7),
  ('IL', 'Jachnun', $q$Masa yemenita enrollada que se hornea toda la noche. Viene con tomate rallado, huevo duro y picante. Se come el sábado.$q$, 8),
  ('IL', 'Knafe', $q$Postre caliente de queso con fideos finitos crocantes y almíbar.$q$, 9),
  ('IL', 'Halva', $q$Dulce de sésamo, primo del Mantecol. En los mercados hay de mil gustos y dejan probar.$q$, 10),
  ('IL', 'Rugelach', $q$Facturitas enrolladas, casi siempre de chocolate. Mejor recién salidas del horno.$q$, 11),
  ('IL', 'Jugo de granada', $q$Exprimido en el momento, en los puestos de la calle.$q$, 12),

  ('ES', 'Bocadillo de calamares', $q$Sándwich de calamares fritos. Es lo típico de los alrededores de la Plaza Mayor.$q$, 1),
  ('ES', 'Churros con chocolate', $q$El chocolate es espeso, para mojar. De desayuno, de merienda o a la salida del boliche.$q$, 2),
  ('ES', 'Tortilla de papas', $q$Con o sin cebolla (es una discusión nacional). Si la piden "poco cuajada", viene líquida por dentro.$q$, 3),
  ('ES', 'Jamón ibérico', $q$Crudo, de cerdo alimentado con bellotas si dice "de bellota". Cortado finito y a temperatura ambiente.$q$, 4),
  ('ES', 'Croquetas', $q$Cremosas por dentro, de jamón, de bacalao o de cocido. Se piden para compartir.$q$, 5),
  ('ES', 'Huevos rotos', $q$Papas fritas con huevos fritos arriba, que se rompen y se mezclan, casi siempre con jamón.$q$, 6),
  ('ES', 'Patatas bravas', $q$Papas fritas en cubos con salsa picante. La tapa de siempre.$q$, 7),
  ('ES', 'Gambas al ajillo', $q$Langostinos en aceite hirviendo con ajo. Lo mejor es mojar el pan en lo que queda.$q$, 8),
  ('ES', 'Cocido madrileño', $q$Puchero de garbanzos, verdura y carnes que se sirve por partes: primero la sopa, después el resto. Plato de invierno.$q$, 9),
  ('ES', 'Roscón de Reyes', $q$La rosca de Reyes, rellena de crema. Se come el 5 y el 6 de enero: justo cuando están.$q$, 10),
  ('ES', 'Paella valenciana', $q$Para el día de Valencia. La original lleva pollo, conejo y porotos, no mariscos. Se come al mediodía.$q$, 11),
  ('ES', 'Horchata con fartons', $q$También de Valencia: bebida fría y dulce de chufa, con unas facturas alargadas para mojar.$q$, 12),

  ('FR', 'Socca', $q$Tortilla finita de harina de garbanzo, hecha en horno de leña, con mucha pimienta. Lo más típico de Niza. Se come con la mano.$q$, 1),
  ('FR', 'Pan bagnat', $q$Una ensalada niçoise adentro de un pan redondo: atún, huevo, tomate, anchoas y aceitunas. Ideal para la playa.$q$, 2),
  ('FR', 'Salade niçoise', $q$Tomate, huevo duro, anchoas o atún, aceitunas y verduras crudas. Acá dicen que la de verdad no lleva papa.$q$, 3),
  ('FR', 'Pissaladière', $q$Parecida a una pizza sin queso: masa con cebolla cocinada muy lento, anchoas y aceitunas negras.$q$, 4),
  ('FR', 'Petits farcis', $q$Verduras chiquitas (zapallito, tomate, morrón) rellenas de carne.$q$, 5),
  ('FR', 'Beignets de fleurs de courgette', $q$Flores de zapallito rebozadas y fritas. Depende de la temporada.$q$, 6),
  ('FR', 'Barbajuan', $q$Empanadita frita de acelga y ricota. Es el bocado típico de Mónaco.$q$, 7),
  ('FR', 'Tourte de blettes', $q$Tarta dulce de acelga, con pasas y piñones. Suena raro y por eso hay que probarla.$q$, 8),
  ('FR', 'Croissant de panadería', $q$Temprano, de una que diga "artisan boulanger". También el pain au chocolat.$q$, 9),
  ('FR', 'Galette des rois', $q$Hojaldre con crema de almendras, de enero. Trae una figurita escondida: a la que le toca, usa la corona.$q$, 10),
  ('FR', 'Crêpe o galette', $q$La dulce es crêpe; la salada, de trigo sarraceno, es galette.$q$, 11),

  ('IT', 'Carbonara', $q$Pasta con huevo, panceta de papada (guanciale), queso pecorino y pimienta. Sin crema.$q$, 1),
  ('IT', 'Cacio e pepe', $q$Pasta con queso pecorino y pimienta negra, nada más. La más simple y la más difícil de hacer bien.$q$, 2),
  ('IT', 'Amatriciana', $q$Pasta con salsa de tomate, guanciale y pecorino.$q$, 3),
  ('IT', 'Pizza al taglio', $q$Pizza en porciones rectangulares que se vende al peso. Se señala cuánto y la cortan con tijera.$q$, 4),
  ('IT', 'Pizza tonda romana', $q$La redonda de acá: finita y crocante, no como la napolitana.$q$, 5),
  ('IT', 'Supplì', $q$Croqueta de arroz con salsa de tomate y un corazón de mozzarella que se estira.$q$, 6),
  ('IT', 'Carciofi alla giudia', $q$Alcaucil frito entero, crocante como una papa frita. Receta del barrio judío de Roma.$q$, 7),
  ('IT', 'Saltimbocca alla romana', $q$Bifecitos de ternera con jamón crudo y salvia, en vino blanco.$q$, 8),
  ('IT', 'Trapizzino', $q$Triángulo de masa de pizza relleno de guisos romanos, como el pollo alla cacciatora.$q$, 9),
  ('IT', 'Maritozzo', $q$Pan dulce relleno hasta explotar de crema batida. Se come de desayuno.$q$, 10),
  ('IT', 'Gelato', $q$Para saber si es bueno: el de pistacho es verde apagado, no fluorescente, y no está armado en montañas.$q$, 11),
  ('IT', 'Tiramisú', $q$Vainillas con café, mascarpone y cacao.$q$, 12),
  ('IT', 'Espresso en la barra', $q$Parada y de un trago: sentarse puede costar más. El cappuccino, solo a la mañana.$q$, 13)
) as v(country, name, what, sort)
join public.chapters c on c.deleted_at is null
join public.places p on p.id = c.place_id and p.country = v.country
where not exists (select 1 from public.foods f where f.trip_id = c.trip_id and f.name = v.name);
