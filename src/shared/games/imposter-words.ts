export interface ImposterCategory {
  id: string
  name: string
  words: readonly string[]
}

function words(list: string): string[] {
  const seen = new Set<string>()
  for (const part of list.split(/[,\n]/)) {
    const word = part.trim().toLowerCase().replace(/\s+/g, ' ')
    if (word) seen.add(word)
  }
  return [...seen]
}

export const IMPOSTER_CATEGORIES: ImposterCategory[] = [
  {
    id: 'food',
    name: 'Food',
    words: words(`
      apple, apricot, artichoke, asparagus, avocado, bacon, bagel, banana, barley, basil,
      bean, beef, beet, biscuit, blackberry, blueberry, bread, broccoli, brownie, bun,
      burrito, butter, cabbage, cake, candy, caramel, carrot, cashew, cauliflower, celery,
      cereal, cheese, cherry, chicken, chili, chip, chocolate, chowder, cinnamon, clam,
      coconut, coffee, cookie, corn, crab, cracker, cranberry, cream, croissant, cucumber, curry,
      date, donut, dumpling, egg, eggplant, falafel, fig, fish, flour, garlic,
      ginger, grape, grapefruit, gravy, guacamole, ham, hamburger, honey, hot dog, hummus,
      ice cream, jam, juice, kale, ketchup, kiwi, lamb, lasagna, lemon, lentil,
      lettuce, lime, lobster, macaroni, mango, meatball, melon, milk, muffin, mushroom,
      mustard, noodle, oatmeal, olive, omelet, onion, orange, oyster, pancake, pasta,
      peach, peanut, pear, pea, pepper, pickle, pie, pineapple, pizza, plum,
      popcorn, pork, potato, pretzel, pudding, pumpkin, quesadilla, radish, raisin, raspberry,
      rice, roast, roll, salad, salmon, salsa, salt, sandwich, sausage, shrimp,
      soup, spinach, squash, steak, stew, strawberry, sugar, sushi, taco, tea,
      toast, tofu, tomato, tortilla, tuna, turkey, vanilla, vinegar, waffle, walnut,
      watermelon, wheat, yogurt, zucchini, almond, anchovy, bagel, biscuit
    `),
  },
  {
    id: 'sports',
    name: 'Sports',
    words: words(`
      archery, badminton, baseball, basketball, biathlon, billiards, bmx, bobsled, bocce, bowling,
      boxing, canoeing, cheerleading, climbing, cricket, croquet, curling, cycling, darts, decathlon,
      discus, diving, dodgeball, dressage, fencing, fishing, football, formula, frisbee, golf,
      gymnastics, handball, heptathlon, hiking, hockey, hunting, hurdles, hurling, javelin, jogging,
      judo, karate, kayaking, kickball, kickboxing, kitesurf, lacrosse, luge, marathon, motocross,
      mountaineering, netball, orienteering, paddling, parkour, pentathlon, petanque, pickleball, polo,
      pool, racing, rafting, relay, rodeo, roller derby, rowing, rugby, sailing, skateboarding,
      skating, skiing, slalom, snorkeling, snowboarding, soccer, softball, sprint, squash, sumo,
      surfing, swimming, synchronized, table tennis, taekwondo, tennis, track, triathlon, volleyball,
      wakeboarding, water polo, weightlifting, windsurfing, wrestling, yoga, aikido, alpine, badminton,
      bandy, beach volleyball, bouldering, broomball, candlepin, cross country, curling, cyclo cross,
      downhill, dressage, duathlon, equestrian, field hockey, figure skating, floorball, freestyle,
      futsal, greco, halfpipe, high jump, kabaddi, kendo, korfball, long jump, mini golf, moguls,
      nascar, nordic, pole vault, racquetball, rally, road cycling, rounders, sculling, sepak takraw,
      short track, shot put, skeleton, speed skating, steeplechase, triple jump, ultimate, velodrome
    `),
  },
  {
    id: 'animals',
    name: 'Animals',
    words: words(`
      alligator, ant, anteater, antelope, badger, bat, bear, beaver, bee, beetle,
      bison, boar, buffalo, butterfly, camel, canary, caribou, cat, caterpillar, chameleon,
      cheetah, chicken, chimpanzee, chipmunk, clam, cobra, cockroach, cod, condor, cougar,
      cow, coyote, crab, crane, cricket, crocodile, crow, deer, dingo, dog,
      dolphin, donkey, dove, dragonfly, duck, eagle, eel, elephant, elk, emu,
      falcon, ferret, finch, firefly, flamingo, flea, fly, fox, frog, gazelle,
      gecko, gerbil, gibbon, giraffe, goat, goose, gorilla, grasshopper, hamster, hare,
      hawk, hedgehog, heron, hippo, hornet, horse, hummingbird, hyena, ibex, iguana,
      impala, jackal, jaguar, jay, jellyfish, kangaroo, kitten, koala, krill, ladybug,
      lemur, leopard, lion, lizard, llama, lobster, locust, lynx, macaw, magpie,
      manatee, meerkat, mole, mongoose, monkey, moose, mosquito, moth, mouse, mule,
      narwhal, newt, nightingale, octopus, okapi, opossum, orangutan, orca, ostrich, otter,
      owl, ox, oyster, panda, panther, parrot, peacock, pelican, penguin, pheasant,
      pig, pigeon, piranha, platypus, porcupine, possum, puffin, puma, python, quail,
      rabbit, raccoon, ram, rat, raven, reindeer, rhino, robin, rooster, salamander,
      salmon, seal, shark, sheep, shrimp, skunk, sloth, snail, snake, sparrow,
      spider, squid, squirrel, starfish, stork, swan, tapir, termite, tiger, toad,
      tortoise, toucan, trout, tuna, turkey, turtle, vulture, walrus, wasp, weasel,
      whale, wolf, wolverine, wombat, woodpecker, worm, yak, zebra, alpaca, armadillo
    `),
  },
  {
    id: 'places',
    name: 'Places',
    words: words(`
      amsterdam, athens, atlanta, austin, baghdad, bali, bangkok, barcelona, beijing, beirut,
      belfast, berlin, bermuda, bogota, boston, brasilia, brussels, budapest, cairo, calgary,
      cancun, caracas, cardiff, charleston, chicago, colombo, copenhagen, dallas, delhi, denver,
      detroit, doha, dubai, dublin, edinburgh, florence, geneva, glasgow, guadalajara, hanoi,
      havana, helsinki, hong kong, honolulu, houston, istanbul, jakarta, jerusalem, kabul, kathmandu,
      key west, kingston, kyoto, las vegas, lima, lisbon, london, los angeles, madrid, manila,
      memphis, mexico city, miami, milan, minneapolis, montreal, moscow, mumbai, nashville, naples,
      nassau, new orleans, new york, osaka, oslo, ottawa, panama, paris, philadelphia, phoenix,
      pittsburgh, portland, porto, prague, quebec, quito, reykjavik, rio, riyadh, rome,
      salt lake, san diego, san francisco, santiago, savannah, seattle, seoul, seville, shanghai, singapore,
      sofia, stockholm, sydney, taipei, tampa, tehran, tokyo, toronto, tucson, vancouver,
      venice, vienna, warsaw, washington, zurich, acapulco, anchorage, ankara, amman, bangalore,
      billings, boise, bucharest, busan, chennai, cleveland, dhaka, fargo, jacksonville, kolkata,
      kyiv, minsk, monterrey, montevideo, omaha, orlando, raleigh, reno, riga, santa fe,
      sao paulo, sapporo, tallinn, vilnius, albuquerque, baltimore, richmond, charlotte, milwaukee
    `),
  },
  {
    id: 'jobs',
    name: 'Jobs',
    words: words(`
      accountant, actor, agent, ambassador, analyst, architect, artist, astronaut, athlete, auditor,
      author, baker, banker, barber, barista, bartender, beekeeper, biologist, blacksmith, brewer,
      broker, butcher, butler, carpenter, cartographer, cashier, chef, chemist, clerk, coach,
      cobbler, conductor, consultant, courier, dancer, dentist, deputy, designer, detective, diplomat,
      director, doctor, driver, editor, electrician, engineer, farmer, firefighter, fisher, florist,
      gardener, geologist, grocer, guide, guard, historian, inspector, intern, interpreter, janitor,
      jeweler, journalist, judge, lawyer, librarian, lifeguard, locksmith, mason, mechanic, midwife,
      miller, miner, monk, musician, nanny, nurse, optician, painter, paramedic, pharmacist,
      philosopher, photographer, pilot, plumber, poet, police, priest, principal, producer, professor,
      programmer, ranger, realtor, receptionist, referee, reporter, roofer, sailor, scientist, secretary,
      senator, sheriff, shepherd, singer, soldier, surgeon, surveyor, tailor, teacher, teller,
      therapist, trainer, translator, tutor, veterinarian, waiter, warden, watchmaker, welder, writer,
      zookeeper, astronomer, botanist, captain, cartoonist, cashier, composer, counselor, curator, dean,
      dietitian, dispatcher, economist, embroiderer, farrier, forester, illustrator, inventor, magistrate, mayor,
      meteorologist, naturalist, navigator, novelist, nutritionist, organist, pediatrician, physicist, pianist, potter,
      printer, psychiatrist, publisher, radiologist, sculptor, silversmith, statistician, stenographer, strategist, surgeon
    `),
  },
]

const byId = new Map(IMPOSTER_CATEGORIES.map((category) => [category.id, category]))

export function imposterCategory(id?: string): ImposterCategory {
  return byId.get(id ?? '') ?? IMPOSTER_CATEGORIES[0]
}
