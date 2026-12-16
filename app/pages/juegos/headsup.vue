<script setup lang="ts">
import { HEADSUP } from '#shared/games/words'
</script>

<template>
  <WordGame game="headsup" title="Heads Up" :decks="HEADSUP" how="Una tiene la palabra en la frente y las demás le dan pistas. Un minuto cada una. Anda sin señal." />
</template>
