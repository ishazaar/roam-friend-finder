import React, { useState } from "react";
import {
  Eye,
  EyeOff,
  UserRound,
  LockKeyhole,
  MapPin,
  LoaderCircle,
} from "lucide-react";

export default function Access({
  signup,
  onTab,
  onSubmit,
  busy,
  error,
  onClear,
}) {
  const [showPassword, reveal] = useState(false);
  const [validation, setValidation] = useState("");
  const [user, setUser] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState("");
  function clear() {
    setValidation("");
    onClear();
  }
  function tab(mode) {
    if (mode === signup || busy) return;
    clear();
    setPassword("");
    reveal(false);
    onTab(mode);
  }
  function submit(e) {
    e.preventDefault();
    if (busy) return;
    clear();
    const fields = new FormData(e.currentTarget);
    const handle = String(fields.get("username") || "").trim();
    const pass = String(fields.get("password") || "");
    if (!/^[a-z0-9_]{3,30}$/i.test(handle))
      return setValidation(
        "Use 3–30 letters, numbers or underscores for your username.",
      );
    if (pass.length < 10 || pass.length > 128)
      return setValidation("Your password needs 10 to 128 characters.");
    onSubmit({
      user: handle,
      password: pass,
      ...(signup
        ? { name: String(fields.get("name") || "").trim() || handle }
        : {}),
    });
  }
  return (
    <>
      <div className="access-brand">
        <img src="/favicon.svg" alt="" />
        Roam
      </div>
      <div className="access-heading">
        <h2>{signup ? "Create your account" : "Welcome back"}</h2>
        <p>
          {signup
            ? "Your location stays private until you share it."
            : "Log in to see your friends on the map."}
        </p>
      </div>
      <div className="access-tabs" role="group" aria-label="Account options">
        <button
          type="button"
          disabled={busy}
          aria-pressed={!signup}
          onClick={() => tab(false)}
        >
          Log in
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={signup}
          onClick={() => tab(true)}
        >
          Create account
        </button>
      </div>
      <form onSubmit={submit} aria-busy={busy} noValidate onInput={clear}>
        {signup && (
          <label>
            Display name{" "}
            <span className="access-field">
              <MapPin size={18} />
              <input
                name="name"
                autoComplete="nickname"
                value={name}
                placeholder="Optional"
                maxLength={30}
                onChange={(e) => setName(e.target.value)}
              />
            </span>
          </label>
        )}
        <label>
          Username
          <span className="access-field">
            <UserRound size={18} />
            <input
              name="username"
              required
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="username"
              value={user}
              placeholder={signup ? "Choose a username" : "Enter your username"}
              maxLength={30}
              onChange={(e) => setUser(e.target.value)}
            />
          </span>
        </label>
        <div className="pass-field">
          <label htmlFor="roam-password">Password</label>
          <div className="access-field">
            <LockKeyhole size={18} />
            <input
              name="password"
              id="roam-password"
              required
              minLength={10}
              maxLength={128}
              autoComplete={signup ? "new-password" : "current-password"}
              type={showPassword ? "text" : "password"}
              value={password}
              placeholder={
                signup ? "At least 10 characters" : "Enter your password"
              }
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => reveal(!showPassword)}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </div>
        {(validation || error) && (
          <div role="alert" className="account-error">
            {validation || error}
          </div>
        )}
        <button className="primary" disabled={busy}>
          {busy ? (
            <>
              <LoaderCircle className="spin" size={20} />
              {signup ? "Creating account…" : "Logging in…"}
            </>
          ) : signup ? (
            "Create account"
          ) : (
            "Log in"
          )}
        </button>
      </form>
    </>
  );
}
