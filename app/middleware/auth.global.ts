// Sin sesión en este celular → pantalla de entrada (mail y contraseña).
let tripsChecked = false

export default defineNuxtRouteMiddleware(async to => {
  if (typeof to.query.fecha === 'string') {
    // Primero se borra lo simulado y después se vuelve a la fecha real: si se recarga en el medio, no queda nada.
    if (to.query.fecha === 'hoy') await clearTestRows().catch(() => {})
    setSimulatedDate(to.query.fecha === 'hoy' ? null : to.query.fecha)
  }
  const { isLoggedIn, tripId, refreshTrips } = useSession()
  if (to.path === '/entrar' || to.path.startsWith('/oauth/')) return
  if (!isLoggedIn.value) {
    return navigateTo('/entrar')
  }
  // Una vez por apertura: por si la sumaron a otro viaje o la sacaron de uno.
  if (!tripsChecked && navigator.onLine) {
    tripsChecked = true
    void refreshTrips()
  }
  loadTripData(tripId.value)
  startSync(tripId.value)
})
