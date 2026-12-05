import { useState, useEffect, useRef, useMemo } from 'react';
import DeckGL from '@deck.gl/react';
import { ScatterplotLayer } from '@deck.gl/layers';
import MapGL, { Source, Layer } from 'react-map-gl/maplibre';
import type { MapMouseEvent, ExpressionSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Scan, Eye, Activity, X, MapPin, RefreshCw, Clock, Video, ChevronUp, ChevronDown, Settings, Shuffle, Filter, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Rnd } from 'react-rnd';
import Hls from 'hls.js';
import * as countries from 'i18n-iso-countries';
import enLocale from 'i18n-iso-countries/langs/en.json';

countries.registerLocale(enLocale);

const scrollbarStyles = `
  .custom-scrollbar::-webkit-scrollbar {
    width: 4px;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.02);
    border-radius: 10px;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: #00e5ff;
    border-radius: 10px;
    border: 1px solid rgba(0, 229, 255, 0.4);
    box-shadow: 0 0 10px rgba(0, 229, 255, 0.5);
  }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover {
    background: #33ebff;
  }
`;

const CROSSHAIR_COLOR = '#ff2d2d';

const crosshairStyles = `
  @keyframes crosshair-spin-cw { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  @keyframes crosshair-spin-ccw { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
  .crosshair-ring-outer { transform-origin: 20px 20px; animation: crosshair-spin-cw 3s linear infinite; }
  .crosshair-ring-inner { transform-origin: 20px 20px; animation: crosshair-spin-ccw 2s linear infinite; }
`;

function CrosshairCursor() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      el.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 20}px)`;
      if (el.style.opacity !== '1') el.style.opacity = '1';
    };
    const hide = () => {
      const el = ref.current;
      if (el) el.style.opacity = '0';
    };
    window.addEventListener('mousemove', move);
    document.documentElement.addEventListener('mouseleave', hide);
    return () => {
      window.removeEventListener('mousemove', move);
      document.documentElement.removeEventListener('mouseleave', hide);
    };
  }, []);

  return (
    <div ref={ref} className="fixed top-0 left-0 z-[9999] pointer-events-none opacity-0" style={{ width: 40, height: 40, willChange: 'transform' }}>
      <style>{crosshairStyles}</style>
      <svg width="40" height="40" viewBox="0 0 40 40" style={{ overflow: 'visible', filter: `drop-shadow(0 0 1.5px rgba(0,0,0,0.95)) drop-shadow(0 0 4px ${CROSSHAIR_COLOR}) drop-shadow(0 0 9px ${CROSSHAIR_COLOR}99)` }}>
        <circle className="crosshair-ring-outer" cx="20" cy="20" r="14" fill="none" stroke={CROSSHAIR_COLOR} strokeWidth="2" strokeLinecap="round" strokeDasharray="61.58 26.39" />
        <circle className="crosshair-ring-inner" cx="20" cy="20" r="8" fill="none" stroke={CROSSHAIR_COLOR} strokeWidth="1.5" strokeLinecap="round" strokeDasharray="35.19 15.08" />
        <line x1="20" y1="10" x2="20" y2="17" stroke={CROSSHAIR_COLOR} strokeWidth="1.5" />
        <line x1="20" y1="23" x2="20" y2="30" stroke={CROSSHAIR_COLOR} strokeWidth="1.5" />
        <line x1="10" y1="20" x2="17" y2="20" stroke={CROSSHAIR_COLOR} strokeWidth="1.5" />
        <line x1="23" y1="20" x2="30" y2="20" stroke={CROSSHAIR_COLOR} strokeWidth="1.5" />
      </svg>
    </div>
  );
}

function HlsPlayer({ url, cacheBust, onFallback, proxyBase }: { url: string; cacheBust?: number; onFallback?: () => void; proxyBase?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [useProxy, setUseProxy] = useState(false);
  const canProxy = !!proxyBase;

  useEffect(() => { setUseProxy(false); }, [url]);

  useEffect(() => {
    if (!videoRef.current) return;

    const via = (u: string) => (useProxy && proxyBase ? `${proxyBase}${encodeURIComponent(u)}` : u);
    const escalate = () => {
      if (!useProxy && canProxy) {
        console.log('[Argus] Stream failed direct — retrying via local proxy.');
        setUseProxy(true);
      } else {
        console.log('[Argus] Stream unavailable — falling back to static image.');
        onFallback?.();
      }
    };

    if (url.toLowerCase().includes('.mp4')) {
      const base = via(url);
      const sep = base.includes('?') ? '&' : '?';
      videoRef.current.src = cacheBust ? `${base}${sep}_t=${cacheBust}` : base;
      videoRef.current.onerror = () => escalate();
      videoRef.current.play().catch(e => console.log('Autoplay prevented', e));
      return () => { if (videoRef.current) videoRef.current.onerror = null; };
    }

    let hls: Hls | null = null;

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: false });
      hls.loadSource(via(url));
      hls.attachMedia(videoRef.current);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        videoRef.current?.play().catch(e => console.log('Autoplay prevented', e));
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          console.log(`[Argus] Stream ${data.details}${useProxy ? ' (via proxy)' : ''}`);
          hls?.destroy();
          escalate();
        }
      });
    } else if (videoRef.current.canPlayType('application/vnd.apple.mpegurl')) {
      videoRef.current.src = url;
      videoRef.current.addEventListener('loadedmetadata', () => {
        videoRef.current?.play().catch(e => console.log('Autoplay prevented', e));
      });
      videoRef.current.addEventListener('error', () => onFallback?.());
    } else {
      onFallback?.();
    }

    return () => { if (hls) hls.destroy(); };
  }, [url, useProxy, proxyBase]);

  useEffect(() => {
    if (!videoRef.current || !url.toLowerCase().includes('.mp4')) return;
    const base = (useProxy && proxyBase) ? `${proxyBase}${encodeURIComponent(url)}` : url;
    const sep = base.includes('?') ? '&' : '?';
    videoRef.current.src = cacheBust ? `${base}${sep}_t=${cacheBust}` : base;
    videoRef.current.play().catch(e => console.log('Autoplay prevented', e));
  }, [cacheBust]);

  return (
    <video
      ref={videoRef}
      className="w-full h-full object-contain bg-black"
      controls
      muted
      autoPlay
      playsInline
      loop
    />
  );
}

function TxdotSnapshot({ url, cacheBust, onFallback, proxyBase }: { url: string; cacheBust?: number; onFallback?: () => void; proxyBase?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);

    const tryFetch = async (fetchUrl: string) => {
      const resp = await fetch(fetchUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data.snippet) throw new Error('no snippet in response');
      return `data:image/jpeg;base64,${data.snippet}`;
    };

    (async () => {
      try {
        const dataUrl = await tryFetch(url);
        if (!cancelled) setSrc(dataUrl);
      } catch {
        if (!proxyBase) {
          if (!cancelled) onFallback?.();
          return;
        }
        try {
          const dataUrl = await tryFetch(`${proxyBase}${encodeURIComponent(url)}`);
          if (!cancelled) setSrc(dataUrl);
        } catch {
          if (!cancelled) onFallback?.();
        }
      }
    })();

    return () => { cancelled = true; };
  }, [url, cacheBust, proxyBase]);

  if (!src) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-10">
        <div className="w-8 h-8 border-2 border-white/10 border-t-[#00e5ff] rounded-full animate-spin" />
      </div>
    );
  }
  return <img src={src} alt="" className="w-full h-full object-contain" />;
}

const PICK_RADIUS_PX = 8;
const THIN_MAX_ZOOM = 8;
const BIN_RADIUS_BOOST = 1.2;

type BinGroup = { idx: number[]; count: number[] };
type BinResult = { still: BinGroup; live: BinGroup };

const INITIAL_VIEW_STATE = {
  longitude: -95,
  latitude: 38,
  zoom: 1.5,
  pitch: 0,
  bearing: 0,
};

const MANUAL_OVERRIDES: Record<string, string> = {
  'XK': 'Kosovo',
  'XKX': 'Kosovo',
  'Global Sector': 'Global Sector'
};

interface CameraProperties {
  id: string;
  name: string;
  type: string;
  city: string;
  country: string;
  feedUrl: string;
  streamUrl?: string;
  playerUrl?: string;
  feedType: string;
  highway?: string;
  route?: string;
  source?: string;
  directEligible?: boolean;
  updateRate?: number;
  live?: boolean;
}

interface CameraFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: CameraProperties;
}

interface CoreData {
  count: number;
  chunk: number;
  generated: string;
  srcDict: string[];
  ccDict: string[];
  ftDict?: string[];
  lon: number[]; lat: number[]; de: number[]; live: number[];
  src: number[]; cc: number[]; ft?: number[];
}
interface LabelData { cityDict: string[]; name: string[]; city: number[]; }
interface DetailChunk {
  from: number;
  id: string[]; feed: string[]; stream: string[]; route: string[]; ur: number[];
}

function camAt(
  d: CoreData, i: number,
  labels: LabelData | null,
  detail: DetailChunk | null,
): CameraFeature {
  const j = detail ? i - detail.from : -1;
  const stream = j >= 0 ? detail!.stream[j] : '';
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [d.lon[i], d.lat[i]] },
    properties: {
      id: j >= 0 ? detail!.id[j] : '',
      name: labels ? labels.name[i] : '',
      type: '',
      city: labels ? labels.cityDict[labels.city[i]] : '',
      country: d.ccDict[d.cc[i]],
      feedUrl: j >= 0 ? detail!.feed[j] : '',
      streamUrl: stream || undefined,
      feedType: (d.ftDict && d.ft) ? (d.ftDict[d.ft[i]] || '') : '',
      source: d.srcDict[d.src[i]],
      route: (j >= 0 ? detail!.route[j] : '') || undefined,
      directEligible: d.de[i] === 1,
      updateRate: (j >= 0 ? detail!.ur[j] : 0) || undefined,
      live: d.live[i] === 1,
    },
  };
}

const SYNC_SERVER = 'http://localhost:8787';
const PROXY_BASE = `${SYNC_SERVER}/api/proxy?url=`;

const SATELLITE_SOURCES = ['goes-satellite', 'faa-weathercams', 'goes-satellite', 'satellite'];
function refreshIntervalMs(cam: CameraFeature): number {
  const src = (cam.properties.source || '').toLowerCase();
  if (SATELLITE_SOURCES.some(s => src.includes(s))) return 600_000;
  return Math.max(cam.properties.updateRate || 0, 60_000);
}

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States', CA: 'Canada', GB: 'United Kingdom', FR: 'France',
  DE: 'Germany', IT: 'Italy', ES: 'Spain', JP: 'Japan', AU: 'Australia',
  NZ: 'New Zealand', SG: 'Singapore', HK: 'Hong Kong', AE: 'UAE',
  IN: 'India', BR: 'Brazil', AR: 'Argentina', MX: 'Mexico',
  GR: 'Greece', PT: 'Portugal', AT: 'Austria', NL: 'Netherlands',
  CH: 'Switzerland', ZA: 'South Africa', EG: 'Egypt', ID: 'Indonesia', TH: 'Thailand',
};

const CORS_ENABLED_DOMAINS = [
  'imgproxy.windy.com',
  'amazonaws.com',
  'cloudfront.net',
  'images.data.gov.sg',
  'nzta.govt.nz'
];

function isFeedWorking(cam: CameraFeature): boolean {
  if (cam.properties.streamUrl && cam.properties.streamUrl.trim()) return true;
  return !!cam.properties.directEligible;
}

const GLOBE_IS_LIVE: ExpressionSpecification = ['==', ['get', 'live'], 1];

function formatLocation(cam: CameraFeature): string {
  const { city, country } = cam.properties;
  const countryName = COUNTRY_NAMES[country] || country;
  if (!city || city === 'British Columbia') return countryName;
  return `${city} · ${countryName}`;
}

function parseProgress(line: string): { plugin: string; pct: number; eta: string } | null {
  if (!line || !line.includes('[PROGRESS]')) return null;
  const plugin = line.match(/\[PROGRESS\]\s+(\S+)/)?.[1] ?? '';
  const pct = line.match(/(\d+)%/)?.[1];
  const eta = line.match(/eta\s+(\S+)/)?.[1] ?? '—';
  if (pct === undefined) return null;
  return { plugin, pct: Math.min(100, Math.max(0, parseInt(pct, 10))), eta };
}

function App() {
  const [data, setData] = useState<CoreData | null>(null);
  const [labels, setLabels] = useState<LabelData | null>(null);
  const chunksRef = useRef(new window.Map<number, DetailChunk>());
  const [selectedCamera, setSelectedCamera] = useState<CameraFeature | null>(null);
  const [hovered, setHovered] = useState<CameraFeature | null>(null);
  const hoveredIdxRef = useRef(-1);
  const didLoadRef = useRef(false);
  const coordRef = useRef<HTMLSpanElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [imgCacheBust, setImgCacheBust] = useState(Date.now());
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [imgLoaded, setImgLoaded] = useState(false);
  const [isHudMinimized, setIsHudMinimized] = useState(false);
  const [initialView, setInitialView] = useState(INITIAL_VIEW_STATE);
  const viewRef = useRef(INITIAL_VIEW_STATE);
  const zoomRef = useRef<HTMLSpanElement | null>(null);
  const globeRef = useRef<{ getMap?: () => { jumpTo: (o: object) => void } } | null>(null);
  const [liveWindyUrl, setLiveWindyUrl] = useState<string | null>(null);
  const [hlsFailed, setHlsFailed] = useState(false);
  const [staticFeedFailed, setStaticFeedFailed] = useState(false);
  const [imgLastLoaded, setImgLastLoaded] = useState<Date | null>(null);
  const [lastImageHash, setLastImageHash] = useState<string | null>(null);
  const [use24Hour, setUse24Hour] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [nodeOpacity, setNodeOpacity] = useState(0.8);
  const [bins, setBins] = useState<BinResult | null>(null);
  const [zoomLevel, setZoomLevel] = useState(Math.min(THIN_MAX_ZOOM, Math.floor(INITIAL_VIEW_STATE.zoom)));
  const zoomLevelRef = useRef(zoomLevel);
  const binWorkerRef = useRef<Worker | null>(null);
  const binReqRef = useRef(0);
  const [showBorders, setShowBorders] = useState(false);
  const [filterCountries, setFilterCountries] = useState<string[]>([]);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const [syncServerUp, setSyncServerUp] = useState<boolean | null>(null);
  const [syncTarget, setSyncTarget] = useState<string | null>(null);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<{ plugin: string; pct: number; eta: string } | null>(null);
  const syncLogRef = useRef<HTMLDivElement | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: !use24Hour
    });
  };

  const trackView = (v: typeof INITIAL_VIEW_STATE) => {
    viewRef.current = v;
    if (zoomRef.current) zoomRef.current.textContent = `${(v.zoom * 10).toFixed(1)}%`;
    const z = Math.min(THIN_MAX_ZOOM, Math.floor(v.zoom));
    if (z !== zoomLevelRef.current) {
      zoomLevelRef.current = z;
      setZoomLevel(z);
    }
  };

  useEffect(() => { trackView(viewRef.current); });

  useEffect(() => {
    const p = viewRef.current;
    const v = {
      latitude: Number.isFinite(p.latitude) ? p.latitude : 38,
      longitude: Number.isFinite(p.longitude) ? p.longitude : -95,
      zoom: Number.isFinite(p.zoom) ? p.zoom : 1.5,
      pitch: Number.isFinite(p.pitch) ? p.pitch : 0,
      bearing: Number.isFinite(p.bearing) ? p.bearing : 0,
    };
    trackView(v);
    setInitialView(v);
  }, [is3D]);

  const jumpTo = (v: typeof INITIAL_VIEW_STATE) => {
    trackView(v);
    setInitialView(v);
    globeRef.current?.getMap?.()?.jumpTo({ center: [v.longitude, v.latitude], zoom: v.zoom });
  };

  const chunkFor = async (d: CoreData, i: number): Promise<DetailChunk | null> => {
    const n = Math.floor(i / d.chunk);
    const cached = chunksRef.current.get(n);
    if (cached) return cached;
    try {
      const c: DetailChunk = await fetch(
        `/cameras.detail/${n}.json?v=${encodeURIComponent(d.generated)}`
      ).then(r => r.json());
      chunksRef.current.set(n, c);
      return c;
    } catch {
      return null;
    }
  };

  const selectCamera = async (i: number) => {
    if (!data) return;
    const cam = camAt(data, i, labels, await chunkFor(data, i));
    setSelectedCamera(cam);
    setHlsFailed(false);
    return cam;
  };

  const openRandomCamera = async () => {
    if (!data || filteredIndices.length === 0) return;
    const i = filteredIndices[Math.floor(Math.random() * filteredIndices.length)];
    const cam = await selectCamera(i);

    if (cam && cam.geometry.coordinates[0] && cam.geometry.coordinates[1]) {
      jumpTo({
        ...viewRef.current,
        longitude: cam.geometry.coordinates[0],
        latitude: cam.geometry.coordinates[1],
        zoom: Math.max(viewRef.current.zoom, 10)
      });
    }
  };

  const loadData = (bust = false) => {
    setLoading(true);
    const q = bust ? `?_t=${Date.now()}` : '';
    if (bust) chunksRef.current.clear();
    fetch(`/cameras.core.json${q}`)
      .then(r => r.json())
      .then((d: CoreData) => {
        d.lon = Float32Array.from(d.lon) as unknown as number[];
        d.lat = Float32Array.from(d.lat) as unknown as number[];
        setData(d);
        setLoading(false);
        fetch(`/cameras.labels.json${q}`)
          .then(r => r.json())
          .then(setLabels)
          .catch(() => {});
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    if (didLoadRef.current) return;
    didLoadRef.current = true;
    loadData();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${SYNC_SERVER}/api/health`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(() => { if (!cancelled) setSyncServerUp(true); })
      .catch(() => { if (!cancelled) setSyncServerUp(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!isSettingsOpen) return;
    let cancelled = false;
    fetch(`${SYNC_SERVER}/api/health`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(() => { if (!cancelled) setSyncServerUp(true); })
      .catch(() => { if (!cancelled) setSyncServerUp(false); });
    return () => { cancelled = true; };
  }, [isSettingsOpen]);

  const resetSync = () => {
    setSyncStatus('idle'); setSyncLog([]); setSyncSummary(null); setSyncTarget(null);
    setSyncProgress(null);
  };

  const cancelScrape = () => { syncAbortRef.current?.abort(); };

  const runScrape = async (target: string) => {
    const ctrl = new AbortController();
    syncAbortRef.current = ctrl;
    setSyncTarget(target);
    setSyncStatus('running');
    setSyncLog([]);
    setSyncSummary(null);
    setSyncProgress(null);
    try {
      const res = await fetch(`${SYNC_SERVER}/api/scrape`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
        signal: ctrl.signal,
      });
      if (res.status === 409) {
        setSyncStatus('error'); setSyncSummary('A sync is already running.'); setSyncTarget(null); return;
      }
      if (!res.ok || !res.body) throw new Error('server error');
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const l of lines) {
          if (!l.trim()) continue;
          let ev: { type: string; line?: string; message?: string; code?: number; before?: number; after?: number; delta?: number };
          try { ev = JSON.parse(l); } catch { continue; }
          if (ev.type === 'log') {
            const prog = parseProgress(ev.line as string);
            if (prog) {
              setSyncProgress(prog);
            } else {
              setSyncLog(prev => [...prev.slice(-400), ev.line as string]);
            }
          } else if (ev.type === 'done') {
            const d = ev.delta;
            const sign = d != null && d >= 0 ? '+' : '';
            setSyncSummary(
              `${(ev.before ?? 0).toLocaleString()} → ${(ev.after ?? 0).toLocaleString()}` +
              (d != null ? ` (${sign}${d.toLocaleString()})` : '')
            );
            if (ev.code === 0) setSyncProgress(p => (p ? { ...p, pct: 100, eta: '0s' } : p));
            setSyncStatus(ev.code === 0 ? 'done' : 'error');
          } else if (ev.type === 'error') {
            setSyncSummary(ev.message ?? 'Scraper error'); setSyncStatus('error');
          }
        }
      }
      setSyncTarget(null);
    } catch {
      if (ctrl.signal.aborted) {
        resetSync();
      } else {
        setSyncStatus('error');
        setSyncSummary('Lost connection to the local server.');
        setSyncTarget(null);
      }
    }
  };

  useEffect(() => {
    if (syncLogRef.current) syncLogRef.current.scrollTop = syncLogRef.current.scrollHeight;
  }, [syncLog]);

  const mapStyle = useMemo(() => "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json", []);

  const countryNameFor = (code: string, source: string) => {
    const rawCountry = (code || '').toUpperCase();
    const src = (source || '').toLowerCase();
    const isUS = rawCountry === 'US' || rawCountry === 'USA' ||
                 src.includes('caltrans') || src.includes('road511') ||
                 src.includes('nyc_dot') || src.includes('iowa_dot');
    if (isUS) return 'United States';
    const key = (code || 'unknown').toUpperCase();
    if (MANUAL_OVERRIDES[key]) return MANUAL_OVERRIDES[key];
    const resolved = countries.getName(key, 'en');
    if (resolved) return resolved;
    return key.length <= 3 ? key : 'Global Sector';
  };

  const countryStats = useMemo(() => {
    if (!data) return [] as [string, number][];
    const stats: Record<string, number> = {};
    for (let i = 0; i < data.count; i++) {
      const name = countryNameFor(data.ccDict[data.cc[i]], data.srcDict[data.src[i]]);
      stats[name] = (stats[name] || 0) + 1;
    }
    return Object.entries(stats).sort((a, b) => b[1] - a[1]);
  }, [data]);

  const filteredIndices = useMemo(() => {
    if (!data) return [] as number[];
    const idx: number[] = [];
    const active = new Set(filterCountries);
    for (let i = 0; i < data.count; i++) {
      if (!data.live[i] && data.de[i] !== 1) continue;
      if (active.size === 0 ||
          active.has(countryNameFor(data.ccDict[data.cc[i]], data.srcDict[data.src[i]]))) {
        idx.push(i);
      }
    }
    return idx;
  }, [data, filterCountries]);

  const camerasGeoJson = useMemo(() => {
    if (!data || !is3D) return { type: 'FeatureCollection' as const, features: [] as any[] };
    return {
      type: 'FeatureCollection' as const,
      features: filteredIndices.map(i => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [data.lon[i], data.lat[i]] },
        properties: { i, live: data.live[i] },
      })),
    };
  }, [data, is3D, filteredIndices]);

  const hoveredGeoJson = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: hovered ? [hovered] : []
  }), [hovered]);

  const selectedGeoJson = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: selectedCamera ? [selectedCamera] : []
  }), [selectedCamera]);

  useEffect(() => {
    if (!selectedCamera || selectedCamera.properties.streamUrl) return;
    const ms = refreshIntervalMs(selectedCamera);
    refreshTimer.current = setInterval(() => {
      setImgCacheBust(Date.now());
      setLastRefresh(new Date());
      setImgLoaded(false);
    }, ms);
    return () => { if (refreshTimer.current) clearInterval(refreshTimer.current); };
  }, [selectedCamera?.properties.id]);

  useEffect(() => {
    setImgLoaded(false);
    setImgCacheBust(Date.now());
    setLiveWindyUrl(null);
    setHlsFailed(false);
    setStaticFeedFailed(false);
    setImgLastLoaded(null);
    setLastImageHash(null);

    if (selectedCamera?.properties.source === 'windy') {
      const camId = selectedCamera.properties.id.replace('windy_', '');
      const apiKey = import.meta.env.VITE_WINDY_API_KEY;

      if (apiKey) {
        fetch(`https://api.windy.com/webcams/api/v3/webcams/${camId}?include=images`, {
          headers: { 'x-windy-api-key': apiKey }
        })
          .then(r => r.json())
          .then(json => {
            const images = json.images || {};
            const liveUrl = (images.current && images.current.preview) || (images.daylight && images.daylight.preview);
            if (liveUrl) setLiveWindyUrl(liveUrl);
          })
          .catch(e => console.error("Failed to fetch live windy token:", e));
      }
    }
  }, [selectedCamera?.properties.id]);

  const manualRefresh = () => {
    setImgCacheBust(Date.now());
    setLastRefresh(new Date());
    setImgLoaded(false);

    if (selectedCamera?.properties.source === 'windy') {
      const camId = selectedCamera.properties.id.replace('windy_', '');
      const apiKey = import.meta.env.VITE_WINDY_API_KEY;
      if (apiKey) {
        fetch(`https://api.windy.com/webcams/api/v3/webcams/${camId}?include=images`, {
          headers: { 'x-windy-api-key': apiKey }
        })
          .then(r => r.json())
          .then(json => {
            const images = json.images || {};
            const liveUrl = (images.current && images.current.preview) || (images.daylight && images.daylight.preview);
            if (liveUrl) setLiveWindyUrl(liveUrl);
          })
          .catch(e => console.error("Failed to fetch live windy token:", e));
      }
    }
  };

  const getLiveUrl = (url: string) => {
    if (selectedCamera?.properties.source === 'windy') {
      if (liveWindyUrl) return liveWindyUrl;
    }

    if (!url) return '';
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}_t=${imgCacheBust}`;
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    setImgLoaded(true);
    const img = e.target as HTMLImageElement;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 16, 16);
        const fingerprint = canvas.toDataURL('image/jpeg', 0.1);

        if (fingerprint !== lastImageHash) {
          setLastImageHash(fingerprint);
          setImgLastLoaded(new Date());
        }
      }
    } catch {
      setImgLastLoaded(new Date());
    }
  };

  const writeCoord = (lng: number, lat: number) => {
    if (coordRef.current) coordRef.current.textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  };

  const pickNear = (e: MapMouseEvent) => {
    const exact = (e as MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown>; geometry?: unknown }> }).features?.[0];
    if (exact) return exact;
    const { x, y } = e.point;
    const near = e.target.queryRenderedFeatures(
      [[x - PICK_RADIUS_PX, y - PICK_RADIUS_PX], [x + PICK_RADIUS_PX, y + PICK_RADIUS_PX]],
      { layers: ['camera-points'] }
    );
    let best = undefined, bestDist = PICK_RADIUS_PX ** 2;
    for (const f of near) {
      const p = e.target.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
      const dist = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (dist < bestDist) { bestDist = dist; best = f; }
    }
    return best;
  };

  const onMapClick = (e: MapMouseEvent) => {
    const feature = pickNear(e);
    if (feature && data) {
      const i = feature.properties?.i;
      if (typeof i === 'number') selectCamera(i);
    }
  };

  const onMapMouseMove = (e: MapMouseEvent) => {
    const feature = (e as MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown>; geometry?: unknown }> }).features?.[0];
    const idx = feature && data ? (feature.properties?.i ?? -1) : -1;
    if (idx !== hoveredIdxRef.current) {
      hoveredIdxRef.current = idx;
      setHovered(idx >= 0 && data ? camAt(data, idx, labels, null) : null);
    }
    if (e.lngLat && Number.isFinite(e.lngLat.lng) && Number.isFinite(e.lngLat.lat)) {
      writeCoord(e.lngLat.lng, e.lngLat.lat);
    }
    e.target.getCanvas().style.cursor = 'none';
  };

  const { liveIdx, stillIdx } = useMemo(() => {
    const live: number[] = [], still: number[] = [];
    if (data) for (const i of filteredIndices) (data.live[i] ? live : still).push(i);
    return { liveIdx: live, stillIdx: still };
  }, [data, filteredIndices]);

  useEffect(() => {
    const w = new Worker(new URL('./binWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ reqId: number } & BinResult>) => {
      if (e.data.reqId === binReqRef.current) setBins({ still: e.data.still, live: e.data.live });
    };
    binWorkerRef.current = w;
    return () => { w.terminate(); binWorkerRef.current = null; };
  }, []);

  useEffect(() => {
    if (data && binWorkerRef.current) {
      binWorkerRef.current.postMessage({ type: 'init', lon: data.lon, lat: data.lat });
    }
  }, [data]);

  useEffect(() => {
    if (!data || !binWorkerRef.current) return;
    if (zoomLevel >= THIN_MAX_ZOOM) { setBins(null); return; }
    const reqId = ++binReqRef.current;
    binWorkerRef.current.postMessage({
      type: 'bin', reqId, zoom: zoomLevel + 1, dpr: window.devicePixelRatio || 1,
      still: stillIdx, live: liveIdx,
    });
  }, [data, zoomLevel, stillIdx, liveIdx]);

  const stillAlpha = nodeOpacity * 0.85;
  const liveAlpha = Math.min(1, nodeOpacity * 1.15);

  const stackedAlpha = (a: number, n: number) => Math.round(255 * (1 - Math.pow(1 - a, n)));

  const deckLayers = [
    new ScatterplotLayer<number>({
      id: 'deck-still',
      data: bins ? bins.still.idx : stillIdx,
      getPosition: (i: number) => (data ? [data.lon[i], data.lat[i]] : [0, 0]),
      getFillColor: bins
        ? (_: number, info: { index: number }) =>
          [0, 229, 255, stackedAlpha(stillAlpha, bins.still.count[info.index])]
        : [0, 229, 255],
      getRadius: 3000,
      radiusMinPixels: bins ? 0.7 * BIN_RADIUS_BOOST : 0.7,
      radiusMaxPixels: 5,
      opacity: bins ? 1 : stillAlpha,
      updateTriggers: { getFillColor: [bins, stillAlpha] },
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 255]
    }),
    new ScatterplotLayer<number>({
      id: 'deck-live',
      data: bins ? bins.live.idx : liveIdx,
      getPosition: (i: number) => (data ? [data.lon[i], data.lat[i]] : [0, 0]),
      getFillColor: bins
        ? (_: number, info: { index: number }) =>
          [0, 255, 136, stackedAlpha(liveAlpha, bins.live.count[info.index])]
        : [0, 255, 136],
      getRadius: 4500,
      radiusMinPixels: bins ? 1.3 * BIN_RADIUS_BOOST : 1.3,
      radiusMaxPixels: 8,
      opacity: bins ? 1 : liveAlpha,
      updateTriggers: { getFillColor: [bins, liveAlpha] },
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 255]
    }),
    ...(selectedCamera ? [
      new ScatterplotLayer<CameraFeature>({
        id: 'camera-highlight',
        data: [selectedCamera],
        getPosition: d => d.geometry.coordinates,
        getFillColor: [255, 60, 60, 0],
        getLineColor: [255, 60, 60, 255],
        lineWidthMinPixels: 1.5,
        getRadius: 8000,
        radiusMinPixels: 10,
        radiusMaxPixels: 16,
        stroked: true,
        filled: true,
        updateTriggers: { getPosition: selectedCamera }
      })
    ] : [])
  ];

  const counts = { live: liveIdx.length, still: stillIdx.length };

  const feedUrl = selectedCamera?.properties.feedUrl ?? '';
  const streamUrl = selectedCamera?.properties.streamUrl ?? '';
  const hasStream = !!(streamUrl) && !hlsFailed;
  const isIframe = selectedCamera?.properties.feedType === 'iframe';
  const isTxdotJson = selectedCamera?.properties.feedType === 'txdot-json';
  const feedWorks = (selectedCamera ? isFeedWorking(selectedCamera) : false) && !staticFeedFailed;

  return (
    <div className="w-full h-screen relative bg-[#111419] overflow-hidden font-sans cursor-none">
      <style>{scrollbarStyles}</style>
      {is3D ? (
        <MapGL
          key="globe-map"
          ref={globeRef as never}
          initialViewState={initialView}
          onMove={e => {
            if (e.viewState && Number.isFinite(e.viewState.latitude) && Number.isFinite(e.viewState.longitude)) {
              trackView(e.viewState);
            }
          }}
          mapStyle={mapStyle}
          projection={{ type: 'globe' }}
          onClick={onMapClick}
          onMouseMove={onMapMouseMove}
          onMouseLeave={() => {
            hoveredIdxRef.current = -1;
            setHovered(null);
            if (coordRef.current) coordRef.current.textContent = '—';
          }}
          interactiveLayerIds={['camera-points']}
        >
          <Source id="cameras-source" type="geojson" data={camerasGeoJson}>
            <Layer
              id="camera-points"
              type="circle"
              paint={{
                'circle-radius': [
                  'interpolate', ['linear'], ['zoom'],
                  2, ['case', GLOBE_IS_LIVE, 1.8, 1.0],
                  6, ['case', GLOBE_IS_LIVE, 3.4, 2.2],
                  10, ['case', GLOBE_IS_LIVE, 6, 4],
                  14, ['case', GLOBE_IS_LIVE, 8, 5.5]
                ],
                'circle-color': [
                  'case',
                  GLOBE_IS_LIVE,
                  '#00ff88',
                  '#00e5ff'
                ],
                'circle-opacity': [
                  'case',
                  GLOBE_IS_LIVE,
                  Math.min(1, nodeOpacity * 1.15),
                  nodeOpacity * 0.85
                ],
                'circle-pitch-alignment': 'map',
                'circle-pitch-scale': 'map'
              }}
            />
          </Source>
          {selectedCamera && (
            <Source id="selected-source" type="geojson" data={selectedGeoJson}>
              <Layer
                id="selected-highlight"
                type="circle"
                paint={{
                  'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    2, 12,
                    10, 20
                  ],
                  'circle-color': 'rgba(255, 60, 60, 0)',
                  'circle-stroke-width': 2,
                  'circle-stroke-color': '#ff3c3c',
                  'circle-opacity': 1,
                  'circle-pitch-alignment': 'map'
                }}
              />
            </Source>
          )}
          {hovered && (
            <Source id="hovered-source" type="geojson" data={hoveredGeoJson}>
              <Layer
                id="hover-highlight"
                type="circle"
                paint={{
                  'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    2, 2,
                    10, 6,
                    14, 8
                  ],
                  'circle-color': '#ffffff',
                  'circle-stroke-width': 1,
                  'circle-stroke-color': '#ffffff',
                  'circle-opacity': 1,
                  'circle-pitch-alignment': 'map'
                }}
              />
            </Source>
          )}
          {showBorders && (
            <Source id="borders" type="geojson" data="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson">
              <Layer
                id="country-borders"
                type="line"
                paint={{
                  'line-color': '#ffab00',
                  'line-width': 2.5,
                  'line-opacity': 0.8
                }}
              />
            </Source>
          )}
        </MapGL>
      ) : (
        <DeckGL
          key="tactical-deck"
          initialViewState={initialView}
          onViewStateChange={e => {
            if (e.viewState && 'latitude' in e.viewState && 'longitude' in e.viewState && Number.isFinite(e.viewState.latitude) && Number.isFinite(e.viewState.longitude)) {
              trackView({
                longitude: e.viewState.longitude,
                latitude: e.viewState.latitude,
                zoom: e.viewState.zoom ?? viewRef.current.zoom,
                pitch: e.viewState.pitch ?? viewRef.current.pitch,
                bearing: e.viewState.bearing ?? viewRef.current.bearing
              });
            }
          }}
          controller={true}
          layers={deckLayers}
          pickingRadius={PICK_RADIUS_PX}
          onHover={({ object, coordinate }) => {
            const idx = (object as number | null) ?? -1;
            if (idx !== hoveredIdxRef.current) {
              hoveredIdxRef.current = idx;
              setHovered(idx >= 0 && data ? camAt(data, idx, labels, null) : null);
            }
            if (coordinate) writeCoord((coordinate as number[])[0], (coordinate as number[])[1]);
          }}
          onClick={({ object }) => {
            const i = object as number | null;
            if (i != null) selectCamera(i);
          }}
          getCursor={() => 'none'}
        >
          <MapGL
            key="mercator-map"
            mapStyle={mapStyle}
            projection={{ type: 'mercator' }}
          >
            {showBorders && (
              <Source id="borders-2d" type="geojson" data="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson">
                <Layer
                  id="country-borders-2d"
                  type="line"
                  paint={{
                    'line-color': '#ffab00',
                    'line-width': 2.0,
                    'line-opacity': 0.7
                  }}
                />
              </Source>
            )}
          </MapGL>
        </DeckGL>
      )}

      <div className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.7) 100%)' }} />

      {data && (
        <div className="absolute bottom-8 left-8 z-30 pointer-events-none">
          <div className="bg-[#05090C]/70 backdrop-blur-xl rounded-xl border border-white/10 px-6 py-4 flex flex-col gap-2 shadow-2xl">
            <div className="flex items-center gap-4">
              <Scan className="w-5 h-5 text-[#00e5ff]" />
              <span ref={coordRef} className="text-[#00e5ff] text-base font-mono tracking-widest font-semibold">
                —
              </span>
            </div>
            <div className="flex items-center gap-4 border-t border-white/5 pt-2">
              <Activity className="w-4 h-4 text-gray-500" />
              <span className="text-gray-500 text-xs font-mono uppercase tracking-[0.2em]">
                Zoom: <span ref={zoomRef} className="text-white" />
              </span>
            </div>
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', top: 32, right: 32, zIndex: 30, width: 340 }} className="pointer-events-auto">
        <motion.div
          animate={{ height: isHudMinimized ? 120 : 'auto' }}
          className="bg-[#05090C]/70 backdrop-blur-2xl rounded-3xl border border-white/10 p-8 shadow-2xl relative overflow-hidden"
        >
          <div className="mb-6 flex items-start justify-between">
            <div>
              <h1 className="text-4xl font-extrabold tracking-tighter text-white">ARGUS</h1>
              <div className="flex items-center gap-2 mt-2">
                <Scan className="w-4 h-4 text-[#00e5ff]" />
                <p className="text-xs text-[#00e5ff] font-mono tracking-widest uppercase">Global Network</p>
              </div>
            </div>
            <button
              onClick={() => setIsHudMinimized(!isHudMinimized)}
              className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-gray-400 hover:text-white transition-all outline-none"
            >
              {isHudMinimized ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>

          <AnimatePresence>
            {!isHudMinimized && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className="grid grid-cols-
