const identity = "oai-authenticated-user-id";
const uuid = /^[a-f0-9-]{36}$/;
const bad = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const json = (data, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
});
const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const need = (value, max, label) => clean(value, max) || bad(label);
const utc = () => new Date().toISOString();
const safeWeb = value => {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && value.length <= 500) return url.href;
  } catch {}
  return bad("Liên kết cần bắt đầu bằng https://.");
};

function coordinates(input) {
  const { lat, lng } = input;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 10.2 || lat > 11.7 ||
      lng < 106.2 || lng > 107.8) bad("Chọn tọa độ trong khu vực TP.HCM.");
  return { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
}

async function tokenHash(token) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}

async function body(request) {
  const reader = request.body?.getReader();
  if (!reader || request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    bad("Yêu cầu không hợp lệ.");
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) { await reader.cancel(); bad("Nội dung quá dài.", 413); }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const data = JSON.parse(text + decoder.decode());
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
  return bad("Yêu cầu không hợp lệ.");
}

function venueDetails(data, published = false) {
  const id = data.id || crypto.randomUUID();
  if (typeof id !== "string" || !uuid.test(id)) bad("Mã sân không hợp lệ.");
  const name = need(data.name, 100, "Nhập tên sân.");
  const address = need(data.address, 200, "Nhập địa chỉ sân.");
  const courtCount = data.courts ?? null;
  if (courtCount != null && (!Number.isInteger(courtCount) || courtCount < 1 || courtCount > 100))
    bad("Số sân phải từ 1 đến 100.");
  const phone = clean(data.phone, 26).replace(/[ .()-]/g, "");
  if (phone && !/^\+?\d{8,15}$/.test(phone)) bad("Số điện thoại không hợp lệ.");
  return {
    id, name, address, area: clean(data.area, 70) || (published ? "TP.HCM" : "Sân của tôi"),
    ...coordinates(data), phones: phone ? [phone] : [],
    court_count: courtCount, court_count_status: courtCount ? (published ? "published" : "user_entered") : "unknown",
    google_maps_url: safeWeb(data.maps) ||
      "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + ", " + address),
    photo_url: safeWeb(data.photo), booking_url: null,
    checked_on: utc().slice(0, 10), sources: [], notes: clean(data.notes, 300),
    ...(published ? { published_by_admin: true } : { personal: true })
  };
}

function csvField(value) {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

const csvPath = "/san-cau-long-tphcm.csv";
const geoPath = "/san-cau-long-tphcm.geojson";

async function publicCatalog(path, db, content) {
  const { results } = await db.prepare("SELECT payload FROM public_venues ORDER BY rowid").all();
  if (!results.length) return content;
  const entries = results.map(row => JSON.parse(row.payload));
  if (path === geoPath) {
    const catalog = JSON.parse(content);
    catalog.features.push(...entries.map(({ lat, lng, ...properties }) => ({
      type: "Feature", id: properties.id,
      geometry: { type: "Point", coordinates: [lng, lat] }, properties
    })));
    return JSON.stringify(catalog);
  }
  const lines = entries.map(v => [
    v.id, v.name, v.area, v.address, v.lat, v.lng, v.phones.join(" | "),
    v.court_count, v.court_count_status, v.google_maps_url, v.booking_url, v.photo_url,
    v.checked_on, "", "[]", v.notes
  ].map(csvField).join(","));
  return content.trimEnd() + "\r\n" + lines.join("\r\n") + "\r\n";
}

async function api(request, env, path, user) {
  const db = env.DB;
  const method = request.method;
  if (path === "/api/session" && method === "GET" && !user) return json({ signedIn: false });
  if (!user) bad("Hãy đăng nhập bằng ChatGPT.", 401);
  if (!db) bad("Dữ liệu đang tạm thời gián đoạn.", 503);
  if (method !== "GET" && request.headers.get("Origin") !== new URL(request.url).origin)
    bad("Yêu cầu không hợp lệ.", 403);
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  const first = (sql, ...args) => query(sql, ...args).first();
  const rows = async (sql, ...args) => (await query(sql, ...args).all()).results;

  if (path === "/api/session" && method === "GET") {
    const admin = await first("SELECT user_id FROM venue_administrator WHERE slot=1");
    return json({ signedIn: true, admin: admin?.user_id === user,
      setupAvailable: !admin && Boolean(env.VENUE_ADMIN_SETUP_HASH) });
  }
  if (path === "/api/admin/activate" && method === "POST") {
    const { code } = await body(request);
    const expected = env.VENUE_ADMIN_SETUP_HASH;
    if (!expected || typeof code !== "string" || !/^[a-f0-9]{32}$/.test(code))
      bad("Mã kích hoạt không hợp lệ.", 403);
    const hash = await tokenHash(code);
    let difference = 0;
    for (let i = 0; i < hash.length; i++) difference |= hash.charCodeAt(i) ^ expected.charCodeAt(i);
    if (expected.length !== hash.length || difference !== 0) bad("Mã kích hoạt không hợp lệ.", 403);
    await query("INSERT OR IGNORE INTO venue_administrator (slot,user_id) VALUES (1,?)", user).run();
    const admin = await first("SELECT user_id FROM venue_administrator WHERE slot=1");
    if (admin?.user_id !== user) bad("Quyền quản trị đã được kích hoạt.", 409);
    return json({ admin: true });
  }
  if (path.startsWith("/api/admin/")) {
    const admin = await first("SELECT user_id FROM venue_administrator WHERE slot=1");
    if (admin?.user_id !== user) bad("Chỉ quản trị viên có thể sửa danh sách chung.", 403);
    if (path === "/api/admin/venues" && method === "POST") {
      const data = await body(request);
      const item = venueDetails(data, true);
      const payload = JSON.stringify(item);
      const result = data.id
        ? await query("UPDATE public_venues SET payload=? WHERE id=?", payload, item.id).run()
        : await query("INSERT INTO public_venues (id,payload) VALUES (?,?)", item.id, payload).run();
      if (!result.meta.changes) bad("Không tìm thấy sân.", 404);
      return json(item);
    }
    const match = path.match(/^\/api\/admin\/venues\/([a-f0-9-]{36})$/);
    if (match && method === "DELETE") {
      await query("DELETE FROM public_venues WHERE id=?", match[1]).run();
      return json({ ok: true });
    }
    bad("Không tìm thấy.", 404);
  }

  if (path === "/api/venues" && method === "GET") {
    const venues = await rows("SELECT payload FROM user_venues WHERE owner_id=? ORDER BY rowid", user);
    return json(venues.map(row => JSON.parse(row.payload)));
  }
  if (path === "/api/venues" && method === "POST") {
    const data = await body(request);
    const item = venueDetails(data);
    const { id } = item;
    const payload = JSON.stringify(item);
    const result = data.id
      ? await query("UPDATE user_venues SET payload=? WHERE id=? AND owner_id=?", payload, id, user).run()
      : await query(`INSERT INTO user_venues (id,owner_id,payload)
          SELECT ?,?,? WHERE (SELECT COUNT(*) FROM user_venues WHERE owner_id=?) < 100`, id, user, payload, user).run();
    if (!result.meta.changes) bad(data.id ? "Không tìm thấy sân." : "Bạn đã lưu tối đa 100 sân.", data.id ? 404 : 409);
    return json(item);
  }
  const venue = path.match(/^\/api\/venues\/([a-f0-9-]{36})$/);
  if (venue && method === "DELETE") {
    await query("DELETE FROM user_venues WHERE id=? AND owner_id=?", venue[1], user).run();
    return json({ ok: true });
  }

  if (path === "/api/clubs" && method === "GET") {
    return json(await rows(`SELECT clubs.id,clubs.name FROM clubs JOIN members ON members.club_id=clubs.id
      WHERE members.user_id=? ORDER BY clubs.name`, user));
  }
  if (path === "/api/clubs" && method === "POST") {
    const data = await body(request);
    const name = need(data.name, 62, "Nhập tên nhóm.");
    const alias = need(data.alias, 48, "Nhập tên hiển thị.");
    const id = crypto.randomUUID();
    const result = await db.batch([
      query(`INSERT INTO clubs (id,name,owner_id) SELECT ?,?,? WHERE
        (SELECT COUNT(*) FROM members WHERE user_id=?) < 20`, id, name, user, user),
      query(`INSERT INTO members (club_id,user_id,name) SELECT id,?,? FROM clubs WHERE id=?`, user, alias, id)
    ]);
    if (!result[0].meta.changes) bad("Bạn đã tham gia tối đa 20 nhóm.", 409);
    return json({ id });
  }
  if (path === "/api/clubs/join" && method === "POST") {
    const data = await body(request);
    const alias = need(data.alias, 48, "Nhập tên hiển thị.");
    if (typeof data.token !== "string" || !uuid.test(data.token)) bad("Link mời không hợp lệ.");
    const hash = await tokenHash(data.token);
    const club = await first("SELECT id FROM clubs WHERE invite_hash=?", hash);
    if (!club) bad("Link mời đã hết hiệu lực.", 404);
    await query(`INSERT OR IGNORE INTO members (club_id,user_id,name)
      SELECT id,?,? FROM clubs WHERE id=? AND invite_hash=?
      AND (SELECT COUNT(*) FROM members WHERE club_id=?) < 12
      AND (SELECT COUNT(*) FROM members WHERE user_id=?) < 20`, user, alias, club.id, hash, club.id, user).run();
    if (!(await first("SELECT 1 AS ok FROM members WHERE club_id=? AND user_id=?", club.id, user)))
      bad("Nhóm đã đủ 12 người, bạn đã tham gia 20 nhóm hoặc link mời đã đổi.", 409);
    return json(club);
  }

  const match = path.match(/^\/api\/clubs\/([a-f0-9-]{36})(?:\/(invite|profile|comment|leave)(?:\/([a-f0-9-]{36}))?)?$/);
  if (!match) bad("Không tìm thấy.", 404);
  const [, id, action, itemId] = match;
  const club = await first(`SELECT clubs.id,clubs.name,clubs.owner_id=? AS owner FROM clubs
    JOIN members ON members.club_id=clubs.id WHERE clubs.id=? AND members.user_id=?`, user, id, user);
  if (!club) bad("Bạn chưa tham gia nhóm này.", 404);
  if (!action && method === "GET") {
    const [members, comments] = await db.batch([
      query(`SELECT name,lat,lng,user_id=? AS self FROM members WHERE club_id=?
        AND EXISTS (SELECT 1 FROM members WHERE club_id=? AND user_id=?) ORDER BY name`, user, id, id, user),
      query(`SELECT id,author,body,created_at,user_id=? AS self FROM comments WHERE club_id=?
        AND EXISTS (SELECT 1 FROM members WHERE club_id=? AND user_id=?)
        ORDER BY created_at DESC,id DESC LIMIT 50`, user, id, id, user)
    ]);
    return json({ ...club, members: members.results, comments: comments.results });
  }
  if (action === "invite" && method === "POST") {
    if (!club.owner) bad("Chỉ chủ nhóm có thể tạo link mời.", 403);
    const token = crypto.randomUUID();
    await query("UPDATE clubs SET invite_hash=? WHERE id=? AND owner_id=?", await tokenHash(token), id, user).run();
    return json({ token });
  }
  if (action === "profile" && method === "POST") {
    const data = await body(request);
    const name = need(data.name, 48, "Nhập tên hiển thị.");
    const point = data.share === true ? coordinates(data) : { lat: null, lng: null };
    await query("UPDATE members SET name=?,lat=?,lng=? WHERE club_id=? AND user_id=?",
      name, point.lat, point.lng, id, user).run();
    return json({ ok: true });
  }
  if (action === "comment" && method === "POST" && !itemId) {
    const data = await body(request);
    const message = need(data.message, 600, "Nhập bình luận.");
    const result = await query(`INSERT INTO comments (id,club_id,user_id,author,body,created_at)
      SELECT ?,club_id,user_id,name,?,? FROM members WHERE club_id=? AND user_id=?
      AND (SELECT COUNT(*) FROM comments WHERE club_id=? AND user_id=? AND created_at>=?) < 12`,
      crypto.randomUUID(), message, utc(), id, user, id, user, new Date(Date.now() - 600000).toISOString()).run();
    if (!result.meta.changes) bad("Hãy đợi một lát rồi thử lại.", 429);
    return json({ ok: true });
  }
  if (action === "comment" && method === "DELETE" && itemId) {
    await query("DELETE FROM comments WHERE id=? AND club_id=? AND (user_id=? OR ?=1)",
      itemId, id, user, club.owner).run();
    return json({ ok: true });
  }
  if (action === "leave" && method === "POST" && !club.owner) {
    await db.batch([
      query("DELETE FROM comments WHERE club_id=? AND user_id=?", id, user),
      query("DELETE FROM members WHERE club_id=? AND user_id=?", id, user)
    ]);
    return json({ ok: true });
  }
  if (!action && method === "DELETE" && club.owner) {
    await query("DELETE FROM clubs WHERE id=? AND owner_id=?", id, user).run();
    return json({ ok: true });
  }
  bad("Thao tác không được phép.", 403);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      try {
        return await api(request, env, pathname, request.headers.get(identity));
      } catch (error) {
        if (!error.status) console.error("Community API error", error.message);
        return json({ error: error.status ? error.message : "Có lỗi xảy ra. Vui lòng thử lại." }, error.status || 500);
      }
    }
    const path = pathname === "/" ? "/index.html" : pathname;
    if (!["GET", "HEAD"].includes(request.method) || !Object.hasOwn(assets, path))
      return new Response("Không tìm thấy", { status: 404 });
    const [mime, content] = assets[path];
    const headers = new Headers({
      "Content-Type": mime, "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    });
    let output = content;
    if (path === geoPath || path === csvPath) {
      headers.set("Cache-Control", "no-store");
      try { output = await publicCatalog(path, env.DB, content); }
      catch (error) {
        console.error("Public catalog error", error.message);
        if (path === csvPath) return new Response("Chưa thể tải danh sách sân. Vui lòng thử lại.", { status: 503, headers });
      }
    }
    return new Response(request.method === "HEAD" ? null : output, { headers });
  }
};
