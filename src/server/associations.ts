/**
 * Clues a person might give for each Codeword board word, so a bot guesser can follow them.
 * One line per board word: the word, a colon, then its clues.
 */
const LINES = `
africa: continent safari sahara desert egypt kenya nigeria savanna lion elephant jungle heat
agent: spy bond secret undercover fbi cia estate actor representative broker smith espionage
air: breath oxygen sky wind atmosphere breathe balloon conditioner lungs jordan flight oxygen
alien: ufo extraterrestrial martian space foreigner invader green mars planet et saucer abduction galaxy
alps: mountain switzerland swiss ski skiing snow austria range peak europe hiking altitude climbing
amazon: river rainforest jungle brazil online shopping delivery bezos package warrior tribe prime
ambulance: emergency siren paramedic hospital medical rescue vehicle injury accident doctor
america: country continent usa states eagle freedom columbus captain nation patriotic washington yankee
angel: heaven wings halo christmas religion holy cherub guardian harp demon bible divine saint
antarctica: continent cold penguin south ice pole frozen snow freezing glacier arctic desert
apple: fruit iphone mac computer newton pie orchard red technology teacher cider eden macintosh jobs
arm: limb body elbow weapon hand shoulder sleeve muscle wrist bicep flex robot
atlantis: underwater myth lost city island sunken legend ocean mythology plato mermaid sunk
australia: country continent kangaroo sydney koala outback island down aussie melbourne vegemite marsupial
aztec: mexico ancient civilization pyramid empire sacrifice tribe maya indigenous montezuma history
back: spine front rear behind return ache reverse body massage backpack shoulder pain
ball: sphere round soccer basketball football sport throw bounce kick toy cinderella dance tennis bowling catch
band: music rock group concert ring rubber musician beatles drummer wedding guitar metal elastic album
bank: money river finance loan vault cash robbery account savings deposit teller piggy atm investment
bar: drink pub alcohol beer chocolate tavern bartender gold prison cocktail lawyer soap gym saloon
bark: dog tree woof puppy wood trunk loud growl canine sound oak
bat: vampire baseball cave animal nocturnal wings batman cricket flying mammal halloween night swing dracula gotham
battery: power energy charge electricity assault electric phone acid voltage duracell alkaline
beach: sand sea ocean ocean summer vacation sunbathing coast shore waves holiday swimming sunscreen seaside
bear: grizzly polar animal teddy honey hibernate mammal forest brown claw panda cub market carry
beat: rhythm drum defeat music win heart hit rapper tempo victory pulse whisk
bed: sleep mattress bedroom pillow furniture nap blanket dream rest tired flower river
beijing: city china capital asia olympics chinese forbidden asian
bell: ring church phone liberty school chime sound jingle taco door noise tower
belt: pants waist buckle clothing leather karate asteroid seat accessory black clothes conveyor
berlin: city germany capital wall europe german cold european
bermuda: triangle shorts island atlantic mystery disappearance caribbean ocean
berry: fruit straw blue black jam bush chuck sweet halle juice smoothie
bill: money gates invoice clinton payment duck restaurant law pay dollar beak murray price
block: lego brick stop neighborhood wood defense cube city writer tackle building obstacle minecraft
board: chess game wood surf directors plank meeting chalk skate surfing monopoly ship company
bolt: lightning usain screw nut thunder lock fast runner hardware electricity sprinter metal
bomb: explosion explosive weapon nuclear war atomic explode detonate grenade blast hiroshima dynamite
bond: james spy glue agent investment finance chemistry friendship chemical film paper family tie
boom: explosion noise loud bang sonic blast sound crash explode thunder microphone
boot: shoe footwear foot cowboy computer leather kick hiking rain winter italy car start clothing
bottle: drink water wine glass beer baby container genie plastic cork message soda
bow: arrow archery violin ribbon archer weapon present hood hunger cupid tie weapon hair ship gift
box: cardboard container package fight cube present fighting square carton cereal pandora crate storage gift
bridge: river crossing london golden gate brooklyn cards troll span nose architecture dental arch
brush: hair teeth paint painting comb art tooth painter bristles cleaning artist dentist
buck: deer dollar money male antler animal rodeo rabbit cash hunting stag
buffalo: wings bison animal york bill city herd plains mammal horns stampede
bug: insect computer software error glitch beetle spy annoy volkswagen pest ladybug virus creepy
bugle: trumpet army military brass instrument horn music morning reveille snack
button: shirt press push coat elevator clothing belly click fastener cute sew
calf: cow leg baby muscle animal veal farm golden body bull bovine
canada: country maple hockey north toronto moose syrup ottawa polite vancouver mountie beaver
cap: hat baseball head headwear limit bottle clothing wear beret graduation
capital: city letter money punishment london paris finance uppercase investment washington main
car: vehicle drive automobile road driving wheel engine ford toyota garage traffic motor transportation race ferrari
card: poker credit birthday ace deck game greeting magic hallmark playing joker valentine
carrot: vegetable rabbit orange bunny food stick snowman healthy eyesight cake root salad
casino: gambling vegas gamble poker roulette betting chips slots money monaco bet dealer
cast: actor broken plaster movie fishing spell film bone actors throw theatre arm crew
cat: feline pet animal kitten meow whiskers purr dog garfield lion litter mammal
cell: prison phone jail biology mobile body mitochondria membrane prisoner blood science organism
centaur: horse mythology greek mythical half myth creature fantasy chiron legend archer
center: middle core shopping central basketball community centre heart bullseye mall
chair: seat furniture sit wood office desk rocking throne musical electric sitting stool
change: coins money transform coin different obama alter clothes climate evolve pennies adjust
charge: electricity battery credit phone attack price fee bull cavalry electric cost lawsuit crime
check: chess bank money mark payment inspect restaurant verify hockey tick paycheck pattern
chest: treasure body pirate torso breast drawers heart box rib lungs muscle furniture
chick: bird baby girl egg hen easter farm yellow hatch chicken peep animal
china: country asia porcelain beijing wall dishes panda asian chinese dragon plates shanghai rice
chocolate: candy sweet cocoa cake dessert hershey brown valentine dark milk wonka easter bar truffle
church: religion pray priest christian religious steeple god wedding jesus prayer sunday worship cathedral
circle: round shape geometry ring radius loop wheel pi sphere diameter crop circumference
cliff: edge mountain fall steep drop jump rock precipice climbing hanger dover ledge
cloak: cape invisibility vampire potter wizard dagger clothing harry garment disguise robe
club: golf nightclub dance sandwich caveman weapon baby party seal cards nightlife suit disco
code: computer programming secret software morse password hacker cipher programmer vinci python spy encryption
cold: winter ice flu freezing sick temperature war chilly sneeze illness frozen virus weather shiver
comic: superhero marvel funny strip book batman comedian cartoon humor stand garfield laugh
compound: chemistry chemical interest word mixture molecule element fracture fortress bow
concert: music band live singer performance stage musician orchestra ticket show stadium tour
conductor: train orchestra electricity music metal baton copper musician electric maestro
contract: legal lawyer agreement sign signature deal business document job law binding killer
cook: chef food kitchen recipe captain meal bake oven dinner fry restaurant
copper: metal penny wire element police brown coin cop orange statue brass
cotton: fabric candy clothing plant white shirt fluffy soft fiber field cloth wool textile
court: judge tennis basketball law legal justice supreme lawyer trial king jury royal
cover: book blanket hide album magazine hidden protection song insurance lid shelter undercover
crane: bird construction origami frasier lift heavy machine building machinery neck
crash: accident car stock computer cymbal bandicoot collision plane loud wreck boom market
cricket: insect sport bat england chirp jiminy bug wicket india noise bowler game
cross: church jesus religion christian angry red crucifix christ mad crucifixion plus vampire
crown: king queen royal royalty jewels monarchy tooth prince head royalty gold tiara monarch dentist
cycle: bike bicycle wheel washing motor moon repeat menstrual loop pedal ride laundry
czech: republic prague european europe country slovakia bohemia beer
dance: ballet tango music disco party salsa waltz prom move ballroom dj ballerina
date: calendar fruit romance romantic day dinner time valentine dating couple appointment love
day: night sun time light week morning calendar sunny monday hours
death: grave funeral die reaper dead cemetery murder kill end skull tombstone fatal grim
deck: cards ship poker boat patio hall porch wood shuffle cards punch
degree: university temperature college angle diploma graduation celsius bachelor education graduate geometry thermometer
diamond: jewel ring gem wedding engagement jewelry baseball expensive carat gemstone suit shape hardest
dice: gambling gamble game monopoly roll cube craps casino luck yahtzee chance chop random
dinosaur: extinct jurassic prehistoric fossil rex barney reptile ancient raptor extinction meteor
disease: illness sick virus sickness infection cancer plague epidemic medical ill flu contagious
doctor: medicine hospital medical physician who house surgeon health nurse sick stethoscope patient
dog: pet puppy animal canine bark hot labrador poodle bulldog leash woof wolf snoop
draft: beer military wind rough basketball sketch army nba breeze essay conscription
dragon: fire mythical fantasy fly medieval monster knight smaug mythology thrones breath scales komodo
dress: clothing wedding clothes gown skirt bride women wear prom fashion woman formal
drill: dentist tool army oil hole military practice sergeant power construction hammer exercise
drop: fall rain bass water tear liquid gravity gum droplet spill eye
duck: donald bird quack rubber animal pond daffy goose water feathers mallard waterfowl
dwarf: snow short gnome small little gimli planet fantasy beard mining tiny pluto
eagle: bird bald american golf america national philadelphia talon predator feather patriotic soar
egypt: country pyramid pharaoh cairo nile africa sphinx desert mummy cleopatra sand ancient
embassy: ambassador foreign diplomat diplomatic government country consulate visa politics asylum
engine: car motor train steam machine power search vehicle google locomotive mechanic fuel
england: country london british queen britain tea europe english football soccer royal uk
europe: continent france eu germany spain italy european union euro countries
eye: see vision sight look blue pupil face optical body storm glasses iris cyclops needle
face: head mask nose makeup clock smile facebook expression emoji body beard mirror portrait
fair: carnival just ferris equal rides justice festival market light amusement lady
fall: autumn season trip leaves drop waterfall gravity october november stumble leaf tumble
fan: cool cooling supporter air blow hot sports football cheer wind admirer spectator ceiling
fence: sword picket garden barrier white gate stolen neighbor wood wall yard border tom
field: football farm grass baseball meadow crops magnetic corn soccer farmer wheat sport
fighter: boxer jet boxing plane ali warrior street mma pilot rocky karate combat
figure: number shape action ice skating body statistics skater drawing model shape
file: folder cabinet computer nail document paper office manicure data organize pdf tool
film: movie cinema camera hollywood director theater photograph photography actor kodak spielberg
fire: hot flame burn heat red smoke camp element flames boss ash match ashes
fish: ocean sea swim salmon tuna water nemo animal gills chips aquarium bait sushi goldfish
flute: instrument music wind magic woodwind champagne musical orchestra tune
fly: insect bird wings airplane bug superman soar pest zipper buzz spider
foot: toe body shoe leg inch measurement ankle sock length heel measure hobbit
force: star wars gravity power jedi push physics police newton yoda strength air
forest: trees woods nature jungle gump green rain black wood wilderness deforestation robin
fork: spoon knife eating utensil cutlery food road silverware eat kitchen pitch
france: country paris french europe wine baguette eiffel cheese croissant napoleon
game: play monopoly thrones chess video fun board nintendo football controller sport hunting
gas: fuel petrol helium oxygen car state station methane stove solid natural
genius: einstein smart intelligent brain brilliant clever iq intelligence prodigy gifted
germany: country berlin beer europe munich german sausage bratwurst oktoberfest
ghost: spirit halloween haunted scary spooky casper boo haunt busters pacman dead phantom sheet
giant: big large huge tall beanstalk enormous jack gigantic york panda andre
glass: window mirror transparent drink wine clear cup fragile slipper broken stained shatter sand
glove: hand baseball boxing winter mitten michael fingers latex warm surgeon love fingers
gold: metal silver olympics medal treasure rich jewelry yellow leprechaun midas element rush expensive
grace: amazing kelly prayer elegance elegant dinner period hopper hymn graceful will
grass: green lawn field yard mow cow plant blade garden golf hay mower
greece: country athens ancient europe zeus mythology olympics plato feta democracy sparta
green: color grass environment envy colour lantern leaf go golf kermit vegetable hulk
ground: earth floor dirt coffee soil hog land beef electricity grounded underground
ham: pig pork sandwich meat hamlet swiss bacon easter food cheese
hand: finger palm body wrist fingers glove shake five wave writing holding clap
hawk: bird tony predator prey bird skateboard feathers falcon talon raptor stephen
head: brain skull hair boss neck body hat leader ache face potato lettuce
heart: love valentine organ blood romance beat attack broken cards pump emotion suit
helicopter: chopper blades propeller vehicle flight apache flying rotor aircraft pilot hover
himalayas: mountain everest nepal mountains tibet asia yeti climbing range peak sherpa
hole: golf dig donut doughnut black pit empty shovel button digging bullet
hollywood: movie movies film california celebrity actor cinema famous angeles celebrities sign
honey: bee sweet bees bear pooh hive nectar sugar sticky darling pooh mustard
hood: robin neighborhood car hoodie ghetto riding red jacket little engine clothing
hook: captain pirate fish fishing peter pan boxing line hang coat crochet punch
horn: unicorn rhino car instrument trumpet french devil bull music brass honk rhinoceros viking
horse: animal ride saddle cowboy farm pony race stallion jockey gallop mammal trojan equestrian mare
horseshoe: luck lucky iron blacksmith crab game magnet throw metal
hospital: doctor nurse sick surgery medical patient medicine emergency building health birth
hotel: building room motel monopoly vacation travel california stay hilton inn lobby suite marriott
ice: cold frozen water skate hockey winter cube freeze age glacier slippery vanilla
ice cream: dessert cone sundae vanilla scoop sweet summer jerry dairy gelato frozen cold
india: country curry asia taj gandhi delhi elephant hindu bollywood cow mumbai asian
iron: metal man clothes element steel wrinkles golf shirt laundry wrinkle age mineral
ivory: elephant tusk white piano coast africa tooth soap bone keys poach
jack: car beanstalk cards jill jumping sparrow face tire card frost black ripper
jam: traffic jelly toast bread basketball strawberry fruit spread peanut preserve breakfast pearl
jet: plane fast airplane lag flight ski private fighter engine airline sky york
jupiter: planet god roman gas storm largest zeus biggest solar astronomy
kangaroo: animal hop jump pouch marsupial joey boxing bounce outback mammal roo hopping
ketchup: tomato condiment sauce mustard fries red heinz burger hamburger
key: piano door unlock music house open map florida keyboard car answer janitor
kid: child goat young children baby joke son billy toddler joking youth
king: ruler royal arthur chess monarch throne burger prince monarchy royalty elvis kong castle
kiwi: fruit bird zealand green fuzzy new flightless
knife: sharp stab cut blade weapon utensil murder cutlery kitchen butcher butter silverware dagger
knight: armor sword medieval chess horse arthur dark lancelot shining armour round castle joust
lab: science experiment dog chemistry scientist research retriever dexter beaker test
lap: race sit santa track running swim computer dance run swimming circuit
laser: beam pointer red surgery light tag cat printer light hair weapon
lawyer: law legal attorney suit judge legal prosecutor courtroom trial defense sue
lead: pencil metal heavy leader dog guide poisoning element front leash follow
lemon: sour citrus yellow fruit lime juice lemonade tart acidic zest
leprechaun: irish ireland rainbow lucky shamrock patrick clover charms elf
life: death living biology birth board alive cereal existence born live
light: lamp bulb sun bright feather dark saber lightbulb edison weight heavy photon
limousine: prom vehicle rich fancy long wedding luxury celebrity stretch chauffeur transportation
line: queue wait straight fishing geometry conga draw wait point ruler
link: chain zelda sausage url nintendo connection connect internet cuff hyperlink missing
lion: king animal cat simba roar mane pride africa narnia jungle zoo predator savanna
litter: trash garbage cat puppies kittens rubbish box recycle kitty pollution waste
loch ness: monster scotland lake nessie scottish myth legend
lock: key door safe security padlock hair wrestling canal bike secure safe combination
log: wood tree fire lumber cabin captain timber lumberjack math diary journal
london: city england british capital thames bridge britain underground olympics sherlock
luck: fortune clover irish gambling chance shamrock fortunate rabbit coincidence superstition fate
mail: letter postman stamp email envelope armor package delivery letters chain spam
mammoth: extinct woolly ice elephant prehistoric tusk huge big large
maple: syrup leaf canadian pancakes tree sugar pancake wood toronto
marble: stone statue game round sculpture countertop greek cake rock table glass
march: month spring april band madness protest walk soldiers parade army ides
mass: church weight catholic physics priest sunday heavy density science gravity volume
match: tennis fire tinder light burn pair flame soccer dating same sport
mercury: planet freddie thermometer hot element liquid metal queen poison temperature messenger
mexico: country taco spanish tequila cancun burrito border sombrero nachos hispanic latin
microscope: science small tiny scientist magnify biology bacteria lens magnification cells zoom
millionaire: rich money wealthy lottery wealth billionaire slumdog gates lucky
mine: gold coal yours diamond explosive dwarves explosion possession shaft craft canary
mint: fresh gum breath green coin money toothpaste leaf julep peppermint coins candy
missile: rocket nuclear weapon war bomb launch explosion cuban explosive korea warhead
model: fashion runway beautiful car airplane catwalk tyra train supermodel thin photo miniature
mole: animal chemistry skin blind spy burrow underground avogadro digging rodent whack freckle
moon: sun lunar armstrong astronaut night tide apollo werewolf cheese eclipse full crater
moscow: city russia capital russian kremlin red cold soviet putin
mount: everest climb horse rushmore mountain fuji ride climbing vesuvius saddle
mouse: computer cheese mickey rodent animal cat rat trap click minnie jerry small pointer
mouth: teeth lips tongue kiss eat talk speak river face speech chew smile body
mug: coffee cup tea beer face drink steal shot rob robbery cocoa
nail: hammer finger manicure polish wood toe jesus metal pound carpenter coffin
needle: haystack sew thread sewing sharp injection knitting compass syringe vaccine tattoo pine
net: fishing tennis basketball fish catch butterfly hockey goal soccer volleyball profit
new york: city statue yankees manhattan broadway state apple brooklyn liberty skyline
night: dark day moon stars sleep evening bedtime darkness owl midnight nocturnal
ninja: japanese warrior stealth turtle sneaky black assassin karate turtles stealthy samurai
note: music piano paper write post reminder sticky musical message letter pad
novel: book read author writer fiction reading writing literature romance new literary
nurse: doctor medical shark medicine florence patient health baby sick care
nut: squirrel almond peanut cashew walnut crazy allergy snack pecan macadamia acorn
octopus: tentacles eight ocean animal legs arms ink squid tentacle garden
oil: petroleum texas gas black slick olive vegetable greasy fuel painting saudi grease
olive: green martini popeye greek garden pizza branch italian mediterranean peace
olympus: zeus god gods greek mythology mountain camera greece hercules hera
opera: singer singing soap phantom sing fat music viking italian theatre italian soprano oprah
orange: fruit color juice citrus carrot florida black colour tangerine vitamin
organ: heart kidney liver music church instrument body donor lung transplant piano
palm: tree hand tropical coconut beach pilot springs island reading psychic sunday
pan: peter frying kitchen flute cooking neverland cook frying wok skillet
pants: trousers jeans clothing legs clothes wear leg denim shorts trouser khaki
paper: write scissors origami news newspaper writing tree printer page pencil document sheet
parachute: skydive skydiving jump plane jumping fall landing drop airplane coldplay
park: bench playground car picnic jurassic nature trees swing jurassic parking garage central
part: piece hair actor role component section half some fraction portion
pass: football exam test fail throw mountain hall skip gandalf quarterback permission succeed
paste: glue copy tooth cut sticky tomato stick computer adhesive duplicate
penguin: bird tuxedo antarctic linux south flightless arctic waddle animal batman publisher
phoenix: arizona fire bird ashes rebirth joaquin city dumbledore flames mythical
piano: music instrument keys keyboard mozart beethoven grand musical chopin billy
pie: apple dessert pumpkin crust pastry cherry math chart pizza bakery thanksgiving bake
pilot: airplane plane fly captain airline flight television cockpit show episode aviator
pin: bowling needle sharp sewing wrestling password bank grenade tack number brooch
pipe: smoke plumber plumbing smoking water mario tobacco sherlock popeye lead
pirate: ship treasure parrot sparrow captain blackbeard arrr sea plunder patch booty sail
pistol: gun weapon shoot firearm bullet duel revolver cowboy western holster
pit: bull peach deep armpit cherry stop orchestra bottomless snake seed avocado
pitch: baseball throw black sales tent soccer football tone music dark cricket
plane: airport pilot flight airplane fly wings boeing travel geometry sky jumbo aircraft
plastic: bag bottle recycle surgery barbie recycling synthetic fake credit lego material
plate: dinner dish food tectonic home license baseball eat dishes kitchen dining
platypus: duck australian animal bill weird egg mammal perry eggs beaver odd
play: theater toy fun game actor broadway hamlet children theatre drama performance romeo
plot: story garden conspiracy scheme graph land book narrative twist grave plan
point: sharp finger tip score geometry power pencil dot needle direction
poison: ivy toxic snake arsenic venom deadly cyanide juliet dangerous toxin skull murder
pole: north flag vault polish santa south fireman telephone magnet fishing
police: cop officer sting handcuffs cops siren arrest donut law badge crime enforcement
pool: swim swimming billiards water chlorine cue lifeguard car swimmer summer dive
port: wine ship harbor boat usb portugal dock left computer harbour sea
post: office letter fence stamp blog malone facebook delivery goal message pole
pound: money weight british dog hit currency hammer england sterling hashtag heavy
press: news journalist button push newspaper media journalism iron reporter bench conference
princess: leia disney diana royal castle peach frog tiara cinderella royalty ariel zelda
pumpkin: halloween orange october spice carriage thanksgiving cinderella jack carve latte autumn
pupil: student school eye learn learner class vision classroom iris education
pyramid: egyptian giza pharaoh triangle ancient tomb scheme maya louvre mummy
queen: elizabeth king royal chess monarch bee freddie royalty bohemian victoria monarchy drag
rabbit: bunny carrot easter hop animal hat bugs ears alice fluffy burrow hare
racket: tennis noise badminton sport squash loud racquet mafia
ray: sun light manning sting beam sunshine stingray charles gun
revolution: french american war rebellion guillotine history independence industrial change dance uprising
ring: wedding finger marriage engagement boxing lord frodo gold phone hobbit jewelry sauron gollum
robin: batman bird sidekick red williams hood breast scherbatsky hood
robot: android machine metal wall artificial technology mechanical terminator cyborg machine transformers droid
rock: stone paper music scissors roll hard boulder geology guitar dwayne mineral
rome: city italy colosseum empire italian caesar pope capital ancient gladiator vatican
root: plant beer square tree vegetable math origin ground dental canal underground
rose: flower red thorn titanic love valentine bachelor romance petal garden pink
roulette: russian gambling wheel gamble spin casino red betting bet
round: circular circle ball golf bullet boxing sphere table shape globe
row: boat line column paddle oar argue gently seats fight theater
ruler: king measure inch length measurement school straight dictator inches monarch queen
satellite: orbit space moon dish tv sputnik communication gps signal television
saturn: planet ring rings space car god solar cassini astronomy
scale: weight weigh fish music map measure balance reptile climb dragon justice libra
school: education student learn class university fish bus teacher study lunch homework
scientist: einstein experiment newton lab mad chemistry curie coat darwin physicist research
scorpion: sting zodiac insect desert venom poison arachnid stinger scorpio king tail
screen: computer television movie monitor tv window phone sun door display
scuba diver: underwater ocean oxygen tank swim snorkel reef sea coral swimming
seal: animal navy envelope stamp close wax circus sea mammal kiss lion
server: waiter restaurant computer internet tennis waitress tray food network
shadow: dark peter sun light black silhouette groundhog hedgehog follow shade
shakespeare: hamlet romeo play playwright macbeth william bard poet theatre sonnet writer globe
shark: jaws ocean fish teeth predator attack hammerhead sea animal fin loan tornado
ship: boat titanic sail captain sea cruise anchor ocean pirate navy sailor battle
shoe: foot nike sneaker lace cinderella heel footwear sneakers cobbler laces sole feet
shop: store buy mall market retail grocery buying barber customer
shot: gun vodka tequila basketball bullet vaccine drink doctor alcohol needle flu
sink: kitchen bathroom water titanic drown faucet basin bath swim
skyscraper: tall building empire dubai high city chicago burj manhattan
slip: slide fall banana ice underwear pink trip wet paper
slug: snail slow slimy bullet slime punch salt garden mollusk
smuggler: han solo illegal criminal contraband border crime
snow: white winter cold ski blizzard flake christmas jon weather skiing december sled
snowman: frosty winter olaf carrot christmas cold frozen build december
sock: foot shoe puppet feet clothing laundry clothes ankle wool stocking dobby
soldier: army war military tin fight battle troops combat veteran marine private
soul: spirit music mate food religion shoe heaven ghost afterlife devil body jazz
sound: noise hear music loud audio ear volume silence listen barrier speaker
space: nasa astronaut stars rocket galaxy universe trek planet orbit empty keyboard jam
spell: magic wizard witch bee harry potter words magic magician hermione letters curse
spider: web arachnid peter charlotte legs man eight insect creepy tarantula crawl parker
spike: volleyball punch lee buffy sharp football drink hair cactus
spine: book back backbone bone skeleton body vertebrae cactus nerves chiropractor
spot: dog dalmatian leopard stain see dot location hot run stain
spring: season flowers coil water april bouncy mattress easter blossom slinky bounce
spy: james secret bond undercover cia detective espionage kids russian bourne disguise
square: shape four geometry times dance equal pants cube box sides bob
stadium: sports football baseball arena crowd soccer sport colosseum fans game wembley
staff: wizard employees music gandalf stick workers employee magic cane moses
star: sun wars sky hollywood space celebrity famous night twinkle trek astronomy patrick celebrity
state: texas california florida ohio country government solid nation alaska utah liquid
stick: wood hockey glue branch tree twig dog drum lacrosse fetch figure
stock: market wall exchange broth soup share investment investor finance invest trading
straw: drink hay camel scarecrow farm berry suck hat plastic milkshake
stream: river water brook twitch creek netflix flow video internet
strike: bowling baseball union lightning hit protest three labor out match
string: guitar violin cheese yoyo theory instrument quartet kite puppet thread bikini
sub: sandwich marine teacher underwater substitute submarine yellow replacement navy
suit: tie tuxedo business cards armani formal spades law clothing barney james
superhero: batman superman marvel cape comics avengers hero powers wonder hulk
swing: playground set baseball golf dance jazz bat park tarzan children
switch: light nintendo change flip swap trade electricity toggle button
table: chair dinner furniture dining wood pool tennis eat periodic desk kitchen
tablet: ipad pill computer medicine stone electronic aspirin touchscreen
tag: price you clothes laser playground label graffiti it game catch
tail: dog wag animal end mermaid monkey donkey rear behind
tap: dance water beer faucet finger sink touch keg knock
teacher: school student classroom professor education chalk learn educator instructor homework
telescope: stars astronomy hubble galileo space astronomer planets observatory see
temple: doom church religion ancient worship buddhist forehead jones religious pray shrine jewish
theater: movie popcorn drama actor stage cinema broadway performance play musical
thief: steal robber burglar stealing crime criminal robbery stolen lightning aladdin crook
thumb: finger hitchhike green opposable war hand digit hitchhiker nail tom
tick: clock insect tock bug lyme check blood time sound parasite
tie: suit neck bow knot shoelace draw bind clothing rope formal even
time: clock watch magazine hour minute travel machine tardis hourglass second
tokyo: city japan capital japanese godzilla asia sushi drift olympics
tooth: fairy dentist mouth brush bite cavity molar enamel bite dental
torch: olympics fire statue liberty flame flashlight welding light human
tower: eiffel tall babel pisa london building castle rapunzel leaning sauron
track: running train race run railroad running sprint hurdles field song album
train: railroad railway station thomas tracks steam choo locomotive caboose subway wedding
triangle: shape three geometry isosceles pythagoras instrument yield angle love sides
trip: fall vacation travel stumble journey lsd acid road tour holiday
trunk: elephant tree car swimming luggage nose storage junk swim suitcase
tube: subway inner test toothpaste cylinder underground you london tv
turkey: thanksgiving bird istanbul country gobble stuffing food bowling feast poultry
undertaker: funeral wrestling wrestler grave dead coffin cemetery burial mortician
unicorn: horn mythical horse magical fantasy myth rainbow startup magic mythology
vacuum: clean cleaner cleaning dust space hoover carpet suck empty dyson
van: vehicle moving halen delivery gogh family minivan transportation helsing
vet: animal animals doctor soldier pets pet war veteran dog vietnam
wake: funeral alarm sleep up boat morning awake coffee island
wall: brick china berlin floyd street wood barrier paint climbing game
war: peace battle vietnam fight world army soldier military conflict cold civil
washer: dryer laundry clean dishes clothes dish nut soap machine
washington: george president capital seattle dc state denzel monument politics
watch: time wrist rolex clock see look apple accessory tv baywatch
water: ocean drink liquid wet lake thirsty rain hydrate river swimming h swim
wave: ocean surf hello goodbye hand surfing sea tsunami microwave bye hair
web: spider internet site charlotte site online world website browser
well: water wishing good wish healthy fine bucket deep lassie
whale: ocean mammal moby dick blue blubber ahab jonah killer orca huge
whip: indiana crack nae lash cream horse jones lion cool leather
wind: tornado blow windy hurricane breeze gone turbine chime weather willows kite
witch: broom magic wizard hazel halloween salem cauldron oz sabrina hermione wicked
worm: dirt apple bird early bait dune fishing earth wiggly parasite
yard: grass garden lawn football front sale backyard feet inches junk length
`

/** A clue without its ending, so "gambling", "gambler", and "gamble" are one word. */
function stem(word: string) {
  if (word.length < 5) return word.length > 3 ? word.replace(/s$/, '') : word
  const short = word.replace(/(ies|y)$/, 'i').replace(/(ings?|ers?|ed|es|s|e)$/, '')
  return short.length >= 3 ? short.replace(/([^aeiou])\1$/, '$1') : word
}

const CLUES = new Map<string, Set<string>>()
/** Every clue above as it was written, once each, with the board words it brings to mind. */
export const SPOKEN: [clue: string, tiles: ReadonlySet<string>][] = []

function learn(clue: string, tile: string) {
  const key = stem(clue)
  const known = CLUES.get(key)
  if (known) known.add(tile)
  else {
    const tiles = new Set([tile])
    CLUES.set(key, tiles)
    SPOKEN.push([clue, tiles])
  }
}

for (const line of LINES.trim().split('\n')) {
  const [tile, clues] = line.split(': ')
  for (const clue of clues.split(' ')) learn(clue, tile)
}

/** Board words a bot would think of on hearing `clue`. Empty when it doesn't know the clue. */
export function wordsFor(clue: string): ReadonlySet<string> {
  return CLUES.get(stem(clue.trim().toLowerCase())) ?? new Set()
}
