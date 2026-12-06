import { createHash } from "node:crypto";

export const runtime = "nodejs";

const TABLE = "pre_registrations";
const REGISTRATION_FIELDS = "full_name,username,referrals_count";
const TRUSTED_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "ymail.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
]);

class SupabaseHttpError extends Error {
  constructor(operation, status, body) {
    super(`Supabase ${operation} failed with HTTP ${status}.`);
    this.name = "SupabaseHttpError";
    this.operation = operation;
    this.status = status;
    this.body = body;
  }
}

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return { url, anonKey: key };
}

function supabaseHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

function serviceUnavailable() {
  return Response.json(
    { message: "Pre-registration is temporarily unavailable. Please try again soon." },
    { status: 503 }
  );
}

async function responseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function logSupabaseFailure(method, operation, error) {
  if (error instanceof SupabaseHttpError) {
    console.error(`Supabase pre-registration ${method} failed during ${operation}`, {
      status: error.status,
      body: error.body,
    });
    return;
  }
  console.error(`Pre-registration ${method} failed during ${operation}`, error);
}

function supabaseFailureMessage(error, action) {
  if (!(error instanceof SupabaseHttpError)) {
    return `We couldn't ${action}. Please try again shortly.`;
  }

  const body = error.body && typeof error.body === "object" ? error.body : {};
  const code = typeof body.code === "string" ? body.code : "";
  const detail = [body.message, body.details, body.hint]
    .filter((part) => typeof part === "string")
    .join(" ")
    .toLowerCase();

  if (code === "42501") {
    if (error.operation === "stats") {
      return "Supabase's anon role cannot execute get_pre_registration_stats. Grant EXECUTE on the RPC to anon.";
    }
    if (error.operation === "count" || error.operation === "select") {
      return "Supabase's anon role cannot read pre_registrations. Grant SELECT on the required columns and check the table's RLS SELECT policy.";
    }
    return "Supabase's anon role cannot insert into pre_registrations. Check its INSERT grant, any required sequence grant, and the RLS INSERT policy.";
  }
  if (error.status === 401) {
    return "Supabase rejected the project API key. Check that the Supabase URL and publishable key belong to the same project.";
  }
  if (error.status === 403) {
    return "Supabase denied this request. Check the anon role's table grants and row-level security policies.";
  }
  if (code === "23514") {
    return "The registration was rejected by a database check constraint. Check the submitted details and the pre_registrations table rules.";
  }
  if (code.startsWith("PGRST") && error.status >= 500) {
    return "Supabase could not process this table request. Check that public.pre_registrations is exposed and its schema is up to date.";
  }
  if (code === "P0001" || detail.includes("trigger")) {
    return "A database trigger prevented this registration. Check the pre_registrations triggers and database logs.";
  }
  if (code === "23502" || code === "23503" || code === "22P02") {
    return "The registration data does not match the database schema. Check the pre_registrations column types and required fields.";
  }
  return `Supabase couldn't ${action} (HTTP ${error.status}). Check the pre_registrations grants, RLS policies, and database rules.`;
}

async function selectRows(config, query) {
  const response = await fetch(
    `${config.url}/rest/v1/${TABLE}?${query}`,
    { headers: supabaseHeaders(config.anonKey), cache: "no-store" }
  );
  const payload = await responseBody(response);
  if (!response.ok) {
    throw new SupabaseHttpError("select", response.status, payload);
  }
  if (response.ok && !Array.isArray(payload)) {
    throw new Error("Supabase returned an invalid registration response.");
  }
  return { response, payload };
}

async function getRegistrationStats(config, username) {
  const response = await fetch(
    `${config.url}/rest/v1/rpc/get_pre_registration_stats`,
    {
      method: "POST",
      headers: supabaseHeaders(config.anonKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ p_username: username || null }),
      cache: "no-store",
    }
  );
  const payload = await responseBody(response);
  if (!response.ok) throw new SupabaseHttpError("stats", response.status, payload);
  const stats = Array.isArray(payload) ? payload[0] : payload;
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) {
    throw new Error("Supabase returned invalid pre-registration statistics.");
  }
  const totalCount = stats.total_count ?? stats.totalCount;
  if (!Number.isInteger(totalCount)) {
    throw new Error("Supabase returned an invalid pre-registration count.");
  }
  return { ...stats, totalCount };
}

async function findByEmail(config, email) {
  const query = new URLSearchParams({
    select: REGISTRATION_FIELDS,
    email: `eq.${email}`,
    limit: "1",
  });
  const { response, payload } = await selectRows(config, query);
  if (!response.ok) throw new Error("Could not retrieve the existing registration.");
  return payload?.[0] ?? null;
}

function registrationSummary(row) {
  if (
    !row ||
    typeof row.full_name !== "string" ||
    typeof row.username !== "string" ||
    !Number.isInteger(row.referrals_count)
  ) {
    throw new Error("Supabase returned incomplete registration details.");
  }
  return {
    full_name: row.full_name,
    username: row.username,
    referrals_count: row.referrals_count,
  };
}

function detectDeviceType(userAgent = "") {
  if (/android/i.test(userAgent)) return "Android";
  if (/iPad|iPhone|iPod/i.test(userAgent)) return "iOS";
  return "Desktop";
}

function getClientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    null
  );
}

function normalizeEmail(email) {
  const [localPart, domain] = email.split("@");
  if (domain !== "gmail.com") return email;
  return `${localPart.split("+", 1)[0].replaceAll(".", "")}@${domain}`;
}

function isTrustedEmail(email) {
  const domain = email.split("@")[1];
  return (
    TRUSTED_EMAIL_DOMAINS.has(domain) ||
    domain.endsWith(".edu") ||
    domain.endsWith(".ac.in")
  );
}

function isMissingIpHashColumn(error) {
  if (!(error instanceof SupabaseHttpError)) return false;
  const body = error.body && typeof error.body === "object" ? error.body : {};
  const detail = [body.message, body.details, body.hint]
    .filter((part) => typeof part === "string")
    .join(" ")
    .toLowerCase();
  return (
    body.code === "42703" ||
    body.code === "PGRST204" ||
    (detail.includes("ip_hash") &&
      (detail.includes("does not exist") || detail.includes("schema cache")))
  );
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

async function sendWelcomeEmail({ email, fullName, username, origin }) {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.SENDER_EMAIL?.trim();
  if (!apiKey || !senderEmail) {
    throw new Error("BREVO_API_KEY and SENDER_EMAIL must be configured.");
  }

  const referralLink = `${origin}/?ref=${encodeURIComponent(username)}`;
  const safeName = escapeHtml(fullName);
  const safeUsername = escapeHtml(username);
  const safeReferralLink = escapeHtml(referralLink);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: senderEmail, name: "NAYSPERA" },
      to: [{ email, name: fullName }],
      subject: "Welcome to NAYSPERA — your VIP Founder Pass",
      htmlContent: `
        <!doctype html>
        <html lang="en">
          <body style="margin:0;background:#050b19;color:#e8f2ff;font-family:Arial,sans-serif;padding:32px 16px;">
            <table role="presentation" style="max-width:600px;width:100%;margin:0 auto;background:#0b1428;border:1px solid #1c2b45;border-radius:20px;overflow:hidden;">
              <tr><td style="padding:36px 32px 12px;text-align:center;">
                <p style="margin:0;color:#55ddff;font-size:13px;font-weight:bold;letter-spacing:3px;">NAYSPERA</p>
                <h1 style="margin:18px 0 10px;color:#ffffff;font-size:30px;">Your place is reserved.</h1>
                <p style="margin:0;color:#a8bbd5;font-size:16px;">Welcome, ${safeName}.</p>
              </td></tr>
              <tr><td style="padding:24px 32px;">
                <div style="padding:22px;border:1px solid #1f7893;border-radius:14px;background:#0d2037;text-align:center;">
                  <p style="margin:0 0 8px;color:#55ddff;font-size:12px;font-weight:bold;letter-spacing:2px;">VIP FOUNDER PASS</p>
                  <p style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">@${safeUsername}</p>
                  <p style="margin:12px 0 0;color:#a8bbd5;font-size:14px;">Your founder identity is reserved.</p>
                </div>
                <p style="margin:26px 0 10px;color:#e8f2ff;font-size:15px;">Invite your people with your personal referral link:</p>
                <p style="margin:0;padding:14px;background:#07101f;border-radius:10px;overflow-wrap:anywhere;">
                  <a href="${safeReferralLink}" style="color:#55ddff;font-size:14px;">${safeReferralLink}</a>
                </p>
                <p style="margin:24px 0 0;color:#a8bbd5;font-size:14px;line-height:1.7;">
                  Keep building your community to unlock Creator Tier rewards as NAYSPERA grows.
                </p>
              </td></tr>
              <tr><td style="padding:18px 32px 28px;border-top:1px solid #1c2b45;color:#7185a3;text-align:center;font-size:12px;">
                Made for what’s next. · NAYSPERA
              </td></tr>
            </table>
          </body>
        </html>
      `,
    }),
  });

  if (!response.ok) {
    throw new Error(`Brevo rejected the welcome email (HTTP ${response.status}).`);
  }
}

export async function GET(request) {
  const config = supabaseConfig();
  if (!config) return serviceUnavailable();

  try {
    const username = new URL(request.url).searchParams.get("username")?.trim().toLowerCase();
    const stats = await getRegistrationStats(config, username);
    return Response.json(stats);
  } catch (error) {
    logSupabaseFailure("GET", "Supabase request", error);
    return Response.json(
      { message: supabaseFailureMessage(error, "load registration details") },
      { status: 502 }
    );
  }
}

export async function POST(request) {
  const config = supabaseConfig();
  if (!config) return serviceUnavailable();

  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ message: "Please submit valid registration details." }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return Response.json({ message: "Please submit valid registration details." }, { status: 400 });
  }

  const detectedCountry = request.headers.get("cf-ipcountry")?.trim() || request.headers.get("x-vercel-ip-country")?.trim() || null;
  const fullName = typeof input.full_name === "string" ? input.full_name.trim() : "";
  const submittedEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const email = normalizeEmail(submittedEmail);
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const referralUsername = typeof input.referral_username === "string"
    ? input.referral_username.trim().replace(/^@/, "").toLowerCase()
    : "";

  if (!fullName || fullName.length > 100) {
    return Response.json({ message: "Enter your name (up to 100 characters)." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return Response.json({ message: "Enter a valid email address." }, { status: 400 });
  }
  if (!isTrustedEmail(email)) {
    return Response.json(
      { message: "Use a Gmail, Outlook, Yahoo, iCloud, Proton, or educational email address." },
      { status: 400 }
    );
  }
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return Response.json({ message: "Your username must be 3–24 characters using letters, numbers, or underscores." }, { status: 400 });
  }
  if (referralUsername && !/^[a-z0-9_]{3,24}$/.test(referralUsername)) {
    return Response.json({ message: "Enter a valid referral username." }, { status: 400 });
  }

  const clientIp = getClientIp(request);
  if (!clientIp) {
    return Response.json(
      { message: "Unable to verify your network for this reservation. Please try again." },
      { status: 503 }
    );
  }
  const ipHash = createHash("sha256").update(clientIp).digest("hex");
  let hasIpHashColumn = true;
  const twentyFourHoursAgoISO = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const ipHashQuery = new URLSearchParams({
    select: "ip_hash",
    ip_hash: `eq.${ipHash}`,
    created_at: `gte.${twentyFourHoursAgoISO}`,
    limit: "3",
  });
  try {
    const { payload } = await selectRows(config, ipHashQuery);
    if (payload.length >= 3) {
      return Response.json(
        { message: "Daily limit reached: max 3 VIP Founder Passes per network every 24 hours." },
        { status: 429 }
      );
    }
  } catch (error) {
    if (isMissingIpHashColumn(error)) {
      hasIpHashColumn = false;
    } else {
      logSupabaseFailure("POST", "IP registration lookup", error);
      return Response.json(
        { message: supabaseFailureMessage(error, "check your registration") },
        { status: 502 }
      );
    }
  }

  const registration = {
    full_name: fullName,
    email,
    username,
    referred_by: referralUsername || null,
    device_type: detectDeviceType(request.headers.get("user-agent") || ""),
    location_consent: input.location_consent === true,
    country: input.country ?? detectedCountry,
  };
  if (hasIpHashColumn) registration.ip_hash = ipHash;

  try {
    const response = await fetch(`${config.url}/rest/v1/${TABLE}`, {
      method: "POST",
      headers: supabaseHeaders(config.anonKey, {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      }),
      body: JSON.stringify(registration),
      cache: "no-store",
    });

    if (response.ok) {
      try {
        await sendWelcomeEmail({
          email,
          fullName,
          username,
          origin: new URL(request.url).origin,
        });
      } catch (error) {
        console.error("Could not send the NAYSPERA welcome email", error);
      }
      return Response.json({
        full_name: fullName,
        username,
        referrals_count: 0,
        alreadyRegistered: false,
      }, { status: 201 });
    }

    const payload = await responseBody(response);
    const supabaseError = new SupabaseHttpError("insert", response.status, payload);
    logSupabaseFailure("POST", "insert", supabaseError);
    if (payload?.code === "23505") {
      const constraint = `${payload.constraint || ""} ${payload.message || ""}`.toLowerCase();
      if (constraint.includes("ip_hash")) {
        return Response.json(
          { message: "The registration database still has a unique IP-hash constraint, which prevents multiple passes per network." },
          { status: 503 }
        );
      }
      if (constraint.includes("username")) {
        return Response.json({ message: "That VIP username is already reserved. Please choose another." }, { status: 409 });
      }
      try {
        const existing = await findByEmail(config, email);
        if (existing) {
          return Response.json({ ...registrationSummary(existing), alreadyRegistered: true });
        }
      } catch (error) {
        logSupabaseFailure("POST", "duplicate email lookup", error);
        return Response.json(
          {
            message:
              "This email is already registered, but its VIP pass could not be retrieved. Check the anon role's safe-field SELECT policy.",
          },
          { status: 409 }
        );
      }
    }

    if (response.status === 409 || payload?.code === "23505") {
      return Response.json({ message: "That VIP username is already reserved. Please choose another." }, { status: 409 });
    }
    if (response.status === 400 && payload && typeof payload === "object") {
      const postgresMessage = typeof payload.message === "string" ? payload.message : "";
      const postgresDetails = typeof payload.details === "string" ? payload.details : "";
      if (postgresMessage || postgresDetails) {
        return Response.json(
          {
            message: [postgresMessage, postgresDetails].filter(Boolean).join(" — "),
            ...(postgresDetails ? { details: postgresDetails } : {}),
          },
          { status: 400 }
        );
      }
    }
    return Response.json(
      { message: supabaseFailureMessage(supabaseError, "complete your reservation") },
      { status: response.status >= 400 && response.status < 500 ? response.status : 502 }
    );
  } catch (error) {
    logSupabaseFailure("POST", "Supabase request", error);
    return Response.json(
      { message: supabaseFailureMessage(error, "complete your reservation") },
      { status: 502 }
    );
  }
}
