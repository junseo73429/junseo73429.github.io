// Netlify Function: 방명록 저장 + 조회
// - POST /api/guestbook  { nickname, message }  → 글 1건 저장 (서버가 검사)
// - GET  /api/guestbook                          → 최근 글 목록 반환
//
// 저장은 서버(service_role)만 수행. 브라우저 직접 쓰기는 RLS로 차단.
// 별명 2~12자, 메시지 1~100자. 서버에서도 길이/빈 값을 다시 검사한다.
//
// 필요한 환경변수: SUPABASE_URL, SUPABASE_SERVICE_ROLE (노출 금지)

const NICK_MIN = 2, NICK_MAX = 12;
const MSG_MIN = 1, MSG_MAX = 100;
const LIST_LIMIT = 50;

// 이 백엔드를 호출해도 되는 출처(도메인) 목록
const ALLOWED_ORIGINS = [
  "https://junseo73429.github.io",
  "https://symphonious-taffy-8d064a.netlify.app",
];
function corsHeaders(event) {
  const origin = (event.headers && (event.headers.origin || event.headers.Origin)) || "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

exports.handler = async (event) => {
  const CORS = corsHeaders(event);
  // 브라우저의 사전 요청(preflight) 처리
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS, body: "" };
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE;
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    return json(500, { error: "Server not configured" }, CORS);
  }

  if (event.httpMethod === "GET") {
    return listEntries(SUPABASE_URL, SERVICE_ROLE, CORS);
  }
  if (event.httpMethod === "POST") {
    return addEntry(event, SUPABASE_URL, SERVICE_ROLE, CORS);
  }
  return json(405, { error: "Method Not Allowed" }, CORS);
};

async function addEntry(event, SUPABASE_URL, SERVICE_ROLE, CORS) {
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "요청 형식이 올바르지 않습니다." }, CORS);
  }

  const nickname = (typeof body.nickname === "string" ? body.nickname : "").trim();
  const message = (typeof body.message === "string" ? body.message : "").trim();

  if (!nickname) return json(400, { error: "별명을 입력하세요." }, CORS);
  if (nickname.length < NICK_MIN || nickname.length > NICK_MAX) {
    return json(400, { error: `별명은 ${NICK_MIN}~${NICK_MAX}자여야 합니다.` }, CORS);
  }
  if (!message) return json(400, { error: "메시지를 입력하세요." }, CORS);
  if (message.length < MSG_MIN || message.length > MSG_MAX) {
    return json(400, { error: `메시지는 ${MSG_MIN}~${MSG_MAX}자여야 합니다.` }, CORS);
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/guestbook`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE,
        Authorization: `Bearer ${SERVICE_ROLE}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify([{ nickname, message }]),
    });
    if (!res.ok) {
      const detail = await res.text();
      return json(500, { error: "저장 실패", detail }, CORS);
    }
    return listEntries(SUPABASE_URL, SERVICE_ROLE, CORS); // 저장 후 최신 목록 반환
  } catch {
    return json(502, { error: "데이터베이스에 연결할 수 없습니다." }, CORS);
  }
}

async function listEntries(SUPABASE_URL, SERVICE_ROLE, CORS) {
  try {
    const url =
      `${SUPABASE_URL}/rest/v1/guestbook` +
      `?select=nickname,message,created_at&order=created_at.desc`;
    const res = await fetch(url, {
      headers: {
        apikey: SERVICE_ROLE,
        Authorization: `Bearer ${SERVICE_ROLE}`,
        Range: `0-${LIST_LIMIT - 1}`,
        "Range-Unit": "items",
      },
    });
    if (!res.ok) {
      const detail = await res.text();
      return json(500, { error: "조회 실패", detail }, CORS);
    }
    const rows = await res.json();
    return json(200, { ok: true, count: rows.length, entries: rows }, CORS);
  } catch {
    return json(502, { error: "데이터베이스에 연결할 수 없습니다." }, CORS);
  }
}

function json(statusCode, obj, CORS) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", ...(CORS || {}) },
    body: JSON.stringify(obj),
  };
}
