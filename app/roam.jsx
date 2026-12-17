"use client";
import Access from "./access";
import React, { useState, useRef, useEffect } from "react";
import {
  UsersRound,
  Bell,
  MessageCircle,
  Search,
  MapPin,
  Plus,
  Ghost,
  ShieldAlert,
  X,
  Settings2,
  LocateFixed,
  Send,
  ChevronRight,
  Check,
  QrCode,
  ShieldCheck,
  BatteryMedium,
  Radio,
  Navigation,
  MapPinned,
  Copy,
  Camera,
  Clock3,
  Shield,
  LogOut,
  UserPlus,
  UserRound,
  Ellipsis,
  Bookmark,
  Home,
  Coffee,
  GraduationCap,
  Map as MapIcon,
  Heart,
  Trash2,
  Link,
  WifiOff,
  CheckCheck,
  Timer,
  EyeOff,
  CircleHelp,
  Pencil,
  Smartphone,
  Footprints,
  MapPinPlus,
  Locate,
  TriangleAlert,
  Globe,
  MessagesSquare,
  Users,
  SlidersHorizontal,
  LockKeyhole,
  CircleCheck,
  Compass,
  UserRoundPlus,
  Route,
  ScanLine,
  Moon,
  Sun,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import MapView, { Act, Face, sites, demoPoint, loadScript } from "./maps";
import { active, distance, formatDistance as fmt, age } from "../lib/shared";
import { useDevice, picture, request as transport } from "./device";
import { privateClient } from "./private";
const client = privateClient(transport);
const request = client.request;
const none = { friends: [], events: [] };
const sample = [
  ["Maya Patel", 0, 0.342, 0.36, "City College", "Walking", 4.7, 85],
  ["Arjun Rao", 1, 0.694, 0.34, "Riverside Café", "Cycling", 16.4, 74],
  ["Zoe Chen", 2, 0.614, 0.677, "Riverside Mall", "Stationary", 0, 93],
  ["Kabir Shah", 3, 0.215, 0.623, "Bean & Co.", "In a vehicle", 31.2, 53],
  ["Nia Davis", 4, 0.833, 0.546, "Lake View Hostel", "Running", 8.2, 62],
];
const demoMe = {
  id: "sample",
  name: "You",
  avatar: "5",
  trusted: [],
  places: [
    { ...sites[0], id: "park", members: [], radius: 100 },
    { ...sites[1], id: "college", members: [], radius: 100 },
  ],
  groups: [
    { id: "1", name: "College friends", members: ["0", "1", "2"] },
    { id: "2", name: "Hostel friends", members: ["3", "4"] },
  ],
  sharing: [],
};
const blank = { ...demoMe, id: null, places: [], groups: [], name: "You" };
const demoSelf = {
  ...demoPoint(0.447, 0.556),
  acc: 6,
  speed: 0,
  activity: "Stationary",
  battery: 87,
  label: "Central Park",
};
const tabs = [
  ["Friends", UsersRound],
  ["Places", MapPin],
  ["Groups", MessagesSquare],
];
function label(p) {
  return p?.label
    ? "Near " + p.label
    : p && p.acc > 45
      ? "Approximate area"
      : "Building uncertain";
}
function time(t) {
  return new Date(t).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function shorttime(t) {
  return new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
function uid(v) {
  return v
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(-10);
}
function toggle(arr, id) {
  return arr.includes(id) ? arr.filter((v) => v !== id) : arr.concat(id);
}
function IconButton({ icon: I, title, onClick, cls = "", children }) {
  return (
    <button
      type="button"
      className={"icon " + cls}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <I size={21} />
      {children}
    </button>
  );
}
export default function Roam() {
  const [state, setState] = useState(none),
    [demo, setDemo] = useState(true),
    [now, setNow] = useState(0),
    [theme, setTheme] = useState(false),
    [screen, show] = useState("boot"),
    [message, say] = useState(""),
    [tab, setTab] = useState(0),
    [nearby, setNearby] = useState(false),
    [filter, setFilter] = useState(""),
    [open, setOpen] = useState(false),
    [selected, select] = useState(null),
    [focus, center] = useState(null),
    [point, setPoint] = useState(null),
    [route, setRoute] = useState(null),
    [query, search] = useState(""),
    [results, setResults] = useState(null),
    [loading, setLoading] = useState(false),
    [syncError, error] = useState(false),
    [busy, wait] = useState(false);
  const [name, setName] = useState(""),
    [avatar, setAvatar] = useState("0"),
    [code, setCode] = useState(""),
    [match, found] = useState(),
    [text, type] = useState(""),
    [members, choose] = useState([]),
    [duration, setDuration] = useState(60),
    [item, setItem] = useState(),
    [radius, setRadius] = useState(100),
    [authError, setAuthError] = useState(""),
    [session, setSession] = useState(null),
    [lastRead, read] = useState(0),
    [localEvents, local] = useState([]),
    [ghost, setGhost] = useState(false),
    [checkAt, due] = useState(""),
    [auth, setAuth] = useState(""),
    [groupId, setGroup] = useState(""),
    [native, setNative] = useState(false),
    [onlineMap, setOnlineMap] = useState(false),
    [labels, setLabels] = useState(false),
    [sosPosition, includePosition] = useState(false),
    [deleting, delError] = useState(""),
    [isolated, isolate] = useState(false),
    [pendingStop, setPendingStop] = useState("");
  const queuedStop = useRef("");
  const external = useRef(new Set()),
    activeId = useRef(null);
  const hidden = demo ? ghost : state.me?.ghost;
  const privateMode = !!hidden || isolated;
  function offlineMaps() {
    setOnlineMap(false);
    setLabels(false);
    device.stopLabels();
    routeSeq.current++;
    setRoute(null);
    setResults(null);
    for (const ctrl of external.current) ctrl.abort();
    external.current.clear();
  }
  async function outside(url) {
    if (privateMode) throw Error("Ghost mode blocks online services.");
    const c = new AbortController();
    external.current.add(c);
    const timer = setTimeout(() => c.abort(), 10000);
    try {
      const response = await fetch(url, {
        signal: c.signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw Error("Unexpected response");
      return await response.json();
    } finally {
      clearTimeout(timer);
      external.current.delete(c);
    }
  }
  function forgetDevice() {
    queuedStop.current = "";
    setPendingStop("");
    isolate(false);
    device.reset();
    clearTrack();
    offlineMaps();
    for (const k of ["roamMode", "roamGPS", "roamRead"])
      localStorage.removeItem(k);
    setPoint(null);
    center(null);
    local([]);
    seen.current = null;
    nearRef.current.clear();
    setItem(null);
    type("");
    search("");
    choose([]);
    setAvatar("0");
    setName("");
    setCode("");
    found(null);
    select(null);
    say("");
    setFilter("");
    setGroup("");
    activeId.current = null;
  }
  async function erase(event) {
    event.preventDefault();
    if (lock.current) return;
    const form = new FormData(event.currentTarget);
    lock.current = true;
    order.current++;
    wait(true);
    delError("");
    try {
      const reply = await request({
        op: "deleteAccount",
        confirm: form.get("confirm"),
        password: form.get("password"),
      });
      if (!reply.deleted) throw Error("Please sign in again.");
      localStorage.removeItem("stop-" + activeId.current);
      forgetDevice();
      localStorage.roamSignedOut = String(Date.now());
      location.replace("/");
    } catch (err) {
      delError(err.message);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const toast = useRef(),
    order = useRef(0),
    seen = useRef(null),
    nearRef = useRef(new Set()),
    stream = useRef(null),
    routeSeq = useRef(0),
    scroller = useRef(),
    lock = useRef(false),
    lastSent = useRef(0);
  function tell(s) {
    say(s);
    clearTimeout(toast.current);
    toast.current = setTimeout(() => say(""), 4700);
  }
  const device = useDevice(
    tell,
    (p) => center({ ...p, zoom: p.acc > 600 ? 13 : p.acc > 100 ? 15 : 17 }),
    labels && !privateMode && !demo,
  );
  const me = demo ? demoMe : state.me || blank,
    self = demo ? { ...demoSelf, t: now } : device.fix,
    myPin = { ...me, self: true, fix: self };
  const friends = demo
    ? sample.map(([name, a, x, y, label, activity, speed, battery], i) => ({
        id: String(a),
        avatar: String(a),
        name,
        status: "friend",
        fix: {
          ...demoPoint(x, y),
          label,
          activity,
          speed,
          battery,
          acc: 6 + i,
          t: now - i * 7000,
        },
      }))
    : (state.friends || [])
        .filter((p) => p.status === "friend")
        .map((p) => ({ ...p, fix: p.until > now ? p.fix : null }));
  const requests = demo
      ? []
      : (state.friends || []).filter((f) => f.status === "received"),
    sent = demo ? [] : (state.friends || []).filter((f) => f.status === "sent");
  const group = me.groups?.find((g) => g.id === groupId);
  const near = (p) =>
    active(p, now) &&
    active(myPin, now) &&
    distance(p.fix, self) + p.fix.acc + self.acc < 500;
  const filtered = friends.filter(
    (p) =>
      (!nearby || near(p)) &&
      (!group || group.members.includes(p.id)) &&
      (p.name + " " + (p.fix?.label || ""))
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  const friend = friends.find((p) => p.id === selected),
    contact = selected === me.id ? myPin : friend;
  const pins = [...filtered.filter((p) => p.fix), ...(self ? [myPin] : [])];
  const events = demo
      ? []
      : (state.events || []).map((e) =>
          e.body.fix && e.until <= now
            ? { ...e, body: { text: e.body.text } }
            : e,
        ),
    direct = events.filter((e) => e.receiver === me.id),
    alerts = [
      ...localEvents.filter(
        (e) => !demo && friends.some((f) => f.id === e.sender && f.fix),
      ),
      ...direct,
    ].sort((a, b) => b.at - a.at);
  const unread = alerts.filter((e) => e.at > lastRead).length + requests.length,
    sharing = !demo && me.expires > now && me.sharing.length > 0;

  const authOpen = screen === "auth" || screen === "signup";
  function close() {
    if ((authOpen || screen === "delete") && lock.current) return;
    setAuthError("");
    show("");
    setOpen(false);
    setResults(null);
    setMatch(null);
    type("");
  }
  function setMatch(p) {
    found(p);
  }
  useEffect(() => {
    if (privateMode) {
      offlineMaps();
      if (!demo) {
        device.reset();
        localStorage.roamGPS = "0";
      }
    }
  }, [privateMode]);
  useEffect(() => {
    if (demo) return;
    const stale = (p) =>
      !!p &&
      ((p.eventId &&
        (!events.some((e) => e.id === p.eventId && e.body.fix) ||
          p.expires <= now)) ||
        (p.friendId &&
          !friends.some(
            (f) => f.id === p.friendId && f.fix && f.until === p.until,
          )));
    if (stale(route?.to)) {
      routeSeq.current++;
      setRoute(null);
      if (screen === "route") close();
    }
    if (stale(point)) {
      setPoint(null);
      if (screen === "point") close();
    }
    if (stale(item)) {
      setItem(null);
      if (screen === "place") close();
    }
    if (stale(focus)) center(null);
  }, [state, now, route, point, demo]);
  function refresh(s) {
    if (activeId.current && activeId.current !== s.me?.id) {
      forgetDevice();
      setDemo(!s.me);
      show(s.me ? "" : "auth");
    }
    activeId.current = s.me?.id;
    if (s.me) {
      const pending = localStorage.getItem("stop-" + s.me.id);
      if (pending === "ghost" || pending === "stop") {
        queuedStop.current = pending;
        setPendingStop(pending);
        if (pending === "ghost") isolate(true);
      }
    }

    signedIn.current = !!s.me;
    setState(s);
    error(false);
    if (s.signin) {
      setAuth("local");
      setSession(null);
    } else setAuth("");
  }
  function clearTrack() {
    sessionStorage.removeItem("roamShare");
    setSession(null);
    window.RoamNative?.stop();
    setNative(false);
  }
  function notify(title, body) {
    const privateBody = "Open Roam to view an update.";
    if (!document.hidden) tell(title + " · " + body);
    if (window.Notification?.permission === "granted") {
      try {
        new Notification("Roam", {
          body: privateBody,
          icon: "/icon.png",
          tag: "roam-update",
        });
      } catch {
        navigator.serviceWorker?.ready.then((r) =>
          r.showNotification("Roam", {
            body: privateBody,
            icon: "/icon.png",
            tag: "roam-update",
          }),
        );
      }
    }
  }
  const pollInFlight = useRef(false),
    signedIn = useRef(false);
  async function poll() {
    const n = ++order.current;
    try {
      let r = await request({ op: "state" });
      if (n !== order.current) return;
      refresh(r);
      if (r.me) {
        const keys = new Set(r.events.map((e) => e.id));
        if (seen.current) {
          const a = r.events.find(
            (e) => e.receiver === r.me.id && !seen.current.has(e.id),
          );
          if (a)
            notify(
              r.friends.find((f) => f.id === a.sender)?.name || "Roam",
              a.body.text,
            );
          const req = r.friends.find(
            (f) => f.status === "received" && !seen.current.has("req" + f.id),
          );
          if (req) notify("Friend request", req.name);
        }
        r.friends
          .filter((f) => f.status === "received")
          .forEach((f) => keys.add("req" + f.id));
        seen.current = keys;
      }
      return r;
    } catch {
      if (n === order.current) error(true);
    }
  }
  function switchMode(live) {
    offlineMaps();
    if (!live) {
      device.reset();
      localStorage.roamGPS = "0";
    }
    setDemo(!live);
    localStorage.roamMode = live ? "live" : "demo";
    setTab(0);
    setFilter("");
    setNearby(false);
    setGroup("");
    setPoint(null);
    select(null);
    search("");
    setRoute(null);
    center(null);
    setOpen(false);
    close();
    routeSeq.current++;
  }
  function useLocation() {
    if (demo) switchMode(true);
    close();
    device.locate();
  }
  useEffect(() => {
    setNow(Date.now());
    setTheme(localStorage.roamDark === "1");
    read(Number(localStorage.roamRead) || 0);
    let live = localStorage.roamMode === "live";

    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    poll().then((r) => {
      if (!r) {
        setAuthError(
          "Couldn’t restore your session. Check your connection, then log in again.",
        );
        show("auth");
        return;
      }
      if (r.signin) {
        if (r.locked) setAuthError("Log in to unlock your encrypted account.");
        show("auth");
        return;
      }
      if (!r.me) {
        setDemo(false);
        setName("");
        setAvatar("0");
        show("register");
        return;
      }
      if (localStorage.roamMode !== "demo") {
        setDemo(false);
        localStorage.roamMode = "live";
        if (
          live &&
          !queuedStop.current &&
          !r.me.ghost &&
          localStorage.roamGPS === "1" &&
          r.me.expires > Date.now() &&
          sessionStorage.roamShare
        )
          navigator.permissions
            ?.query({ name: "geolocation" })
            .then((result) => {
              if (result.state === "granted") device.locate();
            })
            .catch(() => {});
      }
      show("");
      const key = sessionStorage.roamShare
        ? JSON.parse(sessionStorage.roamShare)
        : null;
      if (
        !queuedStop.current &&
        key?.id &&
        key.id === r?.me?.id &&
        r.me.expires > Date.now() &&
        key.expires === r.me.expires
      )
        setSession(key);
    });
    async function refreshIfNeeded() {
      if (
        document.hidden ||
        lock.current ||
        !signedIn.current ||
        pollInFlight.current
      )
        return;
      pollInFlight.current = true;
      try {
        await poll();
      } finally {
        pollInFlight.current = false;
      }
    }
    let clock = setInterval(() => setNow(Date.now()), 2000),
      timer = setInterval(() => {
        refreshIfNeeded();
      }, 5000);
    const online = () => {
      refreshIfNeeded();
    };
    const signedOut = (event) => {
      if (event.key === "roamSignedOut" && activeId.current) {
        order.current++;
        forgetDevice();
        setState(none);
        setDemo(true);
        show("auth");
        signedIn.current = false;
        client.clear();
      }
    };
    window.addEventListener("storage", signedOut);
    const key = (e) => {
      if (e.key === "Escape" && !lock.current) close();
    };
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", online);
    return () => {
      clearInterval(timer);
      clearInterval(clock);
      window.removeEventListener("storage", signedOut);
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", online);
    };
  }, []);
  useEffect(() => {
    if (device.fix) localStorage.roamGPS = "1";
  }, [device.fix]);
  useEffect(() => {
    if (!session || demo || !state.me || queuedStop.current) return;
    if (!sharing || me.ghost || session.expires !== me.expires) {
      clearTrack();
      return;
    }
    if (
      !device.fix ||
      Date.now() - device.fix.t > 80000 ||
      lastSent.current >= device.fix.t ||
      Date.now() - lastSent.current < 6500
    )
      return;
    const fix = device.fix;
    const id = setTimeout(async () => {
      if (queuedStop.current) return;
      lastSent.current = fix.t;
      try {
        const d = await request({ op: "fix", session: session.session, fix });
        if (d.signin) throw Error("Sign in again to share.");
      } catch (e) {
        lastSent.current = 0;
        error(true);
        if (/ended|expired|Sign in/.test(e.message)) {
          clearTrack();
          tell(e.message);
        }
      }
    }, 25);
    return () => clearTimeout(id);
  }, [session, device.fix, sharing, me.ghost, me.expires, demo, now]);
  useEffect(() => {
    if (demo || !me.id || !self) return;
    const nearbyNow = new Set();
    for (const f of friends.filter(near)) {
      const same =
        f.fix.label && self.label === f.fix.label && distance(self, f.fix) < 45;
      nearbyNow.add(f.id);
      if (!nearRef.current.has(f.id)) {
        const body = {
          text: same
            ? "May be in the same building."
            : "Nearby · " + fmt(distance(f.fix, self)),
        };
        notify(f.name, body.text);
        local((a) =>
          [
            {
              id: crypto.randomUUID(),
              sender: f.id,
              at: Date.now(),
              body,
              kind: "near",
            },
            ...a,
          ].slice(0, 25),
        );
      }
    }
    nearRef.current = nearbyNow;
  }, [state, device.fix, demo]);
  useEffect(() => {
    if (screen === "chat" && scroller.current)
      scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [screen, events[0]?.id]);
  useEffect(() => {
    if (screen !== "scan") {
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    }
  }, [screen]);
  async function run(op, args = {}, after, success) {
    if (lock.current) return;
    if (op === "share" && queuedStop.current) {
      tell("Waiting for Roam to confirm that sharing has stopped.");
      return;
    }
    lock.current = true;
    wait(true);
    order.current++;
    try {
      const r = await request({ op, ...args });
      if (r.signin) {
        refresh(r);
        setAuth("local");
        show("auth");
        return;
      }
      if (r.me) refresh(r);
      if (op === "share") {
        const sess = { ...r, id: me.id };
        const fresh = await poll();
        if (!fresh?.me)
          throw Error(
            "Share created. Reconnect to confirm and send a fresh position.",
          );
        if (queuedStop.current) return;
        sessionStorage.roamShare = JSON.stringify(sess);
        lastSent.current = 0;
        setSession(sess);
      }
      if (after) after(r);
      else close();
      if (success) tell(success);
      return r;
    } catch (e) {
      if (["login", "signup", "register"].includes(op)) setAuthError(e.message);
      else tell(e.message);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function authTab(signup = false) {
    setAuthError("");
    show(signup ? "signup" : "auth");
  }
  function account() {
    if (demo) switchMode(true);
    setAvatar(state.me?.avatar || "0");
    setName(state.me?.name || "");
    setCode("");
    found(null);
    if (auth || state.signin || (!state.me && !state.local)) {
      setAuth("local");
      show("auth");
    } else show(state.me ? "profile" : "register");
  }
  function gated(action) {
    if (demo || !me.id) {
      account();
      return;
    }
    action();
  }
  function add() {
    gated(() => {
      setCode("");
      found(null);
      show("add");
    });
  }
  function sharingBox(ids) {
    gated(() => {
      choose(ids || me.sharing);
      setDuration(60);
      show("share");
    });
  }
  // Stop publishing immediately. A failed revocation must remain visible and
  // retry after reconnect or reload, without resuming the old sharing session.
  function stop(ghost = false) {
    if (ghost && me.ghost && !queuedStop.current) {
      run(
        "ghost",
        { value: false },
        undefined,
        "Ghost mode off. Sharing stays off.",
      );
      return;
    }
    const op = ghost || queuedStop.current === "ghost" ? "ghost" : "stop";
    if (op === "ghost") {
      isolate(true);
      offlineMaps();
      device.reset();
      localStorage.roamGPS = "0";
    }
    clearTrack();
    queuedStop.current = op;
    setPendingStop(op);
    localStorage.setItem("stop-" + me.id, op);
    close();
  }
  useEffect(() => {
    const owner = state.me?.id;
    if (!pendingStop || !owner) return;
    let cancelled = false;
    async function retry() {
      if (
        cancelled ||
        !navigator.onLine ||
        lock.current ||
        activeId.current !== owner ||
        queuedStop.current !== pendingStop
      )
        return;
      const result = await run(
        pendingStop,
        pendingStop === "ghost" ? { value: true } : {},
        () => {},
      );
      if (
        !result?.me ||
        cancelled ||
        activeId.current !== owner ||
        queuedStop.current !== pendingStop
      )
        return;
      localStorage.removeItem("stop-" + owner);
      queuedStop.current = "";
      setPendingStop("");
      isolate(false);
      tell(
        pendingStop === "ghost"
          ? "Ghost mode on. All shares stopped."
          : "Location sharing is off.",
      );
    }
    retry();
    const timer = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [pendingStop, state.me?.id]);
  function pick(p) {
    close();
    setRoute(null);
    routeSeq.current++;
    setPoint(p);
    center({ ...p });
    show("point");
    setOpen(false);
  }
  function openPin(f) {
    if (f.self) {
      if (demo) {
        useLocation();
        return;
      }
      show("device");
    } else {
      select(f.id);
      show("friend");
    }
    setOpen(false);
    setResults(null);
    setRoute(null);
    setPoint(null);
    routeSeq.current++;
    const latest = friends.find((v) => v.id === f.id);
    if (latest?.fix)
      center({ ...latest.fix, friendId: latest.id, until: latest.until });
  }
  function saveItem(kind, p) {
    const data = kind === "place" ? p || self : p;
    gated(() => {
      if (!data && kind === "place") {
        tell("Tap a point on the map or find your location first.");
        close();
        return;
      }
      setItem(data);
      setName(data?.name || data?.label || "");
      choose(data?.members || []);
      setRadius(data?.radius || 100);
      show(kind);
    });
  }
  function chat(f) {
    gated(() => {
      select(f.id);
      type("");
      show("chat");
    });
  }
  function safety() {
    gated(() => {
      choose(me.trusted);
      show("safety");
    });
  }
  function sos() {
    gated(() => {
      choose(me.trusted);
      includePosition(false);
      show("sos");
    });
  }
  function mark() {
    let n = Date.now();
    read(n);
    localStorage.roamRead = String(n);
    show("alerts");
  }
  function copy(v) {
    navigator.clipboard
      .writeText(v)
      .then(() => tell("Friend ID copied."))
      .catch(() => tell("Your friend ID is " + v));
  }
  async function notifications() {
    if (!window.Notification) {
      tell("Notifications are unavailable on this browser.");
      return;
    }
    const granted = await Notification.requestPermission();
    tell(
      granted === "granted"
        ? "Notifications enabled while Roam is running."
        : "Allow notifications in browser settings.",
    );
  }
  function chooseTheme(v) {
    setTheme(v);
    localStorage.roamDark = v ? "1" : "0";
  }
  async function find(e) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    try {
      const matches = [
        ...friends.filter((f) =>
          f.name.toLowerCase().includes(q.toLowerCase()),
        ),
        ...(demo ? sites : me.places || []).filter((p) =>
          p.name.toLowerCase().includes(q.toLowerCase()),
        ),
      ];
      if (matches.length) {
        setResults(matches);
        return;
      }
      if (privateMode) {
        tell("Ghost mode keeps searches on your device.");
        return;
      }
      if (
        !window.confirm(
          "Send this search to Photon? Your GPS coordinates stay on this device for this search.",
        )
      )
        return;
      const res = await outside(
        "https://photon.komoot.io/api/?limit=6&q=" + encodeURIComponent(q),
      );
      setResults(
        res.features.map((f) => {
          const p = f.properties;
          return {
            name: p.name || p.street || p.city || "Place",
            lat: f.geometry.coordinates[1],
            lon: f.geometry.coordinates[0],
            address: [p.street, p.city, p.state, p.country]
              .filter(Boolean)
              .join(", "),
            real: true,
          };
        }),
      );
    } catch {
      tell(
        "Place search is unavailable. You can still tap the map to save a spot.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function navigate(to, title) {
    const serial = ++routeSeq.current;
    if (!self || !active(myPin, now)) {
      tell("Get a current device location first.");
      device.locate();
      return;
    }
    const d = distance(to, self),
      dest = {
        to,
        title,
        d,
        minutes: Math.max(1, Math.round(d / 78)),
        approx: true,
      };
    setRoute(dest);
    show("route");
    center({ ...to, all: [to, self] });
    if (
      demo ||
      privateMode ||
      !window.confirm(
        "Share your position and the destination with routing.openstreetmap.de for walking directions? Cancel to keep the local estimate.",
      )
    )
      return;
    try {
      const r = await outside(
        "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" +
          [self.lon, self.lat].join(",") +
          ";" +
          [to.lon, to.lat].join(",") +
          "?overview=full&geometries=geojson&steps=true",
      );
      const j = r.routes[0];
      if (routeSeq.current === serial)
        setRoute({
          ...dest,
          d: j.distance,
          minutes: Math.max(1, Math.round(j.duration / 60)),
          approx: false,
          line: j.geometry.coordinates,
          steps: j.legs[0].steps,
        });
    } catch {
      tell(
        "Route service unavailable. Open walking directions for the full route.",
      );
    }
  }
  async function scan(file) {
    show("scan");
    try {
      await loadScript("jsQR");
      const canvas = document.createElement("canvas"),
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      function decode(src, w, h) {
        const scale = Math.min(1, 900 / Math.max(w, h));
        canvas.width = w * scale;
        canvas.height = h * scale;
        ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height),
          result = window.jsQR(data.data, data.width, data.height);
        if (result && /^(roam:)?[a-f0-9]{10}$/i.test(result.data)) {
          const id = uid(result.data);
          setCode(id);
          show("add");
          run("lookup", { to: id }, found);
          return true;
        }
      }
      if (file) {
        const img = await createImageBitmap(file);
        if (!decode(img, img.width, img.height))
          tell("Choose a clear Roam QR code.");
        img.close();
        return;
      }
      const video = document.getElementById("camera");
      const tracks = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      if (!video?.isConnected) {
        tracks.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = tracks;
      video.srcObject = tracks;
      await video.play();
      function readFrame() {
        if (!video.isConnected || !stream.current) return;
        if (
          !video.videoWidth ||
          !decode(video, video.videoWidth, video.videoHeight)
        )
          setTimeout(readFrame, 300);
      }
      readFrame();
    } catch {
      tell("Camera unavailable. Upload a QR picture or enter the ID.");
    }
  }
  const personRow = (f) => (
    <button className="person" key={f.id} onClick={() => openPin(f)}>
      <span className="portrait">
        <Face a={f.avatar} size={50} />
        {active(f, now) && <i />}
      </span>
      <span className="who">
        <b>{f.name}</b>
        <small>
          {f.fix ? (
            <>
              <Act name={active(f, now) ? f.fix.activity : "Offline"} />
              {active(f, now) ? f.fix.activity : "Offline"}
              <em>·</em>
              {f.fix.label || "Approximate area"}
            </>
          ) : (
            "Location private"
          )}
        </small>
      </span>
      <span className="dist">
        {f.fix && self ? (
          fmt(distance(f.fix, self))
        ) : (
          <ChevronRight size={17} />
        )}
      </span>
    </button>
  );
  const selector = () =>
    friends.length ? (
      <div className="choices">
        {friends.map((f) => (
          <button
            type="button"
            className="line"
            key={f.id}
            onClick={() => choose(toggle(members, f.id))}
          >
            <Face a={f.avatar} size={37} />
            <b>{f.name}</b>
            <span className={"tick " + (members.includes(f.id) ? "on" : "")}>
              {members.includes(f.id) && <Check size={17} />}
            </span>
          </button>
        ))}
      </div>
    ) : (
      <button type="button" className="soft" onClick={add}>
        <UserPlus />
        Add a friend first
      </button>
    );
  const control = (title, I, fn, detail) => (
    <button className="line" type="button" onClick={fn}>
      <I />
      <span className="who">
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight size={17} />
    </button>
  );
  function qr() {
    return (
      <div className="qr">
        <QRCodeSVG value={"roam:" + me.id} size={138} level="M" />
        <button onClick={() => copy(me.id)}>
          {me.id}
          <Copy size={16} />
        </button>
      </div>
    );
  }
  function summary(f) {
    const p = f.fix,
      live = active(f, now);
    return (
      <>
        <div className="bio">
          <Face a={f.avatar} size={62} />
          <div>
            <h2>{f.self ? "My location" : f.name}</h2>
            <p>
              {!p ? (
                "Location private"
              ) : live ? (
                <>
                  <i className="online" />
                  {age(p.t, now)} · ±{Math.ceil(p.acc)} m
                </>
              ) : (
                <span className="red">Outdated · {age(p.t, now)}</span>
              )}
            </p>
          </div>
        </div>
        {p && (
          <>
            <h3 className="row">
              <MapPinned size={19} />
              {demo ? p.label : label(p)}
            </h3>
            {!demo && (
              <p>
                {p.lat.toFixed(6)}, {p.lon.toFixed(6)} ·{" "}
                {p.acc > 45 ? "Low accuracy. " : " "}An exact building or floor
                can’t be confirmed.
              </p>
            )}
            <div className="stats">
              <span>
                <Act name={p.activity} size={20} />
                <b>{p.activity}</b>
                <small>Activity</small>
              </span>
              <span>
                <Radio />
                <b>{p.speed == null ? "—" : p.speed.toFixed(1)}</b>
                <small>km/h</small>
              </span>
              {!f.self && (
                <span>
                  <Route />
                  <b>{fmt(distance(self, p))}</b>
                  <small>Distance</small>
                </span>
              )}
              <span>
                <BatteryMedium />
                <b>{p.battery == null ? "—" : p.battery + "%"}</b>
                <small>Battery</small>
              </span>
            </div>
            <p>
              {demo ? "Sample position" : time(p.t)} ·{" "}
              {live ? "Activity is estimated." : "Last known reading only."}
            </p>
            {!f.self && (
              <button
                className="primary"
                onClick={() =>
                  navigate({ ...p, friendId: f.id, until: f.until }, f.name)
                }
              >
                <Navigation />
                Walk to {f.name.split(" ")[0]}
              </button>
            )}
          </>
        )}
        {f.self ? (
          <>
            <button className="primary" onClick={useLocation}>
              <LocateFixed />
              Recenter on me
            </button>
            {p && (
              <button className="soft" onClick={() => saveItem("place", p)}>
                <Bookmark />
                Save this place
              </button>
            )}
            <button className="soft" onClick={() => sharingBox()}>
              <Radio />
              {sharing ? "Manage sharing" : "Share location"}
            </button>
            {device.tracking && (
              <button
                className="line red"
                onClick={() => {
                  device.reset();
                  localStorage.roamGPS = "0";
                  offlineMaps();
                  if (sharing) stop();
                  else close();
                }}
              >
                <EyeOff />
                Stop using this device’s location
              </button>
            )}
          </>
        ) : (
          <>
            <div className="row">
              <button className="soft" onClick={() => chat(f)}>
                <MessageCircle />
                Chat
              </button>
              <button
                className="soft"
                onClick={() =>
                  gated(() =>
                    run("ping", { to: f.id }, undefined, "Ping sent."),
                  )
                }
              >
                <Bell />
                Ping
              </button>
            </div>
            {!demo && (
              <>
                {control("Request location", MapPin, () =>
                  run("ask", { to: f.id }, undefined, "Request sent."),
                )}
                {control("Manage friendship", Settings2, () => show("manage"))}
              </>
            )}
            {demo && (
              <p>
                Sample friend · Switch to the live map to connect with your own
                friends.
              </p>
            )}
          </>
        )}
      </>
    );
  }
  function body() {
    switch (screen) {
      case "boot":
        return (
          <div className="access-brand">
            <img src="/favicon.svg" alt="" />
            Roam
          </div>
        );
      case "auth":
      case "signup":
        return (
          <Access
            signup={screen === "signup"}
            onTab={authTab}
            busy={busy}
            error={authError}
            onClear={() => setAuthError("")}
            onSubmit={(values) => {
              setAuthError("");
              run(screen === "signup" ? "signup" : "login", values, (r) => {
                setAuth("");
                refresh(r);
                seen.current = null;
                setName(r.me?.name || "");
                setAvatar(r.me?.avatar || "0");
                switchMode(true);
                if (!r.me) show("register");
                else {
                  show("");
                  tell(
                    r.created
                      ? "Welcome to Roam, " + r.me.name + "!"
                      : "Welcome back, " + r.me.name + "!",
                  );
                }
              });
            }}
          />
        );
      case "register":
      case "profile":
        return (
          <>
            <h2>{me.id ? "Your profile" : "Create your profile"}</h2>
            <p>
              {me.id
                ? "Choose a picture or an avatar."
                : "Friends can find you using your unique Roam ID. Your location stays private until you share it."}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  me.id ? "profile" : "register",
                  { name, avatar },
                  (r) => {
                    switchMode(true);
                    if (!me.id) show("add");
                  },
                  me.id ? "Profile saved." : "Welcome to Roam!",
                );
              }}
            >
              <div className="row center">
                <Face a={avatar} size={77} />
                <label className="upload">
                  <Camera />
                  Upload photo
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      picture(e.target.files[0], setAvatar, tell)
                    }
                  />
                </label>
              </div>
              <div className="faces">
                {Array.from({ length: 9 }, (_, i) => (
                  <button
                    type="button"
                    key={i}
                    className={avatar === String(i) ? "chosen" : ""}
                    onClick={() => setAvatar(String(i))}
                  >
                    <Face a={i} size={31} />
                  </button>
                ))}
              </div>
              <label>
                Display name
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  maxLength={30}
                />
              </label>
              <button className="primary" disabled={busy}>
                {busy ? "Saving…" : me.id ? "Save profile" : "Continue"}
              </button>
            </form>
            {authError && (
              <div role="alert" className="account-error">
                {authError}
              </div>
            )}
            {me.id && (
              <>
                {control("My friend ID", QrCode, add, me.id)}
                {control("Privacy & location", Ghost, () => sharingBox())}
                {control("Safety & check-ins", ShieldCheck, safety)}
                {control("Settings", Settings2, () => show("settings"))}
              </>
            )}
          </>
        );
      case "settings":
        return (
          <>
            <h2>Settings</h2>
            {control(
              theme ? "Light mode" : "Dark mode",
              theme ? Sun : Moon,
              () => chooseTheme(!theme),
            )}
            {control(
              "Use my location",
              LocateFixed,
              useLocation,
              "GPS or network location on this device",
            )}
            {control(
              "Enable notifications",
              Bell,
              notifications,
              "Private previews hide names, locations and messages",
            )}
            {control("Safety & check-ins", ShieldCheck, safety)}
            {control("Sharing & privacy", Ghost, () => sharingBox())}
            {control(
              "Map privacy",
              Shield,
              () => show("mapPrivacy"),
              privateMode
                ? "Ghost mode"
                : onlineMap
                  ? "Online map enabled"
                  : "Private map",
            )}
            {control("My profile", UserRound, account)}
            {!sharing &&
              control(
                demo ? "Open live map" : "Explore sample map",
                MapIcon,
                () => switchMode(demo),
              )}
            {!demo && me.id && (
              <button
                className="line red"
                onClick={async () => {
                  clearTrack();
                  device.reset();
                  try {
                    await request({ op: "logout" });
                    localStorage.removeItem("stop-" + activeId.current);
                    forgetDevice();
                    localStorage.roamSignedOut = String(Date.now());
                    location.reload();
                  } catch {
                    tell("Sign-out failed. Retry when online.");
                  }
                }}
              >
                <LogOut />
                Sign out
              </button>
            )}
            {!demo &&
              me.id &&
              control("Delete account", Trash2, () => {
                delError("");
                show("delete");
              })}
            <p>
              New messages, locations and saved places are encrypted on your
              device. Roam can see profiles, connections, alert types,
              recipients and times. Older chats are upgraded as both people log
              in.
            </p>
          </>
        );
      case "mapPrivacy":
        return (
          <>
            <h2>Map privacy</h2>
            <p>
              Private map shows positions on a local grid. Online map services
              are off each time you open Roam.
            </p>
            {privateMode ? (
              <p>
                Ghost mode blocks online maps, address lookups and directions.
                Turning it off leaves these services off.
              </p>
            ) : (
              <>
                <h3>Online map</h3>
                <p>
                  OpenFreeMap or OpenStreetMap receives your IP address and the
                  area you view, which may include friends and saved places.
                </p>
                <button
                  className={onlineMap ? "soft" : "primary"}
                  onClick={() => {
                    setOnlineMap(!onlineMap);
                    close();
                  }}
                >
                  <MapIcon />
                  {onlineMap
                    ? "Use private map"
                    : "Allow online map for this visit"}
                </button>
                <h3>Building names</h3>
                <p>
                  When enabled, Photon receives your precise coordinates to find
                  a nearby building. This is optional even with an online map.
                </p>
                <button
                  className="soft"
                  onClick={() => {
                    if (labels) device.stopLabels();
                    setLabels(!labels);
                    close();
                  }}
                >
                  <MapPinned />
                  {labels
                    ? "Stop building lookups"
                    : "Allow building lookups for this visit"}
                </button>
              </>
            )}
            <p>
              Search and directions ask separately before sending data. Turning
              a service off cannot retract requests already sent.
            </p>
          </>
        );
      case "delete":
        return (
          <>
            <h2>Delete account</h2>
            <p>
              This permanently removes @{me.handle}, your profile, sessions,
              places, groups, sharing permissions, check-ins and conversations
              from Roam for everyone involved. Copies others saved separately
              cannot be recalled.
            </p>
            <form onSubmit={erase}>
              <label>
                Current password
                <input
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                  maxLength={128}
                />
              </label>
              <label>
                Type DELETE to confirm
                <input
                  name="confirm"
                  autoComplete="off"
                  required
                  pattern="DELETE"
                />
              </label>
              {deleting && (
                <div role="alert" className="account-error">
                  {deleting}
                </div>
              )}
              <button className="danger" disabled={busy}>
                <Trash2 />
                {busy ? "Deleting…" : "Permanently delete account"}
              </button>
            </form>
            <button
              className="soft"
              disabled={busy}
              onClick={() => show("settings")}
            >
              Cancel
            </button>
          </>
        );
      case "add":
        return (
          <>
            <h2>Add friends</h2>
            <p>Find a friend using their Roam ID or scan their QR code.</p>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                run("lookup", { to: uid(code) }, found);
              }}
            >
              <input
                aria-label="Friend ID"
                placeholder="Enter friend ID"
                maxLength={20}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  found(null);
                }}
              />
              <button className="primary fit" disabled={busy}>
                <Search />
                Find
              </button>
            </form>
            {match && (
              <div className="line">
                <Face a={match.avatar} size={38} />
                <b>{match.name}</b>
                {match.status || (
                  <button
                    className="primary small"
                    onClick={() =>
                      run(
                        "request",
                        { to: match.id },
                        () => {
                          found(null);
                          setCode("");
                        },
                        "Request sent.",
                      )
                    }
                  >
                    Send request
                  </button>
                )}
              </div>
            )}
            <button className="soft" onClick={() => scan()}>
              <ScanLine />
              Scan QR code
            </button>
            {requests.map((f) => (
              <div className="line" key={f.id}>
                <b>{f.name}</b>
                <button
                  onClick={() =>
                    run("accept", { to: f.id }, () => {}, "Friend added.")
                  }
                  className="primary small"
                >
                  Accept
                </button>
                <IconButton
                  title="Decline"
                  icon={X}
                  onClick={() => run("remove", { to: f.id }, () => {})}
                />
              </div>
            ))}
            {sent.map((f) => (
              <div className="line" key={f.id}>
                <b>{f.name}</b>
                <small>Pending</small>
                <button onClick={() => run("remove", { to: f.id }, () => {})}>
                  Cancel
                </button>
              </div>
            ))}
            <h3>My friend ID</h3>
            {qr()}
            <p>
              Share your ID with someone who can open this same Roam app.
              Accepting a request doesn’t turn on location sharing.
            </p>
          </>
        );
      case "scan":
        return (
          <>
            <h2>Scan a friend’s code</h2>
            <video muted playsInline id="camera" />
            <label className="soft upload">
              Choose a QR image
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => scan(e.target.files[0])}
              />
            </label>
            <button onClick={add} className="soft">
              Enter ID instead
            </button>
          </>
        );
      case "device":
        return summary(myPin);
      case "friend":
        return friend ? (
          summary(friend)
        ) : (
          <p>This friend is no longer available.</p>
        );
      case "manage":
        return (
          <>
            <h2>{friend?.name}</h2>
            {control("Share my location", Radio, () =>
              sharingBox([...new Set([...me.sharing, selected])]),
            )}
            <p>
              Removing a friend ends both directions of sharing and deletes this
              chat. Reconnecting will not restore trusted contacts, group
              membership or place alerts.
            </p>
            {friend?.code && (
              <>
                <h3>Encryption code</h3>
                <p>
                  Compare this code in person. It should match on both devices.
                </p>
                <code>{friend.code}</code>
              </>
            )}
            <button
              className="soft"
              onClick={() => {
                if (
                  confirm(
                    "Clear this conversation from both accounts? Scheduled check-ins stay active.",
                  )
                )
                  run(
                    "clearChat",
                    { to: selected },
                    undefined,
                    "Conversation cleared.",
                  );
              }}
            >
              Clear conversation
            </button>
            <button
              className="danger"
              onClick={() =>
                run("remove", { to: selected }, undefined, "Friend removed.")
              }
            >
              Remove friend
            </button>
          </>
        );
      case "share":
        return (
          <>
            <h2>Location sharing</h2>
            <p>
              {sharing
                ? "Shared with " +
                  me.sharing.length +
                  " until " +
                  time(me.expires) +
                  "."
                : "Only the friends you choose can see you."}{" "}
              Timed shares include your latest position, accuracy, speed,
              activity and battery when available.
            </p>
            {sharing && (
              <button className="danger" onClick={() => stop()}>
                <EyeOff />
                Stop sharing with everyone
              </button>
            )}
            {control(
              "Ghost mode",
              Ghost,
              () => stop(true),
              hidden ? "On · tap to turn off" : "Off · tap to stop all shares",
            )}
            {control(
              "Map privacy",
              Shield,
              () => show("mapPrivacy"),
              privateMode
                ? "Online services blocked"
                : "Manage online services",
            )}
            <button
              className="soft"
              disabled={busy}
              onClick={() =>
                run("revokeSos", {}, undefined, "SOS locations removed.")
              }
            >
              Remove all my SOS locations
            </button>
            <h3>Share with</h3>
            {selector()}
            {me.groups?.length > 0 && (
              <div className="chips">
                {me.groups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() =>
                      choose([...new Set([...members, ...g.members])])
                    }
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}
            <label>
              For how long?
              <select
                value={duration}
                onChange={(e) => setDuration(+e.target.value)}
              >
                {[
                  [15, "15 minutes"],
                  [60, "1 hour"],
                  [240, "4 hours"],
                  [480, "8 hours"],
                  [1440, "24 hours"],
                  [10080, "7 days"],
                ].map(([n, k]) => (
                  <option key={n} value={n}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            {!active(myPin, now) ? (
              <button className="primary" onClick={() => device.locate()}>
                <LocateFixed />
                {device.pending ? "Locating…" : "Use my location"}
              </button>
            ) : (
              <button
                className="primary"
                disabled={!members.length || busy}
                onClick={() =>
                  run(
                    "share",
                    { minutes: duration, members, leaveGhost: !!hidden },
                    undefined,
                    "Sharing enabled for selected friends.",
                  )
                }
              >
                <Radio />
                {hidden
                  ? "Leave ghost mode & share"
                  : sharing
                    ? "Replace current sharing"
                    : "Start sharing"}
              </button>
            )}
            {sharing &&
              session &&
              typeof window !== "undefined" &&
              window.RoamNative && (
                <button
                  className="soft"
                  onClick={() => {
                    if (native) window.RoamNative.stop();
                    else
                      window.RoamNative.start(
                        session.session,
                        String(session.expires),
                      );
                    setNative(!native);
                  }}
                >
                  <Smartphone />
                  {native
                    ? "Stop Android background updates"
                    : "Enable Android background updates"}
                </button>
              )}
            <p>
              Updates need an internet connection. Browsers can pause in the
              background. Stale positions remain visible until sharing ends.
            </p>
          </>
        );
      case "inbox":
        return (
          <>
            <h2>Messages</h2>
            {friends.map((f) => {
              let e = events.find(
                (e) => e.receiver === f.id || e.sender === f.id,
              );
              return (
                <button className="line" key={f.id} onClick={() => chat(f)}>
                  <Face a={f.avatar} size={44} />
                  <span className="who">
                    <b>{f.name}</b>
                    <small>
                      {demo
                        ? "Sample conversation"
                        : e?.body.text || "Start a conversation"}
                    </small>
                  </span>
                  <ChevronRight size={17} />
                </button>
              );
            })}
            {!friends.length && (
              <button className="soft" onClick={add}>
                Add a friend to chat
              </button>
            )}
          </>
        );
      case "chat":
        return (
          <>
            <div className="row">
              <Face a={friend?.avatar} size={42} />
              <h2>{friend?.name}</h2>
            </div>
            <small>
              {friend?.pub
                ? "New messages are end-to-end encrypted."
                : "Your friend needs to sign in to enable encrypted messages."}
            </small>
            <div className="log" ref={scroller}>
              {events
                .filter((e) => e.sender === selected || e.receiver === selected)
                .reverse()
                .map((e) => (
                  <div
                    key={e.id}
                    className={"msg " + (e.sender === me.id ? "mine" : "")}
                  >
                    {e.body.text}
                    {e.body.legacy && (
                      <small>Older message · encryption pending</small>
                    )}
                    {e.body.fix && (
                      <button
                        onClick={() =>
                          pick({ ...e.body.fix, name: "SOS location" })
                        }
                      >
                        View location
                      </button>
                    )}
                    <small>{shorttime(e.at)}</small>
                  </div>
                ))}
              {!events.some(
                (e) => e.sender === selected || e.receiver === selected,
              ) && <p>Say hello to {friend?.name}.</p>}
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim())
                  run("message", { text, to: selected }, () => type(""));
              }}
            >
              <input
                aria-label="Message"
                placeholder="Message…"
                value={text}
                onChange={(e) => type(e.target.value)}
                maxLength={600}
              />
              <button className="primary fit" disabled={busy} aria-label="Send">
                <Send />
              </button>
            </form>
            <div className="row">
              <button
                className="soft"
                onClick={() =>
                  run("ping", { to: selected }, () => {}, "Ping sent.")
                }
              >
                <Bell />
                Ping
              </button>
              <button
                className="soft"
                onClick={() =>
                  run("ask", { to: selected }, () => {}, "Request sent.")
                }
              >
                Ask for location
              </button>
            </div>
          </>
        );
      case "alerts":
        return (
          <>
            <h2>Notifications</h2>
            {requests.length > 0 &&
              control(requests.length + " friend request(s)", UserPlus, add)}
            {alerts.map((e) => (
              <button
                className={
                  "line alert " +
                  (["missed", "sos"].includes(e.kind) ? "red" : "")
                }
                key={e.id}
                onClick={() => {
                  const f = friends.find((f) => f.id === e.sender);
                  if (e.body.fix)
                    pick({
                      ...e.body.fix,
                      name: "SOS · " + time(e.body.fix.t),
                    });
                  else if (e.kind === "ask")
                    sharingBox([...new Set([...me.sharing, e.sender])]);
                  else if (f) chat(f);
                }}
              >
                <Bell size={18} />
                <span>
                  <b>{friends.find((f) => f.id === e.sender)?.name}</b>
                  <p>{e.body.text}</p>
                  <small>
                    {time(e.at)}
                    {e.body.fix ? " · See location" : ""}
                  </small>
                </span>
              </button>
            ))}
            {!alerts.length && (
              <p>
                No new alerts. Friend requests, pings and nearby friends appear
                here.
              </p>
            )}
            <button className="soft" onClick={notifications}>
              Enable notifications
            </button>
          </>
        );
      case "safety":
      case "sos":
        return (
          <>
            <h2>{screen === "sos" ? "Send an SOS" : "Safety & check-ins"}</h2>
            <p>
              Alerts go to your trusted friends inside Roam. They may only see
              them when they open the app. This does not call emergency
              services.
            </p>
            <h3>Trusted contacts</h3>
            {selector()}
            {screen === "sos" ? (
              <>
                <p>
                  Location is optional. Encrypted SOS pins expire after one
                  hour. You can remove them sooner in Sharing &amp; privacy.
                </p>
                {active(myPin, now) && (
                  <button
                    className="soft"
                    aria-pressed={sosPosition}
                    onClick={() => includePosition(!sosPosition)}
                  >
                    {sosPosition ? <Check /> : <MapPin />}
                    {sosPosition
                      ? "Location included · tap to remove"
                      : "Include my location"}{" "}
                    (±{Math.ceil(self.acc)} m)
                  </button>
                )}
                {sosPosition && hidden && (
                  <p>This one-time location will be sent even in Ghost mode.</p>
                )}
                {!active(myPin, now) && (
                  <button className="soft" onClick={device.locate}>
                    <LocateFixed />
                    Get location
                  </button>
                )}
                <button
                  className="danger"
                  disabled={busy || !members.length}
                  onClick={() =>
                    run(
                      "sos",
                      {
                        members,
                        fix: sosPosition && active(myPin, now) ? self : null,
                      },
                      undefined,
                      "SOS saved to trusted contacts’ inboxes.",
                    )
                  }
                >
                  <ShieldAlert />
                  Send SOS{" "}
                  {sosPosition && active(myPin, now)
                    ? "with location"
                    : "without location"}
                </button>
              </>
            ) : (
              <>
                <button
                  className="soft"
                  onClick={() =>
                    run(
                      "trusted",
                      { members },
                      () => {},
                      "Trusted contacts saved.",
                    )
                  }
                >
                  Save contacts
                </button>
                <h3>Safety check-in</h3>
                {me.checkin ? (
                  <>
                    <p>
                      {me.checkin.at < now ? "Check-in overdue" : "Due"} ·{" "}
                      {time(me.checkin.at)} · {me.checkin.members.length}{" "}
                      contacts
                    </p>
                    <button
                      className="soft"
                      onClick={() =>
                        run("cancel", {}, undefined, "Check-in closed.")
                      }
                    >
                      Cancel check-in
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      If you miss the time below, a message becomes visible to
                      the selected contacts at the deadline.
                    </p>
                    <input
                      type="datetime-local"
                      value={checkAt}
                      aria-label="Check-in deadline"
                      onChange={(e) => due(e.target.value)}
                    />
                    <button
                      className="soft"
                      disabled={busy || !members.length || !checkAt}
                      onClick={async () => {
                        if (await run("trusted", { members }, () => {}))
                          await run(
                            "schedule",
                            { at: new Date(checkAt).getTime() },
                            undefined,
                            "Check-in scheduled.",
                          );
                      }}
                    >
                      <Timer />
                      Schedule check-in
                    </button>
                  </>
                )}
                <button
                  className="primary"
                  disabled={busy || (!me.checkin && !members.length)}
                  onClick={async () => {
                    if (
                      !me.checkin &&
                      !(await run("trusted", { members }, () => {}))
                    )
                      return;
                    await run(
                      "safe",
                      {},
                      undefined,
                      "Safety confirmation sent.",
                    );
                  }}
                >
                  <ShieldCheck />
                  I’m safe
                </button>
              </>
            )}
          </>
        );
      case "place":
      case "group":
        return (
          <>
            <h2>
              {item?.id ? "Edit" : "New"} {screen}
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  screen,
                  {
                    id: item?.id,
                    name,
                    members,
                    radius,
                    lat: item?.lat,
                    lon: item?.lon,
                  },
                  () => {
                    close();
                    setTab(screen === "place" ? 1 : 2);
                    setOpen(true);
                  },
                  "Saved.",
                );
              }}
            >
              <label>
                Name
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  placeholder={
                    screen === "place"
                      ? "Home, gym, hostel…"
                      : "College friends…"
                  }
                />
              </label>
              {screen === "place" ? (
                <>
                  <p>
                    {item.lat.toFixed(6)}, {item.lon.toFixed(6)}
                  </p>
                  <label>
                    Arrival and departure radius
                    <select
                      value={radius}
                      onChange={(e) => setRadius(+e.target.value)}
                    >
                      {[50, 100, 200, 500].map((n) => (
                        <option key={n} value={n}>
                          {n} metres
                        </option>
                      ))}
                    </select>
                  </label>
                  <h3>Notify friends</h3>
                  <p>
                    Optional. These friends receive the place name on arrival
                    and departure only during active sharing with them.
                  </p>
                </>
              ) : (
                <>
                  <h3>Choose members</h3>
                  <p>
                    Only you can see this group. Use it to filter your map or
                    choose friends to share with.
                  </p>
                </>
              )}
              {friends.length
                ? selector()
                : screen === "group"
                  ? selector()
                  : null}
              <button className="primary" disabled={busy}>
                Save {screen}
              </button>
            </form>
            {item?.id && (
              <button
                className="line red"
                onClick={() =>
                  run(
                    screen,
                    { id: item.id, remove: true },
                    undefined,
                    "Removed.",
                  )
                }
              >
                <Trash2 />
                Remove {screen}
              </button>
            )}
          </>
        );
      case "point":
        return (
          point && (
            <>
              <h2>{point.name || "Dropped pin"}</h2>
              <p>
                {point.address || ""} {point.lat.toFixed(6)},{" "}
                {point.lon.toFixed(6)}
                {self ? " · " + fmt(distance(self, point)) + " away" : ""}
              </p>
              <button
                className="primary"
                onClick={() => navigate(point, point.name || "Dropped pin")}
              >
                <Navigation />
                Walking directions
              </button>
              <button className="soft" onClick={() => saveItem("place", point)}>
                <Bookmark />
                {point.id ? "Edit saved place" : "Save place"}
              </button>
              <button
                className="line"
                onClick={() => {
                  setPoint(null);
                  close();
                }}
              >
                Clear pin
              </button>
            </>
          )
        );
      case "route":
        return (
          route && (
            <>
              <h2>Walk to {route.title}</h2>
              <div className="row">
                <Footprints />
                <b>{route.minutes} min</b> · {fmt(route.d)}
              </div>
              <p>
                {route.approx
                  ? "Rough estimate using straight-line distance."
                  : "Walking route to the selected position. Refresh if your friend moves."}
              </p>
              {demo ? (
                <button className="primary" onClick={useLocation}>
                  Use my location for real directions
                </button>
              ) : privateMode ? (
                <p>External directions are off in Ghost mode.</p>
              ) : (
                <a
                  onClick={(e) => {
                    if (
                      !window.confirm("Send this destination to Google Maps?")
                    )
                      e.preventDefault();
                  }}
                  className="primary"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" +
                    route.to.lat +
                    "," +
                    route.to.lon
                  }
                >
                  <Navigation />
                  Open walking directions
                </a>
              )}
              <button
                className="soft"
                onClick={() => {
                  setRoute(null);
                  routeSeq.current++;
                  close();
                }}
              >
                End route
              </button>
              {route.steps?.map((s, i) => (
                <div className="line" key={i}>
                  {s.maneuver.type} {s.maneuver.modifier || ""} {s.name || ""}{" "}
                  <small>{fmt(s.distance)}</small>
                </div>
              ))}
            </>
          )
        );
    }
  }
  const content = body();
  const tabBar = (
    <div className="tabs">
      {tabs.map(([t, I], i) => (
        <button
          key={t}
          className={tab === i ? "active" : ""}
          onClick={() => {
            setTab(i);
            setOpen(true);
            setFilter("");
            setGroup("");
            setNearby(false);
          }}
        >
          <I size={18} />
          {t}
        </button>
      ))}
    </div>
  );
  const header = (
    <header>
      <button
        className="brand"
        onClick={() => {
          close();
          setTab(0);
          setFilter("");
          setGroup("");
          setNearby(false);
          if (pins.length)
            center({ ...pins[0].fix, all: pins.map((p) => p.fix) });
        }}
      >
        <img src="/favicon.svg" alt="" />
        Roam
      </button>
      {!state.me && (
        <button className="access-login" onClick={() => authTab()}>
          Log in
        </button>
      )}
      <IconButton
        title="Messages"
        icon={MessageCircle}
        onClick={() => show("inbox")}
      />
      <IconButton title="Notifications" icon={Bell} onClick={mark}>
        {unread > 0 && <i />}
      </IconButton>
    </header>
  );
  const plus = () =>
    tab === 0 ? add() : tab === 1 ? saveItem("place") : saveItem("group");
  return (
    <main
      className={
        "roam " +
        (theme ? "dark " : "") +
        (open ? "expanded " : "") +
        (demo ? "demo" : "live")
      }
    >
      <aside>
        {header}
        <button
          aria-label="Toggle friend list"
          className="handle"
          onClick={() => setOpen(!open)}
        >
          <i />
        </button>
        {tabBar}
        <div className="panel">
          <div className="title">
            <h1>
              {group && tab === 0 ? group.name : tabs[tab][0]}
              <span>
                {tab === 0
                  ? filtered.length
                  : tab === 1
                    ? me.places.length
                    : me.groups.length}
              </span>
            </h1>
            <button className="add" onClick={plus}>
              <Plus size={17} strokeWidth={2.8} />
              {["Add friend", "Save place", "New group"][tab]}
            </button>
          </div>
          {tab === 0 && (
            <div className="chips filters">
              <button
                onClick={() => {
                  setNearby(false);
                  setGroup("");
                  setFilter("");
                }}
                className={!nearby ? "sel" : ""}
              >
                All friends
              </button>
              <button
                onClick={() => setNearby(true)}
                className={nearby ? "sel" : ""}
              >
                <Radio size={16} />
                Nearby
              </button>
              <IconButton
                title="Filter friends"
                icon={SlidersHorizontal}
                onClick={() => show("filter")}
              />
            </div>
          )}
          <div className="list">
            {tab === 0 ? (
              <>
                {filtered.map(personRow)}
                {!filtered.length && (
                  <div className="empty">
                    <UsersRound />
                    <h3>
                      {friends.length ? "No matches" : "Find your people"}
                    </h3>
                    <p>
                      {friends.length
                        ? "Try all friends or check your location."
                        : "Add friends by ID or QR code. They appear here once they accept."}
                    </p>
                    <button
                      className="soft"
                      onClick={
                        friends.length
                          ? () => {
                              setNearby(false);
                              setFilter("");
                              setGroup("");
                            }
                          : add
                      }
                    >
                      {friends.length ? "Show everyone" : "Add a friend"}
                    </button>
                  </div>
                )}
                {requests.length > 0 &&
                  control(
                    requests.length + " friend request(s)",
                    UserPlus,
                    add,
                  )}
              </>
            ) : tab === 1 ? (
              <>
                {me.places.map((p) => (
                  <button
                    key={p.id}
                    className="line place"
                    onClick={() => pick(p)}
                  >
                    <Bookmark />
                    <b>{p.name}</b>
                    <small>{fmt(distance(p, self))}</small>
                  </button>
                ))}
                {!me.places.length && (
                  <div className="empty">
                    <Bookmark />
                    <h3>Keep your places handy</h3>
                    <p>
                      Tap the map or search for a destination, then save it and
                      set arrival alerts.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                {me.groups.map((g) => (
                  <div className="line" key={g.id}>
                    <button
                      className="who"
                      onClick={() => {
                        setGroup(g.id);
                        setTab(0);
                        setOpen(true);
                      }}
                    >
                      <b>{g.name}</b>
                      <small>{g.members.length} friends</small>
                    </button>
                    <IconButton
                      title="Edit group"
                      icon={Pencil}
                      onClick={() => saveItem("group", g)}
                    />
                    <IconButton
                      title="Share with group"
                      icon={Radio}
                      onClick={() => sharingBox(g.members)}
                    />
                  </div>
                ))}
                {!me.groups.length && (
                  <div className="empty">
                    <Users />
                    <h3>Group your friends</h3>
                    <p>
                      Create a private list for family, college or hostel
                      friends.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <button className="safety" onClick={safety}>
          <ShieldCheck size={21} />
          {me.checkin
            ? "Check in by " + shorttime(me.checkin.at)
            : "Safety center"}
          <ChevronRight size={17} />
        </button>
        <footer>
          <button className="whoami" onClick={account}>
            <Face a={me.avatar} size={44} />
            <span className="who">
              <b>
                {!state.me
                  ? "Log in or create account"
                  : demo
                    ? "My profile"
                    : me.name}
              </b>
              <small>
                <i className={sharing ? "online" : "off"} />
                {sharing
                  ? session
                    ? "Sharing with " + me.sharing.length
                    : "Sharing · other session"
                  : hidden
                    ? "Ghost mode"
                    : "Location sharing off"}
              </small>
            </span>
          </button>
          <IconButton
            title="Settings"
            icon={Settings2}
            onClick={() => show("settings")}
          />
        </footer>
      </aside>
      <section
        className="map"
        aria-label={demo ? "Illustrated sample map" : "Live map"}
      >
        <MapView
          {...{
            demo,
            pins,
            online: onlineMap && !privateMode,
            now,
            focus,
            onPin: openPin,
            onPick: pick,
            position: self,
            route,
            selection: point,
            locate: useLocation,
            theme,
            setTheme: chooseTheme,
            targets: center,
          }}
        />
        {!demo &&
          !pins.length &&
          !onlineMap &&
          !point &&
          !privateMode &&
          !focus &&
          !screen &&
          !query && (
            <div className="private-intro pop">
              <div className="privacy-icon">
                <ShieldCheck size={30} />
              </div>
              <h2>Your map starts private</h2>
              <p>
                Find yourself on a local grid. You choose when to load streets
                and who sees your pin.
              </p>
              <button className="primary" onClick={useLocation}>
                <LocateFixed />
                {device.pending ? "Locating…" : "Use my location"}
              </button>
              <button className="line blue" onClick={() => show("mapPrivacy")}>
                Choose map services
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        {!demo && !onlineMap && (
          <button
            className="private-map-btn"
            onClick={() => show("mapPrivacy")}
          >
            <ShieldCheck size={17} />
            {privateMode
              ? "Private map · Ghost mode"
              : "Private map · Show streets"}
          </button>
        )}
        <div className="mobileHeader">
          {header}
          <button
            aria-label="Profile and settings"
            onClick={() => show("settings")}
          >
            <Face a={me.avatar} size={37} />
          </button>
        </div>
        <div className="top">
          <div className="searchWrap">
            <form className="search" onSubmit={find}>
              <Search size={21} />
              <input
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  setResults(null);
                }}
                placeholder="Search friends or places"
                aria-label="Search friends or places"
                onFocus={() => {
                  if (query) setResults([]);
                }}
              />
              {query && (
                <IconButton
                  title="Clear search"
                  icon={X}
                  onClick={() => {
                    setResults(null);
                    search("");
                  }}
                />
              )}
            </form>
            {(loading || results || (query && !screen)) && (
              <div className="results pop">
                {loading ? (
                  <p>Searching…</p>
                ) : (
                  <>
                    {(
                      results ||
                      [...friends, ...(demo ? sites : me.places)].filter((p) =>
                        p.name.toLowerCase().includes(query.toLowerCase()),
                      )
                    ).map((v, i) => (
                      <button
                        key={i}
                        className="line"
                        onClick={() => {
                          search("");
                          setResults(null);
                          if (v.status) openPin(v);
                          else {
                            if (v.real && demo) switchMode(true);
                            pick(v);
                          }
                        }}
                      >
                        {v.status ? (
                          <Face a={v.avatar} size={31} />
                        ) : (
                          <MapPin />
                        )}
                        <span className="who">
                          <b>{v.name}</b>
                          {v.address && <small>{v.address}</small>}
                        </span>
                      </button>
                    ))}
                    {results && !results.length && (
                      <p>Nothing found. Include the city or street.</p>
                    )}
                    <button className="line blue" onClick={find}>
                      <Globe />
                      Search places on the map
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <button
            className={"ghost " + (hidden ? "enabled" : "")}
            onClick={() => {
              if (demo) {
                offlineMaps();
                setGhost(!ghost);
                tell(
                  !ghost
                    ? "Ghost mode on · sample map"
                    : "Ghost mode off · sample map",
                );
              } else if (!me.id) account();
              else stop(true);
            }}
          >
            <Ghost size={20} />
            <span>Ghost mode</span>
            <i />
          </button>
          <button className="sos" onClick={sos}>
            <ShieldAlert size={21} />
            SOS
          </button>
        </div>
        {!demo && pendingStop && (
          <div className="lost">
            Updates paused. Your last pin may be visible until the server
            confirms.
          </div>
        )}
        {!demo && !pendingStop && syncError && (
          <div className="lost">
            <WifiOff size={16} />
            Sync unavailable · positions may be outdated
          </div>
        )}
        <div className="bottom">
          {demo ? (
            <div className="demobadge">
              <i />
              Sample map
            </div>
          ) : (
            <button className="locinfo" onClick={() => show("device")}>
              <LocateFixed size={18} />
              {self
                ? "±" +
                  Math.ceil(self.acc) +
                  " m · " +
                  (active(myPin, now) ? age(self.t, now) : "Outdated")
                : device.pending
                  ? "Locating…"
                  : "Location off"}
            </button>
          )}
          <button
            className="locate"
            onClick={demo || !self ? useLocation : () => sharingBox()}
          >
            {demo || !self ? <LocateFixed size={21} /> : <Radio size={21} />}
            {demo || !self
              ? device.pending
                ? "Locating…"
                : "Use my location"
              : sharing
                ? "Manage sharing"
                : "Share location"}
          </button>
        </div>
        {route && screen !== "route" && (
          <button className="routeBadge" onClick={() => show("route")}>
            <Footprints />
            Walk · {route.minutes} min
          </button>
        )}
      </section>
      {screen && (
        <div
          className={
            "veil " + (authOpen || screen === "boot" ? "access-veil" : "")
          }
          onClick={() => {
            if (screen !== "boot") close();
          }}
        >
          <div
            className={
              "dialog pop " +
              (authOpen || screen === "boot" ? "access-dialog" : "")
            }
            role="dialog"
            aria-modal="true"
            aria-label={screen}
            onClick={(e) => e.stopPropagation()}
          >
            {screen !== "boot" && (!authOpen || !busy) && (
              <IconButton title="Close" cls="close" icon={X} onClick={close} />
            )}
            {screen === "filter" ? (
              <>
                <h2>Filter friends</h2>
                <input
                  placeholder="Name or location"
                  aria-label="Name or location"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <div className="chips">
                  <button
                    className={!group ? "sel" : ""}
                    onClick={() => setGroup("")}
                  >
                    Everyone
                  </button>
                  {me.groups.map((g) => (
                    <button
                      key={g.id}
                      className={groupId === g.id ? "sel" : ""}
                      onClick={() => setGroup(g.id)}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    close();
                    setOpen(true);
                  }}
                >
                  Show {filtered.length} friends
                </button>
              </>
            ) : (
              content
            )}
            {authOpen && (
              <button
                type="button"
                className="sample-access"
                disabled={busy}
                onClick={() => switchMode(false)}
              >
                Explore sample map
              </button>
            )}
          </div>
        </div>
      )}
      {message && (
        <button className="toast" role="status" onClick={() => say("")}>
          {message}
        </button>
      )}
    </main>
  );
}
