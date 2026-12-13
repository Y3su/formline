export const SPORTS = [
  { id: 'basketball', name: 'Basketball', short: 'Basketball', icon: 'basketball' },
  { id: 'tennis', name: 'Tennis', short: 'Tennis', icon: 'tennis' },
  { id: 'nfl', name: 'American football', short: 'NFL', icon: 'football' },
  { id: 'soccer', name: 'Football (soccer)', short: 'Football', icon: 'soccer' }
];

export const PROFILES = {
  NBA: { sport: 'basketball', label: 'NBA', base: 114, pace: 99, minutes: 48, home: 2.4, marginSd: 13.5, totalSd: 18, k: 18, eloScale: 24 },
  ATP: { sport: 'tennis', label: 'ATP singles', serve: 0.638, k: 25, bestOf: 3 },
  WTA: { sport: 'tennis', label: 'WTA singles', serve: 0.572, k: 25, bestOf: 3 },
  NFL: { sport: 'nfl', label: 'NFL', base: 22, home: 1.6, marginSd: 13.2, totalSd: 13.6, k: 23, eloScale: 25 },
  EPL: { sport: 'soccer', label: 'Premier League', base: 1.45, home: 0.20, k: 20 },
  WC: { sport: 'soccer', label: 'FIFA World Cup', base: 1.32, home: 0.20, k: 25 }
};

export const STAT_LABELS = {
  points: 'Points', rebounds: 'Rebounds', assists: 'Assists',
  passing: 'Pass yards', rushing: 'Rush yards', receiving: 'Rec yards'
};

export const STATUS = {
  out: 'Out', suspended: 'Suspended', doubtful: 'Doubtful', questionable: 'Questionable',
  probable: 'Probable', limited: 'Limited', in: 'Available', starter: 'Starting', bench: 'Bench'
};
export const PLAY_CHANCE = {
  out: 0, suspended: 0, doubtful: 0.25, questionable: 0.5,
  probable: 0.85, limited: 0.85, in: 1, starter: 1, bench: 1
};
