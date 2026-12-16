import { KM_PER_LIGHT_YEAR } from './format.js';

/** Kilometres travelled per weighted token. */
export const KM_PER_TOKEN = 1;

export interface Milestone {
  id: string;
  /** Reads naturally after "past" and "Next:". */
  name: string;
  km: number;
  /** Shown when the milestone is passed. */
  fact?: string;
  /** Where the fact comes from (a URL). */
  source?: string;
}

/**
 * Distances are "distance travelled" equivalents, not a literal route. Planets
 * use their closest distance to Earth (NASA planetary fact sheets); Pluto uses
 * its average distance from the Sun, which keeps it after the Kuiper Belt's
 * inner edge. Facts were checked against the cited sources on 16 Dec 2026.
 */
export const MILESTONES: readonly Milestone[] = [
  {
    id: 'karman-line',
    name: "the Kármán line",
    km: 100,
    fact: "The Kármán line, 100 km up, is the international standard for where space begins. The US Air Force awarded X-15 pilots astronaut wings from 80 km (50 miles).",
    source: 'https://www.nasa.gov/history/95-years-ago-first-human-rocket-powered-aircraft-flight/',
  },
  {
    id: 'iss',
    name: "the International Space Station",
    km: 400,
    fact: "The International Space Station orbits Earth once every 90 minutes, so its crew see 16 sunrises and sunsets every day.",
    source: 'https://science.nasa.gov/earth/earth-observatory/sunset-from-the-international-space-station-44267/',
  },
  {
    id: 'gps',
    name: "GPS satellites",
    km: 20_200,
    fact: "Relativity makes GPS satellite clocks run 38 microseconds a day faster than clocks on the ground, so engineers have to correct for it.",
    source: 'https://www.nist.gov/atomic-clocks/a-powerful-tool-for-science/putting-einstein-test',
  },
  {
    id: 'geostationary',
    name: "geostationary orbit",
    km: 35_786,
    fact: "One orbit takes 23 hours 56 minutes, matching Earth's spin, so the satellite seems to hang still in the sky. Arthur C. Clarke popularised the idea in 1945.",
    source: 'https://science.nasa.gov/learn/basics-of-space-flight/chapter5-1/',
  },
  {
    id: 'moon',
    name: "the Moon",
    km: 384_400,
    fact: "The Moon is drifting away from Earth by about 3.8 cm a year, measured by bouncing laser pulses off reflectors left by Apollo astronauts.",
    source: 'https://www.jpl.nasa.gov/news/apollo-11-experiment-continues-to-return-valuable-data/',
  },
  {
    id: 'jwst',
    name: "the James Webb Space Telescope",
    km: 1_500_000,
    fact: "Webb's sunshield is about the size of a tennis court, and the telescope works at under 50 kelvin, colder than −223 °C.",
    source: 'https://science.nasa.gov/mission/webb/faqs-full/',
  },
  {
    id: 'venus',
    name: "Venus at its closest",
    km: 38_200_000,
    fact: "A day on Venus lasts 243 Earth days, longer than its year of 225 Earth days.",
    source: 'https://science.nasa.gov/venus/venus-facts/',
  },
  {
    id: 'mars-closest',
    name: "Mars at its closest",
    km: 54_600_000,
    fact: "Olympus Mons on Mars is 21.9 km tall, about two and a half times the height of Mount Everest.",
    source: 'https://science.nasa.gov/photojournal/pj-olympus-mons-26/',
  },
  {
    id: 'mercury',
    name: "Mercury at its closest",
    km: 77_300_000,
    fact: "On average over time, Mercury is the closest planet to Earth, and to every other planet too. Venus is only nearest when it is at its closest approach.",
    source: 'https://physicstoday.aip.org/opinion/venus-is-not-earths-closest-neighbor',
  },
  {
    id: 'one-au',
    name: "the Sun's distance (1 AU)",
    km: 149_600_000,
    fact: "Sunlight takes about 8 minutes and 20 seconds to travel from the Sun to Earth.",
    source: 'https://science.nasa.gov/mission/voyager/voyager-1/voyager-1-what-is-a-light-day/',
  },
  {
    id: 'asteroid-belt',
    name: "the asteroid belt",
    km: 180_000_000,
    fact: "Asteroids in the main belt are so far apart that accidental impacts are exceedingly unlikely, so spacecraft can cross it without dodging rocks.",
    source: 'https://www.jpl.nasa.gov/blog/2009/11/november-2009',
  },
  {
    id: 'ceres',
    name: "Ceres",
    km: 250_000_000,
    fact: "Ceres is the largest object in the asteroid belt: a dwarf planet holding between a quarter and a third of the belt's total mass.",
    source: 'https://science.nasa.gov/dwarf-planets/ceres/facts/',
  },
  {
    id: 'mars-farthest',
    name: "Mars at its farthest",
    km: 401_400_000,
    fact: "Mars can be 401 million km from Earth, about seven times farther than the 54.6 million km of its closest approach.",
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html',
  },
  {
    id: 'jupiter',
    name: "Jupiter",
    km: 588_500_000,
    fact: "Jupiter is more than twice as massive as all the other planets combined.",
    source: 'https://science.nasa.gov/jupiter/',
  },
  {
    id: 'saturn',
    name: "Saturn",
    km: 1_205_500_000,
    fact: "Saturn's rings reach up to 282,000 km from the planet, yet the main rings are typically only about 10 metres thick.",
    source: 'https://science.nasa.gov/saturn/facts/',
  },
  {
    id: 'uranus',
    name: "Uranus",
    km: 2_580_600_000,
    fact: "Uranus is tilted about 98 degrees, so it orbits on its side. The Sun shines over each pole for about a quarter of its 84-year year, roughly 21 years.",
    source: 'https://science.nasa.gov/helio-and-you-seasons-on-earth-mars-and-beyond/',
  },
  {
    id: 'neptune',
    name: "Neptune",
    km: 4_319_000_000,
    fact: "Neptune was found in 1846 by mathematical prediction before anyone saw it. In 2011 it completed its first 165-year orbit since its discovery.",
    source: 'https://science.nasa.gov/neptune/facts/',
  },
  {
    id: 'kuiper-belt',
    name: "the Kuiper Belt",
    km: 4_500_000_000,
    fact: "The Kuiper Belt is a doughnut-shaped zone of icy bodies beyond Neptune, home to the dwarf planets Pluto, Eris, Haumea and Makemake.",
    source: 'https://science.nasa.gov/solar-system/kuiper-belt/facts/',
  },
  {
    id: 'pluto',
    name: "Pluto",
    km: 5_900_000_000,
    fact: "New Horizons took more than nine years to reach Pluto, flying past the dwarf planet on 14 July 2015.",
    source: 'https://science.nasa.gov/mission/new-horizons/',
  },
  {
    id: 'arrokoth',
    name: "Arrokoth",
    km: 6_500_000_000,
    fact: "Arrokoth, a two-lobed “snowman” in the Kuiper Belt, is the most distant object ever explored by a spacecraft. New Horizons flew past it on 1 January 2019.",
    source: 'https://science.nasa.gov/solar-system/kuiper-belt/arrokoth-2014-mu69/facts/',
  },
  {
    id: 'termination-shock',
    name: "the termination shock",
    km: 14_000_000_000,
    fact: "At the termination shock the solar wind slows abruptly. Voyager 1 crossed it in December 2004, 94 times farther from the Sun than Earth is.",
    source: 'https://science.nasa.gov/mission/voyager/interstellar-mission/',
  },
  {
    id: 'heliopause',
    name: "the heliopause",
    km: 18_250_000_000,
    fact: "On 25 August 2012 Voyager 1 became the first human-made object to enter interstellar space, about 122 times farther from the Sun than Earth.",
    source: 'https://science.nasa.gov/mission/voyager/interstellar-mission/',
  },
  {
    id: 'light-day',
    name: "one light-day",
    km: 25_900_000_000,
    fact: "Voyager 1, launched in 1977, reached one light-day from Earth on 18 November 2026. Radio signals now take 24 hours to reach it and 24 hours to come back.",
    source: 'https://www.nasa.gov/news-release/nasas-voyager-1-makes-history-reaching-one-light-day-from-earth/',
  },
  {
    id: 'oort-cloud',
    name: "the Oort Cloud",
    km: 300_000_000_000,
    fact: "No one has ever imaged the Oort Cloud directly. It is a theorised shell of icy bodies, thought to be where long-period comets come from.",
    source: 'https://science.nasa.gov/solar-system/oort-cloud/facts/',
  },
  {
    id: 'light-year',
    name: "one light-year",
    km: KM_PER_LIGHT_YEAR,
    fact: "A light-year is the distance light travels in a year, so the nearest star after the Sun is seen as it was 4.3 years ago.",
    source: 'https://spaceplace.nasa.gov/light-year/en/',
  },
  {
    id: 'proxima',
    name: "Proxima Centauri",
    km: 40_200_000_000_000,
    fact: "Proxima Centauri is the nearest star to the Sun. At Voyager 1's speed it would take over 73,000 years to get there.",
    source: 'https://imagine.gsfc.nasa.gov/features/cosmic/nearest_star_info.html',
  },
];

/** Out of reach in practice: shown with how long they would take at the player's pace. */
export const HORIZONS: readonly Milestone[] = [
  {
    id: 'sirius',
    name: "Sirius",
    km: 8.6 * KM_PER_LIGHT_YEAR,
    fact: "Sirius is the brightest star in the night sky, partly because it is one of our closest neighbours, just 8.6 light-years away.",
    source: 'https://nightsky.jpl.nasa.gov/news/428/',
  },
  {
    id: 'galactic-centre',
    name: "the centre of the Milky Way",
    km: 26_000 * KM_PER_LIGHT_YEAR,
    fact: "At the heart of our Milky Way, 26,000 light-years away, lies a black hole with about 4 million times the mass of the Sun.",
    source: 'https://www.nasa.gov/image-article/supermassive-black-hole-sagittarius/',
  },
  {
    id: 'andromeda',
    name: "the Andromeda Galaxy",
    km: 2.5e6 * KM_PER_LIGHT_YEAR,
    fact: "The Andromeda Galaxy is 2.5 million light-years away, yet you can see it with your own eyes from a dark site. The light you see left it 2.5 million years ago.",
    source: 'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/',
  },
  {
    id: 'observable-universe',
    name: "the edge of the observable universe",
    km: 46.5e9 * KM_PER_LIGHT_YEAR,
    fact: "The observable universe is about 92 billion light-years across, and the whole universe may be even bigger.",
    source: 'https://www.nasa.gov/science-research/astrophysics/how-big-is-space-we-asked-a-nasa-expert-episode-61/',
  },
];

export const MOON_KM = 384_400;

/** Below this, distances are described as multiples of the Moon distance. */
const VENUS_KM = MILESTONES.find((m) => m.id === 'venus')?.km ?? 38_200_000;

export interface Position {
  passed: Milestone | null;
  next: Milestone | null;
}

export function positionAt(km: number): Position {
  let passed: Milestone | null = null;
  for (const milestone of MILESTONES) {
    if (km >= milestone.km) passed = milestone;
    else return { passed, next: milestone };
  }
  return { passed, next: null };
}

/** A short phrase that puts a distance in context. */
export function describeDistance(km: number): string {
  if (km <= 0) return 'still on the launch pad';
  if (km < MOON_KM) {
    const percent = (km / MOON_KM) * 100;
    return `${percent < 1 ? '<1' : Math.floor(percent)}% of the way to the Moon`;
  }
  if (km < VENUS_KM) {
    const times = km / MOON_KM;
    // Truncated, so it never claims more than was travelled.
    const shown = times < 10 ? (Math.floor(times * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.floor(times));
    return `${shown}× the distance to the Moon`;
  }
  const { passed } = positionAt(km);
  return passed ? `past ${passed.name}` : 'still on the launch pad';
}
