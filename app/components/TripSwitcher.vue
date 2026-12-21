<script setup lang="ts">
// Con más de un viaje en la cuenta: elegir cuál se mira. Con uno solo no se muestra.
const { sessions, tripId, setActive } = useSession()

function pick(id: string) {
  if (id === tripId.value) return
  haptic('light')
  setActive(id)
  loadTripData(id)
  startSync(id)
}
</script>

<template>
  <div v-if="sessions.length > 1" class="flex flex-wrap gap-2" role="group" aria-label="Viaje">
    <button
      v-for="s in sessions"
      :key="s.tripId"
      type="button"
      class="chip shrink-0"
      :aria-pressed="s.tripId === tripId"
      @click="pick(s.tripId)"
    >
      {{ s.name }}
    </button>
  </div>
</template>
