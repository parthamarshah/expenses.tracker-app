// The Wrapped story: every expense is one dot, and the same dots rearrange themselves
// from scene to scene. Words are HTML; dots and chart labels are drawn on a canvas that
// is always fitted into the space the words leave free (see measure()).

const YELLOW = "#F5B50A", INK = "#15110B", CREAM = "#F4E8D0", RED = "#F0502F", GREY = "#9C9486";
const PALETTE = [YELLOW, RED, "#35B99C", "#F49AB8", "#A9BBFF", "#F58A2A", CREAM];
const MONTHS = "January February March April May June July August September October November December".split(" ");
const DAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
const MONTH_ENDS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
const FONT = 'Archivo, "Noto Sans Gujarati", sans-serif';
const SMALL_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
// Single-line numerals, for people with too few dots to fill bold ones
const NUMERALS = {
  2: "M4 28C5 12 16 4 30 4C46 4 56 14 56 28C56 46 38 58 4 96L58 96",
  0: "M30 4C48 4 57 22 57 50C57 78 48 96 30 96C12 96 3 78 3 50C3 22 12 4 30 4",
  6: "M50 6C24 14 4 40 4 66C4 84 14 96 30 96C46 96 56 84 56 68C56 52 46 42 30 42C18 42 9 48 6 57",
};

const clamp = (lo, x, hi) => Math.max(lo, Math.min(hi, x));
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Names and category labels are typed by people, so never put them in HTML unescaped
const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const p = (cls, html) => `<p class="${cls}">${html}</p>`;
const bigNumber = (n) => `<p class="n" data-n="${n}">${n}</p>`;
const axis = (items) => `<div class="ax" style="grid-template-columns:repeat(${items.length},1fr)">${items.map(x => `<span>${x}</span>`).join("")}</div>`;
const dateOf = (day) => { const m = MONTH_ENDS.findIndex((_, k) => day <= MONTH_ENDS[k + 1]); return `${day - MONTH_ENDS[m]} ${MONTHS[m]}`; };
const clock = (min) => `${Math.floor(min / 60) % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, "0")}` : ""}`;
const hourLabel = (h) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;
const partOfDay = (min) => (min < 720 ? "in the morning" : min < 1020 ? "in the afternoon" : "in the evening");

// root: the element rendered by Wrapped.jsx. Returns a cleanup function.
export function mountStory(root, data, { onClose }) {
  const $ = (s) => root.querySelector(s);
  const canvas = $("canvas"), cx = canvas.getContext("2d"), words = $(".wr-words"), spoken = $(".wr-spoken");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const random = seeded(11);
  const total = data.dots.length;
  const big = Math.sqrt(1025 / total); // fewer expenses, bigger dots
  let w = 390, h = 780, box = { a: 0, b: 0, H: 0 }, stopped = false, frame = 0;

  // ── Dots ──────────────────────────────────────────────────────────────────
  const dots = data.dots.map((d, i) => ({ ...d, i, src: d, u: random(), v: random(), z: random() }));
  const indexIn = (list) => new Map(list.map((d, i) => [d, i]));
  const perMonth = Array(12).fill(0), perCircle = {};
  let sameDay = 0;
  dots.forEach((d, i) => {
    sameDay = i && dots[i - 1].day === d.day ? sameDay + 1 : 0;
    d.nthOfDay = sameDay;
    d.nthOfMonth = perMonth[d.month]++;
    perCircle[d.circle] = (perCircle[d.circle] || 0) + 1;
    d.nthOfCircle = perCircle[d.circle] - 1;
  });
  const mostInDay = Math.max(1, ...dots.map(d => d.nthOfDay));
  const firstMonth = dots[0].month, monthCount = 12 - firstMonth;
  const busiest = perMonth.indexOf(Math.max(...perMonth));
  const look = { other: { label: "Other", color: GREY } };
  data.circles.forEach((c, i) => { look[c.id] = { label: c.label, color: PALETTE[i] }; });

  // ── Layout helpers ────────────────────────────────────────────────────────
  // Charts sit between where the words above them end and the words below them start
  const measure = () => {
    const top = $(".top"), bot = $(".bot");
    box.a = (top ? top.offsetTop + top.offsetHeight : 52) + 22;
    box.b = (bot ? bot.offsetTop : h - 20) - 18;
    box.H = box.b - box.a;
  };
  const middle = () => (box.a + box.b) / 2;
  const hidden = (d) => ({ x: d.u * w, y: d.v * h, r: 1, a: 0, c: CREAM });
  const ring = (d, radius, gap, cy) => {
    const angle = ((d.day - 1) / 365) * Math.PI * 2 - Math.PI / 2, r = radius + d.nthOfDay * gap;
    return [w / 2 + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  const sunflower = (i, s) => [Math.cos(i * GOLDEN) * s * Math.sqrt(i + 0.5), Math.sin(i * GOLDEN) * s * Math.sqrt(i + 0.5)];

  // "2026" spelled out with exactly one dot per expense
  let year = { points: [], r: 2 };
  const layYear = () => {
    if (total < 160) {
      const k = Math.min((w - 64) / 130, (box.H - 30) / 215), points = [];
      const paths = ["2", "0", "2", "6"].map(c => {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
        el.setAttribute("d", NUMERALS[c]);
        return { el, length: el.getTotalLength(), closed: c === "0" };
      });
      const all = paths.reduce((s, x) => s + x.length, 0);
      paths.forEach(({ el, length, closed }, i) => {
        const n = i === 3 ? total - points.length : Math.round((total * length) / all);
        const x0 = w / 2 + (i % 2 ? 5 : -65) * k, y0 = middle() + (i < 2 ? -103 : 7) * k;
        for (let j = 0; j < n; j++) {
          const q = el.getPointAtLength((length * j) / Math.max(1, closed ? n : n - 1));
          points.push([x0 + q.x * k, y0 + q.y * k]);
        }
      });
      year = { points, r: Math.min(((all * k) / total) * 0.42, 9) };
      return;
    }
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const x = off.getContext("2d", { willReadFrequently: true });
    x.textAlign = "center"; x.font = `900 100px ${FONT}`;
    const size = Math.max(40, Math.min((100 * (w - 44)) / x.measureText("20").width, (box.H - 6) / 1.5));
    x.font = `900 ${size}px ${FONT}`;
    x.fillText("20", w / 2, middle() - size * 0.03);
    x.fillText("26", w / 2, middle() + size * 0.75);
    const px = x.getImageData(0, 0, w, h).data;
    const ink = (a, b) => px[((b | 0) * w + (a | 0)) * 4 + 3] > 120;
    let step = Math.min(26, 9 * big), points = [];
    for (; step > 1; step -= 0.02) {
      points = [];
      for (let y = 0, row = 0; y < h; y += step * 0.87, row++) {
        for (let q = ((row % 2) * step) / 2; q < w; q += step) if (ink(q, y)) points.push([q, y]);
      }
      if (points.length >= total) break;
    }
    // Drop the spare points from the outline, never the middle, so the numerals stay solid
    const solid = ([a, b]) => {
      let n = 0;
      for (let k = 0; k < 12; k++) if (ink(a + Math.cos(k * 0.5236) * step * 0.8, b + Math.sin(k * 0.5236) * step * 0.8)) n++;
      return n + ((a * 7 + b * 13) % 10) / 20;
    };
    points = points.map(pt => [solid(pt), pt]).sort((a, b) => a[0] - b[0]).slice(Math.max(0, points.length - total)).map(x1 => x1[1]);
    points.sort((a, b) => a[0] + a[1] * 0.3 - b[0] - b[1] * 0.3);
    year = { points, r: step * 0.44 };
  };

  // Category circles: push apart, pull to the middle, and shrink until nothing touches
  let circles = { scale: 1, list: [] };
  const LABEL_FONT = `600 13.5px ${FONT}`;
  const labelOf = (id) => `${look[id].label}  ${perCircle[id]}`;
  const layCircles = () => {
    const top = box.a - 6, bottom = h - 30, rand = seeded(7);
    cx.font = LABEL_FONT;
    const ids = Object.keys(perCircle);
    const half = Object.fromEntries(ids.map(id => [id, cx.measureText(labelOf(id)).width / 2 + 4]));
    const shove = (a, b, dx, dy, push) => { a.x += dx * push; a.y += dy * push; b.x -= dx * push; b.y -= dy * push; };
    let list = [], scale = Math.min(13, 4.7 * big);
    for (; scale > 1.5; scale *= 0.96) {
      for (let attempt = 0; attempt < 14; attempt++) {
        list = ids.map(id => ({ id, r: scale * Math.sqrt(perCircle[id]) + 3, lw: half[id], x: w * (0.2 + 0.6 * rand()), y: top + (bottom - top) * (0.1 + 0.8 * rand()) }));
        let touching = 0;
        for (let n = 0; n < 260; n++) {
          touching = 0;
          for (const a of list) {
            if (n < 200) { a.x += (w / 2 - a.x) * 0.006; a.y += ((top + bottom) / 2 - a.y) * 0.006; }
            for (const b of list) {
              if (a === b) continue;
              const dx = a.x - b.x, dy = a.y - b.y, gap = Math.hypot(dx, dy) || 1, want = a.r + b.r + 7;
              if (gap < want) { if (gap < want - 5) touching++; shove(a, b, dx, dy, ((want - gap) / gap) * 0.5); }
              // a's label against b's circle, then against b's label
              const ly = a.y + a.r + 12;
              const ex = clamp(a.x - a.lw, b.x, a.x + a.lw) - b.x, ey = clamp(ly - 10, b.y, ly + 6) - b.y, far = Math.hypot(ex, ey) || 1;
              if (far < b.r + 3) { if (far < b.r + 1) touching++; shove(a, b, ex, ey, ((b.r + 3.5 - far) / far) * 0.5); }
              if (Math.abs(ly - (b.y + b.r + 12)) < 18 && Math.abs(dx) < a.lw + b.lw + 4) { touching++; const t = dy < 0 ? -2 : 2; a.y += t; b.y -= t; }
            }
            const edge = Math.max(a.r, a.lw) + 14;
            a.x = clamp(edge, a.x, w - edge); a.y = clamp(top + a.r, a.y, bottom - a.r - 20);
          }
          if (!touching && n > 200) break;
        }
        if (!touching) { circles = { scale, list, byId: Object.fromEntries(list.map(c => [c.id, c])) }; return; }
      }
    }
    circles = { scale, list, byId: Object.fromEntries(list.map(c => [c.id, c])) };
  };

  // One row of dots per month
  const monthRows = (members) => {
    const counts = Array(12).fill(0), at = new Map();
    dots.forEach(d => { if (members.has(d.src)) at.set(d, counts[d.month]++); });
    const most = Math.max(...counts), best = counts.indexOf(most);
    const rowHeight = () => box.H / monthCount;
    return {
      most, best, rowHeight,
      place: (d, color) => {
        if (!at.has(d)) return hidden(d);
        const g = Math.min((w - 88) / most, rowHeight() * 0.86, 20);
        return { x: 70 + g / 2 + at.get(d) * g, y: box.a + rowHeight() * (d.month - firstMonth + 0.5), r: g * 0.42, c: d.month === best ? YELLOW : color };
      },
      paint: () => {
        cx.fillStyle = CREAM; cx.textAlign = "left"; cx.font = `600 14px ${FONT}`;
        for (let m = firstMonth; m < 12; m++) cx.fillText(MONTHS[m].slice(0, 3), 22, box.a + rowHeight() * (m - firstMonth + 0.5) + 5);
      },
    };
  };

  // ── Scenes ────────────────────────────────────────────────────────────────
  // bg/fg: colours. ms: time on screen. lay: runs once the words are measured.
  // at: where a dot goes. paint: chart labels, faded in. top/mid/bot: words.
  const hasStreak = data.streak.length >= 5;
  const inStreak = (d) => d.day >= data.streak.from && d.day < data.streak.from + data.streak.length;
  const mostWeeks = Math.max(...data.weekdays.counts);
  const costliest = data.weekdays.total ? DAYS.filter((_, i) => data.weekdays.counts[i] === mostWeeks) : [];

  const scenes = {
    year: () => ({
      bg: YELLOW, fg: INK, ms: 7000, lay: layYear,
      at: (d) => ({ x: year.points[d.i][0], y: year.points[d.i][1], r: year.r, c: INK }),
      top: p("s", data.name ? `${esc(data.name)}, this was your year.` : "This was your year."),
      bot: p("l", "Every dot is one thing<br>you paid for.") + (still ? p("c", "Tap to continue") : ""),
    }),
    months: () => {
      const most = perMonth[busiest];
      const grid = () => {
        const cw = (w - 44) / monthCount;
        let best = { g: 0, cols: 1 };
        for (let cols = 1; cols < 7; cols++) {
          const g = Math.min((cw - 5) / cols, box.H / Math.ceil(most / cols), 15);
          if (g > best.g) best = { g, cols };
        }
        return { cw, ...best };
      };
      const began = SMALL_WORDS[perMonth[firstMonth]] || perMonth[firstMonth];
      return {
        bg: "#0D3B30", fg: CREAM, ms: 7000,
        at: (d) => {
          const { cw, g, cols } = grid(), on = d.month === busiest;
          return { x: 22 + (d.month - firstMonth + 0.5) * cw + ((d.nthOfMonth % cols) - (cols - 1) / 2) * g, y: box.b + 6 - g / 2 - Math.floor(d.nthOfMonth / cols) * g, r: g * 0.42, c: on ? YELLOW : CREAM, a: on ? 1 : 0.75 };
        },
        top: p("s", busiest === firstMonth ? "You came in strong." : `It started with ${began} in ${MONTHS[firstMonth]}.`) + bigNumber(most) + p("l", `in ${MONTHS[busiest]}, your busiest month.`),
        bot: axis(MONTHS.slice(firstMonth).map(m => m[0])),
      };
    },
    streak: () => {
      const n = hasStreak ? data.streak.length : data.daysSinceJoining;
      return {
        bg: "#5A0F1E", fg: CREAM, ms: 7000,
        at: (d) => {
          const on = hasStreak ? inStreak(d) : d.day >= data.joinedDay;
          const outer = Math.min(w * 0.475, box.H / 2), inner = Math.max(outer * 0.56, 76);
          const [x, y] = ring(d, inner, clamp(0, (outer - inner) / (mostInDay + 1), 11), middle());
          return { x, y, r: (on ? 2.7 : 1.9) * Math.min(1.5, Math.sqrt(big)), c: on ? YELLOW : CREAM, a: on ? 1 : 0.35 };
        },
        top: p("l", hasStreak ? "Your longest streak<br>of logging expenses." : "The days you<br>logged something."),
        mid: bigNumber(n) + p("m", hasStreak ? "days in a row" : "days"),
        bot: p("s", hasStreak
          ? `You logged something every day from ${dateOf(data.streak.from)} to ${dateOf(data.streak.from + data.streak.length - 1)}. The circle is your year, and the streak is in yellow.`
          : `${data.joinedDay > 1 ? `Since you joined on ${dateOf(data.joinedDay)}. ` : ""}The circle is your year, and each spoke is a day.`),
      };
    },
    circles: () => ({
      bg: "#1B2F8F", fg: CREAM, ms: 8000, lay: layCircles,
      at: (d) => {
        const c = circles.byId[d.circle], [x, y] = sunflower(d.nthOfCircle, circles.scale);
        return { x: c.x + x, y: c.y + y, r: circles.scale * 0.43, c: look[d.circle].color };
      },
      paint: () => {
        cx.textAlign = "center"; cx.fillStyle = CREAM; cx.font = LABEL_FONT;
        circles.list.forEach(c => cx.fillText(labelOf(c.id), c.x, c.y + c.r + 12));
      },
      top: p("l", esc(data.headline)) + p("s", esc(data.subline)),
    }),
    usual: () => {
      const u = data.usual, order = indexIn(u.dots), n = u.dots.length, span = Math.max(4, u.to - u.from) * 60;
      const at = () => {
        const top = box.a + 12, bottom = box.b - 46, gap = (bottom - top) / (n - 1);
        return { top, bottom, gap, x: (min) => 66 + ((min - u.from * 60) / span) * (w - 96), y: (i) => top + i * gap };
      };
      const thing = u.nariyal ? "nariyal stop" : "visit";
      return {
        bg: INK, fg: CREAM, ms: 8000,
        at: (d) => {
          if (!order.has(d.src)) return hidden(d);
          const g = at();
          return { x: g.x(d.minute), y: g.y(order.get(d.src)), r: clamp(2, g.gap * 0.62, 5.5), c: RED };
        },
        paint: (alpha) => {
          const g = at();
          cx.fillStyle = CREAM; cx.globalAlpha = 0.1 * alpha;
          cx.fillRect(g.x(u.hour * 60), g.top - 12, g.x(u.hour * 60 + 60) - g.x(u.hour * 60), g.bottom - g.top + 24);
          cx.globalAlpha = alpha; cx.font = `600 14px ${FONT}`; cx.textAlign = "center";
          const every = Math.ceil(span / 60 / 5);
          for (let hr = u.from; hr <= u.from + span / 60; hr += every) cx.fillText(hr === u.from ? hourLabel(hr) : hr % 12 || 12, g.x(hr * 60), g.bottom + 32);
          cx.textAlign = "left";
          let month = -1, lastY = -99;
          u.dots.forEach((d, i) => {
            if (d.month === month) return;
            month = d.month; lastY = Math.max(g.y(i) + 5, lastY + 15);
            cx.fillText(MONTHS[month].slice(0, 3), 22, lastY);
          });
        },
        top: p("s", "You have a usual.") + bigNumber(n) + p("l", `${u.nariyal ? "nariyal stops" : "stops at the same place"}, mostly around ${clock(u.typical)} ${partOfDay(u.typical)}.`),
        bot: p("s", `One dot is one ${thing}. ${u.inHour} of the ${n} were between ${clock(u.hour * 60)} and ${clock(u.hour * 60 + 60)}.`),
      };
    },
    habits: () => {
      const rows = data.habits, where = new Map();
      rows.forEach((r, row) => r.dots.forEach((d, i) => where.set(d, [row, i])));
      const longest = Math.max(...rows.map(r => r.dots.length));
      const size = () => { const rh = box.H / rows.length; return { rh, g: clamp(1, Math.min((w - 44) / longest, rh - 32), 17) }; };
      return {
        bg: "#A62D16", fg: CREAM, ms: 8500,
        at: (d) => {
          if (!where.has(d.src)) return hidden(d);
          const [row, i] = where.get(d.src), { rh, g } = size();
          return { x: 22 + g / 2 + i * g, y: box.a + rh * row + 24 + g / 2, r: g * 0.42, c: row ? CREAM : YELLOW };
        },
        paint: () => {
          const { rh } = size();
          cx.fillStyle = CREAM; cx.font = `600 16px ${FONT}`;
          rows.forEach((r, i) => {
            cx.textAlign = "left"; cx.fillText(r.label, 22, box.a + rh * i + 14);
            cx.textAlign = "right"; cx.fillText(r.dots.length, w - 22, box.a + rh * i + 14);
          });
        },
        top: p("l", "The things you kept<br>writing down."), bot: p("s", "One dot is one time."),
      };
    },
    favourite: () => {
      const f = data.favourite, rows = monthRows(new Set(f.dots));
      return {
        bg: INK, fg: CREAM, ms: 7500, at: (d) => rows.place(d, RED), paint: rows.paint,
        top: bigNumber(f.dots.length) + p("l", esc(f.text)),
        bot: p("s", `${f.place ? `The same place shows up ${f.place} times.` : "One dot is one time."} ${MONTHS[rows.best]} had the most, with ${rows.most}.`),
      };
    },
    orders: () => {
      const rows = monthRows(new Set(data.orders));
      return {
        bg: "#7A2E0E", fg: CREAM, ms: 7500, at: (d) => rows.place(d, CREAM), paint: rows.paint,
        top: bigNumber(data.orders.length) + p("l", "online orders for food and groceries."),
        bot: p("s", `One dot is one order. ${MONTHS[rows.best]} had the most, with ${rows.most}.`),
      };
    },
    rides: () => {
      const order = indexIn(data.rides.dots), lanes = Math.min(29, order.size);
      return {
        bg: "#00695E", fg: CREAM, ms: 7500,
        at: (d) => {
          if (!order.has(d.src)) return hidden(d);
          const lane = order.get(d.src) % lanes, speed = 0.05 + (((lane * 37) % lanes) / lanes) * 0.085;
          const yellow = data.rides.byBus ? d.bus : lane % 4 === 1;
          return { x: d.u * w, y: box.a + (lane + 0.5) * (box.H / lanes), r: clamp(1.5, (box.H / lanes) * 0.24, 4.5), c: yellow ? YELLOW : CREAM, speed, length: (14 + speed * 260) * (order.size > 60 ? 1 : 1.5) };
        },
        top: bigNumber(order.size) + p("l", data.rides.text), bot: p("s", data.rides.foot),
      };
    },
    weekday: () => {
      // The first dots stand for weeks here, one each
      const seats = data.weekdays.counts.flatMap((n, day) => Array.from({ length: n }, (_, i) => [day, i]));
      const many = costliest.length > 1;
      return {
        bg: CREAM, fg: INK, ms: 8000,
        at: (d) => {
          if (d.i >= seats.length) return { ...hidden(d), c: INK };
          const [day, i] = seats[d.i], cw = (w - 44) / 7, g = Math.min(cw * 0.82, (box.H - 10) / mostWeeks);
          return { x: 22 + cw * (day + 0.5), y: box.b - 6 - g / 2 - i * g, r: g * 0.44, c: data.weekdays.counts[day] === mostWeeks ? RED : INK };
        },
        top: p(many ? "l" : "l xl fit", costliest.join(" and ")) + p("s", `${many ? "are" : "is"} when you spend the most. ${many ? "Each" : "It"} was the costliest day in ${mostWeeks} of your ${data.weekdays.total} weeks.`),
        bot: axis(DAYS.map(d => d.slice(0, 3))) + p("c", "One dot is one week"),
      };
    },
    poster: () => ({
      bg: INK, fg: CREAM, ms: 0,
      at: (d) => {
        const outer = Math.min(w / 2 - 14, box.H / 2 + 8), inner = outer / 2.47;
        const [x, y] = ring(d, inner, Math.min((inner * 1.47) / mostInDay, inner * 0.2), middle());
        return { x, y, r: inner * 0.034 * Math.min(1.7, Math.sqrt(big)), c: look[d.circle].color };
      },
      top: `<p class="s two"><span>${esc(data.name)}</span><span>2026</span></p>`,
      bot: p("l xl fit", esc(data.title)) + p("s", esc(data.why)) + `<div class="f">${facts.map(f => `<div><b>${esc(f[0])}</b>${esc(f[1])}</div>`).join("")}</div><div class="bt"><button type="button" class="share">Share</button><button type="button" class="again">Replay</button></div>`,
    }),
  };

  const facts = [
    [total.toLocaleString("en-IN"), "expenses"],
    hasStreak ? [data.streak.length, "day logging streak"] : [data.daysSinceJoining, "days logged"],
    data.fact,
    ...(costliest.length && costliest.length < 4 ? [[costliest.map(d => d.slice(0, 3)).join(", "), costliest.length > 1 ? "costliest days" : "costliest day"]] : []),
  ];
  const has = (name) => data.extras.includes(name);
  const names = ["year", has("months") && "months", "streak", "circles", has("usual") && "usual", has("habits") && "habits", has("favourite") && "favourite", has("orders") && "orders", has("rides") && "rides", costliest.length && costliest.length < 4 && "weekday", "poster"].filter(Boolean);
  const story = names.map(name => ({ name, ...scenes[name]() }));
  $(".wr-bars").innerHTML = story.map(() => "<i></i>").join("");
  const bars = [...root.querySelectorAll(".wr-bars i")];

  // ── Playing ───────────────────────────────────────────────────────────────
  let index = -1, scene = null, elapsed = 0, last = 0, paused = false, repaint = false, picture = null;

  const aim = () => {
    words.querySelectorAll(".fit").forEach(el => { // shrink one-line titles that are too wide
      el.style.fontSize = ""; el.style.animation = "none";
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (el.scrollWidth > el.clientWidth) el.style.fontSize = `${((size * el.clientWidth) / el.scrollWidth) * 0.98}px`;
      void el.offsetWidth; // restart the entrance animation at the new size
      el.style.animation = "";
    });
    measure();
    const mid = $(".mid");
    if (mid) mid.style.top = `${middle()}px`;
    scene.lay?.();
    dots.forEach(d => {
      d.from = d.now ? { ...d.now } : { x: d.u * w, y: -40 - d.v * h * 0.6, r: 2, a: 0, c: rgb(INK) };
      const to = scene.at(d);
      d.to = { a: 1, length: 0, ...to, r: Math.max(0, to.r), c: rgb(to.c) };
      d.delay = index === 0 ? d.z * 0.5 + (d.i / total) * 0.5 : d.z * 0.45;
    });
  };

  const countUp = (el) => {
    const goal = Number(el.dataset.n), start = performance.now();
    const tick = () => {
      if (stopped || !el.isConnected) return;
      const t = clamp(0, (performance.now() - start - 250) / 1100, 1);
      el.textContent = Math.round(goal * (1 - Math.pow(1 - t, 4)));
      if (t < 1) requestAnimationFrame(tick);
    };
    if (!still) tick();
  };

  const go = (next) => {
    next = clamp(0, next, story.length - 1);
    if (next === index) return;
    index = next; scene = story[index]; elapsed = 0;
    setPaused(false);
    root.style.background = scene.bg; root.style.color = scene.fg; root.dataset.scene = scene.name;
    words.innerHTML = ["top", "mid", "bot"].map(k => (scene[k] ? `<div class="${k}">${scene[k]}</div>` : "")).join("");
    bars.forEach((b, i) => b.style.setProperty("--p", i < index ? 1 : 0));
    aim();
    words.querySelectorAll("[data-n]").forEach(countUp);
    // Read out once, with the final numbers: the visible ones are still counting up
    spoken.textContent = ["top", "mid"].map(k => scene[k] || "").concat(scene.ms ? scene.bot || "" : "").join(" ").replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
    if (scene.name === "poster") {
      // Made ahead of the tap: Safari only opens the share sheet straight from a tap
      picture = null;
      drawPicture().then(file => { picture = file; }, () => {});
      $(".share").onclick = share;
      $(".again").onclick = () => { dots.forEach(d => { d.now = null; }); index = -1; go(0); };
    }
  };

  const draw = (now) => {
    if (stopped) return;
    frame = requestAnimationFrame(draw);
    const dt = Math.min(50, now - last);
    last = now;
    if (paused && !repaint) return;
    repaint = false;
    if (!paused) elapsed += dt;
    const s = elapsed / 1000;
    cx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    cx.clearRect(0, 0, w, h);
    for (const d of dots) {
      const t = still ? 1 : ease((s - d.delay) / 1.15), a = d.from, b = d.to;
      const goalX = b.speed ? (((d.u + s * (still ? 0 : b.speed)) % 1.3) - 0.15) * w : b.x;
      const arc = Math.sin(t * Math.PI) * (d.u - 0.5) * 70;
      const q = d.now = { x: a.x + (goalX - a.x) * t + arc, y: a.y + (b.y - a.y) * t - arc * 0.4, r: a.r + (b.r - a.r) * t, a: a.a + (b.a - a.a) * t, c: a.c.map((v, i) => v + (b.c[i] - v) * t) };
      if (q.a < 0.01) continue;
      cx.globalAlpha = q.a; cx.fillStyle = `rgb(${q.c.map(Math.round)})`;
      const tail = b.length && t > 0.6 ? b.length * (t - 0.6) * 2.5 : 0;
      if (tail) { cx.fillRect(q.x - tail, q.y - q.r, tail, q.r * 2); cx.beginPath(); cx.arc(q.x - tail, q.y, q.r, 0, 7); cx.fill(); }
      cx.beginPath(); cx.arc(q.x, q.y, q.r, 0, 7); cx.fill();
    }
    if (scene.paint) { const alpha = still ? 1 : clamp(0, s - 0.9, 1); cx.globalAlpha = alpha; scene.paint(alpha); }
    bars[index].style.setProperty("--p", scene.ms ? Math.min(1, elapsed / scene.ms) : 1);
    if (scene.ms && elapsed > scene.ms && !still) go(index + 1);
  };

  const resize = () => {
    const r = root.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1);
    if (!r.width || !r.height) return;
    w = Math.round(r.width); h = Math.round(r.height);
    canvas.width = w * k; canvas.height = h * k;
    repaint = true; // resizing clears the canvas, even while paused
    if (index >= 0) aim();
  };

  // ── Sharing ───────────────────────────────────────────────────────────────
  // The poster redrawn at 1080x1920. Nothing leaves the phone until the person shares it.
  const drawPicture = async () => {
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1920;
    const x = c.getContext("2d");
    x.fillStyle = INK; x.fillRect(0, 0, 1080, 1920);
    const gap = Math.min((23 * 13) / mostInDay, 40);
    dots.forEach(d => {
      const angle = ((d.day - 1) / 365) * Math.PI * 2 - Math.PI / 2, r = 205 + d.nthOfDay * gap;
      x.fillStyle = look[d.circle].color;
      x.beginPath(); x.arc(540 + Math.cos(angle) * r, 690 + Math.sin(angle) * r, 7.3 * Math.min(1.7, Math.sqrt(big)), 0, 7); x.fill();
    });
    x.fillStyle = CREAM;
    const text = (t, left, y, font, align = "left") => { x.font = `${font} ${FONT}`; x.textAlign = align; x.fillText(t, left, y); };
    text(data.name, 80, 130, "600 44px"); text("2026", 1000, 130, "600 44px", "right");
    x.font = `900 230px ${FONT}`;
    text(data.title, 76, 1390, `900 ${Math.min(230, (230 * 920) / x.measureText(data.title).width)}px`);
    text(data.why, 80, 1456, "500 34px");
    facts.forEach(([value, label], i) => {
      const left = 80 + (i % 2) * 480, y = 1580 + Math.floor(i / 2) * 150;
      text(value, left, y, "800 76px"); text(label, left, y + 44, "500 34px");
    });
    x.globalAlpha = 0.7; text("expenses.gurjarbooks.com", 1000, 1850, "500 30px", "right");
    const blob = await new Promise(done => c.toBlob(done, "image/png"));
    if (!blob) throw new Error("no picture");
    return new File([blob], "my-2026.png", { type: "image/png" });
  };
  const share = async () => {
    const button = $(".share");
    try {
      const file = picture || await drawPicture();
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      button.textContent = "Saved";
    } catch (e) {
      if (e?.name !== "AbortError") button.textContent = "Try again"; // AbortError: they closed the share sheet
    }
  };

  // ── Controls ──────────────────────────────────────────────────────────────
  const tap = $(".wr-tap"), pause = $(".wr-pause");
  let pressedAt = 0, heldFrom = false;
  const setPaused = (v) => { paused = v; root.classList.toggle("is-paused", v); pause.setAttribute("aria-label", v ? "Play" : "Pause"); };
  tap.onpointerdown = () => { pressedAt = performance.now(); heldFrom = paused; setPaused(true); };
  tap.onpointerup = (e) => { setPaused(false); if (!heldFrom && performance.now() - pressedAt < 260) go(index + (e.offsetX < w * 0.3 ? -1 : 1)); };
  tap.onpointercancel = () => setPaused(heldFrom);
  tap.onclick = (e) => { if (e.detail === 0) go(index + 1); }; // keyboard and screen readers
  pause.onclick = () => setPaused(!paused);
  const onKey = (e) => {
    if (e.key === "Escape") onClose();
    if (e.key === "ArrowRight") go(index + 1);
    if (e.key === "ArrowLeft") go(index - 1);
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", resize);

  // Start once the font is in, or after 2.5s without it on a bad connection
  const fonts = Promise.all([document.fonts.load("900 100px Archivo"), document.fonts.load("600 13px Archivo")]);
  Promise.race([fonts, new Promise(done => setTimeout(done, 2500))]).catch(() => {}).then(() => {
    if (stopped) return;
    try { resize(); last = performance.now(); go(0); frame = requestAnimationFrame(draw); } catch (e) { console.error("[wrapped]", e); onClose(); }
  });

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", resize);
  };
}
