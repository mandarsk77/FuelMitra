// Reference data for India. Prices are SAMPLE values (₹ per litre / per kg for CNG,
// ₹ per kWh for EV) in the right ballpark for late 2020s, used only to seed a demo DB.
// In production, official retail prices come from the oil marketing companies' (OMC)
// daily price feeds; users then confirm or correct them per pump.

export const FUELS = [
  { id: 'petrol', label: 'Petrol', unit: 'L' },
  { id: 'premium', label: 'Premium Petrol', unit: 'L' },
  { id: 'diesel', label: 'Diesel', unit: 'L' },
  { id: 'cng', label: 'CNG', unit: 'kg' },
  { id: 'lpg', label: 'Auto LPG', unit: 'L' },
  { id: 'ev', label: 'EV Charging', unit: 'kWh' },
];

export const BRANDS = [
  { id: 'iocl', name: 'Indian Oil', color: '#f37021', delta: 0 },
  { id: 'bpcl', name: 'Bharat Petroleum', color: '#ffcc00', delta: 0.02 },
  { id: 'hpcl', name: 'Hindustan Petroleum', color: '#0057a8', delta: 0.03 },
  { id: 'jiobp', name: 'Jio-bp', color: '#00a651', delta: -0.4 },
  { id: 'nayara', name: 'Nayara Energy', color: '#e4002b', delta: -0.6 },
  { id: 'shell', name: 'Shell', color: '#dd1d21', delta: 2.5 },
  { id: 'cgd', name: 'CNG (city gas)', color: '#2e7d32', delta: 0 },   // IGL, MGL, Adani Total Gas, etc.
  { id: 'other', name: 'Other / independent', color: '#6b7a75', delta: 0 },
];

// Matched against OSM brand / operator / name tags (lower-cased). First match wins,
// so CNG distributors come before the generic oil companies.
export const BRAND_PATTERNS = [
  ['cgd', /\b(igl|indraprastha|mgl|mahanagar gas|adani (total )?gas|gail gas|torrent gas|gujarat gas|bhagyanagar gas|green gas|central u\.?p\.? gas|haryana city gas|hcg|think gas|megha gas|ag&p|agp city gas)\b/],
  ['jiobp', /\b(jio[\s-]?bp|jio|reliance)\b/],
  ['nayara', /\b(nayara|essar)\b/],
  ['shell', /\bshell\b/],
  // IBP (Indo-Burmah Petroleum) merged into Indian Oil; many pumps still carry the name.
  ['iocl', /\b(indian ?oil|iocl?|ibp|indane|servo)\b/],
  // A bare "BP" in India is Bharat Petroleum (BP plc operates as Jio-bp, matched above).
  ['bpcl', /\b(bharat petroleum|bpcl|bharat petrol|bp)\b/],
  ['hpcl', /\b(hindustan petro\w*|hpcl?|h\.p\.)|^hp\b/],
];

export const AMENITIES = [
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'air', label: 'Free air' },
  { id: 'nitrogen', label: 'Nitrogen' },
  { id: 'washroom', label: 'Washroom' },
  { id: 'water', label: 'Drinking water' },
  { id: 'store', label: 'Convenience store' },
  { id: 'atm', label: 'ATM' },
  { id: 'open24', label: 'Open 24×7' },
];

// Base (PSU) prices per city. State VAT is what makes these differ.
export const CITIES = [
  { id: 'delhi', name: 'New Delhi', state: 'Delhi', lat: 28.6139, lng: 77.209,
    prices: { petrol: 94.77, premium: 102.4, diesel: 87.67, cng: 76.09, lpg: 59.5, ev: 18 } },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777,
    prices: { petrol: 103.5, premium: 111.9, diesel: 90.03, cng: 77.0, lpg: 63.2, ev: 20 } },
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946,
    prices: { petrol: 102.92, premium: 110.6, diesel: 90.99, cng: 89.0, lpg: 62.5, ev: 19 } },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707,
    prices: { petrol: 100.8, premium: 108.3, diesel: 92.39, cng: 91.5, lpg: 61.8, ev: 18 } },
  { id: 'kolkata', name: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639,
    prices: { petrol: 105.01, premium: 112.7, diesel: 91.82, cng: 92.0, lpg: 64.0, ev: 19 } },
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867,
    prices: { petrol: 107.46, premium: 115.2, diesel: 95.7, cng: 96.0, lpg: 66.0, ev: 20 } },
  { id: 'pune', name: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567,
    prices: { petrol: 104.1, premium: 112.4, diesel: 90.6, cng: 89.0, lpg: 63.5, ev: 20 } },
  { id: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lng: 72.5714,
    prices: { petrol: 94.49, premium: 102.0, diesel: 90.17, cng: 79.6, lpg: 58.9, ev: 17 } },
  { id: 'jaipur', name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873,
    prices: { petrol: 104.72, premium: 112.9, diesel: 90.21, cng: 84.0, lpg: 63.0, ev: 19 } },
  { id: 'gurugram', name: 'Gurugram', state: 'Haryana', lat: 28.4595, lng: 77.0266,
    prices: { petrol: 95.3, premium: 103.0, diesel: 88.15, cng: 82.12, lpg: 60.0, ev: 18 } },
  { id: 'noida', name: 'Noida', state: 'Uttar Pradesh', lat: 28.5355, lng: 77.391,
    prices: { petrol: 94.87, premium: 102.6, diesel: 88.01, cng: 84.7, lpg: 60.2, ev: 18 } },
  { id: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462,
    prices: { petrol: 94.65, premium: 102.3, diesel: 87.76, cng: 92.0, lpg: 60.0, ev: 18 } },
];

export const AREAS = {
  delhi: ['Connaught Place', 'Karol Bagh', 'Lajpat Nagar', 'Dwarka Sec 10', 'Rohini Sec 7', 'Saket', 'Janakpuri', 'Mayur Vihar', 'Ring Road, Ashram', 'Pitampura', 'Nehru Place', 'Rajouri Garden'],
  mumbai: ['Andheri East', 'Bandra West', 'Dadar TT', 'Powai', 'Borivali', 'Chembur', 'Worli Sea Face', 'Goregaon', 'Ghatkopar', 'Kurla', 'Malad West', 'Colaba'],
  bengaluru: ['Koramangala', 'Indiranagar', 'Whitefield', 'HSR Layout', 'Jayanagar', 'Marathahalli', 'Hebbal', 'Electronic City', 'Rajajinagar', 'Yelahanka', 'BTM Layout', 'MG Road'],
  chennai: ['T Nagar', 'Adyar', 'Anna Nagar', 'Velachery', 'OMR Thoraipakkam', 'Guindy', 'Mylapore', 'Tambaram', 'Porur', 'Egmore', 'Nungambakkam', 'Perungudi'],
  kolkata: ['Salt Lake Sec V', 'Park Street', 'Ballygunge', 'New Town', 'Howrah Maidan', 'Behala', 'Dum Dum', 'Gariahat', 'EM Bypass', 'Esplanade', 'Tollygunge', 'Shyambazar'],
  hyderabad: ['Banjara Hills', 'Gachibowli', 'HITEC City', 'Kukatpally', 'Secunderabad', 'Madhapur', 'Ameerpet', 'Begumpet', 'LB Nagar', 'Kondapur', 'Uppal', 'Jubilee Hills'],
  pune: ['Kothrud', 'Hinjewadi Ph 1', 'Viman Nagar', 'Baner', 'Hadapsar', 'Shivajinagar', 'Wakad', 'Kharadi', 'Aundh', 'Camp', 'Swargate', 'Pimpri'],
  ahmedabad: ['SG Highway', 'Navrangpura', 'Satellite', 'Maninagar', 'Bopal', 'Vastrapur', 'CG Road', 'Naroda', 'Chandkheda', 'Paldi', 'Thaltej', 'Gota'],
  jaipur: ['MI Road', 'Malviya Nagar', 'Vaishali Nagar', 'C-Scheme', 'Mansarovar', 'Tonk Road', 'Ajmer Road', 'Jagatpura', 'Sodala', 'Sanganer', 'Raja Park', 'Bani Park'],
  gurugram: ['Cyber City', 'Sohna Road', 'Golf Course Rd', 'MG Road', 'Sector 29', 'Udyog Vihar', 'Sector 56', 'NH-48 Rajiv Chowk', 'Palam Vihar', 'Sector 14', 'DLF Ph 4', 'Sector 82'],
  noida: ['Sector 18', 'Sector 62', 'Sector 137', 'Expressway Sec 93', 'Sector 50', 'Greater Noida Pari Chowk', 'Sector 76', 'Sector 15', 'Sector 44', 'Film City', 'Sector 110', 'Sector 128'],
  lucknow: ['Hazratganj', 'Gomti Nagar', 'Aliganj', 'Indira Nagar', 'Alambagh', 'Charbagh', 'Aminabad', 'Mahanagar', 'Kapoorthala', 'Vikas Nagar', 'Chinhat', 'Telibagh'],
};
