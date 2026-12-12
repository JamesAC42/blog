"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useEffect, useRef, useState } from "react";

type Props = { badge: string; lot: string; bars: string; next: string; siteKey: string };

/* The sign-in card (the mockup's #ad-signin): username, password, the bot check when it is set up. */
export default function LoginForm({ badge, lot, bars, next, siteKey }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "ok">("idle");
  const [theme, setTheme] = useState<"light" | "dark" | "auto">("auto");
  const ts = useRef<TurnstileInstance | undefined>(undefined);
  const userRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the document after hydration
    if (t === "light" || t === "dark") setTheme(t);
    userRef.current?.focus({ preventScroll: true });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state !== "idle") return;
    if (!username.trim() || !password) {
      setError(!username.trim() ? "enter the username" : "enter the password");
      return;
    }
    if (siteKey && !token) {
      setError("wait for the check below to finish");
      return;
    }
    setState("busy");
    setError("");
    let res: Response | null = null;
    try {
      res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username: username.trim(), password, ...(token ? { turnstileToken: token } : {}) }),
      });
    } catch {
      res = null;
    }
    if (res && res.ok) {
      setState("ok");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(() => window.location.assign(next), reduce ? 0 : 680);
      return;
    }
    setState("idle");
    setPassword("");
    setToken("");
    ts.current?.reset();
    setError(!res ? "no connection to the server" : res.status === 429 ? "too many attempts. try again in 15 minutes" : "sign-in failed");
  }

  return (
    <main id="admin">
      <div className="ad-shell">
        <div className="ad-signin" id="ad-signin">
          <form className={"ad-sform ad-brk" + (state === "ok" ? " is-ok" : "")} id="ad-sform" method="post" action="/api/admin/auth/login" noValidate onSubmit={submit} aria-label="sign in">
            <div className="ad-label-top">
              <b className="ad-label-name">{badge || "your name"}</b>
              <span className="ad-label-rule" aria-hidden="true"></span>
            </div>
            <svg className="ad-bc" viewBox="0 0 179 22" preserveAspectRatio="none" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: bars }} />
            <div className="ad-f">
              <div className="ad-f-top">
                <label htmlFor="ad-s-user">account</label>
                <span>admin</span>
              </div>
              <input ref={userRef} id="ad-s-user" className="ad-in" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="ad-f">
              <div className="ad-f-top">
                <label htmlFor="ad-s-pw">password</label>
              </div>
              <input id="ad-s-pw" className="ad-in" type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {siteKey ? (
              <Turnstile
                ref={ts}
                siteKey={siteKey}
                options={{ theme, size: "flexible" }}
                onSuccess={setToken}
                onExpire={() => setToken("")}
                onError={() => {
                  setToken("");
                  setError("the check did not load. reload the page");
                }}
              />
            ) : null}
            <button className="ad-btn ad-pri ad-k" type="submit" id="ad-signin-btn" disabled={state === "busy"}>
              {state === "ok" ? "signed in" : state === "busy" ? "checking…" : "sign in"}
            </button>
            <p className="ad-snote">
              <span role="alert" className={error ? "ad-serr" : undefined}>{error}</span>
              <span>LOT {lot}</span>
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
