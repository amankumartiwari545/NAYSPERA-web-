"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, Crown, Sparkles } from "lucide-react";

const VIP_CARD_KEY = "nayspera_vip_card";

const emptyForm = {
  full_name: "",
  username: "",
  email: "",
  referral_username: "",
  regional_alerts: false,
};

export default function HomePage() {
  const [form, setForm] = useState(emptyForm);
  const [registration, setRegistration] = useState(null);
  const [totalCount, setTotalCount] = useState(null);
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [vipAccessReady, setVipAccessReady] = useState(false);

  useEffect(() => {
    try {
      const savedCard = JSON.parse(window.localStorage.getItem(VIP_CARD_KEY));
      if (
        savedCard &&
        typeof savedCard.full_name === "string" &&
        typeof savedCard.username === "string" &&
        /^[a-z0-9_]{3,24}$/.test(savedCard.username)
      ) {
        setRegistration({
          ...savedCard,
          referrals_count: Number.isInteger(savedCard.referrals_count)
            ? savedCard.referrals_count
            : 0,
        });
        setVipAccessReady(true);
        setStatus("registered");
      }
    } catch {
      setMessage("Saved VIP access could not be read. You can still reserve your username.");
    }

    const referral = new URLSearchParams(window.location.search).get("ref");
    if (referral) {
      setForm((current) => ({
        ...current,
        referral_username: referral.replace(/^@/, "").toLowerCase(),
      }));
    }

    fetch("/api/pre-register")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Could not load the founder count.");
        setTotalCount(data.totalCount);
      })
      .catch(() => setMessage("Founder count is temporarily unavailable. You can still reserve your username."));
  }, []);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setStatus("submitting");
    setMessage("");

    try {
      const response = await fetch("/api/pre-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "We couldn't complete your reservation. Please try again.");

      const vipCard = {
        full_name: data.full_name,
        username: data.username,
        referrals_count: Number.isInteger(data.referrals_count) ? data.referrals_count : 0,
      };
      let accessSaved = false;
      try {
        window.localStorage.setItem(VIP_CARD_KEY, JSON.stringify(vipCard));
        accessSaved = true;
      } catch {
        setMessage("Your reservation is confirmed, but browser storage is unavailable. Enable local storage to unlock the preview.");
      }
      setRegistration(data);
      setVipAccessReady(accessSaved);
      setStatus("registered");
      try {
        const countResponse = await fetch("/api/pre-register");
        if (countResponse.ok) {
          const countData = await countResponse.json();
          setTotalCount(countData.totalCount);
        } else if (accessSaved) {
          setMessage("Your reservation is confirmed. The live founder count will refresh shortly.");
        }
      } catch {
        if (accessSaved) {
          setMessage("Your reservation is confirmed. The live founder count will refresh shortly.");
        }
      }
    } catch (error) {
      setStatus("idle");
      setMessage(error.message || "We couldn't complete your reservation. Please try again.");
    }
  };

  const copyReferralLink = async () => {
    if (!registration?.username) return;
    const referralLink = `${window.location.origin}/?ref=${encodeURIComponent(registration.username)}`;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setMessage("Your browser blocked clipboard access. Copy your referral link from the address bar.");
    }
  };

  return (
    <main className="pr-page">
      <header className="pr-nav">
        <a className="pr-brand" href="/" aria-label="Nayspera home">
          <span className="pr-brand__mark"><Sparkles size={17} /></span>
          NAYSPERA
        </a>
        <span className="pr-nav__status"><span /> PRIVATE PRE-LAUNCH</span>
      </header>

      <section className="pr-hero">
        <div className="pr-copy">
          <div className="pr-eyebrow"><span /> THE NEXT CREATOR ERA STARTS HERE</div>
          <h1>Your name.<br />Your place.<br /><em>Reserved.</em></h1>
          <p className="pr-lede">
            Get in early, claim your NAYSPERA identity, and invite your people into what comes next.
          </p>
          <div className="pr-founder-proof">
            <div className="pr-proof-icon"><Crown size={18} /></div>
            <div>
              <strong>First 5,000 Founders Get Verified Badge</strong>
              <span>
                {totalCount === null ? "Loading live founder count…" : `${totalCount.toLocaleString()} people have reserved their place`}
              </span>
            </div>
          </div>
        </div>

        <div className="pr-card-wrap">
          {registration ? (
            <section className="pr-pass" aria-live="polite">
              <div className="pr-pass__top">
                <span className="pr-pass__seal"><Crown size={22} /></span>
                <span className="pr-pass__label">FOUNDERS CIRCLE · VIP ACCESS</span>
              </div>
              <div className="pr-pass__body">
                <span className="pr-pass__eyebrow">YOUR VIP FOUNDER PASS</span>
                <h2>You’re on the list,<br /><em>{registration.full_name}</em></h2>
                <div className="pr-pass__username">@{registration.username}</div>
                <p>Your place is reserved. Bring your people with you.</p>
                <button className="pr-copy-button" type="button" onClick={copyReferralLink}>
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                  {copied ? "Referral link copied" : "Copy your referral link"}
                </button>
                <div className="pr-referral-count">
                  <span>YOUR REFERRALS</span>
                  <strong>{registration.referrals_count}</strong>
                </div>
                {vipAccessReady && (
                  <Link className="pr-enter-platform" href="/discover">
                    Enter the platform preview <ArrowRight size={17} />
                  </Link>
                )}
                {message && <p className="pr-message" role="status">{message}</p>}
              </div>
              <div className="pr-pass__foot"><span>EARLY ACCESS · 001</span><span>NAYSPERA</span></div>
            </section>
          ) : (
            <section className="pr-form-card">
              <div className="pr-form-heading">
                <span className="pr-form-step">01 / RESERVE YOUR HANDLE</span>
                <h2>Claim your <em>VIP name.</em></h2>
                <p>Your first step into the NAYSPERA community.</p>
              </div>
              <form className="pr-form" onSubmit={submit}>
                <label>
                  <span>Full name</span>
                  <input
                    autoComplete="name"
                    maxLength={100}
                    name="full_name"
                    onChange={(event) => updateForm("full_name", event.target.value)}
                    placeholder="How should we welcome you?"
                    required
                    value={form.full_name}
                  />
                </label>
                <label>
                  <span>VIP username</span>
                  <div className="pr-username-input">
                    <span>@</span>
                    <input
                      autoComplete="username"
                      maxLength={24}
                      name="username"
                      onChange={(event) => updateForm("username", event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                      placeholder="yourname"
                      required
                      value={form.username}
                    />
                  </div>
                </label>
                <label>
                  <span>Email address</span>
                  <input
                    autoComplete="email"
                    maxLength={254}
                    name="email"
                    onChange={(event) => updateForm("email", event.target.value.toLowerCase())}
                    placeholder="you@example.com"
                    required
                    type="email"
                    value={form.email}
                  />
                </label>
                <label>
                  <span>Referral username <small>OPTIONAL</small></span>
                  <div className="pr-username-input">
                    <span>@</span>
                    <input
                      maxLength={24}
                      name="referral_username"
                      onChange={(event) => updateForm("referral_username", event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                      placeholder="Who invited you?"
                      value={form.referral_username}
                    />
                  </div>
                </label>
                <label className="pr-checkbox">
                  <input
                    checked={form.regional_alerts}
                    onChange={(event) => updateForm("regional_alerts", event.target.checked)}
                    type="checkbox"
                  />
                  <span>Keep me posted about regional launch updates</span>
                </label>
                {message && <p className="pr-message" role="alert">{message}</p>}
                <button className="pr-submit" type="submit" disabled={status === "submitting"}>
                  {status === "submitting" ? "Reserving your place…" : <>Reserve my VIP username <ArrowRight size={17} /></>}
                </button>
                <p className="pr-privacy">Your details stay private. No spam, just your early-access pass.</p>
              </form>
            </section>
          )}
        </div>
      </section>

      <footer className="pr-footer">
        <span>MADE FOR WHAT’S NEXT.</span>
        <span>© {new Date().getFullYear()} NAYSPERA</span>
      </footer>
    </main>
  );
}
