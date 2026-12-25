import type { Level, Question } from '../shared/games/trivia'
import type { TopicId } from '../shared/games/trivia-topics'

/**
 * Trivia's questions, kept on the server so the answers never reach a player's page early.
 * One a line: question | answer | three wrong answers | the Wikipedia page that backs it up.
 * Pick facts that don't change, and wrong answers someone could believe.
 * Add new ones at the end of a block: tables remember what they have had by its place in the list.
 */
const LINES: Record<TopicId, Record<Level, string>> = {
  general: {
    hard: `
Which letter doesn’t appear in any US state name? | Q | J | X | Z | U.S. state
What is the dot over a lowercase i called? | Tittle | Serif | Cedilla | Caron | Tittle
How many squares of every size are there on a chessboard? | 204 | 64 | 128 | 285 | Square pyramidal number
What is the plastic tip of a shoelace called? | Aglet | Ferrule | Grommet | Eyelet | Aglet
What is a group of owls called? | A parliament | A murder | A convocation | A charm | Owl
How many dots are there on a pair of standard dice? | 42 | 36 | 48 | 21 | Dice
Which country’s flag is the only national flag that isn’t a rectangle or a square? | Nepal | Bhutan | Switzerland | Qatar | Flag of Nepal
What does a cooper make? | Barrels | Wheels | Candles | Copper pots | Cooper (profession)
What is triskaidekaphobia a fear of? | The number 13 | Black cats | Thunder | Mirrors | Triskaidekaphobia
What does a numismatist collect? | Coins | Stamps | Postcards | Butterflies | Numismatics
What number is the Roman numeral CDXLIV? | 444 | 464 | 644 | 446 | Roman numerals
What color is an airliner’s “black box”? | Orange | Black | Yellow | Red | Flight recorder
In the NATO alphabet, which word comes right after Quebec? | Romeo | Sierra | Papa | Tango | NATO phonetic alphabet
What does an anemometer measure? | Wind speed | Air pressure | Humidity | Rainfall | Anemometer
What does the QR in “QR code” stand for? | Quick Response | Query Result | Quality Record | Quadrant Reader | QR code
How many cards are in a standard tarot deck? | 78 | 72 | 56 | 64 | Tarot
What did the S in Harry S. Truman’s name stand for? | Nothing | Samuel | Stephen | Scott | Harry S. Truman
What is a baby puffin called? | A puffling | A squab | A chicklet | A kit | Puffin
What was Google’s search engine first called? | BackRub | Googol | PageFinder | WebCrawler | History of Google
Which Latin word does “lb”, for pounds, come from? | Libra | Libera | Libellus | Labrum | Pound (mass)
What is a group of crows called? | A murder | A gaggle | A colony | A brood | Crow
How many sides does a dodecagon have? | 12 | 10 | 20 | 11 | Dodecagon
What is ailurophobia a fear of? | Cats | Dogs | Birds | Mice | Ailurophobia
What does a philatelist collect? | Stamps | Coins | Keys | Medals | Philately
What does a farrier do? | Shoes horses | Shears sheep | Tans leather | Thatches roofs | Farrier
In American English, how many zeros are in one trillion? | 12 | 9 | 10 | 15 | Trillion
What is the birthstone for July? | Ruby | Sapphire | Emerald | Topaz | Birthstone
Which language does “RSVP” come from? | French | Latin | Italian | Spanish | RSVP
What is a baby swan called? | A cygnet | A gosling | A squab | A poult | Swan
What is the fifth letter of the Greek alphabet? | Epsilon | Delta | Zeta | Eta | Epsilon
Which sign of the zodiac is the only one that isn’t a living thing? | Libra | Aquarius | Sagittarius | Capricorn | Libra (astrology)
Which metal is the traditional gift for a 10th wedding anniversary? | Tin | Silver | Copper | Bronze | Wedding anniversary
How many points is the letter Q worth in English Scrabble? | 10 | 8 | 5 | 12 | Scrabble letter distributions
How many spaces are there on a standard Monopoly board? | 40 | 36 | 42 | 48 | Monopoly (game)
What do the letters SOS officially stand for? | Nothing | Save Our Souls | Save Our Ship | Send Out Sailors | SOS
What color is vermilion? | Red | Green | Purple | Blue | Vermilion
Which two colors does chartreuse sit between? | Yellow and green | Red and purple | Blue and green | Orange and pink | Chartreuse (color)
What is a female fox called? | A vixen | A sow | A doe | A jill | Red fox
What is a group of flamingos called? | A flamboyance | A siege | A charm | A covey | Flamingo
What does a campanologist study? | Bells | Caves | Bees | Wine | Campanology
How many faces does an icosahedron have? | 20 | 12 | 24 | 30 | Icosahedron
What is the international dialing code for the United Kingdom? | +44 | +33 | +49 | +61 | Telephone numbers in the United Kingdom
Which company makes the Post-it Note? | 3M | Staples | Avery | Bic | Post-it note
Which country does Lego come from? | Denmark | Sweden | Germany | Netherlands | The Lego Group
Which Norse god is Wednesday named after? | Odin | Thor | Loki | Tyr | Wednesday
What do you call a word like “buzz” that sounds like what it means? | Onomatopoeia | Alliteration | Oxymoron | Hyperbole | Onomatopoeia
How many minutes are there in a week? | 10,080 | 8,640 | 7,200 | 11,520 | Week
What is the smallest prime number? | 2 | 1 | 3 | 0 | Prime number
In poker, which of these hands beats a full house? | Four of a kind | A flush | A straight | Three of a kind | List of poker hands
What is a baby hare called? | A leveret | A kit | A cub | A joey | Hare`,
    expert: `
Which number, spelled out in English, has its letters in alphabetical order? | Forty | Eighty | Fifty | Twelve | 40 (number)
What is another name for the # symbol? | Octothorpe | Ampersand | Guillemet | Virgule | Number sign
What is the ¶ symbol called? | Pilcrow | Interrobang | Asterism | Tilde | Pilcrow
What does a vexillologist study? | Flags | Coats of arms | Bells | Handwriting | Vexillology
What is the ÷ symbol called? | Obelus | Vinculum | Solidus | Caret | Obelus
Which company began as Blue Ribbon Sports? | Nike | Adidas | Reebok | Puma | Nike, Inc.
How many different first moves can White make in chess? | 20 | 16 | 18 | 24 | Shannon number
What is the smell of rain on dry earth called? | Petrichor | Sillage | Ozone | Apricity | Petrichor
What is the smooth area between your eyebrows called? | Glabella | Tragus | Columella | Canthus | Glabella
What is the white crescent at the base of a fingernail called? | Lunula | Cuticle | Areola | Hyponychium | Lunula (anatomy)
What does a tegestologist collect? | Beer mats | Matchboxes | Teapots | Wine labels | Coaster
Which US state can be typed using only one row of a QWERTY keyboard? | Alaska | Ohio | Iowa | Utah | QWERTY
In 1974, what was the first product sold by scanning its barcode? | Chewing gum | A can of soup | A box of cereal | A bar of soap | Universal Product Code
What is the national animal of Scotland? | The unicorn | The red deer | The golden eagle | The lion | National symbols of Scotland
How many tiles are in a double-six domino set? | 28 | 24 | 32 | 36 | Dominoes
Who created the language Esperanto? | L. L. Zamenhof | Johann Schleyer | Otto Jespersen | J. R. R. Tolkien | Esperanto
Which fabric is named after the French city of Nîmes? | Denim | Damask | Muslin | Calico | Denim
In Morse code, which letter is a single dot? | E | T | A | I | Morse code
Which birds are you looking at if you see an “unkindness”? | Ravens | Magpies | Vultures | Gulls | Common raven
Which card is nicknamed the suicide king? | King of hearts | King of spades | King of clubs | King of diamonds | King (playing card)
What is Barbie’s middle name? | Millicent | Margaret | Dorothy | Elizabeth | Barbie
What is the infinity symbol also called? | Lemniscate | Trefoil | Cardioid | Ouroboros | Infinity symbol
Which punctuation mark joins a question mark and an exclamation point? | Interrobang | Pilcrow | Guillemet | Obelisk | Interrobang
What is the metal band that holds an eraser on a pencil called? | Ferrule | Collet | Bezel | Aglet | Ferrule
What is the Japanese art of mending broken pottery with gold? | Kintsugi | Ikebana | Raku | Maki-e | Kintsugi
What is a group of ferrets called? | A business | A clowder | A sleuth | A labor | Ferret
What is coulrophobia a fear of? | Clowns | Crowds | Dolls | Snakes | Coulrophobia
How many different five-card poker hands can be dealt from one deck? | 2,598,960 | 311,875,200 | 1,326 | 133,784,560 | Poker probability
“Quarantine” comes from a Venetian word for how many days? | 40 | 14 | 30 | 21 | Quarantine
What is a pangram? | A sentence using every letter | A word with no vowels | A word with two meanings | A sentence with no letter E | Pangram
How many zeros does a googol have? | 100 | 1,000 | 50 | 64 | Googol
Which was the first .com domain ever registered, in 1985? | symbolics.com | ibm.com | apple.com | xerox.com | Symbolics
Which marsupial has fingerprints that look almost human? | Koala | Wombat | Kangaroo | Tasmanian devil | Fingerprint
What does an arctophile collect? | Teddy bears | Snow globes | Antique maps | Compasses | Teddy bear
What is an ornamental holder for a hot cup with no handle called? | A zarf | A trivet | A samovar | A cloche | Zarf
In heraldry, what color is “gules”? | Red | Blue | Black | Green | Gules
What are the two dots over the i in “naïve” called? | Diaeresis | Circumflex | Macron | Cedilla | Diaeresis (diacritic)
Which modern chess piece took the place of the old “ferz”? | The queen | The bishop | The rook | The knight | Ferz
How many tiles are in an English Scrabble set? | 100 | 98 | 104 | 120 | Scrabble
Which US coin shows Monticello on the back? | The nickel | The dime | The quarter | The penny | Nickel (United States coin)
Whose portrait is on the US $50 bill? | Ulysses S. Grant | Andrew Jackson | Alexander Hamilton | Benjamin Franklin | United States fifty-dollar bill
What is the Michelin Man’s real name? | Bibendum | Pneumo | Maurice | Radial | Michelin Man
What do linguists call a language with no known relatives, such as Basque? | An isolate | A creole | A pidgin | A dialect | Basque language
What is the oldest university in the English-speaking world? | Oxford | Cambridge | St Andrews | Harvard | University of Oxford
Which two letters have an arrow hidden between them in the FedEx logo? | E and x | F and e | e and d | d and E | FedEx
What was the first toy advertised on American television? | Mr. Potato Head | Slinky | Barbie | Etch A Sketch | Mr. Potato Head
What did Nintendo make when it was founded in 1889? | Playing cards | Board games | Toy trains | Music boxes | Nintendo
What do the I and K in IKEA stand for? | The founder’s name | Two Swedish towns | “Interior” and “kitchen” | The founder’s children | IKEA
What does it mean to defenestrate someone? | Throw them out of a window | Take away their title | Lock them in a tower | Shave their head | Defenestration
Which knot makes a fixed loop at the end of a rope? | Bowline | Clove hitch | Sheet bend | Reef knot | Bowline`,
  },
  science: {
    hard: `
Which element has the symbol W? | Tungsten | Titanium | Tin | Vanadium | Tungsten
Which planet takes the longest to spin around once? | Venus | Mercury | Neptune | Uranus | Venus
How many bones does a typical adult human have? | 206 | 198 | 212 | 226 | Human skeleton
Which gas is the third most common in dry air? | Argon | Carbon dioxide | Neon | Helium | Atmosphere of Earth
What is the smallest bone in the human body? | The stapes | The incus | The malleus | The hyoid | Stapes
What is the largest internal organ in the human body? | The liver | The lungs | The brain | The stomach | Liver
What unit measures electrical resistance? | Ohm | Farad | Henry | Weber | Ohm
What is the largest moon in the Solar System? | Ganymede | Titan | Callisto | Triton | Ganymede (moon)
How many hearts does an octopus have? | 3 | 2 | 8 | 1 | Octopus
Which of these mammals lays eggs? | Echidna | Wombat | Pangolin | Aardvark | Echidna
In DNA, which base pairs with adenine? | Thymine | Cytosine | Guanine | Uracil | DNA
Which element has the symbol K? | Potassium | Krypton | Calcium | Phosphorus | Potassium
Which part of the brain does most to control balance and coordination? | Cerebellum | Hippocampus | Thalamus | Amygdala | Cerebellum
At what temperature do Celsius and Fahrenheit read the same? | −40 | −32 | 0 | −18 | Fahrenheit
About how long does sunlight take to reach Earth? | 8 minutes | 3 minutes | 20 minutes | 43 minutes | Sunlight
What is the lightest metal? | Lithium | Aluminum | Magnesium | Sodium | Lithium
What is the study of fungi called? | Mycology | Phycology | Bryology | Myology | Mycology
Which gas smells of rotten eggs? | Hydrogen sulfide | Methane | Ammonia | Carbon monoxide | Hydrogen sulfide
What is absolute zero in degrees Celsius? | −273.15 | −459.67 | −196 | −300 | Absolute zero
What does an entomologist study? | Insects | Word origins | Reptiles | Fossils | Entomology
Which element has the symbol Sn? | Tin | Antimony | Strontium | Selenium | Tin
Which element has the symbol Hg? | Mercury | Silver | Hafnium | Holmium | Mercury (element)
Which organ makes bile? | The liver | The gallbladder | The pancreas | The stomach | Bile
Which planet is tipped so far over that it spins on its side? | Uranus | Neptune | Saturn | Venus | Uranus
What is it called when a solid turns straight into a gas? | Sublimation | Evaporation | Deposition | Condensation | Sublimation (phase transition)
How many chromosomes does a human body cell normally have? | 46 | 23 | 48 | 44 | Chromosome
Where in the body is the cochlea? | The inner ear | The eye | The throat | The knee | Cochlea
Which blood type is called the universal donor for red blood cells? | O negative | AB positive | O positive | A negative | Blood type
Which part of a cell makes most of its chemical energy? | Mitochondria | Nucleus | Ribosomes | Golgi apparatus | Mitochondrion
What is the chemical name for baking soda? | Sodium bicarbonate | Sodium carbonate | Sodium chloride | Calcium carbonate | Sodium bicarbonate
Who worked out the three laws of planetary motion? | Johannes Kepler | Isaac Newton | Galileo Galilei | Tycho Brahe | Kepler's laws of planetary motion
Roughly how fast does light travel in a vacuum? | 300,000 km/s | 150,000 km/s | 30,000 km/s | 3,000,000 km/s | Speed of light
Which unit of power is named after a Scottish engineer? | Watt | Volt | Joule | Ampere | Watt
What is the pH of pure water at room temperature? | 7 | 0 | 5.5 | 14 | PH
Which planet is less dense than water? | Saturn | Jupiter | Uranus | Mars | Saturn
Which vitamin prevents scurvy? | Vitamin C | Vitamin D | Vitamin A | Vitamin B12 | Scurvy
What is the largest living lizard? | Komodo dragon | Nile monitor | Green iguana | Gila monster | Komodo dragon
Which bird is the fastest in a dive? | Peregrine falcon | Golden eagle | Common swift | Gyrfalcon | Peregrine falcon
How many teeth does an adult have, counting wisdom teeth? | 32 | 28 | 30 | 36 | Human tooth
Which is the only mammal that can truly fly? | The bat | The flying squirrel | The sugar glider | The colugo | Bat
What do you call plants losing water vapor through their leaves? | Transpiration | Photosynthesis | Osmosis | Germination | Transpiration
Which layer of the atmosphere is closest to the ground? | Troposphere | Stratosphere | Mesosphere | Thermosphere | Troposphere
What type of rock is marble? | Metamorphic | Igneous | Sedimentary | Volcanic | Marble
How many moons does Mars have? | 2 | 1 | 0 | 4 | Moons of Mars
Which planet has the hottest surface? | Venus | Mercury | Mars | Jupiter | Venus
What does a herpetologist study? | Reptiles and amphibians | Viruses | Birds | Skin | Herpetology
How many legs does a lobster have, counting the pair with the big claws? | 10 | 8 | 6 | 12 | Lobster
Which animal family does the orca belong to? | Dolphins | Porpoises | Sharks | Seals | Orca
Who discovered penicillin in 1928? | Alexander Fleming | Louis Pasteur | Jonas Salk | Joseph Lister | Penicillin
Which two metals make bronze? | Copper and tin | Copper and zinc | Iron and nickel | Tin and lead | Bronze`,
    expert: `
Which element was spotted in the Sun before it was found on Earth? | Helium | Neon | Argon | Hydrogen | Helium
Which physicist is element 109 named after? | Lise Meitner | Marie Curie | Emmy Noether | Enrico Fermi | Meitnerium
What is the most common element in Earth’s crust? | Oxygen | Silicon | Iron | Aluminum | Abundance of elements in Earth's crust
Which planet has the shortest day? | Jupiter | Saturn | Neptune | Mercury | Jupiter
Which moon has a thick atmosphere and lakes of liquid methane? | Titan | Europa | Io | Enceladus | Titan (moon)
Which metal makes an octopus’s blood blue? | Copper | Cobalt | Iron | Zinc | Hemocyanin
What is the softest mineral on the Mohs scale? | Talc | Gypsum | Calcite | Fluorite | Mohs scale
Who proposed the theory of continental drift in 1912? | Alfred Wegener | Charles Lyell | Harry Hess | James Hutton | Continental drift
What is the SI unit of luminous intensity? | Candela | Lumen | Lux | Tesla | Candela
Which hormone does the pineal gland make? | Melatonin | Cortisol | Insulin | Thyroxine | Pineal gland
Which particle did James Chadwick discover in 1932? | The neutron | The electron | The positron | The proton | James Chadwick
Which organ contains the islets of Langerhans? | The pancreas | The liver | The kidneys | The spleen | Pancreatic islets
Who is the only person to win Nobel Prizes in two different sciences? | Marie Curie | Linus Pauling | John Bardeen | Frederick Sanger | Marie Curie
Roughly how fast must you go to escape Earth’s gravity from its surface? | 11.2 km/s | 7.9 km/s | 9.8 km/s | 15.4 km/s | Escape velocity
Which star is closest to the Sun? | Proxima Centauri | Sirius | Barnard’s Star | Vega | Proxima Centauri
How many pairs of cranial nerves do humans have, by the usual count? | 12 | 10 | 8 | 14 | Cranial nerves
What do you call animals that are most active at dawn and dusk? | Crepuscular | Diurnal | Nocturnal | Estival | Crepuscular animal
Which acid takes its name from the Latin word for ant? | Formic acid | Acetic acid | Citric acid | Lactic acid | Formic acid
Which volcanic rock is light enough to float on water? | Pumice | Basalt | Obsidian | Granite | Pumice
Mendeleev predicted “eka-silicon”. What do we call it now? | Germanium | Gallium | Scandium | Selenium | Germanium
Roughly what is the half-life of carbon-14? | 5,700 years | 1,600 years | 24,000 years | 700,000 years | Carbon-14
What is the junction where one nerve cell signals to the next called? | Synapse | Axon | Dendrite | Ganglion | Synapse
Which metal has the highest melting point? | Tungsten | Platinum | Titanium | Iridium | Tungsten
What is the densest naturally occurring element? | Osmium | Lead | Gold | Uranium | Osmium
Which element is the most electronegative? | Fluorine | Oxygen | Chlorine | Francium | Electronegativity
Who discovered radioactivity in 1896? | Henri Becquerel | Marie Curie | Ernest Rutherford | Wilhelm Röntgen | Henri Becquerel
What is the largest object in the asteroid belt? | Ceres | Vesta | Pallas | Hygiea | Ceres (dwarf planet)
Which moon of Saturn sprays water ice into space from its south pole? | Enceladus | Mimas | Rhea | Iapetus | Enceladus
What is the most volcanically active body in the Solar System? | Io | Venus | Earth | Triton | Io (moon)
What is the tallest known volcano in the Solar System? | Olympus Mons | Mauna Kea | Maat Mons | Arsia Mons | Olympus Mons
Which ocean surrounded the supercontinent Pangaea? | Panthalassa | Iapetus | Rheic | Paratethys | Panthalassa
What are tardigrades nicknamed? | Water bears | Sea pigs | Moss lions | Mud hounds | Tardigrade
Which protein stores oxygen in muscle? | Myoglobin | Keratin | Collagen | Actin | Myoglobin
Which enzyme in saliva breaks down starch? | Amylase | Pepsin | Trypsin | Lactase | Amylase
Where in the body is the scaphoid bone? | The wrist | The knee | The skull | The spine | Scaphoid bone
Which bone in the neck isn’t joined to any other bone? | The hyoid | The atlas | The clavicle | The mandible | Hyoid bone
Which cranial nerve reaches all the way down to the abdomen? | Vagus | Trigeminal | Facial | Hypoglossal | Vagus nerve
Who came up with the uncertainty principle? | Werner Heisenberg | Erwin Schrödinger | Niels Bohr | Paul Dirac | Uncertainty principle
Which particle carries the strong force between quarks? | Gluon | Photon | W boson | Muon | Gluon
How many flavors of quark are there? | 6 | 3 | 4 | 8 | Quark
What is the most abundant metal in Earth’s crust? | Aluminum | Iron | Calcium | Magnesium | Abundance of elements in Earth's crust
What is the main ore of aluminum? | Bauxite | Hematite | Galena | Cinnabar | Bauxite
What makes a siren’s pitch drop as it passes you? | The Doppler effect | The Coriolis effect | The Bernoulli effect | The Tyndall effect | Doppler effect
At the end of which period did most dinosaurs die out? | Cretaceous | Jurassic | Triassic | Permian | Cretaceous–Paleogene extinction event
Which scale rates the strength of tornadoes? | Enhanced Fujita | Saffir–Simpson | Beaufort | Mercalli | Enhanced Fujita scale
What is the boundary around a black hole that nothing can escape? | Event horizon | Photon sphere | Accretion disk | Roche limit | Event horizon
What is the ring of icy bodies beyond Neptune called? | The Kuiper belt | The Oort cloud | The asteroid belt | The Van Allen belt | Kuiper belt
Which doctor tested a cowpox vaccine on his gardener’s eight-year-old son in 1796? | Edward Jenner | Louis Pasteur | Robert Koch | John Snow | Edward Jenner
Who won the first Nobel Prize in Physics? | Wilhelm Röntgen | Marie Curie | Albert Einstein | Max Planck | Nobel Prize in Physics
What is the greatest mass a stable white dwarf can have, in solar masses? | About 1.4 | About 0.5 | About 3 | About 8 | Chandrasekhar limit`,
  },
  geography: {
    hard: `
Counting overseas territories, which country has the most time zones? | France | Russia | United States | United Kingdom | Time in France
What is the capital of Kazakhstan? | Astana | Almaty | Tashkent | Bishkek | Kazakhstan
What is the largest desert on Earth, counting cold ones? | Antarctica | The Sahara | The Arabian | The Gobi | Desert
Which river runs through Vienna, Budapest and Belgrade? | The Danube | The Rhine | The Elbe | The Vistula | Danube
Which country used to be known as Abyssinia? | Ethiopia | Eritrea | Sudan | Somalia | Ethiopian Empire
What is the deepest lake in the world? | Lake Baikal | Lake Tanganyika | Lake Superior | Crater Lake | Lake Baikal
Which sea has no land coastline at all? | The Sargasso Sea | The Tasman Sea | The Coral Sea | The Caribbean Sea | Sargasso Sea
What is the capital of Morocco? | Rabat | Casablanca | Marrakesh | Fez | Morocco
What is the longest mountain range on land? | The Andes | The Himalayas | The Rockies | The Urals | Andes
Which country completely surrounds Lesotho? | South Africa | Botswana | Namibia | Zimbabwe | Lesotho
What is the largest island in the Mediterranean? | Sicily | Sardinia | Cyprus | Crete | Sicily
What was Istanbul called before it was Constantinople? | Byzantium | Troy | Ephesus | Nicaea | Istanbul
Which country’s capital is Ljubljana? | Slovenia | Slovakia | Latvia | Croatia | Ljubljana
Which country is Mount Kilimanjaro in? | Tanzania | Kenya | Uganda | Ethiopia | Mount Kilimanjaro
Which US state borders exactly one other state? | Maine | Florida | Washington | Rhode Island | Maine
Which country does Easter Island belong to? | Chile | Peru | Ecuador | France | Easter Island
What is the largest landlocked country in the world? | Kazakhstan | Mongolia | Chad | Bolivia | Landlocked country
Which country is home to Angel Falls, the world’s tallest waterfall? | Venezuela | Brazil | Zambia | Guyana | Angel Falls
What is the capital of New Zealand? | Wellington | Auckland | Christchurch | Hamilton | New Zealand
Which country is the ancient city of Petra in? | Jordan | Egypt | Syria | Lebanon | Petra
What is the capital of Turkey? | Ankara | Istanbul | Izmir | Antalya | Ankara
What is the capital of Brazil? | Brasília | Rio de Janeiro | São Paulo | Salvador | Brasília
What is the capital of Vietnam? | Hanoi | Ho Chi Minh City | Da Nang | Huế | Hanoi
In which city does Switzerland’s government sit? | Bern | Zurich | Geneva | Basel | Bern
What is the capital of Nigeria? | Abuja | Lagos | Kano | Ibadan | Abuja
What is the capital of Pakistan? | Islamabad | Karachi | Lahore | Rawalpindi | Islamabad
What is the smallest US state by area? | Rhode Island | Delaware | Connecticut | New Jersey | Rhode Island
Which two countries share the world’s longest international border? | Canada and the United States | Russia and Kazakhstan | Argentina and Chile | China and Mongolia | Canada–United States border
Which river runs through Baghdad? | The Tigris | The Euphrates | The Jordan | The Karun | Baghdad
Which river forms part of the border between the US and Mexico? | Rio Grande | Pecos | Arkansas | Sabine | Rio Grande
What is the largest lake in Africa by area? | Lake Victoria | Lake Tanganyika | Lake Malawi | Lake Chad | Lake Victoria
What is the largest country in Africa by area? | Algeria | Sudan | DR Congo | Libya | Algeria
What is the second-largest island in the world? | New Guinea | Borneo | Madagascar | Baffin Island | New Guinea
Which strait separates Spain from Morocco? | Gibraltar | Bosporus | Hormuz | Messina | Strait of Gibraltar
Which country’s flag has a cedar tree on it? | Lebanon | Cyprus | Syria | Jordan | Flag of Lebanon
Which US state is the Grand Canyon in? | Arizona | Nevada | Utah | Colorado | Grand Canyon
Which ocean are the Maldives in? | Indian | Pacific | Atlantic | Southern | Maldives
What is the currency of Poland? | Złoty | Euro | Koruna | Forint | Polish złoty
Which country used to be called Siam? | Thailand | Cambodia | Laos | Myanmar | Thailand
Which country used to be called Ceylon? | Sri Lanka | Bangladesh | Indonesia | Malaysia | Sri Lanka
Which country are the ruins of Carthage in? | Tunisia | Libya | Algeria | Italy | Carthage
What is the highest mountain in the Alps? | Mont Blanc | The Matterhorn | Monte Rosa | The Eiger | Mont Blanc
Which city lies at the foot of Table Mountain? | Cape Town | Durban | Johannesburg | Windhoek | Table Mountain
Which country is Angkor Wat in? | Cambodia | Thailand | Vietnam | Laos | Angkor Wat
What is the northernmost capital of a sovereign country? | Reykjavík | Helsinki | Oslo | Tallinn | Reykjavík
Which US state has the longest coastline? | Alaska | Florida | California | Hawaii | List of U.S. states and territories by coastline
What is the longest river in Asia? | The Yangtze | The Yellow River | The Mekong | The Ganges | Yangtze
Which sea lies between Greece and Turkey? | The Aegean | The Ionian | The Adriatic | The Tyrrhenian | Aegean Sea
Which of the Great Lakes lies entirely inside the United States? | Lake Michigan | Lake Erie | Lake Huron | Lake Ontario | Lake Michigan
Which tiny country sits between France and Spain? | Andorra | Monaco | San Marino | Liechtenstein | Andorra`,
    expert: `
Which two countries are surrounded only by landlocked countries? | Liechtenstein and Uzbekistan | Luxembourg and Mongolia | Andorra and Bhutan | San Marino and Laos | Landlocked country
What is the capital of Burkina Faso? | Ouagadougou | Bamako | Niamey | Lomé | Burkina Faso
What is the capital of Bhutan? | Thimphu | Paro | Punakha | Kathmandu | Bhutan
Which country is named after a woman who really lived? | Saint Lucia | Dominica | Grenada | Barbados | Saint Lucia
How many countries border Germany? | 9 | 7 | 8 | 10 | Germany
Which country borders both the Caspian Sea and the Persian Gulf? | Iran | Iraq | Azerbaijan | Turkmenistan | Iran
What is the driest desert on Earth outside the polar regions? | The Atacama | The Namib | The Gobi | The Mojave | Atacama Desert
Which country used to be called Dahomey? | Benin | Togo | Ghana | Mali | Benin
Which two South American countries don’t border Brazil? | Chile and Ecuador | Chile and Peru | Ecuador and Uruguay | Bolivia and Paraguay | Brazil
Which US state capital has the fewest people? | Montpelier | Pierre | Augusta | Juneau | Montpelier, Vermont
What is the capital of Myanmar? | Naypyidaw | Yangon | Mandalay | Bago | Naypyidaw
Which island is shared by three countries? | Borneo | New Guinea | Timor | Hispaniola | Borneo
Which strait separates New Zealand’s North and South Islands? | Cook Strait | Bass Strait | Foveaux Strait | Torres Strait | Cook Strait
What is the highest mountain in the Americas? | Aconcagua | Denali | Chimborazo | Huascarán | Aconcagua
Which country’s only land neighbor is Senegal? | The Gambia | Guinea-Bissau | Mauritania | Sierra Leone | The Gambia
What is the capital of Suriname? | Paramaribo | Georgetown | Cayenne | Port of Spain | Suriname
Which country is Timbuktu in? | Mali | Niger | Chad | Mauritania | Timbuktu
Which country’s capital is Nukuʻalofa? | Tonga | Samoa | Fiji | Vanuatu | Tonga
Which Central American country has no Pacific coast? | Belize | Honduras | Guatemala | Nicaragua | Belize
Which river is the longest in Europe? | The Volga | The Danube | The Dnieper | The Rhine | Volga
Which capital city stands near the mouth of the Tagus? | Lisbon | Madrid | Rome | Rabat | Tagus
What is the capital of Mongolia? | Ulaanbaatar | Hohhot | Bishkek | Dushanbe | Ulaanbaatar
What is the capital of Eritrea? | Asmara | Djibouti | Mogadishu | Khartoum | Asmara
What is the capital of Azerbaijan? | Baku | Tbilisi | Yerevan | Ashgabat | Baku
What is the capital of Madagascar? | Antananarivo | Toamasina | Maputo | Moroni | Antananarivo
What is the capital of Belize? | Belmopan | Belize City | San Ignacio | Managua | Belmopan
What is the capital of Fiji? | Suva | Nadi | Apia | Port Vila | Suva
What is the capital of Moldova? | Chișinău | Tiraspol | Minsk | Skopje | Chișinău
What is the capital of Palau? | Ngerulmud | Koror | Majuro | Palikir | Ngerulmud
How many African countries are members of the United Nations? | 54 | 48 | 50 | 57 | List of sovereign states and dependent territories in Africa
What is the highest mountain in Antarctica? | Mount Vinson | Mount Erebus | Mount Sidley | Mount Kirkpatrick | Vinson Massif
Which African country has Spanish as an official language? | Equatorial Guinea | Gabon | Cape Verde | Angola | Equatorial Guinea
Which country is Kaliningrad part of? | Russia | Poland | Lithuania | Belarus | Kaliningrad
Which country is Ushuaia, “the city at the end of the world”, in? | Argentina | Chile | South Africa | New Zealand | Ushuaia
Which country does the island of Bornholm belong to? | Denmark | Sweden | Germany | Finland | Bornholm
What is the largest island in Canada? | Baffin Island | Victoria Island | Ellesmere Island | Newfoundland | Baffin Island
Which country is crossed by both the equator and the Tropic of Capricorn? | Brazil | Indonesia | Kenya | Australia | Brazil
Which country has Romansh as a national language? | Switzerland | Romania | Italy | Austria | Romansh language
Lake Titicaca lies on the border of Peru and which other country? | Bolivia | Chile | Ecuador | Brazil | Lake Titicaca
The lowest land on Earth lies on the shore of which body of water? | The Dead Sea | The Caspian Sea | Lake Assal | The Salton Sea | Dead Sea
Which strait lies between Sumatra and the Malay Peninsula? | Malacca | Sunda | Lombok | Makassar | Strait of Malacca
Which desert covers much of Botswana? | The Kalahari | The Namib | The Danakil | The Nubian | Kalahari Desert
Which country’s name goes back to the Portuguese for “lioness mountains”? | Sierra Leone | Cameroon | Senegal | Eritrea | Sierra Leone
Which national capital borders two other countries? | Bratislava | Vienna | Budapest | Luxembourg City | Bratislava
Which country’s flag shows an AK-47 rifle? | Mozambique | Angola | Zimbabwe | Guinea-Bissau | Flag of Mozambique
Which US state’s flag has a different picture on each side? | Oregon | Nevada | Idaho | Vermont | Flag of Oregon
What is the largest of the Canary Islands? | Tenerife | Gran Canaria | Fuerteventura | Lanzarote | Canary Islands
What is the longest river in Australia? | The Murray | The Darling | The Murrumbidgee | The Swan | Murray River
Which country used to be called Northern Rhodesia? | Zambia | Zimbabwe | Malawi | Botswana | Zambia
Which sea does the Volga flow into? | The Caspian Sea | The Black Sea | The Sea of Azov | The Baltic Sea | Volga`,
  },
  history: {
    hard: `
Which empire did Suleiman the Magnificent rule? | Ottoman | Safavid | Mughal | Byzantine | Suleiman the Magnificent
In which year did the Berlin Wall come down? | 1989 | 1987 | 1991 | 1985 | Berlin Wall
Who was the first Roman emperor? | Augustus | Julius Caesar | Nero | Tiberius | Augustus
Who was US president when World War II ended? | Harry S. Truman | Franklin D. Roosevelt | Dwight D. Eisenhower | Herbert Hoover | Harry S. Truman
Which conflict was fought between the houses of Lancaster and York? | The Wars of the Roses | The Hundred Years’ War | The English Civil War | The Barons’ War | Wars of the Roses
Where did Napoleon die in exile? | Saint Helena | Elba | Corsica | Malta | Napoleon
Which country sold Alaska to the United States? | Russia | Britain | Canada | France | Alaska Purchase
Whose assassination in Sarajevo helped start World War I? | Franz Ferdinand | Franz Joseph I | Wilhelm II | Nicholas II | Assassination of Archduke Franz Ferdinand
What kind of animal was the first to orbit Earth? | A dog | A chimpanzee | A monkey | A mouse | Laika
Who was the first woman in space? | Valentina Tereshkova | Sally Ride | Svetlana Savitskaya | Mae Jemison | Valentina Tereshkova
Which people built Machu Picchu? | The Inca | The Maya | The Aztecs | The Olmecs | Machu Picchu
Who led the Soviet Union during the Cuban Missile Crisis? | Nikita Khrushchev | Joseph Stalin | Leonid Brezhnev | Georgy Malenkov | Cuban Missile Crisis
What was the code name for the Allied invasion of Normandy? | Operation Overlord | Operation Barbarossa | Operation Market Garden | Operation Torch | Operation Overlord
Who was the youngest person to become US president? | Theodore Roosevelt | John F. Kennedy | Bill Clinton | Ulysses S. Grant | Theodore Roosevelt
How long did the Hundred Years’ War last? | 116 years | 100 years | 99 years | 87 years | Hundred Years' War
What did the Rosetta Stone help people read? | Egyptian hieroglyphs | Linear B | Maya glyphs | Norse runes | Rosetta Stone
Which grandson of Genghis Khan founded China’s Yuan dynasty? | Kublai Khan | Batu Khan | Möngke Khan | Hulagu Khan | Kublai Khan
Which Roman wall crosses northern England? | Hadrian’s Wall | The Antonine Wall | Offa’s Dyke | The Aurelian Wall | Hadrian's Wall
Which country was first to give women the vote in national elections, in 1893? | New Zealand | Finland | Australia | Norway | Women's suffrage in New Zealand
Who was Britain’s prime minister when World War II began? | Neville Chamberlain | Winston Churchill | Stanley Baldwin | Clement Attlee | Neville Chamberlain
In which year did the Titanic sink? | 1912 | 1910 | 1914 | 1905 | Sinking of the Titanic
Which ancient wonder stood in Alexandria? | The lighthouse | The colossus | The hanging gardens | The mausoleum | Lighthouse of Alexandria
Who wrote the Ninety-five Theses? | Martin Luther | John Calvin | Jan Hus | Erasmus | Ninety-five Theses
Which English king agreed to Magna Carta in 1215? | John | Henry III | Richard I | Edward I | Magna Carta
Which people built Chichén Itzá? | The Maya | The Aztecs | The Inca | The Olmecs | Chichen Itza
Who was the second person to walk on the Moon? | Buzz Aldrin | Michael Collins | Pete Conrad | Alan Shepard | Buzz Aldrin
Which disease caused the Black Death? | Plague | Smallpox | Cholera | Typhus | Black Death
Who was the last active pharaoh of Egypt? | Cleopatra | Nefertiti | Hatshepsut | Tutankhamun | Cleopatra
Which battle ended Napoleon’s rule in 1815? | Waterloo | Austerlitz | Leipzig | Trafalgar | Battle of Waterloo
Who surrendered to Ulysses S. Grant at Appomattox? | Robert E. Lee | Stonewall Jackson | Jefferson Davis | Joseph E. Johnston | Battle of Appomattox Court House
Who shot Abraham Lincoln? | John Wilkes Booth | Lee Harvey Oswald | Charles Guiteau | Leon Czolgosz | Assassination of Abraham Lincoln
In which year did India become independent from Britain? | 1947 | 1945 | 1950 | 1939 | Partition of India
Who was the first emperor of a unified China? | Qin Shi Huang | Kublai Khan | Emperor Wu of Han | Puyi | Qin Shi Huang
Who was England’s “Nine Days’ Queen”? | Lady Jane Grey | Anne Boleyn | Mary I | Catherine Howard | Lady Jane Grey
Who was Henry VIII’s first wife? | Catherine of Aragon | Anne Boleyn | Jane Seymour | Catherine Parr | Wives of Henry VIII
Who led the Bolsheviks when they seized power in 1917? | Vladimir Lenin | Alexander Kerensky | Nikita Khrushchev | Lavrentiy Beria | October Revolution
Which ship carried the Pilgrims to America in 1620? | Mayflower | Santa María | Golden Hind | Endeavour | Mayflower
Who was the first European to reach India by sailing around Africa? | Vasco da Gama | Bartolomeu Dias | Christopher Columbus | Ferdinand Magellan | Vasco da Gama
What did the Montgolfier brothers send into the sky in 1783? | A hot-air balloon | A glider | A rocket | A kite with a passenger | Montgolfier brothers
In which city was John F. Kennedy assassinated? | Dallas | Houston | Austin | New Orleans | Assassination of John F. Kennedy
Which country did Germany invade on September 1, 1939? | Poland | France | Belgium | Norway | Invasion of Poland
In which US state was the first atomic bomb tested? | New Mexico | Nevada | Utah | Arizona | Trinity (nuclear test)
Which nurse was known as “the Lady with the Lamp”? | Florence Nightingale | Clara Barton | Edith Cavell | Mary Seacole | Florence Nightingale
In which war was the Battle of the Somme? | World War I | World War II | The Crimean War | The Franco-Prussian War | Battle of the Somme
On which day of March was Julius Caesar assassinated? | The 15th | The 1st | The 20th | The 31st | Assassination of Julius Caesar
Which empire’s capital was Tenochtitlan? | Aztec | Inca | Maya | Olmec | Tenochtitlan
Which French king was known as the Sun King? | Louis XIV | Louis XVI | Henry IV | Francis I | Louis XIV
Who was the first woman to fly solo across the Atlantic? | Amelia Earhart | Bessie Coleman | Amy Johnson | Harriet Quimby | Amelia Earhart
Which amendment to the US Constitution abolished slavery? | The 13th | The 14th | The 15th | The 19th | Thirteenth Amendment to the United States Constitution
Which city-state led the war against Athens in the Peloponnesian War? | Sparta | Troy | Argos | Syracuse | Peloponnesian War`,
    expert: `
Britain’s 1896 war, over in under an hour, was against whom? | Zanzibar | Ashanti | Oman | Burma | Anglo-Zanzibar War
Which 1494 treaty split new lands between Spain and Portugal? | Tordesillas | Utrecht | Westphalia | Verdun | Treaty of Tordesillas
Which dynasty built most of the Great Wall you can visit today? | Ming | Qin | Han | Tang | Great Wall of China
Which English king was killed at the Battle of Hastings? | Harold Godwinson | Edward the Confessor | Æthelred the Unready | Cnut | Battle of Hastings
What ended the Thirty Years’ War in 1648? | The Peace of Westphalia | The Peace of Augsburg | The Peace of Utrecht | The Peace of Lodi | Thirty Years' War
In which year did Constantinople fall to the Ottomans? | 1453 | 1492 | 1415 | 1389 | Fall of Constantinople
Who was the first US president to serve two terms that weren’t back to back? | Grover Cleveland | Benjamin Harrison | Andrew Johnson | Chester A. Arthur | Grover Cleveland
Which city was the Confederate capital for most of the American Civil War? | Richmond | Atlanta | Charleston | New Orleans | Confederate States of America
At which battle in 216 BC did Hannibal crush a larger Roman army? | Cannae | Zama | Trebia | Lake Trasimene | Battle of Cannae
Who completed the first voyage around the world after Magellan was killed? | Juan Sebastián Elcano | Vasco da Gama | Amerigo Vespucci | Bartolomeu Dias | Juan Sebastián Elcano
Which country did the Soviet Union fight in the Winter War of 1939? | Finland | Poland | Estonia | Norway | Winter War
What was China’s last imperial dynasty? | Qing | Ming | Yuan | Song | Qing dynasty
Who was the first Tudor king of England? | Henry VII | Henry VIII | Edward VI | Richard III | Henry VII of England
Which archaeologist found Tutankhamun’s tomb? | Howard Carter | Heinrich Schliemann | Flinders Petrie | Arthur Evans | Howard Carter
What was the first US space station called? | Skylab | Mir | Freedom | Salyut 1 | Skylab
Which emperor issued the Edict of Milan with Licinius, tolerating Christianity? | Constantine | Theodosius I | Diocletian | Julian | Edict of Milan
Who was the first president of India? | Rajendra Prasad | Jawaharlal Nehru | Mahatma Gandhi | Vallabhbhai Patel | Rajendra Prasad
Which ship rescued the Titanic’s survivors? | Carpathia | Californian | Olympic | Lusitania | RMS Carpathia
Which queen led the Iceni in revolt against Rome? | Boudica | Cartimandua | Zenobia | Matilda | Boudica
Which war did the 1618 Defenestration of Prague set off? | The Thirty Years’ War | The Seven Years’ War | The Hussite Wars | The Great Northern War | Defenestrations of Prague
At which 1066 battle did Harald Hardrada die, weeks before Hastings? | Stamford Bridge | Bosworth | Edington | Maldon | Battle of Stamford Bridge
Which 1571 sea battle did the Holy League win against the Ottomans? | Lepanto | Actium | Salamis | Navarino | Battle of Lepanto
Which Russian ruler won the Battle of Poltava? | Peter the Great | Ivan the Terrible | Catherine the Great | Alexander I | Battle of Poltava
Who was the last Byzantine emperor? | Constantine XI Palaiologos | Alexios I Komnenos | Justinian II | Basil II | Constantine XI Palaiologos
Which emperor’s edict of 380 made Christianity Rome’s official religion? | Theodosius I | Constantine | Diocletian | Hadrian | Edict of Thessalonica
In which year was the Battle of Agincourt? | 1415 | 1346 | 1356 | 1314 | Battle of Agincourt
Which 1918 treaty took Russia out of World War I? | Brest-Litovsk | Versailles | Trianon | Sèvres | Treaty of Brest-Litovsk
Which US president was never elected president or vice president? | Gerald Ford | Andrew Johnson | Lyndon B. Johnson | Chester A. Arthur | Gerald Ford
Who was the first prime minister of Israel? | David Ben-Gurion | Golda Meir | Menachem Begin | Chaim Weizmann | David Ben-Gurion
In which year did Rome destroy Carthage? | 146 BC | 44 BC | 216 BC | 264 BC | Third Punic War
Which queen of Palmyra broke away from Rome? | Zenobia | Boudica | Dido | Berenice | Zenobia
Where did Alan Turing work on breaking Enigma? | Bletchley Park | Porton Down | Los Alamos | Fort Halstead | Bletchley Park
Which leader of the Haitian Revolution died in a French prison? | Toussaint Louverture | Jean-Jacques Dessalines | Henri Christophe | Alexandre Pétion | Toussaint Louverture
In which war was the Charge of the Light Brigade? | The Crimean War | The Boer War | The Peninsular War | The Zulu War | Charge of the Light Brigade
Which treaty made Gibraltar British in 1713? | Utrecht | Ghent | Vienna | Amiens | Gibraltar
Which female pharaoh’s temple stands at Deir el-Bahari? | Hatshepsut | Nefertiti | Cleopatra | Nefertari | Hatshepsut
Which pharaoh replaced Egypt’s gods with the worship of the Aten? | Akhenaten | Ramesses II | Khufu | Thutmose III | Akhenaten
Who became the first king of a united Italy in 1861? | Victor Emmanuel II | Umberto I | Charles Albert | Ferdinand II | Victor Emmanuel II
Who was the first chancellor of the German Empire? | Otto von Bismarck | Paul von Hindenburg | Leo von Caprivi | Bernhard von Bülow | Otto von Bismarck
Which people sacked Rome in 410? | The Visigoths | The Vandals | The Huns | The Lombards | Sack of Rome (410)
Which English king was killed at the Battle of Bosworth Field? | Richard III | Henry VI | Edward IV | Richard II | Battle of Bosworth Field
Which state was first to ratify the US Constitution? | Delaware | Pennsylvania | Virginia | New Jersey | Delaware
Which spacecraft made the first soft landing on the Moon? | Luna 9 | Surveyor 1 | Luna 2 | Ranger 7 | Luna 9
Who was the first secretary-general of the United Nations? | Trygve Lie | Dag Hammarskjöld | U Thant | Kurt Waldheim | Trygve Lie
At which battle did Ethiopia defeat Italy in 1896? | Adwa | Omdurman | Isandlwana | El Alamein | Battle of Adwa
Which Babylonian king’s laws are carved on a stone pillar in the Louvre? | Hammurabi | Nebuchadnezzar II | Sargon | Nabonidus | Code of Hammurabi
Which Persian king did Alexander the Great defeat at Gaugamela? | Darius III | Xerxes I | Cyrus the Great | Artaxerxes II | Battle of Gaugamela
Which shogunate fell in the Meiji Restoration? | Tokugawa | Ashikaga | Kamakura | Toyotomi | Meiji Restoration
Which battle was the bloodiest single day of the American Civil War? | Antietam | Gettysburg | Shiloh | Chickamauga | Battle of Antietam
Who wrote “Common Sense”, published in 1776? | Thomas Paine | Thomas Jefferson | Benjamin Franklin | John Adams | Common Sense`,
  },
  movies: {
    hard: `
Who directed “Parasite” (2019)? | Bong Joon Ho | Park Chan-wook | Hirokazu Kore-eda | Kim Jee-woon | Parasite (2019 film)
What was Disney’s first full-length animated film? | Snow White and the Seven Dwarfs | Pinocchio | Fantasia | Bambi | Snow White and the Seven Dwarfs (1937 film)
Who wrote the music for “Star Wars”? | John Williams | Hans Zimmer | Jerry Goldsmith | James Horner | Star Wars (film)
Which film has the line “Here’s looking at you, kid”? | Casablanca | Citizen Kane | The Maltese Falcon | The Big Sleep | Casablanca (film)
Who directed “2001: A Space Odyssey”? | Stanley Kubrick | Ridley Scott | Steven Spielberg | George Lucas | 2001: A Space Odyssey
What is the hotel in “The Shining” called? | The Overlook | The Bates | The Great Northern | The Grand Budapest | The Shining (film)
Who played Hannibal Lecter in “The Silence of the Lambs”? | Anthony Hopkins | Brian Cox | Mads Mikkelsen | Ben Kingsley | The Silence of the Lambs (film)
Who has won the most Oscars for acting? | Katharine Hepburn | Meryl Streep | Jack Nicholson | Daniel Day-Lewis | Katharine Hepburn
What is the name of Rocky’s wife? | Adrian | Marie | Gloria | Connie | Adrian Balboa
Which of these 1994 films won Best Picture? | Forrest Gump | Pulp Fiction | The Shawshank Redemption | Quiz Show | Forrest Gump
Which studio made “Spirited Away”? | Studio Ghibli | Toei Animation | Madhouse | Gainax | Spirited Away
Which city is “Blade Runner” set in? | Los Angeles | New York | Tokyo | Chicago | Blade Runner
Who played the young Vito Corleone in “The Godfather Part II”? | Robert De Niro | Al Pacino | James Caan | Joe Pesci | The Godfather Part II
What is the name of the ship in “Alien”? | Nostromo | Sulaco | Prometheus | Event Horizon | Alien (film)
What is Jack Sparrow’s ship called? | Black Pearl | Flying Dutchman | Queen Anne’s Revenge | Interceptor | Jack Sparrow
Who directed “Get Out”? | Jordan Peele | Ryan Coogler | Barry Jenkins | Spike Lee | Get Out
Who played James Bond in the most films made by Eon? | Roger Moore | Sean Connery | Daniel Craig | Pierce Brosnan | List of James Bond films
Which candy does Elliott use to lure E.T.? | Reese’s Pieces | M&M’s | Skittles | Junior Mints | Reese's Pieces
What is “Rosebud” in “Citizen Kane”? | A sled | A horse | A boat | A doll | Citizen Kane
What is the mean kid next door called in “Toy Story”? | Sid | Andy | Al | Lenny | Toy Story
Who directed “Jaws”? | Steven Spielberg | George Lucas | Brian De Palma | William Friedkin | Jaws (film)
Which film has the line “You can’t handle the truth!”? | A Few Good Men | The Firm | JFK | Philadelphia | A Few Good Men
Which film has the line “Frankly, my dear, I don’t give a damn”? | Gone with the Wind | The African Queen | Rebecca | Now, Voyager | Gone with the Wind (film)
What is the computer in “2001: A Space Odyssey” called? | HAL 9000 | WOPR | Skynet | Mother | HAL 9000
Who played the Joker in “The Dark Knight”? | Heath Ledger | Jack Nicholson | Joaquin Phoenix | Jared Leto | The Dark Knight
Who directed “Vertigo”? | Alfred Hitchcock | Billy Wilder | Orson Welles | Otto Preminger | Vertigo (film)
What color pill does Neo take in “The Matrix”? | Red | Blue | Green | White | The Matrix
Who is the voice of Woody in “Toy Story”? | Tom Hanks | Tim Allen | Billy Crystal | John Goodman | Toy Story
What is the kingdom in “Frozen” called? | Arendelle | Corona | DunBroch | Genovia | Frozen (2013 film)
How fast must the DeLorean go to travel through time in “Back to the Future”? | 88 mph | 77 mph | 99 mph | 121 mph | Back to the Future
Who played Ellen Ripley in “Alien”? | Sigourney Weaver | Linda Hamilton | Jamie Lee Curtis | Karen Allen | Alien (film)
What was Pixar’s first feature film? | Toy Story | A Bug’s Life | Monsters, Inc. | Finding Nemo | Pixar
In which Tarantino film is a movie theater full of Nazi leaders set on fire? | Inglourious Basterds | Jackie Brown | Django Unchained | Reservoir Dogs | Inglourious Basterds
What is the volleyball in “Cast Away” called? | Wilson | Spalding | Chuck | Noland | Cast Away
Who played Maximus in “Gladiator”? | Russell Crowe | Gerard Butler | Mel Gibson | Eric Bana | Gladiator (2000 film)
Who played Gollum in “The Lord of the Rings” films? | Andy Serkis | Ian Holm | Brad Dourif | Billy Boyd | Gollum
Who played Mary Poppins in the 1964 film? | Julie Andrews | Audrey Hepburn | Deborah Kerr | Petula Clark | Mary Poppins (film)
Who starred as Holly Golightly in “Breakfast at Tiffany’s”? | Audrey Hepburn | Grace Kelly | Marilyn Monroe | Natalie Wood | Breakfast at Tiffany's (film)
What was the first James Bond film made by Eon? | Dr. No | Goldfinger | From Russia with Love | Thunderball | Dr. No (film)
Who directed “The Grand Budapest Hotel”? | Wes Anderson | Paul Thomas Anderson | Noah Baumbach | Spike Jonze | The Grand Budapest Hotel
Who directed “La La Land”? | Damien Chazelle | Barry Jenkins | Baz Luhrmann | Tom Hooper | La La Land
Which film won Best Picture after “La La Land” was announced by mistake? | Moonlight | Arrival | Hidden Figures | Manchester by the Sea | Moonlight (2016 film)
What is the island in “Jurassic Park” called? | Isla Nublar | Skull Island | Isla de Muerta | Amity Island | Jurassic Park (film)
Who played Clarice Starling in “The Silence of the Lambs”? | Jodie Foster | Julianne Moore | Michelle Pfeiffer | Holly Hunter | The Silence of the Lambs (film)
Which film is about the mysterious crime lord Keyser Söze? | The Usual Suspects | Heat | L.A. Confidential | Miller’s Crossing | The Usual Suspects
Which Christopher Nolan film follows a man who can’t form new memories? | Memento | Inception | Insomnia | The Prestige | Memento (film)
What is the heroine of “The Princess Bride” called? | Buttercup | Rosalind | Isabeau | Sorsha | The Princess Bride (film)
Who played Dr. Frank-N-Furter in “The Rocky Horror Picture Show”? | Tim Curry | Meat Loaf | Richard O’Brien | Barry Bostwick | The Rocky Horror Picture Show
Who directed “Goodfellas”? | Martin Scorsese | Francis Ford Coppola | Brian De Palma | Sergio Leone | Goodfellas
What is the first rule of Fight Club? | You do not talk about Fight Club | Only two guys to a fight | No shirts, no shoes | One fight at a time | Fight Club`,
    expert: `
What is the only X-rated film to win Best Picture? | Midnight Cowboy | A Clockwork Orange | Last Tango in Paris | The French Connection | Midnight Cowboy
Which film won the very first Oscar for Outstanding Picture? | Wings | The Jazz Singer | Metropolis | Ben-Hur | Wings (1927 film)
Who directed “The Seventh Seal”? | Ingmar Bergman | Federico Fellini | Carl Theodor Dreyer | Andrei Tarkovsky | The Seventh Seal
Which film shares the record of 11 Oscars with “Ben-Hur” and “Titanic”? | The Return of the King | Gone with the Wind | West Side Story | The Last Emperor | The Lord of the Rings: The Return of the King
Who was the first woman to win the Oscar for Best Director? | Kathryn Bigelow | Jane Campion | Sofia Coppola | Chloé Zhao | Kathryn Bigelow
Which Kurosawa film was remade as “The Magnificent Seven”? | Seven Samurai | Yojimbo | Rashomon | Ran | Seven Samurai
Who directed the 1927 film “Metropolis”? | Fritz Lang | F. W. Murnau | Robert Wiene | G. W. Pabst | Metropolis (1927 film)
Who is the youngest person to win a competitive Oscar? | Tatum O’Neal | Anna Paquin | Jodie Foster | Haley Joel Osment | Tatum O'Neal
How many characters does Peter Sellers play in “Dr. Strangelove”? | 3 | 2 | 4 | 5 | Dr. Strangelove
Who is killed in the shower in “Psycho”? | Marion Crane | Lila Crane | Melanie Daniels | Madeleine Elster | Psycho (1960 film)
What was Hitchcock’s first film in color? | Rope | Rear Window | Vertigo | Dial M for Murder | Rope (film)
Who plays Harry Lime in “The Third Man”? | Orson Welles | Joseph Cotten | Trevor Howard | James Mason | The Third Man
Which film ends with the line “Well, nobody’s perfect”? | Some Like It Hot | The Apartment | Sunset Boulevard | Sabrina | Some Like It Hot
Which actor died while “Gladiator” was being filmed? | Oliver Reed | Richard Harris | Derek Jacobi | David Hemmings | Gladiator (2000 film)
Which year is “Soylent Green”, made in 1973, set in? | 2022 | 1999 | 2001 | 2050 | Soylent Green
Who wrote “Chinatown”? | Robert Towne | William Goldman | Paul Schrader | Paddy Chayefsky | Chinatown (1974 film)
Who plays Bill in “Kill Bill”? | David Carradine | Michael Madsen | Gordon Liu | Christopher Walken | Kill Bill: Volume 2
Who wrote the music for “The Good, the Bad and the Ugly”? | Ennio Morricone | Nino Rota | Bernard Herrmann | Elmer Bernstein | The Good, the Bad and the Ugly
Which film won the first Oscar for Best Animated Feature? | Shrek | Monsters, Inc. | Ice Age | Spirited Away | Academy Award for Best Animated Feature
Which state is most of “Fargo” set in? | Minnesota | North Dakota | Wisconsin | Montana | Fargo (1996 film)
What did the crew of “Jaws” nickname the mechanical shark? | Bruce | Walter | Quint | Jonah | Jaws (film)
Who directed “Breathless” (1960)? | Jean-Luc Godard | François Truffaut | Alain Resnais | Louis Malle | Breathless (1960 film)
Who directed “La Dolce Vita”? | Federico Fellini | Michelangelo Antonioni | Luchino Visconti | Sergio Leone | La Dolce Vita
Who directed “Bicycle Thieves”? | Vittorio De Sica | Roberto Rossellini | Pier Paolo Pasolini | Federico Fellini | Bicycle Thieves
Who directed the 1979 film “Stalker”? | Andrei Tarkovsky | Sergei Bondarchuk | Elem Klimov | Sergei Parajanov | Stalker (1979 film)
Which film is famous for its massacre on the Odessa Steps? | Battleship Potemkin | October | Strike | Alexander Nevsky | Battleship Potemkin
Which 1927 film brought synchronized speech to feature films? | The Jazz Singer | Sunrise | Wings | Metropolis | The Jazz Singer
Who wrote “Citizen Kane” with Orson Welles? | Herman J. Mankiewicz | Ben Hecht | Joseph L. Mankiewicz | Dalton Trumbo | Citizen Kane
Who directed “Rosemary’s Baby”? | Roman Polanski | William Friedkin | Nicolas Roeg | John Cassavetes | Rosemary's Baby (film)
What is Humphrey Bogart’s character in “Casablanca” called? | Rick Blaine | Sam Spade | Victor Laszlo | Louis Renault | Casablanca (film)
Which was the first color film to win the Oscar for Best Picture? | Gone with the Wind | An American in Paris | Around the World in 80 Days | Gigi | Gone with the Wind (film)
Who was the first person to win an acting Oscar after their death? | Peter Finch | Heath Ledger | James Dean | Spencer Tracy | Peter Finch
How many times did Alfred Hitchcock win the Oscar for Best Director? | None | Once | Twice | Three times | Alfred Hitchcock
Who wrote the music for “Psycho”? | Bernard Herrmann | Max Steiner | Dimitri Tiomkin | Alfred Newman | Psycho (1960 film)
Whose poster is the first to go up in Andy’s cell in “The Shawshank Redemption”? | Rita Hayworth | Marilyn Monroe | Raquel Welch | Ava Gardner | The Shawshank Redemption
Which test picks out replicants in “Blade Runner”? | Voight-Kampff | Turing | Rorschach | Kobayashi Maru | Blade Runner
What was Stanley Kubrick’s last film? | Eyes Wide Shut | Full Metal Jacket | Barry Lyndon | The Shining | Stanley Kubrick
Which Coen brothers film won Best Picture? | No Country for Old Men | Fargo | True Grit | The Big Lebowski | Coen brothers
What is the Dude’s real first name in “The Big Lebowski”? | Jeffrey | Walter | Theodore | Larry | The Big Lebowski
Who played Count Orlok in “Nosferatu” (1922)? | Max Schreck | Bela Lugosi | Conrad Veidt | Emil Jannings | Nosferatu
Which Hayao Miyazaki film stars a pilot with the face of a pig? | Porco Rosso | The Wind Rises | Castle in the Sky | Howl’s Moving Castle | Porco Rosso
Who won an Oscar for playing Aileen Wuornos in “Monster”? | Charlize Theron | Hilary Swank | Halle Berry | Christina Ricci | Monster (2003 film)
What was the first film released with a PG-13 rating? | Red Dawn | Gremlins | Dune | The Karate Kid | Red Dawn
Who directed “Do the Right Thing”? | Spike Lee | John Singleton | Mario Van Peebles | Melvin Van Peebles | Do the Right Thing
Who directed “In the Mood for Love”? | Wong Kar-wai | Ang Lee | Zhang Yimou | John Woo | In the Mood for Love
Who directed “Pan’s Labyrinth”? | Guillermo del Toro | Alfonso Cuarón | Alejandro G. Iñárritu | Pedro Almodóvar | Pan's Labyrinth
What is Robert De Niro’s character in “Taxi Driver” called? | Travis Bickle | Rupert Pupkin | Jake LaMotta | Max Cady | Taxi Driver
Which country is the 2002 film “City of God” set in? | Brazil | Colombia | Mexico | Argentina | City of God (2002 film)
In which town is Bill Murray trapped in “Groundhog Day”? | Punxsutawney | Bedford Falls | Hill Valley | Haddonfield | Groundhog Day (film)
Who was the first Black performer to win an Oscar? | Hattie McDaniel | Sidney Poitier | Dorothy Dandridge | Louis Gossett Jr. | Hattie McDaniel`,
  },
  music: {
    hard: `
Which band released “Rumours” in 1977? | Fleetwood Mac | Eagles | Heart | Steely Dan | Rumours (album)
What was the first music video shown on MTV? | Video Killed the Radio Star | Money for Nothing | Girls on Film | Bohemian Rhapsody | Video Killed the Radio Star
How many strings does a violin have? | 4 | 5 | 6 | 3 | Violin
Who composed “The Four Seasons”? | Antonio Vivaldi | J. S. Bach | George Frideric Handel | Arcangelo Corelli | The Four Seasons (Vivaldi)
Who played bass in Queen? | John Deacon | Roger Taylor | John Paul Jones | John Entwistle | Queen (band)
Who wrote “I Will Always Love You”? | Dolly Parton | Whitney Houston | Linda Ronstadt | Carole King | I Will Always Love You
What was Freddie Mercury’s birth name? | Farrokh Bulsara | Steven Georgiou | Arnold Dorsey | Harry Webb | Freddie Mercury
What was Elton John’s birth name? | Reginald Dwight | David Jones | Gordon Sumner | Vincent Furnier | Elton John
Which Beatle wrote “Here Comes the Sun”? | George Harrison | Paul McCartney | John Lennon | Ringo Starr | Here Comes the Sun
Who was Led Zeppelin’s drummer? | John Bonham | Keith Moon | Ginger Baker | Nick Mason | Led Zeppelin
In sheet music, what does “piano” tell you to do? | Play softly | Play slowly | Play loudly | Play smoothly | Dynamics (music)
Who composed “The Magic Flute”? | Mozart | Beethoven | Rossini | Verdi | The Magic Flute
Which song won Eurovision for ABBA in 1974? | Waterloo | Dancing Queen | Mamma Mia | Fernando | Waterloo (ABBA song)
Which rapper’s real name is Shawn Carter? | Jay-Z | Nas | 50 Cent | Ludacris | Jay-Z
What is the best-selling album of all time? | Thriller | Back in Black | The Dark Side of the Moon | The Bodyguard | List of best-selling albums
Which instrument is Miles Davis famous for playing? | Trumpet | Saxophone | Piano | Double bass | Miles Davis
Which band does Thom Yorke sing in? | Radiohead | Muse | Blur | Travis | Thom Yorke
How many keys does a standard piano have? | 88 | 76 | 92 | 84 | Piano
Which musical is the song “Memory” from? | Cats | Evita | Les Misérables | The Phantom of the Opera | Memory (Cats song)
In sheet music, what does “allegro” mean? | Fast | Slow | Loud | Gradually | Tempo
Which band recorded “Hotel California”? | Eagles | Fleetwood Mac | America | The Doors | Hotel California
Who recorded “Purple Haze”? | Jimi Hendrix | Eric Clapton | Jim Morrison | Carlos Santana | Purple Haze
Who composed “Swan Lake”? | Tchaikovsky | Prokofiev | Stravinsky | Rimsky-Korsakov | Swan Lake
Who composed “The Planets”? | Gustav Holst | Edward Elgar | Benjamin Britten | Ralph Vaughan Williams | The Planets
How many strings does a standard bass guitar have? | 4 | 5 | 6 | 3 | Bass guitar
Who drummed on most of Nirvana’s “Nevermind”? | Dave Grohl | Krist Novoselic | Pat Smear | Taylor Hawkins | Nevermind
Which band released “The Joshua Tree”? | U2 | R.E.M. | Simple Minds | INXS | The Joshua Tree
What was the last studio album the Beatles released? | Let It Be | Abbey Road | The White Album | Revolver | Let It Be (album)
Which singer is nicknamed “The Boss”? | Bruce Springsteen | Bob Seger | Tom Petty | John Mellencamp | Bruce Springsteen
Who wrote and first recorded “Respect”? | Otis Redding | Aretha Franklin | Sam Cooke | Ray Charles | Respect (song)
What is the lowest male singing voice called? | Bass | Baritone | Tenor | Countertenor | Bass (voice type)
Which family of instruments is the saxophone in? | Woodwind | Brass | Percussion | Strings | Saxophone
In sheet music, what does “forte” tell you to do? | Play loudly | Play softly | Play quickly | Play slowly | Dynamics (music)
Which country does the band a-ha come from? | Norway | Sweden | Denmark | Iceland | A-ha
Who released the album “21”? | Adele | Amy Winehouse | Duffy | Lily Allen | 21 (Adele album)
Which rapper’s real name is Marshall Mathers? | Eminem | Mac Miller | Macklemore | Vanilla Ice | Eminem
Which singer was born Stefani Germanotta? | Lady Gaga | Katy Perry | Kesha | Pink | Lady Gaga
Which singer was born Robert Zimmerman? | Bob Dylan | Neil Diamond | Barry Manilow | Lou Reed | Bob Dylan
Who was Led Zeppelin’s guitarist? | Jimmy Page | Jeff Beck | Ritchie Blackmore | Tony Iommi | Led Zeppelin
How many symphonies did Beethoven complete? | 9 | 7 | 5 | 12 | Ludwig van Beethoven
Which musical is the song “Defying Gravity” from? | Wicked | Rent | Hairspray | Kinky Boots | Defying Gravity (song)
Who wrote the musical “Hamilton”? | Lin-Manuel Miranda | Stephen Sondheim | Jason Robert Brown | Stephen Schwartz | Hamilton (musical)
Who released the 1977 album “Exodus” with the Wailers? | Bob Marley | Peter Tosh | Jimmy Cliff | Burning Spear | Exodus (Bob Marley and the Wailers album)
In which city was Motown Records founded? | Detroit | Memphis | Chicago | Philadelphia | Motown
In which US state was the 1969 Woodstock festival held? | New York | California | Massachusetts | Pennsylvania | Woodstock
Which Pink Floyd album has a prism on its cover? | The Dark Side of the Moon | Wish You Were Here | The Wall | Animals | The Dark Side of the Moon
Which album did Michael Jackson release right after “Thriller”? | Bad | Dangerous | Off the Wall | Invincible | Bad (album)
Which instrument is Yo-Yo Ma famous for playing? | Cello | Violin | Piano | Viola | Yo-Yo Ma
Which Russian instrument has a triangular body and three strings? | Balalaika | Bouzouki | Bandura | Gusli | Balalaika
What do you call singing with no instruments playing? | A cappella | Falsetto | Bel canto | Recitative | A cappella`,
    expert: `
How many black keys are on a standard piano? | 36 | 35 | 32 | 40 | Piano
Which drummer did Ringo Starr replace in the Beatles? | Pete Best | Stuart Sutcliffe | Rory Storm | Billy Preston | Pete Best
Who composed “Rhapsody in Blue”? | George Gershwin | Aaron Copland | Leonard Bernstein | Duke Ellington | Rhapsody in Blue
Which Beethoven symphony is known as the “Pastoral”? | The Sixth | The Third | The Fourth | The Seventh | Symphony No. 6 (Beethoven)
Which minor key has no sharps or flats in its key signature? | A minor | E minor | D minor | C minor | A minor
Who composed the opera “Tosca”? | Giacomo Puccini | Giuseppe Verdi | Gioachino Rossini | Gaetano Donizetti | Tosca
Which band backed Prince on “Purple Rain”? | The Revolution | The New Power Generation | The Time | The Family | Purple Rain (album)
How many strings does a full concert harp usually have? | 47 | 36 | 52 | 40 | Pedal harp
Which band did the rest of Joy Division form after Ian Curtis died? | New Order | Depeche Mode | The Cure | Bauhaus | Joy Division
Which Bob Dylan album opens with “Like a Rolling Stone”? | Highway 61 Revisited | Blonde on Blonde | Bringing It All Back Home | Blood on the Tracks | Highway 61 Revisited
Who wrote “Nothing Compares 2 U”? | Prince | Sinéad O’Connor | David Bowie | Stevie Wonder | Nothing Compares 2 U
Who was the first woman in the Rock and Roll Hall of Fame? | Aretha Franklin | Tina Turner | Janis Joplin | Diana Ross | Aretha Franklin
Who wrote the jazz standard “Take Five”? | Paul Desmond | Dave Brubeck | John Coltrane | Thelonious Monk | Take Five
Which founding member left Pink Floyd in 1968? | Syd Barrett | Roger Waters | Richard Wright | Nick Mason | Syd Barrett
Which of these did Erik Satie compose? | Gymnopédies | Clair de lune | Boléro | Für Elise | Gymnopédies
What do you call a group of nine musicians? | A nonet | An octet | A dectet | A septet | Nonet (music)
Who wrote the music for “Peer Gynt”? | Edvard Grieg | Jean Sibelius | Carl Nielsen | Antonín Dvořák | Peer Gynt (Grieg)
Which city names David Bowie’s trilogy of “Low”, “Heroes” and “Lodger”? | Berlin | Vienna | Paris | Prague | Berlin Trilogy
Which instrument did Charlie Parker mainly play? | Alto saxophone | Trumpet | Clarinet | Trombone | Charlie Parker
What is the lowest female singing voice called? | Contralto | Mezzo-soprano | Soprano | Baritone | Contralto
Who composed “The Rite of Spring”? | Igor Stravinsky | Sergei Prokofiev | Dmitri Shostakovich | Sergei Rachmaninoff | The Rite of Spring
Who composed “Boléro”? | Maurice Ravel | Claude Debussy | Georges Bizet | Gabriel Fauré | Boléro
Who composed the opera “The Barber of Seville”, first staged in 1816? | Gioachino Rossini | Mozart | Giuseppe Verdi | Vincenzo Bellini | The Barber of Seville
Which opera is the “Toreador Song” from? | Carmen | Don Giovanni | Rigoletto | Aida | Toreador Song
How many operas make up Wagner’s “Ring” cycle? | 4 | 3 | 5 | 6 | Der Ring des Nibelungen
Who wrote “Hallelujah”, first released in 1984? | Leonard Cohen | Jeff Buckley | John Cale | Bob Dylan | Hallelujah (Leonard Cohen song)
Who plays the guitar solo on the Beatles’ “While My Guitar Gently Weeps”? | Eric Clapton | Paul McCartney | Jimi Hendrix | Jeff Beck | While My Guitar Gently Weeps
Who designed the banana cover for the Velvet Underground’s first album? | Andy Warhol | Roy Lichtenstein | Peter Blake | Keith Haring | The Velvet Underground & Nico
Which Radiohead album came right after “OK Computer”? | Kid A | Amnesiac | The Bends | In Rainbows | Kid A
Which Miles Davis album opens with “So What”? | Kind of Blue | Sketches of Spain | Birth of the Cool | Milestones | Kind of Blue
Who recorded “A Love Supreme”? | John Coltrane | Sonny Rollins | Charles Mingus | Thelonious Monk | A Love Supreme
Which note is a violin’s highest string tuned to? | E | A | G | D | Violin
In sheet music, what does “legato” mean? | Smoothly joined | Short and detached | Getting louder | Very slowly | Legato
What time signature is a waltz usually in? | 3/4 | 4/4 | 2/4 | 5/4 | Waltz (music)
Who composed the “New World” Symphony? | Antonín Dvořák | Bedřich Smetana | Gustav Mahler | Aaron Copland | Symphony No. 9 (Dvořák)
Who composed the “Surprise” Symphony? | Joseph Haydn | Mozart | Franz Schubert | Felix Mendelssohn | Symphony No. 94 (Haydn)
Who was Led Zeppelin’s bassist? | John Paul Jones | John Entwistle | Geezer Butler | Roger Glover | John Paul Jones (musician)
Who was the lead singer of Talking Heads? | David Byrne | Brian Eno | Bryan Ferry | Tom Verlaine | Talking Heads
Which Johnny Cash hit is credited to June Carter and Merle Kilgore? | Ring of Fire | I Walk the Line | Folsom Prison Blues | A Boy Named Sue | Ring of Fire (song)
Who produced “Thriller” with Michael Jackson? | Quincy Jones | Nile Rodgers | Phil Spector | Teddy Riley | Thriller (album)
Which band, formed in London in 1968, did guitarist Robert Fripp lead? | King Crimson | Yes | Jethro Tull | Soft Machine | King Crimson
What was Kate Bush’s first single? | Wuthering Heights | Running Up That Hill | Babooshka | Wow | Wuthering Heights (song)
Which rapper released “Illmatic”? | Nas | Jay-Z | Raekwon | Rakim | Illmatic
Which Kendrick Lamar album won the Pulitzer Prize for Music? | Damn | To Pimp a Butterfly | Good Kid, M.A.A.D City | Section.80 | Damn (Kendrick Lamar album)
Who left a famous Requiem unfinished when he died in 1791? | Mozart | Johannes Brahms | Giuseppe Verdi | Hector Berlioz | Requiem (Mozart)
Who composed “Carmina Burana”, first staged in 1937? | Carl Orff | Richard Strauss | Kurt Weill | Paul Hindemith | Carmina Burana (Orff)
Who composed “4′33″”, in which the players make no sound? | John Cage | Philip Glass | Steve Reich | Karlheinz Stockhausen | 4′33″
Which singer was born Eleanora Fagan? | Billie Holiday | Ella Fitzgerald | Nina Simone | Sarah Vaughan | Billie Holiday
Which instrument is played without touching it? | Theremin | Celesta | Glass harmonica | Mellotron | Theremin
How many semitones are there in an octave? | 12 | 8 | 7 | 10 | Octave`,
  },
  sports: {
    hard: `
What is the standard maximum break in snooker? | 147 | 155 | 180 | 100 | Maximum break
How long is a marathon, in miles? | 26.2 | 25 | 24.8 | 27.5 | Marathon
Which country hosted the first modern Olympics, in 1896? | Greece | France | Great Britain | United States | 1896 Summer Olympics
How many players per side start a rugby union match? | 15 | 13 | 11 | 14 | Rugby union
What surface is the French Open played on? | Clay | Grass | Hard court | Carpet | French Open
How many balls, counting the cue ball, are used in snooker? | 22 | 21 | 16 | 15 | Snooker
What is a perfect score in ten-pin bowling? | 300 | 200 | 250 | 360 | Perfect game (bowling)
Which Korean martial art is an Olympic sport? | Taekwondo | Hapkido | Judo | Karate | Taekwondo
Who has won the most Olympic gold medals? | Michael Phelps | Usain Bolt | Carl Lewis | Mark Spitz | Michael Phelps
How high is a basketball hoop? | 10 feet | 9 feet | 11 feet | 12 feet | Basketball court
Who did Muhammad Ali beat in the “Rumble in the Jungle”? | George Foreman | Joe Frazier | Sonny Liston | Ken Norton | The Rumble in the Jungle
Which trophy goes to the NHL champions? | The Stanley Cup | The Vezina Trophy | The Grey Cup | The Hart Trophy | Stanley Cup
What does the polka-dot jersey mean in the Tour de France? | Best climber | Best sprinter | Best young rider | Race leader | Mountains classification in the Tour de France
How many points is a try worth in rugby union? | 5 | 4 | 6 | 3 | Try (rugby)
In golf, what is two under par on a hole called? | An eagle | A birdie | An albatross | A bogey | Par (score)
How long is an Olympic swimming pool? | 50 meters | 25 meters | 75 meters | 100 meters | Olympic-size swimming pool
Which city hosted the 2000 Summer Olympics? | Sydney | Athens | Atlanta | Barcelona | 2000 Summer Olympics
How many legal balls are in an over in cricket? | 6 | 8 | 5 | 10 | Over (cricket)
Which sport is the Ryder Cup for? | Golf | Tennis | Sailing | Polo | Ryder Cup
In which sport would you do a clean and jerk? | Weightlifting | Wrestling | Rowing | Judo | Clean and jerk
How many players does a volleyball team have on the court? | 6 | 5 | 7 | 8 | Volleyball
What color jersey does the leader of the Giro d’Italia wear? | Pink | Yellow | Red | Green | Giro d'Italia
How many events are there in a heptathlon? | 7 | 5 | 8 | 10 | Heptathlon
In which sport could you bowl a googly? | Cricket | Lawn bowls | Ten-pin bowling | Softball | Googly
In golf, what is one over par on a hole called? | A bogey | A birdie | An eagle | A mulligan | Par (score)
What is the highest score you can get with a single dart? | 60 | 50 | 40 | 180 | Darts
How far apart are the bases in Major League Baseball? | 90 feet | 60 feet | 80 feet | 100 feet | Baseball field
How many points is a touchdown worth, before any extra point? | 6 | 7 | 5 | 3 | Touchdown
How far is it from goal line to goal line in American football? | 100 yards | 120 yards | 110 yards | 90 yards | American football field
Which city hosted the 1936 Summer Olympics? | Berlin | Munich | Los Angeles | London | 1936 Summer Olympics
Who won four gold medals at the 1936 Olympics? | Jesse Owens | Carl Lewis | Ralph Metcalfe | Harrison Dillard | Jesse Owens
Which country does judo come from? | Japan | Korea | China | Thailand | Judo
Which of tennis’s Grand Slam tournaments is still played on grass? | Wimbledon | The US Open | The French Open | The Australian Open | The Championships, Wimbledon
In tennis, what is the score at the first deuce of a game? | 40–40 | 30–30 | 15–15 | 6–6 | Tennis scoring system
What color is the middle ring in the top row of the Olympic rings? | Black | Red | Green | Yellow | Olympic symbols
In which sport do champions win a Lonsdale Belt? | Boxing | Wrestling | Karate | Motor racing | Lonsdale Belt
What is the target on a curling sheet called? | The house | The hack | The crease | The hammer | Curling
How many points is the black ball worth in snooker? | 7 | 6 | 5 | 8 | Snooker
Which golfer is nicknamed the Golden Bear? | Jack Nicklaus | Arnold Palmer | Gary Player | Greg Norman | Jack Nicklaus
Who bit Evander Holyfield’s ear in a 1997 fight? | Mike Tyson | Lennox Lewis | Riddick Bowe | George Foreman | Evander Holyfield vs. Mike Tyson II
Which country’s rugby team is known as the Springboks? | South Africa | Australia | Argentina | Kenya | South Africa national rugby union team
Which three-time Formula One champion died at Imola in 1994? | Ayrton Senna | Alain Prost | Nelson Piquet | Gilles Villeneuve | Death of Ayrton Senna
Which French city hosts a famous 24-hour car race? | Le Mans | Reims | Dijon | Nice | 24 Hours of Le Mans
How many players can an ice hockey team have on the ice, with the goalie? | 6 | 5 | 7 | 11 | Ice hockey
Which team did Michael Jordan win six NBA titles with? | Chicago Bulls | Los Angeles Lakers | Detroit Pistons | Washington Wizards | Michael Jordan
Who broke Major League Baseball’s color line in 1947? | Jackie Robinson | Willie Mays | Satchel Paige | Hank Aaron | Jackie Robinson
In rowing, who steers the boat but doesn’t row? | The cox | The stroke | The bow | The skipper | Coxswain (rowing)
In which event would you see a Fosbury flop? | High jump | Pole vault | Diving | Gymnastics | Fosbury flop
What does a K mean on a baseball scorecard? | A strikeout | A walk | A home run | A stolen base | Strikeout
Which country does capoeira come from? | Brazil | Portugal | Cuba | Colombia | Capoeira`,
    expert: `
Who won the first men’s football World Cup, in 1930? | Uruguay | Argentina | Brazil | Italy | 1930 FIFA World Cup
What is the last event of a decathlon? | 1500 meters | Javelin | High jump | 400 meters | Decathlon
Which heavyweight champion retired unbeaten at 49–0? | Rocky Marciano | Joe Louis | Gene Tunney | Floyd Patterson | Rocky Marciano
Which country did Maradona score his “Hand of God” goal against? | England | West Germany | Belgium | Italy | The Hand of God
Who was first to run a mile in under four minutes? | Roger Bannister | John Landy | Sebastian Coe | Paavo Nurmi | Roger Bannister
Which of these is part of modern pentathlon? | Fencing | Archery | Cycling | Rowing | Modern pentathlon
At which Olympics did Dick Fosbury win gold with his “flop”? | Mexico City 1968 | Munich 1972 | Tokyo 1964 | Montreal 1976 | Dick Fosbury
How wide is a basketball hoop? | 18 inches | 16 inches | 20 inches | 22 inches | Backboard (basketball)
How many points did Wilt Chamberlain score in his record game? | 100 | 81 | 92 | 73 | Wilt Chamberlain's 100-point game
Which woman has won the most Grand Slam singles titles in tennis? | Margaret Court | Serena Williams | Steffi Graf | Martina Navratilova | Margaret Court
Which of golf’s four men’s majors is the oldest? | The Open Championship | The US Open | The Masters | The PGA Championship | The Open Championship
Which national rugby team performs the Sipi Tau? | Tonga | Samoa | Fiji | New Zealand | Sipi Tau
How far is the pitcher’s plate from home plate in Major League Baseball? | 60 feet 6 inches | 66 feet | 54 feet | 90 feet | Pitcher
Who scored the first perfect 10 in Olympic gymnastics? | Nadia Comăneci | Olga Korbut | Mary Lou Retton | Nellie Kim | Nadia Comăneci
In which sport is a tournament called a bonspiel? | Curling | Lacrosse | Croquet | Bobsleigh | Bonspiel
Which team won the first Super Bowl? | Green Bay Packers | Kansas City Chiefs | Dallas Cowboys | New York Jets | Super Bowl I
Which country was cyclist Eddy Merckx from? | Belgium | France | Netherlands | Italy | Eddy Merckx
What are three strikes in a row called in bowling? | A turkey | A hat-trick | A goose | An eagle | Strike (bowling)
What are the ashes in cricket’s Ashes urn usually said to be? | A burnt bail | A burnt bat | A burnt glove | A burnt scorecard | The Ashes urn
Which fencing weapon lets you score a hit anywhere on the body? | Épée | Foil | Sabre | Rapier | Épée
Which country won the first men’s Rugby World Cup, in 1987? | New Zealand | Australia | England | France | 1987 Rugby World Cup
Which town hosted the first Winter Olympics, in 1924? | Chamonix | St. Moritz | Lake Placid | Innsbruck | 1924 Winter Olympics
Who scored a hat-trick in the 1966 men’s World Cup final? | Geoff Hurst | Bobby Charlton | Martin Peters | Jimmy Greaves | Geoff Hurst
Which country was the surprise winner of Euro 2004? | Greece | Portugal | Czech Republic | Turkey | UEFA Euro 2004
Who scored 13 goals at the 1958 World Cup? | Just Fontaine | Pelé | Sándor Kocsis | Helmut Rahn | Just Fontaine
Which country did the runner Paavo Nurmi come from? | Finland | Sweden | Estonia | Norway | Paavo Nurmi
Who won the 5000 m, 10,000 m and marathon at the 1952 Olympics? | Emil Zátopek | Vladimir Kuts | Lasse Virén | Alain Mimoun | Emil Zátopek
Who won the 1960 Olympic marathon barefoot? | Abebe Bikila | Mamo Wolde | Kipchoge Keino | Rhadi Ben Abdesselam | Abebe Bikila
Which tennis player won all four majors and Olympic gold in 1988? | Steffi Graf | Martina Navratilova | Chris Evert | Gabriela Sabatini | Steffi Graf
Who beat Bobby Riggs in tennis’s 1973 “Battle of the Sexes”? | Billie Jean King | Margaret Court | Chris Evert | Rosie Casals | Battle of the Sexes (tennis)
Which man won all four tennis majors in a single year twice? | Rod Laver | Don Budge | Roy Emerson | Björn Borg | Rod Laver
Which horse won the 1973 Belmont Stakes by 31 lengths? | Secretariat | Seattle Slew | Affirmed | Man o’ War | Secretariat (horse)
Which race traditionally comes last in the US Triple Crown? | Belmont Stakes | Kentucky Derby | Preakness Stakes | Travers Stakes | Triple Crown of Thoroughbred Racing (United States)
How many points is a goal worth in Australian rules football? | 6 | 1 | 3 | 5 | Australian rules football
How many players are on a hurling team? | 15 | 11 | 13 | 12 | Hurling
In cricket, what is it called when a batter is out for no runs? | A duck | A maiden | A yorker | A googly | Duck (cricket)
What was Don Bradman’s batting average in Test cricket? | 99.94 | 100.00 | 89.78 | 95.14 | Don Bradman
Who won the first Ballon d’Or, in 1956? | Stanley Matthews | Alfredo Di Stéfano | Raymond Kopa | Ferenc Puskás | 1956 Ballon d'Or
Which club won the first five European Cups? | Real Madrid | Benfica | AC Milan | Barcelona | List of European Cup and UEFA Champions League finals
Who became Formula One champion after he had died? | Jochen Rindt | Jim Clark | Ronnie Peterson | François Cevert | Jochen Rindt
Which sport did Alan Shepard try on the Moon? | Golf | Baseball | Tennis | Basketball | Alan Shepard
Who won seven swimming golds at the 1972 Olympics? | Mark Spitz | Matt Biondi | Don Schollander | Michael Gross | Mark Spitz
Which two sports make up the biathlon? | Skiing and shooting | Running and swimming | Skating and shooting | Skiing and ski jumping | Biathlon
How long is the Olympic steeplechase? | 3000 meters | 1500 meters | 5000 meters | 10,000 meters | 3000 metres steeplechase
Who knocked out the unbeaten Mike Tyson in Tokyo in 1990? | Buster Douglas | Trevor Berbick | Donovan Ruddock | Tony Tucker | Mike Tyson vs. Buster Douglas
Who got a hit in 56 games in a row in 1941? | Joe DiMaggio | Ted Williams | Lou Gehrig | Stan Musial | Joe DiMaggio
Which team had eight players banned over the fixing of the 1919 World Series? | Chicago White Sox | Cincinnati Reds | Boston Red Sox | New York Giants | Black Sox Scandal
Which city hosted the first Paralympic Games, in 1960? | Rome | Tokyo | London | Toronto | 1960 Summer Paralympics
What is the highest rank in sumo? | Yokozuna | Ōzeki | Sekiwake | Komusubi | Makuuchi
Who landed the first quadruple Axel in competition? | Ilia Malinin | Yuzuru Hanyu | Nathan Chen | Shoma Uno | Axel jump`,
  },
  food: {
    hard: `
Which spice comes from a crocus flower? | Saffron | Turmeric | Cardamom | Sumac | Saffron
Which nut is marzipan made from? | Almond | Hazelnut | Pistachio | Cashew | Marzipan
What is tahini made from? | Sesame seeds | Chickpeas | Pine nuts | Sunflower seeds | Tahini
Which pasta’s name means “little worms”? | Vermicelli | Linguine | Orzo | Farfalle | Vermicelli
Which grape is Chablis made from? | Chardonnay | Sauvignon blanc | Riesling | Pinot gris | Chablis wine
Which spirit is in a daiquiri? | Rum | Gin | Tequila | Vodka | Daiquiri
Which fruit has a variety called Cavendish? | Banana | Mango | Pear | Pineapple | Cavendish banana
What is the pickled ginger served with sushi called? | Gari | Nori | Daikon | Shiso | Gari (ginger)
Which country does the kipferl, the croissant’s ancestor, come from? | Austria | France | Belgium | Denmark | Croissant
What does “al dente” literally mean? | To the tooth | To the taste | To the minute | To the fork | Al dente
Which cheese goes into tiramisu? | Mascarpone | Ricotta | Mozzarella | Gorgonzola | Tiramisu
Which berries give gin its main flavor? | Juniper | Elderberry | Bilberry | Cranberry | Gin
What do Americans call a courgette? | Zucchini | Eggplant | Rutabaga | Arugula | Zucchini
Which beans are edamame? | Soybeans | Mung beans | Fava beans | Lima beans | Edamame
In which country was Hawaiian pizza invented? | Canada | United States | Italy | Australia | Hawaiian pizza
What is baba ghanoush mostly made from? | Eggplant | Chickpeas | Lentils | Red peppers | Baba ghanoush
Which pastry are éclairs made with? | Choux | Puff | Filo | Shortcrust | Éclair
Which nuts go into a traditional Genoese pesto? | Pine nuts | Walnuts | Almonds | Cashews | Pesto
What makes tonic water bitter? | Quinine | Caffeine | Hops | Tannin | Tonic water
Which country does halloumi come from? | Cyprus | Turkey | Lebanon | Italy | Halloumi
Which spice gives curry powder its yellow color? | Turmeric | Paprika | Cumin | Coriander | Turmeric
Which country does Gouda come from? | Netherlands | Belgium | Switzerland | Denmark | Gouda cheese
Which country does Manchego come from? | Spain | Portugal | Italy | France | Manchego
Which fruit is dried to make a prune? | Plum | Fig | Date | Grape | Prune
Which spirit goes into a Moscow mule? | Vodka | Rum | Gin | Whiskey | Moscow mule
What is mixed with orange juice to make a mimosa? | Champagne | Vodka | White rum | Gin | Mimosa (cocktail)
Which plant is tequila made from? | Agave | Aloe | Prickly pear | Yucca | Tequila
What is sake made from? | Rice | Barley | Sweet potatoes | Plums | Sake
Which pasta is shaped like a bow tie? | Farfalle | Fusilli | Rigatoni | Penne | Farfalle
Botanically, what is a peanut? | A legume | A nut | A grain | A root | Peanut
What does a sommelier know most about? | Wine | Cheese | Coffee | Chocolate | Sommelier
What is calamari? | Squid | Octopus | Cuttlefish | Shrimp | Squid as food
What is miso paste mainly made from? | Soybeans | Dried fish | Seaweed | Mushrooms | Miso
In Britain, which meat usually makes it a shepherd’s pie, not a cottage pie? | Lamb | Beef | Pork | Turkey | Shepherd's pie
Which French city is ratatouille most associated with? | Nice | Lyon | Paris | Bordeaux | Ratatouille
What is Welsh rarebit? | Cheese on toast | Roast rabbit | Leek soup | Lamb stew | Welsh rarebit
What gives black pudding its color? | Blood | Molasses | Black beans | Squid ink | Black pudding
Which Swiss cheese is famous for its large holes? | Emmental | Gruyère | Raclette | Tête de Moine | Emmental cheese
Which country does the soup pho come from? | Vietnam | Thailand | Cambodia | Laos | Pho
What does “panna cotta” mean? | Cooked cream | Frozen milk | White cake | Sweet cheese | Panna cotta
What does “ciabatta” mean in Italian? | Slipper | Pillow | Stone | Plank | Ciabatta
Which nuts usually go into a Waldorf salad today? | Walnuts | Pecans | Almonds | Hazelnuts | Waldorf salad
Which fish does true caviar come from? | Sturgeon | Salmon | Trout | Carp | Caviar
Which fruit goes into a Black Forest cake? | Cherries | Raspberries | Blackberries | Plums | Black Forest gateau
Which country did the Granny Smith apple come from? | Australia | England | New Zealand | United States | Granny Smith
What is couscous usually made from? | Wheat | Rice | Corn | Lentils | Couscous
Which scale measures how hot a chili pepper is? | Scoville | Brix | Mohs | Beaufort | Scoville scale
Which herb goes on a traditional pizza Margherita? | Basil | Oregano | Thyme | Rosemary | Pizza Margherita
Which city does the Sachertorte come from? | Vienna | Zurich | Munich | Budapest | Sachertorte
What are capers? | Flower buds | Seeds | Berries | Tiny olives | Caper`,
    expert: `
Which fish is in traditional Worcestershire sauce? | Anchovies | Sardines | Mackerel | Herring | Worcestershire sauce
What does the Brix scale measure? | Sugar | Acidity | Alcohol | Spiciness | Brix
Which compound makes chili peppers hot? | Capsaicin | Piperine | Allicin | Gingerol | Capsaicin
Which animal’s milk is Roquefort made from? | Sheep | Cow | Goat | Buffalo | Roquefort
What is Bombay duck? | A fish | A curry | A pickle | A pigeon | Bombay duck
What are sweetbreads? | Thymus or pancreas | Brains | Kidneys | Tongue | Sweetbread
Which mother sauce is made from milk and a white roux? | Béchamel | Velouté | Espagnole | Hollandaise | Béchamel sauce
Which taste did the chemist Kikunae Ikeda identify in 1908? | Umami | Sour | Bitter | Kokumi | Umami
Which spice comes from the same fruit as mace? | Nutmeg | Clove | Allspice | Star anise | Nutmeg
Which fruit used to be called the Chinese gooseberry? | Kiwifruit | Lychee | Starfruit | Dragon fruit | Kiwifruit
Along with kombu, what is dashi usually made from? | Dried bonito flakes | Miso paste | Pork bones | Rice vinegar | Dashi
Which pasta’s name means “little ears”? | Orecchiette | Conchiglie | Cavatappi | Radiatori | Orecchiette
Which Italian region does Barolo come from? | Piedmont | Tuscany | Veneto | Sicily | Barolo
A Negroni is gin, Campari and what? | Sweet vermouth | Dry vermouth | Triple sec | Prosecco | Negroni
What are soba noodles made from? | Buckwheat | Rice | Mung beans | Sweet potato | Soba
What is Ethiopia’s sour, spongy flatbread called? | Injera | Lavash | Arepa | Roti | Injera
Which nut is blended with chocolate to make gianduja? | Hazelnut | Almond | Pistachio | Walnut | Gianduja (chocolate)
Which nut grows on the bottom of an apple-like fruit? | Cashew | Macadamia | Brazil nut | Pecan | Cashew
Which seeds give a rye bread its classic flavor? | Caraway | Poppy | Fennel | Nigella | Caraway
Which cheese traditionally fills cannoli? | Ricotta | Mascarpone | Cream cheese | Provolone | Cannoli
What is seitan made from? | Wheat gluten | Soybeans | Chickpeas | Jackfruit | Seitan
Which herb flavors béarnaise sauce? | Tarragon | Dill | Sage | Rosemary | Béarnaise sauce
Which part of a chili pepper holds the most capsaicin? | The pale inner pith | The seeds | The skin | The stem | Capsaicin
Which region of Spain does paella come from? | Valencia | Andalusia | Galicia | Basque Country | Paella
Which fish is the dangerous Japanese delicacy fugu? | Pufferfish | Stonefish | Lionfish | Conger eel | Fugu
Which animal’s heart, liver and lungs go into a haggis? | Sheep | Cow | Pig | Deer | Haggis
Which citrus gives Earl Grey tea its flavor? | Bergamot | Yuzu | Grapefruit | Lime | Earl Grey tea
Which tea is dried over pinewood smoke? | Lapsang souchong | Darjeeling | Gunpowder | Keemun | Lapsang souchong
Which herb is salmon cured with to make gravlax? | Dill | Parsley | Chives | Mint | Gravlax
What is the largest fruit that grows on a tree? | Jackfruit | Durian | Breadfruit | Coconut | Jackfruit
Which enzyme in pineapple tenderizes meat? | Bromelain | Papain | Pepsin | Ficin | Bromelain
What is agar made from? | Seaweed | Fish bones | Corn | Tree sap | Agar
What is used to curdle milk in traditional cheesemaking? | Rennet | Yeast | Pectin | Gelatin | Rennet
What did the word “biscotti” originally mean? | Twice cooked | Little bread | Dry cake | Hard as stone | Biscotti
Which grape is Chianti mainly made from? | Sangiovese | Nebbiolo | Barbera | Merlot | Chianti
Which grape is the main one in red Rioja? | Tempranillo | Malbec | Syrah | Monastrell | Rioja (wine)
What is blind baking? | Baking a crust before it’s filled | Baking in a covered dish | Baking without sugar | Baking from frozen | Blind-baking
Which vegetables make a classic French mirepoix? | Onion, carrot and celery | Garlic, onion and tomato | Leek, potato and turnip | Peppers, garlic and zucchini | Mirepoix
Which Japanese dish is a savory cabbage pancake? | Okonomiyaki | Takoyaki | Yakitori | Tonkatsu | Okonomiyaki
Who brought the technique behind tempura to Japan? | The Portuguese | The Dutch | The Chinese | The English | Tempura
What are you eating if you order uni at a sushi bar? | Sea urchin | Eel | Octopus | Scallop | Sea urchin
Which drink does Germany’s Reinheitsgebot law cover? | Beer | Wine | Schnapps | Mineral water | Reinheitsgebot
Which country does Jarlsberg cheese come from? | Norway | Sweden | Denmark | Finland | Jarlsberg cheese
Which fruit is Calvados mainly made from? | Apples | Grapes | Cherries | Plums | Calvados (brandy)
Which grain must make up at least 51% of bourbon? | Corn | Rye | Barley | Wheat | Bourbon whiskey
Which leaves are wrapped around rice to make Greek dolmades? | Grape leaves | Fig leaves | Bay leaves | Banana leaves | Dolma
What are the nests in bird’s nest soup made of? | Swiftlet saliva | Twigs and moss | Seaweed | Feathers and down | Edible bird's nest
What is Welsh laverbread made from? | Seaweed | Oats | Potatoes | Leeks | Laverbread
Which country is known for bobotie, spiced meat baked with an egg topping? | South Africa | Kenya | Ghana | Morocco | Bobotie
Which country does khachapuri, a cheese-filled bread, come from? | Georgia | Armenia | Ukraine | Turkey | Khachapuri`,
  },
  books: {
    hard: `
Who wrote “One Hundred Years of Solitude”? | Gabriel García Márquez | Isabel Allende | Jorge Luis Borges | Mario Vargas Llosa | One Hundred Years of Solitude
Which novel opens with “Call me Ishmael”? | Moby-Dick | Treasure Island | Robinson Crusoe | Lord Jim | Moby-Dick
Who wrote “Dracula”? | Bram Stoker | Mary Shelley | Robert Louis Stevenson | Edgar Allan Poe | Dracula
What is the name of Don Quixote’s squire? | Sancho Panza | Rocinante | Dulcinea | Sansón Carrasco | Don Quixote
What is Winston’s surname in “Nineteen Eighty-Four”? | Smith | Parsons | O’Brien | Goldstein | Nineteen Eighty-Four
Who wrote “The Handmaid’s Tale”? | Margaret Atwood | Ursula K. Le Guin | Toni Morrison | Doris Lessing | The Handmaid's Tale
Which Shakespeare play is Iago in? | Othello | Macbeth | King Lear | The Merchant of Venice | Iago
Who wrote “Crime and Punishment”? | Fyodor Dostoevsky | Leo Tolstoy | Anton Chekhov | Ivan Turgenev | Crime and Punishment
What is Sherlock Holmes’s brother called? | Mycroft | Lestrade | Sebastian | Jabez | Mycroft Holmes
What is Mr. Darcy’s estate called? | Pemberley | Longbourn | Netherfield | Rosings | Pemberley
How many lines does a sonnet have? | 14 | 12 | 16 | 10 | Sonnet
Who wrote “Things Fall Apart”? | Chinua Achebe | Wole Soyinka | Ngũgĩ wa Thiong’o | Ben Okri | Things Fall Apart
Which pig takes power in “Animal Farm”? | Napoleon | Snowball | Squealer | Boxer | Animal Farm
Who wrote “Brave New World”? | Aldous Huxley | George Orwell | H. G. Wells | Ray Bradbury | Brave New World
What is the first part of Dante’s “Divine Comedy”? | Inferno | Purgatorio | Paradiso | Limbo | Divine Comedy
Who wrote “The Bell Jar”? | Sylvia Plath | Virginia Woolf | Anne Sexton | Dorothy Parker | The Bell Jar
Which are the cities in “A Tale of Two Cities”? | London and Paris | London and Rome | Paris and Vienna | London and Dublin | A Tale of Two Cities
Which novel does Nick Carraway narrate? | The Great Gatsby | The Sun Also Rises | On the Road | The Catcher in the Rye | The Great Gatsby
Who created the detective Hercule Poirot? | Agatha Christie | Dorothy L. Sayers | G. K. Chesterton | Georges Simenon | Hercule Poirot
What is Bilbo Baggins’s sword called? | Sting | Glamdring | Orcrist | Andúril | The Hobbit
Who wrote “Don Quixote”? | Miguel de Cervantes | Lope de Vega | Federico García Lorca | Pedro Calderón de la Barca | Don Quixote
Who wrote “War and Peace”? | Leo Tolstoy | Fyodor Dostoevsky | Ivan Turgenev | Nikolai Gogol | War and Peace
Who wrote “Wuthering Heights”? | Emily Brontë | Charlotte Brontë | Anne Brontë | Jane Austen | Wuthering Heights
Which novel opens with “It was the best of times, it was the worst of times”? | A Tale of Two Cities | Great Expectations | Bleak House | Vanity Fair | A Tale of Two Cities
In which novel are the clocks “striking thirteen” in the first line? | Nineteen Eighty-Four | Brave New World | Fahrenheit 451 | The Trial | Thirteenth stroke of the clock
Who wrote “The Old Man and the Sea”? | Ernest Hemingway | John Steinbeck | William Faulkner | Jack London | The Old Man and the Sea
Who wrote “The Grapes of Wrath”? | John Steinbeck | Ernest Hemingway | Upton Sinclair | Sinclair Lewis | The Grapes of Wrath
Who wrote “Beloved”? | Toni Morrison | Alice Walker | Maya Angelou | Zora Neale Hurston | Beloved (novel)
Who wrote “The Color Purple”? | Alice Walker | Toni Morrison | Gwendolyn Brooks | Octavia Butler | The Color Purple
Who is the lawyer in “To Kill a Mockingbird”? | Atticus Finch | Tom Robinson | Boo Radley | Bob Ewell | To Kill a Mockingbird
What do the firemen burn in “Fahrenheit 451”? | Books | Paintings | Crops | Churches | Fahrenheit 451
Who wrote “The Hitchhiker’s Guide to the Galaxy”? | Douglas Adams | Terry Pratchett | Arthur C. Clarke | Neil Gaiman | The Hitchhiker's Guide to the Galaxy (novel)
Which Shakespeare play is Shylock in? | The Merchant of Venice | Othello | Much Ado About Nothing | Measure for Measure | Shylock
Who kills Macbeth? | Macduff | Banquo | Malcolm | Fleance | Macbeth
What is Juliet’s family name? | Capulet | Montague | Verona | Tybalt | Romeo and Juliet
Who wrote “The Canterbury Tales”? | Geoffrey Chaucer | William Langland | Thomas Malory | Edmund Spenser | The Canterbury Tales
Who wrote “Paradise Lost”? | John Milton | John Donne | William Blake | John Dryden | Paradise Lost
Which Dickens novel is Miss Havisham in? | Great Expectations | David Copperfield | Bleak House | Hard Times | Miss Havisham
What is Frankenstein’s first name in Mary Shelley’s novel? | Victor | Henry | Ernest | William | Frankenstein
Who wrote “The Picture of Dorian Gray”? | Oscar Wilde | Henry James | E. M. Forster | Bram Stoker | The Picture of Dorian Gray
Who wrote “The Time Machine”? | H. G. Wells | Jules Verne | Arthur Conan Doyle | H. Rider Haggard | The Time Machine
What is Captain Nemo’s submarine called? | Nautilus | Pequod | Hispaniola | Argo | Twenty Thousand Leagues Under the Seas
Which house does the Sorting Hat consider for Harry Potter before Gryffindor? | Slytherin | Ravenclaw | Hufflepuff | Beauxbatons | Harry Potter and the Philosopher's Stone
Who wrote “The Name of the Rose”? | Umberto Eco | Italo Calvino | Primo Levi | Elena Ferrante | The Name of the Rose
Who wrote the novel “Norwegian Wood”? | Haruki Murakami | Kazuo Ishiguro | Yukio Mishima | Kenzaburō Ōe | Norwegian Wood (novel)
Who wrote “The Kite Runner”? | Khaled Hosseini | Salman Rushdie | Mohsin Hamid | Orhan Pamuk | The Kite Runner
Who wrote “Lord of the Flies”? | William Golding | Graham Greene | Evelyn Waugh | Anthony Burgess | Lord of the Flies
Who wrote the poem “The Road Not Taken”? | Robert Frost | Carl Sandburg | Wallace Stevens | E. E. Cummings | The Road Not Taken
Who wrote “Leaves of Grass”? | Walt Whitman | Emily Dickinson | Henry David Thoreau | Ralph Waldo Emerson | Leaves of Grass
Who wrote “Waiting for Godot”? | Samuel Beckett | Harold Pinter | Eugène Ionesco | Bertolt Brecht | Waiting for Godot`,
    expert: `
What is the subtitle of “Frankenstein”? | The Modern Prometheus | The Modern Pygmalion | The New Adam | The Last Man | Frankenstein
Which Shakespeare play has the stage direction “Exit, pursued by a bear”? | The Winter’s Tale | The Tempest | Cymbeline | As You Like It | The Winter's Tale
What was George Eliot’s real name? | Mary Ann Evans | Amantine Dupin | Elizabeth Gaskell | Anne Brontë | George Eliot
Who wrote “The Master and Margarita”? | Mikhail Bulgakov | Boris Pasternak | Vladimir Nabokov | Nikolai Gogol | The Master and Margarita
What is Mrs Dalloway’s first name? | Clarissa | Sally | Lucrezia | Elizabeth | Mrs Dalloway
Which novel takes place on 16 June 1904? | Ulysses | Howards End | To the Lighthouse | The Secret Agent | Ulysses (novel)
Who wrote “The Tale of Genji”? | Murasaki Shikibu | Sei Shōnagon | Matsuo Bashō | Natsume Sōseki | The Tale of Genji
Which poem asks, “Do I dare to eat a peach?” | The Love Song of J. Alfred Prufrock | The Waste Land | Howl | The Hollow Men | The Love Song of J. Alfred Prufrock
Who wrote “Invisible Man”, published in 1952? | Ralph Ellison | James Baldwin | Richard Wright | H. G. Wells | Invisible Man
What is Captain Ahab’s ship called? | Pequod | Nautilus | Hispaniola | Patna | Pequod (Moby-Dick)
Which novel did Charles Dickens leave unfinished? | The Mystery of Edwin Drood | Our Mutual Friend | Little Dorrit | Barnaby Rudge | The Mystery of Edwin Drood
Who won the first Nobel Prize in Literature? | Sully Prudhomme | Leo Tolstoy | Rudyard Kipling | Rabindranath Tagore | Sully Prudhomme
Which author used the pen name Boz? | Charles Dickens | William Thackeray | Anthony Trollope | Wilkie Collins | Sketches by Boz
Who wrote the “Aeneid”? | Virgil | Homer | Ovid | Horace | Aeneid
What was Jane Austen’s first published novel? | Sense and Sensibility | Pride and Prejudice | Northanger Abbey | Emma | Sense and Sensibility
Who wakes up as an insect in Kafka’s “The Metamorphosis”? | Gregor Samsa | Josef K. | Karl Rossmann | Georg Bendemann | The Metamorphosis
Who is the wife kept hidden in “Jane Eyre”? | Bertha Mason | Blanche Ingram | Grace Poole | Adèle Varens | Bertha Mason
Which language did Vladimir Nabokov write “Lolita” in? | English | Russian | French | German | Lolita
Who wrote “Candide”? | Voltaire | Jean-Jacques Rousseau | Denis Diderot | Molière | Candide
Which of these books did Harper Lee publish in 2015? | Go Set a Watchman | In Cold Blood | The Heart Is a Lonely Hunter | A Time to Kill | Go Set a Watchman
Who wrote “The Remains of the Day”? | Kazuo Ishiguro | Ian McEwan | Julian Barnes | Graham Swift | The Remains of the Day
Who wrote “Midnight’s Children”? | Salman Rushdie | Arundhati Roy | V. S. Naipaul | Vikram Seth | Midnight's Children
Who wrote “In Search of Lost Time”? | Marcel Proust | Émile Zola | André Gide | Colette | In Search of Lost Time
Who wrote “Madame Bovary”? | Gustave Flaubert | Honoré de Balzac | Stendhal | Guy de Maupassant | Madame Bovary
Who wrote “The Stranger”, published in 1942? | Albert Camus | Jean-Paul Sartre | André Malraux | Jean Genet | The Stranger (Camus novel)
Who wrote “The Trial”? | Franz Kafka | Robert Musil | Hermann Hesse | Joseph Roth | The Trial
Who wrote “The Magic Mountain”? | Thomas Mann | Hermann Hesse | Stefan Zweig | Alfred Döblin | The Magic Mountain
Who wrote “The Tin Drum”? | Günter Grass | Heinrich Böll | Max Frisch | W. G. Sebald | The Tin Drum
What color are Dorothy’s magic shoes in the original “Oz” book? | Silver | Ruby red | Gold | Emerald green | The Wonderful Wizard of Oz
What is Dr. Watson’s first name? | John | Arthur | Henry | George | Dr. Watson
How many sonnets are in Shakespeare’s 1609 collection? | 154 | 100 | 126 | 180 | Shakespeare's sonnets
What is Shakespeare’s shortest play? | The Comedy of Errors | Macbeth | The Tempest | Twelfth Night | The Comedy of Errors
Which Shakespeare king has three daughters, one of them Cordelia? | Lear | Cymbeline | Leontes | Duncan | King Lear
Who wrote “Doctor Zhivago”? | Boris Pasternak | Aleksandr Solzhenitsyn | Mikhail Sholokhov | Ivan Bunin | Doctor Zhivago (novel)
Who wrote “Dead Souls”? | Nikolai Gogol | Ivan Goncharov | Alexander Pushkin | Maxim Gorky | Dead Souls
Which author’s real name was Eric Blair? | George Orwell | John le Carré | Lewis Carroll | Anthony Burgess | George Orwell
Who created Lisbeth Salander? | Stieg Larsson | Henning Mankell | Jo Nesbø | Camilla Läckberg | Lisbeth Salander
Who is Odysseus’s wife in the “Odyssey”? | Penelope | Helen | Andromache | Nausicaa | Odyssey
Who kills Hector in the “Iliad”? | Achilles | Ajax | Odysseus | Diomedes | Iliad
On how many days are tales told in “The Decameron”? | 10 | 7 | 12 | 30 | The Decameron
Who wrote the tragic play “Faust”? | Johann Wolfgang von Goethe | Friedrich Schiller | Heinrich von Kleist | Georg Büchner | Goethe's Faust
Which Poe tale is often called the first modern detective story? | The Murders in the Rue Morgue | The Gold-Bug | The Cask of Amontillado | The Tell-Tale Heart | The Murders in the Rue Morgue
Who wrote “Pale Fire”? | Vladimir Nabokov | Italo Calvino | John Barth | Jorge Luis Borges | Pale Fire
Who wrote “Gravity’s Rainbow”? | Thomas Pynchon | Don DeLillo | William Gaddis | Kurt Vonnegut | Gravity's Rainbow
Who is the main character of “Catch-22”? | Yossarian | Milo Minderbinder | Major Major | Billy Pilgrim | Catch-22
Which Jane Austen heroine plays matchmaker in Highbury? | Emma Woodhouse | Elinor Dashwood | Anne Elliot | Fanny Price | Emma (novel)
Who wrote “Wide Sargasso Sea”, a prequel to “Jane Eyre”? | Jean Rhys | Daphne du Maurier | Angela Carter | Muriel Spark | Wide Sargasso Sea
Which 1764 book is often called the first Gothic novel? | The Castle of Otranto | The Monk | The Mysteries of Udolpho | Vathek | The Castle of Otranto
Which Daphne du Maurier novel has a narrator whose name we never learn? | Rebecca | Jamaica Inn | Frenchman’s Creek | My Cousin Rachel | Rebecca (novel)
Who was the first sub-Saharan African to win the Nobel Prize in Literature? | Wole Soyinka | Nadine Gordimer | Chinua Achebe | J. M. Coetzee | Wole Soyinka`,
  },
}

export interface SourcedQuestion extends Question {
  /** The Wikipedia page that backs the answer up. */
  source: string
}

export const TRIVIA_QUESTIONS: SourcedQuestion[] = Object.entries(LINES).flatMap(([topic, levels]) =>
  Object.entries(levels).flatMap(([level, text]) =>
    text.trim().split('\n').map((line, index) => {
      const [ask, answer, one, two, three, source] = line.split(' | ')
      return { id: `${topic}-${level}-${index + 1}`, topic: topic as TopicId, level: level as Level, ask, answer, wrong: [one, two, three] as [string, string, string], source }
    }),
  ),
)
