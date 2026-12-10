/**
 * Grupak Forms & Routing API — Cloudflare Worker + D1 + Resend
 * Multi-user auth (PBKDF2 + JWT), role permissions (admin/editor/lectura), and Audit Log
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const MAX_ATTACHMENT_BYTES = 1.5 * 1024 * 1024;
const VALID_ROLES = new Set(["admin", "editor", "lectura"]);

const FIELD_LABELS = {
  form_type: "Tipo de formulario",
  lang: "Idioma",
  nombre: "Nombre",
  apellido: "Apellido",
  nombre_completo: "Nombre completo",
  empresa: "Empresa",
  nombre_empresa: "Empresa",
  giro_industria: "Giro o industria",
  puesto: "Puesto",
  telefono_principal: "Teléfono principal",
  ext: "Extensión",
  ext_principal: "Extensión",
  telefono_alternativo: "Teléfono alternativo",
  ext_alternativo: "Ext. alternativa",
  telefono_movil: "Teléfono móvil",
  numero_movil: "Teléfono móvil",
  correo_principal: "Correo electrónico",
  correo_alternativo: "Correo alternativo",
  pais: "País",
  estado: "Estado / Provincia",
  producto_interes: "Producto (código)",
  producto_interes_nombre: "Producto de interés",
  categoria: "Categoría",
  especialidad: "Especialidad",
  pagina_web: "Página web",
  descripcion_negocio: "Descripción del negocio",
  ubicacion_interes: "Ubicación de interés",
  area_interes: "Área de interés",
  como_te_enteraste: "¿Cómo se enteró?",
  comentarios: "Comentarios",
  acepta_aviso_privacidad: "Aviso de privacidad",
  consent_whatsapp: "Consentimiento WhatsApp",
  acepta_pago_150_dias: "Acepta pago a 150 días",
  acepta_factoraje: "Acepta factoraje",
  landing_url: "URL origen",
  utm_source: "UTM Source",
  utm_medium: "UTM Medium",
  utm_campaign: "UTM Campaign",
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// --- Password Hashing (PBKDF2-SHA256) ---
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return `pbkdf2:100000:${arrayBufferToBase64(salt)}:${arrayBufferToBase64(bits)}`;
}

async function verifyPassword(password, stored) {
  if (!password || !stored || !stored.startsWith("pbkdf2:")) return false;
  const parts = stored.split(":");
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const salt = base64ToUint8Array(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  const actual = arrayBufferToBase64(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// --- JWT Auth ---
async function signToken(payloadObj, secret) {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/=+$/, "");
  const body = btoa(JSON.stringify(payloadObj)).replace(/=+$/, "");
  const data = `${header}.${body}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const sig = arrayBufferToBase64(sigBuf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${data}.${sig}`;
}

async function verifyToken(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const padSig = sig.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (sig.length % 4)) % 4);
  const valid = await crypto.subtle.verify("HMAC", key, base64ToUint8Array(padSig), new TextEncoder().encode(`${header}.${body}`));
  if (!valid) return null;
  const padBody = body.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (body.length % 4)) % 4);
  const payload = JSON.parse(atob(padBody));
  if (payload.exp && Date.now() > payload.exp) return null;
  return payload;
}

async function requireAuth(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD || "";
  if (!secret || !token) return null;
  const claims = await verifyToken(token, secret);
  if (!claims || !claims.sub) return null;
  const dbUser = await env.DB.prepare("SELECT id, email, name, role, active FROM users WHERE id = ?").bind(claims.sub).first();
  if (!dbUser || !dbUser.active) return null;
  return dbUser;
}

function hasRole(user, roles) {
  return Boolean(user && roles.includes(user.role));
}

// --- Audit Logger ---
async function logAudit(db, user, action, targetType, targetId, summary, details = {}) {
  try {
    const id = "aud_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    await db
      .prepare(
        `INSERT INTO audit_logs (id, user_id, user_email, user_name, action, target_type, target_id, summary, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        user.id,
        user.email,
        user.name,
        action,
        targetType || "",
        targetId || "",
        summary,
        JSON.stringify(details || {})
      )
      .run();
  } catch (err) {
    console.error(JSON.stringify({ event: "audit_log_error", message: err.message }));
  }
}

// --- Anti-bot helpers ---
function looksLikeBotGibberish(val) {
  const s = String(val || "").trim();
  if (!s || /\s/.test(s) || s.length < 14) return false;
  if (!/^[A-Za-z0-9]+$/.test(s)) return false;
  let caseSwitches = 0;
  for (let i = 1; i < s.length; i++) {
    const prevUpper = /[A-Z]/.test(s[i - 1]);
    const currUpper = /[A-Z]/.test(s[i]);
    if (prevUpper !== currUpper) caseSwitches++;
  }
  if (caseSwitches >= 4) return true;
  if (/[bcdfghjklmnpqrstvwxyz]{6,}/i.test(s)) return true;
  return false;
}

function isBotSubmission(payload) {
  if (payload._gotcha && String(payload._gotcha).trim() !== "") return "honeypot";
  if (payload.website_url && String(payload.website_url).trim() !== "") return "honeypot";
  if (payload.asunto_trap && String(payload.asunto_trap).trim() !== "") return "honeypot";
  if (payload._elapsed_ms !== undefined && payload._elapsed_ms !== "") {
    const elapsed = Number(payload._elapsed_ms);
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 1500) return "too_fast";
  }
  const fieldsToCheck = [
    payload.nombre,
    payload.apellido,
    payload.nombre_completo,
    payload.empresa,
    payload.nombre_empresa,
    payload.puesto,
    payload.asunto,
    payload.comentarios,
  ];
  if (fieldsToCheck.some((v) => looksLikeBotGibberish(v))) return "gibberish";
  return "";
}

// --- Routing Rule Evaluation ---
function normalizeStr(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

async function resolveRoutingRule(db, formType, payload) {
  const { results } = await db
    .prepare("SELECT * FROM routing_rules WHERE form_type = ? AND active = 1 ORDER BY priority ASC, id ASC")
    .bind(formType)
    .all();

  for (const rule of results || []) {
    const matchValues = JSON.parse(rule.match_values || "[]");
    const recipients = JSON.parse(rule.recipients || "[]").filter(Boolean);
    const cc = JSON.parse(rule.cc || "[]").filter(Boolean);
    if (rule.match_field === "*" || matchValues.includes("*")) return { rule, recipients, cc };
    const fieldVal = normalizeStr(payload[rule.match_field]);
    if (!fieldVal) continue;
    if (matchValues.some((v) => normalizeStr(v) === fieldVal)) return { rule, recipients, cc };
  }
  return { rule: null, recipients: [], cc: [] };
}

// --- Email Rendering & Resend Dispatch ---
function buildEmailHtml(submissionId, formType, ruleLabel, payload, attachmentName) {
  const formTitles = {
    contacto: "Solicitud de Cotización",
    proveedor: "Registro de Proveedor",
    trabajo: "Solicitud de Bolsa de Trabajo",
  };
  const title = formTitles[formType] || "Nuevo contacto web";
  const skipKeys = new Set(["_gotcha", "_elapsed_ms", "website_url", "asunto_trap", "consent_text", "source", "campaign_id", "campaign_name"]);
  const rows = Object.entries(payload)
    .filter(([k, v]) => !skipKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== "")
    .map(([k, v]) => {
      const label = FIELD_LABELS[k] || k.replace(/_/g, " ");
      const val = typeof v === "boolean" ? (v ? "Sí" : "No") : String(v);
      return `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#374151;width:36%;vertical-align:top;">${escapeHtml(label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;white-space:pre-wrap;">${escapeHtml(val)}</td>
      </tr>`;
    })
    .join("");

  const attachRow = attachmentName
    ? `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#374151;">Archivo adjunto</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#026056;font-weight:600;">${escapeHtml(attachmentName)}</td>
      </tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#026056;padding:20px 24px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:0.85;">Grupak · Formulario Web</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:600;">${escapeHtml(title)}</h1>
      ${ruleLabel ? `<div style="margin-top:4px;font-size:13px;opacity:0.9;">Regla: ${escapeHtml(ruleLabel)}</div>` : ""}
    </div>
    <div style="padding:20px 24px;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        ${rows}
        ${attachRow}
      </table>
      <div style="margin-top:20px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
        ID de registro: <strong>${escapeHtml(submissionId)}</strong> · Puedes responder directamente a este correo para contactar al solicitante.
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function sendViaResend(env, { to, cc, replyTo, subject, html, attachment }) {
  if (!env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY no está configurada en el Worker." };
  if (!to || !to.length) return { ok: false, error: "No hay correos de destino configurados para esta regla." };

  const from = env.FROM_EMAIL || "Grupak Web <notificaciones@grupak.com.mx>";
  const body = { from, to, subject, html };
  if (cc && cc.length) body.cc = cc;
  if (replyTo) body.reply_to = replyTo;
  if (attachment && attachment.b64 && attachment.name) {
    body.attachments = [{ filename: attachment.name, content: attachment.b64 }];
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.message || `Resend HTTP ${res.status}` };
    return { ok: true, id: data.id || "" };
  } catch (err) {
    return { ok: false, error: err.message || "Error de red al conectar con Resend" };
  }
}

async function notifyFailureAlert(env, details) {
  const alertList = String(env.ALERT_EMAILS || "jorge@vexusagency.com,molivar@grupak.com.mx")
    .split(/[;,]/)
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));

  console.error(JSON.stringify({ event: "form_delivery_failure", ...details }));

  const tasks = [];

  if (env.ALERT_WEBHOOK_URL) {
    const webhookBody = {
      text: `⚠️ [Grupak Web] Falló el envío de un formulario (${details.formType || "desconocido"}) — ID: ${details.submissionId || "N/A"} · Solicitante: ${details.nombre || ""} (${details.correo || ""}) · Error: ${details.error || "Error desconocido"} · Dashboard: https://grupak-widgets.pages.dev/dashboard/`,
      ...details,
    };
    tasks.push(
      fetch(env.ALERT_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(webhookBody),
      }).catch((err) => console.error(JSON.stringify({ event: "alert_webhook_error", message: err.message })))
    );
  }

  if (env.RESEND_API_KEY && alertList.length) {
    const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#fef2f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #fecaca;">
    <div style="background:#b91c1c;padding:18px 24px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:0.9;">Alerta Automática · Grupak Web</div>
      <h1 style="margin:6px 0 0;font-size:19px;font-weight:700;">Fallo al enviar notificación de formulario</h1>
    </div>
    <div style="padding:20px 24px;font-size:14px;color:#111827;line-height:1.6;">
      <p style="margin-top:0;">Se registró una solicitud en la base de datos, pero <strong>falló el envío de correo</strong> al área correspondiente:</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:12px 0;">
        <tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;width:36%;">ID de registro</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(details.submissionId || "N/A")}</td></tr>
        <tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;">Formulario / Regla</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(details.formType || "")} · ${escapeHtml(details.ruleLabel || "Sin regla")}</td></tr>
        <tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;">Solicitante</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(details.nombre || "")} ${details.empresa ? `(${escapeHtml(details.empresa)})` : ""} — ${escapeHtml(details.correo || "")}</td></tr>
        <tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;">Destinatarios previstos</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml((details.recipients || []).join(", ") || "Ninguno")}</td></tr>
        <tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#b91c1c;">Error reportado</td><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;color:#b91c1c;font-weight:600;">${escapeHtml(details.error || "Error desconocido")}</td></tr>
      </table>
      <p style="margin-bottom:0;">
        <a href="https://grupak-widgets.pages.dev/dashboard/" style="display:inline-block;background:#026056;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">Abrir Dashboard y reenviar</a>
      </p>
    </div>
  </div>
</body>
</html>`;
    tasks.push(
      sendViaResend(env, {
        to: alertList,
        subject: `[ALERTA GRUPAK] Fallo en formulario ${details.formType || ""} — ${details.submissionId || ""}`,
        html,
      }).catch((err) => console.error(JSON.stringify({ event: "alert_email_error", message: err.message })))
    );
  }

  await Promise.allSettled(tasks);
}

function csvCell(val) {
  const s = String(val ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildFilterQuery(url) {
  const params = [];
  const where = [];
  const add = (col, key) => { const v = url.searchParams.get(key); if (v) { where.push(`${col} = ?`); params.push(v); } };
  add("form_type", "form_type");
  add("producto", "producto");
  add("ubicacion", "ubicacion");
  add("email_status", "email_status");
  add("lead_status", "lead_status");
  const from = url.searchParams.get("from"), to = url.searchParams.get("to"), q = url.searchParams.get("q");
  if (from) { where.push("created_at >= ?"); params.push(from + " 00:00:00"); }
  if (to) { where.push("created_at <= ?"); params.push(to + " 23:59:59"); }
  if (q) {
    where.push("(nombre LIKE ? OR empresa LIKE ? OR correo LIKE ? OR telefono LIKE ? OR payload_json LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  return { clause: where.length ? "WHERE " + where.join(" AND ") : "", params };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      // --- Public Health ---
      if (path === "/api/health" && request.method === "GET") {
        const alertEmails = String(env.ALERT_EMAILS || "jorge@vexusagency.com,molivar@grupak.com.mx")
          .split(/[;,]/)
          .map((e) => e.trim())
          .filter(Boolean);
        return json({
          ok: true,
          service: "grupak-forms-api",
          resend_configured: Boolean(env.RESEND_API_KEY),
          from_email: env.FROM_EMAIL || "",
          alerts_configured: alertEmails.length > 0 || Boolean(env.ALERT_WEBHOOK_URL),
          alert_recipients_count: alertEmails.length,
          webhook_alert_configured: Boolean(env.ALERT_WEBHOOK_URL),
          multi_user: true,
        });
      }

      // --- Public Form Submission ---
      if (path === "/api/submissions" && request.method === "POST") {
        let payload = {};
        let attachment = { name: "", type: "", size: 0, b64: "" };

        const contentType = request.headers.get("Content-Type") || "";
        if (contentType.includes("multipart/form-data")) {
          const formData = await request.formData();
          for (const [k, v] of formData.entries()) {
            if (v instanceof File) {
              if (v.size > 0) {
                if (v.size > MAX_ATTACHMENT_BYTES) {
                  return json({ ok: false, error: "El archivo adjunto excede el tamaño máximo permitido (1.5 MB)." }, 400);
                }
                attachment = {
                  name: v.name,
                  type: v.type || "application/octet-stream",
                  size: v.size,
                  b64: arrayBufferToBase64(await v.arrayBuffer()),
                };
              }
            } else {
              payload[k] = v;
            }
          }
        } else {
          payload = await request.json().catch(() => ({}));
        }

        const botReason = isBotSubmission(payload);
        if (botReason) {
          console.log(JSON.stringify({ event: "bot_submission_blocked", reason: botReason, form_type: payload.form_type || "" }));
          return json({ ok: true, id: "ignored", email_sent: true });
        }

        const formType = String(payload.form_type || "").trim().toLowerCase();
        if (!["contacto", "proveedor", "trabajo"].includes(formType)) {
          return json({ ok: false, error: "Tipo de formulario inválido." }, 400);
        }

        const nombre = String(payload.nombre_completo || `${payload.nombre || ""} ${payload.apellido || ""}`.trim()).trim();
        const empresa = String(payload.nombre_empresa || payload.empresa || "").trim();
        const correo = String(payload.correo_principal || payload.correo || "").trim();
        const telefono = String(payload.telefono_principal || payload.telefono || "").trim();
        const pais = String(payload.pais || "").trim();
        const estado = String(payload.estado || "").trim();
        const producto = String(payload.producto_interes || payload.producto || "").trim();
        const categoria = String(payload.categoria || "").trim();
        const especialidad = String(payload.especialidad || "").trim();
        const ubicacion = String(payload.ubicacion_interes || "").trim();
        const area = String(payload.area_interes || "").trim();
        const lang = String(payload.lang || "es").trim().toLowerCase() === "en" ? "en" : "es";

        if (!nombre || !correo) return json({ ok: false, error: "Nombre y correo electrónico son obligatorios." }, 400);
        if (normalizeStr(pais) === "mexico" && !estado) return json({ ok: false, error: "Selecciona un estado de México." }, 400);
        if (formType === "contacto" && !producto) return json({ ok: false, error: "Selecciona un producto de interés." }, 400);
        if (formType === "trabajo" && !ubicacion) return json({ ok: false, error: "Selecciona una ubicación de interés." }, 400);

        const { rule, recipients, cc } = await resolveRoutingRule(env.DB, formType, payload);
        const id = "gpk_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);

        await env.DB.prepare(
          `INSERT INTO submissions (
            id, form_type, lang, nombre, empresa, correo, telefono, pais, estado,
            producto, categoria, especialidad, ubicacion, area,
            matched_rule_id, matched_rule_label, routed_to, email_status,
            payload_json, attachment_name, attachment_type, attachment_size, attachment_b64,
            landing_url, utm_source, utm_medium, utm_campaign
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            id, formType, lang, nombre, empresa, correo, telefono, pais, estado,
            producto, categoria, especialidad, ubicacion, area,
            rule ? rule.id : "", rule ? rule.label : "Sin regla", JSON.stringify(recipients),
            JSON.stringify(payload), attachment.name, attachment.type, attachment.size, attachment.b64,
            String(payload.landing_url || ""), String(payload.utm_source || ""),
            String(payload.utm_medium || ""), String(payload.utm_campaign || "")
          )
          .run();

        const subjectPrefix = rule ? rule.label : `Formulario ${formType}`;
        const emailRes = await sendViaResend(env, {
          to: recipients,
          cc,
          replyTo: correo,
          subject: `[Grupak Web] ${subjectPrefix} — ${empresa || nombre}`,
          html: buildEmailHtml(id, formType, rule ? rule.label : "", payload, attachment.name),
          attachment,
        });

        if (!emailRes.ok) {
          await env.DB.prepare("UPDATE submissions SET email_status = 'failed', email_error = ? WHERE id = ?")
            .bind(emailRes.error, id)
            .run();
          await notifyFailureAlert(env, {
            submissionId: id,
            formType,
            ruleLabel: rule ? rule.label : "Sin regla",
            nombre,
            empresa,
            correo,
            recipients,
            error: emailRes.error,
          });
          return json(
            {
              ok: false,
              saved: true,
              id,
              email_sent: false,
              error: "Tu solicitud se registró, pero hubo un problema al notificar por correo. Por favor intenta de nuevo o contáctanos directamente.",
              detail: emailRes.error,
            },
            502
          );
        }

        await env.DB.prepare("UPDATE submissions SET email_status = 'sent', email_provider_id = ? WHERE id = ?")
          .bind(emailRes.id, id)
          .run();

        return json({ ok: true, saved: true, id, email_sent: true, matched_rule: rule ? rule.label : null });
      }

      // --- Multi-user Login ---
      if (path === "/api/auth/login" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!email || !password) {
          return json({ ok: false, error: "Ingresa tu correo y contraseña." }, 400);
        }

        const user = await env.DB.prepare("SELECT * FROM users WHERE lower(email) = ?").bind(email).first();
        if (!user || !user.active) {
          return json({ ok: false, error: "Correo o contraseña incorrectos." }, 401);
        }

        const ok = await verifyPassword(password, user.password_hash);
        if (!ok) {
          return json({ ok: false, error: "Correo o contraseña incorrectos." }, 401);
        }

        await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
        const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD;
        const token = await signToken(
          { sub: user.id, email: user.email, name: user.name, role: user.role, exp: Date.now() + 7 * 86400 * 1000 },
          secret
        );

        await logAudit(env.DB, user, "login", "user", user.id, `Inicio de sesión de ${user.email}`);

        return json({
          ok: true,
          token,
          user: { id: user.id, email: user.email, name: user.name, role: user.role },
        });
      }

      // --- Protected Admin Routes ---
      if (path.startsWith("/api/admin/")) {
        const user = await requireAuth(request, env);
        if (!user) return json({ ok: false, error: "Sesión no válida o expirada." }, 401);

        // GET /api/admin/me
        if (path === "/api/admin/me" && request.method === "GET") {
          return json({ ok: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
        }

        // POST /api/admin/me/password
        if (path === "/api/admin/me/password" && request.method === "POST") {
          const b = await request.json().catch(() => ({}));
          const currentPass = String(b.current_password || "");
          const newPass = String(b.new_password || "");
          if (newPass.length < 8) return json({ ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." }, 400);
          const fullUser = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
          const valid = await verifyPassword(currentPass, fullUser?.password_hash || "");
          if (!valid) return json({ ok: false, error: "Tu contraseña actual es incorrecta." }, 400);
          const newHash = await hashPassword(newPass);
          await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(newHash, user.id).run();
          await logAudit(env.DB, user, "user_password_changed", "user", user.id, `${user.email} cambió su contraseña`);
          return json({ ok: true });
        }

        // GET /api/admin/submissions
        if (path === "/api/admin/submissions" && request.method === "GET") {
          const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
          const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
          const { clause, params } = buildFilterQuery(url);

          const countRes = await env.DB.prepare(`SELECT COUNT(*) as total FROM submissions ${clause}`).bind(...params).first();
          const failedRes = await env.DB.prepare(`SELECT COUNT(*) as failed FROM submissions WHERE email_status = 'failed'`).first();
          const rows = await env.DB.prepare(
            `SELECT id, created_at, form_type, lang, nombre, empresa, correo, telefono, pais, estado,
                    producto, categoria, especialidad, ubicacion, area, matched_rule_id, matched_rule_label,
                    routed_to, email_status, email_error, lead_status, notes, attachment_name, attachment_size,
                    landing_url, utm_source, utm_medium, utm_campaign,
                    json_extract(payload_json, '$.giro_industria') as giro_industria
             FROM submissions ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
          )
            .bind(...params, limit, offset)
            .all();

          return json({
            ok: true,
            total: countRes?.total || 0,
            failed_emails: failedRes?.failed || 0,
            items: (rows.results || []).map((r) => ({ ...r, routed_to: JSON.parse(r.routed_to || "[]") })),
          });
        }

        // GET /api/admin/export.csv
        if (path === "/api/admin/export.csv" && request.method === "GET") {
          const { clause, params } = buildFilterQuery(url);
          const rows = await env.DB.prepare(
            `SELECT id, created_at, form_type, lang, nombre, empresa, correo, telefono, pais, estado,
                    producto, categoria, especialidad, ubicacion, area, matched_rule_label, routed_to,
                    email_status, lead_status, notes, attachment_name, utm_source, utm_medium, utm_campaign, payload_json
             FROM submissions ${clause} ORDER BY created_at DESC LIMIT 5000`
          )
            .bind(...params)
            .all();

          const headers = [
            "ID", "Fecha (UTC)", "Formulario", "Idioma", "Nombre", "Empresa", "Giro o industria", "Correo", "Teléfono",
            "País", "Estado", "Producto", "Categoría", "Especialidad", "Ubicación", "Área",
            "Regla aplicada", "Correos destino", "Estatus correo", "Estatus lead", "Notas",
            "Adjunto", "UTM Source", "UTM Medium", "UTM Campaign", "Detalle completo (JSON)"
          ];
          const items = rows.results || [];
          const lines = [headers.map(csvCell).join(",")];
          for (const r of items) {
            let giro = "";
            try { giro = JSON.parse(r.payload_json || "{}").giro_industria || ""; } catch {}
            lines.push(
              [
                r.id, r.created_at, r.form_type, r.lang, r.nombre, r.empresa, giro, r.correo, r.telefono,
                r.pais, r.estado, r.producto, r.categoria, r.especialidad, r.ubicacion, r.area,
                r.matched_rule_label, JSON.parse(r.routed_to || "[]").join("; "), r.email_status,
                r.lead_status, r.notes, r.attachment_name, r.utm_source, r.utm_medium, r.utm_campaign, r.payload_json
              ].map(csvCell).join(",")
            );
          }

          await logAudit(env.DB, user, "csv_exported", "submissions", "", `Exportó CSV (${items.length} registros)`, {
            count: items.length,
            filters: Object.fromEntries(url.searchParams.entries()),
          });

          return new Response("\uFEFF" + lines.join("\r\n"), {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": `attachment; filename="grupak-respuestas-${new Date().toISOString().slice(0, 10)}.csv"`,
              ...CORS_HEADERS,
            },
          });
        }

        // GET /api/admin/stats
        if (path === "/api/admin/stats" && request.method === "GET") {
          const [totals, byType, byProduct, byLocation, byDay, byLeadStatus] = await Promise.all([
            env.DB.prepare(`
              SELECT
                COUNT(*) as total,
                SUM(CASE WHEN created_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END) as last_7d,
                SUM(CASE WHEN created_at >= datetime('now', '-30 days') THEN 1 ELSE 0 END) as last_30d,
                SUM(CASE WHEN email_status = 'sent' THEN 1 ELSE 0 END) as emails_sent,
                SUM(CASE WHEN email_status = 'failed' THEN 1 ELSE 0 END) as emails_failed
              FROM submissions
            `).first(),
            env.DB.prepare(`SELECT form_type as label, COUNT(*) as count FROM submissions GROUP BY form_type ORDER BY count DESC`).all(),
            env.DB.prepare(`SELECT producto as label, COUNT(*) as count FROM submissions WHERE producto != '' GROUP BY producto ORDER BY count DESC`).all(),
            env.DB.prepare(`SELECT ubicacion as label, COUNT(*) as count FROM submissions WHERE ubicacion != '' GROUP BY ubicacion ORDER BY count DESC`).all(),
            env.DB.prepare(`SELECT substr(created_at, 1, 10) as day, COUNT(*) as count FROM submissions WHERE created_at >= datetime('now', '-30 days') GROUP BY day ORDER BY day ASC`).all(),
            env.DB.prepare(`SELECT lead_status as label, COUNT(*) as count FROM submissions GROUP BY lead_status ORDER BY count DESC`).all(),
          ]);

          return json({
            ok: true,
            totals,
            by_type: byType.results || [],
            by_product: byProduct.results || [],
            by_location: byLocation.results || [],
            by_day: byDay.results || [],
            by_lead_status: byLeadStatus.results || [],
          });
        }

        // Submissions by ID
        const subMatch = path.match(/^\/api\/admin\/submissions\/([^/]+)$/);
        if (subMatch && request.method === "GET") {
          const row = await env.DB.prepare(
            `SELECT id, created_at, form_type, lang, nombre, empresa, correo, telefono, pais, estado,
                    producto, categoria, especialidad, ubicacion, area, matched_rule_id, matched_rule_label,
                    routed_to, email_status, email_error, email_provider_id, lead_status, notes,
                    payload_json, attachment_name, attachment_type, attachment_size, landing_url,
                    utm_source, utm_medium, utm_campaign
             FROM submissions WHERE id = ?`
          ).bind(subMatch[1]).first();
          if (!row) return json({ ok: false, error: "Registro no encontrado." }, 404);
          return json({
            ok: true,
            item: { ...row, routed_to: JSON.parse(row.routed_to || "[]"), payload: JSON.parse(row.payload_json || "{}") },
          });
        }

        if (subMatch && request.method === "PATCH") {
          if (!hasRole(user, ["admin", "editor"])) return json({ ok: false, error: "Sin permisos para editar." }, 403);
          const prev = await env.DB.prepare("SELECT lead_status, notes, nombre FROM submissions WHERE id = ?").bind(subMatch[1]).first();
          if (!prev) return json({ ok: false, error: "Registro no encontrado." }, 404);
          const body = await request.json().catch(() => ({}));
          const updates = [], vals = [];
          if (body.lead_status !== undefined) { updates.push("lead_status = ?"); vals.push(String(body.lead_status)); }
          if (body.notes !== undefined) { updates.push("notes = ?"); vals.push(String(body.notes)); }
          if (!updates.length) return json({ ok: false, error: "Sin cambios." }, 400);
          vals.push(subMatch[1]);
          await env.DB.prepare(`UPDATE submissions SET ${updates.join(", ")} WHERE id = ?`).bind(...vals).run();
          await logAudit(
            env.DB, user, "submission_updated", "submission", subMatch[1],
            `Actualizó seguimiento de ${prev.nombre} (${prev.lead_status} → ${body.lead_status ?? prev.lead_status})`,
            { before: { lead_status: prev.lead_status, notes: prev.notes }, after: { lead_status: body.lead_status, notes: body.notes } }
          );
          return json({ ok: true });
        }

        // POST /api/admin/submissions/resend-failed (deduplicated batch resend)
        if (path === "/api/admin/submissions/resend-failed" && request.method === "POST") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores pueden ejecutar el reenvío masivo." }, 403);
          const body = await request.json().catch(() => ({}));
          const dryRun = Boolean(body.dry_run);
          const batchLimit = Math.min(25, Math.max(1, Number(body.limit || 15)));

          const { results } = await env.DB.prepare(
            "SELECT * FROM submissions WHERE email_status = 'failed' ORDER BY created_at DESC"
          ).all();
          const allFailed = results || [];

          // Deduplicate by (form_type + matched_rule_label + normalized email), keeping newest row
          const groups = new Map();
          for (const row of allFailed) {
            const key = `${row.form_type}||${row.matched_rule_label || ""}||${normalizeStr(row.correo)}`;
            if (!groups.has(key)) {
              groups.set(key, { primary: row, duplicates: [] });
            } else {
              groups.get(key).duplicates.push(row.id);
            }
          }

          const uniqueEntries = Array.from(groups.values());
          const totalDuplicates = allFailed.length - uniqueEntries.length;

          if (dryRun) {
            return json({
              ok: true,
              dry_run: true,
              total_failed: allFailed.length,
              unique_count: uniqueEntries.length,
              duplicates_count: totalDuplicates,
              items: uniqueEntries.map((g) => ({
                id: g.primary.id,
                created_at: g.primary.created_at,
                form_type: g.primary.form_type,
                matched_rule_label: g.primary.matched_rule_label,
                nombre: g.primary.nombre,
                empresa: g.primary.empresa,
                correo: g.primary.correo,
                duplicate_count: g.duplicates.length,
              })),
            });
          }

          const batch = uniqueEntries.slice(0, batchLimit);
          let sentCount = 0;
          let failedCount = 0;
          let skippedDupes = 0;
          const details = [];

          for (let i = 0; i < batch.length; i++) {
            const { primary: row, duplicates } = batch[i];
            const payload = JSON.parse(row.payload_json || "{}");
            const { rule, recipients, cc } = await resolveRoutingRule(env.DB, row.form_type, payload);
            const finalTo = recipients.length ? recipients : JSON.parse(row.routed_to || "[]");
            const subjectPrefix = rule ? rule.label : (row.matched_rule_label || `Formulario ${row.form_type}`);

            const emailRes = await sendViaResend(env, {
              to: finalTo,
              cc,
              replyTo: row.correo,
              subject: `[Grupak Web] ${subjectPrefix} — ${row.empresa || row.nombre}`,
              html: buildEmailHtml(row.id, row.form_type, subjectPrefix, payload, row.attachment_name),
              attachment: row.attachment_b64 ? { name: row.attachment_name, b64: row.attachment_b64 } : null,
            });

            if (emailRes.ok) {
              sentCount++;
              await env.DB.prepare(
                "UPDATE submissions SET email_status = 'sent', email_error = '', email_provider_id = ?, routed_to = ? WHERE id = ?"
              )
                .bind(emailRes.id, JSON.stringify(finalTo), row.id)
                .run();

              for (const dupId of duplicates) {
                await env.DB.prepare(
                  "UPDATE submissions SET email_status = 'duplicate_skipped', email_error = ? WHERE id = ?"
                )
                  .bind(`Duplicado consolidado en ${row.id}`, dupId)
                  .run();
                skippedDupes++;
              }
              details.push({ id: row.id, form_type: row.form_type, rule: subjectPrefix, nombre: row.nombre, correo: row.correo, status: "sent", duplicates_skipped: duplicates.length });
            } else {
              failedCount++;
              await env.DB.prepare("UPDATE submissions SET email_error = ? WHERE id = ?")
                .bind(emailRes.error, row.id)
                .run();
              details.push({ id: row.id, form_type: row.form_type, rule: subjectPrefix, nombre: row.nombre, correo: row.correo, status: "failed", error: emailRes.error });
            }

            if (i < batch.length - 1) {
              await new Promise((r) => setTimeout(r, 300));
            }
          }

          const remaining = Math.max(0, uniqueEntries.length - batch.length);
          await logAudit(
            env.DB,
            user,
            "bulk_resend_failed",
            "submissions",
            "",
            `Reenvío masivo: ${sentCount} enviados, ${skippedDupes} duplicados omitidos, ${failedCount} fallidos (${remaining} restantes)`,
            { sentCount, skippedDupes, failedCount, remaining }
          );

          return json({
            ok: true,
            sent: sentCount,
            failed: failedCount,
            duplicates_skipped: skippedDupes,
            remaining,
            details,
          });
        }

        // POST /api/admin/submissions/:id/resend
        const resendMatch = path.match(/^\/api\/admin\/submissions\/([^/]+)\/resend$/);
        if (resendMatch && request.method === "POST") {
          if (!hasRole(user, ["admin", "editor"])) return json({ ok: false, error: "Sin permisos para reenviar correos." }, 403);
          const row = await env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(resendMatch[1]).first();
          if (!row) return json({ ok: false, error: "Registro no encontrado." }, 404);
          const payload = JSON.parse(row.payload_json || "{}");
          const { rule, recipients, cc } = await resolveRoutingRule(env.DB, row.form_type, payload);
          const finalTo = recipients.length ? recipients : JSON.parse(row.routed_to || "[]");
          const subjectPrefix = rule ? rule.label : (row.matched_rule_label || `Formulario ${row.form_type}`);
          const emailRes = await sendViaResend(env, {
            to: finalTo,
            cc,
            replyTo: row.correo,
            subject: `[Grupak Web] ${subjectPrefix} — ${row.empresa || row.nombre}`,
            html: buildEmailHtml(row.id, row.form_type, subjectPrefix, payload, row.attachment_name),
            attachment: row.attachment_b64 ? { name: row.attachment_name, b64: row.attachment_b64 } : null,
          });
          if (!emailRes.ok) {
            await env.DB.prepare("UPDATE submissions SET email_status = 'failed', email_error = ? WHERE id = ?").bind(emailRes.error, row.id).run();
            await logAudit(env.DB, user, "email_resent", "submission", row.id, `Intento fallido de reenvío para ${row.nombre}`, {
              to: finalTo, error: emailRes.error, success: false,
            });
            return json({ ok: false, error: emailRes.error }, 502);
          }
          await env.DB.prepare("UPDATE submissions SET email_status = 'sent', email_error = '', email_provider_id = ?, routed_to = ? WHERE id = ?")
            .bind(emailRes.id, JSON.stringify(finalTo), row.id)
            .run();
          await logAudit(env.DB, user, "email_resent", "submission", row.id, `Reenvió correo de ${row.nombre} a ${finalTo.length} destinatario(s)`, {
            to: finalTo, provider_id: emailRes.id, success: true,
          });
          return json({ ok: true, id: emailRes.id, routed_to: finalTo });
        }

        // GET /api/admin/submissions/:id/attachment
        const attMatch = path.match(/^\/api\/admin\/submissions\/([^/]+)\/attachment$/);
        if (attMatch && request.method === "GET") {
          const row = await env.DB.prepare("SELECT attachment_name, attachment_type, attachment_b64 FROM submissions WHERE id = ?")
            .bind(attMatch[1]).first();
          if (!row || !row.attachment_b64) return json({ ok: false, error: "Sin adjunto." }, 404);
          return new Response(base64ToUint8Array(row.attachment_b64), {
            status: 200,
            headers: {
              "Content-Type": row.attachment_type || "application/octet-stream",
              "Content-Disposition": `attachment; filename="${row.attachment_name || "archivo"}"`,
              ...CORS_HEADERS,
            },
          });
        }

        // --- Routing Rules CRUD ---
        if (path === "/api/admin/rules" && request.method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM routing_rules ORDER BY form_type ASC, priority ASC, id ASC").all();
          return json({
            ok: true,
            rules: (results || []).map((r) => ({
              ...r,
              match_values: JSON.parse(r.match_values || "[]"),
              recipients: JSON.parse(r.recipients || "[]"),
              cc: JSON.parse(r.cc || "[]"),
              active: Boolean(r.active),
            })),
          });
        }

        if (path === "/api/admin/rules" && request.method === "POST") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores pueden crear reglas." }, 403);
          const b = await request.json().catch(() => ({}));
          if (!b.label || !b.form_type || !b.match_field) return json({ ok: false, error: "Faltan campos requeridos." }, 400);
          const id = b.id || "rule_" + crypto.randomUUID().slice(0, 8);
          const matchValues = Array.isArray(b.match_values) ? b.match_values : [String(b.match_values || "*")];
          const recipients = Array.isArray(b.recipients) ? b.recipients.filter(Boolean) : [];
          const cc = Array.isArray(b.cc) ? b.cc.filter(Boolean) : [];
          await env.DB.prepare(
            `INSERT INTO routing_rules (id, label, form_type, match_field, match_values, recipients, cc, priority, active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(id, String(b.label).trim(), String(b.form_type).trim(), String(b.match_field).trim(), JSON.stringify(matchValues), JSON.stringify(recipients), JSON.stringify(cc), Number(b.priority ?? 50), b.active === false ? 0 : 1)
            .run();
          await logAudit(env.DB, user, "rule_created", "rule", id, `Creó regla "${String(b.label).trim()}" (${recipients.length} destinatario(s))`, {
            form_type: b.form_type, match_field: b.match_field, match_values: matchValues, recipients,
          });
          return json({ ok: true, id }, 201);
        }

        const ruleMatch = path.match(/^\/api\/admin\/rules\/([^/]+)$/);
        if (ruleMatch && request.method === "PUT") {
          if (!hasRole(user, ["admin", "editor"])) return json({ ok: false, error: "Sin permisos para editar reglas." }, 403);
          const prev = await env.DB.prepare("SELECT * FROM routing_rules WHERE id = ?").bind(ruleMatch[1]).first();
          if (!prev) return json({ ok: false, error: "Regla no encontrada." }, 404);
          const b = await request.json().catch(() => ({}));
          const prevRecs = JSON.parse(prev.recipients || "[]");
          const nextRecs = b.recipients !== undefined ? b.recipients.filter(Boolean) : prevRecs;

          await env.DB.prepare(
            `UPDATE routing_rules
             SET label = COALESCE(?, label),
                 form_type = COALESCE(?, form_type),
                 match_field = COALESCE(?, match_field),
                 match_values = COALESCE(?, match_values),
                 recipients = COALESCE(?, recipients),
                 cc = COALESCE(?, cc),
                 priority = COALESCE(?, priority),
                 active = COALESCE(?, active),
                 updated_at = datetime('now')
             WHERE id = ?`
          )
            .bind(
              b.label !== undefined ? String(b.label).trim() : null,
              b.form_type !== undefined ? String(b.form_type).trim() : null,
              b.match_field !== undefined ? String(b.match_field).trim() : null,
              b.match_values !== undefined ? JSON.stringify(b.match_values) : null,
              b.recipients !== undefined ? JSON.stringify(nextRecs) : null,
              b.cc !== undefined ? JSON.stringify(b.cc.filter(Boolean)) : null,
              b.priority !== undefined ? Number(b.priority) : null,
              b.active !== undefined ? (b.active ? 1 : 0) : null,
              ruleMatch[1]
            )
            .run();

          const added = nextRecs.filter((e) => !prevRecs.includes(e));
          const removed = prevRecs.filter((e) => !nextRecs.includes(e));
          const changes = [];
          if (added.length) changes.push(`agregó ${added.join(", ")}`);
          if (removed.length) changes.push(`quitó ${removed.join(", ")}`);
          if (b.active !== undefined && Boolean(b.active) !== Boolean(prev.active)) {
            changes.push(b.active ? "activó la regla" : "desactivó la regla");
          }
          const summary = changes.length
            ? `En "${prev.label}": ${changes.join(" · ")}`
            : `Editó regla "${prev.label}"`;

          await logAudit(env.DB, user, "rule_updated", "rule", ruleMatch[1], summary, {
            rule_label: prev.label,
            added_recipients: added,
            removed_recipients: removed,
            before_active: Boolean(prev.active),
            after_active: b.active !== undefined ? Boolean(b.active) : Boolean(prev.active),
          });
          return json({ ok: true });
        }

        if (ruleMatch && request.method === "DELETE") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores pueden eliminar reglas." }, 403);
          const prev = await env.DB.prepare("SELECT * FROM routing_rules WHERE id = ?").bind(ruleMatch[1]).first();
          if (!prev) return json({ ok: false, error: "Regla no encontrada." }, 404);
          await env.DB.prepare("DELETE FROM routing_rules WHERE id = ?").bind(ruleMatch[1]).run();
          await logAudit(env.DB, user, "rule_deleted", "rule", ruleMatch[1], `Eliminó regla "${prev.label}"`, {
            deleted_rule: {
              ...prev,
              match_values: JSON.parse(prev.match_values || "[]"),
              recipients: JSON.parse(prev.recipients || "[]"),
            },
          });
          return json({ ok: true });
        }

        // --- Users Management (Admin Only) ---
        if (path === "/api/admin/users" && request.method === "GET") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores." }, 403);
          const { results } = await env.DB.prepare(
            "SELECT id, email, name, role, active, created_at, last_login_at FROM users ORDER BY created_at ASC"
          ).all();
          return json({ ok: true, users: (results || []).map((u) => ({ ...u, active: Boolean(u.active) })) });
        }

        if (path === "/api/admin/users" && request.method === "POST") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores." }, 403);
          const b = await request.json().catch(() => ({}));
          const email = String(b.email || "").trim().toLowerCase();
          const name = String(b.name || "").trim();
          const password = String(b.password || "");
          const role = VALID_ROLES.has(b.role) ? b.role : "editor";
          if (!email || !email.includes("@") || !name || password.length < 8) {
            return json({ ok: false, error: "Correo válido, nombre y contraseña (mín. 8 caracteres) son obligatorios." }, 400);
          }
          const exists = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = ?").bind(email).first();
          if (exists) return json({ ok: false, error: "Ya existe un usuario con ese correo." }, 409);
          const id = "usr_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
          const hash = await hashPassword(password);
          await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)")
            .bind(id, email, name, hash, role)
            .run();
          await logAudit(env.DB, user, "user_created", "user", id, `Creó usuario ${email} (${role})`, { email, name, role });
          return json({ ok: true, id }, 201);
        }

        const userMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
        if (userMatch && request.method === "PUT") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores." }, 403);
          const targetId = userMatch[1];
          const prev = await env.DB.prepare("SELECT id, email, name, role, active FROM users WHERE id = ?").bind(targetId).first();
          if (!prev) return json({ ok: false, error: "Usuario no encontrado." }, 404);
          const b = await request.json().catch(() => ({}));
          if (targetId === user.id && b.active === false) {
            return json({ ok: false, error: "No puedes desactivar tu propio usuario." }, 400);
          }
          const nextName = b.name !== undefined ? String(b.name).trim() : prev.name;
          const nextRole = b.role !== undefined && VALID_ROLES.has(b.role) ? b.role : prev.role;
          const nextActive = b.active !== undefined ? (b.active ? 1 : 0) : prev.active;

          if (b.password && String(b.password).length >= 8) {
            const hash = await hashPassword(String(b.password));
            await env.DB.prepare("UPDATE users SET name = ?, role = ?, active = ?, password_hash = ? WHERE id = ?")
              .bind(nextName, nextRole, nextActive, hash, targetId)
              .run();
          } else {
            await env.DB.prepare("UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?")
              .bind(nextName, nextRole, nextActive, targetId)
              .run();
          }

          const changes = [];
          if (nextRole !== prev.role) changes.push(`rol ${prev.role} → ${nextRole}`);
          if (Boolean(nextActive) !== Boolean(prev.active)) changes.push(nextActive ? "activado" : "desactivado");
          if (b.password && String(b.password).length >= 8) changes.push("contraseña restablecida");
          if (nextName !== prev.name) changes.push(`nombre → ${nextName}`);
          await logAudit(
            env.DB, user, "user_updated", "user", targetId,
            `Modificó usuario ${prev.email}${changes.length ? ": " + changes.join(", ") : ""}`,
            { email: prev.email, changes }
          );
          return json({ ok: true });
        }

        // --- Audit Logs (Admin Only) ---
        if (path === "/api/admin/audit" && request.method === "GET") {
          if (!hasRole(user, ["admin"])) return json({ ok: false, error: "Solo administradores pueden ver la bitácora." }, 403);
          const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
          const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
          const where = [], params = [];
          const uEmail = url.searchParams.get("user_email");
          const action = url.searchParams.get("action");
          const from = url.searchParams.get("from");
          const to = url.searchParams.get("to");
          if (uEmail) { where.push("user_email = ?"); params.push(uEmail); }
          if (action) { where.push("action = ?"); params.push(action); }
          if (from) { where.push("created_at >= ?"); params.push(from + " 00:00:00"); }
          if (to) { where.push("created_at <= ?"); params.push(to + " 23:59:59"); }
          const clause = where.length ? "WHERE " + where.join(" AND ") : "";
          const countRes = await env.DB.prepare(`SELECT COUNT(*) as total FROM audit_logs ${clause}`).bind(...params).first();
          const { results } = await env.DB.prepare(
            `SELECT * FROM audit_logs ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
          ).bind(...params, limit, offset).all();
          return json({
            ok: true,
            total: countRes?.total || 0,
            items: (results || []).map((r) => ({ ...r, details: JSON.parse(r.details_json || "{}") })),
          });
        }
      }

      return json({ ok: false, error: "Ruta no encontrada." }, 404);
    } catch (err) {
      console.error(JSON.stringify({ event: "unhandled_error", path, message: err.message }));
      if (path === "/api/submissions" && request.method === "POST") {
        await notifyFailureAlert(env, {
          submissionId: "N/A",
          formType: "desconocido",
          ruleLabel: "Error de servidor",
          nombre: "",
          empresa: "",
          correo: "",
          recipients: [],
          error: err.message || "Error interno inesperado",
        });
      }
      return json({ ok: false, error: "Error interno del servidor.", detail: err.message }, 500);
    }
  },
};
