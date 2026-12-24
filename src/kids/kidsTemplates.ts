import { KidsCategory, KidsPrimitive, KidsTemplate } from './kidsTypes';

export const KIDS_CATEGORIES: Array<{
  id: KidsCategory;
  label: string;
  accent: string;
}> = [
  { id: 'animals', label: 'Animals', accent: '#F97316' },
  { id: 'characters', label: 'Cartoon Characters', accent: '#8B5CF6' },
  { id: 'vehicles', label: 'Vehicles', accent: '#2563EB' },
  { id: 'nature', label: 'Nature', accent: '#10B981' },
  { id: 'food', label: 'Fruits & Veggies', accent: '#EF4444' },
  { id: 'buildings', label: 'Houses & Buildings', accent: '#0EA5E9' },
  { id: 'letters', label: 'Numbers & Letters', accent: '#EC4899' },
];

export const KIDS_PALETTE_COLORS: Array<{ name: string; hex: string }> = [
  { name: 'Cherry Red', hex: '#EF4444' },
  { name: 'Tangerine', hex: '#F97316' },
  { name: 'Sunny Yellow', hex: '#FACC15' },
  { name: 'Lime Green', hex: '#84CC16' },
  { name: 'Meadow Green', hex: '#10B981' },
  { name: 'Aqua Mint', hex: '#14B8A6' },
  { name: 'Sky Blue', hex: '#38BDF8' },
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Grape Purple', hex: '#8B5CF6' },
  { name: 'Bubblegum Pink', hex: '#EC4899' },
  { name: 'Warm Peach', hex: '#FDBA74' },
  { name: 'Cocoa Brown', hex: '#92400E' },
  { name: 'Charcoal', hex: '#1E293B' },
  { name: 'Cloud White', hex: '#FFFFFF' },
];

export const KIDS_TEMPLATES: KidsTemplate[] = [
  // ======================== BEGINNER (AGES 3–5: SINGLE SHAPES & 1–2 STEP STARTERS) ========================
  {
    id: 'bright-sun',
    title: 'Bright Sun',
    category: 'nature',
    ageLevel: 'beginner',
    accentColor: '#FACC15',
    suggestedColors: ['#FACC15', '#F97316', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw one big round circle for a happy sun!',
        hint: 'Take your time and loop all the way around.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.5, r: 0.3 }],
      },
    ],
  },
  {
    id: 'shining-star',
    title: 'Shining Star',
    category: 'characters',
    ageLevel: 'beginner',
    accentColor: '#F59E0B',
    suggestedColors: ['#FACC15', '#F97316', '#8B5CF6'],
    steps: [
      {
        instruction: 'Trace one big 5-point star in the middle.',
        hint: 'Follow the pointy corners all the way around!',
        primitives: [{ type: 'star', cx: 0.5, cy: 0.52, outerR: 0.33, innerR: 0.15, points: 5 }],
      },
    ],
  },
  {
    id: 'big-heart',
    title: 'Big Happy Heart',
    category: 'characters',
    ageLevel: 'beginner',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#EF4444', '#FACC15'],
    steps: [
      {
        instruction: 'Draw one big cheerful heart shape.',
        hint: 'Curve up on both sides and meet at the bottom point!',
        primitives: [{ type: 'heart', cx: 0.5, cy: 0.48, size: 0.3 }],
      },
    ],
  },
  {
    id: 'juicy-orange',
    title: 'Juicy Orange',
    category: 'food',
    ageLevel: 'beginner',
    accentColor: '#F97316',
    suggestedColors: ['#F97316', '#10B981', '#FACC15'],
    steps: [
      {
        instruction: 'Draw one round circle for the juicy orange.',
        hint: 'Big and round right in the middle!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.55, r: 0.27 }],
      },
      {
        instruction: 'Add a little oval leaf on top.',
        hint: 'Tilt the oval gently to the side.',
        primitives: [{ type: 'ellipse', cx: 0.58, cy: 0.24, rx: 0.1, ry: 0.05, rotation: -0.35 }],
      },
    ],
  },
  {
    id: 'little-fish',
    title: 'Little Fish',
    category: 'animals',
    ageLevel: 'beginner',
    accentColor: '#38BDF8',
    suggestedColors: ['#38BDF8', '#F97316', '#FACC15'],
    steps: [
      {
        instruction: 'Draw a big oval for the fish body.',
        hint: 'Make it wide like a smooth pebble.',
        primitives: [{ type: 'ellipse', cx: 0.44, cy: 0.5, rx: 0.26, ry: 0.18 }],
      },
      {
        instruction: 'Add a triangle tail and one little eye!',
        hint: 'Attach the triangle at the back of the oval.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.68, 0.5],
              [0.86, 0.34],
              [0.86, 0.66],
            ],
          },
          { type: 'circle', cx: 0.31, cy: 0.46, r: 0.035 },
        ],
      },
    ],
  },
  {
    id: 'chubby-chick',
    title: 'Chubby Chick',
    category: 'animals',
    ageLevel: 'beginner',
    accentColor: '#FACC15',
    suggestedColors: ['#FACC15', '#F97316', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw one big round circle for the baby chick.',
        hint: 'Leave a little space on the right for the beak.',
        primitives: [{ type: 'circle', cx: 0.48, cy: 0.52, r: 0.27 }],
      },
      {
        instruction: 'Add two dot eyes and a tiny triangle beak!',
        hint: 'Yellow body and orange beak look adorable.',
        primitives: [
          { type: 'circle', cx: 0.42, cy: 0.45, r: 0.032 },
          { type: 'circle', cx: 0.56, cy: 0.45, r: 0.032 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.46, 0.52],
              [0.54, 0.52],
              [0.5, 0.59],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'balloon-ride',
    title: 'Hot Air Balloon',
    category: 'vehicles',
    ageLevel: 'beginner',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#FACC15', '#38BDF8', '#92400E'],
    steps: [
      {
        instruction: 'Draw a big circle floating near the top.',
        hint: 'Leave room underneath for the basket!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.4, r: 0.26 }],
      },
      {
        instruction: 'Add a small square basket below with two ropes.',
        hint: 'Connect the balloon to the basket!',
        primitives: [
          { type: 'rect', x: 0.41, y: 0.74, w: 0.18, h: 0.14, radius: 0.025 },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.41, 0.64],
              [0.44, 0.74],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.59, 0.64],
              [0.56, 0.74],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'triangle-tent',
    title: 'Camping Tent',
    category: 'buildings',
    ageLevel: 'beginner',
    accentColor: '#10B981',
    suggestedColors: ['#10B981', '#FACC15', '#F97316'],
    steps: [
      {
        instruction: 'Draw one big triangle for the camping tent.',
        hint: 'Make a wide flat bottom and a tall pointy top!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.16, 0.78],
              [0.5, 0.22],
              [0.84, 0.78],
            ],
          },
        ],
      },
      {
        instruction: 'Add a cozy triangle door inside.',
        hint: 'Put the smaller triangle right at the bottom center.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.39, 0.78],
              [0.5, 0.52],
              [0.61, 0.78],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'circle-letter-o',
    title: 'Bubble Letter O',
    category: 'letters',
    ageLevel: 'beginner',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#38BDF8', '#FACC15'],
    steps: [
      {
        instruction: 'Draw one big circle for the outside of letter O.',
        hint: 'Big and smooth!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.5, r: 0.3 }],
      },
      {
        instruction: 'Draw a smaller circle right in the middle.',
        hint: 'Now it looks like a yummy donut O!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.5, r: 0.13 }],
      },
    ],
  },
  {
    id: 'smiling-number-8',
    title: 'Smiling Number 8',
    category: 'letters',
    ageLevel: 'beginner',
    accentColor: '#F97316',
    suggestedColors: ['#F97316', '#10B981', '#FACC15', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a bright circle on top for the upper loop of 8.',
        hint: 'Like a snowman’s head!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.32, r: 0.16 }],
      },
      {
        instruction: 'Draw a slightly bigger circle below touching the top one.',
        hint: 'Two stacked circles make a super easy 8!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.66, r: 0.2 }],
      },
      {
        instruction: 'Add cute inner rings, eyes, and a big happy grin!',
        hint: 'Give your number 8 its own personality.',
        primitives: [
          { type: 'circle', cx: 0.44, cy: 0.3, r: 0.026 },
          { type: 'circle', cx: 0.56, cy: 0.3, r: 0.026 },
          { type: 'arc', cx: 0.5, cy: 0.34, r: 0.055, startAngle: 0.2, endAngle: Math.PI - 0.2 },
          { type: 'circle', cx: 0.5, cy: 0.66, r: 0.08 },
        ],
      },
    ],
  },
  {
    id: 'watermelon-slice',
    title: 'Watermelon Slice',
    category: 'food',
    ageLevel: 'beginner',
    accentColor: '#10B981',
    suggestedColors: ['#EF4444', '#10B981', '#1E293B'],
    steps: [
      {
        instruction: 'Draw a wide triangle slice for the yummy watermelon.',
        hint: 'Point it down like a slice of pizza!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.2, 0.34],
              [0.8, 0.34],
              [0.5, 0.82],
            ],
          },
        ],
      },
      {
        instruction: 'Add a green rind bar at the top and a few round seeds!',
        hint: 'Colour the top green and the inside bright red.',
        primitives: [
          { type: 'rect', x: 0.2, y: 0.26, w: 0.6, h: 0.08, radius: 0.03 },
          { type: 'circle', cx: 0.42, cy: 0.48, r: 0.024 },
          { type: 'circle', cx: 0.58, cy: 0.48, r: 0.024 },
          { type: 'circle', cx: 0.5, cy: 0.61, r: 0.024 },
        ],
      },
    ],
  },

  // ======================== EXPLORER (AGES 6–8: 3–4 STEP CARTOON DRAWINGS) ========================
  {
    id: 'kitty-cat',
    title: 'Happy Kitty',
    category: 'animals',
    ageLevel: 'explorer',
    accentColor: '#F97316',
    suggestedColors: ['#FDBA74', '#EC4899', '#38BDF8', '#FACC15'],
    steps: [
      {
        instruction: 'Draw a big round circle for the kitty head.',
        hint: 'Start near the middle and loop all the way around.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.56, r: 0.28 }],
      },
      {
        instruction: 'Add two pointy triangle ears on top.',
        hint: 'One ear on the left, one ear on the right!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.27, 0.38],
              [0.24, 0.14],
              [0.42, 0.29],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.73, 0.38],
              [0.76, 0.14],
              [0.58, 0.29],
            ],
          },
        ],
      },
      {
        instruction: 'Draw two round eyes and a cute triangle nose.',
        hint: 'Keep the eyes wide and friendly.',
        primitives: [
          { type: 'circle', cx: 0.39, cy: 0.51, r: 0.045 },
          { type: 'circle', cx: 0.61, cy: 0.51, r: 0.045 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.46, 0.58],
              [0.54, 0.58],
              [0.5, 0.63],
            ],
          },
        ],
      },
      {
        instruction: 'Add a happy smile and three whiskers on each cheek!',
        hint: 'Long gentle lines make great whiskers.',
        primitives: [
          { type: 'arc', cx: 0.45, cy: 0.65, r: 0.055, startAngle: 0.15, endAngle: Math.PI - 0.1 },
          { type: 'arc', cx: 0.55, cy: 0.65, r: 0.055, startAngle: 0.1, endAngle: Math.PI - 0.15 },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.29, 0.57],
              [0.14, 0.53],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.28, 0.62],
              [0.13, 0.63],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.71, 0.57],
              [0.86, 0.53],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.72, 0.62],
              [0.87, 0.63],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'bouncy-puppy',
    title: 'Bouncy Puppy',
    category: 'animals',
    ageLevel: 'explorer',
    accentColor: '#92400E',
    suggestedColors: ['#FDBA74', '#92400E', '#EF4444', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a big circle for the puppy head.',
        hint: 'Make it nice and round.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.52, r: 0.25 }],
      },
      {
        instruction: 'Add two floppy oval ears hanging down on each side.',
        hint: 'Tilted ovals look like soft puppy ears!',
        primitives: [
          { type: 'ellipse', cx: 0.24, cy: 0.53, rx: 0.09, ry: 0.19, rotation: 0.25 },
          { type: 'ellipse', cx: 0.76, cy: 0.53, rx: 0.09, ry: 0.19, rotation: -0.25 },
        ],
      },
      {
        instruction: 'Draw two bright eyes and a big oval nose.',
        hint: 'Put a round snout circle around the nose too.',
        primitives: [
          { type: 'circle', cx: 0.41, cy: 0.45, r: 0.042 },
          { type: 'circle', cx: 0.59, cy: 0.45, r: 0.042 },
          { type: 'ellipse', cx: 0.5, cy: 0.58, rx: 0.065, ry: 0.045 },
        ],
      },
      {
        instruction: 'Finish with a happy smile and a colourful collar.',
        hint: 'Add a round tag in the middle of the collar!',
        primitives: [
          { type: 'arc', cx: 0.5, cy: 0.63, r: 0.07, startAngle: 0.2, endAngle: Math.PI - 0.2 },
          { type: 'rect', x: 0.34, y: 0.76, w: 0.32, h: 0.08, radius: 0.04 },
          { type: 'circle', cx: 0.5, cy: 0.87, r: 0.045 },
        ],
      },
    ],
  },
  {
    id: 'sunny-lion',
    title: 'Sunny Lion',
    category: 'animals',
    ageLevel: 'explorer',
    accentColor: '#F59E0B',
    suggestedColors: ['#FACC15', '#F97316', '#92400E', '#10B981'],
    steps: [
      {
        instruction: 'Draw a big circle for the lion’s fluffy mane.',
        hint: 'Leave space around the outside for ears!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.48, r: 0.31 }],
      },
      {
        instruction: 'Draw a smaller circle inside for the lion’s face and two round ears.',
        hint: 'Put the ears right at the top corners.',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.5, r: 0.2 },
          { type: 'circle', cx: 0.33, cy: 0.32, r: 0.065 },
          { type: 'circle', cx: 0.67, cy: 0.32, r: 0.065 },
        ],
      },
      {
        instruction: 'Add eyes, a triangle nose, and a gentle smile.',
        hint: 'Keep the face cheerful and kind.',
        primitives: [
          { type: 'circle', cx: 0.43, cy: 0.46, r: 0.032 },
          { type: 'circle', cx: 0.57, cy: 0.46, r: 0.032 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.46, 0.52],
              [0.54, 0.52],
              [0.5, 0.57],
            ],
          },
          { type: 'arc', cx: 0.5, cy: 0.58, r: 0.065, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
      {
        instruction: 'Add the lion’s body and two front paws at the bottom.',
        hint: 'A rounded box and two ovals work great!',
        primitives: [
          { type: 'rect', x: 0.37, y: 0.75, w: 0.26, h: 0.16, radius: 0.07 },
          { type: 'ellipse', cx: 0.41, cy: 0.9, rx: 0.06, ry: 0.04 },
          { type: 'ellipse', cx: 0.59, cy: 0.9, rx: 0.06, ry: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'friendly-robot',
    title: 'Friendly Robot',
    category: 'characters',
    ageLevel: 'explorer',
    accentColor: '#2563EB',
    suggestedColors: ['#38BDF8', '#2563EB', '#FACC15', '#EF4444'],
    steps: [
      {
        instruction: 'Draw a big rounded square for the robot’s head.',
        hint: 'Keep the corners nice and smooth.',
        primitives: [{ type: 'rect', x: 0.32, y: 0.22, w: 0.36, h: 0.28, radius: 0.05 }],
      },
      {
        instruction: 'Add a glowing antenna on top and a square robot body below.',
        hint: 'Draw a little circle at the tip of the antenna!',
        primitives: [
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.5, 0.22],
              [0.5, 0.13],
            ],
          },
          { type: 'circle', cx: 0.5, cy: 0.1, r: 0.035 },
          { type: 'rect', x: 0.28, y: 0.53, w: 0.44, h: 0.34, radius: 0.05 },
        ],
      },
      {
        instruction: 'Draw two round eyes and a happy mouth on the face.',
        hint: 'Big bright circles make a friendly robot.',
        primitives: [
          { type: 'circle', cx: 0.42, cy: 0.34, r: 0.045 },
          { type: 'circle', cx: 0.58, cy: 0.34, r: 0.045 },
          { type: 'rect', x: 0.4, y: 0.42, w: 0.2, h: 0.04, radius: 0.02 },
        ],
      },
      {
        instruction: 'Finish with robot arms and three colourful chest buttons!',
        hint: 'Pick bright colours for the buttons.',
        primitives: [
          { type: 'rect', x: 0.15, y: 0.57, w: 0.12, h: 0.08, radius: 0.03 },
          { type: 'rect', x: 0.73, y: 0.57, w: 0.12, h: 0.08, radius: 0.03 },
          { type: 'circle', cx: 0.4, cy: 0.67, r: 0.04 },
          { type: 'circle', cx: 0.5, cy: 0.67, r: 0.04 },
          { type: 'circle', cx: 0.6, cy: 0.67, r: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'super-kid',
    title: 'Super Star Kid',
    category: 'characters',
    ageLevel: 'explorer',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#2563EB', '#FACC15', '#FDBA74'],
    steps: [
      {
        instruction: 'Draw a circle for the superhero’s head.',
        hint: 'Place it near the upper middle of the page.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.32, r: 0.17 }],
      },
      {
        instruction: 'Add a superhero mask, two smiling eyes, and a grin.',
        hint: 'A wide rounded band makes a cool hero mask.',
        primitives: [
          { type: 'rect', x: 0.35, y: 0.26, w: 0.3, h: 0.09, radius: 0.045 },
          { type: 'circle', cx: 0.43, cy: 0.305, r: 0.025 },
          { type: 'circle', cx: 0.57, cy: 0.305, r: 0.025 },
          { type: 'arc', cx: 0.5, cy: 0.36, r: 0.06, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
      {
        instruction: 'Draw the hero’s suit and a billowing cape behind.',
        hint: 'Triangles and rectangles make strong shapes!',
        primitives: [
          { type: 'rect', x: 0.36, y: 0.5, w: 0.28, h: 0.34, radius: 0.06 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.36, 0.52],
              [0.16, 0.84],
              [0.36, 0.84],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.64, 0.52],
              [0.84, 0.84],
              [0.64, 0.84],
            ],
          },
        ],
      },
      {
        instruction: 'Add a bright hero star right on the chest!',
        hint: 'Five pointy tips make a shining star.',
        primitives: [{ type: 'star', cx: 0.5, cy: 0.66, outerR: 0.09, innerR: 0.042, points: 5 }],
      },
    ],
  },
  {
    id: 'smiling-monster',
    title: 'Silly Monster',
    category: 'characters',
    ageLevel: 'explorer',
    accentColor: '#10B981',
    suggestedColors: ['#84CC16', '#8B5CF6', '#FACC15', '#EC4899'],
    steps: [
      {
        instruction: 'Draw a big friendly oval for the monster body.',
        hint: 'Tall and squishy!',
        primitives: [{ type: 'ellipse', cx: 0.5, cy: 0.55, rx: 0.26, ry: 0.3 }],
      },
      {
        instruction: 'Add two playful triangle horns on top.',
        hint: 'Little horns make your monster cute, not scary!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.32, 0.33],
              [0.26, 0.16],
              [0.42, 0.26],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.68, 0.33],
              [0.74, 0.16],
              [0.58, 0.26],
            ],
          },
        ],
      },
      {
        instruction: 'Draw one giant cyclops eye in the middle.',
        hint: 'Make a big circle with a smaller circle inside.',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.44, r: 0.1 },
          { type: 'circle', cx: 0.5, cy: 0.44, r: 0.045 },
        ],
      },
      {
        instruction: 'Add a silly wide smile and two stubby feet.',
        hint: 'Use bright cheerful colours!',
        primitives: [
          { type: 'arc', cx: 0.5, cy: 0.59, r: 0.12, startAngle: 0.15, endAngle: Math.PI - 0.15 },
          { type: 'ellipse', cx: 0.38, cy: 0.87, rx: 0.07, ry: 0.04 },
          { type: 'ellipse', cx: 0.62, cy: 0.87, rx: 0.07, ry: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'zoom-car',
    title: 'Zoom Race Car',
    category: 'vehicles',
    ageLevel: 'explorer',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#FACC15', '#38BDF8', '#1E293B'],
    steps: [
      {
        instruction: 'Draw a long rounded rectangle for the car body.',
        hint: 'Make it nice and wide across the page.',
        primitives: [{ type: 'rect', x: 0.16, y: 0.48, w: 0.68, h: 0.22, radius: 0.08 }],
      },
      {
        instruction: 'Add a top cabin window for the driver.',
        hint: 'A rounded roof shape right on top!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.28, 0.48],
              [0.38, 0.29],
              [0.62, 0.29],
              [0.72, 0.48],
            ],
          },
          { type: 'rect', x: 0.41, y: 0.34, w: 0.18, h: 0.1, radius: 0.02 },
        ],
      },
      {
        instruction: 'Draw two big round wheels underneath.',
        hint: 'Add smaller inner circles for hubcaps!',
        primitives: [
          { type: 'circle', cx: 0.31, cy: 0.72, r: 0.1 },
          { type: 'circle', cx: 0.31, cy: 0.72, r: 0.045 },
          { type: 'circle', cx: 0.69, cy: 0.72, r: 0.1 },
          { type: 'circle', cx: 0.69, cy: 0.72, r: 0.045 },
        ],
      },
      {
        instruction: 'Finish with a bright headlight and a racing number circle.',
        hint: 'Pick fast, bold colours!',
        primitives: [
          { type: 'circle', cx: 0.8, cy: 0.57, r: 0.04 },
          { type: 'circle', cx: 0.5, cy: 0.59, r: 0.06 },
        ],
      },
    ],
  },
  {
    id: 'space-rocket',
    title: 'Space Rocket',
    category: 'vehicles',
    ageLevel: 'explorer',
    accentColor: '#2563EB',
    suggestedColors: ['#FFFFFF', '#EF4444', '#38BDF8', '#FACC15'],
    steps: [
      {
        instruction: 'Draw a tall rounded capsule for the rocket body.',
        hint: 'Point it straight up toward the stars!',
        primitives: [{ type: 'rect', x: 0.38, y: 0.28, w: 0.24, h: 0.44, radius: 0.08 }],
      },
      {
        instruction: 'Add a pointed triangle nose cone on top.',
        hint: 'Connect the left and right top corners to a point.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.38, 0.3],
              [0.5, 0.12],
              [0.62, 0.3],
            ],
          },
        ],
      },
      {
        instruction: 'Draw two rocket fins on the sides and a round window.',
        hint: 'Astronauts look out through the porthole!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.38, 0.54],
              [0.24, 0.72],
              [0.38, 0.7],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.62, 0.54],
              [0.76, 0.72],
              [0.62, 0.7],
            ],
          },
          { type: 'circle', cx: 0.5, cy: 0.44, r: 0.065 },
        ],
      },
      {
        instruction: 'Add a fiery blast-off flame and stars around the rocket!',
        hint: 'Use red, orange, and yellow for the rocket fire.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.42, 0.72],
              [0.5, 0.91],
              [0.58, 0.72],
            ],
          },
          { type: 'star', cx: 0.2, cy: 0.25, outerR: 0.05, innerR: 0.022, points: 5 },
          { type: 'star', cx: 0.8, cy: 0.32, outerR: 0.055, innerR: 0.024, points: 5 },
        ],
      },
    ],
  },
  {
    id: 'smiling-flower',
    title: 'Happy Flower',
    category: 'nature',
    ageLevel: 'explorer',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#FACC15', '#10B981', '#F97316'],
    steps: [
      {
        instruction: 'Draw a round circle for the flower center.',
        hint: 'Leave room all around it for petals.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.38, r: 0.11 }],
      },
      {
        instruction: 'Add six puffy petals all the way around.',
        hint: 'Think of them like little circles hugging the center!',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.19, r: 0.09 },
          { type: 'circle', cx: 0.66, cy: 0.28, r: 0.09 },
          { type: 'circle', cx: 0.66, cy: 0.47, r: 0.09 },
          { type: 'circle', cx: 0.5, cy: 0.57, r: 0.09 },
          { type: 'circle', cx: 0.34, cy: 0.47, r: 0.09 },
          { type: 'circle', cx: 0.34, cy: 0.28, r: 0.09 },
        ],
      },
      {
        instruction: 'Draw a green stem going down and two leafy ovals.',
        hint: 'Place one leaf on the left and one on the right.',
        primitives: [
          { type: 'rect', x: 0.475, y: 0.65, w: 0.05, h: 0.26, radius: 0.02 },
          { type: 'ellipse', cx: 0.37, cy: 0.77, rx: 0.09, ry: 0.045, rotation: -0.4 },
          { type: 'ellipse', cx: 0.63, cy: 0.77, rx: 0.09, ry: 0.045, rotation: 0.4 },
        ],
      },
      {
        instruction: 'Add two happy eyes and a big smile in the flower center!',
        hint: 'Yellow centers look super sunny.',
        primitives: [
          { type: 'circle', cx: 0.46, cy: 0.36, r: 0.02 },
          { type: 'circle', cx: 0.54, cy: 0.36, r: 0.02 },
          { type: 'arc', cx: 0.5, cy: 0.4, r: 0.045, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
    ],
  },
  {
    id: 'rainbow-clouds',
    title: 'Rainbow & Clouds',
    category: 'nature',
    ageLevel: 'explorer',
    accentColor: '#10B981',
    suggestedColors: ['#EF4444', '#F97316', '#FACC15', '#10B981', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a puffy cloud on the left and another on the right.',
        hint: 'Join round circles side by side!',
        primitives: [
          { type: 'circle', cx: 0.2, cy: 0.65, r: 0.085 },
          { type: 'circle', cx: 0.3, cy: 0.62, r: 0.095 },
          { type: 'circle', cx: 0.38, cy: 0.66, r: 0.075 },
          { type: 'circle', cx: 0.62, cy: 0.66, r: 0.075 },
          { type: 'circle', cx: 0.7, cy: 0.62, r: 0.095 },
          { type: 'circle', cx: 0.8, cy: 0.65, r: 0.085 },
        ],
      },
      {
        instruction: 'Draw a big rainbow arch connecting the two clouds.',
        hint: 'Sweep smoothly from left cloud to right cloud!',
        primitives: [{ type: 'arc', cx: 0.5, cy: 0.63, r: 0.34, startAngle: Math.PI, endAngle: 0 }],
      },
      {
        instruction: 'Add two more curved arches inside for colourful stripes!',
        hint: 'Follow the curve of your first arch.',
        primitives: [
          { type: 'arc', cx: 0.5, cy: 0.63, r: 0.27, startAngle: Math.PI, endAngle: 0 },
          { type: 'arc', cx: 0.5, cy: 0.63, r: 0.2, startAngle: Math.PI, endAngle: 0 },
        ],
      },
      {
        instruction: 'Draw a shining sun peeking from the corner!',
        hint: 'Yellow sunshine lights up the sky.',
        primitives: [{ type: 'circle', cx: 0.18, cy: 0.22, r: 0.09 }],
      },
    ],
  },
  {
    id: 'sweet-apple',
    title: 'Sweet Apple',
    category: 'food',
    ageLevel: 'explorer',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#10B981', '#92400E', '#FACC15'],
    steps: [
      {
        instruction: 'Draw a big round plump shape for the apple.',
        hint: 'Big and smooth in the center!',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.56, r: 0.26 }],
      },
      {
        instruction: 'Add a brown stem and a fresh green leaf on top.',
        hint: 'Draw a tilted oval for the leaf!',
        primitives: [
          { type: 'rect', x: 0.48, y: 0.18, w: 0.045, h: 0.13, radius: 0.02 },
          { type: 'ellipse', cx: 0.6, cy: 0.23, rx: 0.095, ry: 0.048, rotation: -0.35 },
        ],
      },
      {
        instruction: 'Draw a happy little face on your apple!',
        hint: 'Two bright eyes and a sweet smile.',
        primitives: [
          { type: 'circle', cx: 0.43, cy: 0.53, r: 0.028 },
          { type: 'circle', cx: 0.57, cy: 0.53, r: 0.028 },
          { type: 'arc', cx: 0.5, cy: 0.59, r: 0.06, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
    ],
  },
  {
    id: 'yummy-strawberry',
    title: 'Yummy Strawberry',
    category: 'food',
    ageLevel: 'explorer',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#10B981', '#FACC15', '#EC4899'],
    steps: [
      {
        instruction: 'Draw a plump upside-down triangle with rounded corners.',
        hint: 'Wide at the top, gently pointed at the bottom!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.28, 0.34],
              [0.72, 0.34],
              [0.64, 0.68],
              [0.5, 0.84],
              [0.36, 0.68],
            ],
          },
        ],
      },
      {
        instruction: 'Add a leafy green crown on top of the berry.',
        hint: 'Make pointy triangle leaves!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.3, 0.34],
              [0.4, 0.22],
              [0.5, 0.32],
              [0.6, 0.22],
              [0.7, 0.34],
            ],
          },
          { type: 'rect', x: 0.48, y: 0.16, w: 0.04, h: 0.1, radius: 0.02 },
        ],
      },
      {
        instruction: 'Sprinkle tiny golden seeds across the strawberry.',
        hint: 'Little circle dots look just like real seeds!',
        primitives: [
          { type: 'circle', cx: 0.4, cy: 0.47, r: 0.02 },
          { type: 'circle', cx: 0.5, cy: 0.44, r: 0.02 },
          { type: 'circle', cx: 0.6, cy: 0.47, r: 0.02 },
          { type: 'circle', cx: 0.44, cy: 0.62, r: 0.02 },
          { type: 'circle', cx: 0.56, cy: 0.62, r: 0.02 },
          { type: 'circle', cx: 0.5, cy: 0.73, r: 0.02 },
        ],
      },
      {
        instruction: 'Add a sweet smiling face in the middle!',
        hint: 'Give your strawberry a happy grin.',
        primitives: [
          { type: 'arc', cx: 0.5, cy: 0.53, r: 0.05, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
    ],
  },
  {
    id: 'cozy-house',
    title: 'Cozy House',
    category: 'buildings',
    ageLevel: 'explorer',
    accentColor: '#0EA5E9',
    suggestedColors: ['#FACC15', '#EF4444', '#38BDF8', '#92400E'],
    steps: [
      {
        instruction: 'Draw a big square for the house walls.',
        hint: 'Keep the bottom line nice and flat.',
        primitives: [{ type: 'rect', x: 0.26, y: 0.44, w: 0.48, h: 0.4, radius: 0.02 }],
      },
      {
        instruction: 'Put a big pointy triangle roof on top.',
        hint: 'Let the corners stick out just a little bit!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.2, 0.44],
              [0.5, 0.17],
              [0.8, 0.44],
            ],
          },
        ],
      },
      {
        instruction: 'Add a cozy front door and two square windows.',
        hint: 'Place one window on each side of the door.',
        primitives: [
          { type: 'rect', x: 0.44, y: 0.61, w: 0.12, h: 0.23, radius: 0.02 },
          { type: 'rect', x: 0.31, y: 0.53, w: 0.09, h: 0.09, radius: 0.015 },
          { type: 'rect', x: 0.6, y: 0.53, w: 0.09, h: 0.09, radius: 0.015 },
        ],
      },
      {
        instruction: 'Add a brick chimney and a happy sun above the roof!',
        hint: 'Bright yellow and red look great.',
        primitives: [
          { type: 'rect', x: 0.63, y: 0.2, w: 0.08, h: 0.14, radius: 0.01 },
          { type: 'circle', cx: 0.18, cy: 0.19, r: 0.075 },
        ],
      },
    ],
  },
  {
    id: 'treehouse',
    title: 'Cozy Treehouse',
    category: 'buildings',
    ageLevel: 'explorer',
    accentColor: '#10B981',
    suggestedColors: ['#92400E', '#10B981', '#FACC15', '#EF4444'],
    steps: [
      {
        instruction: 'Draw a sturdy tree trunk holding up your house.',
        hint: 'Make it tall and wide at the bottom.',
        primitives: [{ type: 'rect', x: 0.43, y: 0.56, w: 0.14, h: 0.34, radius: 0.02 }],
      },
      {
        instruction: 'Add puffy green tree leaves around the middle.',
        hint: 'Big circles make a soft leafy treetop!',
        primitives: [
          { type: 'circle', cx: 0.28, cy: 0.48, r: 0.13 },
          { type: 'circle', cx: 0.72, cy: 0.48, r: 0.13 },
          { type: 'circle', cx: 0.5, cy: 0.5, r: 0.15 },
        ],
      },
      {
        instruction: 'Draw the wooden treehouse box and triangle roof on top.',
        hint: 'Nestle it right into the branches!',
        primitives: [
          { type: 'rect', x: 0.34, y: 0.28, w: 0.32, h: 0.24, radius: 0.02 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.29, 0.28],
              [0.5, 0.11],
              [0.71, 0.28],
            ],
          },
        ],
      },
      {
        instruction: 'Add a cozy round window and a wooden climbing ladder!',
        hint: 'Every treehouse needs a secret window.',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.39, r: 0.05 },
          { type: 'rect', x: 0.46, y: 0.62, w: 0.08, h: 0.26, radius: 0.01 },
        ],
      },
    ],
  },
  {
    id: 'bubble-letter-a',
    title: 'Bubble Letter A',
    category: 'letters',
    ageLevel: 'explorer',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#38BDF8', '#FACC15', '#8B5CF6'],
    steps: [
      {
        instruction: 'Draw a big bold letter A outline like a tall tent.',
        hint: 'Wide legs at the bottom, flat top!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.42, 0.16],
              [0.58, 0.16],
              [0.8, 0.84],
              [0.64, 0.84],
              [0.58, 0.66],
              [0.42, 0.66],
              [0.36, 0.84],
              [0.2, 0.84],
            ],
          },
        ],
      },
      {
        instruction: 'Draw a little triangle hole inside the top of the A.',
        hint: 'This makes the letter A pop out in bubble style!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.5, 0.31],
              [0.43, 0.52],
              [0.57, 0.52],
            ],
          },
        ],
      },
      {
        instruction: 'Add happy stars and a heart around your awesome letter A!',
        hint: 'A is for Apple, Art, and Awesome!',
        primitives: [
          { type: 'star', cx: 0.2, cy: 0.28, outerR: 0.065, innerR: 0.028, points: 5 },
          { type: 'star', cx: 0.8, cy: 0.28, outerR: 0.065, innerR: 0.028, points: 5 },
          { type: 'heart', cx: 0.5, cy: 0.78, size: 0.055 },
        ],
      },
    ],
  },
  {
    id: 'abc-toy-block',
    title: 'ABC Toy Block',
    category: 'letters',
    ageLevel: 'explorer',
    accentColor: '#2563EB',
    suggestedColors: ['#2563EB', '#EF4444', '#FACC15', '#10B981'],
    steps: [
      {
        instruction: 'Draw a big rounded square for the front of the toy block.',
        hint: 'Place it slightly low and to the left.',
        primitives: [{ type: 'rect', x: 0.2, y: 0.34, w: 0.48, h: 0.48, radius: 0.04 }],
      },
      {
        instruction: 'Add the 3D top and right side faces of the cube.',
        hint: 'Slant lines up and to the right!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.22, 0.34],
              [0.36, 0.2],
              [0.82, 0.2],
              [0.68, 0.34],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.68, 0.34],
              [0.82, 0.2],
              [0.82, 0.68],
              [0.68, 0.82],
            ],
          },
        ],
      },
      {
        instruction: 'Draw a bold triangle-style letter A in the middle.',
        hint: 'Centre it neatly inside the front square.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.44, 0.43],
              [0.57, 0.72],
              [0.31, 0.72],
            ],
          },
        ],
      },
      {
        instruction: 'Decorate the top and side with a fun star and dot!',
        hint: 'Use bright primary block colours.',
        primitives: [
          { type: 'star', cx: 0.52, cy: 0.27, outerR: 0.045, innerR: 0.02, points: 5 },
          { type: 'circle', cx: 0.75, cy: 0.52, r: 0.04 },
        ],
      },
    ],
  },

  // ======================== ARTIST (AGES 9–12: 5–6 STEP COMPLEX MULTI-PART DRAWINGS) ========================
  {
    id: 'playful-dinosaur',
    title: 'Playful Dinosaur',
    category: 'animals',
    ageLevel: 'artist',
    accentColor: '#10B981',
    suggestedColors: ['#10B981', '#84CC16', '#FACC15', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a big plump oval for the dinosaur’s body.',
        hint: 'Place it low and slightly to the right so there’s space for the neck.',
        primitives: [{ type: 'ellipse', cx: 0.54, cy: 0.61, rx: 0.22, ry: 0.14 }],
      },
      {
        instruction: 'Add a long upward neck and a rounded dinosaur head.',
        hint: 'Connect the neck smoothly into the left side of the body.',
        primitives: [
          { type: 'rect', x: 0.28, y: 0.27, w: 0.1, h: 0.29, radius: 0.04 },
          { type: 'ellipse', cx: 0.28, cy: 0.25, rx: 0.11, ry: 0.075 },
        ],
      },
      {
        instruction: 'Draw a sweeping tail and two sturdy dinosaur legs.',
        hint: 'Point the tail out to the right!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.72, 0.56],
              [0.92, 0.48],
              [0.74, 0.67],
            ],
          },
          { type: 'rect', x: 0.39, y: 0.71, w: 0.09, h: 0.16, radius: 0.03 },
          { type: 'rect', x: 0.58, y: 0.71, w: 0.09, h: 0.16, radius: 0.03 },
        ],
      },
      {
        instruction: 'Add a row of spiky triangle plates down the back and neck.',
        hint: 'Make four small triangles lined up neatly!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.37, 0.34],
              [0.44, 0.3],
              [0.38, 0.42],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.44, 0.48],
              [0.5, 0.4],
              [0.54, 0.47],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.56, 0.47],
              [0.62, 0.4],
              [0.66, 0.48],
            ],
          },
        ],
      },
      {
        instruction: 'Finish with a friendly eye, a big smile, and playful dino spots!',
        hint: 'Make the spots bright yellow or orange!',
        primitives: [
          { type: 'circle', cx: 0.24, cy: 0.23, r: 0.022 },
          { type: 'arc', cx: 0.24, cy: 0.27, r: 0.04, startAngle: 0.2, endAngle: Math.PI - 0.3 },
          { type: 'circle', cx: 0.52, cy: 0.59, r: 0.04 },
          { type: 'circle', cx: 0.62, cy: 0.62, r: 0.03 },
        ],
      },
    ],
  },
  {
    id: 'gentle-elephant',
    title: 'Gentle Elephant',
    category: 'animals',
    ageLevel: 'artist',
    accentColor: '#38BDF8',
    suggestedColors: ['#38BDF8', '#EC4899', '#FACC15', '#8B5CF6'],
    steps: [
      {
        instruction: 'Draw a large oval body and a round head overlapping on the left.',
        hint: 'Leave space around the head for big ears and a trunk!',
        primitives: [
          { type: 'ellipse', cx: 0.58, cy: 0.58, rx: 0.23, ry: 0.17 },
          { type: 'circle', cx: 0.34, cy: 0.46, r: 0.15 },
        ],
      },
      {
        instruction: 'Add a giant ear and a sweeping curved elephant trunk.',
        hint: 'Curve the trunk downward and slightly upward at the tip!',
        primitives: [
          { type: 'ellipse', cx: 0.45, cy: 0.46, rx: 0.1, ry: 0.14, rotation: 0.15 },
          { type: 'quadratic', x0: 0.2, y0: 0.47, cx: 0.1, y1: 0.63, x1: 0.2, cy: 0.68 },
          { type: 'quadratic', x0: 0.24, y0: 0.54, cx: 0.17, y1: 0.65, x1: 0.25, cy: 0.72 },
        ],
      },
      {
        instruction: 'Draw sturdy elephant legs underneath the body.',
        hint: 'Rounded columns with tiny toenail arcs look great!',
        primitives: [
          { type: 'rect', x: 0.42, y: 0.7, w: 0.1, h: 0.17, radius: 0.03 },
          { type: 'rect', x: 0.63, y: 0.7, w: 0.1, h: 0.17, radius: 0.03 },
        ],
      },
      {
        instruction: 'Add a cheerful eye, a cute tusk, and a tiny tail at the back.',
        hint: 'Place the eye above the trunk!',
        primitives: [
          { type: 'circle', cx: 0.28, cy: 0.41, r: 0.024 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.24, 0.54],
              [0.15, 0.58],
              [0.25, 0.59],
            ],
          },
          { type: 'quadratic', x0: 0.81, y0: 0.56, cx: 0.88, cy: 0.62, x1: 0.86, y1: 0.7 },
        ],
      },
      {
        instruction: 'Add playful water droplets spraying from the elephant’s trunk!',
        hint: 'Colour the drops bright sky blue.',
        primitives: [
          { type: 'circle', cx: 0.14, cy: 0.34, r: 0.025 },
          { type: 'circle', cx: 0.19, cy: 0.27, r: 0.03 },
          { type: 'circle', cx: 0.26, cy: 0.24, r: 0.022 },
        ],
      },
    ],
  },
  {
    id: 'wise-owl',
    title: 'Wise Owl',
    category: 'animals',
    ageLevel: 'artist',
    accentColor: '#8B5CF6',
    suggestedColors: ['#8B5CF6', '#38BDF8', '#FACC15', '#92400E'],
    steps: [
      {
        instruction: 'Draw a big egg-shaped oval for the owl’s body.',
        hint: 'Tall and plump in the center.',
        primitives: [{ type: 'ellipse', cx: 0.5, cy: 0.52, rx: 0.23, ry: 0.29 }],
      },
      {
        instruction: 'Add two little triangle ear tufts and a round belly patch.',
        hint: 'Place the ear tufts near the top sides.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.32, 0.3],
              [0.27, 0.16],
              [0.4, 0.25],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.68, 0.3],
              [0.73, 0.16],
              [0.6, 0.25],
            ],
          },
          { type: 'ellipse', cx: 0.5, cy: 0.64, rx: 0.14, ry: 0.14 },
        ],
      },
      {
        instruction: 'Draw two giant round eyes and a small diamond beak.',
        hint: 'Big circles make the owl look super curious!',
        primitives: [
          { type: 'circle', cx: 0.4, cy: 0.41, r: 0.085 },
          { type: 'circle', cx: 0.6, cy: 0.41, r: 0.085 },
          { type: 'circle', cx: 0.4, cy: 0.41, r: 0.035 },
          { type: 'circle', cx: 0.6, cy: 0.41, r: 0.035 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.5, 0.46],
              [0.54, 0.51],
              [0.5, 0.57],
              [0.46, 0.51],
            ],
          },
        ],
      },
      {
        instruction: 'Add folded oval wings on the left and right.',
        hint: 'Curve them along the body.',
        primitives: [
          { type: 'ellipse', cx: 0.26, cy: 0.58, rx: 0.07, ry: 0.16, rotation: 0.2 },
          { type: 'ellipse', cx: 0.74, cy: 0.58, rx: 0.07, ry: 0.16, rotation: -0.2 },
        ],
      },
      {
        instruction: 'Draw a tree branch below and tiny owl feet perched on it.',
        hint: 'Make a long rectangle for the branch.',
        primitives: [
          { type: 'rect', x: 0.16, y: 0.82, w: 0.68, h: 0.06, radius: 0.03 },
          { type: 'ellipse', cx: 0.42, cy: 0.81, rx: 0.045, ry: 0.025 },
          { type: 'ellipse', cx: 0.58, cy: 0.81, rx: 0.045, ry: 0.025 },
        ],
      },
    ],
  },
  {
    id: 'space-astronaut',
    title: 'Space Astronaut',
    category: 'characters',
    ageLevel: 'artist',
    accentColor: '#2563EB',
    suggestedColors: ['#38BDF8', '#FFFFFF', '#FACC15', '#EF4444'],
    steps: [
      {
        instruction: 'Draw a big space helmet circle and an inner visor screen.',
        hint: 'Make the visor slightly smaller inside the helmet.',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.3, r: 0.16 },
          { type: 'ellipse', cx: 0.5, cy: 0.3, rx: 0.115, ry: 0.095 },
        ],
      },
      {
        instruction: 'Draw the smiling astronaut face inside the helmet visor.',
        hint: 'Two bright eyes and a happy grin!',
        primitives: [
          { type: 'circle', cx: 0.45, cy: 0.28, r: 0.02 },
          { type: 'circle', cx: 0.55, cy: 0.28, r: 0.02 },
          { type: 'arc', cx: 0.5, cy: 0.32, r: 0.045, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
      {
        instruction: 'Add the padded spacesuit torso, chest control box, and belt.',
        hint: 'Use rounded rectangles for the futuristic suit.',
        primitives: [
          { type: 'rect', x: 0.36, y: 0.47, w: 0.28, h: 0.26, radius: 0.06 },
          { type: 'rect', x: 0.43, y: 0.52, w: 0.14, h: 0.1, radius: 0.02 },
          { type: 'rect', x: 0.36, y: 0.66, w: 0.28, h: 0.04, radius: 0.015 },
        ],
      },
      {
        instruction: 'Draw waving arms with space gloves on both sides.',
        hint: 'Tilt the left arm up to wave hello!',
        primitives: [
          { type: 'rect', x: 0.22, y: 0.46, w: 0.13, h: 0.08, radius: 0.035 },
          { type: 'rect', x: 0.65, y: 0.49, w: 0.13, h: 0.08, radius: 0.035 },
          { type: 'circle', cx: 0.2, cy: 0.5, r: 0.045 },
          { type: 'circle', cx: 0.8, cy: 0.53, r: 0.045 },
        ],
      },
      {
        instruction: 'Add space suit legs and sturdy moon boots at the bottom.',
        hint: 'Big rounded boots help astronauts bounce on the moon!',
        primitives: [
          { type: 'rect', x: 0.38, y: 0.73, w: 0.1, h: 0.13, radius: 0.03 },
          { type: 'rect', x: 0.52, y: 0.73, w: 0.1, h: 0.13, radius: 0.03 },
          { type: 'ellipse', cx: 0.42, cy: 0.87, rx: 0.065, ry: 0.035 },
          { type: 'ellipse', cx: 0.58, cy: 0.87, rx: 0.065, ry: 0.035 },
        ],
      },
      {
        instruction: 'Decorate outer space with shining stars and a ringed planet!',
        hint: 'Add bright yellow stars and a colourful planet.',
        primitives: [
          { type: 'star', cx: 0.18, cy: 0.22, outerR: 0.055, innerR: 0.024, points: 5 },
          { type: 'star', cx: 0.82, cy: 0.72, outerR: 0.05, innerR: 0.022, points: 5 },
          { type: 'circle', cx: 0.8, cy: 0.22, r: 0.06 },
          { type: 'ellipse', cx: 0.8, cy: 0.22, rx: 0.11, ry: 0.028, rotation: -0.3 },
        ],
      },
    ],
  },
  {
    id: 'royal-wizard',
    title: 'Starry Wizard',
    category: 'characters',
    ageLevel: 'artist',
    accentColor: '#8B5CF6',
    suggestedColors: ['#8B5CF6', '#FACC15', '#38BDF8', '#FDBA74'],
    steps: [
      {
        instruction: 'Draw a circle for the wizard’s face and a long fluffy beard.',
        hint: 'Make the beard a tall rounded triangle below the face!',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.41, r: 0.13 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.39, 0.47],
              [0.61, 0.47],
              [0.5, 0.67],
            ],
          },
        ],
      },
      {
        instruction: 'Add a tall pointed wizard hat with a wide brim.',
        hint: 'Curve or angle the tall cone up near the top!',
        primitives: [
          { type: 'ellipse', cx: 0.5, cy: 0.31, rx: 0.2, ry: 0.04 },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.37, 0.3],
              [0.52, 0.09],
              [0.63, 0.3],
            ],
          },
        ],
      },
      {
        instruction: 'Draw kind twinkling eyes and a warm smile.',
        hint: 'Place the eyes right under the hat brim.',
        primitives: [
          { type: 'circle', cx: 0.45, cy: 0.4, r: 0.02 },
          { type: 'circle', cx: 0.55, cy: 0.4, r: 0.02 },
          { type: 'arc', cx: 0.5, cy: 0.43, r: 0.04, startAngle: 0.2, endAngle: Math.PI - 0.2 },
        ],
      },
      {
        instruction: 'Add a flowing wizard robe and sleeves.',
        hint: 'Make the robe wide at the bottom.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.37, 0.54],
              [0.63, 0.54],
              [0.72, 0.87],
              [0.28, 0.87],
            ],
          },
          { type: 'rect', x: 0.22, y: 0.56, w: 0.14, h: 0.09, radius: 0.03 },
          { type: 'rect', x: 0.64, y: 0.56, w: 0.14, h: 0.09, radius: 0.03 },
        ],
      },
      {
        instruction: 'Draw a magic wand topped with a glowing star and hat stars!',
        hint: 'Gold and purple make magical wizard colours.',
        primitives: [
          { type: 'rect', x: 0.77, y: 0.4, w: 0.025, h: 0.24, radius: 0.01 },
          { type: 'star', cx: 0.78, cy: 0.35, outerR: 0.065, innerR: 0.028, points: 5 },
          { type: 'star', cx: 0.51, cy: 0.21, outerR: 0.038, innerR: 0.016, points: 5 },
        ],
      },
    ],
  },
  {
    id: 'rescue-fire-truck',
    title: 'Rescue Fire Truck',
    category: 'vehicles',
    ageLevel: 'artist',
    accentColor: '#EF4444',
    suggestedColors: ['#EF4444', '#FACC15', '#38BDF8', '#1E293B'],
    steps: [
      {
        instruction: 'Draw a big long box for the fire truck body and cab.',
        hint: 'Make the back long for the ladder and water tank!',
        primitives: [
          { type: 'rect', x: 0.14, y: 0.42, w: 0.52, h: 0.3, radius: 0.03 },
          { type: 'rect', x: 0.66, y: 0.48, w: 0.2, h: 0.24, radius: 0.04 },
        ],
      },
      {
        instruction: 'Add the driver’s windshield window and a flashing siren on top.',
        hint: 'Put the glowing siren right on the cab roof.',
        primitives: [
          { type: 'rect', x: 0.69, y: 0.52, w: 0.13, h: 0.09, radius: 0.02 },
          { type: 'rect', x: 0.71, y: 0.42, w: 0.07, h: 0.06, radius: 0.025 },
        ],
      },
      {
        instruction: 'Draw two big wheels with hubcaps underneath.',
        hint: 'Space them cleanly under the front and back.',
        primitives: [
          { type: 'circle', cx: 0.28, cy: 0.74, r: 0.09 },
          { type: 'circle', cx: 0.28, cy: 0.74, r: 0.04 },
          { type: 'circle', cx: 0.74, cy: 0.74, r: 0.09 },
          { type: 'circle', cx: 0.74, cy: 0.74, r: 0.04 },
        ],
      },
      {
        instruction: 'Draw the rescue ladder mounted along the top of the truck.',
        hint: 'Add little rungs along the ladder!',
        primitives: [
          { type: 'rect', x: 0.17, y: 0.33, w: 0.45, h: 0.07, radius: 0.02 },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.27, 0.33],
              [0.27, 0.4],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.39, 0.33],
              [0.39, 0.4],
            ],
          },
          {
            type: 'polygon',
            closed: false,
            points: [
              [0.51, 0.33],
              [0.51, 0.4],
            ],
          },
        ],
      },
      {
        instruction: 'Add a bright headlight, side stripe, and rescue badge!',
        hint: 'Classic bright red with yellow stripes!',
        primitives: [
          { type: 'circle', cx: 0.86, cy: 0.63, r: 0.032 },
          { type: 'rect', x: 0.16, y: 0.56, w: 0.48, h: 0.045, radius: 0.01 },
          { type: 'star', cx: 0.4, cy: 0.49, outerR: 0.042, innerR: 0.02, points: 5 },
        ],
      },
    ],
  },
  {
    id: 'flutter-butterfly',
    title: 'Flutter Butterfly',
    category: 'nature',
    ageLevel: 'artist',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#8B5CF6', '#FACC15', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a long thin oval for the butterfly body and a circle head.',
        hint: 'Place it straight up and down in the middle.',
        primitives: [
          { type: 'ellipse', cx: 0.5, cy: 0.56, rx: 0.055, ry: 0.22 },
          { type: 'circle', cx: 0.5, cy: 0.29, r: 0.065 },
        ],
      },
      {
        instruction: 'Add two curvy antennae on top of the head.',
        hint: 'Curve gently outward to the left and right.',
        primitives: [
          { type: 'quadratic', x0: 0.47, y0: 0.23, cx: 0.41, cy: 0.15, x1: 0.37, y1: 0.16 },
          { type: 'quadratic', x0: 0.53, y0: 0.23, cx: 0.59, cy: 0.15, x1: 0.63, y1: 0.16 },
        ],
      },
      {
        instruction: 'Draw two big upper wings on the left and right.',
        hint: 'Make both wings nice and symmetrical.',
        primitives: [
          { type: 'ellipse', cx: 0.3, cy: 0.42, rx: 0.17, ry: 0.13, rotation: -0.35 },
          { type: 'ellipse', cx: 0.7, cy: 0.42, rx: 0.17, ry: 0.13, rotation: 0.35 },
        ],
      },
      {
        instruction: 'Add two smaller lower wings underneath.',
        hint: 'Tuck them right below the top wings!',
        primitives: [
          { type: 'ellipse', cx: 0.34, cy: 0.65, rx: 0.13, ry: 0.11, rotation: 0.35 },
          { type: 'ellipse', cx: 0.66, cy: 0.65, rx: 0.13, ry: 0.11, rotation: -0.35 },
        ],
      },
      {
        instruction: 'Decorate the wings with bright circles!',
        hint: 'Fill every spot with a different cheerful colour.',
        primitives: [
          { type: 'circle', cx: 0.29, cy: 0.42, r: 0.055 },
          { type: 'circle', cx: 0.71, cy: 0.42, r: 0.055 },
          { type: 'circle', cx: 0.34, cy: 0.65, r: 0.045 },
          { type: 'circle', cx: 0.66, cy: 0.65, r: 0.045 },
        ],
      },
    ],
  },
  {
    id: 'ice-cream-sundae',
    title: 'Ice Cream Sundae',
    category: 'food',
    ageLevel: 'artist',
    accentColor: '#EC4899',
    suggestedColors: ['#EC4899', '#FACC15', '#38BDF8', '#EF4444'],
    steps: [
      {
        instruction: 'Draw a wide rounded sundae bowl and its tall pedestal base.',
        hint: 'Place the bowl near the bottom half of your paper.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.24, 0.58],
              [0.76, 0.58],
              [0.64, 0.76],
              [0.36, 0.76],
            ],
          },
          { type: 'rect', x: 0.45, y: 0.76, w: 0.1, h: 0.09, radius: 0.02 },
          { type: 'ellipse', cx: 0.5, cy: 0.86, rx: 0.16, ry: 0.035 },
        ],
      },
      {
        instruction: 'Scoop two big round ice cream balls side by side.',
        hint: 'Tuck them right on top of the sundae bowl!',
        primitives: [
          { type: 'circle', cx: 0.4, cy: 0.49, r: 0.12 },
          { type: 'circle', cx: 0.6, cy: 0.49, r: 0.12 },
        ],
      },
      {
        instruction: 'Add a third scoop stacked proudly in the middle!',
        hint: 'Leave room at the very top for the cherry.',
        primitives: [{ type: 'circle', cx: 0.5, cy: 0.35, r: 0.115 }],
      },
      {
        instruction: 'Draw a crunchy wafer cookie sticking out the side.',
        hint: 'Angle a long rectangle out from behind the top scoop.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.57, 0.3],
              [0.71, 0.16],
              [0.77, 0.22],
              [0.62, 0.36],
            ],
          },
        ],
      },
      {
        instruction: 'Top it off with a bright red cherry and colourful sprinkles!',
        hint: 'Use pink, chocolate, vanilla, or rainbow colours!',
        primitives: [
          { type: 'circle', cx: 0.5, cy: 0.2, r: 0.045 },
          { type: 'quadratic', x0: 0.5, y0: 0.155, cx: 0.53, cy: 0.09, x1: 0.58, y1: 0.1 },
          { type: 'circle', cx: 0.46, cy: 0.34, r: 0.016 },
          { type: 'circle', cx: 0.55, cy: 0.36, r: 0.016 },
          { type: 'circle', cx: 0.38, cy: 0.48, r: 0.016 },
          { type: 'circle', cx: 0.61, cy: 0.49, r: 0.016 },
        ],
      },
    ],
  },
  {
    id: 'storybook-castle',
    title: 'Storybook Castle',
    category: 'buildings',
    ageLevel: 'artist',
    accentColor: '#8B5CF6',
    suggestedColors: ['#8B5CF6', '#EC4899', '#FACC15', '#38BDF8'],
    steps: [
      {
        instruction: 'Draw a wide rectangle for the castle wall.',
        hint: 'Place it in the lower middle of the page.',
        primitives: [{ type: 'rect', x: 0.28, y: 0.46, w: 0.44, h: 0.38, radius: 0.02 }],
      },
      {
        instruction: 'Add tall towers on the left, middle, and right.',
        hint: 'Make the middle tower tallest!',
        primitives: [
          { type: 'rect', x: 0.18, y: 0.34, w: 0.12, h: 0.5, radius: 0.015 },
          { type: 'rect', x: 0.7, y: 0.34, w: 0.12, h: 0.5, radius: 0.015 },
          { type: 'rect', x: 0.43, y: 0.26, w: 0.14, h: 0.2, radius: 0.015 },
        ],
      },
      {
        instruction: 'Draw pointed cone roofs on top of every tower.',
        hint: 'Triangles make classic fairy-tale turrets!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.16, 0.34],
              [0.24, 0.17],
              [0.32, 0.34],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.68, 0.34],
              [0.76, 0.17],
              [0.84, 0.34],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.41, 0.26],
              [0.5, 0.1],
              [0.59, 0.26],
            ],
          },
        ],
      },
      {
        instruction: 'Add a big castle gate door and tower windows.',
        hint: 'Rounded rectangles make great castle doors.',
        primitives: [
          { type: 'rect', x: 0.43, y: 0.62, w: 0.14, h: 0.22, radius: 0.07 },
          { type: 'circle', cx: 0.24, cy: 0.48, r: 0.032 },
          { type: 'circle', cx: 0.76, cy: 0.48, r: 0.032 },
        ],
      },
      {
        instruction: 'Fly little triangle flags on top of the castle!',
        hint: 'Add bright colours to the flags.',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.5, 0.1],
              [0.5, 0.04],
              [0.57, 0.07],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.24, 0.17],
              [0.24, 0.12],
              [0.3, 0.145],
            ],
          },
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.76, 0.17],
              [0.76, 0.12],
              [0.82, 0.145],
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'trophy-number-one',
    title: 'Champion Number 1',
    category: 'letters',
    ageLevel: 'artist',
    accentColor: '#F59E0B',
    suggestedColors: ['#FACC15', '#2563EB', '#EF4444', '#10B981'],
    steps: [
      {
        instruction: 'Draw a golden trophy base rectangle at the bottom.',
        hint: 'Make a wide stepped base.',
        primitives: [
          { type: 'rect', x: 0.26, y: 0.78, w: 0.48, h: 0.1, radius: 0.02 },
          { type: 'rect', x: 0.34, y: 0.7, w: 0.32, h: 0.08, radius: 0.02 },
        ],
      },
      {
        instruction: 'Draw a big bold block Number 1 standing on the podium.',
        hint: 'Include the little slanted serif at the top left!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.44, 0.22],
              [0.56, 0.22],
              [0.56, 0.7],
              [0.44, 0.7],
              [0.44, 0.36],
              [0.35, 0.42],
              [0.31, 0.34],
            ],
          },
        ],
      },
      {
        instruction: 'Add big trophy handles curving on both sides.',
        hint: 'Half-circles on the left and right!',
        primitives: [
          { type: 'arc', cx: 0.33, cy: 0.56, r: 0.1, startAngle: Math.PI * 0.5, endAngle: Math.PI * 1.5 },
          { type: 'arc', cx: 0.67, cy: 0.56, r: 0.1, startAngle: -Math.PI * 0.5, endAngle: Math.PI * 0.5 },
        ],
      },
      {
        instruction: 'Place a royal crown floating right above the Number 1.',
        hint: 'Three pointy tips make a shining crown!',
        primitives: [
          {
            type: 'polygon',
            closed: true,
            points: [
              [0.39, 0.18],
              [0.39, 0.08],
              [0.45, 0.13],
              [0.5, 0.06],
              [0.55, 0.13],
              [0.61, 0.08],
              [0.61, 0.18],
            ],
          },
        ],
      },
      {
        instruction: 'Add sparkling stars on both sides to celebrate!',
        hint: 'You are a drawing champion!',
        primitives: [
          { type: 'star', cx: 0.2, cy: 0.28, outerR: 0.06, innerR: 0.026, points: 5 },
          { type: 'star', cx: 0.8, cy: 0.28, outerR: 0.06, innerR: 0.026, points: 5 },
        ],
      },
    ],
  },
];

function createStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function createHeartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  const topY = cy - size * 0.35;
  ctx.moveTo(cx, cy + size * 0.85);
  ctx.bezierCurveTo(
    cx - size * 1.35,
    cy + size * 0.1,
    cx - size * 0.95,
    topY - size * 0.65,
    cx,
    topY + size * 0.18
  );
  ctx.bezierCurveTo(
    cx + size * 0.95,
    topY - size * 0.65,
    cx + size * 1.35,
    cy + size * 0.1,
    cx,
    cy + size * 0.85
  );
  ctx.closePath();
}

export function getKidsBoardTransform(width: number, height: number) {
  const frameSize = Math.min(width, height) * 0.84;
  const offsetX = (width - frameSize) / 2;
  const offsetY = (height - frameSize) / 2;
  return { frameSize, offsetX, offsetY };
}

export function drawKidsPrimitive(
  ctx: CanvasRenderingContext2D,
  prim: KidsPrimitive,
  width: number,
  height: number,
  options: {
    strokeColor: string;
    lineWidth: number;
    dashed?: boolean;
    dashPattern?: number[];
    fillColor?: string;
    progress?: number; // 0..1 optional animation progress
  }
) {
  const { frameSize, offsetX, offsetY } = getKidsBoardTransform(width, height);
  const px = (nx: number) => offsetX + nx * frameSize;
  const py = (ny: number) => offsetY + ny * frameSize;
  const pr = (nr: number) => nr * frameSize;
  const prog = options.progress === undefined ? 1 : Math.max(0.02, Math.min(1, options.progress));

  ctx.save();
  ctx.strokeStyle = options.strokeColor;
  ctx.lineWidth = options.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (options.dashed) {
    ctx.setLineDash(options.dashPattern || [10, 10]);
  } else {
    ctx.setLineDash([]);
  }

  switch (prim.type) {
    case 'circle': {
      ctx.beginPath();
      ctx.arc(px(prim.cx), py(prim.cy), pr(prim.r), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      if (prog >= 0.99) ctx.closePath();
      if (options.fillColor && prog >= 0.99) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }
    case 'ellipse': {
      ctx.beginPath();
      ctx.ellipse(
        px(prim.cx),
        py(prim.cy),
        pr(prim.rx),
        pr(prim.ry),
        prim.rotation || 0,
        0,
        Math.PI * 2 * prog
      );
      if (prog >= 0.99) ctx.closePath();
      if (options.fillColor && prog >= 0.99) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }
    case 'rect': {
      const rx = px(prim.x);
      const ry = py(prim.y);
      const rw = pr(prim.w);
      const rh = pr(prim.h);
      const rad = pr(prim.radius || 0);
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, rad);
      if (options.fillColor) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      if (prog < 1) {
        const approxPerim = (rw + rh) * 2;
        ctx.setLineDash([approxPerim * prog, approxPerim]);
      }
      ctx.stroke();
      break;
    }
    case 'polygon': {
      if (prim.points.length < 2) break;
      ctx.beginPath();
      ctx.moveTo(px(prim.points[0][0]), py(prim.points[0][1]));
      for (let i = 1; i < prim.points.length; i++) {
        ctx.lineTo(px(prim.points[i][0]), py(prim.points[i][1]));
      }
      if (prim.closed) ctx.closePath();
      if (prim.closed && options.fillColor) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      if (prog < 1) {
        let total = 0;
        for (let i = 1; i < prim.points.length; i++) {
          total += Math.hypot(
            px(prim.points[i][0]) - px(prim.points[i - 1][0]),
            py(prim.points[i][1]) - py(prim.points[i - 1][1])
          );
        }
        if (prim.closed) {
          total += Math.hypot(
            px(prim.points[0][0]) - px(prim.points[prim.points.length - 1][0]),
            py(prim.points[0][1]) - py(prim.points[prim.points.length - 1][1])
          );
        }
        ctx.setLineDash([Math.max(4, total * prog), Math.max(4, total)]);
      }
      ctx.stroke();
      break;
    }
    case 'arc': {
      const span = prim.endAngle - prim.startAngle;
      ctx.beginPath();
      ctx.arc(
        px(prim.cx),
        py(prim.cy),
        pr(prim.r),
        prim.startAngle,
        prim.startAngle + span * prog,
        prim.counterclockwise
      );
      ctx.stroke();
      break;
    }
    case 'quadratic': {
      ctx.beginPath();
      ctx.moveTo(px(prim.x0), py(prim.y0));
      ctx.quadraticCurveTo(px(prim.cx), py(prim.cy), px(prim.x1), py(prim.y1));
      if (prog < 1) {
        const approxLen =
          Math.hypot(px(prim.cx) - px(prim.x0), py(prim.cy) - py(prim.y0)) +
          Math.hypot(px(prim.x1) - px(prim.cx), py(prim.y1) - py(prim.cy));
        ctx.setLineDash([approxLen * prog, approxLen]);
      }
      ctx.stroke();
      break;
    }
    case 'star': {
      createStarPath(ctx, px(prim.cx), py(prim.cy), pr(prim.outerR), pr(prim.innerR), prim.points || 5);
      if (options.fillColor && prog >= 0.99) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      if (prog < 1) {
        const approxPerim = pr(prim.outerR) * 7;
        ctx.setLineDash([approxPerim * prog, approxPerim]);
      }
      ctx.stroke();
      break;
    }
    case 'heart': {
      createHeartPath(ctx, px(prim.cx), py(prim.cy), pr(prim.size));
      if (options.fillColor && prog >= 0.99) {
        ctx.fillStyle = options.fillColor;
        ctx.fill();
      }
      if (prog < 1) {
        const approxPerim = pr(prim.size) * 8;
        ctx.setLineDash([approxPerim * prog, approxPerim]);
      }
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function getPrimitiveAnchor(prim: KidsPrimitive): [number, number] {
  switch (prim.type) {
    case 'circle':
      return [prim.cx, prim.cy - prim.r];
    case 'ellipse':
      return [prim.cx + prim.rx, prim.cy];
    case 'rect':
      return [prim.x, prim.y];
    case 'polygon':
      return prim.points[0] || [0.5, 0.5];
    case 'arc':
      return [
        prim.cx + Math.cos(prim.startAngle) * prim.r,
        prim.cy + Math.sin(prim.startAngle) * prim.r,
      ];
    case 'quadratic':
      return [prim.x0, prim.y0];
    case 'star':
      return [prim.cx, prim.cy - prim.outerR];
    case 'heart':
      return [prim.cx, prim.cy - prim.size * 0.35];
  }
}

function resolveTemplatePalette(template: KidsTemplate): string[] {
  const raw = [template.accentColor, ...(template.suggestedColors || [])];
  const cleaned: string[] = [];
  for (const hex of raw) {
    if (!hex) continue;
    const normalized = hex.toUpperCase() === '#FFFFFF' ? '#DBEAFE' : hex;
    if (!cleaned.includes(normalized)) cleaned.push(normalized);
  }
  return cleaned.length > 0 ? cleaned : ['#38BDF8', '#FACC15', '#10B981', '#F97316'];
}

function isClosedKidsPrimitive(prim: KidsPrimitive): boolean {
  if (prim.type === 'arc' || prim.type === 'quadratic') return false;
  if (prim.type === 'polygon') return Boolean(prim.closed);
  return true;
}

export function renderKidsTemplateToCanvas(
  ctx: CanvasRenderingContext2D,
  template: KidsTemplate,
  width: number,
  height: number,
  options: {
    mode: 'colouring' | 'trace' | 'ghost' | 'colored' | 'step-guide' | 'thumbnail';
    activeStepIndex?: number;
    stepAnimProgress?: number; // 0..1 for active step replay animation
    dashSize?: number;
    previewNextStep?: boolean;
    difficulty?: 'simple' | 'detailed';
  }
) {
  const { frameSize, offsetX, offsetY } = getKidsBoardTransform(width, height);
  const diffStrokeFactor =
    options.difficulty === 'simple' ? 1.32 : options.difficulty === 'detailed' ? 0.78 : 1;
  const baseLine = Math.max(2.2, Math.round(frameSize * 0.011 * diffStrokeFactor));

  if (options.mode === 'ghost' || options.mode === 'colored') {
    const palette = resolveTemplatePalette(template);
    const isGhost = options.mode === 'ghost';
    const outlineColor = isGhost ? '#475569' : '#1E293B';
    const strokeW = Math.max(2.6, baseLine * (isGhost ? 0.85 : 1.05));
    let colorIdx = 0;

    template.steps.forEach((step, stepIdx) => {
      step.primitives.forEach((prim, primIdx) => {
        const closed = isClosedKidsPrimitive(prim);
        const stepColor = palette[(stepIdx + primIdx) % palette.length];
        // Tiny dark circular features (eyes/spots/dots in later steps) keep rich contrast
        const isSmallDot =
          prim.type === 'circle' && prim.r <= 0.048 && stepIdx >= 1;
        const fillColor = closed
          ? isSmallDot
            ? isGhost
              ? '#64748B'
              : '#1E293B'
            : stepColor
          : undefined;
        const strokeColor = !closed
          ? template.id === 'rainbow-clouds'
            ? palette[colorIdx % palette.length]
            : outlineColor
          : outlineColor;
        if (!closed) colorIdx++;
        drawKidsPrimitive(ctx, prim, width, height, {
          strokeColor,
          lineWidth: strokeW,
          ...(fillColor ? { fillColor } : {}),
        });
      });
    });

    if (template.colouringExtras) {
      template.colouringExtras.forEach((prim, idx) => {
        const closed = isClosedKidsPrimitive(prim);
        drawKidsPrimitive(ctx, prim, width, height, {
          strokeColor: outlineColor,
          lineWidth: strokeW,
          ...(closed ? { fillColor: palette[(idx + 1) % palette.length] } : {}),
        });
      });
    }
    return;
  }

  if (options.mode === 'colouring' || options.mode === 'thumbnail') {
    const strokeW = options.mode === 'thumbnail' ? Math.max(2, frameSize * 0.02) : Math.max(3.2, baseLine);
    for (const step of template.steps) {
      for (const prim of step.primitives) {
        drawKidsPrimitive(ctx, prim, width, height, {
          strokeColor: '#1E293B',
          lineWidth: strokeW,
        });
      }
    }
    if (template.colouringExtras) {
      for (const prim of template.colouringExtras) {
        drawKidsPrimitive(ctx, prim, width, height, {
          strokeColor: '#1E293B',
          lineWidth: strokeW,
        });
      }
    }
    return;
  }

  if (options.mode === 'trace') {
    const baseDash = options.dashSize ?? Math.max(7, Math.round(frameSize * 0.02));
    const dash =
      options.difficulty === 'simple'
        ? Math.round(baseDash * 1.25)
        : options.difficulty === 'detailed'
        ? Math.max(5, Math.round(baseDash * 0.75))
        : baseDash;
    for (const step of template.steps) {
      for (const prim of step.primitives) {
        drawKidsPrimitive(ctx, prim, width, height, {
          strokeColor: '#475569',
          lineWidth: Math.max(2.5, baseLine * 0.9),
          dashed: true,
          dashPattern: [dash, dash],
        });
      }
    }
    // Helpful green "Start here" dot on the first primitive
    const first = template.steps[0]?.primitives[0];
    if (first) {
      const [sx, sy] = getPrimitiveAnchor(first);
      ctx.save();
      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(offsetX + sx * frameSize, offsetY + sy * frameSize, Math.max(6, frameSize * 0.016), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  // 'step-guide': completed steps soft slate, optional upcoming step warm amber preview, active step bright blue animated
  const activeIdx = options.activeStepIndex ?? 0;

  for (let s = 0; s < Math.min(activeIdx, template.steps.length); s++) {
    const step = template.steps[s];
    for (const prim of step.primitives) {
      drawKidsPrimitive(ctx, prim, width, height, {
        strokeColor: 'rgba(100, 116, 139, 0.42)',
        lineWidth: Math.max(2.2, baseLine * 0.8),
        dashed: false,
        progress: 1,
      });
    }
  }

  if (options.previewNextStep && activeIdx + 1 < template.steps.length) {
    const nextStep = template.steps[activeIdx + 1];
    for (const prim of nextStep.primitives) {
      // Soft amber glow halo underneath so the next section stands out gently
      drawKidsPrimitive(ctx, prim, width, height, {
        strokeColor: 'rgba(245, 158, 11, 0.24)',
        lineWidth: Math.max(7, baseLine * 2.5),
        dashed: false,
        progress: 1,
      });
      drawKidsPrimitive(ctx, prim, width, height, {
        strokeColor: '#F59E0B',
        lineWidth: Math.max(2.2, baseLine * 0.75),
        dashed: true,
        dashPattern: [5, 7],
        progress: 1,
      });
    }

    const nextFirst = nextStep.primitives[0];
    if (nextFirst) {
      const [nx, ny] = getPrimitiveAnchor(nextFirst);
      ctx.save();
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        offsetX + nx * frameSize,
        offsetY + ny * frameSize,
        Math.max(4.5, frameSize * 0.013),
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  if (activeIdx < template.steps.length) {
    const currentStep = template.steps[activeIdx];
    const dashActive = options.difficulty === 'simple' ? [12, 9] : options.difficulty === 'detailed' ? [6, 5] : [9, 8];
    for (const prim of currentStep.primitives) {
      drawKidsPrimitive(ctx, prim, width, height, {
        strokeColor: '#2563EB',
        lineWidth: Math.max(3, baseLine),
        dashed: true,
        dashPattern: dashActive,
        progress: options.stepAnimProgress ?? 1,
      });
    }
  }
}
