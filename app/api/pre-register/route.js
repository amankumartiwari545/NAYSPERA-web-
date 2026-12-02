import { createHash } from "node:crypto";

export const runtime = "nodejs";

const TABLE = "pre_registrations";
const REGISTRATION_FIELDS = "full_name,username,referrals_count";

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
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

function supabaseHeaders(anonKey, extra = {}) {
  return {
    apikey: anonKey,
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
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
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

  const fullName = typeof input.full_name === "string" ? input.full_name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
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
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return Response.json({ message: "Your username must be 3–24 characters using letters, numbers, or underscores." }, { status: 400 });
  }
  if (referralUsername && !/^[a-z0-9_]{3,24}$/.test(referralUsername)) {
    return Response.json({ message: "Enter a valid referral username." }, { status: 400 });
  }

  const ipHash = createHash("sha256").update(getClientIp(request)).digest("hex");
  const registration = {
    full_name: fullName,
    email,
    username,
    referred_by: referralUsername || null,
    device_type: detectDeviceType(request.headers.get("user-agent") || ""),
    ip_hash: ipHash,
    location_consent: input.location_consent === true,
  };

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
