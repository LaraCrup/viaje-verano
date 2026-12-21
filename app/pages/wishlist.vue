<script setup lang="ts">
// Lo que cada una se quiere comprar. Privada: la base no se la entrega a nadie más.
import type { WishlistItem } from '#shared/types/domain'

const { data, me, chapterById } = useTripData()
const scope = useScope()
const { show } = useToast()

// En el celular solo está la propia, de todos sus viajes.
const mine = computed(() => data.wishlist_items)
const todo = computed(() => mine.value.filter(w => !w.bought))
const bought = computed(() => mine.value.filter(w => w.bought))

async function toggle(w: WishlistItem) {
  haptic(w.bought ? 'light' : 'success')
  await saveRow('wishlist_items', { ...w, bought: !w.bought })
}

const sheet = ref(false)
const editing = ref<WishlistItem | null>(null)
const form = reactive({ text: '', price: '', url: '', note: '', chapter_id: null as string | null })
const urlOk = computed(() => !form.url.trim() || /^https?:\/\//i.test(form.url.trim()))

function openSheet(w: WishlistItem | null) {
  editing.value = w
  Object.assign(form, { text: w?.text ?? '', price: w?.price ?? '', url: w?.url ?? '', note: w?.note ?? '', chapter_id: w?.chapter_id ?? null })
  sheet.value = true
}
async function save() {
  if (!form.text.trim() || !urlOk.value || !me.value) return
  await saveRow('wishlist_items', {
    ...(editing.value ?? { bought: false }),
    member_id: editing.value?.member_id ?? me.value.id,
    text: form.text.trim(),
    price: form.price.trim() || null,
    url: form.url.trim() || null,
    note: form.note.trim() || null,
    chapter_id: form.chapter_id,
  })
  sheet.value = false
  show('Guardado ✓')
}
async function remove() {
  const w = editing.value
  if (!w) return
  sheet.value = false
  await deleteRow('wishlist_items', w)
  show('Borrado', 'info', { label: 'Deshacer', run: () => void restoreRow('wishlist_items', w) })
}
const meta = (w: WishlistItem) => [w.chapter_id ? chapterById.value.get(w.chapter_id)?.name : null, w.price].filter(Boolean).join(' · ')
</script>

<template>
  <div>
    <PageHeader title="Mi wishlist" back="/mas" sticker="heart" />
    <p class="mb-4 px-1 text-[14px] text-ink-soft">Lo que te querés comprar en el viaje. Solo la ves vos.</p>

    <template v-for="group in [{ title: '', items: todo }, { title: 'Ya te lo compraste', items: bought }]" :key="group.title">
      <h2 v-if="group.title && group.items.length" class="section-title">{{ group.title }}</h2>
      <ul v-if="group.items.length" class="card divide-y divide-dashed divide-line p-0">
        <li v-for="w in group.items" :key="w.id" class="flex items-center gap-2 py-2 pl-2 pr-3">
          <button type="button" class="tick" :aria-pressed="w.bought" :aria-label="`${w.text}: ${w.bought ? 'comprado' : 'sin comprar'}`" @click="toggle(w)">
            <Transition name="pop"><NavIcon v-if="w.bought" name="check" :size="20" /></Transition>
          </button>
          <button type="button" class="min-h-11 min-w-0 flex-1 text-left" :aria-label="`Editar ${w.text}`" @click="openSheet(w)">
            <span class="block text-[15px]" :class="w.bought ? 'text-ink-soft line-through decoration-ink-soft/50' : 'font-semibold'">{{ w.text }}</span>
            <span v-if="meta(w)" class="block text-[13px] text-ink-soft">{{ meta(w) }}</span>
            <span v-if="w.note" class="block text-[13px] text-ink-soft">{{ w.note }}</span>
          </button>
          <a v-if="w.url" :href="w.url" target="_blank" rel="noopener" class="link grid min-h-11 place-items-center px-1 text-[14px]">Ver</a>
        </li>
      </ul>
    </template>
    <EmptyState v-if="!mine.length" sticker="star" text="Vacía por ahora. Anotá lo que no te querés olvidar de buscar." />

    <button type="button" class="btn btn-primary btn-block mt-4" @click="openSheet(null)"><NavIcon name="plus" :size="20" /> Anotar algo</button>

    <BottomSheet v-model:open="sheet" :title="editing ? 'Editar' : 'Anotar algo'">
      <form class="space-y-4" @submit.prevent="save">
        <div>
          <label for="w-text" class="field-label">¿Qué querés?</label>
          <input id="w-text" v-model="form.text" class="input" maxlength="200" required>
        </div>
        <fieldset>
          <legend class="field-label">¿Dónde?</legend>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="chip" :aria-pressed="!form.chapter_id" @click="form.chapter_id = null">Donde sea</button>
            <button v-for="c in scope.chapters.value" :key="c.id" type="button" class="chip" :aria-pressed="form.chapter_id === c.id" @click="form.chapter_id = c.id">{{ c.name }}</button>
          </div>
        </fieldset>
        <div>
          <label for="w-price" class="field-label">Cuánto sale (opcional)</label>
          <input id="w-price" v-model="form.price" class="input" maxlength="60" placeholder="Unos 40 €">
        </div>
        <div>
          <label for="w-url" class="field-label">Link (opcional)</label>
          <input id="w-url" v-model="form.url" type="url" class="input" maxlength="600" placeholder="https://…">
          <p v-if="!urlOk" class="mt-1 text-[13px] text-bad">El link tiene que empezar con https://</p>
        </div>
        <div>
          <label for="w-note" class="field-label">Nota (talle, color…)</label>
          <textarea id="w-note" v-model="form.note" class="input" rows="2" maxlength="600" />
        </div>
        <button type="submit" class="btn btn-primary btn-block" :disabled="!form.text.trim() || !urlOk">Guardar</button>
        <button v-if="editing" type="button" class="btn btn-ghost btn-block text-bad" @click="remove">Borrar</button>
      </form>
    </BottomSheet>
  </div>
</template>
