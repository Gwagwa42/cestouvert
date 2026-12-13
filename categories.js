// Regroupement des valeurs OSM shop=* et amenity=* par besoin, sur le modèle des rayons de Google Maps et Apple Plans :
// huit groupes de 15 à 40 commerces plutôt qu'une soixantaine de types dont la moitié n'a qu'un représentant.
const ICON = {
  food: '<path d="m15 11-1 9"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"/><path d="M4.5 15.5h15"/><path d="m5 11 4-7"/><path d="m9 11 1 9"/>',
  health: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
  beauty: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  fashion: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  leisure: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  services: '<path d="M3 22h18"/><path d="M6 18v-7"/><path d="M10 18v-7"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M12 2 20 7H4z"/>',
};

export const GROUPS = [
  ["food", "Alimentation"], ["health", "Santé"], ["beauty", "Beauté"], ["fashion", "Mode"],
  ["home", "Maison"], ["leisure", "Loisirs"], ["car", "Auto"], ["services", "Services"],
].map(([id, label]) => ({ id, label, icon: ICON[id] }));

// type OSM : [libellé affiché, groupe]
const KINDS = {
  bakery: ["Boulangerie", "food"], pastry: ["Pâtisserie", "food"], butcher: ["Boucherie", "food"],
  supermarket: ["Supermarché", "food"], convenience: ["Épicerie", "food"], greengrocer: ["Primeur", "food"],
  cheese: ["Fromagerie", "food"], deli: ["Traiteur", "food"], wine: ["Cave à vin", "food"], alcohol: ["Cave", "food"],
  pharmacy: ["Pharmacie", "health"], optician: ["Opticien", "health"], hearing_aids: ["Audioprothésiste", "health"],
  medical_supply: ["Matériel médical", "health"], nutrition_supplements: ["Diététique", "health"],
  hairdresser: ["Coiffeur", "beauty"], beauty: ["Institut de beauté", "beauty"], cosmetics: ["Parfumerie", "beauty"],
  massage: ["Massage", "beauty"], tattoo: ["Tatouage", "beauty"],
  clothes: ["Vêtements", "fashion"], shoes: ["Chaussures", "fashion"], jewelry: ["Bijouterie", "fashion"],
  bag: ["Maroquinerie", "fashion"], leather: ["Maroquinerie", "fashion"], fashion_accessories: ["Accessoires", "fashion"],
  tailor: ["Retouches", "fashion"], fabric: ["Tissus", "fashion"],
  doityourself: ["Bricolage", "home"], hardware: ["Quincaillerie", "home"], paint: ["Peinture", "home"],
  furniture: ["Meubles", "home"], kitchen: ["Cuisines", "home"], doors: ["Portes et fenêtres", "home"],
  interior_decoration: ["Décoration", "home"], houseware: ["Arts de la table", "home"], garden_centre: ["Jardinerie", "home"],
  agrarian: ["Jardinerie", "home"], florist: ["Fleuriste", "home"], security: ["Sécurité", "home"],
  antiques: ["Antiquités", "home"], variety_store: ["Bazar", "home"], department_store: ["Grand magasin", "home"],
  books: ["Librairie", "leisure"], newsagent: ["Presse", "leisure"], tobacco: ["Tabac", "leisure"],
  stationery: ["Papeterie", "leisure"], video_games: ["Jeux vidéo", "leisure"], photo: ["Photo", "leisure"],
  gift: ["Cadeaux", "leisure"], bicycle: ["Vélos", "leisure"], computer: ["Informatique", "leisure"],
  electronics: ["Électronique", "leisure"], mobile_phone: ["Téléphonie", "leisure"], "e-cigarette": ["Cigarette électronique", "leisure"],
  car_repair: ["Garage", "car"], car: ["Concession automobile", "car"], car_parts: ["Pièces auto", "car"],
  gas: ["Station-service", "car"], fuel: ["Station-service", "car"], rental: ["Location", "car"],
  bank: ["Banque", "services"], post_office: ["Poste", "services"], travel_agency: ["Agence de voyages", "services"],
  laundry: ["Laverie", "services"], funeral_directors: ["Pompes funèbres", "services"],
  pet_grooming: ["Toilettage", "services"], outpost: ["Point retrait", "services"],
  farm: ["Produits de la ferme", "food"], chocolate: ["Chocolatier", "food"], seafood: ["Poissonnerie", "food"],
  frozen_food: ["Surgelés", "food"], confectionery: ["Confiserie", "food"], coffee: ["Café", "food"], tea: ["Thé", "food"],
  wholesale: ["Grossiste", "food"], chemist: ["Droguerie", "health"], perfumery: ["Parfumerie", "beauty"],
  second_hand: ["Dépôt-vente", "fashion"], sewing: ["Mercerie", "fashion"], baby_goods: ["Puériculture", "fashion"],
  trade: ["Matériaux", "home"], bed: ["Literie", "home"], swimming_pool: ["Piscines", "home"], fireplace: ["Cheminées", "home"],
  electrical: ["Électricité", "home"], tool_hire: ["Location d'outils", "home"], mall: ["Centre commercial", "home"],
  charity: ["Boutique solidaire", "home"], sports: ["Sport", "leisure"], toys: ["Jouets", "leisure"],
  art: ["Galerie d'art", "leisure"], ticket: ["Billetterie", "leisure"], pet: ["Animalerie", "leisure"],
  musical_instrument: ["Instruments de musique", "leisure"], outdoor: ["Plein air", "leisure"], games: ["Jeux", "leisure"],
  craft: ["Loisirs créatifs", "leisure"], kiosk: ["Kiosque", "leisure"], telecommunication: ["Téléphonie", "leisure"],
  motorcycle: ["Moto", "car"], tyres: ["Pneus", "car"], dry_cleaning: ["Pressing", "services"],
  copyshop: ["Reprographie", "services"], storage_rental: ["Garde-meubles", "services"], locksmith: ["Serrurier", "services"],
};

/** Libellé et groupe d'une valeur shop=* ou amenity=* ; une valeur multiple (« convenience;gas ») est classée par sa première valeur. */
export function classify(value) {
  const [label, group] = KINDS[value.split(";")[0]] ?? ["Commerce", "services"];
  return { label, group };
}
