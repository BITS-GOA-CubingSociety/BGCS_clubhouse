const events = [
  {
    id: "example-cube-lab",
    title: "Cube Lab: First Solve",
    description: "Bring a scrambled cube and leave with a complete solve. We’ll work through the beginner method in small groups.",
    startsAt: "2026-12-05T17:30:00+05:30",
    location: "D Block common room",
    audience: "campus",
    kind: "workshop",
    capacity: 24,
  },
  {
    id: "example-friday-frenzy",
    title: "Friday Night Frenzy",
    description: "Five solves, head-to-head rounds, and a relay to close. Bring your main or try somebody else’s.",
    startsAt: "2026-12-11T19:00:00+05:30",
    location: "Student Activity Centre",
    audience: "campus",
    kind: "meetup",
    capacity: 32,
  },
  {
    id: "example-coast-open",
    title: "Coastline Cube Meet",
    description: "Meet cubers from around Goa for casual timed rounds and puzzle swaps. First-time competitors are welcome.",
    startsAt: "2026-12-19T11:00:00+05:30",
    location: "South Goa · location TBD",
    audience: "open",
    kind: "competition",
    capacity: 48,
  },
  {
    id: "example-last-layer",
    title: "Last Layer Clinic",
    description: "Work on recognizing OLL and PLL cases and compare finger tricks with other cubers.",
    startsAt: "2027-01-09T17:30:00+05:30",
    location: "Online",
    audience: "open",
    kind: "workshop",
    capacity: null,
  },
];

const players = [
  { id: "example-tideturn", name: "TideTurn", rating: 1536 },
  { id: "example-cornercut", name: "CornerCut", rating: 1428 },
  { id: "example-mangoslice", name: "MangoSlice", rating: 1325 },
  { id: "example-lastlayer", name: "LastLayer", rating: 1180 },
];

const records = [
  { id: "example-record-3", name: "TideTurn", category: "3x3", time: 8.42 },
  { id: "example-record-3b", name: "CornerCut", category: "3x3", time: 9.31 },
  { id: "example-record-2", name: "CornerCut", category: "2x2", time: 2.11 },
  { id: "example-record-4", name: "MangoSlice", category: "4x4", time: 33.73 },
  { id: "example-record-pyra", name: "LastLayer", category: "Pyraminx", time: 3.19 },
  { id: "example-record-oh", name: "TideTurn", category: "3x3 OH", time: 14.07 },
];

const algorithms = [
  {
    id: "starter-right-trigger",
    title: "Right trigger",
    category: "Beginner",
    sequence: "R U R' U'",
    description: "A four-move sequence worth getting comfortable with. Try to turn U and U′ with an index flick.",
  },
  {
    id: "starter-sune",
    title: "Sune",
    category: "OLL",
    sequence: "R U R' U R U2 R'",
    description: "Orient the last-layer corners when the last-layer edges already face up. Look for the single oriented corner.",
  },
  {
    id: "starter-t-perm",
    title: "T permutation",
    category: "PLL",
    sequence: "R U R' U' R' F R2 U' R' U' R U R' F'",
    description: "Swaps two adjacent last-layer corners and two opposite last-layer edges. Practice the R2 into U′ transition.",
  },
  {
    id: "starter-f2l-pair",
    title: "Front-right pair insert",
    category: "F2L",
    sequence: "U R U' R'",
    description: "A short front-right slot insert for a connected corner and edge in the matching position.",
  },
];

export const exampleEvents = events.map((event) => ({ ...event, example: true }));
export const examplePlayers = players.map((player) => ({ ...player, example: true }));
export const exampleRecords = records.map((record) => ({
  ...record,
  date: "2026-11-20T12:00:00Z",
  description: "Illustrative solve",
  videoUrl: null,
  example: true,
}));
export const starterAlgorithms = algorithms.map((algorithm) => ({
  ...algorithm,
  author: "BGCS starter library",
  example: true,
}));
