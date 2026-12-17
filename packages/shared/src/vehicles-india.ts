import type { VehicleType } from "./schemas/inventory.js";

// Common vehicles on Indian roads, offered as a one-click start for a shop's vehicle list
// (Inventory → Categories & brands → Vehicles → "Add common Indian vehicles"). Shops add
// variants, fuel and years themselves; existing makes and models are never duplicated.
export interface CommonVehicleMake {
  make: string;
  models: { name: string; type: VehicleType }[];
}

type Model = { name: string; type: VehicleType };
const of =
  (type: VehicleType) =>
  (...names: string[]): Model[] =>
    names.map((name) => ({ name, type }));
const car = of("CAR");
const bike = of("TWO_WHEELER");
const three = of("THREE_WHEELER");
const lcv = of("COMMERCIAL");
const tractor = of("TRACTOR");

export const COMMON_INDIAN_VEHICLES: CommonVehicleMake[] = [
  {
    make: "Maruti Suzuki",
    models: car(
      "Alto 800", "Alto K10", "S-Presso", "Wagon R", "Celerio", "Swift", "Dzire", "Baleno", "Ignis", "Ciaz",
      "Ertiga", "XL6", "Brezza", "Fronx", "Grand Vitara", "Eeco", "Omni", "Gypsy", "Zen", "Ritz", "A-Star",
      "Estilo", "800", "Esteem", "S-Cross", "Jimny", "Invicto",
    ).concat(lcv("Super Carry")),
  },
  {
    make: "Hyundai",
    models: car(
      "Santro", "Eon", "i10", "Grand i10", "Grand i10 Nios", "i20", "Xcent", "Aura", "Verna", "Venue", "Creta",
      "Alcazar", "Exter", "Tucson", "Accent", "Getz",
    ),
  },
  {
    make: "Tata",
    models: car(
      "Nano", "Indica", "Indigo", "Bolt", "Zest", "Tiago", "Tigor", "Altroz", "Punch", "Nexon", "Harrier",
      "Safari", "Sumo", "Hexa", "Curvv",
    ).concat(lcv("Ace", "Ace Gold", "Intra", "Yodha", "407", "709", "1109", "LPT 1613", "Signa", "Prima")),
  },
  {
    make: "Mahindra",
    models: car(
      "Bolero", "Bolero Neo", "Scorpio", "Scorpio-N", "Scorpio Classic", "Thar", "XUV300", "XUV 3XO", "XUV500",
      "XUV700", "KUV100", "TUV300", "Marazzo", "Xylo", "Quanto", "Verito", "e2o",
    )
      .concat(lcv("Bolero Pik-Up", "Bolero Maxx Pik-Up", "Jeeto", "Supro", "Maxximo", "Furio", "Blazo"))
      .concat(three("Alfa", "Treo", "Zor Grand"))
      .concat(tractor("275 DI", "475 DI", "575 DI", "Arjun 555", "Yuvo 575")),
  },
  { make: "Honda", models: car("City", "Amaze", "Jazz", "WR-V", "Elevate", "Brio", "Civic", "Mobilio", "BR-V", "Accord") },
  {
    make: "Toyota",
    models: car(
      "Innova", "Innova Crysta", "Innova Hycross", "Fortuner", "Etios", "Etios Liva", "Corolla Altis", "Glanza",
      "Urban Cruiser", "Urban Cruiser Hyryder", "Rumion", "Qualis", "Camry", "Hilux",
    ),
  },
  { make: "Kia", models: car("Seltos", "Sonet", "Carens", "Carnival", "Syros") },
  { make: "Renault", models: car("Kwid", "Triber", "Kiger", "Duster", "Pulse", "Scala", "Lodgy") },
  { make: "Nissan", models: car("Magnite", "Micra", "Sunny", "Terrano", "Kicks") },
  { make: "Volkswagen", models: car("Polo", "Vento", "Ameo", "Taigun", "Virtus", "Tiguan") },
  { make: "Skoda", models: car("Rapid", "Octavia", "Superb", "Kushaq", "Slavia", "Kodiaq", "Fabia", "Laura") },
  { make: "MG", models: car("Hector", "Hector Plus", "Astor", "Gloster", "ZS EV", "Comet EV", "Windsor EV") },
  { make: "Ford", models: car("EcoSport", "Figo", "Figo Aspire", "Freestyle", "Endeavour", "Fiesta", "Ikon") },
  { make: "Chevrolet", models: car("Beat", "Spark", "Sail", "Cruze", "Enjoy", "Tavera", "Aveo") },
  { make: "Fiat", models: car("Punto", "Linea", "Palio") },
  { make: "Jeep", models: car("Compass", "Meridian", "Wrangler") },
  {
    make: "Hero",
    models: bike(
      "Splendor Plus", "Super Splendor", "HF Deluxe", "HF 100", "Passion Pro", "Passion XTEC", "Glamour", "Xtreme 160R",
      "Xpulse 200", "Karizma", "Destini 125", "Pleasure Plus", "Maestro Edge", "Xoom", "CD Deluxe",
    ),
  },
  {
    make: "Honda 2W",
    models: bike(
      "Activa", "Activa 125", "Dio", "Shine", "SP 125", "Unicorn", "Livo", "Dream Yuga", "CB Hornet 160R",
      "Hornet 2.0", "CB350", "Grazia", "Aviator", "CB Shine",
    ),
  },
  {
    make: "Bajaj",
    models: bike(
      "Pulsar 125", "Pulsar 150", "Pulsar 220F", "Pulsar NS200", "Pulsar N160", "Platina", "CT 100", "CT 110",
      "Discover", "Avenger", "Dominar 400", "Chetak", "Freedom 125",
    ).concat(three("RE Compact", "Maxima", "Maxima Cargo")),
  },
  {
    make: "TVS",
    models: bike(
      "Apache RTR 160", "Apache RTR 200", "Jupiter", "Ntorq 125", "XL100", "Star City Plus", "Sport", "Radeon",
      "Raider 125", "Scooty Pep Plus", "Scooty Zest", "Ronin", "iQube",
    ).concat(three("King")),
  },
  {
    make: "Royal Enfield",
    models: bike("Classic 350", "Bullet 350", "Meteor 350", "Hunter 350", "Himalayan", "Thunderbird 350", "Interceptor 650", "Continental GT 650"),
  },
  { make: "Yamaha", models: bike("FZ-S", "FZ 25", "R15", "MT-15", "Fascino 125", "Ray ZR", "Saluto", "SZ-RR", "Crux") },
  { make: "Suzuki 2W", models: bike("Access 125", "Burgman Street", "Gixxer", "Avenis", "Hayate", "Let's") },
  { make: "KTM", models: bike("Duke 200", "Duke 390", "RC 200", "RC 390") },
  { make: "Ola Electric", models: bike("S1 Pro", "S1 Air", "S1 X") },
  { make: "Ather", models: bike("450X", "450S", "Rizta") },
  { make: "Piaggio", models: three("Ape City", "Ape Xtra", "Ape E-City") },
  { make: "Ashok Leyland", models: lcv("Dost", "Bada Dost", "Partner", "Ecomet", "Boss", "Stile") },
  { make: "Eicher", models: lcv("Pro 2049", "Pro 2059", "Pro 3015", "Skyline").concat(tractor("380", "485", "548")) },
  { make: "Force", models: lcv("Traveller", "Trax", "Gurkha") },
  { make: "Swaraj", models: tractor("744 FE", "855 FE", "735 FE") },
  { make: "Sonalika", models: tractor("DI 745", "DI 750", "Tiger 55") },
  { make: "John Deere", models: tractor("5050 D", "5310", "5105") },
  { make: "Massey Ferguson", models: tractor("241 DI", "1035 DI", "7250") },
];
