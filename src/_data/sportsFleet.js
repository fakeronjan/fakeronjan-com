// Cross-site "fleet nav" grouping - mirrors the DILLON reference's own fleet-nav
// banner exactly (same groups, order, and league labels), so this becomes the
// shared reference pattern every migrated sport page reuses going forward.
// hidden: true keeps a league out of the navbar (its page stays live at its URL).
// CARMELO / ICHIRO / FORSBERG are hidden outside their big international
// tournaments (2026-10-04); The Challenge (LAVIN) is hidden from 2026-12-10.
// Delete the flag to bring one back. A category with every league hidden drops out.
module.exports = [
  {
    category: "Basketball",
    emoji: "🏀",
    leagues: [
      { slug: "nba", label: "NBA" },
      { slug: "wnba", label: "WNBA" },
      { slug: "ncaam", label: "NCAAM" },
      { slug: "ncaaw", label: "NCAAW" },
      { slug: "intlbasketball", label: "Men Intl", hidden: true },
    ],
  },
  {
    category: "Football",
    emoji: "🏈",
    leagues: [
      { slug: "nfl", label: "NFL" },
      { slug: "ncaafb", label: "College" },
    ],
  },
  {
    category: "Soccer",
    emoji: "⚽",
    leagues: [
      { slug: "eurosoccer", label: "Euro" },
      { slug: "mls", label: "MLS" },
      { slug: "intlsoccer", label: "Men Intl" },
    ],
  },
  {
    category: "Baseball",
    emoji: "⚾",
    leagues: [
      { slug: "mlb", label: "MLB" },
      { slug: "intlbaseball", label: "Men Intl", hidden: true },
    ],
  },
  {
    category: "Hockey",
    emoji: "🏒",
    leagues: [
      { slug: "nhl", label: "NHL" },
      { slug: "intlhockey", label: "Men Intl", hidden: true },
    ],
  },
  {
    category: "Tennis",
    emoji: "🎾",
    leagues: [{ slug: "tennis", label: "Slam Chase" }],
  },
  {
    category: "Reality TV",
    emoji: "📺",
    leagues: [{ slug: "thechallenge", label: "The Challenge", hidden: true }],
  },
];
