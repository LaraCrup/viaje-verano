/**
 * El mazo de los sobres del día (sale de notas/sobres-del-dia.md).
 *
 * Para corregir una consigna alcanza con cambiar el texto: lo ya contestado guarda su
 * propia copia. El id no se cambia ni se reusa: es lo que evita que a una le toque dos
 * veces el mismo sobre. Los números que faltan son los que Lara sacó al revisarlos.
 */
export type EnvelopeKind = 'dia' | 'foto' | 'grupo' | 'puntaje' | 'profunda' | 'tonta' | 'fija'

export interface Card {
  id: number
  kind: EnvelopeKind
  text: string
  /** Pide un puntaje del 1 al 10. */
  score?: boolean
  /** Cuántas fotos pide. */
  photos?: number
}

export const KIND_INFO: Record<EnvelopeKind, { label: string; emoji: string; color: string }> = {
  dia: { label: 'Contá', emoji: '💬', color: '#c62e65' },
  foto: { label: 'Foto', emoji: '📷', color: '#624763' },
  grupo: { label: 'En secreto', emoji: '🤫', color: '#2f1847' },
  puntaje: { label: 'Puntaje', emoji: '🔢', color: '#9c285d' },
  profunda: { label: 'Para pensar', emoji: '🌙', color: '#624763' },
  tonta: { label: 'Tontería', emoji: '🤪', color: '#972db5' },
  fija: { label: 'Para las seis', emoji: '✨', color: '#c62e65' },
}

export const DECK: Card[] = [
  { id: 1, kind: 'dia', text: 'Lo mejor que te pasó hoy.' },
  { id: 2, kind: 'dia', text: 'Lo peor que comiste hoy.' },
  { id: 3, kind: 'dia', text: 'Algo que viste hoy y no entendiste.' },
  { id: 4, kind: 'dia', text: 'La frase del día: ¿qué dijo alguien que te quedó?' },
  { id: 5, kind: 'dia', text: '¿Qué hiciste hoy que jamás harías en Buenos Aires?' },
  { id: 6, kind: 'dia', text: 'Contá el momento más incómodo del día.' },
  { id: 7, kind: 'dia', text: '¿Qué fue lo primero que pensaste al despertarte hoy?' },
  { id: 8, kind: 'dia', text: '¿Qué compraste hoy y por qué?' },
  { id: 11, kind: 'dia', text: 'Describí el día de hoy en tres palabras.' },
  { id: 12, kind: 'dia', text: '¿Qué salió mal hoy que al final terminó bien?' },
  { id: 13, kind: 'dia', text: '¿Cuál fue el momento más silencioso del día?' },
  { id: 14, kind: 'dia', text: '¿Qué cosa chiquita te alegró hoy?' },
  { id: 16, kind: 'dia', text: '¿Qué parte de hoy querés volver a vivir exactamente igual?' },
  { id: 31, kind: 'foto', text: 'Subí tres fotos de hoy.', photos: 3 },
  { id: 32, kind: 'foto', text: 'Una foto de tus pies donde estés parada ahora.', photos: 1 },
  { id: 33, kind: 'foto', text: 'Fotografiá lo más fuera de lugar que veas hoy.', photos: 1 },
  { id: 34, kind: 'foto', text: 'Una foto de lo que estás comiendo, antes del primer bocado.', photos: 1 },
  { id: 35, kind: 'foto', text: 'Una foto de alguien del grupo sin que se dé cuenta.', photos: 1 },
  { id: 36, kind: 'foto', text: 'Una foto de un cartel escrito en otro idioma.', photos: 1 },
  { id: 37, kind: 'foto', text: 'Una foto de una puerta que te guste.', photos: 1 },
  { id: 38, kind: 'foto', text: 'Una foto de la vista desde donde dormís hoy.', photos: 1 },
  { id: 39, kind: 'foto', text: 'Una foto de tus manos hoy.', photos: 1 },
  { id: 40, kind: 'foto', text: 'La foto más fea del día, a propósito.', photos: 1 },
  { id: 41, kind: 'grupo', text: 'El premio de hoy: ¿a quién se lo das y por qué?' },
  { id: 42, kind: 'grupo', text: '¿Quién dijo la frase del día?' },
  { id: 43, kind: 'grupo', text: '¿Quién te sorprendió hoy?' },
  { id: 44, kind: 'grupo', text: 'Decile algo a una de las cinco que no le dirías en voz alta.' },
  { id: 46, kind: 'grupo', text: '¿Quién fue la más valiente hoy?' },
  { id: 47, kind: 'grupo', text: 'Agradecele algo concreto a una del grupo.' },
  { id: 50, kind: 'grupo', text: 'Si el viaje fuera una película, ¿qué papel tiene cada una?' },
  { id: 51, kind: 'puntaje', text: 'Puntuá el día del 1 al 10.', score: true },
  { id: 52, kind: 'puntaje', text: 'La mejor comida del día: qué fue y dónde.' },
  { id: 53, kind: 'puntaje', text: '¿Cuánto dormiste? ¿Alcanzó?' },
  { id: 54, kind: 'puntaje', text: '¿Cuánto caminaste hoy, del 1 al 10?', score: true },
  { id: 55, kind: 'puntaje', text: 'Puntuá del 1 al 10 el lugar donde dormís hoy.', score: true },
  { id: 56, kind: 'puntaje', text: '¿Cuánto frío tuviste hoy, del 1 al 10?', score: true },
  { id: 57, kind: 'puntaje', text: 'Del 1 al 10, ¿cuántas ganas tenés de volver a casa hoy?', score: true },
  { id: 58, kind: 'puntaje', text: 'Puntuá el plan de hoy y decí si lo repetirías.', score: true },
  { id: 59, kind: 'profunda', text: '¿Qué te estás llevando de este lugar?' },
  { id: 60, kind: 'profunda', text: '¿A quién extrañás hoy?' },
  { id: 61, kind: 'profunda', text: '¿Qué le contarías a alguien que no vino?' },
  { id: 62, kind: 'profunda', text: '¿Qué cambiarías de hoy si pudieras?' },
  { id: 63, kind: 'profunda', text: '¿Qué descubriste de vos en estos días?' },
  { id: 64, kind: 'profunda', text: '¿Qué cosa de tu vida se ve distinta desde acá?' },
  { id: 65, kind: 'profunda', text: '¿Qué te da un poco de miedo de volver?' },
  { id: 66, kind: 'profunda', text: 'Escribile algo a la vos de dentro de un año.' },
  { id: 67, kind: 'profunda', text: '¿De qué de hoy te querés acordar cuando seas vieja?' },
  { id: 70, kind: 'tonta', text: 'La peor decisión del día.' },
  { id: 72, kind: 'tonta', text: '¿Cuál fue el gasto más injustificable de hoy?' },
  { id: 73, kind: 'tonta', text: 'Ponele título al día, como si fuera un capítulo.' },
  { id: 74, kind: 'tonta', text: '¿Qué animal fuiste hoy?' },
  { id: 75, kind: 'tonta', text: 'Si tuvieras que vender el día de hoy en una publicidad, ¿qué dirías?' },
  { id: 76, kind: 'tonta', text: '¿Qué objeto del viaje ya odiás?' },
  { id: 77, kind: 'fija', text: '¿Con qué te quedás de todo este año?' },
  { id: 78, kind: 'fija', text: 'Pedí un deseo para el año que empieza.' },
  { id: 79, kind: 'fija', text: 'La primera cosa que hiciste en el año nuevo.' },
  { id: 80, kind: 'fija', text: '¿Qué te llevás de Israel que no esperabas?' },
  { id: 82, kind: 'fija', text: 'Escribiles algo a las otras cinco.' },
]

export const CARD_BY_ID = new Map(DECK.map(c => [c.id, c]))
