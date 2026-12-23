import type { Level, Question } from '../shared/games/trivia'
import type { TopicId } from '../shared/games/trivia-topics'

/**
 * Trivia's questions, kept on the server so the answers never reach a player's page early.
 * One a line: question | answer | three wrong answers | the Wikipedia page that backs it up.
 * Pick facts that don't change, and wrong answers someone could believe.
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
Which Latin word does “lb”, for pounds, come from? | Libra | Libera | Libellus | Labrum | Pound (mass)`,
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
Which card is nicknamed the suicide king? | King of hearts | King of spades | King of clubs | King of diamonds | King (playing card)`,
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
What does an entomologist study? | Insects | Word origins | Reptiles | Fossils | Entomology`,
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
Mendeleev predicted “eka-silicon”. What do we call it now? | Germanium | Gallium | Scandium | Selenium | Germanium`,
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
Which country is the ancient city of Petra in? | Jordan | Egypt | Syria | Lebanon | Petra`,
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
Which river is the longest in Europe? | The Volga | The Danube | The Dnieper | The Rhine | Volga`,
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
Who was Britain’s prime minister when World War II began? | Neville Chamberlain | Winston Churchill | Stanley Baldwin | Clement Attlee | Neville Chamberlain`,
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
Which war did the 1618 Defenestration of Prague set off? | The Thirty Years’ War | The Seven Years’ War | The Hussite Wars | The Great Northern War | Defenestrations of Prague`,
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
What is the mean kid next door called in “Toy Story”? | Sid | Andy | Al | Lenny | Toy Story`,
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
Which state is most of “Fargo” set in? | Minnesota | North Dakota | Wisconsin | Montana | Fargo (1996 film)`,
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
In sheet music, what does “allegro” mean? | Fast | Slow | Loud | Gradually | Tempo`,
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
What is the lowest female singing voice called? | Contralto | Mezzo-soprano | Soprano | Baritone | Contralto`,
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
In which sport would you do a clean and jerk? | Weightlifting | Wrestling | Rowing | Judo | Clean and jerk`,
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
Which fencing weapon lets you score a hit anywhere on the body? | Épée | Foil | Sabre | Rapier | Épée`,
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
Which country does halloumi come from? | Cyprus | Turkey | Lebanon | Italy | Halloumi`,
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
Which cheese traditionally fills cannoli? | Ricotta | Mascarpone | Cream cheese | Provolone | Cannoli`,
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
What is Bilbo Baggins’s sword called? | Sting | Glamdring | Orcrist | Andúril | The Hobbit`,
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
Which of these books did Harper Lee publish in 2015? | Go Set a Watchman | In Cold Blood | The Heart Is a Lonely Hunter | A Time to Kill | Go Set a Watchman`,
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
