/** Visual identity and stats for each archer. Stats are M2+; M1 is looks only. */
export interface ArcherDef {
  id: string;
  name: string;
  devanagari: string;
  robe: string;
  trim: string;
  skin: string;
  hair: string;
  banner: string;
  horse: string;
  /** Ashwatthama's forehead gem. */
  gem?: boolean;
}

export const ARCHERS = {
  arjuna: {
    id: "arjuna",
    name: "Arjuna",
    devanagari: "अर्जुन",
    robe: "#2f5fa8",
    trim: "#e3b53c",
    skin: "#b9814f",
    hair: "#1c120c",
    banner: "#ff9933",
    horse: "#f2efe6", // his chariot was drawn by white horses
  },
  karna: {
    id: "karna",
    name: "Karna",
    devanagari: "कर्ण",
    robe: "#c9862b",
    trim: "#f3d36b",
    skin: "#c08a58",
    hair: "#20140c",
    banner: "#d9c7a3",
    horse: "#8a5a32",
  },
  bhishma: {
    id: "bhishma",
    name: "Bhishma",
    devanagari: "भीष्म",
    robe: "#ece6d6",
    trim: "#c9a347",
    skin: "#c49467",
    hair: "#e8e8e8",
    banner: "#4f7a3a",
    horse: "#d8d2c4",
  },
  drona: {
    id: "drona",
    name: "Drona",
    devanagari: "द्रोण",
    robe: "#a33b2b",
    trim: "#e0b84a",
    skin: "#b8845a",
    hair: "#bdbdbd",
    banner: "#d07a2a",
    horse: "#7b5a3c",
  },
  abhimanyu: {
    id: "abhimanyu",
    name: "Abhimanyu",
    devanagari: "अभिमन्यु",
    robe: "#2f8f83",
    trim: "#f0c75e",
    skin: "#bf8a5c",
    hair: "#1c120c",
    banner: "#e9d36a",
    horse: "#a9a39a",
  },
  ashwatthama: {
    id: "ashwatthama",
    name: "Ashwatthama",
    devanagari: "अश्वत्थामा",
    robe: "#7a2e2e",
    trim: "#d4a017",
    skin: "#b47c4c",
    hair: "#1c120c",
    banner: "#5b3a8c",
    horse: "#6b4226",
    gem: true,
  },
} satisfies Record<string, ArcherDef>;

export type ArcherId = keyof typeof ARCHERS;
