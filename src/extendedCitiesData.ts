import type { StrategicCity } from './citiesData';

interface CompactRegionCity {
  id: string;
  name: string;
  country: string;
  code: string;
  lat: number;
  lng: number;
  pop: string;
  gdp: string;
  defense: 'Fortified' | 'Active' | 'Defended';
  state?: string;
  desc?: string;
}

function toStrategicCity(entry: CompactRegionCity): StrategicCity {
  const cc = entry.code.toLowerCase();
  return {
    id: entry.id,
    name: entry.state ? `${entry.name} (${entry.state})` : entry.name,
    country: entry.country,
    countryCode: entry.code.toUpperCase(),
    flagUrl: `https://flagcdn.com/w80/${cc}.png`,
    lat: entry.lat,
    lng: entry.lng,
    population: entry.pop,
    economicOutput: entry.gdp,
    militaryReadiness:
      entry.defense === 'Fortified'
        ? 'DEFCON 2'
        : entry.defense === 'Defended'
        ? 'Regional Alert'
        : 'National Guard Ready',
    defenseStatus: entry.defense,
    description:
      entry.desc ||
      (entry.state
        ? `Strategic state seat & urban hub of ${entry.state}, ${entry.country}.`
        : `Major regional administrative and economic center in ${entry.country}.`),
  };
}

// Complete list of all 50 United States (capital / primary strategic metro per state)
// Note: New York City, Washington D.C., Los Angeles, Chicago already exist in base STRATEGIC_CITIES;
// we include all 50 states cleanly (skipping duplicate coords via merge in citiesData.ts if needed).
const US_50_STATES: CompactRegionCity[] = [
  { id: 'us-al', name: 'Montgomery', state: 'Alabama', country: 'United States', code: 'US', lat: 32.3792, lng: -86.3077, pop: '200,000', gdp: '$28 Billion', defense: 'Active' },
  { id: 'us-ak', name: 'Juneau', state: 'Alaska', country: 'United States', code: 'US', lat: 58.3019, lng: -134.4197, pop: '32,000', gdp: '$58 Billion', defense: 'Defended', desc: 'Pacific Arctic strategic outpost and state capital of Alaska.' },
  { id: 'us-ak-anc', name: 'Anchorage', state: 'Alaska', country: 'United States', code: 'US', lat: 61.2181, lng: -149.9003, pop: '291,000', gdp: '$44 Billion', defense: 'Fortified', desc: 'Major Arctic air defense nexus (JBER) and trans-Pacific cargo hub.' },
  { id: 'us-az', name: 'Phoenix', state: 'Arizona', country: 'United States', code: 'US', lat: 33.4484, lng: -112.074, pop: '1.6 Million', gdp: '$360 Billion', defense: 'Defended' },
  { id: 'us-ar', name: 'Little Rock', state: 'Arkansas', country: 'United States', code: 'US', lat: 34.7465, lng: -92.2896, pop: '202,000', gdp: '$54 Billion', defense: 'Active' },
  { id: 'us-ca', name: 'Sacramento', state: 'California', country: 'United States', code: 'US', lat: 38.5816, lng: -121.4944, pop: '525,000', gdp: '$165 Billion', defense: 'Defended', desc: 'State capital of California and Northern Valley logistics center.' },
  { id: 'us-ca-sf', name: 'San Francisco', state: 'California', country: 'United States', code: 'US', lat: 37.7749, lng: -122.4194, pop: '870,000', gdp: '$660 Billion', defense: 'Fortified', desc: 'Global technology and Silicon Valley cyber defense hub.' },
  { id: 'us-co', name: 'Denver', state: 'Colorado', country: 'United States', code: 'US', lat: 39.7392, lng: -104.9903, pop: '715,000', gdp: '$265 Billion', defense: 'Fortified', desc: 'Rocky Mountain aerospace, NORAD corridor, and state capital.' },
  { id: 'us-ct', name: 'Hartford', state: 'Connecticut', country: 'United States', code: 'US', lat: 41.7658, lng: -72.6734, pop: '121,000', gdp: '$105 Billion', defense: 'Active' },
  { id: 'us-de', name: 'Dover', state: 'Delaware', country: 'United States', code: 'US', lat: 39.1582, lng: -75.5244, pop: '39,000', gdp: '$24 Billion', defense: 'Defended' },
  { id: 'us-fl', name: 'Tallahassee', state: 'Florida', country: 'United States', code: 'US', lat: 30.4383, lng: -84.2807, pop: '197,000', gdp: '$25 Billion', defense: 'Active' },
  { id: 'us-fl-mia', name: 'Miami', state: 'Florida', country: 'United States', code: 'US', lat: 25.7617, lng: -80.1918, pop: '449,000', gdp: '$420 Billion', defense: 'Fortified', desc: 'Atlantic maritime gateway and SOUTHCOM command corridor.' },
  { id: 'us-ga', name: 'Atlanta', state: 'Georgia', country: 'United States', code: 'US', lat: 33.749, lng: -84.388, pop: '498,000', gdp: '$495 Billion', defense: 'Defended' },
  { id: 'us-hi', name: 'Honolulu', state: 'Hawaii', country: 'United States', code: 'US', lat: 21.3069, lng: -157.8583, pop: '350,000', gdp: '$72 Billion', defense: 'Fortified', desc: 'INDOPACOM Pacific Fleet command bastion at Pearl Harbor.' },
  { id: 'us-id', name: 'Boise', state: 'Idaho', country: 'United States', code: 'US', lat: 43.615, lng: -116.2023, pop: '235,000', gdp: '$48 Billion', defense: 'Active' },
  { id: 'us-il', name: 'Springfield', state: 'Illinois', country: 'United States', code: 'US', lat: 39.7817, lng: -89.6501, pop: '114,000', gdp: '$22 Billion', defense: 'Active' },
  { id: 'us-in', name: 'Indianapolis', state: 'Indiana', country: 'United States', code: 'US', lat: 39.7684, lng: -86.1581, pop: '887,000', gdp: '$162 Billion', defense: 'Active' },
  { id: 'us-ia', name: 'Des Moines', state: 'Iowa', country: 'United States', code: 'US', lat: 41.5868, lng: -93.625, pop: '214,000', gdp: '$58 Billion', defense: 'Active' },
  { id: 'us-ks', name: 'Topeka', state: 'Kansas', country: 'United States', code: 'US', lat: 39.0473, lng: -95.6752, pop: '126,000', gdp: '$19 Billion', defense: 'Active' },
  { id: 'us-ky', name: 'Frankfort', state: 'Kentucky', country: 'United States', code: 'US', lat: 38.2009, lng: -84.8733, pop: '28,000', gdp: '$12 Billion', defense: 'Active' },
  { id: 'us-ky-lou', name: 'Louisville', state: 'Kentucky', country: 'United States', code: 'US', lat: 38.2527, lng: -85.7585, pop: '633,000', gdp: '$88 Billion', defense: 'Defended' },
  { id: 'us-la', name: 'Baton Rouge', state: 'Louisiana', country: 'United States', code: 'US', lat: 30.4515, lng: -91.1871, pop: '227,000', gdp: '$62 Billion', defense: 'Active' },
  { id: 'us-la-nola', name: 'New Orleans', state: 'Louisiana', country: 'United States', code: 'US', lat: 29.9511, lng: -90.0715, pop: '383,000', gdp: '$92 Billion', defense: 'Defended' },
  { id: 'us-me', name: 'Augusta', state: 'Maine', country: 'United States', code: 'US', lat: 44.3106, lng: -69.7795, pop: '19,000', gdp: '$9 Billion', defense: 'Active' },
  { id: 'us-md', name: 'Annapolis', state: 'Maryland', country: 'United States', code: 'US', lat: 38.9784, lng: -76.4922, pop: '40,000', gdp: '$32 Billion', defense: 'Defended' },
  { id: 'us-md-bal', name: 'Baltimore', state: 'Maryland', country: 'United States', code: 'US', lat: 39.2904, lng: -76.6122, pop: '585,000', gdp: '$225 Billion', defense: 'Defended' },
  { id: 'us-ma', name: 'Boston', state: 'Massachusetts', country: 'United States', code: 'US', lat: 42.3601, lng: -71.0589, pop: '675,000', gdp: '$530 Billion', defense: 'Fortified' },
  { id: 'us-mi', name: 'Lansing', state: 'Michigan', country: 'United States', code: 'US', lat: 42.7325, lng: -84.5555, pop: '112,000', gdp: '$32 Billion', defense: 'Active' },
  { id: 'us-mi-det', name: 'Detroit', state: 'Michigan', country: 'United States', code: 'US', lat: 42.3314, lng: -83.0458, pop: '639,000', gdp: '$280 Billion', defense: 'Defended', desc: 'Historic heavy industrial arsenal and automotive steel hub.' },
  { id: 'us-mn', name: 'Saint Paul', state: 'Minnesota', country: 'United States', code: 'US', lat: 44.9537, lng: -93.09, pop: '311,000', gdp: '$295 Billion', defense: 'Active' },
  { id: 'us-ms', name: 'Jackson', state: 'Mississippi', country: 'United States', code: 'US', lat: 32.2988, lng: -90.1848, pop: '153,000', gdp: '$32 Billion', defense: 'Active' },
  { id: 'us-mo', name: 'Jefferson City', state: 'Missouri', country: 'United States', code: 'US', lat: 38.5767, lng: -92.1735, pop: '43,000', gdp: '$12 Billion', defense: 'Active' },
  { id: 'us-mo-stl', name: 'St. Louis', state: 'Missouri', country: 'United States', code: 'US', lat: 38.627, lng: -90.1994, pop: '301,000', gdp: '$195 Billion', defense: 'Defended' },
  { id: 'us-mt', name: 'Helena', state: 'Montana', country: 'United States', code: 'US', lat: 46.5891, lng: -112.0391, pop: '33,000', gdp: '$14 Billion', defense: 'Active' },
  { id: 'us-ne', name: 'Lincoln', state: 'Nebraska', country: 'United States', code: 'US', lat: 40.8136, lng: -96.7026, pop: '291,000', gdp: '$31 Billion', defense: 'Active' },
  { id: 'us-ne-oma', name: 'Omaha', state: 'Nebraska', country: 'United States', code: 'US', lat: 41.2565, lng: -95.9345, pop: '486,000', gdp: '$79 Billion', defense: 'Fortified', desc: 'USSTRATCOM nuclear deterrence headquarters at Offutt.' },
  { id: 'us-nv', name: 'Carson City', state: 'Nevada', country: 'United States', code: 'US', lat: 39.1638, lng: -119.7674, pop: '58,000', gdp: '$11 Billion', defense: 'Active' },
  { id: 'us-nv-las', name: 'Las Vegas', state: 'Nevada', country: 'United States', code: 'US', lat: 36.1699, lng: -115.1398, pop: '646,000', gdp: '$142 Billion', defense: 'Defended', desc: 'Adjacent to Nellis AFB and Nevada Test & Training Range.' },
  { id: 'us-nh', name: 'Concord', state: 'New Hampshire', country: 'United States', code: 'US', lat: 43.2081, lng: -71.5376, pop: '44,000', gdp: '$18 Billion', defense: 'Active' },
  { id: 'us-nj', name: 'Trenton', state: 'New Jersey', country: 'United States', code: 'US', lat: 40.2206, lng: -74.7597, pop: '90,000', gdp: '$44 Billion', defense: 'Defended' },
  { id: 'us-nm', name: 'Santa Fe', state: 'New Mexico', country: 'United States', code: 'US', lat: 35.687, lng: -105.9378, pop: '88,000', gdp: '$21 Billion', defense: 'Active' },
  { id: 'us-nm-abq', name: 'Albuquerque', state: 'New Mexico', country: 'United States', code: 'US', lat: 35.0844, lng: -106.6504, pop: '564,000', gdp: '$55 Billion', defense: 'Defended' },
  { id: 'us-ny-alb', name: 'Albany', state: 'New York', country: 'United States', code: 'US', lat: 42.6526, lng: -73.7562, pop: '99,000', gdp: '$66 Billion', defense: 'Active' },
  { id: 'us-nc', name: 'Raleigh', state: 'North Carolina', country: 'United States', code: 'US', lat: 35.7796, lng: -78.6382, pop: '474,000', gdp: '$112 Billion', defense: 'Active' },
  { id: 'us-nc-clt', name: 'Charlotte', state: 'North Carolina', country: 'United States', code: 'US', lat: 35.2271, lng: -80.8431, pop: '897,000', gdp: '$192 Billion', defense: 'Defended' },
  { id: 'us-nd', name: 'Bismarck', state: 'North Dakota', country: 'United States', code: 'US', lat: 46.8083, lng: -100.7837, pop: '74,000', gdp: '$16 Billion', defense: 'Defended' },
  { id: 'us-oh', name: 'Columbus', state: 'Ohio', country: 'United States', code: 'US', lat: 39.9612, lng: -82.9988, pop: '905,000', gdp: '$148 Billion', defense: 'Defended' },
  { id: 'us-oh-cle', name: 'Cleveland', state: 'Ohio', country: 'United States', code: 'US', lat: 41.4993, lng: -81.6944, pop: '372,000', gdp: '$145 Billion', defense: 'Active' },
  { id: 'us-ok', name: 'Oklahoma City', state: 'Oklahoma', country: 'United States', code: 'US', lat: 35.4676, lng: -97.5164, pop: '681,000', gdp: '$92 Billion', defense: 'Active' },
  { id: 'us-or', name: 'Salem', state: 'Oregon', country: 'United States', code: 'US', lat: 44.9429, lng: -123.0351, pop: '175,000', gdp: '$27 Billion', defense: 'Active' },
  { id: 'us-or-pdx', name: 'Portland', state: 'Oregon', country: 'United States', code: 'US', lat: 45.5152, lng: -122.6784, pop: '652,000', gdp: '$190 Billion', defense: 'Defended' },
  { id: 'us-pa', name: 'Harrisburg', state: 'Pennsylvania', country: 'United States', code: 'US', lat: 40.2732, lng: -76.8867, pop: '50,000', gdp: '$42 Billion', defense: 'Active' },
  { id: 'us-pa-phl', name: 'Philadelphia', state: 'Pennsylvania', country: 'United States', code: 'US', lat: 39.9526, lng: -75.1652, pop: '1.6 Million', gdp: '$490 Billion', defense: 'Fortified' },
  { id: 'us-pa-pit', name: 'Pittsburgh', state: 'Pennsylvania', country: 'United States', code: 'US', lat: 40.4406, lng: -79.9959, pop: '302,000', gdp: '$172 Billion', defense: 'Defended', desc: 'Historic steel manufacturing capital of the United States.' },
  { id: 'us-ri', name: 'Providence', state: 'Rhode Island', country: 'United States', code: 'US', lat: 41.824, lng: -71.4128, pop: '190,000', gdp: '$58 Billion', defense: 'Active' },
  { id: 'us-sc', name: 'Columbia', state: 'South Carolina', country: 'United States', code: 'US', lat: 34.0007, lng: -81.0348, pop: '137,000', gdp: '$48 Billion', defense: 'Active' },
  { id: 'us-sd', name: 'Pierre', state: 'South Dakota', country: 'United States', code: 'US', lat: 44.3683, lng: -100.351, pop: '14,000', gdp: '$9 Billion', defense: 'Active' },
  { id: 'us-tn', name: 'Nashville', state: 'Tennessee', country: 'United States', code: 'US', lat: 36.1627, lng: -86.7816, pop: '689,000', gdp: '$162 Billion', defense: 'Active' },
  { id: 'us-tx', name: 'Austin', state: 'Texas', country: 'United States', code: 'US', lat: 30.2672, lng: -97.7431, pop: '965,000', gdp: '$220 Billion', defense: 'Defended', desc: 'State capital of Texas and high-tech defense innovation corridor.' },
  { id: 'us-tx-hou', name: 'Houston', state: 'Texas', country: 'United States', code: 'US', lat: 29.7604, lng: -95.3698, pop: '2.3 Million', gdp: '$590 Billion', defense: 'Fortified', desc: 'Energy capital, petrochemical refining nexus, and Gulf Coast port.' },
  { id: 'us-tx-dal', name: 'Dallas', state: 'Texas', country: 'United States', code: 'US', lat: 32.7767, lng: -96.797, pop: '1.3 Million', gdp: '$620 Billion', defense: 'Fortified', desc: 'Defense aerospace manufacturing and financial logistics center.' },
  { id: 'us-ut', name: 'Salt Lake City', state: 'Utah', country: 'United States', code: 'US', lat: 40.7608, lng: -111.891, pop: '200,000', gdp: '$112 Billion', defense: 'Active' },
  { id: 'us-vt', name: 'Montpelier', state: 'Vermont', country: 'United States', code: 'US', lat: 44.2601, lng: -72.5754, pop: '8,000', gdp: '$6 Billion', defense: 'Active' },
  { id: 'us-va', name: 'Richmond', state: 'Virginia', country: 'United States', code: 'US', lat: 37.5407, lng: -77.436, pop: '226,000', gdp: '$98 Billion', defense: 'Defended' },
  { id: 'us-va-nor', name: 'Norfolk', state: 'Virginia', country: 'United States', code: 'US', lat: 36.8508, lng: -76.2859, pop: '238,000', gdp: '$115 Billion', defense: 'Fortified', desc: 'Largest naval station on Earth — US Atlantic Fleet headquarters.' },
  { id: 'us-wa', name: 'Olympia', state: 'Washington', country: 'United States', code: 'US', lat: 47.0379, lng: -122.9007, pop: '55,000', gdp: '$19 Billion', defense: 'Active' },
  { id: 'us-wa-sea', name: 'Seattle', state: 'Washington', country: 'United States', code: 'US', lat: 47.6062, lng: -122.3321, pop: '749,000', gdp: '$420 Billion', defense: 'Fortified', desc: 'Pacific Northwest aerospace, cloud, and naval shipyard center.' },
  { id: 'us-wv', name: 'Charleston', state: 'West Virginia', country: 'United States', code: 'US', lat: 38.3498, lng: -81.6326, pop: '47,000', gdp: '$22 Billion', defense: 'Active' },
  { id: 'us-wi', name: 'Madison', state: 'Wisconsin', country: 'United States', code: 'US', lat: 43.0731, lng: -89.4012, pop: '269,000', gdp: '$64 Billion', defense: 'Active' },
  { id: 'us-wi-mil', name: 'Milwaukee', state: 'Wisconsin', country: 'United States', code: 'US', lat: 43.0389, lng: -87.9065, pop: '577,000', gdp: '$112 Billion', defense: 'Active' },
  { id: 'us-wy', name: 'Cheyenne', state: 'Wyoming', country: 'United States', code: 'US', lat: 41.14, lng: -104.8202, pop: '65,000', gdp: '$16 Billion', defense: 'Defended', desc: 'State capital and strategic ICBM missile wing sector.' },
];

// Expanded major real cities & states/provinces across other world nations
const WORLD_MAJOR_REGIONS: CompactRegionCity[] = [
  // Canada
  { id: 'ca-bc', name: 'Vancouver', state: 'British Columbia', country: 'Canada', code: 'CA', lat: 49.2827, lng: -123.1207, pop: '662,000', gdp: '$165 Billion', defense: 'Defended' },
  { id: 'ca-qc', name: 'Montreal', state: 'Quebec', country: 'Canada', code: 'CA', lat: 45.5017, lng: -73.5673, pop: '1.8 Million', gdp: '$210 Billion', defense: 'Defended' },
  { id: 'ca-ab', name: 'Calgary', state: 'Alberta', country: 'Canada', code: 'CA', lat: 51.0447, lng: -114.0719, pop: '1.3 Million', gdp: '$135 Billion', defense: 'Active' },
  { id: 'ca-ab-edm', name: 'Edmonton', state: 'Alberta', country: 'Canada', code: 'CA', lat: 53.5461, lng: -113.4938, pop: '1.0 Million', gdp: '$95 Billion', defense: 'Active' },
  { id: 'ca-mb', name: 'Winnipeg', state: 'Manitoba', country: 'Canada', code: 'CA', lat: 49.8951, lng: -97.1384, pop: '749,000', gdp: '$48 Billion', defense: 'Active' },
  { id: 'ca-ns', name: 'Halifax', state: 'Nova Scotia', country: 'Canada', code: 'CA', lat: 44.6488, lng: -63.5752, pop: '439,000', gdp: '$32 Billion', defense: 'Fortified' },

  // United Kingdom
  { id: 'gb-sc', name: 'Edinburgh', state: 'Scotland', country: 'United Kingdom', code: 'GB', lat: 55.9533, lng: -3.1883, pop: '540,000', gdp: '$52 Billion', defense: 'Defended' },
  { id: 'gb-sc-gla', name: 'Glasgow', state: 'Scotland', country: 'United Kingdom', code: 'GB', lat: 55.8642, lng: -4.2518, pop: '635,000', gdp: '$64 Billion', defense: 'Active' },
  { id: 'gb-bm', name: 'Birmingham', state: 'West Midlands', country: 'United Kingdom', code: 'GB', lat: 52.4862, lng: -1.8904, pop: '1.1 Million', gdp: '$125 Billion', defense: 'Active' },
  { id: 'gb-wa', name: 'Cardiff', state: 'Wales', country: 'United Kingdom', code: 'GB', lat: 51.4816, lng: -3.1791, pop: '362,000', gdp: '$28 Billion', defense: 'Active' },
  { id: 'gb-ni', name: 'Belfast', state: 'Northern Ireland', country: 'United Kingdom', code: 'GB', lat: 54.5973, lng: -5.9301, pop: '345,000', gdp: '$30 Billion', defense: 'Active' },

  // Russia
  { id: 'ru-nov', name: 'Novosibirsk', state: 'Siberia', country: 'Russia', code: 'RU', lat: 55.0084, lng: 82.9357, pop: '1.6 Million', gdp: '$72 Billion', defense: 'Defended' },
  { id: 'ru-yek', name: 'Yekaterinburg', state: 'Ural', country: 'Russia', code: 'RU', lat: 56.8389, lng: 60.6057, pop: '1.5 Million', gdp: '$88 Billion', defense: 'Fortified' },
  { id: 'ru-kaz', name: 'Kazan', state: 'Tatarstan', country: 'Russia', code: 'RU', lat: 55.8304, lng: 49.0661, pop: '1.3 Million', gdp: '$68 Billion', defense: 'Defended' },
  { id: 'ru-vla', name: 'Vladivostok', state: 'Primorsky', country: 'Russia', code: 'RU', lat: 43.1155, lng: 131.8855, pop: '605,000', gdp: '$42 Billion', defense: 'Fortified' },
  { id: 'ru-ros', name: 'Rostov-on-Don', state: 'Southern', country: 'Russia', code: 'RU', lat: 47.2357, lng: 39.7015, pop: '1.1 Million', gdp: '$48 Billion', defense: 'Fortified' },
  { id: 'ru-sam', name: 'Samara', state: 'Volga', country: 'Russia', code: 'RU', lat: 53.1959, lng: 50.1002, pop: '1.1 Million', gdp: '$52 Billion', defense: 'Defended' },
  { id: 'ru-mur', name: 'Murmansk', state: 'Arctic', country: 'Russia', code: 'RU', lat: 68.9585, lng: 33.0827, pop: '270,000', gdp: '$22 Billion', defense: 'Fortified' },

  // China
  { id: 'cn-gd', name: 'Guangzhou', state: 'Guangdong', country: 'China', code: 'CN', lat: 23.1291, lng: 113.2644, pop: '18.7 Million', gdp: '$450 Billion', defense: 'Fortified' },
  { id: 'cn-sz', name: 'Shenzhen', state: 'Guangdong', country: 'China', code: 'CN', lat: 22.5431, lng: 114.0579, pop: '17.6 Million', gdp: '$520 Billion', defense: 'Fortified' },
  { id: 'cn-sc', name: 'Chengdu', state: 'Sichuan', country: 'China', code: 'CN', lat: 30.5728, lng: 104.0668, pop: '21.0 Million', gdp: '$330 Billion', defense: 'Defended' },
  { id: 'cn-hb', name: 'Wuhan', state: 'Hubei', country: 'China', code: 'CN', lat: 30.5928, lng: 114.3055, pop: '13.6 Million', gdp: '$295 Billion', defense: 'Defended' },
  { id: 'cn-cq', name: 'Chongqing', state: 'Municipality', country: 'China', code: 'CN', lat: 29.4316, lng: 106.9123, pop: '32.0 Million', gdp: '$430 Billion', defense: 'Defended' },
  { id: 'cn-sn', name: "Xi'an", state: 'Shaanxi', country: 'China', code: 'CN', lat: 34.3416, lng: 108.9398, pop: '13.0 Million', gdp: '$190 Billion', defense: 'Defended' },
  { id: 'cn-ln', name: 'Shenyang', state: 'Liaoning', country: 'China', code: 'CN', lat: 41.8057, lng: 123.4315, pop: '9.1 Million', gdp: '$130 Billion', defense: 'Fortified' },
  { id: 'cn-tj', name: 'Tianjin', state: 'Municipality', country: 'China', code: 'CN', lat: 39.3434, lng: 117.3616, pop: '13.9 Million', gdp: '$265 Billion', defense: 'Fortified' },
  { id: 'cn-xj', name: 'Urumqi', state: 'Xinjiang', country: 'China', code: 'CN', lat: 43.8256, lng: 87.6168, pop: '4.1 Million', gdp: '$72 Billion', defense: 'Defended' },

  // India
  { id: 'in-ka', name: 'Bengaluru', state: 'Karnataka', country: 'India', code: 'IN', lat: 12.9716, lng: 77.5946, pop: '13.2 Million', gdp: '$220 Billion', defense: 'Defended' },
  { id: 'in-tn', name: 'Chennai', state: 'Tamil Nadu', country: 'India', code: 'IN', lat: 13.0827, lng: 80.2707, pop: '11.5 Million', gdp: '$185 Billion', defense: 'Defended' },
  { id: 'in-wb', name: 'Kolkata', state: 'West Bengal', country: 'India', code: 'IN', lat: 22.5726, lng: 88.3639, pop: '15.1 Million', gdp: '$165 Billion', defense: 'Active' },
  { id: 'in-ts', name: 'Hyderabad', state: 'Telangana', country: 'India', code: 'IN', lat: 17.385, lng: 78.4867, pop: '10.5 Million', gdp: '$155 Billion', defense: 'Defended' },
  { id: 'in-gj', name: 'Ahmedabad', state: 'Gujarat', country: 'India', code: 'IN', lat: 23.0225, lng: 72.5714, pop: '8.4 Million', gdp: '$120 Billion', defense: 'Active' },
  { id: 'in-rj', name: 'Jaipur', state: 'Rajasthan', country: 'India', code: 'IN', lat: 26.9124, lng: 75.7873, pop: '4.1 Million', gdp: '$55 Billion', defense: 'Active' },

  // Germany
  { id: 'de-hh', name: 'Hamburg', state: 'Hamburg', country: 'Germany', code: 'DE', lat: 53.5511, lng: 9.9937, pop: '1.9 Million', gdp: '$165 Billion', defense: 'Defended' },
  { id: 'de-he', name: 'Frankfurt', state: 'Hesse', country: 'Germany', code: 'DE', lat: 50.1109, lng: 8.6821, pop: '765,000', gdp: '$145 Billion', defense: 'Defended' },
  { id: 'de-nw', name: 'Cologne', state: 'NRW', country: 'Germany', code: 'DE', lat: 50.9375, lng: 6.9603, pop: '1.1 Million', gdp: '$112 Billion', defense: 'Active' },
  { id: 'de-bw', name: 'Stuttgart', state: 'Baden-Württemberg', country: 'Germany', code: 'DE', lat: 48.7758, lng: 9.1829, pop: '635,000', gdp: '$138 Billion', defense: 'Active' },

  // France
  { id: 'fr-ly', name: 'Lyon', state: 'Auvergne-Rhône-Alpes', country: 'France', code: 'FR', lat: 45.764, lng: 4.8357, pop: '522,000', gdp: '$118 Billion', defense: 'Active' },
  { id: 'fr-tl', name: 'Toulouse', state: 'Occitanie', country: 'France', code: 'FR', lat: 43.6047, lng: 1.4442, pop: '498,000', gdp: '$86 Billion', defense: 'Defended' },
  { id: 'fr-bd', name: 'Bordeaux', state: 'Nouvelle-Aquitaine', country: 'France', code: 'FR', lat: 44.8378, lng: -0.5792, pop: '260,000', gdp: '$62 Billion', defense: 'Active' },
  { id: 'fr-nc', name: 'Nice', state: "Côte d'Azur", country: 'France', code: 'FR', lat: 43.7102, lng: 7.262, pop: '342,000', gdp: '$54 Billion', defense: 'Active' },

  // Brazil
  { id: 'br-rj', name: 'Rio de Janeiro', state: 'RJ', country: 'Brazil', code: 'BR', lat: -22.9068, lng: -43.1729, pop: '6.7 Million', gdp: '$210 Billion', defense: 'Fortified' },
  { id: 'br-bh', name: 'Belo Horizonte', state: 'MG', country: 'Brazil', code: 'BR', lat: -19.9167, lng: -43.9345, pop: '2.5 Million', gdp: '$95 Billion', defense: 'Active' },
  { id: 'br-sa', name: 'Salvador', state: 'BA', country: 'Brazil', code: 'BR', lat: -12.9777, lng: -38.5016, pop: '2.9 Million', gdp: '$62 Billion', defense: 'Active' },
  { id: 'br-mn', name: 'Manaus', state: 'AM', country: 'Brazil', code: 'BR', lat: -3.119, lng: -60.0217, pop: '2.2 Million', gdp: '$58 Billion', defense: 'Defended' },
  { id: 'br-pa', name: 'Porto Alegre', state: 'RS', country: 'Brazil', code: 'BR', lat: -30.0346, lng: -51.2177, pop: '1.5 Million', gdp: '$64 Billion', defense: 'Active' },

  // Nigeria
  { id: 'ng-kn', name: 'Kano', state: 'Kano State', country: 'Nigeria', code: 'NG', lat: 12.0022, lng: 8.592, pop: '4.3 Million', gdp: '$42 Billion', defense: 'Active' },
  { id: 'ng-ph', name: 'Port Harcourt', state: 'Rivers', country: 'Nigeria', code: 'NG', lat: 4.8156, lng: 7.0498, pop: '3.2 Million', gdp: '$56 Billion', defense: 'Defended' },
  { id: 'ng-ib', name: 'Ibadan', state: 'Oyo', country: 'Nigeria', code: 'NG', lat: 7.3775, lng: 3.947, pop: '3.6 Million', gdp: '$38 Billion', defense: 'Active' },
  { id: 'ng-en', name: 'Enugu', state: 'Enugu', country: 'Nigeria', code: 'NG', lat: 6.4584, lng: 7.5464, pop: '1.2 Million', gdp: '$22 Billion', defense: 'Active' },
  { id: 'ng-kd', name: 'Kaduna', state: 'Kaduna', country: 'Nigeria', code: 'NG', lat: 10.5105, lng: 7.4165, pop: '1.8 Million', gdp: '$26 Billion', defense: 'Defended' },

  // Australia
  { id: 'au-vi', name: 'Melbourne', state: 'Victoria', country: 'Australia', code: 'AU', lat: -37.8136, lng: 144.9631, pop: '5.1 Million', gdp: '$310 Billion', defense: 'Defended' },
  { id: 'au-ql', name: 'Brisbane', state: 'Queensland', country: 'Australia', code: 'AU', lat: -27.4705, lng: 153.026, pop: '2.6 Million', gdp: '$152 Billion', defense: 'Active' },
  { id: 'au-wa', name: 'Perth', state: 'Western Australia', country: 'Australia', code: 'AU', lat: -31.9505, lng: 115.8605, pop: '2.1 Million', gdp: '$160 Billion', defense: 'Defended' },
  { id: 'au-nt', name: 'Darwin', state: 'Northern Territory', country: 'Australia', code: 'AU', lat: -12.4634, lng: 130.8456, pop: '148,000', gdp: '$22 Billion', defense: 'Fortified' },

  // Japan
  { id: 'jp-ng', name: 'Nagoya', state: 'Aichi', country: 'Japan', code: 'JP', lat: 35.1815, lng: 136.9066, pop: '2.3 Million', gdp: '$380 Billion', defense: 'Defended' },
  { id: 'jp-fk', name: 'Fukuoka', state: 'Fukuoka', country: 'Japan', code: 'JP', lat: 33.5902, lng: 130.4017, pop: '1.6 Million', gdp: '$165 Billion', defense: 'Defended' },
  { id: 'jp-sp', name: 'Sapporo', state: 'Hokkaido', country: 'Japan', code: 'JP', lat: 43.0618, lng: 141.3545, pop: '2.0 Million', gdp: '$130 Billion', defense: 'Defended' },
  { id: 'jp-ok', name: 'Naha', state: 'Okinawa', country: 'Japan', code: 'JP', lat: 26.2124, lng: 127.6809, pop: '317,000', gdp: '$38 Billion', defense: 'Fortified' },

  // South Korea
  { id: 'kr-bs', name: 'Busan', state: 'Gyeongsang', country: 'South Korea', code: 'KR', lat: 35.1796, lng: 129.0756, pop: '3.4 Million', gdp: '$142 Billion', defense: 'Fortified' },
  { id: 'kr-ic', name: 'Incheon', state: 'Gyeonggi', country: 'South Korea', code: 'KR', lat: 37.4563, lng: 126.7052, pop: '3.0 Million', gdp: '$125 Billion', defense: 'Fortified' },
  { id: 'kr-dg', name: 'Daegu', state: 'Gyeongsang', country: 'South Korea', code: 'KR', lat: 35.8714, lng: 128.6014, pop: '2.4 Million', gdp: '$72 Billion', defense: 'Active' },

  // Italy, Spain, Ukraine, Poland, Turkey, Egypt, Saudi, Mexico, South Africa, Indonesia, Iran, Pakistan
  { id: 'it-mi', name: 'Milan', state: 'Lombardy', country: 'Italy', code: 'IT', lat: 45.4642, lng: 9.19, pop: '1.4 Million', gdp: '$340 Billion', defense: 'Defended' },
  { id: 'it-na', name: 'Naples', state: 'Campania', country: 'Italy', code: 'IT', lat: 40.8518, lng: 14.2681, pop: '915,000', gdp: '$88 Billion', defense: 'Defended' },
  { id: 'es-bc', name: 'Barcelona', state: 'Catalonia', country: 'Spain', code: 'ES', lat: 41.3874, lng: 2.1686, pop: '1.6 Million', gdp: '$220 Billion', defense: 'Defended' },
  { id: 'es-sv', name: 'Seville', state: 'Andalusia', country: 'Spain', code: 'ES', lat: 37.3891, lng: -5.9845, pop: '684,000', gdp: '$62 Billion', defense: 'Active' },
  { id: 'ua-kh', name: 'Kharkiv', state: 'Kharkiv', country: 'Ukraine', code: 'UA', lat: 49.9935, lng: 36.2304, pop: '1.4 Million', gdp: '$32 Billion', defense: 'Fortified' },
  { id: 'ua-od', name: 'Odesa', state: 'Odesa', country: 'Ukraine', code: 'UA', lat: 46.4825, lng: 30.7233, pop: '1.0 Million', gdp: '$28 Billion', defense: 'Fortified' },
  { id: 'ua-lv', name: 'Lviv', state: 'Lviv', country: 'Ukraine', code: 'UA', lat: 49.8397, lng: 24.0297, pop: '720,000', gdp: '$21 Billion', defense: 'Defended' },
  { id: 'pl-kr', name: 'Krakow', state: 'Lesser Poland', country: 'Poland', code: 'PL', lat: 50.0647, lng: 19.945, pop: '800,000', gdp: '$68 Billion', defense: 'Active' },
  { id: 'pl-gd', name: 'Gdansk', state: 'Pomerania', country: 'Poland', code: 'PL', lat: 54.352, lng: 18.6466, pop: '470,000', gdp: '$44 Billion', defense: 'Defended' },
  { id: 'tr-is', name: 'Istanbul', state: 'Marmara', country: 'Turkey', code: 'TR', lat: 41.0082, lng: 28.9784, pop: '15.9 Million', gdp: '$430 Billion', defense: 'Fortified' },
  { id: 'tr-iz', name: 'Izmir', state: 'Aegean', country: 'Turkey', code: 'TR', lat: 38.4237, lng: 27.1428, pop: '4.4 Million', gdp: '$105 Billion', defense: 'Defended' },
  { id: 'eg-ax', name: 'Alexandria', state: 'Alexandria', country: 'Egypt', code: 'EG', lat: 31.2001, lng: 29.9187, pop: '5.5 Million', gdp: '$72 Billion', defense: 'Defended' },
  { id: 'sa-jd', name: 'Jeddah', state: 'Makkah', country: 'Saudi Arabia', code: 'SA', lat: 21.4858, lng: 39.1925, pop: '4.7 Million', gdp: '$195 Billion', defense: 'Defended' },
  { id: 'sa-dm', name: 'Dammam', state: 'Eastern', country: 'Saudi Arabia', code: 'SA', lat: 26.4207, lng: 50.0888, pop: '1.3 Million', gdp: '$220 Billion', defense: 'Fortified' },
  { id: 'mx-gj', name: 'Guadalajara', state: 'Jalisco', country: 'Mexico', code: 'MX', lat: 20.6597, lng: -103.3496, pop: '5.3 Million', gdp: '$165 Billion', defense: 'Active' },
  { id: 'mx-mt', name: 'Monterrey', state: 'Nuevo León', country: 'Mexico', code: 'MX', lat: 25.6866, lng: -100.3161, pop: '5.3 Million', gdp: '$210 Billion', defense: 'Defended' },
  { id: 'za-cp', name: 'Cape Town', state: 'Western Cape', country: 'South Africa', code: 'ZA', lat: -33.9249, lng: 18.4241, pop: '4.7 Million', gdp: '$112 Billion', defense: 'Defended' },
  { id: 'za-jh', name: 'Johannesburg', state: 'Gauteng', country: 'South Africa', code: 'ZA', lat: -26.2041, lng: 28.0473, pop: '5.9 Million', gdp: '$148 Billion', defense: 'Active' },
  { id: 'id-sb', name: 'Surabaya', state: 'East Java', country: 'Indonesia', code: 'ID', lat: -7.2575, lng: 112.7521, pop: '2.9 Million', gdp: '$95 Billion', defense: 'Defended' },
  { id: 'id-md', name: 'Medan', state: 'North Sumatra', country: 'Indonesia', code: 'ID', lat: 3.5952, lng: 98.6722, pop: '2.4 Million', gdp: '$52 Billion', defense: 'Active' },
  { id: 'ir-th', name: 'Tehran', state: 'Tehran', country: 'Iran', code: 'IR', lat: 35.6892, lng: 51.389, pop: '9.4 Million', gdp: '$210 Billion', defense: 'Fortified' },
  { id: 'ir-is', name: 'Isfahan', state: 'Isfahan', country: 'Iran', code: 'IR', lat: 32.6546, lng: 51.668, pop: '2.2 Million', gdp: '$62 Billion', defense: 'Fortified' },
  { id: 'pk-is', name: 'Islamabad', state: 'Capital', country: 'Pakistan', code: 'PK', lat: 33.6844, lng: 73.0479, pop: '1.2 Million', gdp: '$58 Billion', defense: 'Fortified' },
  { id: 'pk-kr', name: 'Karachi', state: 'Sindh', country: 'Pakistan', code: 'PK', lat: 24.8607, lng: 67.0011, pop: '16.8 Million', gdp: '$175 Billion', defense: 'Fortified' },
  { id: 'kp-py', name: 'Pyongyang', state: 'Capital', country: 'North Korea', code: 'KP', lat: 39.0392, lng: 125.7625, pop: '3.1 Million', gdp: '$28 Billion', defense: 'Fortified' },
  { id: 'tw-tp', name: 'Taipei', state: 'Capital', country: 'Taiwan', code: 'TW', lat: 25.033, lng: 121.5654, pop: '2.6 Million', gdp: '$440 Billion', defense: 'Fortified' },
  { id: 'ar-ba', name: 'Buenos Aires', state: 'Federal District', country: 'Argentina', code: 'AR', lat: -34.6037, lng: -58.3816, pop: '3.1 Million', gdp: '$280 Billion', defense: 'Defended' },
];

export const EXTENDED_REGIONAL_CITIES: StrategicCity[] = [
  ...US_50_STATES,
  ...WORLD_MAJOR_REGIONS,
].map(toStrategicCity);
