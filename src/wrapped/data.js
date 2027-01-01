// Turns one person's own 2026 expenses into the facts their Wrapped story shows.
// Runs entirely in the browser on rows the person can already read. It never needs
// anyone else's data: the "of all 8 people" lines rest on fixed 2026 cut-offs, which were
// checked once against the eight accounts that had 30 or more expenses that year.
// No rupee amounts leave this file; amounts are only used to find the costliest weekday.

export const WRAPPED_YEAR = 2026;
export const WRAPPED_MIN = 30;
const MAX_SCENES = 8;
const MAX_CIRCLES = 7;

const RIDE = /rapido|roppen|uber|\bola\b|\bcab\b|\bauto\b|\btaxi\b|\bbike\b/;
const NOT_RIDE = /auto.?(debit|pay)/;
const BUS = /brts|g ?s ?r ?t ?c|state road|\bbus\b/;
const ORDER = /zomato|swiggy|eternal|blinkit|zepto|instamart/;
const FOOD_LABEL = /food|dinner|lunch|coffee|nasht|ખાવાનું/i;
const TRAVEL_LABEL = /travel|transport|commute|પરિવહન/i;
const SAVINGS_LABEL = /saving|invest|\bsip\b|gold|બચત|बचत/i;
// Folded into "Other": a story people show around is no place for these.
const PRIVATE_LABEL = /medic|health|hospital|\brent\b|\bemi\b|\bloan\b/i;
const OTHER_LABEL = /^(others?|misc.*|અન્ય)$/i;
// Notes that name an app or a bank message rather than a place.
const NOT_A_PLACE = /zomato|swiggy|eternal|blinkit|zepto|instamart|amazon|flipkart|upi ?lite|vyapar|recharge|sms expense|^(na|paytm|bharatpe|dinner|lunch|breakfast|food|snacks?|coffee|tea|milk|petrol)$/;
const METROS = [["Delhi", /delhi metro/], ["Ahmedabad", /gujarat metro/], ["Lucknow", /lucknow metro/]];

const noteOf = (e) => (e.note || "").toLowerCase().replace(/\s+/g, " ").trim();
const cleanLabel = (s) => (s || "").replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").trim().slice(0, 20);
const spoken = (label) => {
  if (/પરિવહન/.test(label)) return "getting around";
  if (/ખાવાનું/.test(label)) return "eating";
  return label.toLowerCase().replace(/\s*[/&]\s*/g, " or ");
};
const headlineOf = (label) => { const s = spoken(label).replace(/ or /g, " and "); return s.charAt(0).toUpperCase() + s.slice(1); };
const dayOfYear = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5) + 1;
const countBy = (list, key) => list.reduce((m, x) => m.set(key(x), (m.get(key(x)) || 0) + 1), new Map());

// Banks mask the same payee in different ways: "q286903021@ybl" and "*3021@ybl" are one place.
const placeKey = (note) => {
  const upi = note.match(/([a-z0-9]{4})@([a-z]+)/);
  if (upi) return `${upi[1]}@${upi[2]}`;
  return note.replace(/\band\b/g, "").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 10);
};

// The place visited most within a set of dots, or null.
function topPlace(dots) {
  const groups = new Map();
  dots.forEach(d => {
    if (!d.note || NOT_A_PLACE.test(d.note)) return;
    const key = placeKey(d.note);
    if (key) groups.set(key, [...(groups.get(key) || []), d]);
  });
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  return best ? { dots: best, days: new Set(best.map(d => d.day)).size } : null;
}

// A near-daily stop at one place, around the same time of day.
function findUsual(dots, foodIds) {
  const place = topPlace(dots.filter(d => foodIds.has(d.categoryId)));
  if (!place || place.days < 15) return null;
  const visits = place.dots;
  const [hour, inHour] = [...countBy(visits, d => Math.floor(d.minute / 60))].sort((a, b) => b[1] - a[1])[0];
  if (inHour < visits.length * 0.6) return null;
  const minutes = visits.map(d => d.minute).sort((a, b) => a - b);
  const typical = Math.round(minutes[Math.floor(minutes.length / 2)] / 30) * 30;
  // Payee names rarely say what was bought. If the person wrote "nariyal" on several other
  // expenses of exactly this price, that is what this stop is.
  const price = visits[0].amount;
  const samePrice = visits.filter(d => d.amount === price).length >= visits.length * 0.9;
  const nariyal = samePrice && dots.filter(d => /nariyal/.test(d.note) && d.amount === price).length >= 4;
  return {
    dots: visits, hour, inHour, typical, nariyal,
    from: Math.floor(minutes[0] / 60),
    to: Math.ceil((minutes[minutes.length - 1] + 1) / 60),
  };
}

// Everyday words people type into notes, counted.
function findHabits(dots, { skipNariyal }) {
  const has = (re) => dots.some(d => re.test(d.note));
  const juice = has(/sugar ?cane/);
  const club = has(/misfits/);
  const rules = [
    ["Dinner and lunch", /\b(dinner|lunch)\b/],
    ["Laundry", /laundry/],
    ["Ironing", /\biron(ing)?\b|^press$/],
    ["Coffee", /coffee|blue tokai/],
    club ? ["Misfits and games", /misfits|badminton|pickleball|board games|untangled/] : ["Pickleball", /pickleball/],
    ["Box cricket", /cricket/],
    [juice ? "Ice cream and juice" : "Ice cream", /ice ?cream|kulfi|softy|faluda|sugar ?cane/],
    ["Popcorn", /popcorn/],
    ["Haircuts", /haircut|saloon/],
    ["Movies", /movie/],
    ...(skipNariyal ? [] : [["Nariyal", /nariyal/]]),
  ];
  const taken = new Set();
  const rows = rules.map(([label, re]) => {
    const list = dots.filter(d => !taken.has(d) && !d.ride && !d.bus && re.test(d.note));
    list.forEach(d => taken.add(d));
    return { label, dots: list };
  }).filter(r => r.dots.length >= 3).sort((a, b) => b.dots.length - a.dots.length).slice(0, 7);
  const total = rows.reduce((s, r) => s + r.dots.length, 0);
  return rows.length >= 4 && total >= 25 ? rows : null;
}

// How many weeks each weekday (Mon-Sun) was the costliest day of, since joining.
function costliestDays(dots, joinedDay, savingsId) {
  const weeks = new Map();
  dots.forEach(d => {
    if (d.day < joinedDay || d.categoryId === savingsId) return;
    const week = Math.floor((d.day + 2) / 7); // 1 January 2026 was a Thursday
    if (!weeks.has(week)) weeks.set(week, Array(7).fill(null));
    weeks.get(week)[d.weekday] = (weeks.get(week)[d.weekday] || 0) + d.amount;
  });
  const counts = Array(7).fill(0);
  let total = 0;
  weeks.forEach(days => {
    const spent = days.filter(x => x !== null);
    if (spent.length < 2) return; // nothing to compare in a one-day week
    total++;
    const top = Math.max(...spent);
    days.forEach((x, i) => { if (x === top) counts[i]++; });
  });
  return { counts, total };
}

// The title on the final poster. First match wins. Cut-offs are fixed: 2026 is over.
function pickTitle({ rides, buses, orders, circles, weekdays, joinedDay, meals }) {
  const top = Math.max(...weekdays.counts);
  const only = (i) => weekdays.counts[i] === top && weekdays.counts.filter(c => c === top).length === 1;
  const coffee = circles.find(c => /coffee/i.test(c.label));
  const dinner = circles.find(c => /dinner/i.test(c.label));
  if (rides >= 60) return { title: "In Transit", why: "The most cab, auto and bike rides of all 8 people." };
  if (orders >= 45) return { title: "At the Door", why: "The most online orders of all 8 people.", fact: [orders, "online orders"] };
  if (buses >= 25) return { title: "Window Seat", why: "The most bus rides of all 8 people.", fact: [buses, "bus rides"] };
  if (coffee) return { title: "Coffee First", why: "The only one of 8 with coffee in the name of a category.", fact: [coffee.count, `times for ${spoken(coffee.label)}`] };
  if (dinner) return { title: "Dinner Plans", why: "The only one of 8 with a category just for dinner and lunch.", fact: meals ? [meals, "dinners and lunches"] : undefined };
  if (weekdays.total && only(5)) return { title: "Made for Saturday", why: "Saturday was your costliest day more weeks than any other." };
  if (weekdays.total && only(0)) return { title: "Big Monday", why: "Monday was your costliest day more weeks than any other." };
  if (joinedDay >= 140) return { title: "New Arrival", why: "The last of the 8 to join." };
  return { title: "On the Record", why: "You wrote the year down." };
}

// exps: app-shaped expenses. cats: the person's own categories ({ id, label }).
// Returns null when there is too little to tell a story with.
export function buildWrapped({ exps, cats, fullName, joinedAt }) {
  const rows = exps
    .map(e => ({ e, at: new Date(e.date) }))
    .filter(({ at }) => at.getFullYear() === WRAPPED_YEAR)
    .sort((a, b) => a.at - b.at || (a.e.id < b.e.id ? -1 : 1));
  if (rows.length < WRAPPED_MIN) return null;

  const labels = new Map(cats.map(c => [c.id, cleanLabel(c.label)]));
  const dots = rows.map(({ e, at }) => {
    const note = noteOf(e);
    const bus = BUS.test(note);
    const ride = !bus && RIDE.test(note) && !NOT_RIDE.test(note);
    return {
      day: dayOfYear(at), month: at.getMonth(), weekday: (at.getDay() + 6) % 7,
      minute: at.getHours() * 60 + at.getMinutes(),
      categoryId: e.tripId ? "trip" : e.category, amount: Number(e.amount) || 0, note,
      bus, ride, order: !bus && !ride && ORDER.test(note),
    };
  });

  // Category circles: the biggest few, everything else together as "Other"
  const counts = countBy(dots, d => d.categoryId);
  const circles = [...counts].map(([id, count]) => ({ id, count, label: id === "trip" ? "Trips and plans" : labels.get(id) || "" }))
    .filter(c => c.label && c.count > 2 && !PRIVATE_LABEL.test(c.label) && !OTHER_LABEL.test(c.label) && c.id !== "uncategorized")
    .sort((a, b) => b.count - a.count).slice(0, MAX_CIRCLES);
  const shown = new Set(circles.map(c => c.id));
  dots.forEach(d => { d.circle = shown.has(d.categoryId) ? d.categoryId : "other"; });
  const otherCount = dots.filter(d => d.circle === "other").length;

  const joined = joinedAt ? new Date(joinedAt) : null;
  const joinedDay = joined && joined.getFullYear() === WRAPPED_YEAR ? dayOfYear(joined) : 1;
  const savingsId = SAVINGS_LABEL.test(labels.get("investment") || "savings") ? "investment" : null;
  const weekdays = costliestDays(dots, joinedDay, savingsId);

  const days = [...new Set(dots.map(d => d.day))];
  let streak = { length: 0, from: 0 };
  days.reduce((start, day, i) => {
    const from = i && day === days[i - 1] + 1 ? start : day;
    if (day - from + 1 > streak.length) streak = { length: day - from + 1, from };
    return from;
  }, days[0]);

  const foodIds = new Set([...labels].filter(([, l]) => FOOD_LABEL.test(l)).map(([id]) => id));
  const travelIds = new Set([...labels].filter(([, l]) => TRAVEL_LABEL.test(l)).map(([id]) => id));
  const rideDots = dots.filter(d => d.ride);
  const busDots = dots.filter(d => d.bus);
  const orders = dots.filter(d => d.order);
  const usual = findUsual(dots, foodIds);
  const habits = findHabits(dots.filter(d => !travelIds.has(d.categoryId)), { skipNariyal: !!usual?.nariyal });

  // Rides: one or the other leads, so a few buses don't muddy a year of cabs
  let rides = null;
  if (rideDots.length >= 12 && rideDots.length > busDots.length) {
    const cities = METROS.filter(([, re]) => dots.some(d => re.test(d.note))).map(([c]) => c);
    const also = [busDots.length >= 3 ? `${busDots.length} bus rides` : "", cities.length > 1 ? `metros in ${cities.slice(0, -1).join(", ")} and ${cities.at(-1)}` : ""].filter(Boolean);
    rides = { dots: rideDots, text: "rides in cabs, autos and on bikes.", foot: also.length ? `Also this year: ${also.join(", and ")}.` : "One line is one ride." };
  } else if (busDots.length >= 12) {
    rides = { dots: [...busDots, ...rideDots].sort((a, b) => a.day - b.day), byBus: true, text: rideDots.length ? "rides by bus, auto and cab." : "rides by bus.", foot: rideDots.length ? `The ${busDots.length} in yellow were buses.` : "One line is one ride." };
  }

  const foodCircle = circles.find(c => foodIds.has(c.id) && c.count >= 20);
  const favourite = foodCircle ? { dots: dots.filter(d => d.categoryId === foodCircle.id), text: `times for ${spoken(foodCircle.label)}.` } : null;
  if (favourite) {
    const place = topPlace(favourite.dots);
    favourite.place = place && place.dots.length >= 5 && place.days >= 4 ? place.dots.length : 0;
  }

  // Five scenes everyone gets, plus the strongest of these until the story is full
  const extras = [["usual", usual], ["habits", habits], ["rides", rides], ["orders", orders.length >= 12], ["months", true], ["favourite", favourite]]
    .filter(([, has]) => has).slice(0, MAX_SCENES - 5).map(([name]) => name);

  const named = circles.filter(c => c.id !== "trip");
  const [first, second] = named;
  let headline = "A bit of everything.";
  let subline = `${dots.length} expenses, sorted your way.`;
  if (first) {
    const close = second && second.count >= first.count * 0.75;
    headline = close ? `${headlineOf(first.label)} and ${spoken(second.label)}.` : `${headlineOf(first.label)} led the way.`;
    subline = `${first.count + (close ? second.count : 0)} of your ${dots.length} expenses.`;
    if (!close && Math.max(otherCount, counts.get("trip") || 0) > first.count) headline = `${headlineOf(first.label)}, again and again.`;
  }

  const meals = habits?.find(h => h.label === "Dinner and lunch")?.dots.length;
  const poster = pickTitle({ rides: rideDots.length, buses: busDots.length, orders: orders.length, circles, weekdays, joinedDay, meals });
  const fact = usual ? [usual.dots.length, usual.nariyal ? "nariyal stops" : "visits to my usual spot"]
    : poster.fact || (foodCircle ? [foodCircle.count, `times for ${spoken(foodCircle.label)}`] : first ? [first.count, `times for ${spoken(first.label)}`] : [days.length, "days logged"]);

  const firstName = (fullName || "").trim().split(/\s+/)[0] || "";
  return {
    name: firstName && firstName === firstName.toUpperCase() ? firstName.charAt(0) + firstName.slice(1).toLowerCase() : firstName,
    dots, circles, otherCount, streak, joinedDay, daysSinceJoining: days.filter(d => d >= joinedDay).length || days.length, // all backdated: count them anyway
    weekdays, usual, habits, rides, orders, favourite, extras, headline, subline,
    title: poster.title, why: poster.why, fact,
  };
}
