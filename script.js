// Fichiers locaux (à servir via un serveur HTTP, fetch ne marche pas en file://)
const CSV_URL = './owid-covid-data-light.csv'
const FLAGS_URL = './flag-emojis.json'

let flags = {}
let stats = []
let clickConfirmed = false

// ---------- Drapeaux ----------
const normalize = s => s
  .replaceAll('&', 'and')
  .replaceAll('’', "'")
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')

function buildFlags(list) {
  const map = {}
  for (const { name, emoji } of list) {
    if (name.includes('Hong Kong')) map['Hong Kong'] = emoji
    else if (name.includes('Macau')) map['Macao'] = emoji
    else map[normalize(name)] = emoji
  }
  return map
}

// ---------- CSV ----------
// Découpe une ligne CSV (gère les champs entre guillemets)
function parseLine(line) {
  if (!line.includes('"')) return line.split(',')
  const out = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ }
      else inQuotes = !inQuotes
    } else if (c === ',' && !inQuotes) {
      out.push(cur)
      cur = ''
    } else {
      cur += c
    }
  }
  out.push(cur)
  return out
}

// Lit le CSV en flux : on ne garde jamais le fichier entier en mémoire,
// seulement la dernière valeur utile de chaque pays.
// Colonnes utilisées : iso_code, location, date, population, total_cases, new_cases,
// total_deaths, new_deaths, people_fully_vaccinated, new_vaccinations
async function loadCSV(url, onProgress) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`)
  // Si le serveur compresse (gzip), Content-Length = taille compressée : on plafonne à 100 %
  const total = Number(res.headers.get('Content-Length')) || 0
  const reader = res.body.getReader()
  const decoder = new TextDecoder()

  const countries = {}
  let idx = null
  let rest = ''
  let loaded = 0

  const handleLine = raw => {
    const line = raw.replace(/\r$/, '')
    if (!line) return
    const cells = parseLine(line)
    if (!idx) {
      idx = {}
      cells.forEach((h, i) => { idx[h] = i })
      return
    }
    const num = name => {
      const v = cells[idx[name]]
      return v === undefined || v === '' ? null : +v
    }
    const iso = cells[idx.iso_code]
    if (iso === 'OWID_INT') return

    let c = countries[iso]
    if (!c) {
      c = countries[iso] = {
        country: cells[idx.location],
        population: 0,
        confirmed: 0,
        deaths: 0,
        newConfirmed: 0,
        newDeaths: 0,
        peopleVaccinated: 0,
        newVaccinations: 0,
        dateInfoVaccination: null
      }
    }
    const pop = num('population')
    if (pop) c.population = pop
    const tc = num('total_cases')
    if (tc !== null) c.confirmed = tc
    const td = num('total_deaths')
    if (td !== null) c.deaths = td
    c.newConfirmed = num('new_cases') ?? 0
    c.newDeaths = num('new_deaths') ?? 0
    const pv = num('people_fully_vaccinated')
    if (pv) {
      c.peopleVaccinated = pv
      c.newVaccinations = num('new_vaccinations') ?? 0
      c.dateInfoVaccination = cells[idx.date]
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    loaded += value.length
    rest += decoder.decode(value, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop() // dernière ligne potentiellement incomplète
    lines.forEach(handleLine)
    onProgress(loaded, total)
  }
  rest += decoder.decode()
  handleLine(rest)
  return countries
}

// ---------- Affichage ----------
// Les données sont chargées une seule fois (DOMContentLoaded) ; ici on ne fait que trier et afficher.
const fmt = new Intl.NumberFormat('fr-FR', { notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 1 }).format

function displayData({ type, target }) {
  try {
    const sort = target?.id || 'confirmed'
    if (type === 'click') clickConfirmed = !clickConfirmed

    const world = stats.find(s => s.country === 'World')
    const sorted = [...stats].sort((a, b) => clickConfirmed ? a[sort] - b[sort] : b[sort] - a[sort])

    const header = `<tr><th></th><th>Country</th><th><a href="#" id="confirmed">Confirmed</a></th><th><a href="#" id="deaths">Deaths</a></th><th><a href="#" id="lethality">Lethality</a></th><th><a href="#" id="peopleVaccinated">Vaccinated</a></th><th><a href="#" id="confirmedByPop">% Confirmed by pop</a></th><th><a href="#" id="vaccinatedByPop">% (2 dosis) Vaccinated by pop</a></th></tr>`
    const rows = sorted.map(v => `<tr><td>${v.flag}</td><td>${v.country}</td><td>${fmt(v.confirmed)}</td><td>${fmt(v.deaths)}</td><td>${v.lethality} %</td><td>${fmt(v.peopleVaccinated)}<br /><font color="green">${v.dateInfoVaccination ?? ''}</font></td><td>${v.confirmedByPop} %</td><td>${v.vaccinatedByPop} %</td></tr>`).join('')
    document.querySelector('table').innerHTML = header + rows

    const worldDeaths = world && world.population
      ? `<u>new => </u><font color="red">death by world pop ${(world.deaths / world.population * 100).toFixed(3)} %</font><br>`
      : ''
    document.querySelector('div').innerHTML = `<div>
    ${worldDeaths}
    <a href="https://en.wikipedia.org/wiki/COVID-19_pandemic_by_country_and_territory#Statistics" target="_blank">Wikipedia article</a></div>`

    setFilterListeners()
  } catch (e) {
    console.error(e)
    document.querySelector('table').innerHTML = `<span style="color:red">${e.message}</span>`
  }
}

const setFilterListeners = () => {
  [...document.querySelectorAll('a')].filter(v => v.id).forEach(v => {
    v.onclick = e => { e.preventDefault(); displayData(e) }
  })
}

// ---------- Démarrage ----------
document.addEventListener('DOMContentLoaded', async e => {
  const progress = document.querySelector('progress')
  const table = document.querySelector('table')
  const show = (txt, color = 'green') => {
    table.innerHTML = `<span style="font-size: 5vw; color:${color};">${txt}</span>`
  }
  try {
    show('Loading...')
    flags = buildFlags(await (await fetch(FLAGS_URL)).json())

    const countries = await loadCSV(CSV_URL, (loaded, total) => {
      if (!total) {
        progress.removeAttribute('value') // barre indéterminée
        return
      }
      const percent = Math.min(100, +((loaded / total) * 100).toFixed(1))
      progress.value = percent
      show(`${percent} %`)
    })

    stats = Object.values(countries).map(c => ({
      ...c,
      flag: flags[c.country] ?? '',
      lethality: c.confirmed ? +((c.deaths / c.confirmed) * 100).toFixed(2) : 0,
      confirmedByPop: c.population ? +((c.confirmed / c.population) * 100).toFixed(2) : 0,
      vaccinatedByPop: c.population ? +((c.peopleVaccinated / c.population) * 100).toFixed(2) : 0
    }))

    progress.style.display = 'none'
    displayData(e)
  } catch (err) {
    console.error(err)
    show(err.message, 'red')
  }
})
