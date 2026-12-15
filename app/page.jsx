'use client';

import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import PlayerPanel from '@/components/PlayerPanel';
import {
  IcGlobe,
  IcRadio,
  IcTv,
  IcTag,
  IcSearch,
  IcShuffle,
  IcClose,
  IcChevron,
} from '@/components/icons';

const GlobeView = dynamic(() => import('@/components/GlobeView'), { ssr: false });

const BASE = process.env.NEXT_PUBLIC_BASE || ''; // '' when served from domain root
const MAX_GLOBE_POINTS = 2200; // marker cap: globe stays light, full list lives in the panel
const LS_KEY = 'gg-status-v1';
const LS_TTL = 12 * 60 * 60 * 1000; // 12h: returning visitors keep their markers

export default function Home() {
  const [data, setData] = useState(null); // {radio, tv, countries, stats}
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('all'); // all | r | v
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState(null);
  const [genreOpen, setGenreOpen] = useState(false);
  const [selCountry, setSelCountry] = useState(null); // cc or null
  const [hideDead, setHideDead] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [arc, setArc] = useState(null);
  const [pov, setPov] = useState(null);
  const [volume] = useState(0.9);
  const [statusTick, setStatusTick] = useState(0); // bump to refresh colors
  const [panelOpen, setPanelOpen] = useState(true);

  const statuses = useRef(new Map()); // id -> 1|0 (from playback attempts)
  const channelsById = useRef(new Map());
  const prevPlaying = useRef(null);

  const bump = useCallback(() => setStatusTick((t) => t + 1), []);

  const setStatus = useCallback(
    (id, s) => {
      statuses.current.set(id, s);
      bump();
    },
    [bump]
  );

  // initial data load (prebaked static file, same origin)
  useEffect(() => {
    // restore stream statuses saved earlier this day
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const { ts, d } = JSON.parse(raw);
        if (Date.now() - ts < LS_TTL && d) {
          for (const [id, [s, t]] of Object.entries(d)) {
            if (t > ts - LS_TTL) statuses.current.set(id, s);
          }
        }
      }
    } catch {}
    fetch(BASE + '/channels.json')
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setData(d);
        const m = new Map();
        for (const c of d.radio || []) if (c.i) m.set(c.i, c);
        for (const c of d.tv || []) if (c.i) m.set(c.i, c);
        channelsById.current = m;
        // welcome flight over Indonesia
        setPov({ lat: -2.5, lng: 118, alt: 2.05 });
      })
      .catch((e) => setErr('gagal memuat data: ' + e.message));
  }, []);

  // persist statuses occasionally + when leaving: reloads feel instant
  const saveStatuses = useCallback(() => {
    try {
      const now = Date.now();
      const d = {};
      for (const [id, s] of statuses.current) d[id] = [s, now];
      localStorage.setItem(LS_KEY, JSON.stringify({ ts: now, d }));
    } catch {}
  }, []);
  useEffect(() => {
    const iv = setInterval(saveStatuses, 60000);
    const onHide = () => saveStatuses();
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(iv);
      window.removeEventListener('pagehide', onHide);
      saveStatuses();
    };
  }, [saveStatuses]);

  // select & play a channel (playback itself is the health check)
  const selectChannel = useCallback(
    (ch) => {
      if (!ch) return;
      prevPlaying.current = playing;
      setPlaying(ch);
      setPov({ lat: ch.la, lng: ch.lo, alt: 1.05 });
      if (prevPlaying.current) {
        setArc({ from: { la: prevPlaying.current.la, lo: prevPlaying.current.lo }, to: { la: ch.la, lo: ch.lo } });
        setTimeout(() => setArc(null), 5200);
      }
    },
    [playing]
  );

  const onLive = useCallback((id) => setStatus(id, 1), [setStatus]);
  const onFail = useCallback((id) => setStatus(id, 0), [setStatus]);
  const closePlayer = () => {
    setPlaying(null);
    prevPlaying.current = null;
  };

  // shuffle: play a random known-good channel
  const shuffle = () => {
    if (!data) return;
    const all = [...data.radio, ...data.tv].filter((c) => statuses.current.get(c.i) === 1);
    const pool = all.length ? all : [...data.radio, ...data.tv];
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    selectChannel(pick);
  };

  // genre facets (radio tags + tv categories)
  const genres = useMemo(() => {
    if (!data) return [];
    const m = new Map();
    const add = (g) => {
      g = String(g || '').trim().toLowerCase();
      if (!g || g.length > 22) return;
      m.set(g, (m.get(g) || 0) + 1);
    };
    for (const c of data.radio) add(c.g);
    for (const c of data.tv) add(c.g);
    return [...m.entries()].map(([g, n]) => ({ g, n })).sort((a, b) => b.n - a.n).slice(0, 30);
  }, [data]);

  // derived list
  const visible = useMemo(() => {
    if (!data) return [];
    let list = tab === 'all' ? [...data.radio, ...data.tv] : tab === 'r' ? data.radio : data.tv;
    if (genre) list = list.filter((c) => String(c.g || '').toLowerCase() === genre);
    if (selCountry) list = list.filter((c) => c.c === selCountry);
    if (hideDead) list = list.filter((c) => (statuses.current.get(c.i) ?? c.s) !== 0);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.n.toLowerCase().includes(q) ||
          (c.c || '').toLowerCase().includes(q) ||
          String(c.g || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [data, tab, genre, selCountry, query, hideDead, statusTick]);

  const listRows = useMemo(() => visible.slice(0, 250), [visible]);

  const counts = useMemo(() => {
    if (!data) return { r: 0, v: 0, on: 0 };
    let on = 0;
    for (const c of data.radio) if ((statuses.current.get(c.i) ?? c.s) === 1) on++;
    for (const c of data.tv) if (statuses.current.get(c.i) === 1) on++;
    return { r: data.radio.length, v: data.tv.length, on };
  }, [data, statusTick]);

  const onPointClick = (d) => selectChannel(d);

  // fly to a country: centroid of its channels
  const flyToCountry = useCallback(
    (cc) => {
      setSelCountry(cc);
      if (!data) return;
      let sl = 0,
        so = 0,
        n = 0;
      for (const c of data.radio)
        if (c.c === cc) {
          sl += c.la;
          so += c.lo;
          n++;
        }
      for (const c of data.tv)
        if (c.c === cc) {
          sl += c.la;
          so += c.lo;
          n++;
        }
      if (n) setPov({ lat: sl / n, lng: so / n, alt: 1.45 });
    },
    [data]
  );
  const onCountryClick = useCallback((cc) => flyToCountry(cc), [flyToCountry]);

  const filtered = !!(genre || selCountry || query);

  // light globe: even stride sample across all countries, playing channel always included
  const globePoints = useMemo(() => {
    if (visible.length <= MAX_GLOBE_POINTS) return visible;
    const stride = Math.ceil(visible.length / MAX_GLOBE_POINTS);
    const out = visible.filter((_, i) => i % stride === 0);
    if (playing && !out.includes(playing)) out.push(playing);
    return out;
  }, [visible, playing]);

  return (
    <main style={{ position: 'fixed', inset: 0, background: '#07080a' }}>
      {/* ============ GLOBE ============ */}
      <GlobeView
        points={globePoints}
        statuses={statuses.current}
        playing={playing}
        arc={arc}
        pov={pov}
        onPointClick={onPointClick}
        onCountryClick={onCountryClick}
      />

      {/* ============ WORDMARK (kiri atas) ============ */}
      <div className="wordmark">
        <b>globe.garden</b>
        <span className="livedot" />
        <small>tv + radio dunia</small>
      </div>

      {/* ============ KATEGORI IKON MINIMAL (tengah atas) ============ */}
      <div className="glass catgroup">
        {[
          { k: 'all', l: 'semua', I: IcGlobe },
          { k: 'r', l: 'radio', I: IcRadio },
          { k: 'v', l: 'tv', I: IcTv },
        ].map(({ k, l, I }) => (
          <button key={k} className={`catbtn ${tab === k && !genreOpen ? 'active' : ''}`} onClick={() => setTab(k)} title={l}>
            <I size={17} />
            <span>{l}</span>
          </button>
        ))}
        <button
          className={`catbtn ${genre || genreOpen ? 'active' : ''}`}
          onClick={() => setGenreOpen((v) => !v)}
          title="genre"
        >
          <IcTag size={17} />
          <span>genre</span>
        </button>
      </div>

      {/* ============ POPOVER GENRE ============ */}
      {genreOpen && (
        <div className="glass popover">
          <div className="phead">
            <span style={{ flex: 1 }}>genre</span>
            {genre && (
              <span
                className="chip"
                style={{ fontSize: 9.5, padding: '2px 8px' }}
                onClick={() => setGenre(null)}
                title="hapus filter genre"
              >
                {genre} <IcClose size={9} />
              </span>
            )}
            <button className="iconbtn" style={{ width: 24, height: 24 }} onClick={() => setGenreOpen(false)}>
              <IcClose size={12} />
            </button>
          </div>
          <div className="plist">
            {genres.map(({ g, n }) => (
              <div
                key={g}
                className={`grow ${genre === g ? 'on' : ''}`}
                onClick={() => {
                  setGenre(genre === g ? null : g);
                  setGenreOpen(false);
                }}
              >
                <span>{g}</span>
                <span className="cnt">{n}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============ CARI + ACAK (kanan atas) ============ */}
      <div className="topright">
        <div className="glass searchwrap">
          <IcSearch size={15} />
          <input type="text" placeholder="cari stasiun, negara, genre…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button className="glass iconbtn" onClick={shuffle} title="putar channel acak yang aktif">
          <IcShuffle size={16} />
        </button>
      </div>

      {/* ============ LEGENDA (kiri bawah) ============ */}
      <div className="glass legend">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span className="dot on" /> aktif — bisa diputar
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span className="dot off" /> mati — tidak merespons
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span className="dot unk" /> belum diuji — putar untuk tahu
        </div>
        <label>
          <input type="checkbox" checked={hideDead} onChange={(e) => setHideDead(e.target.checked)} />
          sembunyikan yang mati
        </label>
        <div className="credits">radio-browser.info + iptv-org · gratis · tanpa login</div>
      </div>

      {/* ============ PANEL JELAJAHI (kanan) ============ */}
      <div className="glass explore">
        <div className="ehead">
          <span className="sp">jelajahi</span>
          {selCountry && (
            <span className="chip" onClick={() => setSelCountry(null)} title="hapus filter negara">
              {selCountry.toLowerCase()} <IcClose size={9} />
            </span>
          )}
          {genre && (
            <span className="chip" onClick={() => setGenre(null)} title="hapus filter genre">
              {genre} <IcClose size={9} />
            </span>
          )}
          <button
            className="iconbtn"
            style={{ width: 26, height: 26 }}
            onClick={() => setPanelOpen((v) => !v)}
            title={panelOpen ? 'tutup panel' : 'buka panel'}
          >
            <IcChevron size={13} style={{ transform: panelOpen ? 'none' : 'rotate(180deg)' }} />
          </button>
        </div>

        {panelOpen && (
          <div className="hide-scroll">
            {!filtered && (
              <>
                <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '4px 8px', letterSpacing: 0.5 }}>
                  {data?.countries.length || 0} negara — klik untuk fokus
                </div>
                {(data?.countries || []).map((c) => (
                  <div key={c.cc} className="row" onClick={() => flyToCountry(c.cc)}>
                    <span className="nm">{c.name}</span>
                    <span className="meta">
                      {c.r} radio · {c.t} tv
                    </span>
                  </div>
                ))}
              </>
            )}
            {filtered && (
              <>
                <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '4px 8px', letterSpacing: 0.5 }}>
                  {visible.length.toLocaleString('id-ID')} channel{visible.length > 250 ? ' · menampilkan 250' : ''}
                </div>
                {listRows.map((c) => {
                  const s = statuses.current.get(c.i) ?? c.s;
                  return (
                    <div
                      key={c.i}
                      className={`row ${playing && playing.i === c.i ? 'sel' : ''}`}
                      onClick={() => selectChannel(c)}
                    >
                      <span className={`dot ${s === 1 ? 'on' : s === 0 ? 'off' : 'unk'}`} />
                      <span className="nm">{c.n}</span>
                      <span className="meta">
                        {c.t === 'r' ? 'radio' : 'tv'} · {(c.c || '??').toLowerCase()}
                      </span>
                    </div>
                  );
                })}
              </>
            )}
            {loadingState(data, err)}
          </div>
        )}
      </div>

      {/* ============ STATION BAR (bawah tengah, ala radio.garden) ============ */}
      <PlayerPanel
        channel={playing}
        volume={volume}
        onLive={onLive}
        onFail={onFail}
        onClose={closePlayer}
      />

      {/* ============ STATISTIK (kanan bawah) ============ */}
      <div className="stats">
        <div>
          <span className="g">aktif</span> {counts.on.toLocaleString('id-ID')} · radio {counts.r.toLocaleString('id-ID')} · tv{' '}
          {counts.v.toLocaleString('id-ID')}
        </div>
      </div>

      {/* ============ LOADING SPLASH ============ */}
      {!data && (
        <div className="splash">
          <div className="spinner" />
          <div className="msg">menghubungkan ke seluruh dunia…</div>
          {err && (
            <button style={{ padding: '9px 18px', fontSize: 12 }} onClick={() => location.reload()}>
              coba lagi
            </button>
          )}
          {err && <div style={{ fontSize: 11, color: 'var(--red)' }}>{err}</div>}
        </div>
      )}
    </main>
  );
}

function loadingState(data, err) {
  if (err) return <div style={{ color: 'var(--red)', fontSize: 11, padding: 10 }}>{err}</div>;
  if (!data) return <div style={{ color: 'var(--muted)', fontSize: 11, padding: 10 }}>memuat daftar channel…</div>;
  return null;
}
