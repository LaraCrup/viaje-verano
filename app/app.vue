<template>
  <NuxtPwaManifest />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ToastHost />
</template>

<script setup lang="ts">
// La paleta es la del viaje que se está mirando; sin sesión, la de siempre.
const { data } = useTripData()
const { isLoggedIn } = useSession()
watchEffect(() => {
  const root = document.documentElement
  root.dataset.theme = (isLoggedIn.value && data.trip?.theme) || 'rosa'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor('paper'))
})
</script>
