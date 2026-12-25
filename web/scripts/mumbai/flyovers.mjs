// The flyovers of Mumbai, from the bridges on OpenStreetMap: where each comes
// down at either end, as [x, z] in world metres. The bake snaps them to the
// street they run over, moves an end a little where a side street would come
// out against the ramp, and widens the street to pass on either side.
//
// Ramps need about 90 m each, so the short ones reach a little further here
// than they do at a third of their real length. `under` names the street below
// where the map only knows the flyover's own name.

const WEH = "Western Express Highway",
  EEH = "Eastern Express Highway",
  AMBEDKAR = "Dr Babasaheb Ambedkar Marg",
  GHODBUNDER = "Thane Ghodbunder Road";

export const FLYOVERS = [
  // The island city.
  ["J. J. Flyover", [374, -349], [292, -1056], "Mohammed Ali Road"],
  ["Eastern Freeway", [675, -845], [1968, -3319], "Port Road"],
  ["Eastern Freeway", [2178, -3421], [2622, -3639], "Anik Wadala Road"],
  ["Eastern Freeway", [2982, -3920], [3171, -4640], "Anik Panjarpol Road"],
  ["Byculla Flyover", [313, -1260], [345, -1544], AMBEDKAR],
  ["Lalbaug Flyover", [355, -1611], [492, -2372], AMBEDKAR],
  ["Hindmata Flyover", [532, -2548], [672, -2801], AMBEDKAR],
  ["Dadar TT Flyover", [726, -2885], [897, -3130], AMBEDKAR],
  ["King's Circle Flyover", [930, -3180], [1205, -3528], AMBEDKAR],
  ["Sion Hospital Flyover", [1228, -3592], [1302, -3769], AMBEDKAR],
  ["Sion Flyover", [1354, -3879], [1566, -4183], "Sion Panvel Highway"],
  ["Senapati Bapat Flyover", [57, -2178], [172, -2413], "Senapati Bapat Marg"],
  ["Elphinstone Flyover", [207, -2477], [432, -2840], "Senapati Bapat Marg"],
  // The Western Express Highway.
  ["Kalanagar Flyover", [752, -4345], [801, -4729], WEH],
  ["Vakola Flyover", [811, -5041], [790, -5505], WEH],
  ["Airport Flyover", [941, -5826], [1058, -6048], WEH],
  ["Andheri Flyover", [1048, -6319], [1129, -6831], WEH],
  ["JVLR Flyover", [1093, -7524], [1142, -7816], WEH],
  ["Aarey Flyover", [1202, -8344], [1236, -8619], WEH],
  ["Dindoshi Flyover", [1247, -8726], [1217, -9079], WEH],
  ["Times of India Flyover", [1222, -9250], [1251, -9526], WEH],
  ["Mahindra Flyover", [1311, -9784], [1544, -10087], WEH],
  ["National Park Flyover", [1573, -10220], [1441, -10637], WEH],
  ["Kashimira Flyover", [1897, -12281], [2268, -12573], WEH],
  // Across the suburbs.
  [
    "Santa Cruz – Chembur Link Road Flyover",
    [966, -5122],
    [1727, -5173],
    "Santa Cruz – Chembur Link Road",
  ],
  ["Sahar Elevated Road", [1170, -6163], [1854, -6118], "Sahar Road"],
  ["Gokhale Flyover", [379, -6673], [1060, -6580], "C D Barfiwala Road"],
  // Not the Mrunaltai Gore Flyover: a ramp takes up more ground here than there
  // is, and it would come down on the Western line. Ram Mandir Road has gates.
  ["Veer Savarkar Flyover", [656, -8812], [948, -8806], "M G Road"],
  ["C S Link Road Flyover", [1071, -11930], [1416, -11904], "C S Link Road"],
  ["L and T Flyover", [2367, -7038], [2571, -6982], "Adi Sankaracharya Marg"],
  // The Eastern Express Highway and the road to Vashi.
  ["Kurla Junction Flyover", [2144, -4418], [2330, -4571], EEH],
  ["Amar Mahal Flyover", [2600, -4766], [2690, -4838], EEH],
  ["Ghatkopar Flyover", [3346, -5410], [3486, -5594], EEH],
  ["Vikhroli Flyover", [3779, -6317], [3876, -6577], EEH],
  ["Kanjurmarg Flyover", [3993, -6873], [4073, -7076], EEH],
  ["Teen Hath Naka Flyover", [4947, -9230], [4899, -9449], EEH],
  ["Nitin-Cadbury Junction Flyover", [4878, -9681], [5181, -10030], EEH],
  [
    "Ghatkopar - Mankhurd Link Road Flyover",
    [3200, -4680],
    [3957, -4315],
    "Ghatkopar - Mankhurd Link Road",
  ],
  ["BARC Flyover", [3402, -4017], [3604, -4093], "Sion Panvel Highway"],
  ["Mankhurd Flyover", [3755, -4207], [4089, -4327], "Sion Panvel Highway"],
  // Thane.
  ["Kapurbawdi Flyover", [5534, -10203], [5412, -10520], GHODBUNDER],
  ["Manpada Flyover", [5360, -11012], [5340, -11157], GHODBUNDER],
  ["Patlipada Flyover", [5344, -11401], [5312, -11554], GHODBUNDER],
  ["Waghbil Flyover", [5244, -11667], [5161, -11876], GHODBUNDER],
  ["Kasarvadavali Flyover", [5008, -12275], [4874, -12454], GHODBUNDER],
].map(([name, from, to, under]) => ({ name, from, to, under }));
