// Sin sesión en este celular → pantalla de entrada (nombre + PIN del grupo).
export default defineNuxtRouteMiddleware(async to => {
  if (typeof to.query.fecha === 'string') {
    // Primero se borra lo simulado y después se vuelve a la fecha real: si se recarga en el medio, no queda nada.
    if (to.query.fecha === 'hoy') await clearTestRows().catch(() => {})
    setSimulatedDate(to.query.fecha === 'hoy' ? null : to.query.fecha)
  }
  const { isLoggedIn, tripId } = useSession()
  if (to.path === '/entrar') return
  if (!isLoggedIn.value) {
    return navigateTo('/entrar')
  }
  loadTripData(tripId.value)
  startSync(tripId.value)
})
