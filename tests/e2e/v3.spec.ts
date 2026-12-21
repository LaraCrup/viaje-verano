import { expect, test, type Browser, type Page } from '@playwright/test'

// Cuentas locales: {nombre}@test.local con esta contraseña, sumadas con add_to_trip.
const PASSWORD = process.env.TEST_PASSWORD ?? ''
const SHOTS = process.env.E2E_SHOTS

async function shot(page: Page, name: string, project: string) {
  if (!SHOTS) return
  await page.waitForTimeout(350) // que termine la transición
  await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true })
}

async function login(page: Page, who: string) {
  await page.goto('/entrar')
  await page.getByLabel('Mail').fill(`${who.toLowerCase()}@test.local`)
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('Tu balance')).toBeVisible({ timeout: 15_000 })
}

async function phone(browser: Browser, who: string) {
  const ctx = await browser.newContext({ ...test.info().project.use, baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3100' })
  const page = await ctx.newPage()
  await login(page, who)
  return page
}

test.skip(!PASSWORD, 'Falta TEST_PASSWORD')

test('sobres: se abre el del día, se contesta y todo aparece la última noche', async ({ page }, info) => {
  await login(page, 'Lara')
  await page.goto('/?fecha=2027-01-04')
  await expect(page.getByText('Tenés un sobre')).toBeVisible()
  await shot(page, '20-hoy', info.project.name)
  await page.getByText('Tenés un sobre').click()
  await shot(page, '21-sobre-cerrado', info.project.name)
  await page.getByRole('button', { name: 'Tocá para abrirlo' }).click()
  await expect(page.getByText('Si no lo contestás antes de la medianoche, se pierde.')).toBeVisible()
  await shot(page, '22-sobre-abierto', info.project.name)
  // El sobre que toca depende del reparto: se completa lo que pida.
  const puntaje = page.getByRole('button', { name: '8', exact: true })
  if (await puntaje.count()) await puntaje.click()
  const foto = page.locator('form input[type=file]')
  if (await foto.count()) {
    await foto.setInputFiles('public/pwa-192x192.png')
    await expect(page.getByRole('button', { name: 'Sacar esta foto' })).toBeVisible()
  }
  await page.getByLabel('Tu respuesta').fill('Perdernos en Malasaña')
  await page.getByRole('button', { name: 'Cerrar el sobre' }).click()
  await expect(page.getByText('Listo, cerrado')).toBeVisible()
  await expect(page.getByText('Perdernos en Malasaña')).toHaveCount(0)
  await page.goto('/sobres/final')
  await expect(page.getByText('Esto se abre la última noche')).toBeVisible()

  // Al otro día ya no se puede tocar, y sigue sin mostrarse
  await page.goto('/sobres?fecha=2027-01-05')
  await expect(page.getByText('Los tuyos hasta hoy')).toBeVisible()
  await expect(page.getByText('Perdernos en Malasaña')).toHaveCount(0)
  await shot(page, '23-sobres-historial', info.project.name)

  // La última noche, con un sobre de Ivi por día escrito solo en este navegador
  await page.goto('/?fecha=2027-01-14')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('viaje-2026')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('envelopes', 'readwrite')
      for (let i = 0; i < 25; i++) {
        const date = new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10)
        tx.objectStore('envelopes').put({
          id: crypto.randomUUID(), trip_id: '00000000-0000-4000-a000-000000000001', member_id: '00000000-0000-4000-a000-000000000104',
          date, card_id: i === 24 ? 82 : 1, kind: i === 24 ? 'fija' : 'dia', prompt: i === 24 ? 'Escribiles algo a las otras cinco.' : 'Lo mejor que te pasó hoy.',
          answer: 'Un camello con sueño.', score: null, photo_paths: [], opened_at: `${date}T18:00:00Z`, answered_at: `${date}T18:00:00Z`, deleted_at: null, __test: true,
        })
      }
      tx.oncomplete = () => (open.result.close(), resolve())
    }
  }))
  await page.goto('/sobres/final')
  await shot(page, '24-final-portada', info.project.name)
  await page.getByRole('button', { name: 'Empezar por el primer día' }).click()
  await shot(page, '25-final-dia', info.project.name)
  await page.getByRole('button', { name: 'Abrir los de este día' }).click()
  await shot(page, '26-final-abierto', info.project.name)
  let found = false
  for (let i = 0; i < 30; i++) {
    const abrir = page.getByRole('button', { name: 'Abrir los de este día' })
    if (await abrir.count()) await abrir.click()
    if (await page.getByText('Perdernos en Malasaña').count()) found = true
    await page.getByRole('button', { name: /Día siguiente|Lo último/ }).click()
    if (await page.getByText('Para leer en voz alta').count()) break
  }
  expect(found).toBe(true)
  await expect(page.getByText('Para leer en voz alta')).toBeVisible()
  await page.goto('/')
  await shot(page, '27-hoy-ultima-noche', info.project.name)

  // Al volver a la fecha real, lo simulado se borra solo
  await page.getByRole('link', { name: 'volver a hoy' }).click()
  await expect(page.getByText('Simulando')).toHaveCount(0)
  await page.goto('/sobres/final?fecha=2027-01-14')
  await expect(page.getByText('0 sobres', { exact: true })).toBeVisible()
})

test('ruleta: el resultado les aparece a las dos', async ({ page, browser }, info) => {
  await login(page, 'Lara')
  const otra = await phone(browser, 'Ivi')
  await page.goto('/ruleta')
  await shot(page, '30-ruleta', info.project.name)
  await page.getByRole('button', { name: 'Girar' }).click()
  for (const p of [page, otra]) await expect(p.getByRole('dialog', { name: 'Ruleta' })).toBeVisible({ timeout: 6000 })
  await shot(page, '31-ruleta-girando', info.project.name)
  await expect(otra.getByText('Lara giró la ruleta')).toBeVisible()
  const result = (p: Page) => p.getByRole('dialog').getByText(/^¡.*!$/)
  await expect(result(page)).toBeVisible({ timeout: 10_000 })
  await expect(result(otra)).toBeVisible({ timeout: 2000 })
  expect(await result(page).innerText()).toBe(await result(otra).innerText())
  await shot(page, '32-ruleta-resultado', info.project.name)
  await page.getByRole('button', { name: 'Listo' }).click()
  await expect(page.getByText('Lo que ya salió')).toBeVisible()
  await shot(page, '33-ruleta-historial', info.project.name)

  // En parejas: les llega a las dos y están las seis, de a dos
  await page.getByRole('button', { name: 'En parejas' }).click()
  await page.getByRole('button', { name: 'Girar' }).click()
  for (const p of [page, otra]) await expect(p.getByRole('dialog').getByText('Pareja 3')).toBeVisible({ timeout: 6000 })
  await expect(page.getByRole('button', { name: 'Listo' })).toBeVisible({ timeout: 10_000 })
  await shot(page, '34-ruleta-parejas', info.project.name)
  const parejas = (p: Page) => p.getByRole('dialog').locator('li').allInnerTexts()
  await expect.poll(() => parejas(otra)).toEqual(await parejas(page))
  await page.getByRole('button', { name: 'Listo' }).click()
  await otra.context().close()
})

test('make it meme: una partida entera entre tres', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  await login(page, 'Lara')
  const ivi = await phone(browser, 'Ivi')
  const juli = await phone(browser, 'Juli')
  const all = [page, ivi, juli]
  await page.goto('/juegos/meme')
  for (const n of ['Wile', 'Meli', 'Solcha']) await page.getByRole('button', { name: n }).click()
  await page.getByRole('button', { name: 'Armar la partida' }).click()
  for (const p of [ivi, juli]) {
    await expect(p.getByText('Hay un Make it Meme en juego')).toBeVisible({ timeout: 10_000 })
    await p.getByText('Hay un Make it Meme en juego').click()
  }
  for (let round = 1; round <= 3; round++) {
    for (const p of all) {
      await expect(p.getByText(`Ronda ${round} de 3`)).toBeVisible({ timeout: 15_000 })
      if (round === 1) await p.getByRole('button', { name: /^Pasar \(5\)/ }).click()
      await p.getByLabel('Texto 1', { exact: true }).fill('cuando dijeron falta poco')
      const second = p.getByLabel('Texto 2', { exact: true })
      if (await second.count()) await second.fill('hace dos horas')
      if (p === page && round === 1) await shot(p, '40-meme-escribir', info.project.name)
      await p.getByRole('button', { name: 'Mandar' }).click()
    }
    for (const p of all) {
      for (let i = 1; i <= 2; i++) {
        await expect(p.getByText(`Meme ${i} de 2`)).toBeVisible({ timeout: 15_000 })
        if (p === page && round === 1 && i === 1) await shot(p, '41-meme-votar', info.project.name)
        await p.getByRole('button', { name: i === 1 ? 'Me gustó' : 'Normal', exact: true }).click()
      }
    }
    await expect(page.getByText('Van así')).toBeVisible({ timeout: 15_000 })
    if (round === 1) await shot(page, '42-meme-ronda', info.project.name)
    await page.getByRole('button', { name: round < 3 ? 'Siguiente ronda' : 'Terminar la partida' }).click()
  }
  for (const p of all) await expect(p.getByText(/^Ganó /)).toBeVisible({ timeout: 15_000 })
  await page.goto('/juegos?fecha=2027-01-14')
  await expect(page.getByText('Los mejores memes del viaje')).toBeVisible()
  await shot(page, '43-juegos-final', info.project.name)
  await ivi.context().close()
  await juli.context().close()
})

test('juegos sin señal: impostor, heads up y mímica', async ({ page, context }, info) => {
  test.setTimeout(180_000)
  await login(page, 'Lara')
  await page.goto('/juegos?fecha=2027-01-04')
  await shot(page, '50-juegos', info.project.name)
  // La app guardada en el celular alcanza para todo lo que sigue
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForTimeout(1500)
  await context.setOffline(true)
  await page.goto('/juegos/impostor')
  await page.getByRole('button', { name: 'Repartir' }).click()
  const impostoras: number[] = []
  for (let i = 0; i < 5; i++) {
    const box = (await page.getByRole('button', { name: /Mantené apretado/ }).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await expect(page.getByText(/La palabra es|Sos la impostora/)).toBeVisible()
    if (await page.getByText('Sos la impostora').count()) impostoras.push(i)
    if (i === 0) await shot(page, '51-impostor-ver', info.project.name)
    await page.mouse.up()
    await expect(page.getByText(/La palabra es|Sos la impostora/)).toHaveCount(0)
    await page.getByRole('button', { name: /^Listo/ }).click()
  }
  expect(impostoras).toHaveLength(1)
  await page.getByRole('button', { name: 'Ya votamos' }).click()
  await shot(page, '52-impostor-era', info.project.name)
  await page.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(page.getByText('La descubrieron')).toBeVisible()

  await page.goto('/juegos/headsup')
  await shot(page, '53-headsup', info.project.name)
  await page.getByRole('button', { name: 'Empezar' }).click()
  await page.getByRole('button', { name: 'Estoy lista' }).click()
  await expect(page.getByRole('button', { name: 'Acertó' })).toBeVisible({ timeout: 6000 })
  await shot(page, '54-headsup-jugando', info.project.name)
  await page.getByRole('button', { name: 'Acertó' }).click()
  await page.waitForTimeout(800)
  // Inclinar: a la frente, hacia adelante (acierta), a la frente, hacia atrás (pasa)
  for (const beta of [90, 170, 90, 10, 90]) {
    await page.evaluate(b => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: 0 })), beta)
    await page.waitForTimeout(800)
  }
  await expect(page.getByText('sacó')).toBeVisible({ timeout: 70_000 })
  await expect(page.locator('section').getByText('2', { exact: true })).toBeVisible()
  await expect(page.locator('section li.line-through')).toHaveCount(1)
  await shot(page, '55-headsup-turno', info.project.name)

  // Cada turno se mezcla de nuevo y no repite lo que ya se vio (cortando el turno en la primera palabra)
  await page.getByRole('button', { name: 'Siguiente' }).click()
  const seen = new Set<string>()
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Estoy lista' }).click()
    await expect(page.getByRole('button', { name: 'Acertó' })).toBeVisible({ timeout: 6000 })
    seen.add(await page.locator('p[aria-live=polite]').innerText())
    await page.getByRole('button', { name: 'Cortar el turno' }).click()
  }
  expect(seen.size).toBe(4)

  await page.goto('/juegos/mimica')
  await page.getByRole('button', { name: /Películas/ }).click()
  await page.getByRole('button', { name: 'Empezar' }).click()
  await page.getByRole('button', { name: 'Estoy lista' }).click()
  await page.getByRole('button', { name: 'Acertaron' }).click({ timeout: 6000 })
  await shot(page, '56-mimica', info.project.name)
})

test('qué comer, wishlist privada y quién trae qué', async ({ page, browser }, info) => {
  await login(page, 'Lara')
  await page.goto('/planes')
  await page.getByRole('tab', { name: 'Qué comer' }).click()
  await page.getByRole('radio', { name: /Roma/ }).click()
  await expect(page.getByText('Carbonara', { exact: true })).toBeVisible()
  await shot(page, '60-comidas', info.project.name)
  const plato = `Plato ${Date.now()}`
  await page.getByRole('button', { name: 'Sumar una comida' }).click()
  await page.getByLabel('¿Qué es?').fill(plato)
  await page.getByLabel(/^Lugar/).fill('Trastevere')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await page.getByRole('button', { name: `${plato}: sin probar` }).click()
  await expect(page.getByRole('button', { name: `${plato}: probada` })).toBeVisible()

  const deseo = `Botas ${Date.now()}`
  await page.goto('/wishlist')
  await page.getByRole('button', { name: 'Anotar algo' }).click()
  await page.getByLabel('¿Qué querés?').fill(deseo)
  await page.getByLabel(/Cuánto sale/).fill('80 €')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText(deseo)).toBeVisible()
  await shot(page, '61-wishlist', info.project.name)
  const ivi = await phone(browser, 'Ivi')
  await ivi.goto('/planes?tab=comer')
  await ivi.getByRole('radio', { name: /Roma/ }).click()
  await expect(ivi.getByText(plato)).toBeVisible({ timeout: 10_000 })
  await ivi.goto('/wishlist')
  await expect(ivi.getByText('Vacía por ahora')).toBeVisible()
  await expect(ivi.getByText(deseo)).toHaveCount(0)
  await ivi.context().close()

  await page.goto('/listas?l=grupo')
  const cosa = `Botiquín ${Date.now()}`
  await page.getByLabel('Nuevo ítem').fill(cosa)
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await expect(page.getByText(/que no lleva nadie/)).toBeVisible()
  await shot(page, '62-lista-huerfanas', info.project.name)
  await page.getByRole('button', { name: `Yo llevo ${cosa}` }).click()
  await expect(page.getByText('Quién trae qué')).toBeVisible()
  await shot(page, '63-quien-trae', info.project.name)
  await page.goto('/mas')
  await shot(page, '64-mas', info.project.name)
})

/** Un PDF mínimo pero válido. */
function pdf(name: string) {
  return {
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 24 Tf 40 200 Td (Poliza de viaje) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`),
  }
}

test('seguro: se suben varios PDF y otra los abre desde su celular', async ({ browser }, info) => {
  const id = Date.now()
  const a = `poliza-${id}.pdf`
  const b = `anexo-${id}.pdf`
  const c = `carnet-${id}.pdf`
  const ivi = await phone(browser, 'Ivi')
  await ivi.goto('/seguros')
  const input = ivi.locator('input[type=file]')
  await input.setInputFiles([pdf(a), pdf(b)]) // dos juntos
  await expect(ivi.getByText('2 archivos guardados')).toBeVisible()
  await input.setInputFiles(pdf(c)) // y otro después
  await expect(ivi.getByRole('button', { name: `Abrir ${c}` })).toBeVisible()
  await expect(ivi.getByText('Falta subir')).toHaveCount(0, { timeout: 15_000 })
  await shot(ivi, '50-seguro-propio', info.project.name)

  const meli = await phone(browser, 'Meli')
  await meli.getByRole('link', { name: 'Más', exact: true }).click()
  await meli.getByRole('link', { name: /Seguro/ }).click()
  for (const name of [a, b, c]) {
    await meli.getByRole('button', { name: `Abrir ${name}` }).click({ timeout: 15_000 })
    await expect(meli.getByRole('dialog', { name })).toBeVisible()
    const web = meli.getByRole('link', { name: 'Ver completo' })
    await expect(web).toBeVisible()
    const res = await meli.request.get((await web.getAttribute('href'))!)
    expect(res.headers()['content-type']).toBe('application/pdf')
    expect((await res.body()).length).toBe(pdf(name).buffer.length)
    if (name === a) await shot(meli, '51-seguro-abierto', info.project.name)
    // "Atrás" cierra el archivo y sigue en la misma pantalla
    if (name === a) await meli.goBack()
    else await meli.getByRole('button', { name: 'Cerrar' }).click()
    await expect(meli.getByRole('dialog')).toHaveCount(0)
    await expect(meli).toHaveURL(/\/seguros/)
  }

  // Sin señal, lo que ya se abrió se sigue abriendo
  await meli.context().setOffline(true)
  await meli.getByRole('button', { name: `Abrir ${b}` }).click()
  await expect(meli.getByRole('dialog', { name: b }).getByText('Sin señal')).toHaveCount(0)
  await expect(meli.getByRole('dialog').getByText(/Abrir o compartir|Descargar/)).toBeVisible()
  await meli.context().close()

  ivi.on('dialog', d => void d.accept())
  for (const name of [a, b, c]) {
    await ivi.getByRole('button', { name: `Sacar ${name}` }).click()
    await expect(ivi.getByRole('button', { name: `Sacar ${name}` })).toHaveCount(0)
  }
  await ivi.context().close()
})

test('seguro: un archivo que el celular ya no puede leer avisa y no traba a los demás', async ({ browser }, info) => {
  const id = Date.now()
  const roto = `roto-${id}.pdf`
  const sano = `sano-${id}.pdf`
  const ivi = await phone(browser, 'Ivi')
  await ivi.goto('/seguros')
  await ivi.route('**/storage/v1/object/trip-files/**', r => r.abort()) // sin señal para subir
  await ivi.locator('input[type=file]').setInputFiles(pdf(roto))
  await expect(ivi.getByText('Falta subir')).toBeVisible()
  // Como quedaron los de noviembre en el iPhone: la fila está, pero el contenido no
  await ivi.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('viaje-2026')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('files', 'readwrite')
      const files = tx.objectStore('files')
      files.getAll().onsuccess = ev => {
        for (const f of (ev.target as IDBRequest).result) if (f.pendingUpload) files.put({ ...f, blob: new File([], 'x.pdf', { type: f.mime }) })
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    }
  }))
  await ivi.unroute('**/storage/v1/object/trip-files/**')
  await ivi.reload()
  await expect(ivi.getByText('No llegó a subirse: sacalo y cargalo de nuevo')).toBeVisible({ timeout: 15_000 })
  await ivi.locator('input[type=file]').setInputFiles(pdf(sano))
  await expect(ivi.getByRole('button', { name: `Abrir ${sano}` })).toBeVisible()
  await expect(ivi.getByText('Falta subir')).toHaveCount(0, { timeout: 15_000 })
  await shot(ivi, '52-seguro-roto', info.project.name)
  ivi.on('dialog', d => void d.accept())
  for (const name of [roto, sano]) {
    await ivi.getByRole('button', { name: `Sacar ${name}` }).click()
    await expect(ivi.getByRole('button', { name: `Sacar ${name}` })).toHaveCount(0)
  }
  await ivi.context().close()
})
