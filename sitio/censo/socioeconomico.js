/* Observatorio Censal PR · Análisis socioeconómico
   Indicadores de la PRCS con margen de error y fiabilidad, áreas de pobreza por barrio,
   vivienda (Censo y permisos), evolución entre periodos de 5 años y redistribución territorial (Hoover).
   Todo se calcula en el navegador con los datos oficiales que ya publica el Observatorio
   (data/observations.json), de modo que se actualiza solo con cada edición nueva. */

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf0 = new Intl.NumberFormat('es-PR', {maximumFractionDigits:0});
const nf1 = new Intl.NumberFormat('es-PR', {maximumFractionDigits:1, minimumFractionDigits:1});
const nf2 = new Intl.NumberFormat('es-PR', {maximumFractionDigits:2, minimumFractionDigits:2});
const sg = (v, f = nf0) => (v > 0 ? '+' : v < 0 ? '−' : '') + f.format(Math.abs(v));
const fin = Number.isFinite;
const qs = new URL(import.meta.url).search;
const collator = new Intl.Collator('es-PR', {sensitivity:'base'});
const getJSON = async p => { const r = await fetch('./data/' + p + qs); if (!r.ok) throw Error(r.status + ' ' + p); return r.json(); };
const Z90 = 1.645;

let O = {}, GJ = null, GB = null, GEO = {}, EXT = null, S = null, AF = {};
let ACS = null; // edición más reciente de la PRCS de 5 años con todos los indicadores
const st = {sel:[], selLabel:'', ind:'pobreza', nivel:'muni', geo:'72', viv:'permisos', evInd:'pobreza', evPar:'', red:'densidad'};
const SEQ = ['#d5eee5', '#a5dccd', '#65c0aa', '#289d88', '#146857'];
const DIV = ['#8c510a', '#bf812d', '#dfc27d', '#c7eae5', '#5ab4ac', '#01665e'];
const PANES = ['indicadores', 'pobreza', 'vivienda', 'evolucion', 'redistribucion', 'metodo'];

/* ---------- Acceso a los datos ---------- */
function celda(ds, geo, id) {
  if (!ds) return null;
  const i = ds.variables.findIndex(v => v.id === id); if (i < 0) return null;
  const r = ds.rows[geo]?.[i]; if (!r || !fin(r[0])) return null;
  const muestral = ds.id.startsWith('acs');
  // En la PRCS, una cifra sin margen publicado es un total controlado: MOE = 0 (instrucciones de prueba estadística del Census Bureau).
  return {v:r[0], m:muestral ? (fin(r[1]) ? r[1] : 0) : null};
}
const suma = (ds, ids, id) => { let v = 0, m2 = 0, ok = false; for (const g of ids) { const c = celda(ds, g, id); if (!c) continue; ok = true; v += c.v; m2 += (c.m || 0) ** 2; } return ok ? {v, m:ds.id.startsWith('acs') ? Math.sqrt(m2) : null} : null; };
/* Proporción X/Y y su MOE (Census Bureau, ACS General Handbook, cap. 8). Si el radicando es negativo se usa la fórmula de razón;
   el Observatorio la usa también cuando es cero (p. ej., 100 % con X = Y), para no mostrar un margen nulo en universos pequeños. */
function prop(X, Y) {
  if (!X || !Y || !(Y.v > 0)) return null;
  const p = X.v / Y.v; let m = null;
  if (X.m != null && Y.m != null) { const r = X.m ** 2 - p * p * Y.m ** 2; m = Math.sqrt(r > 0 ? r : X.m ** 2 + p * p * Y.m ** 2) / Y.v * 100; }
  return {v:p * 100, m, n:X.v, d:Y.v};
}
const cv = x => x && x.m != null && x.v > 0 ? (x.m / Z90) / x.v * 100 : null;
const fiab = c => c == null ? '' : c <= 15 ? 'alta' : c <= 30 ? 'media' : 'baja';
const badge = c => c == null ? '<span class="se-cv">—</span>' : '<span class="se-cv ' + fiab(c) + '" title="Coeficiente de variación: ' + nf1.format(c) + ' %">' + fiab(c) + '</span>';
const nombre = g => g === '72' ? 'Puerto Rico' : g === 'SEL' ? 'Selección: ' + st.selLabel : GEO[g]?.name || g;
const muniDe = g => g.slice(0, 5);
const hayGrupo = () => st.sel.length >= 2;
const enSel = g => !st.sel.length || st.sel.includes(muniDe(g));

/* ---------- Indicadores de la PRCS ---------- */
/* n y d: una variable o una lista de [variable, signo]; las sumas y restas combinan el MOE como √Σ MOE² (Census Bureau). */
const IND = {
  pobreza:{grupo:'Pobreza e ingreso', label:'Tasa de pobreza', n:'below_poverty', d:'poverty_universe', unit:'%', tabla:'B17001', f:'Personas bajo el umbral de pobreza ÷ personas con condición de pobreza determinada × 100'},
  pobreza_extrema:{grupo:'Pobreza e ingreso', label:'Ingreso menor de la mitad del umbral de pobreza', n:'poverty_ratio_under_050', d:'poverty_ratio_universe', unit:'%', tabla:'C17002', f:'Personas con razón ingreso/pobreza < 0,50 ÷ personas con razón determinada × 100'},
  cerca_pobreza:{grupo:'Pobreza e ingreso', label:'Ingreso menor del doble del umbral de pobreza', n:[['poverty_ratio_universe', 1], ['poverty_ratio_200_plus', -1]], d:'poverty_ratio_universe', unit:'%', tabla:'C17002', f:'(Universo − personas con razón ≥ 2,00) ÷ universo × 100', nota:'Incluye a las personas bajo el umbral y a las que están cerca de él.'},
  ingreso:{grupo:'Pobreza e ingreso', label:'Mediana del ingreso del hogar', v:'household_income', unit:'USD', tabla:'B19013', f:'Publicada por el Census Bureau', mediana:true},
  percapita:{grupo:'Pobreza e ingreso', label:'Ingreso per cápita', v:'per_capita_income', unit:'USD', tabla:'B19301', f:'Publicado por el Census Bureau', mediana:true},
  gini:{grupo:'Pobreza e ingreso', label:'Índice de Gini (desigualdad del ingreso)', v:'gini', unit:'idx', tabla:'B19083', f:'Publicado por el Census Bureau: 0 = igualdad perfecta, 1 = desigualdad máxima', mediana:true},
  participacion:{grupo:'Trabajo', label:'Tasa de participación en la fuerza laboral', n:'lf_in', d:'lf_pop16', unit:'%', tabla:'B23025', f:'Población de 16+ en la fuerza laboral ÷ población de 16+ × 100'},
  empleo_pob:{grupo:'Trabajo', label:'Razón empleo-población', n:'civilian_employed', d:'lf_pop16', unit:'%', tabla:'B23025', f:'Personas civiles empleadas ÷ población de 16+ × 100'},
  desempleo:{grupo:'Trabajo', label:'Tasa de desempleo', n:'civilian_unemployed', d:'civilian_labor_force', unit:'%', tabla:'B23025', f:'Personas civiles desempleadas ÷ fuerza laboral civil × 100'},
  bachillerato:{grupo:'Educación', label:'Población de 25+ cuyo grado mayor es bachillerato', n:'bachelors', d:'education_universe', unit:'%', tabla:'B15003', f:'Personas de 25+ con bachillerato como grado mayor ÷ población de 25+ × 100', nota:'No incluye maestrías, doctorados ni grados profesionales, que la tabla publica por separado.'},
  carga_inq:{grupo:'Vivienda', label:'Inquilinos con carga de costo (30 %+ del ingreso)', n:['rent_30_34', 'rent_35_39', 'rent_40_49', 'rent_50_plus'], d:[['rent_burden_universe', 1], ['rent_not_computed', -1]], unit:'%', tabla:'B25070', f:'Viviendas alquiladas con alquiler bruto ≥ 30 % del ingreso ÷ (viviendas alquiladas − no calculadas) × 100', nota:'Definición de carga de costo de HUD.'},
  carga_inq_sev:{grupo:'Vivienda', label:'Inquilinos con carga severa (50 %+ del ingreso)', n:'rent_50_plus', d:[['rent_burden_universe', 1], ['rent_not_computed', -1]], unit:'%', tabla:'B25070', f:'Alquiler bruto ≥ 50 % del ingreso ÷ (viviendas alquiladas − no calculadas) × 100', nota:'Definición de carga severa de HUD.'},
  carga_duenos:{grupo:'Vivienda', label:'Dueños con carga de costo (30 %+ del ingreso)', n:['own_m_30_34', 'own_m_35_39', 'own_m_40_49', 'own_m_50_plus', 'own_nm_30_34', 'own_nm_35_39', 'own_nm_40_49', 'own_nm_50_plus'], d:[['own_mortgage', 1], ['own_m_not_computed', -1], ['own_no_mortgage', 1], ['own_nm_not_computed', -1]], unit:'%', tabla:'B25091', f:'Viviendas de dueños (con y sin hipoteca) con costos ≥ 30 % del ingreso ÷ viviendas de dueños con costo calculado × 100', nota:'Definición de carga de costo de HUD.'},
  hacinamiento:{grupo:'Vivienda', label:'Viviendas con hacinamiento (más de 1 persona por cuarto)', n:['crowd_own_101_150', 'crowd_own_151_200', 'crowd_own_201_plus', 'crowd_rent_101_150', 'crowd_rent_151_200', 'crowd_rent_201_plus'], d:'rooms_universe', unit:'%', tabla:'B25014', f:'Viviendas ocupadas con más de 1,00 ocupante por cuarto ÷ viviendas ocupadas × 100'},
  vacancia:{grupo:'Vivienda', label:'Tasa de vacancia', n:'vacant_housing', d:'housing', unit:'%', tabla:'B25002', f:'Viviendas vacantes ÷ unidades de vivienda × 100'},
  vac_otras:{grupo:'Vivienda', label:'Vacantes clasificadas como «otras vacantes»', n:'vac_other', d:'vacancy_universe', unit:'%', tabla:'B25004', f:'Otras vacantes ÷ viviendas vacantes × 100', nota:'Vacantes que no están en alquiler, venta ni uso estacional; suele usarse como indicio de abandono.'},
  vac_estacional:{grupo:'Vivienda', label:'Vacantes de uso estacional, recreativo u ocasional', n:'vac_seasonal', d:'vacancy_universe', unit:'%', tabla:'B25004', f:'Vacantes de uso estacional ÷ viviendas vacantes × 100'},
  inquilinos:{grupo:'Vivienda', label:'Viviendas ocupadas por inquilinos', n:'renter_occupied', d:'occupied_housing', unit:'%', tabla:'B25003', f:'Ocupadas por inquilinos ÷ viviendas ocupadas × 100'},
  alquiler:{grupo:'Vivienda', label:'Mediana de alquiler bruto mensual', v:'median_rent', unit:'USD', tabla:'B25064', f:'Publicada por el Census Bureau', mediana:true},
  solos65:{grupo:'Hogares', label:'Hogares de una persona de 65 años o más', n:'households_65_alone', d:'households_65_universe', unit:'%', tabla:'B11007', f:'Hogares unipersonales de 65+ ÷ total de hogares × 100'},
  internet:{grupo:'Conectividad y movilidad', label:'Hogares con suscripción a internet', n:'internet_households', d:'occupied_housing', unit:'%', tabla:'B28002 y B25002', f:'Hogares con suscripción a internet ÷ viviendas ocupadas × 100', nota:'En la encuesta, cada vivienda ocupada corresponde a un hogar.'},
  transporte:{grupo:'Conectividad y movilidad', label:'Trabajadores que usan transporte colectivo', n:'public_transport', d:'commute_universe', unit:'%', tabla:'B08301', f:'Trabajadores que usan transporte colectivo ÷ trabajadores de 16+ × 100'},
  casa:{grupo:'Conectividad y movilidad', label:'Trabajadores que trabajan desde su hogar', n:'work_from_home', d:'commute_universe', unit:'%', tabla:'B08301', f:'Trabajadores desde el hogar ÷ trabajadores de 16+ × 100'}
};
const terminos = x => (Array.isArray(x) ? x : [x]).map(t => Array.isArray(t) ? t : [t, 1]);
const varsDe = I => I.v ? [I.v] : terminos(I.n).concat(terminos(I.d)).map(t => t[0]);
const tiene = (ds, id) => ds.variables.some(v => v.id === id);
const disponible = (k, ds = ACS) => varsDe(IND[k]).every(id => tiene(ds, id));
let ACTIVOS = [];
/* Combinación lineal de variables en una geografía (o en la suma de varias). */
function combinar(ds, geos, spec) {
  let v = 0, m2 = 0;
  for (const [id, sg_] of terminos(spec)) {
    const c = geos.length === 1 ? celda(ds, geos[0], id) : suma(ds, geos, id);
    if (!c) return null;
    v += sg_ * c.v; m2 += (c.m || 0) ** 2;
  }
  return {v, m:ds.id.startsWith('acs') ? Math.sqrt(m2) : null};
}
const nf3 = new Intl.NumberFormat('es-PR', {maximumFractionDigits:3, minimumFractionDigits:3});
const fmtI = (k, v) => v == null || !fin(v) ? 'N/D' : IND[k].unit === 'USD' ? '$' + nf0.format(v) : IND[k].unit === 'idx' ? nf3.format(v) : nf1.format(v) + ' %';
const fmtM = (k, m) => m == null || !fin(m) ? '' : '±' + (IND[k].unit === 'USD' ? '$' + nf0.format(m) : IND[k].unit === 'idx' ? nf3.format(m) : nf1.format(m));
function indicador(k, geo, ds = ACS) {
  const I = IND[k];
  if (!disponible(k, ds)) return null;
  if (I.mediana) return geo === 'SEL' ? null : celda(ds, geo, I.v); // una mediana o un índice no se suman: N/D para grupos
  const geos = geo === 'SEL' ? st.sel : [geo];
  return prop(combinar(ds, geos, I.n), combinar(ds, geos, I.d));
}
/* Prueba de diferencia al 90 % (Census Bureau, Instructions for Stat Testing ACS). */
function prueba(a, b) {
  if (!a || !b || a.m == null || b.m == null) return {d:a && b ? b.v - a.v : null, z:null, sig:null};
  const se = Math.sqrt((a.m / Z90) ** 2 + (b.m / Z90) ** 2), d = b.v - a.v;
  return {d, m:se * Z90, z:se > 0 ? d / se : null, sig:se > 0 ? Math.abs(d / se) > Z90 : d !== 0};
}

/* ---------- Mapas ---------- */
const KX = 100 * Math.cos(18.2 * Math.PI / 180);
const rings = f => f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
function extension() {
  if (EXT) return EXT;
  let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
  for (const f of GJ.features) for (const ring of rings(f)) for (const [x, y] of ring) { l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); }
  return EXT = {W:(r - l) * KX, H:(t - b) * 100, l, t};
}
function trazos(gj) {
  if (gj._d) return gj._d;
  const {l, t} = extension();
  return gj._d = gj.features.filter(f => f.geometry).map(f => [f.properties.geoid, rings(f).map(rg => rg.map(([x, y], i) => (i ? 'L' : 'M') + ((x - l) * KX).toFixed(2) + ' ' + ((t - y) * 100).toFixed(2)).join('') + 'Z').join('')]);
}
const claseDe = (v, br) => { let i = 0; while (i < br.length && v > br[i]) i++; return i; };
function cuantiles(vals, k) { const s = vals.filter(fin).sort((a, b) => a - b); if (!s.length) return [0]; const o = []; for (let i = 1; i < k; i++) { const p = (s.length - 1) * i / k, lo = Math.floor(p); o.push(+(s[lo] + (s[Math.ceil(p)] - s[lo]) * (p - lo)).toPrecision(4)); } return [...new Set(o)]; }
/* fill(g) devuelve el color; con barrios se dibujan los límites municipales encima. */
function mapa({gj, fill, tip, aria, barrios}) {
  const E = extension(), sel = st.sel;
  const caja = sel.length && S ? S.cajaSeleccion(GJ, sel, E) : null;
  const vb = caja || {x:-4, y:-4, w:E.W + 8, h:E.H + 8};
  const fs = vb.w * 0.034, bot = fs * 3.2;
  const sc = S ? S.escala(vb.w) : {km:20, len:20 / (111.32 * Math.cos(18.2 * Math.PI / 180)) * KX};
  const sx = vb.x + vb.w - sc.len - fs * .3, sy = vb.y + vb.h + fs * 1.2;
  let g = '';
  for (const [id, d] of trazos(gj)) {
    const dentro = enSel(id);
    if (!dentro && !caja) continue;
    if (!dentro) { g += '<path d="' + d + '" class="ctx" fill="#eef1f0"/>'; continue; }
    g += '<path d="' + d + '" fill="' + fill(id) + '" data-geo="' + id + '" fill-rule="evenodd"><title>' + esc(tip(id)) + '</title></path>';
  }
  const borde = barrios ? '<g class="se-borde">' + trazos(GJ).filter(([id]) => enSel(id) || caja).map(([, d]) => '<path d="' + d + '"/>').join('') + '</g>' : '';
  return '<svg class="cmp-map" viewBox="' + vb.x.toFixed(2) + ' ' + vb.y.toFixed(2) + ' ' + vb.w.toFixed(2) + ' ' + (vb.h + bot).toFixed(2) + '" role="img" aria-label="' + esc(aria) + '"><g class="geo' + (barrios ? ' fino' : '') + '">' + g + '</g>' + borde +
    '<rect x="' + vb.x.toFixed(2) + '" y="' + (vb.y + vb.h).toFixed(2) + '" width="' + vb.w.toFixed(2) + '" height="' + bot.toFixed(2) + '" fill="#ffffff"/><g class="sb"><path d="M' + sx.toFixed(2) + ' ' + sy.toFixed(2) + 'H' + (sx + sc.len).toFixed(2) + 'M' + sx.toFixed(2) + ' ' + (sy - fs * .3).toFixed(2) + 'V' + (sy + fs * .3).toFixed(2) + 'M' + (sx + sc.len).toFixed(2) + ' ' + (sy - fs * .3).toFixed(2) + 'V' + (sy + fs * .3).toFixed(2) + '" stroke="#425f62" stroke-width="' + (fs * .14).toFixed(2) + '" fill="none"/><text x="' + (sx + sc.len / 2).toFixed(2) + '" y="' + (sy + fs * 1.25).toFixed(2) + '" text-anchor="middle" style="font-size:' + (fs * .72).toFixed(2) + 'px">' + sc.km + ' km</text></g></svg>';
}
function leyenda(title, br, colors, fmt) {
  const items = colors.slice(0, br.length + 1).map((c, i) => [c, i === 0 ? 'hasta ' + fmt(br[0]) : i === br.length ? 'más de ' + fmt(br[br.length - 1]) : fmt(br[i - 1]) + ' a ' + fmt(br[i])]);
  return '<div class="lg"><strong>' + esc(title) + '</strong>' + items.map(([c, t]) => '<span><b class="swatch" style="background:' + c + '"></b>' + esc(t) + '</span>').join('') + '<span><b class="swatch" style="background:#eeeeee"></b>sin dato</span></div>';
}
const leyendaCat = (title, items) => '<div class="lg"><strong>' + esc(title) + '</strong>' + items.map(([c, t]) => '<span><b class="swatch" style="background:' + c + '"></b>' + esc(t) + '</span>').join('') + '</div>';

const munis = () => Object.values(GEO).filter(x => x.type === 'municipio' && (!st.sel.length || st.sel.includes(x.geoid))).sort((a, b) => collator.compare(a.name, b.name));
const todosMunis = () => Object.values(GEO).filter(x => x.type === 'municipio').sort((a, b) => collator.compare(a.name, b.name));
const barriosDe = ds => Object.keys(ds.rows).filter(g => g.length === 10 && enSel(g));
const tabla = (head, rows, tall = true) => '<div class="table-scroll' + (tall ? ' tall' : '') + '"><table class="cmp"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const kpis = list => list.map(([a, b]) => '<div><strong>' + esc(a) + '</strong><small>' + esc(b) + '</small></div>').join('');
const fila = (cls, g, cells) => '<tr' + (cls ? ' class="' + cls + '"' : '') + ' data-geo="' + g + '">' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>';
const btnGeo = (g, txt) => '<button type="button" class="linkish' + (g === 'SEL' ? ' grp' : '') + '" data-geo="' + g + '">' + esc(txt) + '</button>';

/* ---------- 1. Indicadores ---------- */
function renderIndicadores() {
  const k = st.ind, I = IND[k], barrio = st.nivel === 'barrio';
  const geos = barrio ? barriosDe(ACS) : munis().map(m => m.geoid);
  const vals = new Map(geos.map(g => [g, indicador(k, g)]));
  const br = cuantiles([...vals.values()].map(x => x?.v), 5);
  const fmt = x => I.unit === 'USD' ? '$' + nf0.format(x) : I.unit === 'idx' ? nf3.format(x) : nf1.format(x) + ' %';
  const fill = g => { const x = vals.get(g); return x && fin(x.v) ? SEQ[claseDe(x.v, br)] : '#eeeeee'; };
  const tip = g => nombre(g) + (barrio ? ' (' + GEO[muniDe(g)]?.name + ')' : '') + ': ' + (vals.get(g) ? fmtI(k, vals.get(g).v) + ' ' + fmtM(k, vals.get(g).m) : 'sin dato');
  $('se-ind-map').innerHTML = mapa({gj:barrio ? GB : GJ, fill, tip, aria:I.label, barrios:barrio});
  $('se-ind-legend').innerHTML = leyenda(I.label + ', ' + ACS.period + (I.unit === 'USD' ? ' (dólares de ' + ACS.year + ')' : ''), br, SEQ, fmt) +
    '<p class="map-source">Cortes por quintiles de ' + (barrio ? 'los barrios mostrados' : 'los municipios mostrados') + '. ' + esc(I.f) + '. Tabla ' + esc(I.tabla) + '. ' + (I.nota ? esc(I.nota) : '') + (barrio ? ' En los barrios, los márgenes de error suelen ser amplios: revisa la columna de fiabilidad antes de comparar.' : '') + '</p>';
  const list = geos.map(g => ({g, x:vals.get(g)})).sort((a, b) => (b.x?.v ?? -Infinity) - (a.x?.v ?? -Infinity));
  const pr = indicador(k, '72');
  const cols = ['Geografía'].concat(barrio ? ['Municipio'] : [], ['Valor', 'MOE (90 %)', 'CV', 'Fiabilidad'], I.mediana ? [] : ['Numerador', 'Denominador'], ['Diferencia con PR']);
  const r = (cls, g, x, muni) => {
    const t = g === '72' ? null : prueba(pr, x);
    return fila(cls, g, [btnGeo(g, nombre(g))].concat(barrio ? [esc(muni ?? '')] : [], [fmtI(k, x?.v), fmtM(k, x?.m), x && cv(x) != null ? nf1.format(cv(x)) + ' %' : '—', badge(cv(x))], I.mediana ? [] : [x ? nf0.format(x.n) : 'N/D', x ? nf0.format(x.d) : 'N/D'],
      [t && t.d != null ? sg(t.d, I.unit === 'USD' ? nf0 : I.unit === 'idx' ? nf3 : nf1) + (t.sig == null ? '' : t.sig ? ' <span class="se-sig">significativa</span>' : ' <small>no significativa</small>') : '—']));
  };
  const top = [r('pr', '72', pr)];
  if (hayGrupo()) top.push(r('selrow', 'SEL', indicador(k, 'SEL')));
  $('se-ind-table').innerHTML = tabla(cols, top.concat(list.map(({g, x}) => r(g === st.geo ? 'sel' : '', g, x, barrio ? GEO[muniDe(g)]?.name : null)))) +
    (I.mediana && hayGrupo() ? '<p class="map-source">Las medianas y el ingreso per cápita no se pueden sumar entre municipios; para la selección se indica N/D en lugar de estimarlos.</p>' : '');
  renderPerfil();
}
function renderPerfil() {
  const g = st.geo, pr = g !== '72';
  const rows = ACTIVOS.map(k => { const x = indicador(k, g), p = indicador(k, '72'), t = pr ? prueba(p, x) : null;
    return '<tr><td>' + esc(IND[k].label) + '</td><td>' + fmtI(k, x?.v) + ' <small>' + fmtM(k, x?.m) + '</small></td><td>' + badge(cv(x)) + '</td>' + (pr ? '<td>' + fmtI(k, p?.v) + '</td><td>' + (t?.sig == null ? '—' : t.sig ? (t.d > 0 ? '▲ mayor' : '▼ menor') : '≈ igual') + '</td>' : '') + '</tr>'; });
  $('se-perfil').innerHTML = '<h4>' + esc(nombre(g)) + (g.length === 10 ? ' <small>(' + esc(GEO[muniDe(g)]?.name) + ')</small>' : '') + '</h4>' +
    tabla(['Indicador', 'Valor ± MOE', 'Fiabilidad'].concat(pr ? ['Puerto Rico', 'Frente a PR'] : []), rows, false) +
    '<p class="map-source">PRCS de 5 años ' + esc(ACS.period) + '. «Frente a PR»: diferencia estadísticamente significativa al 90 % (prueba Z del Census Bureau); «≈ igual» indica que la diferencia no es significativa. Pulsa una geografía en el mapa o en la tabla para ver su perfil.</p>';
}

/* ---------- 2. Áreas de pobreza ---------- */
const CAT = [['#d5eee5', 'menos de 20 %'], ['#dfc27d', '20 % a 39,9 % (área de pobreza)'], ['#8c510a', '40 % o más (pobreza extrema)']];
const catDe = p => p >= 40 ? 2 : p >= 20 ? 1 : 0;
function pobrezaBarrios() {
  return Object.keys(ACS.rows).filter(g => g.length === 10).map(g => {
    const x = indicador('pobreza', g); if (!x || !(x.d > 0)) return null;
    const umbral = x.v >= 30 ? 40 : 20; // se prueba contra el umbral más cercano
    const se = x.m != null ? x.m / Z90 : null, z = se ? (x.v - umbral) / se : null;
    return {g, m:muniDe(g), x, c:catDe(x.v), umbral, sig:z == null ? null : Math.abs(z) > Z90, cv:cv(x)};
  }).filter(Boolean);
}
function resumenPobreza(lista, ids) {
  const sub = lista.filter(b => ids.includes(b.m));
  const u = sub.reduce((a, b) => a + b.x.d, 0), a20 = sub.filter(b => b.c >= 1).reduce((a, b) => a + b.x.d, 0), a40 = sub.filter(b => b.c === 2).reduce((a, b) => a + b.x.d, 0);
  return {u, a20, a40, n:sub.length, n20:sub.filter(b => b.c >= 1).length, n40:sub.filter(b => b.c === 2).length, nsig:sub.filter(b => b.c >= 1 && b.sig).length};
}
function renderPobreza() {
  const L = pobrezaBarrios(), map = new Map(L.map(b => [b.g, b]));
  const ids = st.sel.length ? st.sel : todosMunis().map(m => m.geoid);
  const R = resumenPobreza(L, ids), pct = (a, b) => b ? 100 * a / b : null;
  $('se-pob-kpis').innerHTML = kpis([
    [nf1.format(pct(R.a20, R.u)) + ' %', 'de la población vive en barrios con 20 % o más de pobreza'],
    [nf1.format(pct(R.a40, R.u)) + ' %', 'vive en barrios con 40 % o más (pobreza extrema)'],
    [nf0.format(R.n20) + ' de ' + nf0.format(R.n), 'barrios son áreas de pobreza'],
    [nf0.format(R.n40), 'barrios con pobreza extrema'],
    [nf0.format(R.nsig) + ' de ' + nf0.format(R.n20), 'áreas de pobreza con clasificación estadísticamente firme']
  ]);
  const tpr = indicador('pobreza', '72');
  $('se-pob-nota').innerHTML = tpr.v >= 20 ? 'La tasa de pobreza de Puerto Rico (' + nf1.format(tpr.v) + ' %) supera por sí sola el umbral de 20 %, de modo que casi todos los barrios califican como área de pobreza. Para distinguir dentro de la isla, el umbral más útil es el de <b>40 %</b> (pobreza extrema), que es el que ordena la tabla municipal.' : '';
  $('se-pob-map').innerHTML = mapa({gj:GB, barrios:true, aria:'Barrios según su tasa de pobreza',
    fill:g => map.has(g) ? CAT[map.get(g).c][0] : '#eeeeee',
    tip:g => nombre(g) + ' (' + GEO[muniDe(g)]?.name + '): ' + (map.has(g) ? nf1.format(map.get(g).x.v) + ' % ±' + nf1.format(map.get(g).x.m) : 'sin dato')});
  $('se-pob-legend').innerHTML = leyendaCat('Tasa de pobreza por barrio, ' + ACS.period, CAT.concat([['#eeeeee', 'sin dato']]));
  const mrows = (st.sel.length ? munis() : todosMunis()).map(m => ({g:m.geoid, n:m.name, r:resumenPobreza(L, [m.geoid]), t:indicador('pobreza', m.geoid)})).sort((a, b) => pct(b.r.a40, b.r.u) - pct(a.r.a40, a.r.u) || pct(b.r.a20, b.r.u) - pct(a.r.a20, a.r.u));
  const rr = (cls, g, n, r, t) => fila(cls, g, [g === 'SEL' ? '<strong>' + esc(n) + '</strong>' : esc(n), fmtI('pobreza', t?.v) + ' <small>' + fmtM('pobreza', t?.m) + '</small>', nf0.format(r.u), nf0.format(r.a20) + ' <small>(' + nf1.format(pct(r.a20, r.u) ?? 0) + ' %)</small>', nf0.format(r.a40) + ' <small>(' + nf1.format(pct(r.a40, r.u) ?? 0) + ' %)</small>', nf0.format(r.n20) + ' / ' + nf0.format(r.n)]);
  const allIds = todosMunis().map(m => m.geoid);
  $('se-pob-table').innerHTML = tabla(['Municipio', 'Tasa de pobreza municipal', 'Población (universo de pobreza)', 'En barrios con 20 %+', 'En barrios con 40 %+', 'Barrios con 20 %+ / con dato'],
    [rr('pr', '72', 'Puerto Rico', resumenPobreza(L, allIds), indicador('pobreza', '72'))].concat(hayGrupo() ? [rr('selrow', 'SEL', nombre('SEL'), R, indicador('pobreza', 'SEL'))] : [], mrows.map(x => rr('', x.g, x.n, x.r, x.t))));
  const brows = L.filter(b => enSel(b.g)).sort((a, b) => b.x.v - a.x.v).map(b => fila('', b.g, [esc(nombre(b.g)), esc(GEO[b.m]?.name), nf1.format(b.x.v) + ' % <small>±' + nf1.format(b.x.m) + '</small>', nf0.format(b.x.d), esc(CAT[b.c][1]), badge(b.cv), b.c === 0 && b.x.v < 15 ? '—' : b.sig == null ? '—' : b.sig ? 'Sí, frente a ' + b.umbral + ' %' : '<small>No: no se distingue de ' + b.umbral + ' %</small>']));
  $('se-pob-barrios').innerHTML = tabla(['Barrio', 'Municipio', 'Tasa ± MOE', 'Población', 'Categoría', 'Fiabilidad', '¿Clasificación firme?'], brows);
}

/* ---------- 3. Vivienda ---------- */
const VIV = {
  permisos:{label:'Viviendas autorizadas por año por cada 1,000 viviendas existentes', fmt:x => nf1.format(x)},
  multi:{label:'Viviendas autorizadas en edificios de 5 unidades o más (%)', fmt:x => nf1.format(x) + ' %'},
  viv_cambio:{label:'Cambio en viviendas, Censo 2010–2020 (%)', fmt:x => sg(x, nf1) + ' %', div:true},
  hog_cambio:{label:'Cambio en viviendas ocupadas (hogares), Censo 2010–2020 (%)', fmt:x => sg(x, nf1) + ' %', div:true},
  pob_cambio:{label:'Cambio en población, Censo 2010–2020 (%)', fmt:x => sg(x, nf1) + ' %', div:true},
  vac2020:{label:'Tasa de vacancia, Censo 2020 (%)', fmt:x => nf1.format(x) + ' %'},
  vac_pp:{label:'Cambio en la vacancia, Censo 2010–2020 (puntos porcentuales)', fmt:x => sg(x, nf1) + ' p. p.', div:true}
};
const bpsAnios = () => Object.keys(O).filter(k => k.startsWith('bps-')).map(k => +k.slice(4)).sort();
function vivienda(ids) {
  const d10 = O['dec-2010'], d20 = O['dec-2020'], yrs = bpsAnios();
  const S_ = (ds, id) => ids.reduce((a, g) => a + (celda(ds, g, id)?.v ?? NaN), 0);
  const v10 = S_(d10, 'housing'), v20 = S_(d20, 'housing'), o10 = S_(d10, 'occupied_housing'), o20 = S_(d20, 'occupied_housing'), p10 = S_(d10, 'population'), p20 = S_(d20, 'population'), x10 = S_(d10, 'vacant_housing'), x20 = S_(d20, 'vacant_housing');
  let u = 0, u5 = 0; for (const y of yrs) { u += S_(O['bps-' + y], 'bps_units'); u5 += S_(O['bps-' + y], 'bps_units_large_multi'); }
  const pc = (a, b) => 100 * (b - a) / a;
  return {v10, v20, o10, o20, p10, p20, u, u5, yrs,
    permisos:1000 * u / yrs.length / v20, multi:u ? 100 * u5 / u : null, viv_cambio:pc(v10, v20), hog_cambio:pc(o10, o20), pob_cambio:pc(p10, p20), vac2020:100 * x20 / v20, vac_pp:100 * x20 / v20 - 100 * x10 / v10};
}
function renderVivienda() {
  const k = st.viv, V = VIV[k], ms = munis();
  const vals = new Map(todosMunis().map(m => [m.geoid, vivienda([m.geoid])]));
  const br = cuantiles(ms.map(m => vals.get(m.geoid)[k]), V.div ? 6 : 5), cols = V.div ? DIV : SEQ;
  $('se-viv-map').innerHTML = mapa({gj:GJ, aria:V.label, fill:g => fin(vals.get(g)?.[k]) ? cols[claseDe(vals.get(g)[k], br)] : '#eeeeee', tip:g => nombre(g) + ': ' + (fin(vals.get(g)?.[k]) ? V.fmt(vals.get(g)[k]) : 'sin dato')});
  const yrs = bpsAnios();
  $('se-viv-legend').innerHTML = leyenda(V.label, br, cols, V.fmt) + '<p class="map-source">Cortes por cuantiles de los municipios mostrados. Permisos: Building Permits Survey, ' + yrs[0] + '–' + yrs.at(-1) + ' (' + yrs.length + ' años), divididos entre las viviendas del Censo 2020. Cambios y vacancia: recuentos completos del Censo 2010 y 2020, sin margen de error.</p>';
  const r = (cls, g, n, x) => fila(cls, g, [g === 'SEL' || g === '72' ? '<strong>' + esc(n) + '</strong>' : esc(n), nf0.format(x.v20), VIV.viv_cambio.fmt(x.viv_cambio), VIV.hog_cambio.fmt(x.hog_cambio), VIV.pob_cambio.fmt(x.pob_cambio), VIV.vac2020.fmt(x.vac2020), VIV.vac_pp.fmt(x.vac_pp), nf0.format(x.u), VIV.permisos.fmt(x.permisos), x.multi == null ? '—' : VIV.multi.fmt(x.multi)]);
  const list = ms.map(m => ({g:m.geoid, n:m.name, x:vals.get(m.geoid)})).sort((a, b) => (b.x[k] ?? -Infinity) - (a.x[k] ?? -Infinity));
  $('se-viv-table').innerHTML = tabla(['Municipio', 'Viviendas 2020', 'Δ viviendas 2010–20', 'Δ hogares 2010–20', 'Δ población 2010–20', 'Vacancia 2020', 'Δ vacancia (p. p.)', 'Unidades autorizadas ' + yrs[0] + '–' + yrs.at(-1), 'Autorizadas/año por 1,000', 'En edificios de 5+'],
    [r('pr', '72', 'Puerto Rico', vivienda(todosMunis().map(m => m.geoid)))].concat(hayGrupo() ? [r('selrow', 'SEL', nombre('SEL'), vivienda(st.sel))] : [], list.map(x => r(x.g === st.geo ? 'sel' : '', x.g, x.n, x.x))));
}

/* ---------- 4. Evolución entre periodos de 5 años que no se solapan ---------- */
const acs5 = () => Object.keys(O).filter(k => /^acs5-\d{4}$/.test(k) && O[k].variables.some(v => v.id === 'below_poverty')).map(k => +k.slice(5)).sort();
function pares() {
  const ys = acs5(), L = ys.at(-1), out = [];
  for (const [a, b] of [[L - 5, L], [L - 10, L - 5], [L - 10, L], [L - 15, L - 10], [L - 15, L]]) if (ys.includes(a) && ys.includes(b)) out.push(a + '-' + b);
  return out;
}
const per = y => O['acs5-' + y].period;
function renderEvolucion() {
  const [a, b] = st.evPar.split('-').map(Number), A = O['acs5-' + a], B = O['acs5-' + b], k = st.evInd, I = IND[k];
  const res = g => { const x = indicador(k, g, A), y = indicador(k, g, B); return {x, y, t:prueba(x, y)}; };
  const vals = new Map(todosMunis().map(m => [m.geoid, res(m.geoid)]));
  const color = t => t.sig == null ? '#eeeeee' : !t.sig ? '#e4e9e8' : t.d > 0 ? '#bf812d' : '#35978f';
  $('se-ev-map').innerHTML = mapa({gj:GJ, aria:'Cambio significativo en ' + I.label, fill:g => color(vals.get(g).t), tip:g => { const v = vals.get(g); return nombre(g) + ': ' + fmtI(k, v.x?.v) + ' → ' + fmtI(k, v.y?.v) + ' (' + (v.t.d == null ? 's/d' : sg(v.t.d, nf1) + ' p. p., ' + (v.t.sig ? 'significativo' : 'no significativo')) + ')'; }});
  $('se-ev-legend').innerHTML = leyendaCat(I.label + ': ' + per(a) + ' frente a ' + per(b), [['#bf812d', 'aumento significativo'], ['#35978f', 'disminución significativa'], ['#e4e9e8', 'sin cambio significativo'], ['#eeeeee', 'sin dato']]);
  const ms = munis().map(m => ({g:m.geoid, n:m.name, ...vals.get(m.geoid)}));
  const up = ms.filter(x => x.t.sig && x.t.d > 0).length, dn = ms.filter(x => x.t.sig && x.t.d < 0).length, pr = res('72');
  $('se-ev-kpis').innerHTML = kpis([[fmtI(k, pr.x?.v) + ' → ' + fmtI(k, pr.y?.v), 'Puerto Rico, ' + per(a) + ' → ' + per(b)], [sg(pr.t.d, nf1) + ' p. p.', pr.t.sig ? 'cambio significativo en Puerto Rico' : 'cambio no significativo en Puerto Rico'], [nf0.format(up), 'municipios con aumento significativo'], [nf0.format(dn), 'municipios con disminución significativa'], [nf0.format(ms.length - up - dn), 'municipios sin cambio significativo']]);
  const r = (cls, g, n, v) => fila(cls, g, [g === 'SEL' || g === '72' ? '<strong>' + esc(n) + '</strong>' : esc(n), fmtI(k, v.x?.v) + ' <small>' + fmtM(k, v.x?.m) + '</small>', fmtI(k, v.y?.v) + ' <small>' + fmtM(k, v.y?.m) + '</small>', v.t.d == null ? '—' : sg(v.t.d, nf1), v.t.m == null ? '—' : '±' + nf1.format(v.t.m), v.t.z == null ? '—' : nf2.format(v.t.z), v.t.sig == null ? '—' : v.t.sig ? '<span class="se-sig">Sí</span>' : 'No']);
  ms.sort((p, q) => (q.t.d ?? -Infinity) - (p.t.d ?? -Infinity));
  $('se-ev-table').innerHTML = tabla(['Municipio', per(a), per(b), 'Diferencia (p. p.)', 'MOE de la diferencia', 'Z', '¿Significativa al 90 %?'],
    [r('pr', '72', 'Puerto Rico', pr)].concat(hayGrupo() ? [r('selrow', 'SEL', nombre('SEL'), res('SEL'))] : [], ms.map(x => r('', x.g, x.n, x))));
}

/* ---------- 5. Redistribución territorial ---------- */
/* Unidades armonizadas: Canóvanas (1970) se integra a Loíza y Florida (1971) a Barceloneta para comparar desde 1960. */
const UNIR = {'72029':'72087', '72054':'72017'};
const unidad = g => UNIR[g] || g;
function serieMunicipal() {
  const años = [1960, 1970, 1980, 1990, 2000, 2010, 2020].filter(y => O['dec-' + y]);
  const pepY = Object.keys(O).filter(k => /^pep-\d{4}-\d{4}$/.test(k)).map(k => k.split('-')).sort((a, b) => b[1] - a[1] || b[2] - a[2])[0];
  const cols = años.map(y => [String(y), O['dec-' + y], 'Censo ' + y]);
  if (pepY) cols.push([pepY[2], O[pepY.join('-')], 'PEP V' + pepY[1] + ' (' + pepY[2] + ')']);
  const U = {};
  for (const m of todosMunis()) { const u = unidad(m.geoid); (U[u] ||= {g:u, miembros:[], land:0, pob:{}}).miembros.push(m.geoid); U[u].land += m.land_m2; }
  for (const [y, ds] of cols) for (const u of Object.values(U)) { let s = 0, ok = true; for (const g of u.miembros) { const c = celda(ds, g, 'population'); if (c) s += c.v; else if (+y >= 1980) ok = false; } u.pob[y] = ok ? s : null; }
  return {U:Object.values(U), cols};
}
function hoover(U, y1, y2) { // redistribución: ½ Σ |p_i,t2 − p_i,t1| × 100
  const T1 = U.reduce((a, u) => a + u.pob[y1], 0), T2 = U.reduce((a, u) => a + u.pob[y2], 0);
  return 50 * U.reduce((a, u) => a + Math.abs(u.pob[y2] / T2 - u.pob[y1] / T1), 0);
}
function concentracion(U, y) { // concentración: ½ Σ |p_i − a_i| × 100
  const T = U.reduce((a, u) => a + u.pob[y], 0), A = U.reduce((a, u) => a + u.land, 0);
  return 50 * U.reduce((a, u) => a + Math.abs(u.pob[y] / T - u.land / A), 0);
}
function hooverInterno() {
  const d10 = O['dec-2010'], d20 = O['dec-2020'], out = [];
  for (const m of todosMunis()) {
    const bs = Object.keys(d20.rows).filter(g => g.length === 10 && muniDe(g) === m.geoid && d10.rows[g] && GEO[g]?.type !== 'subdivisión acuática');
    const p10 = bs.map(g => celda(d10, g, 'population')?.v ?? 0), p20 = bs.map(g => celda(d20, g, 'population')?.v ?? 0);
    const t10 = p10.reduce((a, b) => a + b, 0), t20 = p20.reduce((a, b) => a + b, 0); if (!t10 || !t20) continue;
    const H = 50 * bs.reduce((a, g, i) => a + Math.abs(p20[i] / t20 - p10[i] / t10), 0);
    const ip = bs.findIndex(g => GEO[g]?.type === 'barrio-pueblo');
    const crec = bs.map((g, i) => [g, p20[i] - p10[i]]).sort((a, b) => b[1] - a[1]);
    out.push({g:m.geoid, n:m.name, H, nb:bs.length, bp10:ip >= 0 ? 100 * p10[ip] / t10 : null, bp20:ip >= 0 ? 100 * p20[ip] / t20 : null, gana:crec[0], pierde:crec.at(-1)});
  }
  return out;
}
function renderRedistribucion() {
  const {U, cols} = serieMunicipal(), ys = cols.map(c => c[0]);
  const conc = ys.map(y => [y, concentracion(U, y)]), red = ys.slice(1).map((y, i) => [ys[i], y, hoover(U, ys[i], y)]);
  $('se-red-kpis').innerHTML = kpis([[nf1.format(conc.at(-1)[1]), 'índice de concentración ' + ys.at(-1) + ' (0 = población repartida como el territorio)'], [sg(conc.at(-1)[1] - conc[0][1], nf1), 'cambio en la concentración desde ' + ys[0]], [nf2.format(red.at(-2)?.[2] ?? NaN), 'redistribución entre municipios ' + (red.at(-2)?.[0] ?? '') + '–' + (red.at(-2)?.[1] ?? '')], [nf2.format(red.at(-1)[2]), 'redistribución ' + red.at(-1)[0] + '–' + red.at(-1)[1]]]);
  // gráfica: concentración (línea) y redistribución por periodo (barras)
  const W = 640, H = 240, L = 46, R = 46, T = 14, B = 28, n = ys.length;
  const X = i => L + i * (W - L - R) / (n - 1);
  const cmax = Math.max(...conc.map(c => c[1])) * 1.1, rmax = Math.max(...red.map(r => r[2])) * 1.25;
  const Yc = v => T + (1 - v / cmax) * (H - T - B), Yr = v => T + (1 - v / rmax) * (H - T - B);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = cmax * k / 4; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Yc(v) + '" y2="' + Yc(v) + '" class="gl"/><text x="' + (L - 6) + '" y="' + (Yc(v) + 3) + '" text-anchor="end">' + nf0.format(v) + '</text><text x="' + (W - R + 6) + '" y="' + (Yr(rmax * k / 4) + 3) + '">' + nf1.format(rmax * k / 4) + '</text>'; }
  red.forEach(([a, b, h], i) => { const x0 = (X(i) + X(i + 1)) / 2 - 14; g += '<rect x="' + x0 + '" y="' + Yr(h) + '" width="28" height="' + (Yr(0) - Yr(h)) + '" fill="#5ab4ac" fill-opacity=".55" rx="2"><title>Redistribución ' + a + '–' + b + ': ' + nf2.format(h) + '</title></rect>'; });
  g += '<polyline points="' + conc.map((c, i) => X(i) + ',' + Yc(c[1])).join(' ') + '" fill="none" stroke="#173239" stroke-width="2"/>' + conc.map((c, i) => '<circle cx="' + X(i) + '" cy="' + Yc(c[1]) + '" r="3.5" fill="#173239"><title>Concentración ' + c[0] + ': ' + nf1.format(c[1]) + '</title></circle><text x="' + X(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + c[0] + '</text>').join('');
  $('se-red-chart').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dm-svg" role="img" aria-label="Índices de Hoover de concentración y redistribución">' + g + '</svg><div class="lg"><span><b class="swatch" style="background:#173239;border-radius:50%"></b>Índice de concentración (eje izquierdo)</span><span><b class="swatch" style="background:#5ab4ac"></b>Redistribución entre fechas (eje derecho)</span></div>';
  // mapa: densidad o cambio de participación
  const last = ys.at(-1), M = st.red;
  const val = u => M === 'densidad' ? u.pob[last] / (u.land / 1e6) : M === 'part2010' ? 100 * (u.pob[last] / U.reduce((a, x) => a + x.pob[last], 0) - u.pob['2010'] / U.reduce((a, x) => a + x.pob['2010'], 0)) : 100 * (u.pob[last] / U.reduce((a, x) => a + x.pob[last], 0) - u.pob['1960'] / U.reduce((a, x) => a + x.pob['1960'], 0));
  const vm = new Map(); for (const u of U) for (const g of u.miembros) vm.set(g, val(u));
  const div = M !== 'densidad', br = cuantiles(U.filter(u => u.miembros.some(enSel)).map(val), div ? 6 : 5), colsC = div ? DIV : SEQ;
  const fmt = x => M === 'densidad' ? nf0.format(x) + ' hab./km²' : sg(x, nf2) + ' p. p.';
  const lab = {densidad:'Densidad de población ' + last + ' (habitantes por km² de tierra)', part2010:'Cambio en la participación en la población de PR, 2010–' + last + ' (puntos porcentuales)', part1960:'Cambio en la participación en la población de PR, 1960–' + last + ' (puntos porcentuales)'}[M];
  $('se-red-map').innerHTML = mapa({gj:GJ, aria:lab, fill:g => fin(vm.get(g)) ? colsC[claseDe(vm.get(g), br)] : '#eeeeee', tip:g => nombre(g) + (UNIR[g] ? ' (con ' + GEO[UNIR[g]].name + ')' : Object.values(UNIR).includes(g) ? ' (incluye ' + Object.keys(UNIR).filter(k => UNIR[k] === g).map(k => GEO[k].name).join(', ') + ')' : '') + ': ' + fmt(vm.get(g))});
  $('se-red-legend').innerHTML = leyenda(lab, br, colsC, fmt) + '<p class="map-source">Superficie de tierra: archivos cartográficos del Census Bureau. ' + (M === 'densidad' ? '' : 'Canóvanas y Loíza, y Florida y Barceloneta, se muestran unidos porque no existían por separado en 1960.') + '</p>';
  const tot = y => U.reduce((a, u) => a + u.pob[y], 0);
  const us = U.filter(u => u.miembros.some(g => !st.sel.length || st.sel.includes(g))).sort((a, b) => b.pob[last] - a.pob[last]);
  $('se-red-table').innerHTML = tabla(['Unidad municipal'].concat(cols.map(c => esc(c[2])), ['% de PR ' + ys[0], '% de PR 2010', '% de PR ' + last, 'Δ 2010–' + last + ' (p. p.)', 'Densidad ' + last]),
    us.map(u => fila('', u.g, [esc(u.miembros.map(g => GEO[g].name).join(' + '))].concat(ys.map(y => u.pob[y] == null ? 'N/D' : nf0.format(u.pob[y])), [nf2.format(100 * u.pob[ys[0]] / tot(ys[0])), nf2.format(100 * u.pob['2010'] / tot('2010')), nf2.format(100 * u.pob[last] / tot(last)), sg(100 * (u.pob[last] / tot(last) - u.pob['2010'] / tot('2010')), nf2), nf0.format(u.pob[last] / (u.land / 1e6))]))));
  const HI = hooverInterno().filter(x => !st.sel.length || st.sel.includes(x.g)).sort((a, b) => b.H - a.H);
  $('se-red-int').innerHTML = tabla(['Municipio', 'Redistribución entre barrios 2010–2020', 'Barrios comparados', 'Peso del barrio-pueblo 2010', 'Peso del barrio-pueblo 2020', 'Barrio que más ganó', 'Barrio que más perdió'],
    HI.map(x => fila('', x.g, [esc(x.n), nf2.format(x.H), nf0.format(x.nb), x.bp10 == null ? '—' : nf1.format(x.bp10) + ' %', x.bp20 == null ? '—' : nf1.format(x.bp20) + ' %', esc(GEO[x.gana[0]]?.name) + ' <small>(' + sg(x.gana[1]) + ')</small>', esc(GEO[x.pierde[0]]?.name) + ' <small>(' + sg(x.pierde[1]) + ')</small>'])));
}

/* ---------- 6. Fórmulas, fuentes y pendientes ---------- */
const FORMULAS = [
  ['Proporción y su margen de error', 'p = X / Y;  MOE(p) = √[MOE(X)² − p²·MOE(Y)²] / Y   (si el radicando es negativo —o cero, criterio del Observatorio—: √[MOE(X)² + p²·MOE(Y)²] / Y)', 'U.S. Census Bureau, ACS General Handbook (2018), cap. 8'],
  ['Suma de estimados (selección de municipios)', 'MOE(ΣXᵢ) = √Σ MOE(Xᵢ)²', 'U.S. Census Bureau, ACS General Handbook (2018), cap. 8'],
  ['Coeficiente de variación', 'CV = [MOE / 1,645] / estimado × 100.  Fiabilidad: alta ≤ 15 %, media 15–30 %, baja > 30 %', 'Fórmula: Census Bureau (error estándar = MOE / 1,645). Umbrales: criterio del Observatorio'],
  ['Prueba de diferencia al 90 %', 'Z = (X₂ − X₁) / √(SE₁² + SE₂²);  significativa si |Z| > 1,645', 'U.S. Census Bureau, Instructions for Stat Testing ACS (2025)'],
  ['Comparación entre periodos', 'Solo periodos de 5 años que no se solapan (p. ej., 2015–2019 frente a 2020–2024)', 'U.S. Census Bureau, Comparing ACS Data'],
  ['Áreas de pobreza', 'Área de pobreza: tasa ≥ 20 %; pobreza extrema: tasa ≥ 40 %. % de población = Σ universo de los barrios clasificados / universo total × 100', 'Bishaw (2011), ACS-17; Bishaw (2014), ACS-27. El Census Bureau usa sectores censales; aquí se aplica a barrios'],
  ['Clasificación firme de un barrio', 'Z = (p − umbral) / (MOE / 1,645); firme si |Z| > 1,645 frente al umbral más cercano (20 % o 40 %)', 'Criterio del Observatorio con la prueba Z del Census Bureau'],
  ['Permisos por 1,000 viviendas', 'Unidades autorizadas (suma de los años) / número de años / viviendas del Censo 2020 × 1,000', 'U.S. Census Bureau, Building Permits Survey; Censo 2020'],
  ['Cambio porcentual y vacancia', 'Δ% = (X₂₀₂₀ − X₂₀₁₀) / X₂₀₁₀ × 100;  vacancia = vacantes / viviendas × 100', 'Recuentos del Censo decenal'],
  ['Índice de redistribución de Hoover', 'H = ½ Σ |pᵢ,t₂ − pᵢ,t₁| × 100, con pᵢ = proporción de la población en la unidad i', 'Hoover (1941); Plane y Rogerson (1994)'],
  ['Índice de concentración de Hoover', 'HC = ½ Σ |pᵢ − aᵢ| × 100, con aᵢ = proporción de la superficie de tierra', 'Hoover (1941); Plane y Rogerson (1994)'],
  ['Densidad', 'Población / superficie de tierra (km²)', 'Superficie: Census Bureau, archivos cartográficos']
];
/* [título, descripción, fuente, indicador que lo activa (null = requiere desarrollo adicional)] */
const PENDIENTES = [
  ['Carga del costo de vivienda', '30 % o más del ingreso (carga) y 50 % o más (carga severa), para inquilinos y dueños.', 'B25070 y B25091 · definición de HUD', 'carga_inq'],
  ['Hacinamiento', 'Más de 1 persona por cuarto.', 'B25014', 'hacinamiento'],
  ['Tipos de vacancia', 'Vacantes de uso estacional y «otras vacantes» como indicio de abandono.', 'B25004', 'vac_otras'],
  ['Participación laboral y razón empleo-población', 'Con la población de 16 años o más.', 'B23025', 'participacion'],
  ['Desigualdad del ingreso', 'Índice de Gini publicado con su margen de error.', 'B19083', 'gini'],
  ['Pobreza extrema y cercanía a la pobreza', 'Razón ingreso/pobreza menor de 0,50 y menor de 2,00.', 'C17002', 'pobreza_extrema'],
  ['Hogares de una persona de 65+', 'Dato clave para servicios y vivienda adaptada.', 'B11007', 'solos65'],
  ['Pobreza de menores y de 65+', 'Requiere las líneas por edad de la tabla de pobreza.', 'B17001 (detalle por edad)', null],
  ['Cociente de localización y shift-share', 'CL = (eᵢ/e) / (Eᵢ/E) con empleo por sector.', 'County Business Patterns por NAICS (BLS, fórmula del CL)', null],
  ['Flujos migratorios entre municipios', 'Matriz origen–destino e índice de eficacia migratoria; la serie llega a 2016–2020.', 'ACS Migration Flows', null],
  ['Índice compuesto de vulnerabilidad', 'Método de rangos percentiles del SVI de CDC/ATSDR, contrastado con las Estimaciones de Resiliencia Comunitaria.', 'CDC/ATSDR SVI 2022 (base de Puerto Rico)', null]
];
const REFS = [
  ['U.S. Census Bureau (2018). <i>Understanding and Using American Community Survey Data</i>, cap. 8: Calculating Measures of Error for Derived Estimates.', 'https://www.census.gov/content/dam/Census/library/publications/2018/acs/acs_general_handbook_2018_ch08.pdf'],
  ['U.S. Census Bureau (2025). <i>Instructions for Applying Statistical Testing to ACS Data</i>.', 'https://www2.census.gov/programs-surveys/acs/tech_docs/statistical_testing/2025_Instructions_for_Stat_Testing_ACS.pdf'],
  ['U.S. Census Bureau. <i>Comparing ACS Data</i>.', 'https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data.html'],
  ['Bishaw, A. (2011). <i>Areas With Concentrated Poverty: 2006–2010</i> (ACSBR/10-17). U.S. Census Bureau.', 'https://www.census.gov/library/publications/2011/acs/acsbr10-17.html'],
  ['Bishaw, A. (2014). <i>Changes in Areas With Concentrated Poverty: 2000 to 2010</i> (ACS-27). U.S. Census Bureau.', 'https://census.gov/library/publications/2014/acs/acs-27.html'],
  ['U.S. Census Bureau. <i>Building Permits Survey: Methodology</i>.', 'https://www.census.gov/construction/bps/methodology.html'],
  ['Hoover, E. M. (1941). Interstate redistribution of population, 1850–1940. <i>The Journal of Economic History, 1</i>(2), 199–205.', ''],
  ['Plane, D. A. y Rogerson, P. A. (1994). <i>The Geographical Analysis of Population: With Applications to Planning and Business</i>. Wiley.', '']
];
function renderMetodo() {
  $('se-formulas').innerHTML = FORMULAS.map(([a, b, c]) => '<div class="formula"><h4>' + esc(a) + '</h4><code>' + esc(b) + '</code><small>' + esc(c) + '</small></div>').join('');
  const pend = PENDIENTES.filter(x => !x[3] || !disponible(x[3]));
  $('se-pend').innerHTML = pend.length ? pend.map(([a, b, c, k]) => '<div><h4>' + esc(a) + '</h4><p>' + esc(b) + '</p><small>' + esc(c) + (k ? ' · <b>configurado: aparecerá solo cuando la actualización diaria descargue la tabla</b>' : ' · requiere desarrollo adicional') + '</small></div>').join('') : '<p>Todos los análisis previstos están incorporados.</p>';
  $('se-defs').innerHTML = tabla(['Indicador', 'Fórmula', 'Tabla'], ACTIVOS.map(k => '<tr><td>' + esc(IND[k].label) + '</td><td>' + esc(IND[k].f) + (IND[k].nota ? ' <small>' + esc(IND[k].nota) + '</small>' : '') + '</td><td>' + esc(IND[k].tabla) + '</td></tr>'), false);
  const fuentes = [[ACS.title + ' ' + ACS.period, ACS.sourceUrl], [O['dec-2020'].title + ' 2020', O['dec-2020'].sourceUrl], [O['dec-2010'].title + ' 2010', O['dec-2010'].sourceUrl]].concat(bpsAnios().map(y => [O['bps-' + y].title + ' ' + y, O['bps-' + y].sourceUrl]));
  $('se-refs').innerHTML = REFS.map(([t, u]) => '<li>' + t + (u ? ' <a href="' + esc(u) + '" target="_blank" rel="noopener">Enlace ↗</a>' : '') + '</li>').join('') + fuentes.map(([t, u]) => '<li>Datos: ' + esc(t) + '. <a href="' + esc(u) + '" target="_blank" rel="noopener">Archivo oficial ↗</a></li>').join('');
}

/* ---------- Descarga en Excel ---------- */
async function descargar() {
  const {workbook} = await import('./xlsx.js' + qs);
  const n = v => v == null || !fin(v) ? '' : +v.toFixed(4);
  const ind = [['GEOID', 'Geografía', 'Municipio', 'Nivel'].concat(ACTIVOS.flatMap(k => [IND[k].label, 'MOE', 'CV (%)']))];
  const fila_ = g => [g, nombre(g), g.length === 10 ? GEO[muniDe(g)]?.name : '', g === '72' ? 'Puerto Rico' : g.length === 5 ? 'Municipio' : 'Barrio'].concat(ACTIVOS.flatMap(k => { const x = indicador(k, g); return [n(x?.v), n(x?.m), n(cv(x))]; }));
  ind.push(fila_('72')); for (const m of todosMunis()) ind.push(fila_(m.geoid)); for (const g of Object.keys(ACS.rows).filter(g => g.length === 10)) ind.push(fila_(g));
  const pob = [['GEOID', 'Barrio', 'Municipio', 'Tasa de pobreza (%)', 'MOE', 'Universo', 'Categoría', 'CV (%)', 'Clasificación firme', 'Umbral probado']].concat(pobrezaBarrios().map(b => [b.g, nombre(b.g), GEO[b.m]?.name, n(b.x.v), n(b.x.m), b.x.d, CAT[b.c][1], n(b.cv), b.sig == null ? '' : b.sig ? 'Sí' : 'No', b.umbral]));
  const viv = [['GEOID', 'Municipio', 'Viviendas 2010', 'Viviendas 2020', 'Hogares 2010', 'Hogares 2020', 'Población 2010', 'Población 2020', 'Unidades autorizadas', 'Años de permisos'].concat(Object.values(VIV).map(v => v.label))]
    .concat(todosMunis().map(m => { const x = vivienda([m.geoid]); return [m.geoid, m.name, x.v10, x.v20, x.o10, x.o20, x.p10, x.p20, x.u, x.yrs.join(', ')].concat(Object.keys(VIV).map(k => n(x[k]))); }));
  const ev = [['GEOID', 'Municipio', 'Indicador', 'Periodo 1', 'Valor 1', 'MOE 1', 'Periodo 2', 'Valor 2', 'MOE 2', 'Diferencia', 'MOE diferencia', 'Z', 'Significativa']];
  for (const p of pares()) { const [a, b] = p.split('-'); for (const k of ['pobreza', 'vacancia']) for (const g of ['72'].concat(todosMunis().map(m => m.geoid))) { const x = indicador(k, g, O['acs5-' + a]), y = indicador(k, g, O['acs5-' + b]), t = prueba(x, y); ev.push([g, nombre(g), IND[k].label, per(a), n(x?.v), n(x?.m), per(b), n(y?.v), n(y?.m), n(t.d), n(t.m), n(t.z), t.sig == null ? '' : t.sig ? 'Sí' : 'No']); } }
  const {U, cols} = serieMunicipal();
  const red = [['Unidad municipal', 'Superficie de tierra (km²)'].concat(cols.map(c => c[2]))].concat(U.map(u => [u.miembros.map(g => GEO[g].name).join(' + '), n(u.land / 1e6)].concat(cols.map(c => u.pob[c[0]] ?? ''))));
  const ys = cols.map(c => c[0]);
  const hv = [['Indicador', 'Desde', 'Hasta', 'Valor']].concat(ys.map(y => ['Concentración (Hoover)', y, y, n(concentracion(U, y))]), ys.slice(1).map((y, i) => ['Redistribución (Hoover)', ys[i], y, n(hoover(U, ys[i], y))]));
  const hi = [['GEOID', 'Municipio', 'Redistribución entre barrios 2010–2020', 'Barrios comparados', 'Peso barrio-pueblo 2010 (%)', 'Peso barrio-pueblo 2020 (%)']].concat(hooverInterno().map(x => [x.g, x.n, n(x.H), x.nb, n(x.bp10), n(x.bp20)]));
  const form = [['Análisis', 'Fórmula', 'Fuente']].concat(FORMULAS, ACTIVOS.map(k => [IND[k].label, IND[k].f, 'U.S. Census Bureau, tabla ' + IND[k].tabla]));
  const blob = workbook([['Indicadores PRCS', ind], ['Pobreza por barrio', pob], ['Vivienda', viv], ['Evolución', ev], ['Población armonizada', red], ['Índices de Hoover', hv], ['Hoover entre barrios', hi], ['Fórmulas', form]]);
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = 'Analisis_socioeconomico_PR_' + ACS.period.replace('–', '-') + '.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1500);
}

/* ---------- Estructura de la sección ---------- */
const optGrupos = () => [...new Set(ACTIVOS.map(k => IND[k].grupo))].map(g => '<optgroup label="' + esc(g) + '">' + ACTIVOS.filter(k => IND[k].grupo === g).map(k => '<option value="' + k + '"' + (k === st.ind ? ' selected' : '') + '>' + esc(IND[k].label) + '</option>').join('') + '</optgroup>').join('');
const opt = (o, v) => Object.entries(o).map(([k, x]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(typeof x === 'string' ? x : x.label) + '</option>').join('');
function esqueleto() {
  $('se-root').innerHTML =
    '<div class="cmp-tabs-main" role="tablist">' + [['indicadores', 'Indicadores y fiabilidad'], ['pobreza', 'Áreas de pobreza'], ['vivienda', 'Vivienda'], ['evolucion', 'Evolución 5 años'], ['redistribucion', 'Redistribución territorial'], ['metodo', 'Fórmulas y fuentes']].map(([k, t], i) => '<button type="button" class="btn ' + (i ? 'neutral' : 'accent') + '" data-se="' + k + '" role="tab" aria-selected="' + !i + '">' + t + '</button>').join('') + '</div>' +
    '<div class="panel dm-selbar"><div class="mp-field"><span>Municipios en tablas y mapas</span><div id="se-sel"></div></div><p class="map-source">Elige varios municipios o un Área Funcional. Con dos o más aparece una fila del grupo: los recuentos se suman, sus márgenes de error se combinan (√Σ MOE²) y las tasas se recalculan con esas sumas. Las medianas no se suman y se indican como N/D.</p></div>' +
    '<div id="se-pane-indicadores" class="cmp-pane"><div class="panel cmp-controls"><div class="cmp-row"><label class="grow">Indicador<select id="se-ind">' + optGrupos() + '</select></label><label>Nivel<select id="se-nivel"><option value="muni">Municipios</option><option value="barrio">Barrios</option></select></label></div></div>' +
      '<div class="dm-two"><article class="panel dm-card"><div id="se-ind-map"></div><div id="se-ind-legend" class="cmp-legend"></div></article><article class="panel dm-card"><div id="se-perfil"></div></article></div>' +
      '<article class="panel table-card"><div id="se-ind-table"></div><div class="source-line" id="se-ind-src"></div></article></div>' +
    '<div id="se-pane-pobreza" class="cmp-pane" hidden><p class="notice dm-note">El Census Bureau llama <b>área de pobreza</b> a la que tiene 20 % o más de su población bajo el umbral y <b>área de pobreza extrema</b> a la que tiene 40 % o más. Sus informes aplican el criterio a sectores censales; el Observatorio lo aplica a los <b>barrios</b>, la unidad de planificación local. Muchos barrios tienen márgenes de error amplios: la columna «¿Clasificación firme?» indica si la tasa es estadísticamente distinta del umbral.</p>' +
      '<div id="se-pob-kpis" class="dm-kpis"></div><p id="se-pob-nota" class="dm-val"></p><div class="dm-two"><article class="panel dm-card"><div id="se-pob-map"></div><div id="se-pob-legend" class="cmp-legend"></div></article><article class="panel table-card"><h3>Población en áreas de pobreza por municipio</h3><div id="se-pob-table"></div></article></div>' +
      '<article class="panel table-card"><h3>Barrios ordenados por tasa de pobreza</h3><div id="se-pob-barrios"></div><div class="source-line">Fuente: U.S. Census Bureau, Encuesta sobre la Comunidad de Puerto Rico de 5 años, tabla B17001. Universo: personas con condición de pobreza determinada.</div></article></div>' +
    '<div id="se-pane-vivienda" class="cmp-pane" hidden><div class="panel cmp-controls"><div class="cmp-row"><label class="grow">Medida del mapa<select id="se-viv">' + opt(VIV, st.viv) + '</select></label></div></div>' +
      '<article class="panel dm-card"><div class="dm-two"><div id="se-viv-map"></div><div id="se-viv-legend" class="cmp-legend"></div></div></article>' +
      '<article class="panel table-card"><div id="se-viv-table"></div><div class="source-line">Fuentes: U.S. Census Bureau, Censo 2010 y Censo 2020 (recuentos completos); Building Permits Survey (unidades autorizadas por los municipios). Un permiso autoriza la construcción; no confirma que la vivienda se haya terminado.</div></article></div>' +
    '<div id="se-pane-evolucion" class="cmp-pane" hidden><div class="panel cmp-controls"><div class="cmp-row"><label class="grow">Indicador<select id="se-ev-ind"><option value="pobreza">Tasa de pobreza</option><option value="vacancia">Tasa de vacancia</option></select></label><label>Periodos<select id="se-ev-par"></select></label></div></div>' +
      '<div id="se-ev-kpis" class="dm-kpis"></div><div class="dm-two"><article class="panel dm-card"><div id="se-ev-map"></div><div id="se-ev-legend" class="cmp-legend"></div></article><article class="panel table-card"><div id="se-ev-table"></div></article></div>' +
      '<p class="dm-val">El Census Bureau recomienda comparar solo periodos de 5 años que no se solapan. Un cambio es <b>significativo</b> cuando |Z| supera 1,645 (90 % de confianza). Los ingresos no se comparan aquí porque requieren ajustar por inflación.</p></div>' +
    '<div id="se-pane-redistribucion" class="cmp-pane" hidden><div id="se-red-kpis" class="dm-kpis"></div>' +
      '<div class="dm-two"><article class="panel dm-card"><h3>Concentración y redistribución de la población entre municipios</h3><div id="se-red-chart"></div><p class="dm-formula"><b>Concentración:</b> HC = ½ Σ |pᵢ − aᵢ| × 100 (población frente a superficie). <b>Redistribución:</b> H = ½ Σ |pᵢ,t₂ − pᵢ,t₁| × 100. Hoover (1941).</p></article>' +
      '<article class="panel dm-card"><div class="cmp-row"><label class="grow">Mapa<select id="se-red-sel"><option value="densidad">Densidad de población</option><option value="part2010">Cambio de participación desde 2010</option><option value="part1960">Cambio de participación desde 1960</option></select></label></div><div id="se-red-map"></div><div id="se-red-legend" class="cmp-legend"></div></article></div>' +
      '<article class="panel table-card"><h3>Población por unidad municipal armonizada</h3><div id="se-red-table"></div><div class="source-line">Fuentes: U.S. Census Bureau, censos decenales 1960–2020 y Population Estimates Program. Canóvanas se segregó de Loíza en 1970 y Florida de Barceloneta en 1971; para comparar desde 1960 se presentan unidos.</div></article>' +
      '<article class="panel table-card"><h3>Redistribución interna: población entre los barrios de cada municipio, Censo 2010–2020</h3><div id="se-red-int"></div><div class="source-line">H interno = ½ Σ |p<sub>b,2020</sub> − p<sub>b,2010</sub>| × 100 con la proporción de cada barrio en su municipio. Valores altos indican que la población se movió entre barrios (por ejemplo, del barrio-pueblo hacia la ruralía o al revés). Se comparan los barrios presentes en ambos censos.</div></article></div>' +
    '<div id="se-pane-metodo" class="cmp-pane" hidden><article class="panel dm-card"><h3>Fórmulas aplicadas</h3><div id="se-formulas" class="formulas"></div></article><article class="panel table-card"><h3>Definición de cada indicador</h3><div id="se-defs"></div></article>' +
      '<article class="panel dm-card"><h3>Próximos análisis: requieren tablas nuevas en la actualización automática</h3><div id="se-pend" class="recs"></div></article>' +
      '<article class="panel dm-card"><h3>Referencias y datos</h3><ul id="se-refs" class="crit-list"></ul></article></div>';
}

function todo() { renderIndicadores(); renderPobreza(); renderVivienda(); renderEvolucion(); renderRedistribucion(); }

export async function initSocioeconomico() {
  const root = $('se-root'); if (!root) return;
  let geos;
  try { [{datasets:geos}, GJ] = await Promise.all([getJSON('observations.json').then(x => ({datasets:x.datasets})), getJSON('municipios.geojson')]); }
  catch (e) { root.innerHTML = '<p class="notice">El análisis socioeconómico se genera con la actualización diaria; todavía no está disponible.</p>'; return; }
  for (const d of geos) O[d.id] = d;
  const ys = Object.keys(O).filter(k => /^acs5-\d{4}$/.test(k) && O[k].variables.some(v => v.id === 'civilian_labor_force')).map(k => +k.slice(5)).sort();
  ACS = O['acs5-' + ys.at(-1)];
  if (!ACS || !O['dec-2020'] || !O['dec-2010']) { root.innerHTML = '<p class="notice">Faltan datos para el análisis socioeconómico.</p>'; return; }
  const [G, B] = await Promise.all([getJSON('geografias.json'), getJSON('barrios.geojson')]);
  for (const x of G) GEO[x.geoid] = x; GB = B;
  S = await import('./seleccion.js' + qs); AF = (await S.cargarAF(qs)).areas || {};
  $('se-meta').textContent = 'PRCS de 5 años ' + ACS.period + ' · Censos 1960–2020 · Building Permits Survey ' + bpsAnios()[0] + '–' + bpsAnios().at(-1) + ' · se recalcula con cada actualización de datos';
  ACTIVOS = Object.keys(IND).filter(k => disponible(k));
  esqueleto();
  st.evPar = pares()[0];
  $('se-ev-par').innerHTML = pares().map(p => { const [a, b] = p.split('-'); return '<option value="' + p + '">' + per(a) + ' frente a ' + per(b) + '</option>'; }).join('');
  $('se-ind-src').textContent = 'Fuente: U.S. Census Bureau, Encuesta sobre la Comunidad de Puerto Rico de 5 años ' + ACS.period + '. Márgenes de error al 90 %. Ingresos en dólares de ' + ACS.year + '.';
  S.muniPicker($('se-sel'), {munis:todosMunis().map(m => ({geoid:m.geoid, name:m.name})), areas:AF, onChange:(ids, lab) => {
    st.sel = ids; st.selLabel = lab; st.geo = ids.length >= 2 ? 'SEL' : ids.length === 1 ? ids[0] : '72'; todo();
  }});
  const tabs = document.querySelectorAll('[data-se]');
  for (const b of tabs) b.addEventListener('click', () => {
    for (const x of tabs) { const on = x === b; x.classList.toggle('accent', on); x.classList.toggle('neutral', !on); x.setAttribute('aria-selected', on); }
    for (const id of PANES) $('se-pane-' + id).hidden = b.dataset.se !== id;
  });
  const pick = e => { const g = e.target.closest('[data-geo]')?.dataset.geo; if (g && (GEO[g] || g === 'SEL' || g === '72')) { st.geo = g; renderPerfil(); for (const tr of document.querySelectorAll('#se-ind-table tr[data-geo]')) tr.classList.toggle('sel', tr.dataset.geo === g); } };
  $('se-ind-map').onclick = pick; $('se-ind-table').onclick = pick;
  $('se-ind').onchange = e => { st.ind = e.target.value; renderIndicadores(); };
  $('se-nivel').onchange = e => { st.nivel = e.target.value; renderIndicadores(); };
  $('se-viv').onchange = e => { st.viv = e.target.value; renderVivienda(); };
  $('se-ev-ind').onchange = e => { st.evInd = e.target.value; renderEvolucion(); };
  $('se-ev-par').onchange = e => { st.evPar = e.target.value; renderEvolucion(); };
  $('se-red-sel').onchange = e => { st.red = e.target.value; renderRedistribucion(); };
  $('se-dl').onclick = descargar;
  renderMetodo(); todo();
}
