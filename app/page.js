"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  AtSign,
  Check,
  CircleCheck,
  Copy,
  Crown,
  Link2,
  Mail,
  Sparkles,
  UserRound,
  UsersRound,
} from "lucide-react";
import styles from "./page.module.css";

const VIP_CARD_KEY = "nayspera_vip_card";
const FOUNDER_COUNT_KEY = "nayspera_cached_founder_count";

function cacheFounderCount(totalCount) {
  try {
    window.localStorage.setItem(FOUNDER_COUNT_KEY, String(totalCount));
  } catch (error) {
    console.warn("Could not cache the live founder count.", error);
  }
}

function getSavedVipCard() {
  const savedCard = JSON.parse(window.localStorage.getItem(VIP_CARD_KEY));
  if (
    !savedCard ||
    typeof savedCard.full_name !== "string" ||
    typeof savedCard.username !== "string" ||
    !/^[a-z0-9_]{3,24}$/.test(savedCard.username)
  ) {
    return null;
  }
  return {
    ...savedCard,
    referrals_count: Number.isInteger(savedCard.referrals_count)
      ? savedCard.referrals_count
      : 0,
  };
}

const emptyForm = {
  full_name: "",
  username: "",
  email: "",
  referred_by: "",
  location_consent: false,
};

const founderImage =
  "https://cjhdujuogvkzeoufrhhm.supabase.co/storage/v1/object/public/posts/Neon%20Alien%20Planet%20Cityscape.png";
const emblemImage =
  "https://cjhdujuogvkzeoufrhhm.supabase.co/storage/v1/object/public/posts/Nayspera%20Futuristic%20Chrome%20Emblem%20(1).png";

export default function HomePage() {
  const [form, setForm] = useState(emptyForm);
  const [registration, setRegistration] = useState(null);
  const [totalCount, setTotalCount] = useState(null);
  const [countUnavailable, setCountUnavailable] = useState(false);
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [vipAccessReady, setVipAccessReady] = useState(false);

  useEffect(() => {
    try {
      const cachedFounderCount = window.localStorage.getItem(FOUNDER_COUNT_KEY);
      if (cachedFounderCount !== null) {
        const parsedCount = Number(cachedFounderCount);
        if (Number.isInteger(parsedCount) && parsedCount >= 0) {
          setTotalCount(parsedCount);
        }
      }
    } catch (error) {
      console.warn("Could not read the cached founder count.", error);
    }

    let restoredUsername = null;
    try {
      const savedCard = getSavedVipCard();
      if (savedCard) {
        restoredUsername = savedCard.username;
        setRegistration(savedCard);
        setVipAccessReady(true);
        setStatus("registered");
      }
    } catch {
      setNoticeMsg("Saved VIP access could not be read. You can still reserve your username.");
    }

    const referral = new URLSearchParams(window.location.search).get("ref");
    if (referral) {
      setForm((current) => ({
        ...current,
        referred_by: referral.replace(/^@/, "").toLowerCase(),
      }));
    }

    fetch("/api/pre-register")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Founder count unavailable.");
        if (!Number.isInteger(data.totalCount) || data.totalCount < 0) {
          throw new Error("Founder count unavailable.");
        }
        setTotalCount(data.totalCount);
        setCountUnavailable(false);
        cacheFounderCount(data.totalCount);
      })
      .catch(() => setCountUnavailable(true));

    if (restoredUsername) refreshReferralCount(restoredUsername);
  }, []);

  const refreshReferralCount = async (username) => {
    try {
      const response = await fetch(
        `/api/pre-register?username=${encodeURIComponent(username)}`
      );
      if (!response.ok) throw new Error("Could not refresh referral count.");
      const data = await response.json();
      const referralsCount = data.referrals_count ?? data.referralsCount;
      if (!Number.isInteger(referralsCount)) return;

      setRegistration((current) =>
        current?.username === username
          ? { ...current, referrals_count: referralsCount }
          : current
      );
      try {
        const savedCard = JSON.parse(window.localStorage.getItem(VIP_CARD_KEY));
        if (savedCard?.username === username) {
          window.localStorage.setItem(
            VIP_CARD_KEY,
            JSON.stringify({ ...savedCard, referrals_count: referralsCount })
          );
        }
      } catch {
        setNoticeMsg("Your referral total will refresh the next time you visit.");
      }
    } catch {
      setNoticeMsg("Your referral total will refresh shortly.");
    }
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrorMsg("");
  };

  const submit = async (event) => {
    event.preventDefault();
    let savedCard = null;
    let savedCardUnavailable = false;
    try {
      savedCard = getSavedVipCard();
    } catch {
      savedCardUnavailable = true;
    }
    if (savedCard) {
      setRegistration(savedCard);
      setVipAccessReady(true);
      setStatus("registered");
      return;
    }
    setStatus("submitting");
    setErrorMsg("");
    setNoticeMsg(
      savedCardUnavailable
        ? "Saved VIP access could not be checked. Continuing with registration."
        : ""
    );

    try {
      const response = await fetch("/api/pre-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.full_name,
          username: form.username,
          email: form.email,
          referral_username: form.referred_by,
          location_consent: form.location_consent,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.message === "string" ? data.message : "");
      }

      const vipCard = {
        full_name: data.full_name,
        username: data.username,
        referrals_count: Number.isInteger(data.referrals_count)
          ? data.referrals_count
          : 0,
      };
      let accessSaved = false;
      try {
        let savedCard = null;
        try {
          savedCard = getSavedVipCard();
        } catch {
          savedCard = null;
        }
        if (!savedCard || savedCard.username === vipCard.username) {
          window.localStorage.setItem(VIP_CARD_KEY, JSON.stringify(vipCard));
          accessSaved = true;
        } else {
          setRegistration(savedCard);
          setVipAccessReady(true);
          setStatus("registered");
          setNoticeMsg("This browser already has a different VIP Founder Pass saved.");
          return;
        }
      } catch {
        setNoticeMsg(
          "Your reservation is confirmed, but browser storage is unavailable. Enable local storage to unlock the preview."
        );
      }
      setRegistration(vipCard);
      setVipAccessReady(accessSaved);
      setStatus("registered");

      fetch("/api/pre-register")
        .then(async (countResponse) => {
          if (!countResponse.ok) throw new Error("Could not refresh founder count.");
          const countData = await countResponse.json();
          if (!Number.isInteger(countData.totalCount) || countData.totalCount < 0) {
            throw new Error("Could not refresh founder count.");
          }
          setTotalCount(countData.totalCount);
          setCountUnavailable(false);
          cacheFounderCount(countData.totalCount);
        })
        .catch(() => {
          setNoticeMsg("Your reservation is confirmed. The live founder count will refresh shortly.");
        });

      refreshReferralCount(data.username);
    } catch (error) {
      setStatus("idle");
      setErrorMsg(error instanceof Error ? error.message : "");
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
      setNoticeMsg("Your browser blocked clipboard access. Copy your referral link from the address bar.");
    }
  };

  const usernameIsValid = /^[a-z0-9_]{3,24}$/.test(form.username);

  return (
    <main className={styles.page} style={{ "--founder-image": `url("${founderImage}")` }}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="Nayspera home">
          <img
            className={styles.brandImage}
            src={emblemImage}
            alt="NAYSPERA"
          />
        </Link>
        <Link className={styles.previewButton} href="/discover">
          Preview Platform <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>

      <section className={styles.hero}>
        <div className={styles.copy}>
          <div className={styles.eyebrow}>
            <Sparkles size={14} aria-hidden="true" />
            THE NEXT CREATOR ERA STARTS HERE
          </div>
          <h1>
            Your name.
            <br />
            Your place.
            <br />
            <span>Reserved.</span>
          </h1>
          <p className={styles.lede}>
            Get in early, claim your NAYSPERA identity, and invite your people
            into what comes next.
          </p>
          <div className={styles.founderProof}>
            <span className={styles.proofIcon}>
              <UsersRound size={23} aria-hidden="true" />
            </span>
            <div className={styles.proofText}>
              <strong>First 5,000 Founders Get Verified Badge</strong>
              <span>
                {totalCount !== null
                  ? `${totalCount.toLocaleString()} founders have reserved their place`
                  : countUnavailable
                    ? "Live founder count is temporarily unavailable"
                    : "Loading live founder count…"}
              </span>
            </div>
            <ArrowRight className={styles.proofArrow} size={19} aria-hidden="true" />
          </div>
        </div>

        <div className={styles.cardWrap}>
          {registration ? (
            <section className={styles.pass} aria-live="polite">
              <div className={styles.passTop}>
                <span className={styles.passSeal}>
                  <Crown size={22} aria-hidden="true" />
                </span>
                <span className={styles.passLabel}>VIP FOUNDER PASS</span>
              </div>
              <div className={styles.passBody}>
                <span className={styles.cardStep}>YOUR PLACE IS RESERVED</span>
                <h2>
                  Welcome to the
                  <br />
                  <span>founders circle.</span>
                </h2>
                <div className={styles.passUsername}>@{registration.username}</div>
                <p>Bring your people with you and grow your place in NAYSPERA.</p>
                <div className={styles.referralCount}>
                  <span>YOUR REFERRALS</span>
                  <strong>{registration.referrals_count}</strong>
                </div>
                <button
                  className={styles.copyButton}
                  type="button"
                  onClick={copyReferralLink}
                >
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                  {copied ? "Referral link copied" : "Copy your referral link"}
                </button>
                {vipAccessReady && (
                  <Link className={styles.enterPlatform} href="/discover">
                    Enter Pre-Launch Platform Preview <ArrowRight size={17} />
                  </Link>
                )}
                {noticeMsg && (
                  <p className={styles.notice} role="status">{noticeMsg}</p>
                )}
                {process.env.NODE_ENV !== "production" && (
                  <button
                    className={styles.resetButton}
                    type="button"
                    onClick={() => {
                      window.localStorage.removeItem(VIP_CARD_KEY);
                      setRegistration(null);
                      setVipAccessReady(false);
                      setForm(emptyForm);
                      setStatus("idle");
                      setNoticeMsg("");
                      setErrorMsg("");
                    }}
                  >
                    Register a different VIP @username
                  </button>
                )}
              </div>
              <div className={styles.passFoot}>
                <span>EARLY ACCESS · 001</span>
                <span>NAYSPERA</span>
              </div>
            </section>
          ) : (
            <section className={styles.formCard}>
              <div className={styles.formHeading}>
                <span className={styles.cardStep}>01 / RESERVE YOUR HANDLE</span>
                <h2>
                  Claim your <span>VIP</span> name.
                </h2>
                <p>Your first step into the NAYSPERA community.</p>
              </div>
              <form className={styles.form} onSubmit={submit}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Full name</span>
                  <span className={styles.fieldControl}>
                    <UserRound size={17} aria-hidden="true" />
                    <input
                      autoComplete="name"
                      maxLength={100}
                      name="full_name"
                      onChange={(event) => updateForm("full_name", event.target.value)}
                      placeholder="How should we welcome you?"
                      required
                      value={form.full_name}
                    />
                  </span>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>VIP username</span>
                  <span className={styles.fieldControl}>
                    <AtSign size={17} aria-hidden="true" />
                    <input
                      autoComplete="username"
                      maxLength={24}
                      name="username"
                      onChange={(event) =>
                        updateForm(
                          "username",
                          event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")
                        )
                      }
                      placeholder="yourname"
                      required
                      value={form.username}
                    />
                    {usernameIsValid && (
                      <CircleCheck
                        className={styles.usernameCheck}
                        size={19}
                        aria-label="Username format looks good"
                      />
                    )}
                  </span>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Email address</span>
                  <span className={styles.fieldControl}>
                    <Mail size={17} aria-hidden="true" />
                    <input
                      autoComplete="email"
                      maxLength={254}
                      name="email"
                      onChange={(event) =>
                        updateForm("email", event.target.value.toLowerCase())
                      }
                      placeholder="you@example.com"
                      required
                      type="email"
                      value={form.email}
                    />
                  </span>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    Referral username <small>OPTIONAL</small>
                  </span>
                  <span className={styles.fieldControl}>
                    <Link2 size={17} aria-hidden="true" />
                    <input
                      maxLength={24}
                      name="referred_by"
                      onChange={(event) =>
                        updateForm(
                          "referred_by",
                          event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")
                        )
                      }
                      placeholder="Who invited you?"
                      value={form.referred_by}
                    />
                  </span>
                </label>
                <label className={styles.checkbox}>
                  <input
                    checked={form.location_consent}
                    name="location_consent"
                    onChange={(event) =>
                      updateForm("location_consent", event.target.checked)
                    }
                    type="checkbox"
                  />
                  <span>Keep me posted about regional launch updates</span>
                </label>
                {errorMsg && (
                  <p className={styles.error} role="alert">{errorMsg}</p>
                )}
                {noticeMsg && (
                  <p className={styles.notice} role="status">{noticeMsg}</p>
                )}
                <button
                  className={styles.submit}
                  type="submit"
                  disabled={status === "submitting"}
                >
                  {status === "submitting"
                    ? "Reserving your place…"
                    : <>Reserve my VIP username <ArrowRight size={18} /></>}
                </button>
                <p className={styles.privacy}>
                  Your details stay private. No spam, just your early-access pass.
                </p>
              </form>
            </section>
          )}
        </div>
      </section>

      <section className={styles.creatorProgram} aria-labelledby="creator-program-heading">
        <div className={styles.creatorProgramHeading}>
          <span className={styles.cardStep}>GROW WITH NAYSPERA</span>
          <h2 id="creator-program-heading">Creator Partner Program</h2>
          <p>Zero-cash-burn rewards for building your community at every milestone.</p>
        </div>
        <div className={styles.creatorTiers}>
          <article className={styles.creatorTier}>
            <span className={styles.tierRange}>50–249 REFERRALS</span>
            <h3>Rising Creator</h3>
            <ul>
              <li>Verified Cyan Badge</li>
              <li>1,000+ guaranteed post reach boost</li>
            </ul>
          </article>
          <article className={styles.creatorTier}>
            <span className={styles.tierRange}>250–999 REFERRALS</span>
            <h3>Pro Partner</h3>
            <ul>
              <li>1 Month Free Pro Plan</li>
              <li>10,000+ guaranteed reach</li>
              <li>1-Year Extra Discount for all referred users</li>
            </ul>
          </article>
          <article className={styles.creatorTier}>
            <span className={styles.tierRange}>1,000–4,999 REFERRALS</span>
            <h3>Elite Creator</h3>
            <ul>
              <li>3 Months Free Pro Plan</li>
              <li>Home Featured placement</li>
              <li>50,000+ reach</li>
              <li>1-Year Extra Discount for referred users</li>
            </ul>
          </article>
          <article className={styles.creatorTier}>
            <span className={styles.tierRange}>5,000+ REFERRALS</span>
            <h3>Legend Ambassador</h3>
            <ul>
              <li>1 Year Free Pro Plan</li>
              <li>100% Active Feed Reach Boost</li>
              <li>Official Founding Ambassador badge</li>
            </ul>
          </article>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>MADE FOR WHAT’S NEXT.</span>
        <span>© {new Date().getFullYear()} NAYSPERA · ALL RIGHTS RESERVED</span>
      </footer>
    </main>
  );
}
