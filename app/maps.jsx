"use client";
import React, { useRef, useEffect, useLayoutEffect, useState } from "react";
import {
  PersonStanding,
  Bike,
  CarFront,
  Coffee,
  Trees,
  GraduationCap,
  Dumbbell,
  ShoppingBag,
  MapPin,
  Footprints,
  CircleHelp,
  Zap,
  WifiOff,
  Plus,
  Minus,
  LocateFixed,
  Layers,
  Compass,
  Moon,
  Sun,
  RotateCw,
  Box,
  Map as Flat,
  UsersRound,
} from "lucide-react";
import { active } from "../lib/shared";
const colors = [
  "#ffb5cd",
  "#8bd6ff",
  "#d2baff",
  "#ffc07e",
  "#a8ebc5",
  "#ffda84",
  "#ffa9b8",
  "#abd7ff",
  "#d4bbff",
];
export const tint = (a) => colors[Number(a)] || "#adc9ff";
export function Face({ a, size = 50 }) {
  return (
    <span
      className="face"
      style={{ width: size, height: size, background: tint(a) }}
    >
      <img
        className={String(a).startsWith("data:") ? "photo" : ""}
        alt=""
        draggable="false"
        src={
          String(a).startsWith("data:") ? a : "/assets/a" + (a ?? 0) + ".webp"
        }
      />
    </span>
  );
}
export function Act({ name, size = 15 }) {
  let Icon =
    {
      Walking: Footprints,
      Running: Zap,
      Cycling: Bike,
      "In a vehicle": CarFront,
      Stationary: PersonStanding,
      Offline: WifiOff,
    }[name] || CircleHelp;
  return <Icon size={size} strokeWidth={2.4} />;
}
export const demoPoint = (x, y) => ({
  lat: 12.932 + (0.5 - y) * 0.018,
  lon: 77.61 + (x - 0.5) * 0.018,
});
export const sites = [
  ["Central Park", 0.547, 0.428, Trees, "#1a9852"],
  ["City College", 0.525, 0.239, GraduationCap, "#6366c6"],
  ["Sports Club", 0.209, 0.393, Dumbbell, "#287eb5"],
  ["Bean & Co.", 0.294, 0.745, Coffee, "#b16632"],
  ["Riverside Mall", 0.81, 0.696, ShoppingBag, "#b85180"],
].map(([name, x, y, Icon, color]) => ({
  name,
  ...demoPoint(x, y),
  Icon,
  color,
}));
const scripts = {};
export function loadScript(name) {
  return (scripts[name] ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.onload = resolve;
    s.onerror = () => {
      delete scripts[name];
      reject(Error("Map tools could not load. Check your connection."));
    };
    s.src = "/assets/" + name + ".js";
    document.head.appendChild(s);
  }));
}
const xy = (p) => [p.lon, p.lat],
  yx = (p) => [p.lat, p.lon];
const start = { lat: 12.934, lon: 77.61 };
function drawRoute(m, line) {
  if (!m.isStyleLoaded() && !m.getSource("walk")) return;
  let data = {
    type: "Feature",
    properties: {},
    geometry: { type: "LineString", coordinates: line || [] },
  };
  if (m.getSource("walk")) m.getSource("walk").setData(data);
  else if (line?.length) {
    m.addSource("walk", { type: "geojson", data });
    m.addLayer({
      id: "walk-path",
      type: "line",
      source: "walk",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": 6,
        "line-color": "#225eff",
        "line-dasharray": [1.6, 1.8],
      },
    });
  }
}
function style(m, dark, three) {
  if (!m.getStyle()?.layers) return;
  const layers = m.getStyle().layers,
    block = layers.find(
      (l) => l["source-layer"] === "building" && l.type === "fill",
    );
  if (!block) return;
  if (!m.getLayer("roam-buildings")) {
    m.addLayer(
      {
        id: "roam-buildings",
        type: "fill-extrusion",
        source: block.source,
        "source-layer": "building",
        minzoom: 14,
        paint: {
          "fill-extrusion-color": [
            "match",
            ["%", ["to-number", ["id"], 0], 5],
            0,
            "#f7d7c1",
            1,
            "#b2d9fb",
            2,
            "#ffd4d6",
            3,
            "#d4d3fa",
            "#ffe7bf",
          ],
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 7],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.9,
        },
      },
      layers.find((l) => l.type === "symbol")?.id,
    );
    for (let l of layers) {
      if (l.type === "fill" && l["source-layer"] === "water")
        m.setPaintProperty(l.id, "fill-color", "#82cdf8");
      if (l.type === "fill" && l["source-layer"] === "park")
        m.setPaintProperty(l.id, "fill-color", "#a8e6a2");
    }
  }
  m.setLayoutProperty(
    "roam-buildings",
    "visibility",
    three ? "visible" : "none",
  );
}
export default function MapView({
  demo,
  online,
  pins,
  now,
  focus,
  onPin,
  onPick,
  position,
  route,
  selection,
  locate,
  theme,
  setTheme,
  targets,
}) {
  const root = useRef(),
    el = useRef(),
    api = useRef(),
    layer = useRef(),
    path = useRef(),
    markers = useRef(new Map()),
    demoLayer = useRef(),
    drag = useRef(),
    latest = useRef();
  const [mode, setMode] = useState("init"),
    [layers, setLayers] = useState(false),
    [three, set3] = useState(true),
    [angle, rotate] = useState(0),
    [warn, setWarn] = useState("");
  const cam = useRef({ x: 0.5, y: 0.477, z: 1, b: 0 }),
    matrix = useRef();
  const move = () => {
    const node = root.current;
    if (!node) return;
    const w = node.clientWidth,
      h = node.clientHeight,
      c = cam.current;
    if (demo) {
      const s = Math.max(w * 1.04, Math.min(h * 0.92, w * 1.28)) * c.z,
        a = (c.b * Math.PI) / 180,
        k = latest.current.three ? 1 : 0.89;
      const dx = s * Math.cos(a),
        dy = s * Math.sin(a);
      const pos = (x, y) => [
        w / 2 + (x - c.x) * dx - (y - c.y) * dy,
        h / 2 + ((x - c.x) * dy + (y - c.y) * dx) * k,
      ];
      matrix.current = { s, k, dx, dy };
      const [x, y] = pos(0, 0);
      if (demoLayer.current)
        demoLayer.current.style.transform =
          "matrix(" +
          [dx / 1000, (k * dy) / 1000, -dy / 1000, (dx * k) / 1000, x, y] +
          ")";
      markers.current.forEach((b) => {
        const [x, y] = pos(
          0.5 + (+b.dataset.lon - 77.61) / 0.018,
          0.5 - (+b.dataset.lat - 12.932) / 0.018,
        );
        b.style.transform = "translate(" + x + "px," + y + "px)";
      });
    } else if (api.current) {
      const m = api.current;
      markers.current.forEach((b) => {
        const p = { lat: +b.dataset.lat, lon: +b.dataset.lon };
        const pt = m.easeTo
          ? m.project(xy(p))
          : m.latLngToContainerPoint(yx(p));
        b.style.transform = "translate(" + pt.x + "px," + pt.y + "px)";
      });
    }
  };
  latest.current = { three, theme, route, onPick, selection, position, move };
  useLayoutEffect(() => {
    move();
  });
  useEffect(() => {
    let done = false,
      m,
      timeout,
      ro = new ResizeObserver(() => {
        if (m?.resize) m.resize();
        else m?.invalidateSize?.();
        move();
      });
    ro.observe(root.current);
    setWarn("");
    setMode(demo ? "demo" : "init");
    rotate(0);
    if (demo) return () => ro.disconnect();
    const click = (e) => latest.current.onPick({ lat: e.lat, lon: e.lng });
    const fallback = async () => {
      if (done || m?.latLngToContainerPoint) return;
      clearTimeout(timeout);
      let p = m?.getCenter(),
        z = m?.getZoom();
      m?.remove();
      api.current = null;
      m = null;
      try {
        await loadScript("leaflet");
        if (done) return;
        const L = window.L;
        el.current.replaceChildren();
        el.current.className = "basemap";
        m = L.map(el.current, {
          zoomControl: false,
          attributionControl: online,
          minZoom: 2,
          maxZoom: 20,
        }).setView(
          p ? [p.lat, p.lng] : yx(latest.current.position || start),
          z || 15,
        );
        if (!online) {
          // A local projection and scale with no requests to any tile server.
          L.control.scale({ imperial: false, position: "bottomleft" }).addTo(m);
          const grid = L.gridLayer({ tileSize: 180 });
          grid.createTile = () => L.DomUtil.create("div", "privacy-grid");
          grid.addTo(m);
        } else {
          const t = L.tileLayer(
            "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
              maxZoom: 19,
              attribution:
                '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            },
          ).addTo(m);
          t.on("tileerror", () =>
            setWarn("Map tiles unavailable. Check your connection."),
          );
          t.on("tileload", () => setWarn(""));
        }
        m.on("move zoom resize", move);
        m.on("click", (e) => click(e.latlng));
        api.current = m;
        setMode("flat");
        if (online) set3(false);
        move();
      } catch {
        setWarn("Unable to load map. Please reconnect and reload.");
      }
    };
    (async () => {
      if (!online) return fallback();
      try {
        await loadScript("maplibre-gl");
        if (done) return;
        m = new window.maplibregl.Map({
          container: el.current,
          style: "https://tiles.openfreemap.org/styles/liberty",
          center: xy(latest.current.position || start),
          zoom: 15.8,
          pitch: latest.current.three ? 43 : 0,
          attributionControl: { compact: true },
          maxPitch: 65,
        });
        api.current = m;
        m.on("move", move);
        m.on("click", (e) => click(e.lngLat));
        m.on("rotate", () => rotate(m.getBearing()));
        m.on("load", () => {
          clearTimeout(timeout);
          style(m, latest.current.theme, latest.current.three);
          drawRoute(m, latest.current.route?.line);
          setWarn("");
          move();
        });
        m.on("error", (e) => {
          if (!m?.getStyle?.()?.layers?.length) fallback();
          else if (e.error?.message?.includes("fetch"))
            setWarn("Some map details are unavailable.");
        });
        timeout = setTimeout(() => {
          if (!m?.isStyleLoaded?.()) fallback();
        }, 14000);
        setMode("gl");
      } catch {
        fallback();
      }
    })();
    return () => {
      done = true;
      clearTimeout(timeout);
      ro.disconnect();
      m?.remove();
      if (el.current) {
        el.current.replaceChildren();
        el.current.className = "basemap";
      }
      path.current = null;
      api.current = null;
    };
  }, [demo, online]);
  useEffect(() => {
    if (!focus || mode === "init") return;
    const m = api.current;
    if (demo) {
      const c = cam.current;
      c.x = focus.all?.length ? 0.5 : 0.5 + (focus.lon - 77.61) / 0.018;
      c.y = focus.all?.length ? 0.477 : 0.5 - (focus.lat - 12.932) / 0.018;
      c.z = focus.all?.length ? 1 : 1.24;
      move();
    } else if (m) {
      if (focus.all?.length > 1) {
        if (m.easeTo)
          m.fitBounds(
            focus.all.reduce(
              (b, p) => b.extend(xy(p)),
              new window.maplibregl.LngLatBounds(),
            ),
            {
              padding: Math.min(110, root.current.clientWidth * 0.24),
              maxZoom: 17,
              duration: 550,
            },
          );
        else m.fitBounds(focus.all.map(yx), { padding: [75, 75], maxZoom: 17 });
      } else if (m.easeTo)
        m.easeTo({ center: xy(focus), zoom: focus.zoom || 17, duration: 600 });
      else m.setView(yx(focus), focus.zoom || 17);
    }
  }, [focus, mode]);
  useEffect(() => {
    let m = api.current;
    if (!m || demo) return;
    if (m.easeTo) {
      m.easeTo({ pitch: three ? 43 : 0 });
      style(m, theme, three);
      drawRoute(m, route?.line);
    } else {
      path.current?.remove();
      if (route?.line)
        path.current = window.L.polyline(
          route.line.map(([x, y]) => [y, x]),
          { color: "#3067fa", weight: 6 },
        ).addTo(m);
    }
  }, [route, mode, three, demo]);
  function zoom(n) {
    if (demo) {
      const c = cam.current;
      c.z = Math.max(0.67, Math.min(3.5, c.z * (n > 0 ? 1.22 : 0.82)));
      move();
    } else n > 0 ? api.current?.zoomIn() : api.current?.zoomOut();
  }
  function turn(n) {
    if (demo) {
      cam.current.b = n;
      rotate(n);
      move();
    } else api.current?.rotateTo?.(n);
  }
  const pointers = useRef(new Map());
  function down(e) {
    if (!demo || e.target.closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, e);
    const [a, b] = Array.from(pointers.current.values());
    drag.current = {
      x: a.clientX,
      y: a.clientY,
      ...(b
        ? { len: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
        : {}),
      cam: { ...cam.current },
    };
  }
  function pan(e) {
    const d = drag.current;
    if (!d || !demo) return;
    pointers.current.set(e.pointerId, e);
    const [a, b] = Array.from(pointers.current.values()),
      c = cam.current;
    if (b && d.len)
      c.z = Math.min(
        3.5,
        Math.max(
          0.67,
          (d.cam.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) /
            d.len,
        ),
      );
    else {
      const { s, k, dx, dy } = matrix.current,
        u = a.clientX - d.x,
        v = (a.clientY - d.y) / k;
      c.x = Math.max(0, Math.min(1, d.cam.x - (u * dx + v * dy) / (s * s)));
      c.y = Math.max(0, Math.min(1, d.cam.y - (v * dx - u * dy) / (s * s)));
    }
    move();
  }
  const place = (id, p, children) => (
    <div
      className="mark"
      data-lat={p.lat}
      data-lon={p.lon}
      key={id}
      ref={(n) => {
        if (n) markers.current.set(id, n);
        else markers.current.delete(id);
      }}
    >
      {children}
    </div>
  );
  const [picker, pick] = useState(false);
  const all = () => {
    let pts = pins.map((f) => f.fix);
    if (pts.length) targets({ ...pts[0], all: pts });
    else locate();
  };
  return (
    <div className={"canvas " + (demo ? "sample " : "") + mode} ref={root}>
      <div
        ref={el}
        className="basemap"
        onPointerDown={down}
        onPointerMove={pan}
        onLostPointerCapture={(e) => {
          drag.current = null;
          pointers.current.clear();
        }}
        onWheel={(e) => {
          if (demo) zoom(-e.deltaY);
        }}
      />
      {demo && (
        <div className="art" ref={demoLayer}>
          {Array.from({ length: 9 }, (_, i) => (
            <div
              key={i}
              style={{
                left: ((i % 3) - 1) * 100 + "%",
                top: (Math.floor(i / 3) - 1) * 100 + "%",
                transform:
                  "scale(" +
                  (i % 3 === 1 ? 1 : -1) +
                  "," +
                  (Math.floor(i / 3) === 1 ? 1 : -1) +
                  ")",
              }}
            />
          ))}
        </div>
      )}
      {demo &&
        sites.map((p) =>
          place(
            p.name,
            p,
            <button
              className="poi"
              style={{ color: p.color }}
              onClick={() => onPick(p)}
            >
              <p.Icon size={18} fill="currentColor" stroke="white" />
              {p.name}
            </button>,
          ),
        )}
      {selection &&
        place(
          "spot",
          selection,
          <button className="spot" onClick={() => onPick(selection)}>
            <MapPin fill="#ff5f55" color="white" size={42} />
          </button>,
        )}
      {pins.map((f, i) =>
        place(
          f.id,
          f.fix,
          <button
            className={
              "pin " +
              (f.self ? "self " : "") +
              (!active(f, now) ? "stale" : "")
            }
            onClick={() => onPin(f)}
            aria-label={"Find " + f.name}
            style={{
              "--accent": f.self ? "#2463fa" : tint(f.avatar),
              "--lag": -i * 0.37 + "s",
            }}
          >
            <span
              className="bubble"
              data-move={active(f, now) ? f.fix.activity : "Offline"}
            >
              <Face a={f.avatar} size={57} />
              {!f.self && (
                <span className="motion">
                  <Act
                    name={active(f, now) ? f.fix.activity : "Offline"}
                    size={15}
                  />
                </span>
              )}
            </span>
            <strong>
              {f.self ? "You" : f.name.split(" ")[0]}
              {!active(f, now) && " · Offline"}
            </strong>
            <i />
          </button>,
        ),
      )}
      {warn && <div className="warning">{warn}</div>}
      <div className="tools">
        {mode !== "flat" && (
          <button title="Reset north" onClick={() => turn(0)}>
            <Compass
              size={24}
              style={{ transform: "rotate(" + -angle + "deg)" }}
            />
          </button>
        )}
        <button title="Map layers" onClick={() => setLayers(!layers)}>
          <Layers />
        </button>
        <div className="zoom">
          <button title="Zoom in" onClick={() => zoom(1)}>
            <Plus />
          </button>
          <button title="Zoom out" onClick={() => zoom(-1)}>
            <Minus />
          </button>
        </div>
        <button className="blue" title="My location" onClick={locate}>
          <LocateFixed />
        </button>
      </div>
      {layers && (
        <div className="layerbox pop">
          <b>Map settings</b>
          <button
            onClick={() => {
              all();
              setLayers(false);
            }}
          >
            <UsersRound />
            Fit everyone
          </button>
          {mode !== "flat" && (
            <>
              <button onClick={() => set3(!three)}>
                {three ? <Flat /> : <Box />}Switch to {three ? "2D" : "3D"}
              </button>
              <button onClick={() => turn(angle + 45)}>
                <RotateCw />
                Rotate 45°
              </button>
            </>
          )}
          <button onClick={() => setTheme(!theme)}>
            {theme ? <Sun /> : <Moon />}
            {theme ? "Light" : "Dark"} mode
          </button>
          <button onClick={() => setLayers(false)}>Done</button>
        </div>
      )}
    </div>
  );
}
