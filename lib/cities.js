// Cities the agent knows how to price. Anything else is rejected, so free text never reaches a prompt.

export const CITIES = [
  "Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Sialkot",
  "Gujranwala", "Gujrat", "Bahawalpur", "Sargodha", "Sukkur", "Larkana", "Sheikhupura", "Rahim Yar Khan", "Jhang", "Dera Ghazi Khan",
  "Mardan", "Abbottabad", "Mingora", "Kasur", "Okara", "Sahiwal", "Wah Cantt", "Taxila", "Mirpur", "Muzaffarabad",
  "Gilgit", "Chiniot", "Hafizabad", "Mandi Bahauddin", "Jhelum", "Attock", "Chakwal", "Mianwali", "Bhakkar", "Khanewal",
  "Vehari", "Pakpattan", "Toba Tek Singh", "Burewala", "Sadiqabad", "Nawabshah", "Mirpur Khas", "Jacobabad", "Kohat", "Bannu",
  "Swat", "Haripur", "Nowshera", "Charsadda", "Swabi", "Dera Ismail Khan", "Gwadar", "Turbat", "Khuzdar", "Narowal", "Nankana Sahib", "Lodhran", "Muzaffargarh", "Layyah", "Kamoke", "Daska", "Wazirabad", "Murree",
];

const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim();
const INDEX = new Map(CITIES.map((c) => [norm(c), c]));
INDEX.set("wah", "Wah Cantt");
INDEX.set("pindi", "Rawalpindi");
INDEX.set("d g khan", "Dera Ghazi Khan");
INDEX.set("dg khan", "Dera Ghazi Khan");

/** Returns the canonical city name, or null if we don't cover it. */
export function canonicalCity(input) {
  return INDEX.get(norm(input)) || null;
}
