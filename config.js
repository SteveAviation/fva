// Rank ladder, licences, points and fleet. The server reads this same file to work out points and validate PIREPs.
window.FVA = {
  points: { // Aurora Points are earned in Career mode only; bonus = flat on-time filing bonus
    haul: [
      { name: 'Short', max: 2, ap: 300, bonus: 0 },
      { name: 'Medium', max: 6, ap: 900, bonus: 50 },
      { name: 'Long', max: 15, ap: 1700, bonus: 100 },
      { name: 'Ultra-long', max: Infinity, ap: 2500, bonus: 150 }
    ],
    spotlight: [] // sectors that pay 2×, written like 'EFHK-KJFK'; comes from the database later
  },
  fleet: ['Embraer E190', 'Airbus A319', 'Airbus A320', 'Airbus A320neo', 'Airbus A321', 'Airbus A321neo', 'Dash 8-Q400', 'Airbus A330', 'Airbus A350', 'Boeing 737', 'Boeing 787', 'Boeing 777', 'Boeing 747', 'Airbus A380'],
  ranks: [
    { name: 'Aurora', hours: 0, blurb: 'Welcome aboard. Your career begins here.', perks: ['E190 · A319 · A320 · A321 · Dash 8-Q400', 'Casual Mode'] },
    { name: 'Polaris', hours: 75, blurb: 'Finding your bearings on the northern routes.', perks: ['Boeing 737 family'] },
    { name: 'Elysian', hours: 150, blurb: 'Widebody command and the start of Career Mode.', perks: ['A330 · A350', 'Career Mode unlocked'] },
    { name: 'Solstice', hours: 300, blurb: 'A seasoned hand across the long-haul network.', perks: ['Boeing 787 Dreamliner family', 'Boeing 777 family'] },
    { name: 'Zenith', hours: 600, blurb: 'The peak of the core ladder.', perks: ['Boeing 747 family · A380', 'Cargo — apply'] },
    { name: 'Astralis', hours: 1000, blurb: 'Master of the full fleet.', perks: ['All aircraft'] },
    { name: 'Celestia', hours: 2000, exclusive: true, blurb: 'An elite aviator. Special Operations clearance granted.', perks: ['Callsign range 86–100', 'Special Ops access', 'Celestia Discord badge'] },
    { name: 'Sovereign', hours: 3500, exclusive: true, mult: 1.2, blurb: 'Sovereign of the skies.', perks: ['Callsign range 66–85', '1.2× AP multiplier', 'oneworld Discover', 'Sovereign Discord badge'] },
    { name: 'Luminary', hours: 5000, exclusive: true, mult: 1.5, blurb: 'A living legend of Finnair Virtual.', perks: ['Callsign range 45–65', '1.5× AP multiplier', 'Luminary Discord badge'] }
  ],
  licences: [
    { name: 'Private Pilot License', ap: 2000, note: 'Max flight time ≤2h' },
    { name: 'Commercial Pilot License', ap: 20000, note: 'Max flight time ≤6h' },
    { name: 'Command License', ap: 80000, note: 'Max flight time ≤99h' }
  ],
  tiers: [
    { name: 'Classic', ap: 0, color: '#b0b0b0' },
    { name: 'Signature', ap: 2500, color: '#8a2fb4' },
    { name: 'Imperial', ap: 50000, color: '#0b1a52' },
    { name: 'Prestige', ap: 150000, color: '#1d1073' },
    { name: 'Centurion', ap: 500000, color: '#000000' }
  ]
};
