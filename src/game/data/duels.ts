import type { ArcherId, HeroId } from "./archers";

/**
 * One duel in a journey. Every duel is fought on the field of Kurukshetra
 * during the eighteen days of the war, as Sanjaya recounts it to the blind
 * king Dhritarashtra. Opponents come from the other army and grow stronger
 * duel by duel; the encounters follow the epic, the outcome is the player's.
 */
export interface DuelDef {
  player: ArcherId;
  opponent: ArcherId;
  slot: number;
  title: string;
  /** Day of the war (1–18), when the epic fixes it. */
  day?: number;
  /** Sanjaya's narration to Dhritarashtra, shown before the duel. */
  narration: string;
}

export const BATTLEFIELD = "Kurukshetra";

type Entry = [opponent: ArcherId, title: string, day: number | undefined, narration: string];

function journey(player: HeroId, entries: Entry[]): DuelDef[] {
  return entries.map(([opponent, title, day, narration], i) => ({
    player,
    opponent,
    slot: i + 1,
    title,
    ...(day ? { day } : {}),
    narration,
  }));
}

/** Ten duels for each hero, weakest opponent first. */
export const JOURNEYS: Record<HeroId, DuelDef[]> = {
  arjuna: journey("arjuna", [
    ["susharma", "The sworn band", 12,
      "O King, Susharma of Trigarta and his brothers have sworn before the fire to kill Arjuna or never return. They call him to the southern edge of the field, and Krishna turns the white horses toward them."],
    ["bhagadatta", "The old king of the east", 12,
      "O King, aged Bhagadatta, his drooping brows tied back with a band of cloth, bears down on the Pandava ranks. Arjuna turns to meet the old friend of his father Indra, who still carries the Vaishnava weapon."],
    ["duryodhana", "Armour from the guru", 14,
      "O King, your son Duryodhana rides out in armour that Drona himself bound on him with a mantra. No arrow, they say, can pierce it. Arjuna nocks his arrows for the places it does not cover."],
    ["kripa", "The first teacher", undefined,
      "O King, Kripa, who taught the Kuru princes before Drona came, stands in Arjuna's path. Arjuna is slow to draw against the old teacher, but Kripa's arrows are not slow."],
    ["bhurishravas", "Satyaki in the dust", 14,
      "O King, Bhurishravas has thrown Satyaki down and raised his sword over him. Far off, Arjuna sees it, and Krishna turns the chariot. Now Bhurishravas must answer to the Gandiva."],
    ["jayadratha", "Before the sun sets", 14,
      "O King, Arjuna has sworn to kill Jayadratha before sunset or walk into the fire. Great warriors guard the king of the Sindhus, and the sun sinks toward the hills. There is little time."],
    ["ashwatthama", "The guru's son", 15,
      "O King, the conches have sounded across Kurukshetra. Through the dust, Arjuna's chariot meets that of Ashwatthama, son of their teacher Drona. Two pupils of one master now draw their bows against each other. The first to strike five times takes the day."],
    ["drona", "The teacher", 14,
      "O King, at the gate of your army stands Drona, who taught Arjuna every weapon he knows. The pupil bows from his chariot, and the teacher answers with arrows. Today the lesson is in earnest."],
    ["bhishma", "The grandsire", 10,
      "O King, for ten days the grandsire Bhishma has burned through the Pandava host like a forest fire. Arjuna, who once sat on his lap as a child, rides out against him with tears in his eyes and the Gandiva in his hand."],
    ["karna", "Son of the Sun", 17,
      "O King, it is the seventeenth day. Karna, son of the Sun, and Arjuna, son of Indra, meet at last, as all Kurukshetra has waited for. Arjuna does not know that Karna is his own eldest brother. The gods gather to watch."],
  ]),

  karna: journey("karna", [
    ["nakula", "A promise to a mother", undefined,
      "O King, Karna has promised Kunti that he will spare every son of hers but Arjuna. Now Nakula charges his chariot. Karna draws, meaning to defeat him and let him live."],
    ["sahadeva", "The wise prince", undefined,
      "O King, Sahadeva, who sees what is to come, rides against Karna all the same. Karna laughs and tells him to go and fight his equals. His arrows say the rest."],
    ["shikhandi", "The grandsire's bane", undefined,
      "O King, Shikhandi, before whom the grandsire laid down his bow, now turns his chariot on Karna. Karna, who stayed out of the war while Bhishma led, means to show the Panchala prince what he was missing."],
    ["satyaki", "Arjuna's pupil", undefined,
      "O King, Satyaki of the Yadavas, Arjuna's own pupil, rides between Karna and the Pandava king. The son of the Sun and the pupil of Arjuna circle each other in the dust."],
    ["dhrishtadyumna", "The fire-born", undefined,
      "O King, Dhrishtadyumna, born from the fire to kill Drona, leads the Panchalas against Karna's wing. Karna stands before them like a mountain before a flood."],
    ["abhimanyu", "Inside the wheel", 13,
      "O King, inside the Chakravyuha young Abhimanyu has turned back every warrior sent against him. Drona says no one can face the boy while he holds a bow. Karna rides in to face him openly."],
    ["yudhishthira", "The son of Dharma", 17,
      "O King, Karna has the eldest Pandava at the point of his arrows. Yudhishthira has never told a lie and never fled a field. Karna remembers his promise to Kunti, but the king will not turn back."],
    ["bhima", "The son of the Wind", 14,
      "O King, Bhima, roaring like a lion, has broken one of your chariots after another. Now he comes for Karna, who mocked him in the dice hall. This time Bhima has taken up a bow, not his mace."],
    ["ghatotkacha", "The night battle", 14,
      "O King, the fighting has gone on past nightfall, and in the dark Bhima's rakshasa son Ghatotkacha rains arrows from the sky. Your host is breaking. Only Karna stands against him."],
    ["arjuna", "The duel he was born for", 17,
      "O King, it is the seventeenth day. Karna faces Arjuna at last. Shalya holds his reins and Krishna holds Arjuna's. Karna alone knows they are brothers, and he does not lower his bow."],
  ]),

  bhishma: journey("bhishma", [
    ["shweta", "The first day", 1,
      "O King, on the first day of the war, Shweta, son of Virata, drives deep into your host and scatters it. The grandsire Bhishma turns his chariot toward the young prince."],
    ["virata", "The king of Matsya", undefined,
      "O King, old Virata, who sheltered the Pandavas in disguise, comes to avenge his son. Bhishma, who has never turned his back on a foe, meets him arrow for arrow."],
    ["drupada", "Father of the fated one", undefined,
      "O King, Drupada of Panchala leads his host against the grandsire. Bhishma knows that Drupada's child Shikhandi is fated to be his death, but today he faces the father."],
    ["satyaki", "The Yadava lane", undefined,
      "O King, Satyaki has driven a lane through your ranks. Bhishma, eldest of the Kurus, rides into that lane to close it."],
    ["abhimanyu", "The palm-tree banner", 1,
      "O King, on the first day sixteen-year-old Abhimanyu rides straight at the grandsire and cuts down his palm-tree banner. Bhishma, delighted with the boy, smiles and raises his bow."],
    ["dhrishtadyumna", "The heron formation", undefined,
      "O King, Dhrishtadyumna, commander of the Pandava host, has set his army in the shape of a heron. Bhishma means to strike at its head."],
    ["ghatotkacha", "Illusions", undefined,
      "O King, Ghatotkacha has loosed his illusions and your ranks are fleeing. Bhishma gathers them, and alone the old warrior rides against the son of Bhima."],
    ["yudhishthira", "A blessing returned", undefined,
      "O King, before the war Yudhishthira walked unarmed across the field to ask the grandsire's blessing, and was given it. Now he returns with his bow."],
    ["bhima", "Eight of your sons", undefined,
      "O King, Bhima has slain eight of your sons in one morning, and Duryodhana begs the grandsire to stop him. Bhishma turns his chariot toward the son of the Wind."],
    ["arjuna", "The tenth day", 10,
      "O King, it is the tenth day. Arjuna comes against the grandsire with Shikhandi before him, and Bhishma will not loose an arrow at one born a woman. So he looks past Shikhandi to Arjuna, and draws."],
  ]),

  drona: journey("drona", [
    ["nakula", "The teacher takes command", 11,
      "O King, on the eleventh day Drona takes command of your host and swears to take Yudhishthira alive. Nakula rides to guard his brother's flank, and the teacher meets his own pupil."],
    ["shikhandi", "The grandsire's death", undefined,
      "O King, Shikhandi, who rode before Arjuna when Bhishma fell, now rides against the teacher. Drona remembers what became of the grandsire, and fights with care."],
    ["virata", "The king without sons", 15,
      "O King, old Virata rides against Drona on the fifteenth day. His sons have fallen, and he no longer cares whether he lives."],
    ["drupada", "The old quarrel", 15,
      "O King, Drupada of Panchala, Drona's friend from boyhood, rides against him at last. Long ago Drupada scorned him; long ago Drona's pupils took half his kingdom. Today the quarrel ends."],
    ["satyaki", "Through the whole host", 14,
      "O King, Satyaki has sworn to reach Arjuna through the whole of your host. First he must pass Drona, who taught his own teacher."],
    ["abhimanyu", "The wheel formation", 13,
      "O King, Drona has set your army in the Chakravyuha, the wheel that turns inward. Young Abhimanyu has broken in alone. Drona, admiring, rides in to meet him himself."],
    ["bhima", "No gentle pupil", 14,
      "O King, Bhima is forcing his way toward Arjuna and Drona bars the path, calling himself the Pandavas' teacher still. Bhima answers that he is no Arjuna, to be gentle with his guru."],
    ["yudhishthira", "To take the king alive", 12,
      "O King, Drona has promised Duryodhana that he will take Yudhishthira alive, and Arjuna has been drawn away to the south. The eldest Pandava stands alone before his teacher."],
    ["dhrishtadyumna", "Born to slay him", 15,
      "O King, Dhrishtadyumna was born from the fire for one purpose: to kill Drona. The teacher knew it, and taught him archery anyway. Today the pupil comes to fulfil his birth."],
    ["arjuna", "The gate of the army", 14,
      "O King, Arjuna must break through to Jayadratha before sunset, and Drona stands at the gate of your army. 'I am your teacher,' Drona tells him. 'You will not pass while I hold a bow.'"],
  ]),

  abhimanyu: journey("abhimanyu", [
    ["lakshmana", "Cousins", 13,
      "O King, inside the Chakravyuha your grandson Lakshmana, Duryodhana's own son, rides out to face Abhimanyu. Two princes of the same age, cousins, draw their bows."],
    ["brihadbala", "The king of Kosala", 13,
      "O King, Brihadbala of Kosala, of the line of Rama, rides against Arjuna's son within the wheel formation."],
    ["dushasana", "The dice hall remembered", 13,
      "O King, Dushasana, who dragged Draupadi by her hair, comes against Abhimanyu. The boy remembers, and his arrows are fierce."],
    ["shalya", "The twins' uncle", undefined,
      "O King, Shalya of Madra, uncle of Nakula and Sahadeva, fights for your son because of a trick of Duryodhana's. Abhimanyu meets the old king with courtesy and with his bow."],
    ["kritavarma", "Krishna's kinsman", undefined,
      "O King, Kritavarma of the Yadavas, who fights for you though he is of Krishna's own people, rides against Krishna's nephew."],
    ["jayadratha", "At the gate", 13,
      "O King, Jayadratha holds the gap behind Abhimanyu, and none of the Pandavas can follow the boy into the wheel. Abhimanyu turns back to break the gate open from inside."],
    ["kripa", "The princes' teacher", 13,
      "O King, Kripa, first teacher of the Kuru princes, rides against Arjuna's son inside the wheel."],
    ["ashwatthama", "The gem-browed", 13,
      "O King, Ashwatthama, Drona's son, the gem bright on his brow, rides against Abhimanyu. The boy has already turned back six great warriors."],
    ["karna", "The son of the Sun", 13,
      "O King, Karna himself rides against the boy. Abhimanyu's arrows have wounded him once already, and the son of the Sun no longer smiles."],
    ["drona", "The way out", 13,
      "O King, Drona, who built the Chakravyuha, faces the boy who broke into it. Abhimanyu learned how to enter the wheel while still in his mother's womb. Now he must win his way out."],
  ]),

  yudhishthira: journey("yudhishthira", [
    ["shakuni", "No loaded dice", undefined,
      "O King, Shakuni of Gandhara, who won the Pandavas' kingdom with loaded dice, rides out against Yudhishthira. There are no dice on Kurukshetra, only arrows, and they cannot be loaded."],
    ["kritavarma", "The scattered guard", undefined,
      "O King, Kritavarma rides against Yudhishthira's chariot and scatters his guards. The son of Dharma takes up his bow."],
    ["jayadratha", "Mercy repaid", undefined,
      "O King, Jayadratha, who once tried to carry Draupadi off in the forest and was spared by Yudhishthira's mercy, now rides against him."],
    ["kripa", "The old pupil", undefined,
      "O King, Kripa, who taught Yudhishthira as a boy, faces his old pupil across the field."],
    ["duryodhana", "One palace, two kings", undefined,
      "O King, your son Duryodhana sees Yudhishthira unguarded and charges. The cousins who grew up in one palace face each other across the field."],
    ["ashwatthama", "The half-truth", 15,
      "O King, Ashwatthama rides against Yudhishthira in grief and fury. It was the king's half-truth, 'Ashwatthama is dead', spoken of an elephant, that made Drona lay down his bow."],
    ["bhishma", "The grandsire's smile", undefined,
      "O King, Yudhishthira rides against the grandsire who blessed him before the war. Bhishma receives him with a grandfather's smile and a warrior's arrows."],
    ["drona", "Alone before the teacher", 12,
      "O King, Drona has sworn to take Yudhishthira alive, and today Arjuna is far away. The king must hold his ground against his teacher alone."],
    ["karna", "The unknown brother", 17,
      "O King, Karna has Yudhishthira at his mercy and holds back his arrow. The king does not know that this is his own eldest brother."],
    ["shalya", "The last commander", 18,
      "O King, on the eighteenth day Shalya leads what is left of your army. Krishna has said that only Yudhishthira can slay the king of Madra. The gentlest of the Pandavas rides out to face him."],
  ]),
};

/** The opening duel of Arjuna's journey. */
export const FIRST_DUEL: DuelDef = JOURNEYS.arjuna[0];

/** A narration's sentences: how it is spoken (tools/audio/voice.ts) and captioned. */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}
