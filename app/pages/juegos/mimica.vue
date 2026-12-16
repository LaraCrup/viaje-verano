<script setup lang="ts">
import { MIMICA } from '#shared/games/words'
</script>

<template>
  <WordGame game="mimica" title="Mímica" :decks="MIMICA" how="Una actúa sin hablar y las demás adivinan. Un minuto cada una. Anda sin señal." />
</template>
