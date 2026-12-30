export interface CardPhotoConfig {
  src: string;
  fit?: "cover" | "contain";
  objectPosition?: string;
  bgClass?: string;
}

const DEFAULT_POSITION = "50% 18%";

/**
 * Local static portrait/logo paths for all Classic 52 cards (served from /cards/*).
 * Provenance and source URLs are recorded in `apps/web/public/cards/sources.json`.
 */
export const CARD_PHOTOS: Readonly<Record<string, CardPhotoConfig>> = {
  ali: { src: "/cards/ali.jpg" },
  "allu-arjun": { src: "/cards/allu-arjun.jpg" },
  "anil-ravipudi": { src: "/cards/anil-ravipudi.jpg" },
  "anirudh-ravichander": { src: "/cards/anirudh-ravichander.jpg" },
  "anushka-shetty": { src: "/cards/anushka-shetty.jpg" },
  brahmaji: { src: "/cards/brahmaji.jpg", objectPosition: "50% 25%" },
  brahmanandam: { src: "/cards/brahmanandam.png" },
  chiranjeevi: { src: "/cards/chiranjeevi.jpg" },
  "devi-sri-prasad": { src: "/cards/devi-sri-prasad.jpg" },
  "geetha-arts": { src: "/cards/geetha-arts.jpg" },
  "gopi-sundar": { src: "/cards/gopi-sundar.jpg", objectPosition: "90% 18%" },
  "jagapathi-babu": { src: "/cards/jagapathi-babu.jpg", objectPosition: "50% 22%" },
  "jr-ntr": { src: "/cards/jr-ntr.jpg" },
  "kajal-aggarwal": { src: "/cards/kajal-aggarwal.jpg" },
  "keerthy-suresh": { src: "/cards/keerthy-suresh.jpg" },
  "koratala-siva": { src: "/cards/koratala-siva.jpg" },
  "mahesh-babu": { src: "/cards/mahesh-babu.jpg" },
  "mm-keeravani": { src: "/cards/mm-keeravani.jpg" },
  "mukesh-rishi": { src: "/cards/mukesh-rishi.jpg" },
  "mythri-movie-makers": {
    src: "/cards/mythri-movie-makers.png",
    fit: "contain",
    objectPosition: "50% 50%",
    bgClass: "bg-[#FFFDF6] p-2.5",
  },
  "naga-chaitanya": { src: "/cards/naga-chaitanya.jpg" },
  nagarjuna: { src: "/cards/nagarjuna.jpg" },
  "nandamuri-balakrishna": { src: "/cards/nandamuri-balakrishna.jpg" },
  nani: { src: "/cards/nani.png" },
  nayanthara: { src: "/cards/nayanthara.jpg" },
  "pawan-kalyan": { src: "/cards/pawan-kalyan.jpg" },
  "pooja-hegde": { src: "/cards/pooja-hegde.jpg" },
  prabhas: { src: "/cards/prabhas.jpg" },
  "prakash-raj": { src: "/cards/prakash-raj.jpg" },
  "puri-jagannadh": { src: "/cards/puri-jagannadh.jpg" },
  "rajendra-prasad": { src: "/cards/rajendra-prasad.png" },
  "ram-charan": { src: "/cards/ram-charan.jpg" },
  "rana-daggubati": { src: "/cards/rana-daggubati.jpg" },
  "rao-ramesh": { src: "/cards/rao-ramesh.jpg", objectPosition: "50% 25%" },
  "rashmika-mandanna": { src: "/cards/rashmika-mandanna.jpg" },
  "ravi-teja": { src: "/cards/ravi-teja.png" },
  "samantha-ruth-prabhu": { src: "/cards/samantha-ruth-prabhu.jpg" },
  samuthirakani: { src: "/cards/samuthirakani.jpg" },
  "shruti-haasan": { src: "/cards/shruti-haasan.jpg" },
  "sithara-entertainments": { src: "/cards/sithara-entertainments.jpg" },
  sreeleela: { src: "/cards/sreeleela.png" },
  "sri-venkateswara-creations": {
    src: "/cards/sri-venkateswara-creations.jpg",
    objectPosition: "62% 18%",
  },
  "ss-rajamouli": { src: "/cards/ss-rajamouli.jpg" },
  "s-thaman": { src: "/cards/s-thaman.jpg" },
  subbaraju: { src: "/cards/subbaraju.jpg" },
  sukumar: { src: "/cards/sukumar.jpg" },
  sunil: { src: "/cards/sunil.jpg" },
  "tamannaah-bhatia": { src: "/cards/tamannaah-bhatia.jpg" },
  "trivikram-srinivas": { src: "/cards/trivikram-srinivas.jpg" },
  venkatesh: { src: "/cards/venkatesh.jpg" },
  "vennela-kishore": { src: "/cards/vennela-kishore.jpg" },
  "vyjayanthi-movies": { src: "/cards/vyjayanthi-movies.jpg" },
};

export function getCardPhoto(cardId: string): Required<CardPhotoConfig> | null {
  const entry = CARD_PHOTOS[cardId];
  if (!entry) return null;
  return {
    src: entry.src,
    fit: entry.fit ?? "cover",
    objectPosition: entry.objectPosition ?? DEFAULT_POSITION,
    bgClass: entry.bgClass ?? "",
  };
}
