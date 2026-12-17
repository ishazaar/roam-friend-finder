import { useRef, useState, useEffect } from "react";
import { distance, smooth } from "../lib/shared";
export function useDevice(tell, center, labels = false) {
  const allowLabels = useRef(false),
    lookup = useRef(null),
    motionFn = useRef();
  allowLabels.current = labels;
  function stopLabels() {
    allowLabels.current = false;
    lookup.current?.abort();
    lastGeo.current = null;
    last.current = 0;
    if (latest.current?.label) {
      const { label, ...clean } = latest.current;
      latest.current = clean;
      setFix(clean);
    }
  }
  useEffect(() => {
    if (!labels) stopLabels();
    else if (latest.current) resolveLabel(latest.current, gen.current);
  }, [labels]);

  const [fix, setFix] = useState(null),
    [tracking, setTracking] = useState(false),
    [pending, setPending] = useState(false);
  const watch = useRef(null),
    gen = useRef(0),
    latest = useRef(),
    battery = useRef(),
    steps = useRef(0),
    last = useRef(0),
    lastGeo = useRef(),
    ongoing = useRef(false);
  function reset() {
    gen.current++;
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setTracking(false);
    setPending(false);
    latest.current = null;
    setFix(null);
    lookup.current?.abort();
    lastGeo.current = null;
    last.current = 0;
    if (motionFn.current)
      window.removeEventListener("devicemotion", motionFn.current);
  }
  useEffect(() => () => reset(), []);
  function motion(e) {
    const a = e.acceleration;
    if (a && Math.hypot(a.x, a.y, a.z) > 4) steps.current = Date.now();
  }
  async function resolveLabel(p, g) {
    if (
      !allowLabels.current ||
      ongoing.current ||
      p.acc > 45 ||
      (lastGeo.current && distance(lastGeo.current, p) < 45) ||
      Date.now() - last.current < 45000
    )
      return;
    ongoing.current = true;
    last.current = Date.now();
    const abort = new AbortController();
    lookup.current = abort;
    const timeout = setTimeout(() => abort.abort(), 7000);
    try {
      const res = await fetch(
        "https://photon.komoot.io/reverse?lat=" +
          p.lat.toFixed(5) +
          "&lon=" +
          p.lon.toFixed(5) +
          "&limit=4",
        {
          signal: abort.signal,
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      const list = (await res.json()).features || [];
      let pick = list
        .map((f) => ({
          ...f.properties,
          d: distance(p, {
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
          }),
        }))
        .filter((f) => f.name && f.d < Math.max(40, p.acc + 16))
        .sort((a, b) => a.d - b.d)[0];
      if (
        allowLabels.current &&
        !abort.signal.aborted &&
        gen.current === g &&
        latest.current &&
        distance(latest.current, p) < 45 &&
        pick
      ) {
        lastGeo.current = { ...p, label: pick.name };
        latest.current = { ...latest.current, label: pick.name };
        setFix(latest.current);
      }
    } catch {
    } finally {
      clearTimeout(timeout);
      ongoing.current = false;
    }
  }
  function locate() {
    if (!navigator.geolocation || !window.isSecureContext) {
      tell("Location requires HTTPS or localhost. Open Roam in your browser.");
      return;
    }
    if (
      watch.current != null &&
      latest.current &&
      Date.now() - latest.current.t < 60000
    ) {
      center(latest.current);
      return;
    }
    reset();
    const g = gen.current;
    setPending(true);
    let first = true;
    navigator
      .getBattery?.()
      .then((b) => (battery.current = b))
      .catch(() => {});
    motionFn.current = motion;
    if (window.DeviceMotionEvent) {
      if (typeof DeviceMotionEvent.requestPermission === "function")
        DeviceMotionEvent.requestPermission()
          .then((v) => {
            if (g === gen.current && v === "granted")
              window.addEventListener("devicemotion", motion);
          })
          .catch(() => {});
      else window.addEventListener("devicemotion", motion);
    }
    const handle = (pos) => {
      if (g !== gen.current) return;
      const {
        latitude: lat,
        longitude: lon,
        accuracy: acc,
        speed: s,
      } = pos.coords;
      if (pos.timestamp <= latest.current?.t || !Number.isFinite(acc)) return;
      let p = smooth(
        {
          lat,
          lon,
          acc,
          speed: s != null && s >= 0 ? s * 3.6 : null,
          t: Math.round(pos.timestamp),
          battery: battery.current
            ? Math.round(battery.current.level * 100)
            : null,
        },
        latest.current,
        Date.now() - steps.current < 2500,
      );
      if (
        allowLabels.current &&
        lastGeo.current &&
        distance(p, lastGeo.current) < 45 &&
        p.acc <= 45
      )
        p.label = lastGeo.current.label;
      latest.current = p;
      setFix(p);
      setPending(false);
      setTracking(true);
      if (first) {
        first = false;
        center(p);
        tell("Located this device · ±" + Math.ceil(p.acc) + " m");
      }
      resolveLabel(p, g);
    };
    const failed = (e) => {
      if (g !== gen.current) return;
      setPending(false);
      if (e.code === 1) {
        reset();
        tell(
          "Location blocked. Allow it in browser and device settings, then try again.",
        );
      } else
        tell(
          "Waiting for location. Check that GPS or Wi-Fi is on, then retry.",
        );
    };
    const opts = { enableHighAccuracy: true, maximumAge: 0, timeout: 18000 };
    watch.current = navigator.geolocation.watchPosition(handle, failed, opts);
    if (window.RoamNative) window.RoamNative.ready();
    const timer = setInterval(() => {
      if (gen.current !== g) {
        clearInterval(timer);
        return;
      }
      if (
        document.visibilityState === "visible" &&
        Date.now() - (latest.current?.t || 0) > 18000
      )
        navigator.geolocation.getCurrentPosition(handle, failed, opts);
    }, 20000);
  }
  return { fix, locate, reset, tracking, pending, stopLabels };
}
export async function request(x) {
  const signing = x.op === "signup" || x.op === "login";
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    signing || x.op === "register" ? 28000 : 23000,
  );
  try {
    const res = await fetch("/api/roam", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(x),
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!data || (!res.ok && !data.signin))
      throw new Error(
        data?.error || "Roam couldn’t connect. Please try again.",
      );
    return data;
  } catch (e) {
    if (controller.signal.aborted || e.name === "TimeoutError")
      throw new Error(
        signing
          ? "The server took too long. Try again with the same username and password."
          : "The server took too long. Check your connection and retry.",
      );
    if (e instanceof TypeError)
      throw new Error(
        "Can’t reach Roam. Check your internet connection and try again.",
      );
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
export function picture(file, onDone, err) {
  if (!file) return;
  const img = new Image(),
    url = URL.createObjectURL(file);
  img.onload = () => {
    URL.revokeObjectURL(url);
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d");
    c.width = c.height = 160;
    const s = Math.min(img.width, img.height);
    ctx.drawImage(
      img,
      (img.width - s) / 2,
      (img.height - s) / 2,
      s,
      s,
      0,
      0,
      160,
      160,
    );
    onDone(c.toDataURL("image/jpeg", 0.73));
  };
  img.onerror = () => {
    err("Choose an image file.");
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
