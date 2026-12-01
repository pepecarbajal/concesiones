import poligonosLocales from '../../../concesionesPoligonos.json';
import { COLORES_ESTADO } from '../../../utilidades/constantes';

// ============================================================================
// Capa de polígonos de concesiones mineras
//
// Por defecto usa src/concesionesPoligonos.json (se genera con actualizar_app.py
// junto con concesiones.json, así puntos y polígonos siempre son del mismo corte).
//
// Para usar en su lugar el tileset subido a Mapbox, define en .env:
//   VITE_CONCESIONES_TILESET=usuario.xxxxxxxx        (Tileset ID en Mapbox Studio)
//   VITE_CONCESIONES_SOURCE_LAYER=nombre_de_la_capa  (Vector layer del tileset)
//   VITE_CONCESIONES_CAMPO_TITULO=titulo             (opcional, campo con el número de título)
// ============================================================================

export const CONCESIONES_SOURCE_ID = 'concesiones-poligonos';
export const CONCESIONES_FILL_ID   = 'concesiones-poligonos-relleno';
export const CONCESIONES_LINE_ID   = 'concesiones-poligonos-borde';

const TILESET      = import.meta.env.VITE_CONCESIONES_TILESET;
const SOURCE_LAYER = import.meta.env.VITE_CONCESIONES_SOURCE_LAYER;
const CAMPO_TITULO = import.meta.env.VITE_CONCESIONES_CAMPO_TITULO || 'titulo';
const USA_TILESET  = Boolean(TILESET && SOURCE_LAYER);

// El título puede venir como texto o número según cómo se subió el archivo
const TITULO = ['to-number', ['get', CAMPO_TITULO], -1];

// Títulos que tienen polígono. Con el tileset de Mapbox no se conoce la lista,
// así que se asume que todos lo tienen.
const TITULOS_CON_POLIGONO = USA_TILESET
  ? null
  : new Set(poligonosLocales.features.map(f => Number(f.properties.titulo)));

export const tienePoligono = (titulo) =>
  TITULOS_CON_POLIGONO === null || TITULOS_CON_POLIGONO.has(Number(titulo));

// ── Encuadre por polígono ──────────────────────────────────────────────────
// El punto (latitud/longitud) de la base no siempre cae dentro del polígono,
// así que para centrar el mapa se usa el dibujo de la concesión.
const anillosExteriores = (geometria) => {
  if (!geometria) return [];
  if (geometria.type === 'Polygon') return [geometria.coordinates[0]];
  if (geometria.type === 'MultiPolygon') return geometria.coordinates.map(p => p[0]);
  return [];
};

const dentroDeAnillo = ([x, y], anillo) => {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
};

// Punto que queda dentro del polígono (para el popup), aunque sea cóncavo
const puntoInterior = (anillo) => {
  const n = anillo.length;
  const promedio = [
    anillo.reduce((s, p) => s + p[0], 0) / n,
    anillo.reduce((s, p) => s + p[1], 0) / n,
  ];
  if (dentroDeAnillo(promedio, anillo)) return promedio;

  // Si el promedio cae fuera, se toma el centro del tramo horizontal más ancho
  const y = promedio[1];
  const cruces = [];
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y)) cruces.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  cruces.sort((a, b) => a - b);
  let mejor = null;
  for (let k = 0; k + 1 < cruces.length; k += 2) {
    const ancho = cruces[k + 1] - cruces[k];
    if (!mejor || ancho > mejor.ancho) mejor = { ancho, x: (cruces[k] + cruces[k + 1]) / 2 };
  }
  return mejor ? [mejor.x, y] : anillo[0];
};

const ENCUADRES = new Map(); // titulo -> { bounds, centro }
if (!USA_TILESET) {
  const anillosPorTitulo = new Map();
  poligonosLocales.features.forEach(f => {
    const titulo = Number(f.properties.titulo);
    if (!anillosPorTitulo.has(titulo)) anillosPorTitulo.set(titulo, []);
    anillosPorTitulo.get(titulo).push(...anillosExteriores(f.geometry));
  });
  anillosPorTitulo.forEach((anillos, titulo) => {
    if (!anillos.length) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let mayor = anillos[0];
    anillos.forEach(anillo => {
      anillo.forEach(([x, y]) => {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      });
      if (anillo.length > mayor.length) mayor = anillo;
    });
    ENCUADRES.set(titulo, {
      bounds: [[minX, minY], [maxX, maxY]],
      centro: puntoInterior(mayor),
    });
  });
}

/** Límites y punto interior del polígono de una concesión (o null si no tiene) */
export const obtenerEncuadreConcesion = (titulo) => ENCUADRES.get(Number(titulo)) || null;

const primeraCapaDeEtiquetas = (mapa) =>
  mapa.getStyle()?.layers?.find(l => l.type === 'symbol')?.id;

// Capas que ya vienen en el estilo de Mapbox Studio (VITE_MAPBOX_STYLE) y que
// también dibujan concesiones. Sin esto se verían TODAS, aunque haya filtros.
const capasConcesionDelEstilo = new WeakMap();

const detectarCapasConcesionDelEstilo = (mapa) => {
  const propias = new Set([CONCESIONES_FILL_ID, CONCESIONES_LINE_ID]);
  const capas = (mapa.getStyle()?.layers || []).filter(l => {
    if (propias.has(l.id) || l.source === CONCESIONES_SOURCE_ID) return false;
    const sourceLayer = l['source-layer'] || '';
    return /concesi/i.test(l.id) || /concesi/i.test(sourceLayer) ||
      (SOURCE_LAYER && sourceLayer === SOURCE_LAYER);
  }).map(l => ({ id: l.id, filtroOriginal: l.filter || null }));
  if (capas.length) {
    console.info('[concesiones] Capas del estilo que se filtrarán junto con la app:', capas.map(c => c.id));
  } else {
    console.info('[concesiones] El estilo no tiene capas de concesiones; se usan los colores de la app.');
  }
  return capas;
};

export const agregarCapaConcesiones = (mapa) => {
  if (!mapa || mapa.getSource(CONCESIONES_SOURCE_ID)) return;

  // Se detectan antes de agregar las capas propias
  capasConcesionDelEstilo.set(mapa, detectarCapasConcesionDelEstilo(mapa));

  mapa.addSource(CONCESIONES_SOURCE_ID, USA_TILESET
    ? { type: 'vector', url: `mapbox://${TILESET}` }
    : { type: 'geojson', data: poligonosLocales });

  const base = {
    source: CONCESIONES_SOURCE_ID,
    ...(USA_TILESET ? { 'source-layer': SOURCE_LAYER } : {}),
    filter: ['in', TITULO, ['literal', []]]
  };
  const antesDe = primeraCapaDeEtiquetas(mapa);

  mapa.addLayer({
    ...base,
    id: CONCESIONES_FILL_ID,
    type: 'fill',
    paint: { 'fill-color': COLORES_ESTADO.vigente.primario, 'fill-opacity': 0.25 }
  }, antesDe);

  mapa.addLayer({
    ...base,
    id: CONCESIONES_LINE_ID,
    type: 'line',
    paint: { 'line-color': COLORES_ESTADO.vigente.oscuro, 'line-width': 1.2, 'line-opacity': 0.9 }
  }, antesDe);

  mapa.on('error', (e) => {
    if (e?.sourceId === CONCESIONES_SOURCE_ID) {
      console.error('[concesiones] No se pudo cargar la capa de polígonos:', e.error?.message || e);
    }
  });
};

/**
 * Muestra solo los polígonos de las concesiones filtradas, colorea por estado
 * y resalta la seleccionada.
 */
export const actualizarCapaConcesiones = (mapa, elementos, tituloSeleccionado = null) => {
  if (!mapa || !mapa.getLayer(CONCESIONES_FILL_ID)) return;

  const concesiones = elementos.filter(e => e.tipo !== 'orden_exploracion');
  const titulos     = concesiones.map(c => Number(c.titulo));
  const noVigentes  = concesiones.filter(c => c.estado === 'No Vigente').map(c => Number(c.titulo));
  const sel         = tituloSeleccionado != null ? Number(tituloSeleccionado) : -2;

  const filtro = ['in', TITULO, ['literal', titulos]];
  mapa.setFilter(CONCESIONES_FILL_ID, filtro);
  mapa.setFilter(CONCESIONES_LINE_ID, filtro);

  // Mismo filtro para las capas de concesiones del estilo de Mapbox Studio,
  // conservando el filtro que ya traigan (p. ej. una capa solo para vigentes)
  const capasEstilo = capasConcesionDelEstilo.get(mapa) || [];
  capasEstilo.forEach(({ id, filtroOriginal }) => {
    if (!mapa.getLayer(id)) return;
    try {
      mapa.setFilter(id, filtroOriginal ? ['all', filtroOriginal, filtro] : filtro);
    } catch {
      try { mapa.setFilter(id, filtro); }
      catch (err) {
        console.warn(`[concesiones] No se pudo filtrar la capa del estilo "${id}":`, err?.message || err);
      }
    }
  });

  // Si el estilo de Mapbox ya dibuja las concesiones, se respetan sus colores:
  // la capa de la app queda invisible (solo sirve para filtrar y detectar clics)
  if (capasEstilo.length > 0) {
    mapa.setPaintProperty(CONCESIONES_FILL_ID, 'fill-opacity', 0);
    mapa.setPaintProperty(CONCESIONES_LINE_ID, 'line-opacity', 0);
    return;
  }

  const esNoVigente = ['in', TITULO, ['literal', noVigentes]];
  const esSel       = ['==', TITULO, sel];

  mapa.setPaintProperty(CONCESIONES_FILL_ID, 'fill-color',
    ['case', esNoVigente, COLORES_ESTADO.noVigente.primario, COLORES_ESTADO.vigente.primario]);
  mapa.setPaintProperty(CONCESIONES_FILL_ID, 'fill-opacity', ['case', esSel, 0.45, 0.25]);
  mapa.setPaintProperty(CONCESIONES_LINE_ID, 'line-color',
    ['case', esNoVigente, COLORES_ESTADO.noVigente.oscuro, COLORES_ESTADO.vigente.oscuro]);
  mapa.setPaintProperty(CONCESIONES_LINE_ID, 'line-width', ['case', esSel, 3, 1.2]);
};

/**
 * Capas en las que un clic selecciona una concesión: la propia de la app y
 * las de concesiones que vengan en el estilo de Mapbox Studio.
 */
export const obtenerCapasClicConcesiones = (mapa) => {
  if (!mapa) return [];
  return [CONCESIONES_FILL_ID, ...(capasConcesionDelEstilo.get(mapa) || []).map(c => c.id)]
    .filter(id => { try { return !!mapa.getLayer(id); } catch { return false; } });
};

export const configurarEventosConcesiones = (mapa, onClick) => {
  if (!mapa) return;

  obtenerCapasClicConcesiones(mapa).forEach(id => {
    mapa.on('mouseenter', id, () => { mapa.getCanvas().style.cursor = 'pointer'; });
    mapa.on('mouseleave', id, () => { mapa.getCanvas().style.cursor = ''; });
  });

  // Un solo manejador para todas las capas, así un clic selecciona una sola vez
  mapa.on('click', (e) => {
    const capas = obtenerCapasClicConcesiones(mapa);
    if (!capas.length) return;
    const features = mapa.queryRenderedFeatures(e.point, { layers: capas });
    const titulo = features
      .map(f => Number(f.properties?.[CAMPO_TITULO]))
      .find(t => Number.isFinite(t) && t > 0);
    // Se envía también el punto exacto donde se dio clic
    if (titulo != null) onClick(titulo, [e.lngLat.lng, e.lngLat.lat]);
  });
};
