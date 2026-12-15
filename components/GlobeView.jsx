'use client';

import { useEffect, useRef, useState } from 'react';
import Globe from 'react-globe.gl';

// static build: assets live under the repo subpath (github pages)
const BASE = process.env.NEXT_PUBLIC_BASE || '';

// radio.garden-style monochrome globe: grey relief, small pale dots
const COLOR_ON = '#2eff63';
const COLOR_OFF = '#ff4d5e';
const COLOR_UNK = 'rgba(255,255,255,0.5)';

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export default function GlobeView({
  points,
  statuses,
  playing,
  arc,
  pov,
  onPointClick,
  onCountryClick,
}) {
  const globeRef = useRef(null);
  const containerRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [countries, setCountries] = useState(null);

  // responsive size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // load simplified world countries geojson once (static file)
  useEffect(() => {
    fetch(BASE + '/geo/countries.json')
      .then((r) => r.json())
      .then((d) => setCountries(d))
      .catch(() => {});
  }, []);

  // auto-rotate, pause on user interaction, resume after idle
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    let idleTimer = null;
    const controls = g.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.28;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    const pause = () => {
      controls.autoRotate = false;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        controls.autoRotate = true;
      }, 20000);
    };
    controls.addEventListener('start', pause);
    return () => {
      controls.removeEventListener('start', pause);
      clearTimeout(idleTimer);
    };
  }, [countries]);

  // fly to point-of-view
  useEffect(() => {
    const g = globeRef.current;
    if (g && pov) {
      g.pointOfView({ lat: pov.lat, lng: pov.lng, altitude: pov.alt ?? 1.1 }, 1100);
    }
  }, [pov]);

  const colorOf = (d) => {
    const s = statuses.get(d.i) ?? d.s;
    if (s === 1) return COLOR_ON;
    if (s === 0) return COLOR_OFF;
    return COLOR_UNK;
  };

  const pointLabel = (d) => {
    const s = statuses.get(d.i) ?? d.s;
    const st =
      s === 1
        ? { t: 'aktif — bisa diputar', c: COLOR_ON }
        : s === 0
          ? { t: 'mati — tidak merespons', c: COLOR_OFF }
          : { t: 'diperiksa…', c: '#bfbfb8' };
    return `
      <div style="font:11.5px/1.55 'Helvetica Neue',Arial,sans-serif;padding:9px 13px;background:rgba(10,11,13,.93);
                  border:1px solid rgba(255,255,255,.14);border-radius:10px;color:#f2f2ec;min-width:180px;
                  box-shadow:0 4px 18px rgba(0,0,0,.55)">
        <div style="font-weight:700;font-size:12.5px;margin-bottom:2px">${esc(d.n)}</div>
        <div style="color:#9b9b93;font-size:10.5px">${d.t === 'r' ? 'radio' : 'tv'} · ${esc((d.c || '??').toLowerCase())}</div>
        <div style="margin-top:3px;font-size:10.5px"><span style="color:${st.c}">●</span> ${st.t}</div>
        ${d.t === 'r' && d.b ? `<div style="color:#9b9b93;font-size:10px">${esc(d.k || '')} ${d.b} kbps${d.g ? ' · ' + esc(d.g) : ''}</div>` : ''}
        <div style="color:#2eff63;font-size:10px;margin-top:5px">klik untuk memutar</div>
      </div>`;
  };

  const rings = playing
    ? [{ lat: playing.la, lng: playing.lo, color: () => 'rgba(46,255,99,0.75)' }]
    : [];

  const arcs = arc ? [arc] : [];

  return (
    <div ref={containerRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {size.w > 0 && (
        <Globe
          ref={globeRef}
          width={size.w}
          height={size.h}
          backgroundColor="rgba(0,0,0,0)"
          globeImageUrl={`${BASE}/globe/earth-topology.jpg`}
          bumpImageUrl={`${BASE}/globe/earth-topology.jpg`}
          showAtmosphere
          atmosphereColor="rgba(255,255,255,0.22)"
          atmosphereAltitude={0.12}
          pixelRatio={1.25}

          /* continents as subtle extruded panels over grey relief */
          polygonsData={(countries && countries.features) || []}
          polygonCapColor={() => 'rgba(255,255,255,0.10)'}
          polygonSideColor={() => 'rgba(255,255,255,0.05)'}
          polygonStrokeColor={() => 'rgba(255,255,255,0.20)'}
          polygonAltitude={0.006}
          polygonLabel={(f) =>
            `<div style="font:11.5px 'Helvetica Neue',Arial,sans-serif;padding:5px 11px;background:rgba(10,11,13,.9);
                border-radius:8px;color:#f2f2ec;border:1px solid rgba(255,255,255,.14)">
              ${esc(f.properties && f.properties.name)}
            </div>`
          }
          onPolygonClick={(poly) => {
            const cc = poly.properties && poly.properties.iso;
            if (cc && cc !== '-99' && onCountryClick) onCountryClick(cc);
          }}

          /* channel markers: small pale dots, green when live, red when dead */
          pointsData={points}
          pointLat={(d) => d.la}
          pointLng={(d) => d.lo}
          pointColor={colorOf}
          pointAltitude={(d) => (d.t === 'v' ? 0.08 : 0.018 + 0.03 * Math.min(1, Math.sqrt((d.v || 0) / 240000)))}
          pointRadius={0.16}
          pointsTransitionDuration={0}
          pointLabel={pointLabel}
          onPointClick={(d) => onPointClick && onPointClick(d)}

          /* ripple ring on the playing channel */
          ringsData={rings}
          ringLat={(d) => d.lat}
          ringLng={(d) => d.lng}
          ringColor={(d) => d.color}
          ringMaxRadius={2.6}
          ringPropagationSpeed={1.4}
          ringRepeatPeriod={850}

          /* travel arc when switching channels */
          arcsData={arcs}
          arcStartLat={(d) => d.from.la}
          arcStartLng={(d) => d.from.lo}
          arcEndLat={(d) => d.to.la}
          arcEndLng={(d) => d.to.lo}
          arcColor={() => ['rgba(46,255,99,1)', 'rgba(255,255,255,0.6)']}
          arcAltitudeAutoScale={0.45}
          arcDashLength={0.45}
          arcDashGap={2.4}
          arcDashAnimateTime={1500}
          arcStroke={0.45}
          arcsTransitionDuration={0}
        />
      )}
    </div>
  );
}
