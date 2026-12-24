import { KidsCategory, KidsTemplate } from './kidsTypes';

export interface KidsFunFactEntry {
  encouragement: string;
  fact: string;
}

const ENCOURAGEMENTS = [
  'Awesome drawing!',
  'Great steady hand!',
  'You are doing super!',
  'Keep going, young artist!',
  'What a cool shape!',
  'Nice creative break!',
];

const TEMPLATE_FUN_FACTS: Record<string, string[]> = {
  'bright-sun': [
    'The Sun is so big that about one million Earths could fit right inside it!',
    'Sunlight takes only about 8 minutes to zoom all the way from the Sun to Earth.',
    'Even though the Sun looks yellow from here, in outer space it actually shines bright white!',
  ],
  'shining-star': [
    'Stars do not actually twinkle in space — Earth’s moving air makes their light shimmer to our eyes!',
    'Our Sun is a star too, just much closer to us than all the other stars in the sky.',
    'Different stars glow in different colours: hot stars shine blue-white, and cooler stars glow orange-red!',
  ],
  'big-heart': [
    'Your heart is about the same size as your clenched fist and grows right along with you!',
    'A blue whale has a heart as big as a small car — you could almost sit inside it!',
    'When you laugh and play, your heart beats a little faster to send happy energy everywhere.',
  ],
  'juicy-orange': [
    'Every orange is packed inside its own bright peel that helps protect the sweet slices from drying out!',
    'In warm tropical places, oranges can actually stay green on the outside even when they are ripe and sweet inside.',
    'Oranges are full of vitamin C, which helps keep your body strong and full of bounce!',
  ],
  'little-fish': [
    'Fish sleep with their eyes wide open because most fish do not have eyelids like we do!',
    'Many fish can taste with their fins and skin — not just inside their mouths!',
    'A big group of fish swimming together is called a school, just like going to class with friends!',
  ],
  'chubby-chick': [
    'Baby chicks actually chirp softly to their mama from inside the eggshell before they even hatch!',
    'Right after hatching, chicks are covered in super-soft fluffy feathers called down.',
    'A chick has a tiny temporary bump on its beak called an egg tooth to help crack open its shell.',
  ],
  'balloon-ride': [
    'Hot air balloons float because warm air is lighter than the cool air outside the balloon!',
    'The very first hot air balloon passengers back in 1783 were a sheep, a duck, and a rooster!',
    'Pilots steer hot air balloons by riding winds blowing in different directions at different heights.',
  ],
  'triangle-tent': [
    'Triangles are one of the strongest shapes on Earth, which is why tents use triangle frames to stand steady in the wind!',
    'Camping under the stars lets you hear crickets chirping like nature’s nighttime orchestra.',
    'Brightly coloured tents help campers spot their cozy camp easily through the trees.',
  ],
  'circle-letter-o': [
    'The letter O is one of the oldest letters in the alphabet — thousands of years ago it began as a drawing of an eye!',
    'Circle shapes have no sharp corners, so wheels, bubbles, and donuts all share the letter O’s round shape.',
    'Can you spot three round O-shaped things in the room around you right now?',
  ],
  'smiling-number-8': [
    'Look at the number 8 sideways and it turns into the infinity symbol, meaning something that goes on forever!',
    'Octopuses, spiders, and stop signs all have something in common: 8 arms, 8 legs, or 8 sides!',
    'Two snowballs stacked carefully on top of each other make a big frosty number 8.',
  ],
  'watermelon-slice': [
    'A watermelon is more than 90% water, which makes it like eating a cool splash on a sunny day!',
    'Farmers in Japan sometimes grow watermelons inside boxes so they turn into tidy cubes!',
    'Watermelons are related to cucumbers and pumpkins — they all grow on sprawling garden vines.',
  ],
  'kitty-cat': [
    'Cats spend nearly two-thirds of their day snoozing — that is why short naps are called catnaps!',
    'A cat’s whiskers are as wide as its body so it can check if a cozy hiding spot is wide enough to fit.',
    'Cats use their long tails like a balancing pole when they tiptoe along fences.',
  ],
  'bouncy-puppy': [
    'Puppies are born without teeth and wait a couple of weeks before opening their eyes to see the world!',
    'A dog’s nose print is completely unique — just like a human fingerprint!',
    'When a puppy wags its tail to the right, it usually means it feels extra happy and excited.',
  ],
  'sunny-lion': [
    'A lion’s mighty roar can be heard up to 5 miles away across the sunny grasslands!',
    'Lions are the only cats that live together in big family groups called prides.',
    'A lion’s fluffy mane makes its head look huge and protects its neck during playful wrestling.',
  ],
  'friendly-robot': [
    'The word “robot” comes from a Czech word meaning helper or hard worker!',
    'NASA sent a car-sized robot named Perseverance all the way to Mars to explore dusty red rocks.',
    'Robots in factories can paint cars, fold boxes, and even help doctors do super steady tasks.',
  ],
  'super-kid': [
    'Real-life helpers like firefighters, teachers, and kind friends are everyday superheroes!',
    'Drawing and imagining stories boosts your brain power just like exercising makes muscles stronger.',
    'Stars and bright capes stand out in comics so readers can spot heroes zooming across the page.',
  ],
  'smiling-monster': [
    'Friendly cartoon monsters can have 3 eyes, polka-dot fur, or zig-zag teeth — anything your imagination invents!',
    'Movie animators often draw goofy, big smiles on monsters to make them look lovable instead of scary.',
    'Mixing bright colours like purple, lime green, and orange makes silly characters pop right off the page.',
  ],
  'zoom-car': [
    'Round wheels were one of the most helpful inventions in history — before wheels, heavy things had to be dragged!',
    'Race cars are shaped low and sleek like wedges so air glides smoothly right over them.',
    'Electric cars run so quietly you can mostly just hear the whoosh of their tires on the road.',
  ],
  'space-rocket': [
    'Rockets are the only vehicles strong enough to push through Earth’s sky all the way into outer space!',
    'Once astronauts reach space, even tiny drops of water float around like shiny silver bubbles.',
    'Pointy nose cones help rockets slice cleanly through the wind during liftoff.',
  ],
  'smiling-flower': [
    'Sunflowers turn their heads slowly through the day to follow the bright Sun across the sky!',
    'Bees love flowers with bright petals because petals act like colourful landing signs pointing to sweet nectar.',
    'Every flower starts tucked tightly inside a little green bud before opening like a surprise gift.',
  ],
  'rainbow-clouds': [
    'A rainbow happens when sunlight shines through tiny floating raindrops and splits into 7 bright colours!',
    'No two people ever see the exact same rainbow, because the light bends slightly differently for each pair of eyes.',
    'Up close, fluffy white clouds are actually made of millions of microscopic water droplets floating together.',
  ],
  'sweet-apple': [
    'Apples float in water because about one-quarter of an apple is actually made of tiny pockets of air!',
    'There are more than 7,500 different kinds of apples grown around the world — red, green, yellow, and pink!',
    'Apple trees blossom with soft pink-and-white flowers in spring before any apples begin to grow.',
  ],
  'yummy-strawberry': [
    'A strawberry is the only fruit that wears all of its tiny yellow seeds on the outside instead of hiding them inside!',
    'Most strawberries have around 200 little seeds dotted across their bright red skin.',
    'Strawberries are shaped a lot like cheerful little hearts!',
  ],
  'cozy-house': [
    'Houses in snowy places often have steep triangle roofs so heavy snow slides safely right off!',
    'Windows let cheerful daylight shine inside during the day and glow warmly at night.',
    'People around the world build homes out of wood, brick, stone, clay, and even ice in the Arctic!',
  ],
  'treehouse': [
    'Old oak trees can live for hundreds of years and provide sturdy branches for cozy treehouse forts!',
    'Treehouses sit high among the leaves, making great lookouts for spotting squirrels and singing birds.',
    'Adding a rope ladder or wooden railing keeps treehouse explorers safe way up high.',
  ],
  'bubble-letter-a': [
    'The capital letter A is shaped like a tall tent with a bridge across the middle — one of the easiest letters to spot!',
    'A is the very first letter of the English alphabet and starts fun words like apple, astronaut, and art.',
    'Thick bubble letters leave roomy white spaces inside so you can colour them in like rainbows.',
  ],
  'abc-toy-block': [
    'Wooden alphabet blocks have helped kids stack towers and learn letters for more than 300 years!',
    'A cube block has 6 flat square faces — just like a giant wooden dice!',
    'Stacking big blocks at the bottom makes tall towers wobble much less.',
  ],
  'playful-dinosaur': [
    'Some plant-eating dinosaurs had necks as long as a school bus so they could munch leaves high in the treetops!',
    'Stegosaurus dinosaurs had big bony plates along their backs that looked just like rows of triangles.',
    'Birds living today are actually distant cousins of small feathered dinosaurs!',
  ],
  'gentle-elephant': [
    'An elephant’s trunk has more than 40,000 muscles — it can lift a heavy tree log OR gently pick up a single peanut!',
    'Elephants use their giant ears like built-in fans to cool off on hot sunny afternoons.',
    'Baby elephants sometimes suck their own trunks just like human babies suck their thumbs!',
  ],
  'wise-owl': [
    'Owls cannot move their big eyes side to side, so they can turn their heads almost all the way around to look behind them!',
    'An owl’s soft fringed feathers let it glide through the night sky completely silently.',
    'Owls have super sharp hearing that helps them hear a tiny mouse rustling under leaves.',
  ],
  'space-astronaut': [
    'In space, astronauts can grow up to 2 inches taller because gravity isn’t pressing down on their spines!',
    'A spacesuit works like a personal spaceship with air to breathe, water to sip, and shiny visors for sun protection.',
    'Astronauts tie their sleeping bags to the wall at bedtime so they don’t float around while dreaming!',
  ],
  'royal-wizard': [
    'Tall pointed hats and stars have appeared in fairy tales and bedtime stories for hundreds of years!',
    'Adding sparkles, crescents, and curls around a wand makes pictures feel full of storybook magic.',
    'Deep midnight blue and sunny gold make wizard robes look extra starry.',
  ],
  'rescue-fire-truck': [
    'Fire trucks are painted bright red or lime yellow so drivers can spot them from far away right away!',
    'Some fire engine ladders can stretch up higher than a 10-story building!',
    'Firefighters keep hoses rolled neatly on the side so they can hook up to water in seconds.',
  ],
  'flutter-butterfly': [
    'Butterflies taste sweet flower nectar using tiny sensors on the bottoms of their feet!',
    'A butterfly’s two wings always match like mirror images — whatever pattern is on the left matches the right!',
    'Before flying, every butterfly starts out as a wiggly caterpillar tucked inside a cozy chrysalis.',
  ],
  'ice-cream-sundae': [
    'The first ice cream cones became popular at a big fair when an ice cream seller ran out of bowls and rolled waffles instead!',
    'It takes around 50 licks to finish a single scoop of cold ice cream.',
    'Adding a cherry on top gives sundaes a bright pop of red contrast.',
  ],
  'storybook-castle': [
    'Medieval castles often had tall round towers because curved walls were much stronger than sharp corners!',
    'Bright flags flying from the tallest spire showed travelers who lived inside the castle.',
    'Many storybook castles had wide water moats with wooden drawbridges that lifted up like doors.',
  ],
  'trophy-number-one': [
    'Trophies have been awarded since ancient Greece — back then, winners sometimes received olive wreaths or painted jars!',
    'Number 1 stands tall like a pillar, and adding stars around it celebrates practicing something new.',
    'Every great artist starts with practice — finishing a drawing is always worth celebrating!',
  ],
};

const KEYWORD_FACTS: Array<{ keywords: string[]; facts: string[] }> = [
  {
    keywords: ['fish', 'goldfish', 'shark', 'whale', 'dolphin', 'nemo', 'ocean'],
    facts: TEMPLATE_FUN_FACTS['little-fish'],
  },
  {
    keywords: ['cat', 'kitty', 'kitten'],
    facts: TEMPLATE_FUN_FACTS['kitty-cat'],
  },
  {
    keywords: ['dog', 'puppy', 'pup'],
    facts: TEMPLATE_FUN_FACTS['bouncy-puppy'],
  },
  {
    keywords: ['bird', 'chick', 'duck', 'owl', 'penguin', 'eagle'],
    facts: [
      'Birds have lightweight hollow bones that help them soar gracefully into the sky!',
      'Every bird has feathers — no other animal on Earth grows feathers.',
      ...TEMPLATE_FUN_FACTS['chubby-chick'],
    ],
  },
  {
    keywords: ['dino', 'dinosaur', 'rex'],
    facts: TEMPLATE_FUN_FACTS['playful-dinosaur'],
  },
  {
    keywords: ['elephant'],
    facts: TEMPLATE_FUN_FACTS['gentle-elephant'],
  },
  {
    keywords: ['lion', 'tiger'],
    facts: TEMPLATE_FUN_FACTS['sunny-lion'],
  },
  {
    keywords: ['butterfly', 'bug', 'bee'],
    facts: TEMPLATE_FUN_FACTS['flutter-butterfly'],
  },
  {
    keywords: ['car', 'truck', 'bus', 'train', 'van'],
    facts: TEMPLATE_FUN_FACTS['zoom-car'],
  },
  {
    keywords: ['rocket', 'ship', 'planet', 'moon', 'space'],
    facts: TEMPLATE_FUN_FACTS['space-rocket'],
  },
  {
    keywords: ['flower', 'rose', 'tulip', 'daisy', 'plant', 'tree'],
    facts: TEMPLATE_FUN_FACTS['smiling-flower'],
  },
  {
    keywords: ['house', 'home', 'cabin', 'barn', 'building'],
    facts: TEMPLATE_FUN_FACTS['cozy-house'],
  },
  {
    keywords: ['castle', 'palace', 'tower'],
    facts: TEMPLATE_FUN_FACTS['storybook-castle'],
  },
  {
    keywords: ['apple', 'orange', 'banana', 'berry', 'fruit'],
    facts: TEMPLATE_FUN_FACTS['sweet-apple'],
  },
  {
    keywords: ['sun', 'rainbow', 'cloud'],
    facts: TEMPLATE_FUN_FACTS['rainbow-clouds'],
  },
];

const CATEGORY_FACTS: Record<KidsCategory | 'freestyle', string[]> = {
  animals: [
    'Animals come in all kinds of helpful shapes — ovals for bodies, circles for heads, and triangles for ears!',
    'Baby animals learn by playing and exploring, just like kids learn new games and drawings.',
    'Spots, stripes, and bright feathers help animals blend in or say hello to their families.',
  ],
  characters: [
    'Cartoon artists build friendly characters out of simple circles, squares, and big expressive eyes!',
    'Changing how high or curved eyebrows sit can instantly turn a face sleepy, surprised, or super happy.',
    'Giving a character bright shoes or a fun hat makes them memorable right away!',
  ],
  vehicles: [
    'Almost every rolling vehicle uses big round circles for wheels and rectangles for bodies!',
    'Train engines, fire trucks, and rockets all started as clever ideas sketched out on paper first.',
    'Adding headlights and windows brings any vehicle drawing right to life.',
  ],
  nature: [
    'Shapes in nature repeat everywhere — spirals in snail shells, stars in flowers, and arcs in rainbows!',
    'Spending time noticing leaves, clouds, and bugs gives artists endless ideas to draw.',
    'Rain, sunshine, and wind work together to help trees and flowers bloom.',
  ],
  food: [
    'Brightly coloured fruits and veggies get their cheerful reds, oranges, and greens from natural plant vitamins!',
    'Circles, ovals, and hearts can help you sketch almost any fruit in your kitchen.',
    'Seeds hidden inside apples and oranges can grow into whole new trees!',
  ],
  buildings: [
    'Architects start designing real houses and castles by sketching rectangles, squares, and triangle roofs!',
    'Big doors welcome people inside, while tall towers help spot landmarks from far away.',
    'Adding tiny windows, chimneys, and paths turns a plain box into a cozy building.',
  ],
  letters: [
    'Every letter and number is built from simple straight lines, loops, and curves!',
    'Practicing big bubble letters trains your hand to draw smooth, confident shapes.',
    'Letters team up to spell names, stories, and signs all around your town.',
  ],
  freestyle: [
    'Every famous painting ever made started with one brave first line on blank paper!',
    'Combining circles, squares, triangles, and stars lets you invent anything you can dream up.',
    'Taking little pauses while drawing helps your eyes spot fun details to add next!',
  ],
};

export function getKidsFunFacts(
  template: Pick<KidsTemplate, 'id' | 'title' | 'category' | 'funFacts'>,
  mode: 'step-by-step' | 'trace' | 'colouring' | 'free-draw'
): string[] {
  if (Array.isArray(template.funFacts) && template.funFacts.length > 0) {
    return template.funFacts;
  }
  if (mode === 'free-draw') {
    return CATEGORY_FACTS.freestyle;
  }
  const byId = TEMPLATE_FUN_FACTS[template.id];
  if (byId && byId.length > 0) {
    return byId;
  }
  const lowerTitle = (template.title || '').toLowerCase();
  const byKeyword = KEYWORD_FACTS.find((entry) =>
    entry.keywords.some((kw) => lowerTitle.includes(kw))
  );
  if (byKeyword) {
    return byKeyword.facts;
  }
  return CATEGORY_FACTS[template.category] || CATEGORY_FACTS.freestyle;
}

export function getKidsFunFactEntry(
  template: Pick<KidsTemplate, 'id' | 'title' | 'category' | 'funFacts'>,
  mode: 'step-by-step' | 'trace' | 'colouring' | 'free-draw',
  factIndex: number
): KidsFunFactEntry {
  const facts = getKidsFunFacts(template, mode);
  const safeIdx = ((factIndex % facts.length) + facts.length) % facts.length;
  const encIdx = ((factIndex % ENCOURAGEMENTS.length) + ENCOURAGEMENTS.length) % ENCOURAGEMENTS.length;
  return {
    encouragement: ENCOURAGEMENTS[encIdx],
    fact: facts[safeIdx],
  };
}
