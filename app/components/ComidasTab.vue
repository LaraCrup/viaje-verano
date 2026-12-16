<script setup lang="ts">
// Pestaña de Planes. Qué comer en cada ciudad: qué es cada cosa, dónde (o suelta) y la foto cuando se prueba.
import type { Food } from '#shared/types/domain'
import { storeFile } from '~/sync/files'

const { data, me, chapterForDate } = useTripData()
const scope = useScope()
const { tripId } = useSession()
const { today } = useNow()
const { show } = useToast()

// Solo las etapas que tienen comidas o son un destino (no "Ida").
const chapters = computed(() => scope.chapters.value.filter(c => {
  const country = data.places.find(p => p.id === c.place_id)?.country
  return (country && country !== 'AR') || scope.foods.value.some(f => f.chapter_id === c.id)
}))
const chosen = ref<string | null>(null)
const chapterId = computed(() => {
  const now = chapterForDate(today.value)?.id
  return chosen.value ?? (chapters.value.some(c => c.id === now) ? now! : chapters.value[0]?.id ?? null)
})
const list = computed(() => scope.foods.value.filter(f => f.chapter_id === chapterId.value))
const tried = computed(() => list.value.filter(f => f.tried))
const sorted = computed(() => [...list.value.filter(f => !f.tried), ...tried.value])

async function toggle(f: Food) {
  haptic(f.tried ? 'light' : 'success')
  await saveRow('foods', { ...f, tried: !f.tried })
}

const sheet = ref(false)
const editing = ref<Food | null>(null)
const form = reactive({ name: '', what: '', place_name: '', maps_url: '', photo_path: null as string | null })
const busy = ref(false)
const urlOk = computed(() => !form.maps_url.trim() || /^https?:\/\//i.test(form.maps_url.trim()))

function openSheet(f: Food | null) {
  editing.value = f
  Object.assign(form, { name: f?.name ?? '', what: f?.what ?? '', place_name: f?.place_name ?? '', maps_url: f?.maps_url ?? '', photo_path: f?.photo_path ?? null })
  sheet.value = true
}
async function onPhoto(ev: Event) {
  const input = ev.target as HTMLInputElement
  const f = input.files?.[0]
  if (!f) return
  busy.value = true
  try {
    form.photo_path = (await storeFile(tripId.value, 'comidas', f)).path
  } finally {
    busy.value = false
    input.value = ''
  }
}
async function save() {
  if (!form.name.trim() || !urlOk.value) return
  const base = editing.value ?? { chapter_id: chapterId.value, tried: false, added_by: me.value?.id ?? null, sort: 100 + list.value.length }
  await saveRow('foods', {
    ...base,
    name: form.name.trim(),
    what: form.what.trim() || null,
    place_name: form.place_name.trim() || null,
    maps_url: form.maps_url.trim() || null,
    photo_path: form.photo_path,
    // Si le pusieron foto, es que la probaron.
    tried: base.tried || (!!form.photo_path && form.photo_path !== editing.value?.photo_path),
  })
  sheet.value = false
  show('Guardado ✓')
}
async function remove() {
  const f = editing.value
  if (!f) return
  sheet.value = false
  await deleteRow('foods', f)
  show('Comida borrada', 'info', { label: 'Deshacer', run: () => void restoreRow('foods', f) })
}
const city = computed(() => data.chapters.find(c => c.id === chapterId.value)?.name ?? '')
const where = (f: Food) => f.maps_url || mapsUrl({ query: `${f.place_name} ${city.value}` })
</script>

<template>
  <div>
    <div class="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4" role="radiogroup" aria-label="Ciudad">
      <button v-for="c in chapters" :key="c.id" type="button" role="radio" class="chip shrink-0" :aria-checked="chapterId === c.id" @click="chosen = c.id">{{ c.emoji }} {{ c.name }}</button>
    </div>

    <p v-if="list.length" class="mb-3 px-1 text-[14px] text-ink-soft">Probaron <b class="text-ink">{{ tried.length }}</b> de {{ list.length }}.</p>

    <ul class="space-y-3">
      <li v-for="f in sorted" :key="f.id" class="card flex gap-2 p-3">
        <button type="button" class="tick" :aria-pressed="f.tried" :aria-label="`${f.name}: ${f.tried ? 'probada' : 'sin probar'}`" @click="toggle(f)">
          <Transition name="pop"><NavIcon v-if="f.tried" name="check" :size="20" /></Transition>
        </button>
        <div class="min-w-0 flex-1 pt-0.5">
          <button type="button" class="block w-full text-left" :aria-label="`Editar ${f.name}`" @click="openSheet(f)">
            <span class="block font-display text-[16px] font-extrabold leading-tight">{{ f.name }}</span>
            <span v-if="f.what" class="mt-1 block text-[14px] leading-snug text-ink-soft">{{ f.what }}</span>
          </button>
          <a v-if="f.place_name || f.maps_url" :href="where(f)" target="_blank" rel="noopener" class="link mt-1 inline-flex min-h-8 items-center gap-1 text-[14px]"><NavIcon name="pin" :size="15" /> {{ f.place_name || 'Ver en el mapa' }}</a>
        </div>
        <FileThumb v-if="f.photo_path" :path="f.photo_path" :name="f.name" :size="64" />
      </li>
    </ul>
    <EmptyState v-if="data.loaded && !list.length" sticker="pizza" text="Todavía no hay nada anotado para esta ciudad." />

    <button type="button" class="btn btn-primary btn-block mt-4" @click="openSheet(null)"><NavIcon name="plus" :size="20" /> Sumar una comida</button>

    <BottomSheet v-model:open="sheet" :title="editing ? 'Editar comida' : `Sumar en ${city}`">
      <form class="space-y-4" @submit.prevent="save">
        <div>
          <label for="f-name" class="field-label">¿Qué es?</label>
          <input id="f-name" v-model="form.name" class="input" maxlength="120" required>
        </div>
        <div>
          <label for="f-what" class="field-label">Contá qué tiene</label>
          <textarea id="f-what" v-model="form.what" class="input" rows="3" maxlength="600" />
        </div>
        <div>
          <label for="f-place" class="field-label">Lugar (vacío = en cualquier lado)</label>
          <input id="f-place" v-model="form.place_name" class="input" maxlength="160">
        </div>
        <div>
          <label for="f-maps" class="field-label">Link de Google Maps (opcional)</label>
          <input id="f-maps" v-model="form.maps_url" type="url" class="input" maxlength="600" placeholder="https://…">
          <p v-if="!urlOk" class="mt-1 text-[13px] text-bad">El link tiene que empezar con https://</p>
        </div>
        <div class="flex items-center gap-3">
          <FileThumb v-if="form.photo_path" :path="form.photo_path" :name="form.name" :size="72" />
          <label class="btn btn-secondary flex-1 cursor-pointer">
            {{ busy ? 'Guardando…' : form.photo_path ? 'Cambiar la foto' : 'Colgarle la foto' }}
            <input type="file" accept="image/*" class="sr-only" :disabled="busy" @change="onPhoto">
          </label>
        </div>
        <button type="submit" class="btn btn-primary btn-block" :disabled="!form.name.trim() || !urlOk || busy">Guardar</button>
        <button v-if="editing" type="button" class="btn btn-ghost btn-block text-bad" @click="remove">Borrar</button>
      </form>
    </BottomSheet>
  </div>
</template>
