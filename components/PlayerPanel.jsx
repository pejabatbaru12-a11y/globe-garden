'use client';

import { useEffect, useRef, useState } from 'react';
import { IcPlay, IcPause, IcClose, IcVolume, IcVolumeOff, IcFullscreen, IcFullscreenExit } from '@/components/icons';

const graceMs = 14000; // give slow streams time before declaring dead

export default function PlayerPanel({ channel, volume, onLive, onFail, onClose }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [state, setState] = useState('idle'); // idle | loading | playing | dead
  const [err, setErr] = useState('');
  const [muted, setMuted] = useState(false);
  const hlsRef = useRef(null);
  const failTimer = useRef(null);
  const liveReported = useRef(false);
  const frameRef = useRef(null);
  const [fs, setFs] = useState(false);

  // fullscreen landscape: expand the TV window and try to lock the screen to landscape
  const toggleFullscreen = async () => {
    const el = frameRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFs(false);
        try { screen.orientation?.unlock?.(); } catch {}
      } else {
        await el.requestFullscreen();
        setFs(true);
        try { await screen.orientation.lock('landscape'); } catch {} // unsupported on desktop: fine
      }
    } catch {} // fullscreen rejected (iframe without allowfullscreen etc.): ignore
  };

  useEffect(() => {
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const isHls = (ch) => /\.m3u8(\?|$)/i.test(ch.u) || /mpegurl|HLS/i.test(ch.k || '');

  useEffect(() => {
    if (volume == null) return;
    if (videoRef.current) videoRef.current.volume = volume;
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    const ch = channel;
    liveReported.current = false;
    setErr('');
    let disposed = false;

    if (!ch) {
      setState('idle');
      return;
    }
    setState('loading');

    const media = () => (ch.t === 'r' ? audioRef.current : videoRef.current);
    const reportLive = () => {
      if (disposed || liveReported.current) return;
      liveReported.current = true;
      setState('playing');
      onLive && onLive(ch.i);
    };
    const reportFail = (reason) => {
      if (disposed) return;
      setState('dead');
      setErr(reason || 'stream tidak merespons');
      onFail && onFail(ch.i);
    };

    const armFailTimer = () => {
      clearTimeout(failTimer.current);
      failTimer.current = setTimeout(() => {
        if (!disposed && !liveReported.current) reportFail('tidak ada data masuk (timeout)');
      }, graceMs);
    };

    const m = media();
    if (!m) return;
    m.volume = volume ?? 0.9;

    const onPlaying = () => {
      clearTimeout(failTimer.current);
      reportLive();
    };
    const onWaiting = () => armFailTimer();
    const onError = () => reportFail('gagal memuat stream');
    const onStalled = () => { /* waiting timer will catch it */ };

    m.addEventListener('playing', onPlaying);
    m.addEventListener('waiting', onWaiting);
    m.addEventListener('error', onError);
    m.addEventListener('stalled', onStalled);

    // static host: play the stream directly, no server proxy available
    const url = ch.u;

    if (isHls(ch)) {
      (async () => {
        const Hls = (await import('hls.js')).default;
        if (disposed) return;
        if (Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true, maxBufferLength: 8, manifestLoadingTimeOut: 12000, manifestLoadingMaxRetry: 2 });
          hlsRef.current = hls;
          hls.attachMedia(m);
          hls.loadSource(url);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            m.play().catch(() => {});
            armFailTimer();
          });
          hls.on(Hls.Events.FRAG_BUFFERED, () => reportLive());
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) {
              reportFail('stream HLS berhenti (' + data.details + ')');
            }
          });
        } else if (m.canPlayType('application/vnd.apple.mpegurl')) {
          m.src = url;
          m.play().catch(() => {});
          armFailTimer();
        } else {
          reportFail('format HLS tidak didukung browser ini');
        }
      })();
    } else {
      m.src = url;
      m.play().catch(() => {});
      armFailTimer();
    }

    return () => {
      disposed = true;
      clearTimeout(failTimer.current);
      m.removeEventListener('playing', onPlaying);
      m.removeEventListener('waiting', onWaiting);
      m.removeEventListener('error', onError);
      m.removeEventListener('stalled', onStalled);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      try {
        m.pause();
        m.removeAttribute('src');
        m.load();
      } catch {}
    };
  }, [channel]);

  const toggle = () => {
    const m = channel && channel.t === 'r' ? audioRef.current : videoRef.current;
    if (!m) return;
    if (m.paused) m.play().catch(() => {});
    else m.pause();
    setState(m.paused ? 'loading' : 'playing');
  };

  const isRadio = channel && channel.t === 'r';

  const meta = channel
    ? state === 'dead'
      ? err || 'stream tidak merespons'
      : `${isRadio ? 'radio' : 'tv'} · ${(channel.c || '??').toLowerCase()}${
          isRadio && channel.b ? ` · ${channel.b}kbps` : ''
        }${!isRadio && channel.q ? ` · ${channel.q}` : ''}${channel.g ? ` · ${channel.g}` : ''}`
    : '';

  return (
    <div className="stationwrap">
      {/* video window — only for TV channels */}
      {channel && channel.t === 'v' && (
        <div className="tvframe" ref={frameRef} onDoubleClick={toggleFullscreen}>
          <video ref={videoRef} playsInline />
          <button className="fsbtn" onClick={toggleFullscreen} title="layar penuh (landscape)">
            {fs ? <IcFullscreenExit size={15} /> : <IcFullscreen size={15} />}
          </button>
        </div>
      )}
      {channel && channel.t === 'r' && <audio ref={audioRef} style={{ display: 'none' }} />}

      {channel ? (
        <div className="stationbar">
          <button className="playbtn" onClick={toggle} title="putar / jeda">
            {state === 'playing' ? <IcPause size={15} /> : <IcPlay size={15} />}
          </button>

          {isRadio && (
            <div className={`eq ${state === 'playing' ? '' : 'paused'}`}>
              <span /><span /><span /><span /><span />
            </div>
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="nm">{channel.n}</div>
            <div className="meta" style={state === 'dead' ? { color: '#d92c3f' } : undefined}>
              {meta}
            </div>
          </div>

          {state === 'playing' && <span className="badge on">● live</span>}
          {state === 'dead' && <span className="badge off">mati</span>}
          {state === 'loading' && <span className="badge unk">memuat…</span>}

          <button
            className="cbtn"
            onClick={() => {
              setMuted((v) => !v);
              const m = channel.t === 'r' ? audioRef.current : videoRef.current;
              if (m) m.muted = !muted;
            }}
            title="bisukan"
          >
            {muted ? <IcVolumeOff size={15} /> : <IcVolume size={15} />}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            defaultValue={volume ?? 0.9}
            onChange={(e) => {
              const v = +e.target.value;
              if (videoRef.current) videoRef.current.volume = v;
              if (audioRef.current) audioRef.current.volume = v;
            }}
          />

          <button className="cbtn" onClick={onClose} title="tutup pemutar">
            <IcClose size={15} />
          </button>
        </div>
      ) : (
        <div className="glass hintpill">pilih titik di globe untuk mulai mendengarkan</div>
      )}
    </div>
  );
}
